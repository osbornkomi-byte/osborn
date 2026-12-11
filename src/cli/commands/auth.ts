import type { Readable, Writable } from 'node:stream';

import {
  createAuthProgressSpinner,
  displayConnectedAccount,
  displayDeviceCodePrompt,
  displayDisconnectedAccount,
  displayPermissionsReport,
  promptConnectedAuthMenu,
  promptDisconnectedAuthMenu,
  promptLogoutConfirmation,
  type ProgressSpinnerHandle,
} from '../../prompts/auth.js';
import type { PromptIOOptions } from '../../prompts/main-menu.js';
import { redactSensitiveData } from '../../security/credential-manager.js';
import { createAuthService, type AuthService } from '../../services/auth.service.js';
import type {
  AuthFlowExitReason,
  AuthStatus,
  CommandDefinition,
  ConnectedAuthMenuAction,
  DeviceCodeResponse,
  DisconnectedAuthMenuAction,
  GitHubPermissionsInfo,
  GitHubUserProfile,
} from '../../types/index.js';
import { OsbornError } from '../../utils/errors.js';
import { createTerminalLogger, theme, type TerminalLogger } from '../../utils/logger.js';

export const authCommand: CommandDefinition = {
  name: 'auth',
  description: 'Gérer votre connexion GitHub',
};

