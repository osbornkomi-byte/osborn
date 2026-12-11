import {
  createCredentialManager,
  redactSensitiveData,
  type CredentialManager,
} from '../security/credential-manager.js';
import { validateCommitMessage } from '../security/validation.js';
import { createAuthService, type AuthService } from '../services/auth.service.js';
import { createGitService, type GitService } from '../services/git.service.js';
import { createGitHubService, type GitHubService } from '../services/github.service.js';
import type {
  AuthStatus,
  DivergenceResolutionAction,
  ProjectAnalysisResult,
  RemoteSyncStatus,
  SecurityAuditSummary,
  UpdateErrorCode,
  UpdateRepositorySummary,
  UpdateResult,
  WorkingTreeChanges,
} from '../types/index.js';
import { OsbornError } from '../utils/errors.js';
import { createProjectAnalyzer, type ProjectAnalyzer } from './project-analyzer.js';

export interface UpdateUI {
  showAuthRequired(status: AuthStatus): void;
  confirmLoginNow(): Promise<boolean | null>;
  runLogin(): Promise<boolean>;
  showUpdateSummary(summary: UpdateRepositorySummary): void;
  confirmViewDiff(): Promise<boolean | null>;
  showDiffPreview(diff: string): void;
  showSecurityAudit(audit: SecurityAuditSummary): void;
  promptCommitAction(
    changes: WorkingTreeChanges,
    suggestedMessage: string,
  ): Promise<{ readonly confirmed: boolean; readonly message: string } | null>;
  showDivergenceWarning(sync: RemoteSyncStatus, branch: string): void;
  promptDivergenceResolution(
    sync: RemoteSyncStatus,
    branch: string,
  ): Promise<DivergenceResolutionAction | null>;
  confirmPush(
    summary: UpdateRepositorySummary,
    commitsToPush: number,
  ): Promise<boolean | null>;
  showUpdateResult(result: UpdateResult): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface UpdateManagerDependencies {
  readonly authService?: AuthService;
  readonly credentialManager?: CredentialManager;
  readonly projectAnalyzer?: ProjectAnalyzer;
  readonly gitService?: GitService;
  readonly githubService?: GitHubService;
}

export interface RunUpdateOptions {
  readonly cwd?: string;
  readonly ui: UpdateUI;
  readonly signal?: AbortSignal;
}

function toUpdateErrorCode(error: unknown, fallback: UpdateErrorCode): UpdateErrorCode {
  if (error instanceof OsbornError) {
    return error.code as UpdateErrorCode;
  }
  return fallback;
}

function toSafeErrorMessage(error: unknown, secrets: readonly string[] = []): string {
  const raw = error instanceof Error ? error.message : String(error);
  return redactSensitiveData(raw, secrets);
}

/**
 * Generates a readable French default commit message summarizing local changes.
 */
export function suggestCommitMessage(changes: WorkingTreeChanges): string {
  if (!changes.hasChanges) {
    return 'Mise à jour du projet';
  }

  if (changes.totalChanges === 1) {
    if (changes.modified.length === 1 && changes.modified[0]) {
      return `Mise à jour de ${changes.modified[0]}`;
    }
    if (changes.added.length === 1 && changes.added[0]) {
      return `Ajout de ${changes.added[0]}`;
    }
    if (changes.deleted.length === 1 && changes.deleted[0]) {
      return `Suppression de ${changes.deleted[0]}`;
    }
    if (changes.renamed.length === 1 && changes.renamed[0]) {
      return `Renommage de ${changes.renamed[0].from} vers ${changes.renamed[0].to}`;
    }
  }

  const parts: string[] = [];
  if (changes.added.length > 0) {
    parts.push(`ajout de ${changes.added.length} fichier(s)`);
  }
  if (changes.modified.length > 0) {
    parts.push(`mise à jour de ${changes.modified.length} fichier(s)`);
  }
  if (changes.deleted.length > 0) {
    parts.push(`suppression de ${changes.deleted.length} fichier(s)`);
  }
  if (changes.renamed.length > 0) {
    parts.push(`renommage de ${changes.renamed.length} fichier(s)`);
  }

  if (parts.length === 0) {
    return 'Mise à jour du projet';
  }

  const joined = parts.join(', ');
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

export class UpdateManager {
  private readonly authService: AuthService;
  private readonly credentialManager: CredentialManager;
  private readonly projectAnalyzer: ProjectAnalyzer;
  private readonly gitService: GitService;
  private readonly githubService: GitHubService;

  public constructor(dependencies: UpdateManagerDependencies = {}) {
    this.credentialManager =
      dependencies.credentialManager ?? createCredentialManager();
    this.githubService = dependencies.githubService ?? createGitHubService();
    this.authService =
      dependencies.authService ??
      createAuthService({
        credentialManager: this.credentialManager,
        githubService: this.githubService,
      });
    this.projectAnalyzer = dependencies.projectAnalyzer ?? createProjectAnalyzer();
    this.gitService = dependencies.gitService ?? createGitService();
  }

  private async buildSecurityAudit(
    cwd: string,
    analysis: ProjectAnalysisResult,
  ): Promise<SecurityAuditSummary> {
    const trackedSet = new Set(await this.gitService.getTrackedFiles(cwd));
    const uniqueFiles = [
      ...new Set(analysis.secrets.findings.map((finding) => finding.filePath)),
    ].sort((a, b) => a.localeCompare(b));

    const trackedSecretFiles: string[] = [];
    const unignoredSecretFiles: string[] = [];
    const ignoredSecretFiles: string[] = [];

    for (const filePath of uniqueFiles) {
      if (trackedSet.has(filePath)) {
        trackedSecretFiles.push(filePath);
        continue;
      }

      const ignored = await this.gitService.isPathIgnored(cwd, filePath);
      if (ignored) {
        ignoredSecretFiles.push(filePath);
      } else {
        unignoredSecretFiles.push(filePath);
      }
    }

    return {
      findings: analysis.secrets.findings,
      trackedSecretFiles,
      unignoredSecretFiles,
      ignoredSecretFiles,
      hasBlockingHistoryRisk: trackedSecretFiles.length > 0,
      hasUnignoredSecrets: unignoredSecretFiles.length > 0,
    };
  }

  public async update(options: RunUpdateOptions): Promise<UpdateResult> {
    const cwd = options.cwd ?? process.cwd();
    const { ui, signal } = options;

    // 1. Vérifier la connexion GitHub et les autorisations
    let authStatus = await this.authService.getAuthStatus();

    if (!authStatus.authenticated) {
      ui.showAuthRequired(authStatus);
      const wantsLogin = await ui.confirmLoginNow();
      if (wantsLogin === null) {
        return {
          status: 'cancelled',
          commitCreated: false,
          pushedCommits: 0,
          syncedRemoteChanges: false,
          errorCode: 'PUBLICATION_CANCELLED',
          errorMessage: 'Mise à jour annulée.',
        };
      }

      if (!wantsLogin) {
        const message =
          authStatus.message ?? 'Connexion GitHub requise pour mettre à jour ce projet.';
        return {
          status: 'blocked',
          commitCreated: false,
          pushedCommits: 0,
          syncedRemoteChanges: false,
          errorCode: authStatus.errorCode ?? 'AUTH_INVALID_TOKEN',
          errorMessage: message,
        };
      }

      const loggedIn = await ui.runLogin();
      if (!loggedIn) {
        return {
          status: 'cancelled',
          commitCreated: false,
          pushedCommits: 0,
          syncedRemoteChanges: false,
          errorCode: 'PUBLICATION_CANCELLED',
          errorMessage: 'Connexion GitHub non finalisée. Mise à jour annulée.',
        };
      }

      authStatus = await this.authService.getAuthStatus();
      if (!authStatus.authenticated) {
        return {
          status: 'blocked',
          commitCreated: false,
          pushedCommits: 0,
          syncedRemoteChanges: false,
          errorCode: authStatus.errorCode ?? 'AUTH_INVALID_TOKEN',
          errorMessage:
            authStatus.message ?? 'Session GitHub invalide après connexion.',
        };
      }
    }

    if (!authStatus.user) {
      return {
        status: 'blocked',
        commitCreated: false,
        pushedCommits: 0,
        syncedRemoteChanges: false,
        errorCode: 'AUTH_USER_NOT_FOUND',
        errorMessage: 'Impossible de déterminer le compte GitHub connecté.',
      };
    }

    if (authStatus.permissions && !authStatus.permissions.hasRequiredScopes) {
      const missing = authStatus.permissions.missingScopes.join(', ');
      const message = `Permissions GitHub insuffisantes (manquantes : ${missing}). Reconnectez votre compte pour réautoriser OSBORN.`;
      ui.error(message);
      return {
        status: 'blocked',
        accountLogin: authStatus.user.login,
        commitCreated: false,
        pushedCommits: 0,
        syncedRemoteChanges: false,
        errorCode: 'AUTH_INSUFFICIENT_PERMISSIONS',
        errorMessage: message,
      };
    }

    const accountLogin = authStatus.user.login;

    // 2. Analyser le dépôt local existant
    const analysis = await this.projectAnalyzer.analyze(cwd);

    if (!analysis.project.accessible) {
      const message =
        analysis.project.error ?? 'Le répertoire du projet est inaccessible.';
      ui.error(message);
      return {
        status: 'failed',
        accountLogin,
        commitCreated: false,
        pushedCommits: 0,
        syncedRemoteChanges: false,
        errorCode: 'PROJECT_INACCESSIBLE',
        errorMessage: message,
      };
    }

    if (!analysis.git.isInstalled) {
      const message =
        analysis.git.diagnostic ??
        "Git n'est pas installé sur cette machine. Installez Git pour mettre à jour votre projet.";
      ui.error(message);
      return {
        status: 'blocked',
        accountLogin,
        commitCreated: false,
        pushedCommits: 0,
        syncedRemoteChanges: false,
        errorCode: 'GIT_NOT_INSTALLED',
        errorMessage: message,
      };
    }

    if (!analysis.git.isRepository || analysis.git.isNestedRepository) {
      const message =
        "Ce dossier n'est pas un dépôt Git initialisé. Utilisez d'abord « Première publication sur GitHub ».";
      ui.warn(message);
      return {
        status: 'blocked',
        accountLogin,
        commitCreated: false,
        pushedCommits: 0,
        syncedRemoteChanges: false,
        errorCode: 'NOT_A_GIT_REPOSITORY',
        errorMessage: message,
      };
    }

    if (analysis.git.isDetachedHead || !analysis.git.currentBranch) {
      const message =
        "Votre dépôt est en état HEAD détaché (aucune branche active). Placez-vous sur une branche avant d'envoyer des modifications.";
      ui.error(message);
      return {
        status: 'blocked',
        accountLogin,
        commitCreated: false,
        pushedCommits: 0,
        syncedRemoteChanges: false,
        errorCode: 'DETACHED_HEAD',
        errorMessage: message,
      };
    }

    const branch = analysis.git.currentBranch;
    const remotes = await this.gitService.getRemotes(cwd);
    const origin = remotes.find((remote) => remote.name === 'origin');

    if (!origin) {
      const message =
        'Aucun dépôt distant "origin" n\'est configuré. Utilisez « Première publication sur GitHub » pour associer ce projet à GitHub.';
      ui.warn(message);
      return {
        status: 'blocked',
        branch,
        accountLogin,
        commitCreated: false,
        pushedCommits: 0,
        syncedRemoteChanges: false,
        errorCode: 'NO_ORIGIN_REMOTE',
        errorMessage: message,
      };
    }

    const storedSession = await this.credentialManager.getSession();
    if (!storedSession?.token) {
      const message =
        'Session GitHub introuvable dans le trousseau sécurisé. Veuillez vous reconnecter.';
      ui.error(message);
      return {
        status: 'blocked',
        branch,
        remote: origin,
        accountLogin,
        commitCreated: false,
        pushedCommits: 0,
        syncedRemoteChanges: false,
        errorCode: 'AUTH_INVALID_TOKEN',
        errorMessage: message,
      };
    }

    const oauthToken = storedSession.token;
    const httpsToken = origin.transport === 'https' ? oauthToken : undefined;

    // Vérifier l'accessibilité du dépôt GitHub distant via Octokit lorsque le propriétaire/nom est connu
    if (origin.isGitHub && origin.owner && origin.repository) {
      try {
        const accessible = await this.githubService.repositoryExists(
          oauthToken,
          origin.owner,
          origin.repository,
        );
        if (!accessible) {
          const message = `Le dépôt GitHub "${origin.owner}/${origin.repository}" est introuvable ou inaccessible avec le compte @${accountLogin}.`;
          ui.error(message);
          return {
            status: 'blocked',
            branch,
            remote: origin,
            accountLogin,
            commitCreated: false,
            pushedCommits: 0,
            syncedRemoteChanges: false,
            errorCode: 'REMOTE_REPO_INACCESSIBLE',
            errorMessage: message,
          };
        }
      } catch (error: unknown) {
        const message = toSafeErrorMessage(error, [oauthToken]);
        ui.error(message);
        return {
          status: 'failed',
          branch,
          remote: origin,
          accountLogin,
          commitCreated: false,
          pushedCommits: 0,
          syncedRemoteChanges: false,
          errorCode: toUpdateErrorCode(error, 'REMOTE_REPO_INACCESSIBLE'),
          errorMessage: message,
        };
      }
    }

    // 3. Interroger réellement le dépôt distant (git fetch) sans supposer qu'il est synchronisé
    try {
      await this.gitService.fetchRemote(cwd, {
        remote: 'origin',
        token: httpsToken,
        signal,
      });
    } catch (error: unknown) {
      const code = toUpdateErrorCode(error, 'AUTH_NETWORK_ERROR');
      const message = toSafeErrorMessage(error, [oauthToken]);
      if (code === 'PUBLICATION_CANCELLED') {
        return {
          status: 'cancelled',
          branch,
          remote: origin,
          accountLogin,
          commitCreated: false,
          pushedCommits: 0,
          syncedRemoteChanges: false,
          errorCode: code,
          errorMessage: message,
        };
      }
      ui.error(message);
      return {
        status: 'failed',
        branch,
        remote: origin,
        accountLogin,
        commitCreated: false,
        pushedCommits: 0,
        syncedRemoteChanges: false,
        errorCode: code,
        errorMessage: message,
      };
    }

    const changes = await this.gitService.getWorkingTreeChanges(cwd);
    let sync = await this.gitService.getRemoteSyncStatus(cwd, {
      remote: 'origin',
      branch,
    });

    // 4. Aucune modification locale et dépôt déjà synchronisé
    if (!changes.hasChanges && sync.ahead === 0 && sync.behind === 0) {
      const message =
        'Votre projet est déjà à jour avec GitHub : aucune modification locale ni commit en attente.';
      ui.info(message);
      return {
        status: 'up-to-date',
        branch,
        remote: origin,
        accountLogin,
        commitCreated: false,
        pushedCommits: 0,
        syncedRemoteChanges: false,
        errorCode: 'NO_CHANGES_TO_PUSH',
        errorMessage: message,
      };
    }

    const summary: UpdateRepositorySummary = {
      projectName: analysis.project.name,
      path: analysis.project.path,
      branch,
      remote: origin,
      changes,
      sync,
    };

    // 5. Présentation claire des changements + consultation facultative du diff sécurisé
    ui.showUpdateSummary(summary);

    const securityAudit = await this.buildSecurityAudit(cwd, analysis);
    const secretFilePaths = [
      ...new Set(securityAudit.findings.map((finding) => finding.filePath)),
    ];

    if (changes.hasChanges) {
      const wantsDiff = await ui.confirmViewDiff();
      if (wantsDiff === null) {
        return {
          status: 'cancelled',
          branch,
          remote: origin,
          accountLogin,
          commitCreated: false,
          pushedCommits: 0,
          syncedRemoteChanges: false,
          errorCode: 'PUBLICATION_CANCELLED',
          errorMessage: 'Mise à jour annulée.',
        };
      }
      if (wantsDiff) {
        const safeDiff = await this.gitService.getSafeDiffPreview(cwd, {
          excludedPaths: secretFilePaths,
        });
        ui.showDiffPreview(safeDiff);
      }
    }

    // 6. Vérification stricte de sécurité (ne jamais modifier .gitignore silencieusement ni supprimer de fichiers)
    if (securityAudit.hasBlockingHistoryRisk) {
      ui.showSecurityAudit(securityAudit);
      const message =
        `Mise à jour bloquée : des fichiers sensibles sont déjà suivis dans Git (${securityAudit.trackedSecretFiles.join(', ')}). ` +
        "Retirez-les de l'historique Git et révoquez les clés concernées avant d'envoyer sur GitHub.";
      ui.error(message);
      return {
        status: 'blocked',
        branch,
        remote: origin,
        accountLogin,
        commitCreated: false,
        pushedCommits: 0,
        syncedRemoteChanges: false,
        errorCode: 'SECRETS_IN_GIT_HISTORY',
        errorMessage: message,
      };
    }

    if (securityAudit.hasUnignoredSecrets) {
      ui.showSecurityAudit(securityAudit);
      const message =
        `Mise à jour bloquée par sécurité : des fichiers potentiellement sensibles ne sont pas exclus par .gitignore (${securityAudit.unignoredSecretFiles.join(', ')}). ` +
        'Ajoutez-les explicitement à votre .gitignore ou retirez les informations sensibles avant de continuer.';
      ui.error(message);
      return {
        status: 'blocked',
        branch,
        remote: origin,
        accountLogin,
        commitCreated: false,
        pushedCommits: 0,
        syncedRemoteChanges: false,
        errorCode: 'SECRETS_DETECTED',
        errorMessage: message,
      };
    }

    // 7. Gestion des commits (sans commit vide et sans jamais modifier d'anciens commits)
    let commitCreated = false;
    let commitHash: string | undefined;

    if (changes.hasChanges) {
      const suggestedMessage = suggestCommitMessage(changes);
      const commitAction = await ui.promptCommitAction(changes, suggestedMessage);

      if (!commitAction || !commitAction.confirmed) {
        return {
          status: 'cancelled',
          branch,
          remote: origin,
          accountLogin,
          commitCreated: false,
          pushedCommits: 0,
          syncedRemoteChanges: false,
          errorCode: 'PUBLICATION_CANCELLED',
          errorMessage: 'Création du commit annulée. Aucune modification envoyée.',
        };
      }

      const msgCheck = validateCommitMessage(commitAction.message);
      if (!msgCheck.valid || !msgCheck.value) {
        const message = msgCheck.errors?.[0] ?? 'Message de commit invalide.';
        ui.error(message);
        return {
          status: 'failed',
          branch,
          remote: origin,
          accountLogin,
          commitCreated: false,
          pushedCommits: 0,
          syncedRemoteChanges: false,
          errorCode: 'COMMIT_FAILED',
          errorMessage: message,
        };
      }

      try {
        await this.gitService.stageAllChanges(cwd);
        const hasStaged = await this.gitService.hasStagedChanges(cwd);

        if (!hasStaged) {
          if (sync.ahead === 0 && sync.behind === 0) {
            const message =
              'Aucune modification indexée à enregistrer : commit vide évité.';
            ui.warn(message);
            return {
              status: 'up-to-date',
              branch,
              remote: origin,
              accountLogin,
              commitCreated: false,
              pushedCommits: 0,
              syncedRemoteChanges: false,
              errorCode: 'EMPTY_COMMIT_AVOIDED',
              errorMessage: message,
            };
          }
        } else {
          const commitResult = await this.gitService.createCommit(
            cwd,
            msgCheck.value,
          );
          commitCreated = commitResult.created;
          commitHash = commitResult.hash;
        }
      } catch (error: unknown) {
        const message = toSafeErrorMessage(error);
        ui.error(message);
        return {
          status: 'failed',
          branch,
          remote: origin,
          accountLogin,
          commitCreated: false,
          pushedCommits: 0,
          syncedRemoteChanges: false,
          errorCode: toUpdateErrorCode(error, 'COMMIT_FAILED'),
          errorMessage: message,
        };
      }
    }

    // 8. Synchronisation avec GitHub avant le push (détection de divergence / commits distants absents)
    sync = await this.gitService.getRemoteSyncStatus(cwd, {
      remote: 'origin',
      branch,
    });
    let syncedRemoteChanges = false;

    if (sync.behind > 0) {
      ui.showDivergenceWarning(sync, branch);
      const resolution = await ui.promptDivergenceResolution(sync, branch);

      if (resolution !== 'pull-merge') {
        const message =
          'Envoi interrompu pour préserver vos commits : le dépôt GitHub contient des modifications absentes localement.';
        ui.warn(message);
        return {
          status: 'blocked',
          branch,
          remote: origin,
          accountLogin,
          commitCreated,
          commitHash,
          pushedCommits: 0,
          syncedRemoteChanges: false,
          errorCode: 'REMOTE_DIVERGED',
          errorMessage: message,
        };
      }

      try {
        await this.gitService.pullRemoteChanges(cwd, {
          remote: 'origin',
          branch,
          token: httpsToken,
          signal,
        });
        syncedRemoteChanges = true;
      } catch (error: unknown) {
        const code = toUpdateErrorCode(error, 'SYNC_CONFLICT');
        const message = toSafeErrorMessage(error, [oauthToken]);
        if (code === 'PUBLICATION_CANCELLED') {
          return {
            status: 'cancelled',
            branch,
            remote: origin,
            accountLogin,
            commitCreated,
            commitHash,
            pushedCommits: 0,
            syncedRemoteChanges: false,
            errorCode: code,
            errorMessage: message,
          };
        }
        ui.error(message);
        return {
          status: 'failed',
          branch,
          remote: origin,
          accountLogin,
          commitCreated,
          commitHash,
          pushedCommits: 0,
          syncedRemoteChanges: false,
          errorCode: code,
          errorMessage: message,
        };
      }

      sync = await this.gitService.getRemoteSyncStatus(cwd, {
        remote: 'origin',
        branch,
      });
    }

    if (sync.ahead === 0) {
      const message = syncedRemoteChanges
        ? 'Modifications distantes récupérées avec succès. Aucun nouveau commit local à envoyer.'
        : 'Votre projet est déjà synchronisé avec GitHub.';
      ui.info(message);
      return {
        status: 'up-to-date',
        branch,
        remote: origin,
        accountLogin,
        commitCreated,
        commitHash,
        pushedCommits: 0,
        syncedRemoteChanges,
      };
    }

    // 9. Confirmation et envoi sécurisé (GIT_ASKPASS)
    const updatedSummary: UpdateRepositorySummary = {
      ...summary,
      sync,
    };

    const pushConfirmed = await ui.confirmPush(updatedSummary, sync.ahead);
    if (!pushConfirmed) {
      return {
        status: 'cancelled',
        branch,
        remote: origin,
        accountLogin,
        commitCreated,
        commitHash,
        pushedCommits: 0,
        syncedRemoteChanges,
        errorCode: 'PUBLICATION_CANCELLED',
        errorMessage:
          commitCreated
            ? 'Envoi annulé. Votre commit local a été conservé.'
            : 'Envoi annulé.',
      };
    }

    try {
      await this.gitService.pushBranch(cwd, {
        remote: 'origin',
        branch,
        token: httpsToken,
        signal,
      });
    } catch (error: unknown) {
      const code = toUpdateErrorCode(error, 'PUSH_FAILED');
      const message = toSafeErrorMessage(error, [oauthToken]);
      if (code === 'PUBLICATION_CANCELLED') {
        return {
          status: 'cancelled',
          branch,
          remote: origin,
          accountLogin,
          commitCreated,
          commitHash,
          pushedCommits: 0,
          syncedRemoteChanges,
          errorCode: code,
          errorMessage: message,
        };
      }
      ui.error(message);
      return {
        status: 'failed',
        branch,
        remote: origin,
        accountLogin,
        commitCreated,
        commitHash,
        pushedCommits: 0,
        syncedRemoteChanges,
        errorCode: code,
        errorMessage: message,
      };
    }

    const result: UpdateResult = {
      status: 'updated',
      branch,
      remote: origin,
      accountLogin,
      commitCreated,
      commitHash,
      pushedCommits: sync.ahead,
      syncedRemoteChanges,
    };

    ui.showUpdateResult(result);
    return result;
  }
}

export function createUpdateManager(
  dependencies?: UpdateManagerDependencies,
): UpdateManager {
  return new UpdateManager(dependencies);
}
