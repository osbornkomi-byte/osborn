import {
  createCredentialManager,
  redactSensitiveData,
  type CredentialManager,
} from '../security/credential-manager.js';
import { validateBranchName } from '../security/validation.js';
import { createAuthService, type AuthService } from '../services/auth.service.js';
import { createGitService, type GitService } from '../services/git.service.js';
import type {
  BranchErrorCode,
  BranchOperationResult,
  BranchOverview,
  RemoteInfo,
} from '../types/index.js';
import { OsbornError } from '../utils/errors.js';
import { createProjectAnalyzer, type ProjectAnalyzer } from './project-analyzer.js';

export interface BranchManagerDependencies {
  readonly gitService?: GitService;
  readonly authService?: AuthService;
  readonly credentialManager?: CredentialManager;
  readonly projectAnalyzer?: ProjectAnalyzer;
}

function toBranchErrorCode(error: unknown, fallback: BranchErrorCode): BranchErrorCode {
  if (error instanceof OsbornError) {
    return error.code as BranchErrorCode;
  }
  return fallback;
}

function toSafeMessage(error: unknown, secrets: readonly string[] = []): string {
  const raw = error instanceof Error ? error.message : String(error);
  return redactSensitiveData(raw, secrets);
}

export class BranchManager {
  private readonly gitService: GitService;
  private readonly authService: AuthService;
  private readonly credentialManager: CredentialManager;
  private readonly projectAnalyzer: ProjectAnalyzer;

  public constructor(dependencies: BranchManagerDependencies = {}) {
    this.gitService = dependencies.gitService ?? createGitService();
    this.credentialManager =
      dependencies.credentialManager ?? createCredentialManager();
    this.authService =
      dependencies.authService ??
      createAuthService({ credentialManager: this.credentialManager });
    this.projectAnalyzer = dependencies.projectAnalyzer ?? createProjectAnalyzer();
  }

  public async ensureRepositoryReady(cwd: string): Promise<BranchOperationResult> {
    const analysis = await this.projectAnalyzer.analyze(cwd);

    if (!analysis.project.accessible) {
      return {
        ok: false,
        errorCode: 'PROJECT_INACCESSIBLE',
        message:
          analysis.project.error ?? 'Le répertoire courant est inaccessible.',
      };
    }

    if (!analysis.git.isInstalled) {
      return {
        ok: false,
        errorCode: 'GIT_NOT_INSTALLED',
        message:
          analysis.git.diagnostic ??
          "Git n'est pas installé sur cette machine. Installez Git pour gérer vos branches.",
      };
    }

    if (!analysis.git.isRepository || analysis.git.isNestedRepository) {
      return {
        ok: false,
        errorCode: 'NOT_A_GIT_REPOSITORY',
        message:
          "Ce dossier n'est pas un dépôt Git initialisé. Utilisez d'abord « Première publication sur GitHub ».",
      };
    }

    return { ok: true, message: 'Dépôt Git prêt.' };
  }

  private async getHttpsAuthToken(origin: RemoteInfo): Promise<{
    readonly token?: string;
    readonly error?: BranchOperationResult;
  }> {
    if (origin.transport !== 'https') {
      return { token: undefined };
    }

    const authStatus = await this.authService.getAuthStatus();
    if (!authStatus.authenticated) {
      return {
        error: {
          ok: false,
          errorCode: authStatus.errorCode ?? 'AUTH_INVALID_TOKEN',
          message:
            authStatus.message ??
            'Connexion GitHub requise pour synchroniser vos branches distantes.',
        },
      };
    }

    if (authStatus.permissions && !authStatus.permissions.hasRequiredScopes) {
      const missing = authStatus.permissions.missingScopes.join(', ');
      return {
        error: {
          ok: false,
          errorCode: 'AUTH_INSUFFICIENT_PERMISSIONS',
          message: `Permissions GitHub insuffisantes (manquantes : ${missing}). Reconnectez votre compte pour réautoriser OSBORN.`,
        },
      };
    }

    const session = await this.credentialManager.getSession();
    if (!session?.token) {
      return {
        error: {
          ok: false,
          errorCode: 'AUTH_INVALID_TOKEN',
          message:
            'Session GitHub introuvable dans le gestionnaire sécurisé. Veuillez vous reconnecter.',
        },
      };
    }

    return { token: session.token };
  }

