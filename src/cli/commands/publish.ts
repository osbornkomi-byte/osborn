import type { Readable, Writable } from 'node:stream';

import {
  createPublicationManager,
  type PublicationManager,
  type PublicationUI,
} from '../../core/publication-manager.js';
import { displayProjectAnalysis } from '../../prompts/analysis.js';
import { displayDisconnectedAccount } from '../../prompts/auth.js';
import { promptCommitCreation } from '../../prompts/commits.js';
import { promptYesNoConfirmation } from '../../prompts/confirmation.js';
import type { PromptIOOptions } from '../../prompts/main-menu.js';
import {
  displayGitignorePlan,
  displayPublicationResult,
  displayRepositorySummary,
  displaySecurityAudit,
  promptPostPublishAction,
  promptRepositoryConfig,
} from '../../prompts/repository.js';
import { createAuthService, type AuthService } from '../../services/auth.service.js';
import type {
  AuthStatus,
  CommandDefinition,
  CreatedGitHubRepository,
  GitignorePreparationPlan,
  ProjectAnalysisResult,
  PublicationResult,
  PublishFlowExitReason,
  RepositoryConfig,
  SecurityAuditSummary,
} from '../../types/index.js';
import { createTerminalLogger, type TerminalLogger } from '../../utils/logger.js';
import { openUrlInBrowser } from '../../utils/platform.js';
import { runAuthFlow } from './auth.js';

export const publishCommand: CommandDefinition = {
  name: 'publish',
  description: 'Publier un projet local sur GitHub pour la première fois',
};

export interface RunPublishFlowOptions {
  readonly cwd?: string;
  readonly logger?: TerminalLogger;
  readonly io?: PromptIOOptions;
  readonly authService?: AuthService;
  readonly publicationManager?: PublicationManager;
  readonly ui?: PublicationUI;
  readonly openBrowserFn?: (url: string) => Promise<boolean>;
}

export interface RunPublishCommandOptions extends RunPublishFlowOptions {
  readonly input?: Readable & { isTTY?: boolean };
  readonly output?: Writable & { isTTY?: boolean };
  readonly forceInteractive?: boolean;
}

export function createTerminalPublicationUI(
  logger: TerminalLogger,
  io?: PromptIOOptions,
  authService: AuthService = createAuthService(),
): PublicationUI {
  return {
    showAuthRequired: (status: AuthStatus): void => {
      displayDisconnectedAccount(status, logger);
    },
    confirmLoginNow: async () =>
      promptYesNoConfirmation(
        'Souhaitez-vous connecter votre compte GitHub maintenant ?',
        true,
        io,
      ),
    runLogin: async (): Promise<boolean> => {
      const outcome = await runAuthFlow({ authService, logger, io });
      if (outcome === 'cancelled') {
        return false;
      }
      return authService.isAuthenticated();
    },
    showAnalysisSummary: (analysis: ProjectAnalysisResult): void => {
      displayProjectAnalysis(analysis, logger);
    },
    confirmPublishProject: async (analysis: ProjectAnalysisResult) =>
      promptYesNoConfirmation(
        `Confirmez-vous vouloir publier le projet "${analysis.project.name}" sur GitHub ?`,
        true,
        io,
      ),
    showSecurityAudit: (audit: SecurityAuditSummary): void => {
      displaySecurityAudit(audit, logger);
    },
    confirmExcludeSecrets: async (secretFiles: readonly string[]) =>
      promptYesNoConfirmation(
        `Exclure ${secretFiles.length} fichier(s) sensible(s) via .gitignore avant publication ?`,
        true,
        io,
      ),
    confirmGitignorePlan: async (plan: GitignorePreparationPlan) => {
      displayGitignorePlan(plan, logger);
      return promptYesNoConfirmation(
        plan.exists
          ? 'Ajouter ces exclusions à la fin du fichier .gitignore existant ?'
          : 'Créer le fichier .gitignore avec ces exclusions ?',
        true,
        io,
      );
    },
    promptRepositoryConfig: async (defaultName: string) =>
      promptRepositoryConfig(defaultName, io),
    confirmRepositorySummary: async (
      config: RepositoryConfig,
      accountLogin: string,
    ) => {
      displayRepositorySummary(config, accountLogin, logger);
      return promptYesNoConfirmation(
        'Confirmez-vous la création de ce dépôt sur votre compte GitHub ?',
        true,
        io,
      );
    },
    confirmCommitCreation: async (
      pendingFiles: readonly string[],
      defaultMessage: string,
    ) => promptCommitCreation(pendingFiles, defaultMessage, io, logger),
    confirmReplaceOriginRemote: async (existingUrl: string, targetUrl: string) =>
      promptYesNoConfirmation(
        `Le remote "origin" pointe déjà vers ${existingUrl}. Le remplacer par ${targetUrl} ?`,
        false,
        io,
      ),
    confirmRetryPush: async (
      repository: CreatedGitHubRepository,
      _errorMessage: string,
    ) =>
      promptYesNoConfirmation(
        `Réessayer l'envoi vers "${repository.fullName}" sans créer un second dépôt ?`,
        true,
        io,
      ),
    showPublicationResult: (result: PublicationResult): void => {
      displayPublicationResult(result, logger);
    },
    info: (message: string): void => logger.info(message),
    warn: (message: string): void => logger.warn(message),
    error: (message: string): void => logger.error(message),
  };
}

