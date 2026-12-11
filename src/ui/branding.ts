import type { AuthStatus, ProjectAnalysisResult } from '../types/index.js';
import { renderOsbornLogo } from './logo.js';
import {
  renderDivider,
  renderKeyValueList,
  renderSectionHeader,
  renderStatusLine,
} from './panels.js';
import { getTerminalWidth, isUnicodeSupported, theme } from './theme.js';

export interface StartupDashboardSnapshot {
  readonly analysis?: ProjectAnalysisResult;
  readonly authStatus?: AuthStatus;
}

export interface WelcomeDashboardOptions {
  readonly version: string;
  readonly snapshot?: StartupDashboardSnapshot;
  readonly width?: number;
  readonly unicode?: boolean;
}

function formatGitStatusSummary(analysis: ProjectAnalysisResult): string {
  const { git } = analysis;

  if (!git.isInstalled) {
    return theme.error('Git non installé');
  }
  if (!git.isRepository || git.isNestedRepository) {
    return theme.muted('Dépôt Git non initialisé');
  }

  const parts: string[] = [];
  if (!git.hasCommits) {
    parts.push('Initialisé (aucun commit)');
  } else if (git.hasUncommittedChanges) {
    const count =
      git.modifiedFiles.length +
      git.untrackedFiles.length +
      git.deletedFiles.length +
      git.stagedFiles.length;
    parts.push(theme.status(`${count} modification(s) locale(s)`));
  } else {
    parts.push(theme.success('Propre'));
  }

  if (git.remotes.length > 0) {
    const origin = git.remotes.find((remote) => remote.name === 'origin') ?? git.remotes[0];
    if (origin) {
      parts.push(
        origin.isGitHub && origin.owner && origin.repository
          ? theme.accent(`${origin.owner}/${origin.repository}`)
          : theme.muted(origin.name),
      );
    }
  } else {
    parts.push(theme.muted('aucun remote'));
  }

  return parts.join(' • ');
}

export function renderStartupDashboard(options: WelcomeDashboardOptions): string {
  const width = options.width ?? getTerminalWidth();
  const unicode = options.unicode ?? isUnicodeSupported();
  const snapshot = options.snapshot;
  const divider = renderDivider(width, unicode);

  const sections: string[] = [
    renderOsbornLogo({
      version: options.version,
      width,
      unicode,
      includeTagline: true,
    }),
  ];

  // SYSTEM STATUS section — strictly reflects real service results
  if (snapshot) {
    const statusLines: string[] = [
      renderStatusLine('ok', 'OSBORN initialisé', unicode),
    ];

    if (snapshot.analysis) {
      if (snapshot.analysis.git.isInstalled) {
        const versionSuffix = snapshot.analysis.git.version
          ? ` (${snapshot.analysis.git.version})`
          : '';
        statusLines.push(
          renderStatusLine('ok', `Git détecté${versionSuffix}`, unicode),
        );
      } else {
        statusLines.push(renderStatusLine('error', 'Git non détecté', unicode));
      }
    }

    if (snapshot.authStatus) {
      if (snapshot.authStatus.authenticated && snapshot.authStatus.user) {
        const scopeNote = snapshot.authStatus.needsReauthorization
          ? ' (autorisations partielles)'
          : '';
        statusLines.push(
          renderStatusLine(
            snapshot.authStatus.needsReauthorization ? 'warn' : 'ok',
            `GitHub connecté (@${snapshot.authStatus.user.login})${scopeNote}`,
            unicode,
          ),
        );
      } else {
        statusLines.push(
          renderStatusLine('warn', 'GitHub non connecté', unicode),
        );
      }
    }

    if (snapshot.analysis) {
      statusLines.push(
        renderStatusLine(
          snapshot.analysis.project.accessible ? 'ok' : 'warn',
          snapshot.analysis.project.accessible
            ? 'Analyseur de projet prêt'
            : 'Répertoire courant inaccessible',
          unicode,
        ),
      );
    }

    sections.push(
      [divider, '', renderSectionHeader('SYSTEM STATUS'), '', ...statusLines].join(
        '\n',
      ),
    );
  }

  // PROJECT INFORMATION section — never fabricates a project when none is detected
  if (snapshot?.analysis) {
    const { project, git, framework, secrets } = snapshot.analysis;
    const entries: Array<readonly [string, string]> = [];

    if (project.isSoftwareProject) {
      const techs =
        framework.technologies.length > 0
          ? ` ${theme.muted(`(${framework.technologies.map((t) => t.name).join(', ')})`)}`
          : '';
      entries.push(['Projet', `${theme.title(project.name)}${techs}`]);
    } else if (!project.hasFiles) {
      entries.push(['Projet', theme.muted('Dossier vide (aucun projet détecté)')]);
    } else {
      entries.push([
        'Projet',
        theme.muted(`${project.name} (aucun projet logiciel standard détecté)`),
      ]);
    }

    entries.push(['Dossier', theme.muted(project.path)]);

    if (git.isRepository && !git.isNestedRepository) {
      entries.push([
        'Branche',
        git.currentBranch
          ? theme.accent(git.currentBranch)
          : theme.status('HEAD détaché'),
      ]);
    }

    entries.push(['État Git', formatGitStatusSummary(snapshot.analysis)]);

    if (secrets.hasSecrets) {
      entries.push([
        'Sécurité',
        theme.status(`${secrets.findings.length} fichier(s) sensible(s) à vérifier`),
      ]);
    }

    sections.push(
      [
        divider,
        '',
        renderSectionHeader('PROJECT INFORMATION'),
        '',
        renderKeyValueList(entries),
      ].join('\n'),
    );
  }

  sections.push(divider);

  return sections.join('\n\n');
}
