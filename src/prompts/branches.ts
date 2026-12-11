import { isCancel, select, text } from '@clack/prompts';

import { validateBranchName } from '../security/validation.js';
import type {
  BranchMenuAction,
  BranchOverview,
  MenuOption,
} from '../types/index.js';
import { createTerminalLogger, theme, type TerminalLogger } from '../utils/logger.js';
import type { PromptIOOptions } from './main-menu.js';

export interface BranchPromptOptions {
  readonly currentBranch?: string;
}

export const BRANCH_MENU_OPTIONS: readonly MenuOption<BranchMenuAction>[] = [
  {
    value: 'list',
    label: 'Voir toutes les branches',
    hint: 'Afficher les branches locales, distantes, active et non fusionnées',
  },
  {
    value: 'create',
    label: 'Créer une branche',
    hint: 'Créer une nouvelle branche à partir d’une branche existante',
  },
  {
    value: 'switch',
    label: 'Changer de branche',
    hint: 'Basculer vers une autre branche (avec protection du travail local)',
  },
  {
    value: 'merge',
    label: 'Fusionner des branches',
    hint: 'Fusionner une branche source dans une branche de destination',
  },
  {
    value: 'delete',
    label: 'Supprimer une branche',
    hint: 'Supprimer une branche locale ou distante de manière sécurisée',
  },
  {
    value: 'publish-branch',
    label: 'Publier une branche sur GitHub',
    hint: 'Envoyer une branche locale vers origin et configurer son suivi',
  },
  {
    value: 'back',
    label: 'Retourner au menu principal',
    hint: "Revenir à l'écran principal d'OSBORN",
  },
] as const;

export function formatBranchOverviewCard(overview: BranchOverview): string {
  const lines: string[] = [
    `Branche active      : ${overview.currentBranch ? theme.brand(overview.currentBranch) : theme.status('HEAD détaché')}`,
    `Branche par défaut  : ${overview.defaultBranch ?? 'Non déterminée'}`,
  ];

  lines.push('');
  lines.push(theme.title(`Branches locales (${overview.localBranches.length}) :`));
  if (overview.localBranches.length === 0) {
    lines.push('  (aucune branche locale)');
  } else {
    for (const branch of overview.localBranches) {
      const marker = branch.isCurrent ? theme.success('*') : ' ';
      const badges: string[] = [];
      if (branch.isCurrent) {
        badges.push('active');
      }
      if (branch.isDefault) {
        badges.push('défaut');
      }
      if (branch.hasUnmergedCommits) {
        badges.push('commits non fusionnés');
      }
      if (branch.tracking) {
        badges.push(`suit ${branch.tracking}`);
      }
      const suffix = badges.length > 0 ? ` ${theme.muted(`[${badges.join(', ')}]`)}` : '';
      lines.push(`  ${marker} ${branch.name}${suffix}`);
    }
  }

  lines.push('');
  lines.push(theme.title(`Branches distantes (${overview.remoteBranches.length}) :`));
  if (overview.remoteBranches.length === 0) {
    lines.push('  (aucune branche distante connue)');
  } else {
    for (const remoteBranch of overview.remoteBranches) {
      const badges: string[] = [];
      if (remoteBranch.isDefault) {
        badges.push('défaut');
      }
      badges.push(remoteBranch.hasLocalMatch ? 'présente en local' : 'distante uniquement');
      lines.push(`  - ${remoteBranch.fullName} ${theme.muted(`[${badges.join(', ')}]`)}`);
    }
  }

  if (overview.localOnlyBranches.length > 0 || overview.remoteOnlyBranches.length > 0) {
    lines.push('');
    lines.push(theme.title('Différences local / distant :'));
    if (overview.localOnlyBranches.length > 0) {
      lines.push(`  Uniquement en local   : ${overview.localOnlyBranches.join(', ')}`);
    }
    if (overview.remoteOnlyBranches.length > 0) {
      lines.push(`  Uniquement sur origin : ${overview.remoteOnlyBranches.join(', ')}`);
    }
  }

  return lines.join('\n');
}

export function displayBranchOverview(
  overview: BranchOverview,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatBranchOverviewCard(overview),
    theme.brand('OSBORN — GESTION DES BRANCHES'),
  );
}