export interface AuthFlowUI {
  showDisconnected(status?: AuthStatus): void;
  showConnected(user: GitHubUserProfile, permissions?: GitHubPermissionsInfo): void;
  showPermissions(permissions: GitHubPermissionsInfo): void;
  showDeviceCode(deviceCode: DeviceCodeResponse): void;
  selectDisconnectedAction(): Promise<DisconnectedAuthMenuAction | null>;
  selectConnectedAction(): Promise<ConnectedAuthMenuAction | null>;
  confirmLogout(): Promise<boolean | null>;
  createSpinner(): ProgressSpinnerHandle;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface RunAuthFlowOptions {
  readonly authService?: AuthService;
  readonly logger?: TerminalLogger;
  readonly ui?: AuthFlowUI;
  readonly io?: PromptIOOptions;
  readonly maxIterations?: number;
}

export interface RunAuthCommandOptions extends RunAuthFlowOptions {
  readonly input?: Readable & { isTTY?: boolean };
  readonly output?: Writable & { isTTY?: boolean };
  readonly forceInteractive?: boolean;
}

const DEFAULT_MAX_AUTH_ITERATIONS = 100;

export function createTerminalAuthUI(
  logger: TerminalLogger,
  io?: PromptIOOptions,
): AuthFlowUI {
  return {
    showDisconnected: (status?: AuthStatus): void => {
      displayDisconnectedAccount(status, logger);
    },
    showConnected: (user: GitHubUserProfile, permissions?: GitHubPermissionsInfo): void => {
      displayConnectedAccount(user, permissions, logger);
    },
    showPermissions: (permissions: GitHubPermissionsInfo): void => {
      displayPermissionsReport(permissions, logger);
    },
    showDeviceCode: (deviceCode: DeviceCodeResponse): void => {
      displayDeviceCodePrompt(deviceCode, logger);
    },
    selectDisconnectedAction: async () => promptDisconnectedAuthMenu(io),
    selectConnectedAction: async () => promptConnectedAuthMenu(io),
    confirmLogout: async () => promptLogoutConfirmation(io),
    createSpinner: () => createAuthProgressSpinner(io),
    info: (message: string): void => logger.info(message),
    warn: (message: string): void => logger.warn(message),
    error: (message: string): void => logger.error(message),
  };
}

export async function runAuthStatusCommand(options?: {
  readonly authService?: AuthService;
  readonly logger?: TerminalLogger;
}): Promise<AuthStatus> {
  const authService = options?.authService ?? createAuthService();
  const logger = options?.logger ?? createTerminalLogger();

  const status = await authService.getAuthStatus();
  if (status.authenticated && status.user) {
    displayConnectedAccount(status.user, status.permissions, logger);
  } else {
    displayDisconnectedAccount(status, logger);
  }

  return status;
}

export async function runAuthFlow(
  options: RunAuthFlowOptions = {},
): Promise<AuthFlowExitReason> {
  const authService = options.authService ?? createAuthService();
  const logger = options.logger ?? createTerminalLogger();
  const ui = options.ui ?? createTerminalAuthUI(logger, options.io);
  const maxIterations = Math.max(1, options.maxIterations ?? DEFAULT_MAX_AUTH_ITERATIONS);

  let status = await authService.getAuthStatus();
  let iterations = 0;
  let shouldShowStatusCard = true;

  while (iterations < maxIterations) {
    iterations += 1;

    if (status.authenticated && status.user) {
      if (shouldShowStatusCard) {
        ui.showConnected(status.user, status.permissions);
        shouldShowStatusCard = false;
      }

      const action = await ui.selectConnectedAction();
      if (action === null) {
        return 'cancelled';
      }

      if (action === 'back') {
        return 'back';
      }

      if (action === 'profile') {
        status = await authService.validateSession();
        shouldShowStatusCard = true;
        continue;
      }

      if (action === 'permissions') {
        status = await authService.validateSession();
        if (status.authenticated && status.permissions) {
          ui.showPermissions(status.permissions);
        } else {
          shouldShowStatusCard = true;
        }
        continue;
      }

      if (action === 'logout') {
        const confirmed = await ui.confirmLogout();
        if (confirmed === null) {
          return 'cancelled';
        }
        if (!confirmed) {
          ui.info('Déconnexion annulée. Votre session GitHub reste active.');
          continue;
        }

        try {
          await authService.logout();
          ui.info(
            theme.success(
              'Vous êtes maintenant déconnecté de GitHub. Aucun dépôt local ou distant n’a été modifié.',
            ),
          );
          status = {
            authenticated: false,
            message: "Vous n'êtes pas encore connecté.",
          };
          shouldShowStatusCard = true;
        } catch (error: unknown) {
          const message =
            error instanceof Error
              ? redactSensitiveData(error.message)
              : 'Impossible de supprimer la session locale.';
          ui.error(message);
        }
        continue;
      }
    } else {
      if (shouldShowStatusCard) {
        ui.showDisconnected(status);
        shouldShowStatusCard = false;
      }

      const action = await ui.selectDisconnectedAction();
      if (action === null) {
        return 'cancelled';
      }

      if (action === 'back') {
        return 'back';
      }

      if (action === 'check') {
        status = await authService.validateSession();
        shouldShowStatusCard = true;
        continue;
      }

      if (action === 'login') {
        const authAbortController = new AbortController();
        const externalSignal = options.io?.signal;

        const onExternalAbort = (): void => {
          authAbortController.abort();
        };
        if (externalSignal) {
          if (externalSignal.aborted) {
            return 'cancelled';
          }
          externalSignal.addEventListener('abort', onExternalAbort, { once: true });
        }

        const handleSigIntDuringLogin = (): void => {
          authAbortController.abort();
        };
        process.once('SIGINT', handleSigIntDuringLogin);

        const progress = ui.createSpinner();
        let spinnerActive = false;

        try {
          const authenticated = await authService.authenticate({
            signal: authAbortController.signal,
            onDeviceCode: (deviceCode) => {
              ui.showDeviceCode(deviceCode);
              progress.start(
                'En attente de validation sur GitHub dans votre navigateur...',
              );
              spinnerActive = true;
            },
            onPollStatus: (pollState, intervalSeconds) => {
              if (!spinnerActive) {
                return;
              }
              if (pollState === 'slow_down') {
                progress.update(
                  `Vérification en cours (intervalle ajusté à ${intervalSeconds}s)...`,
                );
              } else {
                progress.update(
                  'En attente de votre autorisation sur GitHub...',
                );
              }
            },
          });

          if (spinnerActive) {
            progress.stop(`Connecté en tant que @${authenticated.user.login}.`);
            spinnerActive = false;
          }

          status = {
            authenticated: true,
            user: authenticated.user,
            permissions: authenticated.permissions,
            needsReauthorization: !authenticated.permissions.hasRequiredScopes,
            message: 'Session GitHub active et valide.',
          };
          shouldShowStatusCard = true;
        } catch (error: unknown) {
          if (spinnerActive) {
            progress.fail('Connexion GitHub interrompue.');
            spinnerActive = false;
          }

          if (error instanceof OsbornError && error.code === 'AUTH_CANCELLED') {
            ui.warn('Connexion GitHub annulée.');
            if (externalSignal?.aborted) {
              return 'cancelled';
            }
            continue;
          }

          const message =
            error instanceof Error
              ? redactSensitiveData(error.message)
              : 'Échec de la connexion GitHub.';
          ui.error(message);
        } finally {
          process.off('SIGINT', handleSigIntDuringLogin);
          externalSignal?.removeEventListener('abort', onExternalAbort);
        }
      }
    }
  }

  return 'back';
}

export async function runAuthCommand(
  options: RunAuthCommandOptions = {},
): Promise<AuthFlowExitReason> {
  const logger = options.logger ?? createTerminalLogger();
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const isTTY = Boolean(input.isTTY && output.isTTY);

  if (!options.forceInteractive && !isTTY) {
    await runAuthStatusCommand({
      authService: options.authService,
      logger,
    });
    logger.warn(
      'Un terminal interactif (TTY) est requis pour gérer votre compte GitHub de manière interactive.',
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
    return await runAuthFlow({
      authService: options.authService,
      logger,
      ui: options.ui,
      io: {
        input,
        output,
        signal: abortController.signal,
      },
      maxIterations: options.maxIterations,
    });
  } finally {
    process.off('SIGINT', handleSigInt);
  }
}