  public async getBranchesOverview(
    cwd: string,
    options?: { readonly refreshRemote?: boolean; readonly signal?: AbortSignal },
  ): Promise<{
    readonly overview: BranchOverview;
    readonly remoteWarning?: string;
  }> {
    let remoteWarning: string | undefined;

    if (options?.refreshRemote) {
      const remotes = await this.gitService.getRemotes(cwd);
      const origin = remotes.find((remote) => remote.name === 'origin');

      if (origin) {
        let token: string | undefined;
        if (origin.transport === 'https') {
          try {
            const session = await this.credentialManager.getSession();
            token = session?.token;
          } catch {
            token = undefined;
          }
        }

        try {
          await this.gitService.fetchRemote(cwd, {
            remote: 'origin',
            token,
            signal: options.signal,
          });
        } catch (error: unknown) {
          remoteWarning = `Impossible d'actualiser les branches distantes : ${toSafeMessage(error, token ? [token] : [])}`;
        }
      }
    }

    const overview = await this.gitService.listBranches(cwd);
    return { overview, remoteWarning };
  }

  public async createBranch(
    cwd: string,
    options: {
      readonly name: string;
      readonly startPoint?: string;
      readonly switchAfter?: boolean;
    },
  ): Promise<BranchOperationResult> {
    const validation = validateBranchName(options.name);
    if (!validation.valid || !validation.value) {
      return {
        ok: false,
        errorCode: 'INVALID_BRANCH_NAME',
        message: validation.errors?.[0] ?? 'Nom de branche invalide.',
      };
    }

    const branchName = validation.value;
    const overview = await this.gitService.listBranches(cwd);

    if (overview.localBranches.some((branch) => branch.name === branchName)) {
      return {
        ok: false,
        errorCode: 'BRANCH_ALREADY_EXISTS',
        message: `La branche "${branchName}" existe déjà localement. Choisissez un autre nom.`,
        overview,
      };
    }

    const isRemoteStartPoint = Boolean(
      options.startPoint &&
        overview.remoteBranches.some(
          (remoteBranch) => remoteBranch.fullName === options.startPoint,
        ),
    );

    try {
      await this.gitService.createBranch(cwd, {
        name: branchName,
        startPoint: options.startPoint,
        track: isRemoteStartPoint,
      });
    } catch (error: unknown) {
      return {
        ok: false,
        errorCode: toBranchErrorCode(error, 'GIT_INIT_FAILED'),
        message: toSafeMessage(error),
      };
    }

    if (options.switchAfter) {
      const changes = await this.gitService.getWorkingTreeChanges(cwd);
      if (changes.hasChanges) {
        const updated = await this.gitService.listBranches(cwd);
        return {
          ok: true,
          overview: updated,
          message: `Branche "${branchName}" créée. Basculement non effectué car ${changes.totalChanges} modification(s) locale(s) non enregistrée(s) sont présentes.`,
        };
      }

      try {
        await this.gitService.switchBranch(cwd, branchName);
        const updated = await this.gitService.listBranches(cwd);
        return {
          ok: true,
          overview: updated,
          message: `Branche "${branchName}" créée et activée.`,
        };
      } catch (error: unknown) {
        const updated = await this.gitService.listBranches(cwd);
        return {
          ok: true,
          overview: updated,
          message: `Branche "${branchName}" créée, mais impossible d'y basculer : ${toSafeMessage(error)}`,
        };
      }
    }

    const updated = await this.gitService.listBranches(cwd);
    return {
      ok: true,
      overview: updated,
      message: `Branche "${branchName}" créée avec succès.`,
    };
  }