export async function runPublishFlow(
  options: RunPublishFlowOptions = {},
): Promise<PublishFlowExitReason> {
  const logger = options.logger ?? createTerminalLogger();
  const authService = options.authService ?? createAuthService();
  const manager =
    options.publicationManager ?? createPublicationManager({ authService });
  const ui =
    options.ui ?? createTerminalPublicationUI(logger, options.io, authService);
  const openBrowser = options.openBrowserFn ?? openUrlInBrowser;

  const result = await manager.publish({
    cwd: options.cwd ?? process.cwd(),
    ui,
    signal: options.io?.signal,
  });

  if (result.status === 'cancelled') {
    if (options.io?.signal?.aborted) {
      return 'cancelled';
    }
    return 'back';
  }

  if (result.status === 'published' && result.repository) {
    let stayOnResult = true;
    while (stayOnResult) {
      const nextAction = await promptPostPublishAction(options.io);
      if (nextAction === null) {
        return 'cancelled';
      }
      if (nextAction === 'open-browser') {
        const opened = await openBrowser(result.repository.htmlUrl);
        if (!opened) {
          logger.warn(
            `Impossible d'ouvrir le navigateur automatiquement. URL : ${result.repository.htmlUrl}`,
          );
        } else {
          logger.info('Ouverture du dépôt dans votre navigateur...');
        }
        continue;
      }
      stayOnResult = false;
      return nextAction === 'exit' ? 'exit' : 'back';
    }
  }

  return 'back';
}

export async function runPublishCommand(
  options: RunPublishCommandOptions = {},
): Promise<PublishFlowExitReason> {
  const logger = options.logger ?? createTerminalLogger();
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const isTTY = Boolean(input.isTTY && output.isTTY);

  if (!options.forceInteractive && !isTTY) {
    logger.warn(
      'Un terminal interactif (TTY) est requis pour effectuer une première publication guidée sur GitHub.',
    );
    return 'non-interactive';
  }

  const abortController = new AbortController();
  const handleSigInt = (): void => {
    if (!abortController.signal.aborted) {
      abortController.abort();
    }
  };
  process.once('SIGINT', handleSigInt);

  try {
    return await runPublishFlow({
      cwd: options.cwd,
      logger,
      authService: options.authService,
      publicationManager: options.publicationManager,
      ui: options.ui,
      openBrowserFn: options.openBrowserFn,
      io: {
        input,
        output,
        signal: abortController.signal,
      },
    });
  } finally {
    process.off('SIGINT', handleSigInt);
  }
}
