import { readFileSync } from 'node:fs';
import type { Readable, Writable } from 'node:stream';

import { AppOrchestrator, type OrchestratorUI } from '../../core/orchestrator.js';
import {
  createProjectAnalyzer,
  type ProjectAnalyzer,
} from '../../core/project-analyzer.js';
import { displayProjectAnalysis } from '../../prompts/analysis.js';
import { promptScreenNavigation } from '../../prompts/confirmation.js';
import {
  displayPlaceholderScreen,
  promptMainMenu,
  type PromptIOOptions,
} from '../../prompts/main-menu.js';
import { displayWelcomeScreen } from '../../prompts/welcome.js';
import { createAuthService, type AuthService } from '../../services/auth.service.js';
import type {
  AuthStatus,
  CommandDefinition,
  NavigationResult,
  ProjectAnalysisResult,
} from '../../types/index.js';
import type { StartupDashboardSnapshot } from '../../ui/branding.js';
import { runWithProgress } from '../../ui/progress.js';
import { createTerminalLogger, theme, type TerminalLogger } from '../../utils/logger.js';
import { runAuthFlow } from './auth.js';
import { runBranchesFlow } from './branches.js';
import { runPublishFlow } from './publish.js';
import { runUpdateFlow } from './update.js';

export const startCommand: CommandDefinition = {
  name: 'start',
  description: "Démarrer l'interface interactive OSBORN",
};

export const analyzeCommand: CommandDefinition = {
  name: 'analyze',
  description: 'Analyser le projet dans le répertoire courant',
};

export interface StartCommandOptions {
  readonly cwd?: string;
  readonly input?: Readable & { isTTY?: boolean };
  readonly output?: Writable & { isTTY?: boolean };
  readonly logger?: TerminalLogger;
  readonly analyzer?: ProjectAnalyzer;
  readonly authService?: AuthService;
  readonly forceInteractive?: boolean;
}

const FALLBACK_VERSION = '0.1.0';

export function readAppVersion(): string {
  try {
    const packageJsonUrl = new URL('../../../package.json', import.meta.url);
    const rawContent = readFileSync(packageJsonUrl, 'utf8');
    const parsed: unknown = JSON.parse(rawContent);

    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'version' in parsed &&
      typeof parsed.version === 'string' &&
      parsed.version.trim().length > 0
    ) {
      return parsed.version.trim();
    }
  } catch {
    // Fallback to default version if package.json cannot be read.
  }

  return FALLBACK_VERSION;
}

export function isInteractiveTerminal(
  input: Readable & { isTTY?: boolean } = process.stdin,
  output: Writable & { isTTY?: boolean } = process.stdout,
): boolean {
  return Boolean(input.isTTY && output.isTTY);
}

export async function collectStartupSnapshot(options: {
  readonly cwd: string;
  readonly analyzer: ProjectAnalyzer;
  readonly authService: AuthService;
  readonly output?: Writable & { isTTY?: boolean };
  readonly signal?: AbortSignal;
}): Promise<StartupDashboardSnapshot> {
  const fetchSnapshot = async (): Promise<StartupDashboardSnapshot> => {
    const [analysis, authStatus] = await Promise.all([
      options.analyzer.analyze(options.cwd).catch(() => undefined),
      options.authService.getAuthStatus().catch(
        (): AuthStatus => ({
          authenticated: false,
          message: "Vous n'êtes pas encore connecté.",
        }),
      ),
    ]);

    return { analysis, authStatus };
  };

  return runWithProgress("Initialisation d'OSBORN...", fetchSnapshot, {
    output: options.output,
    signal: options.signal,
    successMessage: 'OSBORN prêt.',
    errorMessage: "Initialisation d'OSBORN interrompue.",
  });
}

