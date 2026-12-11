import { isCancel, select, spinner } from '@clack/prompts';

import { GITHUB_SCOPE_DESCRIPTIONS } from '../services/github.service.js';
import type {
  AuthStatus,
  ConnectedAuthMenuAction,
  DeviceCodeResponse,
  DisconnectedAuthMenuAction,
  GitHubPermissionsInfo,
  GitHubUserProfile,
  MenuOption,
} from '../types/index.js';
import { renderKeyValueList, renderStatusLine } from '../ui/panels.js';
import { createTerminalLogger, theme, type TerminalLogger } from '../utils/logger.js';
import type { PromptIOOptions } from './main-menu.js';

export const DISCONNECTED_AUTH_OPTIONS: readonly MenuOption<DisconnectedAuthMenuAction>[] = [
  {
    value: 'login',
    label: 'Connecter mon compte GitHub',
    hint: 'Connexion sécurisée via le navigateur (OAuth Device Flow)',
  },
  {
    value: 'check',
    label: 'Vérifier ma connexion',
    hint: "Contrôler l'état de la session GitHub enregistrée",
  },
  {
    value: 'back',
    label: 'Retour au menu principal',
    hint: "Revenir à l'écran principal d'OSBORN",
  },
] as const;

export const CONNECTED_AUTH_OPTIONS: readonly MenuOption<ConnectedAuthMenuAction>[] = [
  {
    value: 'profile',
    label: 'Voir les informations du compte',
    hint: "Afficher l'identifiant, le nom public et le profil",
  },
  {
    value: 'permissions',
    label: 'Vérifier les autorisations',
    hint: 'Contrôler les permissions GitHub accordées à OSBORN',
  },
  {
    value: 'logout',
    label: 'Se déconnecter',
    hint: 'Supprimer la session locale sans toucher à vos dépôts',
  },
  {
    value: 'back',
    label: 'Retour au menu principal',
    hint: "Revenir à l'écran principal d'OSBORN",
  },
] as const;

export function formatDisconnectedAccountCard(status?: AuthStatus): string {
  const lines: string[] = [theme.title("Vous n'êtes pas encore connecté.")];

  if (status?.message && status.message !== "Vous n'êtes pas encore connecté.") {
    lines.push('');
    lines.push(theme.status(status.message));
  }

  lines.push('');
  lines.push(
    theme.muted(
      'Connectez votre compte GitHub via le flux officiel Device Flow sans copier de token manuellement.',
    ),
  );

  return lines.join('\n');
}

export function formatConnectedAccountCard(
  user: GitHubUserProfile,
  permissions?: GitHubPermissionsInfo,
): string {
  const lines: string[] = [
    renderStatusLine('ok', `État de connexion : ${theme.success('Connecté')}`),
    '',
    renderKeyValueList([
      ["Nom d'utilisateur", theme.brand(`@${user.login}`)],
      ['Nom public', user.name ? theme.title(user.name) : theme.muted('Non renseigné')],
      ['Profil GitHub', theme.accent(user.profileUrl)],
      ['Avatar', user.avatarUrl ? theme.muted(user.avatarUrl) : theme.muted('Non disponible')],
    ]),
  ];

  if (permissions && !permissions.hasRequiredScopes) {
    lines.push('');
    lines.push(
      theme.status(
        `Autorisations manquantes : ${permissions.missingScopes.join(', ')}. Une reconnexion permettra de réautoriser OSBORN.`,
      ),
    );
  }

  return lines.join('\n');
}

export function formatPermissionsCard(permissions: GitHubPermissionsInfo): string {
  const lines: string[] = [
    permissions.hasRequiredScopes
      ? `${theme.success('[✓]')} Toutes les autorisations nécessaires sont accordées.`
      : `${theme.status('[!]')} Certaines autorisations recommandées manquent.`,
    '',
    theme.title('Permissions requises par OSBORN :'),
  ];

  for (const scope of permissions.requiredScopes) {
    const isMissing = permissions.missingScopes.includes(scope);
    const badge = isMissing ? theme.status('[!]') : theme.success('[✓]');
    const description = GITHUB_SCOPE_DESCRIPTIONS[scope] ?? 'Permission GitHub.';
    lines.push(`  ${badge} ${scope} — ${description}`);
  }

  if (permissions.grantedScopes.length > 0) {
    lines.push('');
    lines.push(`Scopes actifs : ${permissions.grantedScopes.join(', ')}`);
  }

  if (!permissions.hasRequiredScopes) {
    lines.push('');
    lines.push(
      theme.muted(
        'Pour réautoriser OSBORN, déconnectez-vous puis reconnectez votre compte GitHub.',
      ),
    );
  }

  return lines.join('\n');
}

