import { isCancel, select, text } from '@clack/prompts';

import { validateCommitMessage } from '../security/validation.js';
import type {
  DivergenceResolutionAction,
  RemoteSyncStatus,
  UpdateRepositorySummary,
  UpdateResult,
  WorkingTreeChanges,
} from '../types/index.js';
import {
  renderFramedBanner,
  renderKeyValueList,
  renderStatusLine,
} from '../ui/panels.js';
import { createTerminalLogger, theme, type TerminalLogger } from '../utils/logger.js';
import type { PromptIOOptions } from './main-menu.js';

function appendFileList(
  lines: string[],
  label: string,
  files: readonly string[],
  prefix: string,
  maxItems = 10,
): void {
  if (files.length === 0) {
    return;
  }
  lines.push(`${label} (${files.length}) :`);
  for (const file of files.slice(0, maxItems)) {
    lines.push(`  ${prefix} ${file}`);
  }
  if (files.length > maxItems) {
    lines.push(`  ... et ${files.length - maxItems} autre(s)`);
  }
}

export function formatUpdateSummaryCard(summary: UpdateRepositorySummary): string {
  const { projectName, branch, remote, changes, sync } = summary;
  const repoDisplay =
    remote.isGitHub && remote.owner && remote.repository
      ? `${remote.owner}/${remote.repository} (${remote.url})`
      : `${remote.name} (${remote.url})`;

  const lines: string[] = [
    `Projet         : ${projectName}`,
    `Branche        : ${branch}`,
    `Dépôt GitHub   : ${repoDisplay}`,
    `Changements    : ${changes.totalChanges} fichier(s)`,
  ];

  if (sync.ahead > 0) {
    lines.push(`Commits locaux : ${sync.ahead} en attente d'envoi`);
  }
  if (sync.behind > 0) {
    lines.push(
      theme.status(
        `Commits distants : ${sync.behind} absent(s) localement (synchronisation requise)`,
      ),
    );
  }
  if (!sync.remoteBranchExists) {
    lines.push(theme.muted(`La branche "${branch}" sera publiée sur origin.`));
  }

  if (changes.hasChanges) {
    lines.push('');
    appendFileList(lines, 'Fichiers modifiés', changes.modified, theme.status('M'));
    appendFileList(lines, 'Nouveaux fichiers', changes.added, theme.success('A'));
    appendFileList(lines, 'Fichiers supprimés', changes.deleted, theme.error('D'));

    if (changes.renamed.length > 0) {
      lines.push(`Fichiers renommés (${changes.renamed.length}) :`);
      for (const entry of changes.renamed.slice(0, 10)) {
        lines.push(`  ${theme.accent('R')} ${entry.from} -> ${entry.to}`);
      }
      if (changes.renamed.length > 10) {
        lines.push(`  ... et ${changes.renamed.length - 10} autre(s)`);
      }
    }
  }

  return lines.join('\n');
}

export function displayUpdateSummary(
  summary: UpdateRepositorySummary,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatUpdateSummaryCard(summary),
    theme.brand('OSBORN — RÉSUMÉ DES MODIFICATIONS'),
  );
}

export function displayDiffPreview(
  diff: string,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(diff, theme.brand('APERÇU DES MODIFICATIONS (DIFF)'));
}

export function formatDivergenceCard(
  sync: RemoteSyncStatus,
  branch: string,
): string {
  const lines: string[] = [
    theme.status(
      `Le dépôt GitHub possède ${sync.behind} commit(s) absent(s) sur votre branche locale "${branch}".`,
    ),
  ];

  if (sync.diverged) {
    lines.push(
      `Votre branche locale possède également ${sync.ahead} commit(s) non encore envoyé(s) (historiques divergents).`,
    );
  }

  lines.push('');
  lines.push(
    "Par sécurité, OSBORN interrompt l'envoi et n'exécute jamais de push forcé ni de fusion sans votre accord explicite.",
  );

  return lines.join('\n');
}

export function displayDivergenceWarning(
  sync: RemoteSyncStatus,
  branch: string,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatDivergenceCard(sync, branch),
    theme.status('SYNCHRONISATION REQUISE AVEC GITHUB'),
  );
}