export function createTerminalUI(
  logger: TerminalLogger,
  io?: PromptIOOptions,
  analyzer: ProjectAnalyzer = createProjectAnalyzer(),
  cwd: string = process.cwd(),
  authService: AuthService = createAuthService(),
  startupSnapshot?: StartupDashboardSnapshot,
): OrchestratorUI {
  return {
    showWelcome: (version: string): void => {
      displayWelcomeScreen(version, logger, startupSnapshot);
    },
    selectMainMenuAction: async (lastAction) => {
      return promptMainMenu(lastAction, io);
    },
    showPlaceholderScreen: (screen): void => {
      displayPlaceholderScreen(screen, logger);
    },
    analyzeProject: async (): Promise<ProjectAnalysisResult> => {
      return runWithProgress(
        'Analyse du projet en cours...',
        () => analyzer.analyze(cwd),
        {
          output: io?.output as (Writable & { isTTY?: boolean }) | undefined,
          signal: io?.signal,
          successMessage: 'Analyse du projet terminée.',
        },
      );
    },
    showProjectAnalysis: (analysis: ProjectAnalysisResult): void => {
      displayProjectAnalysis(analysis, logger);
    },
    runAuthFlow: async () => {
      return runAuthFlow({
        authService,
        logger,
        io,
      });
    },
    runPublishFlow: async () => {
      return runPublishFlow({
        cwd,
        authService,
        logger,
        io,
      });
    },
    runUpdateFlow: async () => {
      return runUpdateFlow({
        cwd,
        authService,
        logger,
        io,
      });
    },
    runBranchesFlow: async () => {
      return runBranchesFlow({
        cwd,
        logger,
        io,
      });
    },
    promptAfterScreen: async () => {
      return promptScreenNavigation(io);
    },
    showGoodbye: (): void => {
      logger.outro(theme.success('À bientôt sur OSBORN.'));
    },
    showCancelled: (): void => {
      logger.cancel('Session interrompue. À bientôt sur OSBORN.');
    },
  };
}

export async function runAnalyzeCommand(
  targetPath: string = process.cwd(),
  options: { readonly logger?: TerminalLogger; readonly analyzer?: ProjectAnalyzer } = {},
): Promise<ProjectAnalysisResult> {
  const logger = options.logger ?? createTerminalLogger();
  const analyzer = options.analyzer ?? createProjectAnalyzer();
  const result = await runWithProgress(
    'Analyse du projet en cours...',
    () => analyzer.analyze(targetPath),
    {
      successMessage: 'Analyse du projet terminée.',
    },
  );
  displayProjectAnalysis(result, logger);
  return result;
}

export async function runStartCommand(
  options: StartCommandOptions = {},
): Promise<NavigationResult> {
  const logger = options.logger ?? createTerminalLogger();
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const analyzer = options.analyzer ?? createProjectAnalyzer();
  const authService = options.authService ?? createAuthService();
  const cwd = options.cwd ?? process.cwd();
  const version = readAppVersion();

  if (!options.forceInteractive && !isInteractiveTerminal(input, output)) {
    const snapshot = await collectStartupSnapshot({
      cwd,
      analyzer,
      authService,
      output,
    });
    displayWelcomeScreen(version, logger, snapshot);
    logger.warn(
      "Un terminal interactif (TTY) est requis pour naviguer dans le menu d'OSBORN.",
    );
    return {
      reason: 'non-interactive',
      visitedScreens: [],
    };
  }

  const abortController = new AbortController();
  const handleSigInt = (): void => {
    if (!abortController.signal.aborted) {
      abortController.abort();
    }
  };

  process.once('SIGINT', handleSigInt);

  const startupSnapshot = options.forceInteractive
    ? undefined
    : await collectStartupSnapshot({
        cwd,
        analyzer,
        authService,
        output,
        signal: abortController.signal,
      });

  const ui = createTerminalUI(
    logger,
    {
      input,
      output,
      signal: abortController.signal,
    },
    analyzer,
    cwd,
    authService,
    startupSnapshot,
  );
  const orchestrator = new AppOrchestrator({ ui, version });

  try {
    return await orchestrator.start();
  } finally {
    process.off('SIGINT', handleSigInt);
  }
}
