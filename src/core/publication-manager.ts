import { basename } from 'node:path';

import {
  createCredentialManager,
  redactSensitiveData,
  type CredentialManager,
} from '../security/credential-manager.js';
import {
  suggestRepositoryName,
  validateCommitMessage,
  validateRepositoryDescription,
  validateRepositoryName,
} from '../security/validation.js';
import { createAuthService, type AuthService } from '../services/auth.service.js';
import { createGitService, type GitService } from '../services/git.service.js';
import { createGitHubService, type GitHubService } from '../services/github.service.js';
import type {
  AuthStatus,
  CreatedGitHubRepository,
  GitignorePreparationPlan,
  ProjectAnalysisResult,
  PublicationErrorCode,
  PublicationResult,
  PublicationStepsSummary,
  RepositoryConfig,
  SecurityAuditSummary,
} from '../types/index.js';
import { OsbornError } from '../utils/errors.js';
import { createProjectAnalyzer, type ProjectAnalyzer } from './project-analyzer.js';

export interface PublicationUI {
  showAuthRequired(status: AuthStatus): void;
  confirmLoginNow(): Promise<boolean | null>;
  runLogin(): Promise<boolean>;
  showAnalysisSummary(analysis: ProjectAnalysisResult): void;
  confirmPublishProject(analysis: ProjectAnalysisResult): Promise<boolean | null>;
  showSecurityAudit(audit: SecurityAuditSummary): void;
  confirmExcludeSecrets(secretFiles: readonly string[]): Promise<boolean | null>;
  confirmGitignorePlan(plan: GitignorePreparationPlan): Promise<boolean | null>;
  promptRepositoryConfig(defaultName: string): Promise<RepositoryConfig | null>;
  confirmRepositorySummary(
    config: RepositoryConfig,
    accountLogin: string,
  ): Promise<boolean | null>;
  confirmCommitCreation(
    pendingFiles: readonly string[],
    defaultMessage: string,
  ): Promise<{ readonly confirmed: boolean; readonly message: string } | null>;
  confirmReplaceOriginRemote(
    existingUrl: string,
    targetUrl: string,
  ): Promise<boolean | null>;
  confirmRetryPush(
    repository: CreatedGitHubRepository,
    errorMessage: string,
  ): Promise<boolean | null>;
  showPublicationResult(result: PublicationResult): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface PublicationManagerDependencies {
  readonly authService?: AuthService;
  readonly credentialManager?: CredentialManager;
  readonly projectAnalyzer?: ProjectAnalyzer;
  readonly gitService?: GitService;
  readonly githubService?: GitHubService;
  readonly maxPushRetries?: number;
}

export interface PublishOptions {
  readonly cwd?: string;
  readonly ui: PublicationUI;
  readonly signal?: AbortSignal;
  /**
   * Optional already-created repository to resume a previously failed push without creating a duplicate repository.
   */
  readonly existingRepository?: CreatedGitHubRepository;
}

const DEFAULT_COMMIT_MESSAGE = 'Initial commit';
const DEFAULT_MAX_PUSH_RETRIES = 3;

function toPublicationErrorCode(
  error: unknown,
  fallback: PublicationErrorCode,
): PublicationErrorCode {
  if (error instanceof OsbornError) {
    return error.code as PublicationErrorCode;
  }
  return fallback;
}

function toSafeErrorMessage(error: unknown, secrets: readonly string[] = []): string {
  const raw = error instanceof Error ? error.message : String(error);
  return redactSensitiveData(raw, secrets);
}

export class PublicationManager {
  private readonly authService: AuthService;
  private readonly credentialManager: CredentialManager;
  private readonly projectAnalyzer: ProjectAnalyzer;
  private readonly gitService: GitService;
  private readonly githubService: GitHubService;
  private readonly maxPushRetries: number;

