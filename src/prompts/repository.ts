import { isCancel, select, text } from '@clack/prompts';

import {
  validateRepositoryDescription,
  validateRepositoryName,
} from '../security/validation.js';
import type {
  GitignorePreparationPlan,
  PostPublishAction,
  PublicationResult,
  RepositoryConfig,
  RepositoryVisibility,
  SecurityAuditSummary,
} from '../types/index.js';
import {
  renderFramedBanner,
  renderKeyValueList,
  renderStatusLine,
} from '../ui/panels.js';
import { createTerminalLogger, theme, type TerminalLogger } from '../utils/logger.js';
import type { PromptIOOptions } from './main-menu.js';

export interface RepositoryPromptOptions {
  readonly defaultName?: string;
}

export async function promptRepositoryConfig(
  defaultName: string,
  io?: PromptIOOptions,
): Promise<RepositoryConfig | null> {
  const nameResult = await text({
    message: theme.title('Nom du nouveau dépôt GitHub :'),
    initialValue: defaultName,
    placeholder: defaultName,
    validate: (value) => {
      const check = validateRepositoryName(value ?? '');
      return check.valid ? undefined : (check.errors?.[0] ?? 'Nom de dépôt invalide.');
    },
    input: io?.input,
    output: io?.output,
    signal: io?.signal,
  });

  if (isCancel(nameResult)) {
    return null;
  }

  const descriptionResult = await text({
    message: theme.title('Description du dépôt (facultative) :'),
    placeholder: 'Appuyez sur Entrée pour laisser vide',
    defaultValue: '',
    validate: (value) => {
      const check = validateRepositoryDescription(value ?? '');
      return check.valid
        ? undefined
        : (check.errors?.[0] ?? 'Description invalide.');
    },
    input: io?.input,
    output: io?.output,
    signal: io?.signal,
  });

  if (isCancel(descriptionResult)) {
    return null;
  }

  const visibilityResult = await select<RepositoryVisibility>({
    message: theme.title('Visibilité du dépôt GitHub :'),
    options: [
      {
        value: 'private',
        label: 'Privé',
        hint: 'Accessible uniquement par vous et les personnes autorisées',
      },
      {
        value: 'public',
        label: 'Public',
        hint: 'Visible par tous sur GitHub',
      },
    ],
    initialValue: 'private',
    showInstructions: false,
    input: io?.input,
    output: io?.output,
    signal: io?.signal,
  });

  if (isCancel(visibilityResult)) {
    return null;
  }

  return {
    name: nameResult.trim(),
    description: descriptionResult.trim(),
    visibility: visibilityResult,
  };
}

export function formatRepositorySummaryCard(
  config: RepositoryConfig,
  accountLogin: string,
): string {
  const visibilityLabel =
    config.visibility === 'private'
      ? theme.violet('Privé')
      : theme.accent('Public');

  return renderKeyValueList([
    ['Nom', theme.title(config.name)],
    ['Description', config.description ? theme.value(config.description) : theme.muted('(aucune)')],
    ['Visibilité', visibilityLabel],
    ['Compte', theme.accent(`@${accountLogin}`)],
  ]);
}

export function displayRepositorySummary(
  config: RepositoryConfig,
  accountLogin: string,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatRepositorySummaryCard(config, accountLogin),
    theme.brand('NOUVEAU DÉPÔT GITHUB'),
  );
}

export function formatSecurityAuditCard(audit: SecurityAuditSummary): string {
  const lines: string[] = [];

  if (audit.trackedSecretFiles.length > 0) {
    lines.push(
      theme.error(
        'RISQUE CRITIQUE : fichiers sensibles déjà suivis dans Git (présents dans l’historique) :',
      ),
    );
    for (const file of audit.trackedSecretFiles) {
      lines.push(`  - ${file}`);
    }
    lines.push('');
    lines.push(
      theme.status(
        "Ajouter ces fichiers à .gitignore ne les retire pas de l'historique Git.",
      ),
    );
  }

  if (audit.unignoredSecretFiles.length > 0) {
    if (lines.length > 0) {
      lines.push('');
    }
    lines.push(
      theme.status(
        'Fichiers potentiellement sensibles non exclus de Git (valeurs jamais affichées) :',
      ),
    );
    for (const file of audit.unignoredSecretFiles) {
      lines.push(`  - ${file}`);
    }
  }

  return lines.join('\n');
}

export function displaySecurityAudit(
  audit: SecurityAuditSummary,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatSecurityAuditCard(audit),
    theme.status('OSBORN — VÉRIFICATION DE SÉCURITÉ'),
  );
}

export function formatGitignorePlanCard(plan: GitignorePreparationPlan): string {
  const lines: string[] = [
    plan.exists
      ? 'Un fichier .gitignore existe déjà : son contenu actuel sera intégralement conservé.'
      : 'Aucun fichier .gitignore détecté : un fichier adapté au projet sera créé.',
    '',
    theme.title('Exclusions proposées :'),
  ];

  for (const entry of plan.suggestedAdditions) {
    lines.push(`  + ${entry}`);
  }

  return lines.join('\n');
}

export function displayGitignorePlan(
  plan: GitignorePreparationPlan,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatGitignorePlanCard(plan),
    theme.brand('PRÉPARATION DU .GITIGNORE'),
  );
}

export function formatPublicationResultCard(result: PublicationResult): string {
  const repo = result.repository;
  const visibilityLabel =
    repo?.visibility === 'private' ? 'Privé' : 'Public';
  const commitLine = result.steps.commitReused
    ? 'Commit existant réutilisé'
    : 'Commit initial effectué';

  const lines: string[] = [
    renderFramedBanner('PUBLICATION RÉUSSIE', { tone: 'success' }),
    '',
    renderStatusLine('ok', 'Projet analysé'),
    renderStatusLine('ok', 'Sécurité vérifiée'),
    renderStatusLine('ok', 'Dépôt GitHub créé'),
    renderStatusLine('ok', commitLine),
    renderStatusLine('ok', 'Fichiers envoyés avec succès'),
  ];

  if (repo) {
    const metadata: Array<readonly [string, string]> = [
      ['Nom du dépôt', theme.title(repo.name)],
      ['Compte', theme.accent(`@${result.accountLogin ?? repo.owner}`)],
      ['Visibilité', visibilityLabel],
    ];
    if (result.branch) {
      metadata.push(['Branche', theme.accent(result.branch)]);
    }
    metadata.push(['Statut', theme.success('Publié')]);

    lines.push('');
    lines.push(renderKeyValueList(metadata));
    lines.push('');
    lines.push(theme.key('GitHub :'));
    lines.push(theme.accent(repo.htmlUrl));
  }

  return lines.join('\n');
}

export function displayPublicationResult(
  result: PublicationResult,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatPublicationResultCard(result),
    theme.brand('OSBORN — PUBLICATION TERMINÉE'),
  );
}

export async function promptPostPublishAction(
  io?: PromptIOOptions,
): Promise<PostPublishAction | null> {
  const result = await select<PostPublishAction>({
    message: theme.title('Que souhaitez-vous faire maintenant ?'),
    options: [
      {
        value: 'open-browser',
        label: 'Ouvrir le dépôt dans le navigateur',
        hint: 'Accéder directement à votre dépôt sur GitHub',
      },
      {
        value: 'menu',
        label: 'Retourner au menu principal',
        hint: "Revenir à l'accueil d'OSBORN",
      },
      {
        value: 'exit',
        label: 'Quitter OSBORN',
        hint: "Fermer proprement l'application",
      },
    ],
    initialValue: 'menu',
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
