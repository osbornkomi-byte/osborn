import type {
  ProjectAnalysisResult,
  ProjectType,
  SecretRiskType,
  SecretSeverity,
} from '../types/index.js';
import { createTerminalLogger, theme, type TerminalLogger } from '../utils/logger.js';

const PROJECT_TYPE_LABELS: Readonly<Record<ProjectType, string>> = {
  node: 'Node.js / JavaScript',
  python: 'Python',
  rust: 'Rust',
  go: 'Go',
  java: 'Java',
  php: 'PHP',
  ruby: 'Ruby',
  web: 'Web statique',
  unknown: 'Non identifié',
};

const RISK_TYPE_LABELS: Readonly<Record<SecretRiskType, string>> = {
  'env-file': 'fichier .env',
  'private-key': 'clé privée',
  certificate: 'certificat privé',
  'credentials-file': "fichier d'identifiants",
  'api-key': 'clé API potentielle',
  'access-token': "jeton d'accès potentiel",
  password: 'mot de passe potentiel',
};

const SEVERITY_LABELS: Readonly<Record<SecretSeverity, string>> = {
  high: 'élevée',
  medium: 'moyenne',
  low: 'faible',
};

function okBadge(): string {
  return theme.success('[✓]');
}

function warnBadge(): string {
  return theme.status('[!]');
}

function neutralBadge(): string {
  return theme.muted('[-]');
}

export function formatProjectAnalysisReport(result: ProjectAnalysisResult): string {
  const { project, git, framework, secrets, errors } = result;
  const lines: string[] = [];

  // Checklist section
  if (!project.accessible) {
    lines.push(`${warnBadge()} Répertoire inaccessible`);
  } else if (project.isSoftwareProject) {
    lines.push(`${okBadge()} Projet identifié`);
  } else if (!project.hasFiles) {
    lines.push(`${neutralBadge()} Dossier vide`);
  } else {
    lines.push(`${neutralBadge()} Dossier analysé (aucun manifeste de projet détecté)`);
  }

  if (git.isInstalled) {
    lines.push(`${okBadge()} Git installé${git.version ? ` (${git.version})` : ''}`);
  } else {
    lines.push(`${warnBadge()} Git non installé`);
  }

  if (git.isInstalled) {
    if (git.isRepository) {
      lines.push(`${okBadge()} Dépôt Git initialisé`);
    } else {
      lines.push(`${neutralBadge()} Dépôt Git non initialisé`);
    }
  }

  if (git.isRepository) {
    if (git.currentBranch) {
      lines.push(
        `${okBadge()} Branche détectée${git.hasCommits ? '' : ' (aucun commit local)'}`,
      );
    } else if (git.isDetachedHead) {
      lines.push(`${warnBadge()} Dépôt en HEAD détaché`);
    } else {
      lines.push(`${neutralBadge()} Aucune branche détectée`);
    }

    if (git.remotes.length > 0) {
      lines.push(
        `${okBadge()} Remote détecté${git.hasGitHubRemote ? ' (GitHub)' : ''}`,
      );
    } else {
      lines.push(`${neutralBadge()} Aucun remote configuré`);
    }
  }

  if (project.accessible) {
    if (secrets.hasSecrets) {
      lines.push(`${warnBadge()} Fichiers sensibles détectés (${secrets.findings.length})`);
    } else {
      lines.push(`${okBadge()} Aucun fichier sensible détecté`);
    }
  }

  // Summary section
  lines.push('');
  lines.push(theme.title('RÉSUMÉ'));
  lines.push('');
  lines.push(`Nom du projet : ${project.name}`);
  lines.push(`Chemin        : ${project.path}`);

  if (project.projectType !== 'unknown') {
    lines.push(`Type          : ${PROJECT_TYPE_LABELS[project.projectType]}`);
  }

  if (framework.technologies.length > 0) {
    const techList = framework.technologies.map((tech) => tech.name).join(', ');
    lines.push(`Technologies  : ${techList}`);
  }

  if (git.isRepository && git.currentBranch) {
    lines.push(`Branche       : ${git.currentBranch}`);
  }

  if (git.isRepository) {
    if (git.hasUncommittedChanges) {
      const changeParts: string[] = [];
      if (git.modifiedFiles.length > 0) {
        changeParts.push(`${git.modifiedFiles.length} modifié(s)`);
      }
      if (git.untrackedFiles.length > 0) {
        changeParts.push(`${git.untrackedFiles.length} non suivi(s)`);
      }
      if (git.deletedFiles.length > 0) {
        changeParts.push(`${git.deletedFiles.length} supprimé(s)`);
      }
      if (git.stagedFiles.length > 0) {
        changeParts.push(`${git.stagedFiles.length} indexé(s)`);
      }
      lines.push(`Modifications : ${changeParts.join(', ')}`);
    } else {
      lines.push('Modifications : aucune modification locale en attente');
    }

    if (git.unpushedCommits !== null) {
      lines.push(`Commits locaux: ${git.unpushedCommits} non publié(s)`);
    }
  }

  if (git.remotes.length > 0) {
    const remoteSummary = git.remotes
      .map((remote) => `${remote.name} (${remote.url})`)
      .join(', ');
    lines.push(`Remote        : ${remoteSummary}`);
  }

  if (project.nestedProjects.length > 0) {
    lines.push(`Sous-projets  : ${project.nestedProjects.join(', ')}`);
  }

  if (project.largeDirectories.length > 0) {
    const largeList = project.largeDirectories.map((dir) => dir.path).join(', ');
    lines.push(`Dossiers lourds: ${largeList}`);
  }

  if (secrets.hasSecrets) {
    lines.push('');
    lines.push(theme.status('ÉLÉMENTS SENSIBLES À VÉRIFIER (valeurs masquées)'));
    const maxDisplayed = 10;
    for (const finding of secrets.findings.slice(0, maxDisplayed)) {
      const riskLabel = RISK_TYPE_LABELS[finding.riskType];
      const severityLabel = SEVERITY_LABELS[finding.severity];
      lines.push(
        `  - ${finding.filePath} (${riskLabel}, gravité : ${severityLabel})`,
      );
    }
    if (secrets.findings.length > maxDisplayed) {
      lines.push(
        `  ... et ${secrets.findings.length - maxDisplayed} autre(s) alerte(s).`,
      );
    }
  }

  if (project.error || git.diagnostic || errors.length > 0) {
    lines.push('');
    if (project.error) {
      lines.push(theme.status(`Note projet : ${project.error}`));
    }
    if (git.diagnostic) {
      lines.push(theme.muted(`Note Git    : ${git.diagnostic}`));
    }
    for (const err of errors) {
      lines.push(theme.status(`Avertissement (${err.detector}) : ${err.message}`));
    }
  }

  lines.push('');
  lines.push(theme.muted('Analyse terminée.'));

  return lines.join('\n');
}

export function displayProjectAnalysis(
  result: ProjectAnalysisResult,
  logger: TerminalLogger = createTerminalLogger(),
): void {
  logger.note(
    formatProjectAnalysisReport(result),
    theme.brand('OSBORN — ANALYSE DU PROJET'),
  );
}
