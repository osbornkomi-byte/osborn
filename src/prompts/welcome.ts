import {
  renderStartupDashboard,
  type StartupDashboardSnapshot,
} from '../ui/branding.js';
import { getUiSymbols, theme } from '../ui/theme.js';
import { createTerminalLogger, type TerminalLogger } from '../utils/logger.js';

export interface WelcomeScreenContent {
  readonly header: string;
  readonly noteTitle: string;
  readonly body: string;
  readonly dashboard: string;
}

export function buildWelcomeContent(
  version: string,
  snapshot?: StartupDashboardSnapshot,
): WelcomeScreenContent {
  const normalizedVersion = version.startsWith('v') ? version : `v${version}`;
  const { bullet } = getUiSymbols();

  const header = `${theme.brandBadge('OSBORN')} ${theme.version(normalizedVersion)} ${theme.subtle(bullet)} ${theme.section('MAIN MENU')}`;
  const noteTitle = theme.title('Bienvenue dans OSBORN');
  const body = [
    theme.title('Votre assistant interactif pour Git et GitHub.'),
    theme.muted('Publiez et gérez vos projets sans avoir à mémoriser les commandes Git.'),
    '',
    theme.accent(
      'Pour commencer : utilisez les flèches puis Entrée (Ctrl+C pour quitter).',
    ),
  ].join('\n');

  const dashboard = renderStartupDashboard({
    version: normalizedVersion,
    snapshot,
  });

  return {
    header,
    noteTitle,
    body,
    dashboard,
  };
}

export function displayWelcomeScreen(
  version: string,
  logger: TerminalLogger = createTerminalLogger(),
  snapshot?: StartupDashboardSnapshot,
): void {
  const content = buildWelcomeContent(version, snapshot);

  if (typeof logger.raw === 'function') {
    logger.raw('');
    logger.raw(content.dashboard);
    logger.raw('');
  }

  logger.intro(content.header);
}
