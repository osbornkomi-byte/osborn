import type { Readable, Writable } from 'node:stream';

import {
  createUpdateManager,
  type UpdateManager,
  type UpdateUI,
} from '../../core/update-manager.js';
import { displayDisconnectedAccount } from '../../prompts/auth.js';
import { promptYesNoConfirmation } from '../../prompts/confirmation.js';
import type { PromptIOOptions } from '../../prompts/main-menu.js';
import {
  displaySecurityAudit,
  promptPostPublishAction,
} from '../../prompts/repository.js';
import {
  displayDiffPreview,
  displayDivergenceWarning,
  displayUpdateResult,
  displayUpdateSummary,
  promptDivergenceResolution,
  promptUpdateCommitAction,
} from '../../prompts/update.js';
import { createAuthService, type AuthService } from '../../services/auth.service.js';
import type {
  AuthStatus,
  CommandDefinition,
  RemoteSyncStatus,
  SecurityAuditSummary,
  UpdateFlowExitReason,
  UpdateRepositorySummary,
  UpdateResult,
  WorkingTreeChanges,
} from '../../types/index.js';
import { createTerminalLogger, type TerminalLogger } from '../../utils/logger.js';
import { openUrlInBrowser } from '../../utils/platform.js';
import { runAuthFlow } from './auth.js';

export const updateCommand: CommandDefinition = {
  name: 'update',
  description: 'Mettre à jour un projet existant sur GitHub',
};

export interface RunUpdateFlowOptions {
  readonly cwd?: string;
  readonly logger?: TerminalLogger;
  readonly io?: PromptIOOptions;
  readonly authService?: AuthService;
  readonly updateManager?: UpdateManager;
  readonly ui?: UpdateUI;
  readonly openBrowserFn?: (url: string) => Promise<boolean>;
}

export interface RunUpdateCommandOptions extends RunUpdateFlowOptions {
  readonly input?: Readable & { isTTY?: boolean };
  readonly output?: Writable & { isTTY?: boolean };
  readonly forceInteractive?: boolean;
}

export function createTerminalUpdateUI(
  logger: TerminalLogger,
  io?: PromptIOOptions,
  authService: AuthService = createAuthService(),
): UpdateUI {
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
    showUpdateSummary: (summary: UpdateRepositorySummary): void => {
      displayUpdateSummary(summary, logger);
    },
    confirmViewDiff: async () =>
      promptYesNoConfirmation(
        'Souhaitez-vous consulter le détail des modifications (diff) avant de continuer ?',
        false,
        io,
      ),
    showDiffPreview: (diff: string): void => {
      displayDiffPreview(diff, logger);
    },
    showSecurityAudit: (audit: SecurityAuditSummary): void => {
      displaySecurityAudit(audit, logger);
    },
    promptCommitAction: async (
      changes: WorkingTreeChanges,
      suggestedMessage: string,
    ) => promptUpdateCommitAction(changes, suggestedMessage, io),
    showDivergenceWarning: (sync: RemoteSyncStatus, branch: string): void => {
      displayDivergenceWarning(sync, branch, logger);
    },
    promptDivergenceResolution: async (sync: RemoteSyncStatus, branch: string) =>
      promptDivergenceResolution(sync, branch, io),
    confirmPush: async (summary: UpdateRepositorySummary, commitsToPush: number) =>
      promptYesNoConfirmation(
        `Envoyer ${commitsToPush} commit(s) sur la branche "${summary.branch}" vers GitHub ?`,
        true,
        io,
      ),
    showUpdateResult: (result: UpdateResult): void => {
      displayUpdateResult(result, logger);
    },
    info: (message: string): void => logger.info(message),
    warn: (message: string): void => logger.warn(message),
    error: (message: string): void => logger.error(message),
  };
}

export async function runUpdateFlow(
  options: RunUpdateFlowOptions = {},
): Promise<UpdateFlowExitReason> {
  const logger = options.logger ?? createTerminalLogger();
  const authService = options.authService ?? createAuthService();
  const manager =
    options.updateManager ?? createUpdateManager({ authService });
  const ui =
    options.ui ?? createTerminalUpdateUI(logger, options.io, authService);
  const openBrowser = options.openBrowserFn ?? openUrlInBrowser;

  const result = await manager.update({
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

  if (result.status === 'updated' && result.remote) {
    const repoUrl =
      result.remote.isGitHub && result.remote.owner && result.remote.repository
        ? `https://github.com/${result.remote.owner}/${result.remote.repository}`
        : result.remote.url;

    let stayOnResult = true;
    while (stayOnResult) {
      const nextAction = await promptPostPublishAction(options.io);
      if (nextAction === null) {
        return 'cancelled';
      }
      if (nextAction === 'open-browser') {
        const opened = await openBrowser(repoUrl);
        if (!opened) {
          logger.warn(
            `Impossible d'ouvrir le navigateur automatiquement. URL : ${repoUrl}`,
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

export async function runUpdateCommand(
  options: RunUpdateCommandOptions = {},
): Promise<UpdateFlowExitReason> {
  const logger = options.logger ?? createTerminalLogger();
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const isTTY = Boolean(input.isTTY && output.isTTY);

  if (!options.forceInteractive && !isTTY) {
    logger.warn(
      'Un terminal interactif (TTY) est requis pour mettre à jour un projet sur GitHub de manière guidée.',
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
    return await runUpdateFlow({
      cwd: options.cwd,
      logger,
      authService: options.authService,
      updateManager: options.updateManager,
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