  public async switchBranch(
    cwd: string,
    branchName: string,
  ): Promise<BranchOperationResult> {
    const overview = await this.gitService.listBranches(cwd);

    if (overview.currentBranch === branchName) {
      return {
        ok: true,
        overview,
        message: `Vous êtes déjà sur la branche "${branchName}".`,
      };
    }

    // Protect uncommitted local work BEFORE attempting any checkout or tracking branch creation.
    const changes = await this.gitService.getWorkingTreeChanges(cwd);
    if (changes.hasChanges) {
      return {
        ok: false,
        errorCode: 'DIRTY_WORKING_TREE',
        overview,
        message:
          `Impossible de changer de branche : ${changes.totalChanges} modification(s) locale(s) non enregistrée(s) pourraient être perdues ou entrer en conflit. ` +
          'Enregistrez vos modifications (via « Mettre à jour un projet existant ») ou mettez-les de côté manuellement avant de basculer.',
      };
    }

    const isLocal = overview.localBranches.some((branch) => branch.name === branchName);
    const matchingRemote = overview.remoteBranches.find(
      (remoteBranch) =>
        remoteBranch.name === branchName || remoteBranch.fullName === branchName,
    );

    if (!isLocal && matchingRemote) {
      try {
        await this.gitService.trackRemoteBranch(cwd, {
          localBranch: matchingRemote.name,
          remote: matchingRemote.remote,
          remoteBranch: matchingRemote.name,
        });
        await this.gitService.switchBranch(cwd, matchingRemote.name);
        const updated = await this.gitService.listBranches(cwd);
        return {
          ok: true,
          overview: updated,
          message: `Branche locale "${matchingRemote.name}" créée avec suivi de "${matchingRemote.fullName}" et activée.`,
        };
      } catch (error: unknown) {
        return {
          ok: false,
          errorCode: toBranchErrorCode(error, 'BRANCH_CONFLICT'),
          message: toSafeMessage(error),
        };
      }
    }

    if (!isLocal) {
      return {
        ok: false,
        errorCode: 'BRANCH_NOT_FOUND',
        overview,
        message: `La branche "${branchName}" est introuvable.`,
      };
    }

    try {
      await this.gitService.switchBranch(cwd, branchName);
      const updated = await this.gitService.listBranches(cwd);
      return {
        ok: true,
        overview: updated,
        message: `Vous travaillez maintenant sur la branche "${branchName}".`,
      };
    } catch (error: unknown) {
      return {
        ok: false,
        errorCode: toBranchErrorCode(error, 'BRANCH_CONFLICT'),
        message: toSafeMessage(error),
      };
    }
  }

  public async mergeBranches(
    cwd: string,
    options: { readonly sourceBranch: string; readonly targetBranch: string },
  ): Promise<BranchOperationResult> {
    const { sourceBranch, targetBranch } = options;

    if (sourceBranch === targetBranch) {
      return {
        ok: false,
        errorCode: 'MERGE_FAILED',
        message: 'La branche source et la branche de destination doivent être différentes.',
      };
    }

    const changes = await this.gitService.getWorkingTreeChanges(cwd);
    if (changes.hasChanges) {
      return {
        ok: false,
        errorCode: 'DIRTY_WORKING_TREE',
        message:
          'Fusion impossible : des modifications locales non enregistrées sont présentes. Enregistrez vos changements avant de fusionner.',
      };
    }

    try {
      const mergeResult = await this.gitService.mergeBranch(cwd, {
        sourceBranch,
        targetBranch,
      });

      if (!mergeResult.merged && mergeResult.conflictedFiles.length > 0) {
        return {
          ok: false,
          errorCode: 'MERGE_CONFLICT',
          conflictedFiles: mergeResult.conflictedFiles,
          message:
            `Conflits détectés lors de la fusion de "${sourceBranch}" dans "${targetBranch}" (${mergeResult.conflictedFiles.length} fichier(s)). ` +
            'OSBORN n’a choisi aucune version automatiquement : résolvez les conflits dans votre éditeur puis finalisez le commit.',
        };
      }

      const updated = await this.gitService.listBranches(cwd);
      if (mergeResult.alreadyUpToDate) {
        return {
          ok: true,
          overview: updated,
          message: `La branche "${targetBranch}" contient déjà tous les commits de "${sourceBranch}".`,
        };
      }

      return {
        ok: true,
        overview: updated,
        message: `Branche "${sourceBranch}" fusionnée avec succès dans "${targetBranch}".`,
      };
    } catch (error: unknown) {
      return {
        ok: false,
        errorCode: toBranchErrorCode(error, 'MERGE_FAILED'),
        message: toSafeMessage(error),
      };
    }
  }

