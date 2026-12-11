import { isCancel, select } from '@clack/prompts';

import type { MenuOption, ScreenNavigationChoice } from '../types/index.js';
import { theme } from '../utils/logger.js';
import type { PromptIOOptions } from './main-menu.js';

export interface ConfirmationPromptOptions {
  readonly message: string;
}

export const SCREEN_NAVIGATION_OPTIONS: readonly MenuOption<ScreenNavigationChoice>[] = [
  {
    value: 'back',
    label: 'Revenir au menu principal',
    hint: 'Choisir une autre action dans OSBORN',
  },
  {
    value: 'exit',
    label: 'Quitter OSBORN',
    hint: "Fermer proprement l'application",
  },
] as const;

export async function promptScreenNavigation(
  io?: PromptIOOptions,
): Promise<ScreenNavigationChoice | null> {
  const result = await select<ScreenNavigationChoice>({
    message: theme.title('Quelle suite souhaitez-vous donner ?'),
    options: SCREEN_NAVIGATION_OPTIONS.map((option) => ({
      value: option.value,
      label: option.label,
      hint: option.hint,
    })),
    initialValue: 'back',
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

export async function promptYesNoConfirmation(
  message: string,
  defaultYes = true,
  io?: PromptIOOptions,
): Promise<boolean | null> {
  const result = await select<'yes' | 'no'>({
    message: theme.title(message),
    options: [
      {
        value: 'yes',
        label: 'Oui',
        hint: 'Confirmer cette action',
      },
      {
        value: 'no',
        label: 'Non',
        hint: 'Annuler ou ignorer cette étape',
      },
    ],
    initialValue: defaultYes ? 'yes' : 'no',
    showInstructions: false,
    input: io?.input,
    output: io?.output,
    signal: io?.signal,
  });

  if (isCancel(result)) {
    return null;
  }

  return result === 'yes';
}
