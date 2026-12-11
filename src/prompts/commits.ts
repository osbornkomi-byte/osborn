import { isCancel, text } from '@clack/prompts';

import { validateCommitMessage } from '../security/validation.js';
import { createTerminalLogger, theme, type TerminalLogger } from '../utils/logger.js';
import { promptYesNoConfirmation } from './confirmation.js';
import type { PromptIOOptions } from './main-menu.js';

export interface CommitPromptOptions {
  readonly defaultMessage?: string;
}

export function formatPendingFilesPreview(files: readonly string[]): string {
  const maxShown = 15;
  const lines: string[] = [
    `${files.length} fichier(s) prêt(s) à être inclus dans le commit :`,
    '',
  ];

  for (const file of files.slice(0, maxShown)) {
    lines.push(`  - ${file}`);
  }

  if (files.length > maxShown) {
    lines.push(`  ... et ${files.length - maxShown} autre(s) fichier(s).`);
  }

  return lines.join('\n');
}

export function displayPendingFilesPreview(
  files: readonly string[],
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatPendingFilesPreview(files),
    theme.brand('FICHIERS À ENREGISTRER (COMMIT)'),
  );
}

export async function promptCommitCreation(
  pendingFiles: readonly string[],
  defaultMessage = 'Initial commit',
  io?: PromptIOOptions,
  logger: TerminalLogger = createTerminalLogger(),
): Promise<{ readonly confirmed: boolean; readonly message: string } | null> {
  displayPendingFilesPreview(pendingFiles, logger);

  const confirmed = await promptYesNoConfirmation(
    'Souhaitez-vous créer un commit avec ces fichiers ?',
    true,
    io,
  );

  if (confirmed === null) {
    return null;
  }

  if (!confirmed) {
    return { confirmed: false, message: '' };
  }

  const messageResult = await text({
    message: theme.title('Message du commit :'),
    initialValue: defaultMessage,
    placeholder: defaultMessage,
    validate: (value) => {
      const check = validateCommitMessage(value ?? '');
      return check.valid
        ? undefined
        : (check.errors?.[0] ?? 'Message de commit invalide.');
    },
    input: io?.input,
    output: io?.output,
    signal: io?.signal,
  });

  if (isCancel(messageResult)) {
    return null;
  }

  return {
    confirmed: true,
    message: messageResult.trim(),
  };
}