  public async deleteLocalBranch(
    cwd: string,
    branchName: string,
  ): Promise<BranchOperationResult> {
    const overview = await this.gitService.listBranches(cwd);
    const target = overview.localBranches.find((branch) => branch.name === branchName);

    if (!target) {
      return {
        ok: false,
        errorCode: 'BRANCH_NOT_FOUND',
        overview,
        message: `La branche locale "${branchName}" est introuvable.`,
      };
    }

    if (target.isCurrent || overview.currentBranch === branchName) {
      return {
        ok: false,
        errorCode: 'CANNOT_DELETE_ACTIVE_BRANCH',
        overview,
        message: `Suppression interdite : "${branchName}" est la branche actuellement active. Basculez d'abord sur une autre branche.`,
      };
    }

    if (target.isDefault || overview.defaultBranch === branchName) {
      return {
        ok: false,
        errorCode: 'CANNOT_DELETE_DEFAULT_BRANCH',
        overview,
        message: `Suppression interdite : "${branchName}" est la branche par défaut protégée du dépôt.`,
      };
    }

    const localNames = new Set(overview.localBranches.map((branch) => branch.name));
    const referenceBranch =
      overview.defaultBranch && localNames.has(overview.defaultBranch)
        ? overview.defaultBranch
        : overview.currentBranch && localNames.has(overview.currentBranch)
          ? overview.currentBranch
          : null;

    if (!referenceBranch) {
      return {
        ok: false,
        errorCode: 'BRANCH_DELETE_FAILED',
        overview,
        message:
          'Impossible de déterminer une branche de référence locale pour vérifier les commits fusionnés. Suppression annulée par sécurité.',
      };
    }

    // Fail-closed Git verification before deletion: never allow deletion if Git check fails.
    try {
      const mergeCheck = await this.gitService.isBranchMerged(
        cwd,
        branchName,
        referenceBranch,
      );

      if (!mergeCheck.merged || mergeCheck.unmergedCommitCount > 0) {
        return {
          ok: false,
          errorCode: 'BRANCH_NOT_MERGED',
          overview,
          message: `Suppression sécurisée refusée : la branche "${branchName}" contient ${mergeCheck.unmergedCommitCount > 0 ? `${mergeCheck.unmergedCommitCount} commit(s)` : 'des commits'} non fusionné(s) dans "${referenceBranch}". Fusionnez-la d'abord pour éviter toute perte de travail.`,
        };
      }
    } catch (error: unknown) {
      return {
        ok: false,
        errorCode: toBranchErrorCode(error, 'BRANCH_DELETE_FAILED'),
        overview,
        message: toSafeMessage(error),
      };
    }

    if (
      overview.currentBranch &&
      overview.currentBranch !== referenceBranch
    ) {
      try {
        const mergedInHead = await this.gitService.isBranchMerged(
          cwd,
          branchName,
          overview.currentBranch,
        );
        if (!mergedInHead.merged) {
          return {
            ok: false,
            errorCode: 'BRANCH_NOT_MERGED',
            overview,
            message: `La branche "${branchName}" est fusionnée dans "${referenceBranch}", mais pas dans la branche active "${overview.currentBranch}". Basculez d'abord sur "${referenceBranch}" pour la supprimer en toute sécurité.`,
          };
        }
      } catch (error: unknown) {
        return {
          ok: false,
          errorCode: toBranchErrorCode(error, 'BRANCH_DELETE_FAILED'),
          overview,
          message: toSafeMessage(error),
        };
      }
    }

    try {
      // Safe deletion only (strictly `git branch -d`, never `-D`).
      await this.gitService.deleteLocalBranch(cwd, branchName);
      const updated = await this.gitService.listBranches(cwd);
      return {
        ok: true,
        overview: updated,
        message: `Branche locale "${branchName}" supprimée avec succès.`,
      };
    } catch (error: unknown) {
      return {
        ok: false,
        errorCode: toBranchErrorCode(error, 'BRANCH_DELETE_FAILED'),
        message: toSafeMessage(error),
      };
    }
  }