export async function promptUpdateCommitAction(
  _changes: WorkingTreeChanges,
  suggestedMessage: string,
  io?: PromptIOOptions,
): Promise<{ readonly confirmed: boolean; readonly message: string } | null> {
  const choice = await select<'suggested' | 'custom' | 'cancel'>({
    message: theme.title('Comment souhaitez-vous enregistrer vos modifications ?'),
    options: [
      {
        value: 'suggested',
        label: `Accepter le message suggéré : "${suggestedMessage}"`,
        hint: 'Créer le commit avec ce message automatique',
      },
      {
        value: 'custom',
        label: 'Saisir mon propre message de commit',
        hint: 'Personnaliser la description des modifications',
      },
      {
        value: 'cancel',
        label: 'Annuler la mise à jour',
        hint: 'Ne créer aucun commit et revenir au menu',
      },
    ],
    initialValue: 'suggested',
    showInstructions: false,
    input: io?.input,
    output: io?.output,
    signal: io?.signal,
  });

  if (isCancel(choice)) {
    return null;
  }

  if (choice === 'cancel') {
    return { confirmed: false, message: '' };
  }

  if (choice === 'suggested') {
    return { confirmed: true, message: suggestedMessage };
  }

  const customMessage = await text({
    message: theme.title('Message de commit :'),
    placeholder: suggestedMessage,
    initialValue: suggestedMessage,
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

  if (isCancel(customMessage)) {
    return null;
  }

  return {
    confirmed: true,
    message: customMessage.trim(),
  };
}

export async function promptDivergenceResolution(
  _sync: RemoteSyncStatus,
  branch: string,
  io?: PromptIOOptions,
): Promise<DivergenceResolutionAction | null> {
  const choice = await select<DivergenceResolutionAction>({
    message: theme.title(
      `Comment souhaitez-vous synchroniser la branche "${branch}" avec GitHub ?`,
    ),
    options: [
      {
        value: 'pull-merge',
        label: 'Récupérer et fusionner les modifications distantes (non destructif)',
        hint: 'Exécute git pull --no-rebase puis poursuit si aucun conflit',
      },
      {
        value: 'cancel',
        label: "Interrompre l'envoi pour vérifier manuellement",
        hint: 'Ne modifie aucun historique et conserve vos commits locaux',
      },
    ],
    initialValue: 'cancel',
    showInstructions: false,
    input: io?.input,
    output: io?.output,
    signal: io?.signal,
  });

  if (isCancel(choice)) {
    return null;
  }

  return choice;
}

export function formatUpdateResultCard(result: UpdateResult): string {
  const lines: string[] = [
    renderFramedBanner('MISE À JOUR RÉUSSIE', { tone: 'success' }),
    '',
    renderStatusLine('ok', 'Modifications analysées et vérifiées'),
  ];

  if (result.commitCreated) {
    lines.push(
      renderStatusLine(
        'ok',
        `Nouveau commit créé${result.commitHash ? ` (${result.commitHash})` : ''}`,
      ),
    );
  }
  if (result.syncedRemoteChanges) {
    lines.push(renderStatusLine('ok', 'Modifications distantes synchronisées'));
  }

  lines.push(
    renderStatusLine(
      'ok',
      `${result.pushedCommits} commit(s) envoyé(s) sur GitHub`,
    ),
  );

  const meta: Array<readonly [string, string]> = [];
  if (result.branch) {
    meta.push(['Branche', theme.accent(result.branch)]);
  }
  meta.push(['Statut', theme.success('Synchronisé')]);

  if (meta.length > 0) {
    lines.push('');
    lines.push(renderKeyValueList(meta));
  }

  if (result.remote) {
    const webUrl =
      result.remote.isGitHub && result.remote.owner && result.remote.repository
        ? `https://github.com/${result.remote.owner}/${result.remote.repository}`
        : result.remote.url;
    lines.push('');
    lines.push(theme.key('GitHub :'));
    lines.push(theme.accent(webUrl));
  }

  return lines.join('\n');
}

export function displayUpdateResult(
  result: UpdateResult,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatUpdateResultCard(result),
    theme.brand('OSBORN — MISE À JOUR TERMINÉE'),
  );
}
