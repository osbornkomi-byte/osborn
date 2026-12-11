import type { Readable, Writable } from 'node:stream';

import { isCancel, select } from '@clack/prompts';

import type {
  MainMenuAction,
  MenuOption,
  PlaceholderScreenContent,
} from '../types/index.js';
import { createTerminalLogger, theme, type TerminalLogger } from '../utils/logger.js';

export interface PromptIOOptions {
  readonly input?: Readable;
  readonly output?: Writable;
  readonly signal?: AbortSignal;
}

export const MAIN_MENU_OPTIONS: readonly MenuOption<MainMenuAction>[] = [
  {
    value: 'publish',
    label: 'Première publication sur GitHub',
    hint: 'Préparer et publier un projet local sur GitHub',
  },
  {
    value: 'update',
    label: 'Mettre à jour un projet existant',
    hint: 'Synchroniser vos modifications avec votre dépôt GitHub',
  },
  {
    value: 'branches',
    label: 'Gérer les branches',
    hint: 'Afficher, créer, changer ou supprimer des branches',
  },
  {
    value: 'auth',
    label: 'Gérer mon compte GitHub',
    hint: 'Connexion, compte actif et déconnexion',
  },
  {
    value: 'analyze',
    label: 'Analyser le projet courant',
    hint: 'Détecter les technologies, Git et les fichiers sensibles',
  },
  {
    value: 'settings',
    label: 'Paramètres',
    hint: "Configurer les préférences d'OSBORN",
  },
  {
    value: 'exit',
    label: 'Quitter OSBORN',
    hint: "Fermer proprement l'application",
  },
] as const;

export async function promptMainMenu(
  initialValue?: MainMenuAction,
  io?: PromptIOOptions,
): Promise<MainMenuAction | null> {
  const result = await select<MainMenuAction>({
    message: theme.title('Que souhaitez-vous faire ?'),
    options: MAIN_MENU_OPTIONS.map((option) => ({
      value: option.value,
      label: option.label,
      hint: option.hint,
    })),
    initialValue,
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

export function formatPlaceholderScreenBody(content: PlaceholderScreenContent): string {
  const lines: string[] = [content.summary];

  if (content.upcomingFeatures && content.upcomingFeatures.length > 0) {
    lines.push('');
    for (const feature of content.upcomingFeatures) {
      lines.push(`  ${theme.accent('-')} ${feature}`);
    }
  }

  lines.push('');
  lines.push(theme.status(`Statut : ${content.statusMessage}`));

  return lines.join('\n');
}

export function displayPlaceholderScreen(
  content: PlaceholderScreenContent,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(formatPlaceholderScreenBody(content), theme.brand(content.title));
}