  public async deleteRemoteBranch(
    cwd: string,
    branchName: string,
    options?: { readonly signal?: AbortSignal },
  ): Promise<BranchOperationResult> {
    const overview = await this.gitService.listBranches(cwd);

    if (overview.defaultBranch === branchName) {
      return {
        ok: false,
        errorCode: 'CANNOT_DELETE_DEFAULT_BRANCH',
        overview,
        message: `Suppression interdite : "${branchName}" est la branche par défaut protégée du dépôt distant.`,
      };
    }

    const remotes = await this.gitService.getRemotes(cwd);
    const origin = remotes.find((remote) => remote.name === 'origin');
    if (!origin) {
      return {
        ok: false,
        errorCode: 'NO_ORIGIN_REMOTE',
        overview,
        message: 'Aucun dépôt distant "origin" n’est configuré.',
      };
    }

    const authCheck = await this.getHttpsAuthToken(origin);
    if (authCheck.error) {
      return authCheck.error;
    }

    try {
      await this.gitService.deleteRemoteBranch(cwd, {
        remote: 'origin',
        branch: branchName,
        token: authCheck.token,
        signal: options?.signal,
      });
      const updated = await this.gitService.listBranches(cwd);
      return {
        ok: true,
        overview: updated,
        message: `Branche distante "origin/${branchName}" supprimée avec succès.`,
      };
    } catch (error: unknown) {
      return {
        ok: false,
        errorCode: toBranchErrorCode(error, 'PUSH_FAILED'),
        message: toSafeMessage(error, authCheck.token ? [authCheck.token] : []),
      };
    }
  }

  public async publishBranchToGitHub(
    cwd: string,
    branchName: string,
    options?: { readonly signal?: AbortSignal },
  ): Promise<BranchOperationResult> {
    const overview = await this.gitService.listBranches(cwd);
    const localBranch = overview.localBranches.find(
      (branch) => branch.name === branchName,
    );

    if (!localBranch) {
      return {
        ok: false,
        errorCode: 'BRANCH_NOT_FOUND',
        overview,
        message: `La branche locale "${branchName}" est introuvable.`,
      };
    }

    const remotes = await this.gitService.getRemotes(cwd);
    const origin = remotes.find((remote) => remote.name === 'origin');
    if (!origin) {
      return {
        ok: false,
        errorCode: 'NO_ORIGIN_REMOTE',
        overview,
        message:
          'Aucun dépôt distant "origin" n’est configuré. Publiez d’abord le projet sur GitHub.',
      };
    }

    const authCheck = await this.getHttpsAuthToken(origin);
    if (authCheck.error) {
      return authCheck.error;
    }

    try {
      await this.gitService.fetchRemote(cwd, {
        remote: 'origin',
        token: authCheck.token,
        signal: options?.signal,
      });

      await this.gitService.pushBranch(cwd, {
        remote: 'origin',
        branch: branchName,
        token: authCheck.token,
        signal: options?.signal,
      });

      const updated = await this.gitService.listBranches(cwd);
      return {
        ok: true,
        overview: updated,
        message: `Branche "${branchName}" publiée sur GitHub (origin/${branchName}) avec suivi configuré.`,
      };
    } catch (error: unknown) {
      return {
        ok: false,
        errorCode: toBranchErrorCode(error, 'PUSH_FAILED'),
        message: toSafeMessage(error, authCheck.token ? [authCheck.token] : []),
      };
    }
  }
}

export function createBranchManager(
  dependencies?: BranchManagerDependencies,
): BranchManager {
  return new BranchManager(dependencies);
}