export function formatDeviceCodeInstructions(deviceCode: DeviceCodeResponse): string {
  const minutes = Math.max(1, Math.round(deviceCode.expiresIn / 60));

  return [
    '1. Ouvrez cette adresse officielle GitHub dans votre navigateur :',
    `   ${theme.accent(deviceCode.verificationUri)}`,
    '',
    '2. Saisissez le code temporaire suivant :',
    `   ${theme.brandBadge(deviceCode.userCode)}`,
    '',
    theme.muted(
      `Ce code expire dans environ ${minutes} min. En attente de votre validation (Ctrl+C pour annuler).`,
    ),
  ].join('\n');
}

export function displayDisconnectedAccount(
  status?: AuthStatus,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatDisconnectedAccountCard(status),
    theme.brand('OSBORN — COMPTE GITHUB'),
  );
}

export function displayConnectedAccount(
  user: GitHubUserProfile,
  permissions?: GitHubPermissionsInfo,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatConnectedAccountCard(user, permissions),
    theme.brand('OSBORN — COMPTE GITHUB'),
  );
}

export function displayPermissionsReport(
  permissions: GitHubPermissionsInfo,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatPermissionsCard(permissions),
    theme.brand('OSBORN — AUTORISATIONS GITHUB'),
  );
}

export function displayDeviceCodePrompt(
  deviceCode: DeviceCodeResponse,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatDeviceCodeInstructions(deviceCode),
    theme.brand('CONNEXION GITHUB — DEVICE FLOW'),
  );
}

export async function promptDisconnectedAuthMenu(
  io?: PromptIOOptions,
): Promise<DisconnectedAuthMenuAction | null> {
  const result = await select<DisconnectedAuthMenuAction>({
    message: theme.title('Compte GitHub — Que souhaitez-vous faire ?'),
    options: DISCONNECTED_AUTH_OPTIONS.map((option) => ({
      value: option.value,
      label: option.label,
      hint: option.hint,
    })),
    showInstructions: false,
    input: io?.input,
    output: io?.output,
    signal: io?.signal,
  });

  if (isCancel(result)) {
    return null;
  }

  return result;
}

export async function promptConnectedAuthMenu(
  io?: PromptIOOptions,
): Promise<ConnectedAuthMenuAction | null> {
  const result = await select<ConnectedAuthMenuAction>({
    message: theme.title('Compte GitHub — Que souhaitez-vous faire ?'),
    options: CONNECTED_AUTH_OPTIONS.map((option) => ({
      value: option.value,
      label: option.label,
      hint: option.hint,
    })),
    showInstructions: false,
    input: io?.input,
    output: io?.output,
    signal: io?.signal,
  });

  if (isCancel(result)) {
    return null;
  }

  return result;
}

export async function promptLogoutConfirmation(
  io?: PromptIOOptions,
): Promise<boolean | null> {
  const result = await select<'confirm' | 'cancel'>({
    message: theme.title(
      'Confirmer la déconnexion de votre compte GitHub ? (Aucun dépôt local ou distant ne sera supprimé)',
    ),
    options: [
      {
        value: 'cancel',
        label: 'Non, rester connecté',
        hint: 'Conserver votre session GitHub active',
      },
      {
        value: 'confirm',
        label: 'Oui, me déconnecter',
        hint: 'Supprimer les identifiants stockés localement',
      },
    ],
    initialValue: 'cancel',
    showInstructions: false,
    input: io?.input,
    output: io?.output,
    signal: io?.signal,
  });

  if (isCancel(result)) {
    return null;
  }

  return result === 'confirm';
}

export interface ProgressSpinnerHandle {
  start(message: string): void;
  update(message: string): void;
  stop(message: string): void;
  fail(message: string): void;
}

export function createAuthProgressSpinner(
  io?: PromptIOOptions,
): ProgressSpinnerHandle {
  const instance = spinner({
    output: io?.output,
    signal: io?.signal,
  });

  return {
    start: (message: string): void => {
      instance.start(message);
    },
    update: (message: string): void => {
      instance.message(message);
    },
    stop: (message: string): void => {
      instance.stop(message);
    },
    fail: (message: string): void => {
      instance.error(message);
    },
  };
}