  public constructor(dependencies: PublicationManagerDependencies = {}) {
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
    this.maxPushRetries = Math.max(1, dependencies.maxPushRetries ?? DEFAULT_MAX_PUSH_RETRIES);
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

  public async publish(options: PublishOptions): Promise<PublicationResult> {
    const cwd = options.cwd ?? process.cwd();
    const { ui, signal } = options;

    let steps: PublicationStepsSummary = {
      analyzed: false,
      securityVerified: false,
      repositoryCreated: Boolean(options.existingRepository),
      commitPrepared: false,
      commitReused: false,
      pushed: false,
    };

    // ÉTAPE A — Vérifier la connexion GitHub
    let authStatus = await this.authService.getAuthStatus();

    if (!authStatus.authenticated) {
      ui.showAuthRequired(authStatus);
      const wantsLogin = await ui.confirmLoginNow();
      if (wantsLogin === null) {
        return {
          status: 'cancelled',
          steps,
          errorCode: 'PUBLICATION_CANCELLED',
          errorMessage: 'Publication annulée.',
        };
      }

      if (!wantsLogin) {
        const message =
          authStatus.message ?? 'Connexion GitHub requise avant de publier.';
        return {
          status: 'blocked',
          steps,
          errorCode: authStatus.errorCode ?? 'AUTH_INVALID_TOKEN',
          errorMessage: message,
        };
      }

      const loggedIn = await ui.runLogin();
      if (!loggedIn) {
        return {
          status: 'cancelled',
          steps,
          errorCode: 'PUBLICATION_CANCELLED',
          errorMessage: 'Connexion GitHub non finalisée. Publication interrompue.',
        };
      }

      authStatus = await this.authService.getAuthStatus();
      if (!authStatus.authenticated) {
        return {
          status: 'blocked',
          steps,
          errorCode: authStatus.errorCode ?? 'AUTH_INVALID_TOKEN',
          errorMessage:
            authStatus.message ?? 'Session GitHub invalide après connexion.',
        };
      }
    }

    if (!authStatus.user) {
      return {
        status: 'blocked',
        steps,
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
        steps,
        accountLogin: authStatus.user.login,
        errorCode: 'AUTH_INSUFFICIENT_PERMISSIONS',
        errorMessage: message,
      };
    }

    const accountLogin = authStatus.user.login;

    // ÉTAPE B — Analyser le projet (sans rien modifier)
    const analysis = await this.projectAnalyzer.analyze(cwd);
    steps = { ...steps, analyzed: true };

    if (!analysis.project.accessible) {
      const message =
        analysis.project.error ?? 'Le répertoire du projet est inaccessible.';
      ui.error(message);
      return {
        status: 'failed',
        steps,
        accountLogin,
        errorCode: 'PROJECT_INACCESSIBLE',
        errorMessage: message,
      };
    }

    if (!analysis.project.hasFiles) {
      const message =
        'Le dossier du projet est vide : ajoutez au moins un fichier avant de publier sur GitHub.';
      ui.warn(message);
      return {
        status: 'blocked',
        steps,
        accountLogin,
        errorCode: 'PROJECT_EMPTY',
        errorMessage: message,
      };
    }

    if (!analysis.git.isInstalled) {
      const message =
        analysis.git.diagnostic ??
        "Git n'est pas installé sur cette machine. Installez Git avant de publier.";
      ui.error(message);
      return {
        status: 'blocked',
        steps,
        accountLogin,
        errorCode: 'GIT_NOT_INSTALLED',
        errorMessage: message,
      };
    }

    ui.showAnalysisSummary(analysis);
    const confirmProject = await ui.confirmPublishProject(analysis);
    if (!confirmProject) {
      return {
        status: 'cancelled',
        steps,
        accountLogin,
        errorCode: 'PUBLICATION_CANCELLED',
        errorMessage: 'Publication annulée par l’utilisateur.',
      };
    }

    // ÉTAPE C — Vérification de sécurité
    const securityAudit = await this.buildSecurityAudit(cwd, analysis);

    if (securityAudit.hasBlockingHistoryRisk) {
      ui.showSecurityAudit(securityAudit);
      const message =
        `Des fichiers sensibles sont déjà suivis par Git (${securityAudit.trackedSecretFiles.join(', ')}). ` +
        "Les ajouter à .gitignore ne suffit pas à les retirer de l'historique Git. Retirez-les de l'historique ou révoquez les clés avant de publier.";
      ui.error(message);
      return {
        status: 'blocked',
        steps,
        accountLogin,
        errorCode: 'SECRETS_IN_GIT_HISTORY',
        errorMessage: message,
      };
    }

    let extraSecretExclusions: string[] = [];

    if (securityAudit.hasUnignoredSecrets) {
      ui.showSecurityAudit(securityAudit);
      const shouldExclude = await ui.confirmExcludeSecrets(
        securityAudit.unignoredSecretFiles,
      );
      if (shouldExclude === null) {
        return {
          status: 'cancelled',
          steps,
          accountLogin,
          errorCode: 'PUBLICATION_CANCELLED',
          errorMessage: 'Publication annulée.',
        };
      }
      if (!shouldExclude) {
        const message =
          'Publication bloquée par sécurité : des fichiers potentiellement sensibles ne sont pas exclus de Git.';
        ui.error(message);
        return {
          status: 'blocked',
          steps,
          accountLogin,
          errorCode: 'SECRETS_DETECTED',
          errorMessage: message,
        };
      }

      extraSecretExclusions = [...securityAudit.unignoredSecretFiles];
    }

    const gitignorePlan = await this.gitService.planGitignoreAdditions(
      cwd,
      analysis,
      extraSecretExclusions,
    );

    let approvedGitignoreAdditions: readonly string[] = [];
    if (gitignorePlan.suggestedAdditions.length > 0) {
      const approveGitignore = await ui.confirmGitignorePlan(gitignorePlan);
      if (approveGitignore === null) {
        return {
          status: 'cancelled',
          steps,
          accountLogin,
          errorCode: 'PUBLICATION_CANCELLED',
          errorMessage: 'Publication annulée.',
        };
      }

      if (approveGitignore) {
        approvedGitignoreAdditions = gitignorePlan.suggestedAdditions;
      } else if (extraSecretExclusions.length > 0) {
        const message =
          'Publication bloquée : les exclusions de sécurité .gitignore ont été refusées alors que des fichiers sensibles seraient publiés.';
        ui.error(message);
        return {
          status: 'blocked',
          steps,
          accountLogin,
          errorCode: 'SECRETS_DETECTED',
          errorMessage: message,
        };
      }
    }

    steps = { ...steps, securityVerified: true };

    // ÉTAPE D — Configuration du dépôt GitHub (sauf si reprise d'un dépôt déjà créé)
    let repoConfig: RepositoryConfig | undefined;
    let repository: CreatedGitHubRepository | undefined = options.existingRepository;

    if (!repository) {
      const defaultRepoName = suggestRepositoryName(
        analysis.project.name || basename(analysis.project.path),
      );
      const promptedConfig = await ui.promptRepositoryConfig(defaultRepoName);
      if (!promptedConfig) {
        return {
          status: 'cancelled',
          steps,
          accountLogin,
          errorCode: 'PUBLICATION_CANCELLED',
          errorMessage: 'Publication annulée.',
        };
      }

      const nameValidation = validateRepositoryName(promptedConfig.name);
      if (!nameValidation.valid || !nameValidation.value) {
        const message =
          nameValidation.errors?.[0] ?? 'Le nom du dépôt GitHub est invalide.';
        ui.error(message);
        return {
          status: 'blocked',
          steps,
          accountLogin,
          errorCode: 'INVALID_REPO_NAME',
          errorMessage: message,
        };
      }

      const descValidation = validateRepositoryDescription(
        promptedConfig.description,
      );
      if (!descValidation.valid) {
        const message =
          descValidation.errors?.[0] ?? 'La description du dépôt est invalide.';
        ui.error(message);
        return {
          status: 'blocked',
          steps,
          accountLogin,
          errorCode: 'INVALID_REPO_NAME',
          errorMessage: message,
        };
      }

      repoConfig = {
        name: nameValidation.value,
        description: descValidation.value ?? '',
        visibility: promptedConfig.visibility,
      };

      const confirmedSummary = await ui.confirmRepositorySummary(
        repoConfig,
        accountLogin,
      );
      if (!confirmedSummary) {
        return {
          status: 'cancelled',
          steps,
          accountLogin,
          errorCode: 'PUBLICATION_CANCELLED',
          errorMessage: 'Création du dépôt annulée par l’utilisateur.',
        };
      }
    }

    // ÉTAPE E — Préparer Git localement (strictement dans cwd, non destructif)
    let targetBranch: string;
    const hasLocalRepo =
      analysis.git.isRepository && !analysis.git.isNestedRepository;

    if (!hasLocalRepo) {
      try {
        const initResult = await this.gitService.initRepository(cwd, 'main');
        targetBranch = initResult.branch;
      } catch (error: unknown) {
        const message = toSafeErrorMessage(error);
        ui.error(message);
        return {
          status: 'failed',
          steps,
          accountLogin,
          errorCode: toPublicationErrorCode(error, 'GIT_INIT_FAILED'),
          errorMessage: message,
        };
      }
    } else {
      targetBranch =
        analysis.git.currentBranch ??
        (await this.gitService.getCurrentBranch(cwd)) ??
        'main';
    }

    if (approvedGitignoreAdditions.length > 0) {
      await this.gitService.applyGitignoreAdditions(cwd, approvedGitignoreAdditions);
    }

    // Re-vérification stricte avant git add : aucun fichier sensible non ignoré ne doit être indexé.
    for (const secretFile of securityAudit.unignoredSecretFiles) {
      const nowIgnored = await this.gitService.isPathIgnored(cwd, secretFile);
      if (!nowIgnored) {
        const message = `Sécurité : le fichier sensible "${secretFile}" n'est toujours pas ignoré par Git. Publication interrompue.`;
        ui.error(message);
        return {
          status: 'blocked',
          steps,
          accountLogin,
          branch: targetBranch,
          errorCode: 'SECRETS_DETECTED',
          errorMessage: message,
        };
      }
    }

    const pendingFiles = await this.gitService.getFilesPendingCommit(cwd);
    const hasCommitsAlready = hasLocalRepo && analysis.git.hasCommits;

    if (pendingFiles.length > 0 || !hasCommitsAlready) {
      if (pendingFiles.length === 0 && !hasCommitsAlready) {
        const message =
          'Aucun fichier publiable détecté après exclusions : OSBORN ne crée jamais de commit vide.';
        ui.warn(message);
        return {
          status: 'blocked',
          steps,
          accountLogin,
          branch: targetBranch,
          errorCode: 'EMPTY_COMMIT_AVOIDED',
          errorMessage: message,
        };
      }

      const commitDecision = await ui.confirmCommitCreation(
        pendingFiles,
        DEFAULT_COMMIT_MESSAGE,
      );
      if (!commitDecision || !commitDecision.confirmed) {
        if (!hasCommitsAlready) {
          return {
            status: 'cancelled',
            steps,
            accountLogin,
            branch: targetBranch,
            errorCode: 'PUBLICATION_CANCELLED',
            errorMessage: 'Création du commit initial annulée.',
          };
        }
        // Existing repository already has commits; reuse existing history cleanly.
        steps = { ...steps, commitPrepared: true, commitReused: true };
      } else {
        const msgCheck = validateCommitMessage(commitDecision.message);
        if (!msgCheck.valid || !msgCheck.value) {
          const message =
            msgCheck.errors?.[0] ?? 'Message de commit invalide.';
          ui.error(message);
          return {
            status: 'failed',
            steps,
            accountLogin,
            branch: targetBranch,
            errorCode: 'COMMIT_FAILED',
            errorMessage: message,
          };
        }

        try {
          await this.gitService.stageAllChanges(cwd);
          const hasStaged = await this.gitService.hasStagedChanges(cwd);
          if (!hasStaged) {
            if (!hasCommitsAlready) {
              const message =
                'Aucune modification indexée à enregistrer : commit vide évité.';
              ui.warn(message);
              return {
                status: 'blocked',
                steps,
                accountLogin,
                branch: targetBranch,
                errorCode: 'EMPTY_COMMIT_AVOIDED',
                errorMessage: message,
              };
            }
            steps = { ...steps, commitPrepared: true, commitReused: true };
          } else {
            const commitResult = await this.gitService.createCommit(
              cwd,
              msgCheck.value,
            );
            steps = {
              ...steps,
              commitPrepared: commitResult.created || hasCommitsAlready,
              commitReused: !commitResult.created && hasCommitsAlready,
            };
          }
        } catch (error: unknown) {
          const message = toSafeErrorMessage(error);
          ui.error(message);
          return {
            status: 'failed',
            steps,
            accountLogin,
            branch: targetBranch,
            errorCode: toPublicationErrorCode(error, 'COMMIT_FAILED'),
            errorMessage: message,
          };
        }
      }
    } else {
      steps = { ...steps, commitPrepared: true, commitReused: true };
    }

    // Récupérer le jeton OAuth au dernier moment depuis le gestionnaire sécurisé.
    const storedSession = await this.credentialManager.getSession();
    if (!storedSession?.token) {
      const message =
        'Session GitHub introuvable dans le trousseau sécurisé. Reconnectez-vous avant de publier.';
      ui.error(message);
      return {
        status: 'blocked',
        steps,
        accountLogin,
        branch: targetBranch,
        errorCode: 'AUTH_INVALID_TOKEN',
        errorMessage: message,
      };
    }

    const oauthToken = storedSession.token;

    // ÉTAPE F — Création du dépôt GitHub personnel (uniquement si non déjà créé)
    if (!repository && repoConfig) {
      try {
        const exists = await this.githubService.repositoryExists(
          oauthToken,
          accountLogin,
          repoConfig.name,
        );
        if (exists) {
          const message = `Le dépôt "${accountLogin}/${repoConfig.name}" existe déjà sur GitHub. OSBORN ne l'écrasera pas ; choisissez un autre nom ou interrompez cette première publication.`;
          ui.error(message);
          return {
            status: 'blocked',
            steps,
            accountLogin,
            branch: targetBranch,
            errorCode: 'REPO_ALREADY_EXISTS',
            errorMessage: message,
          };
        }

        repository = await this.githubService.createPersonalRepository(
          oauthToken,
          repoConfig,
        );
        steps = { ...steps, repositoryCreated: true };
      } catch (error: unknown) {
        const message = toSafeErrorMessage(error, [oauthToken]);
        ui.error(message);
        return {
          status: 'failed',
          steps,
          accountLogin,
          branch: targetBranch,
          errorCode: toPublicationErrorCode(error, 'REPO_CREATION_FAILED'),
          errorMessage: message,
        };
      }
    }

    if (!repository) {
      return {
        status: 'failed',
        steps,
        accountLogin,
        branch: targetBranch,
        errorCode: 'REPO_CREATION_FAILED',
        errorMessage: 'Dépôt GitHub cible indisponible.',
      };
    }

    // ÉTAPE G — Configurer origin (sans écraser silencieusement) et pousser
    const remotes = await this.gitService.getRemotes(cwd);
    const existingOrigin = remotes.find((remote) => remote.name === 'origin');

    if (existingOrigin && existingOrigin.url !== repository.cloneUrl) {
      const replaceConfirmed = await ui.confirmReplaceOriginRemote(
        existingOrigin.url,
        repository.cloneUrl,
      );
      if (!replaceConfirmed) {
        const message = `Le remote "origin" pointe déjà vers ${existingOrigin.url}. Le dépôt GitHub ${repository.htmlUrl} a été conservé ; publication incomplète.`;
        ui.warn(message);
        return {
          status: 'partial',
          steps,
          repository,
          accountLogin,
          branch: targetBranch,
          errorCode: 'REMOTE_CONFLICT',
          errorMessage: message,
          canResumePush: true,
        };
      }

      await this.gitService.configureOriginRemote(cwd, repository.cloneUrl, {
        replaceExisting: true,
      });
    } else {
      await this.gitService.configureOriginRemote(cwd, repository.cloneUrl);
    }

    let pushAttempts = 0;
    while (pushAttempts < this.maxPushRetries) {
      pushAttempts += 1;
      try {
        await this.gitService.pushBranch(cwd, {
          remote: 'origin',
          branch: targetBranch,
          token: oauthToken,
          signal,
        });
        steps = { ...steps, pushed: true };
        break;
      } catch (error: unknown) {
        const errorCode = toPublicationErrorCode(error, 'PUSH_FAILED');
        const message = toSafeErrorMessage(error, [oauthToken]);

        if (errorCode === 'PUBLICATION_CANCELLED') {
          return {
            status: 'partial',
            steps,
            repository,
            accountLogin,
            branch: targetBranch,
            errorCode,
            errorMessage: `Push annulé. Le dépôt GitHub ${repository.htmlUrl} a été créé et conservé.`,
            canResumePush: true,
          };
        }

        ui.warn(
          `Le dépôt GitHub "${repository.fullName}" a bien été créé (${repository.htmlUrl}), mais l'envoi des fichiers a échoué : ${message}`,
        );

        const wantsRetry =
          pushAttempts < this.maxPushRetries
            ? await ui.confirmRetryPush(repository, message)
            : false;

        if (!wantsRetry) {
          return {
            status: 'partial',
            steps,
            repository,
            accountLogin,
            branch: targetBranch,
            errorCode,
            errorMessage: message,
            canResumePush: true,
          };
        }
      }
    }

    // ÉTAPE H — Résultat final
    const finalResult: PublicationResult = {
      status: 'published',
      steps,
      repository,
      accountLogin,
      branch: targetBranch,
    };

    ui.showPublicationResult(finalResult);
    return finalResult;
  }
}

export function createPublicationManager(
  dependencies?: PublicationManagerDependencies,
): PublicationManager {
  return new PublicationManager(dependencies);
}