export function formatMergeSummaryCard(
  sourceBranch: string,
  targetBranch: string,
): string {
  return [
    `Branche source      : ${sourceBranch}`,
    `Branche destination : ${targetBranch}`,
    '',
    theme.muted(
      `Les commits de "${sourceBranch}" seront fusionnés dans "${targetBranch}" sans écraser l'historique.`,
    ),
  ].join('\n');
}

export function displayMergeSummary(
  sourceBranch: string,
  targetBranch: string,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatMergeSummaryCard(sourceBranch, targetBranch),
    theme.brand('RÉSUMÉ DE LA FUSION'),
  );
}

export function formatMergeConflictsCard(
  sourceBranch: string,
  targetBranch: string,
  conflictedFiles: readonly string[],
): string {
  const lines: string[] = [
    theme.error(
      `Des conflits empêchent la fusion automatique de "${sourceBranch}" dans "${targetBranch}".`,
    ),
    '',
    theme.title('Fichiers en conflit :'),
  ];

  for (const file of conflictedFiles) {
    lines.push(`  - ${file}`);
  }

  lines.push('');
  lines.push(
    "OSBORN n'a choisi aucune version automatiquement. Ouvrez ces fichiers dans votre éditeur, résolvez les conflits, puis validez le commit manuellement.",
  );

  return lines.join('\n');
}

export function displayMergeConflicts(
  sourceBranch: string,
  targetBranch: string,
  conflictedFiles: readonly string[],
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatMergeConflictsCard(sourceBranch, targetBranch, conflictedFiles),
    theme.error('CONFLITS DE FUSION DÉTECTÉS'),
  );
}

export async function promptBranchMenu(
  io?: PromptIOOptions,
): Promise<BranchMenuAction | null> {
  const result = await select<BranchMenuAction>({
    message: theme.title('Gestion des branches — Que souhaitez-vous faire ?'),
    options: BRANCH_MENU_OPTIONS.map((option) => ({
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

export async function promptNewBranchName(
  io?: PromptIOOptions,
): Promise<string | null> {
  const result = await text({
    message: theme.title('Nom de la nouvelle branche :'),
    placeholder: 'ex: feature/ma-fonctionnalite',
    validate: (value) => {
      const check = validateBranchName(value ?? '');
      return check.valid
        ? undefined
        : (check.errors?.[0] ?? 'Nom de branche invalide.');
    },
    input: io?.input,
    output: io?.output,
    signal: io?.signal,
  });

  if (isCancel(result)) {
    return null;
  }

  return result.trim();
}

export async function promptSelectBranch(
  message: string,
  options: readonly { readonly value: string; readonly label: string; readonly hint?: string }[],
  initialValue?: string,
  io?: PromptIOOptions,
): Promise<string | null> {
  const result = await select<string>({
    message: theme.title(message),
    options: options.map((opt) => ({
      value: opt.value,
      label: opt.label,
      hint: opt.hint,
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

export async function promptDeleteScope(
  hasRemoteCandidates: boolean,
  io?: PromptIOOptions,
): Promise<'local' | 'remote' | 'cancel' | null> {
  const options: Array<{
    value: 'local' | 'remote' | 'cancel';
    label: string;
    hint: string;
  }> = [
    {
      value: 'local',
      label: 'Supprimer une branche locale',
      hint: 'Suppression sécurisée (refuse les branches non fusionnées)',
    },
  ];

  if (hasRemoteCandidates) {
    options.push({
      value: 'remote',
      label: 'Supprimer une branche distante (GitHub)',
      hint: 'Action irréversible sur origin — confirmation explicite requise',
    });
  }

  options.push({
    value: 'cancel',
    label: 'Annuler',
    hint: 'Revenir au menu des branches',
  });

  const result = await select<'local' | 'remote' | 'cancel'>({
    message: theme.title('Quel type de branche souhaitez-vous supprimer ?'),
    options,
    initialValue: 'cancel',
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

export async function promptRemoteDeleteConfirmation(
  branchName: string,
  io?: PromptIOOptions,
): Promise<boolean | null> {
  const typed = await text({
    message: theme.status(
      `Confirmation explicite : saisissez exactement "${branchName}" pour supprimer origin/${branchName} (ou laissez vide pour annuler) :`,
    ),
    placeholder: branchName,
    defaultValue: '',
    input: io?.input,
    output: io?.output,
    signal: io?.signal,
  });

  if (isCancel(typed)) {
    return null;
  }

  return typed.trim() === branchName;
}
