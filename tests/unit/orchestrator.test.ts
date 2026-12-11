import { describe, expect, it, vi } from 'vitest';

import {
  AppOrchestrator,
  getPlaceholderScreen,
  type OrchestratorUI,
} from '../../src/core/orchestrator.js';
import type {
  MainMenuAction,
  PlaceholderScreenContent,
  ProjectAnalysisResult,
  ScreenNavigationChoice,
  VisitedScreenAction,
} from '../../src/types/index.js';

function createMockUI(
  menuQueue: Array<MainMenuAction | null>,
  afterScreenQueue: Array<ScreenNavigationChoice | null> = [],
  mockAnalysis?: ProjectAnalysisResult,
) {
  const shownScreens: PlaceholderScreenContent[] = [];
  const lastActionsSeen: Array<VisitedScreenAction | undefined> = [];

  const ui: OrchestratorUI = {
    showWelcome: vi.fn(),
    selectMainMenuAction: vi.fn(async (lastAction?: VisitedScreenAction) => {
      lastActionsSeen.push(lastAction);
      return menuQueue.shift() ?? null;
    }),
    showPlaceholderScreen: vi.fn((screen: PlaceholderScreenContent) => {
      shownScreens.push(screen);
    }),
    ...(mockAnalysis
      ? {
          analyzeProject: vi.fn(async () => mockAnalysis),
          showProjectAnalysis: vi.fn(),
        }
      : {}),
    runAuthFlow: vi.fn(async () => 'back' as const),
    runPublishFlow: vi.fn(async () => 'back' as const),
    runUpdateFlow: vi.fn(async () => 'back' as const),
    runBranchesFlow: vi.fn(async () => 'back' as const),
    promptAfterScreen: vi.fn(async () => {
      return afterScreenQueue.shift() ?? null;
    }),
    showGoodbye: vi.fn(),
    showCancelled: vi.fn(),
  };

  return { ui, shownScreens, lastActionsSeen };
}

describe('AppOrchestrator navigation', () => {
  it('displays welcome screen once and exits cleanly when user selects exit', async () => {
    const { ui } = createMockUI(['exit']);
    const orchestrator = new AppOrchestrator({ ui, version: '0.1.0' });

    const result = await orchestrator.start();

    expect(result).toEqual({
      reason: 'exit',
      visitedScreens: [],
    });
    expect(ui.showWelcome).toHaveBeenCalledTimes(1);
    expect(ui.showWelcome).toHaveBeenCalledWith('0.1.0');
    expect(ui.showGoodbye).toHaveBeenCalledTimes(1);
    expect(ui.showCancelled).not.toHaveBeenCalled();
    expect(ui.showPlaceholderScreen).not.toHaveBeenCalled();
  });

  it('navigates across all menu screens including publish, update, branches, and auth smoothly', async () => {
    const { ui, shownScreens, lastActionsSeen } = createMockUI(
      ['publish', 'update', 'branches', 'auth', 'settings', 'exit'],
      ['back'],
    );
    const orchestrator = new AppOrchestrator({ ui, version: '0.1.0' });

    const result = await orchestrator.start();

    expect(result).toEqual({
      reason: 'exit',
      visitedScreens: ['publish', 'update', 'branches', 'auth', 'settings'],
    });
    expect(ui.showWelcome).toHaveBeenCalledTimes(1);
    expect(ui.runPublishFlow).toHaveBeenCalledTimes(1);
    expect(ui.runUpdateFlow).toHaveBeenCalledTimes(1);
    expect(ui.runBranchesFlow).toHaveBeenCalledTimes(1);
    expect(ui.runAuthFlow).toHaveBeenCalledTimes(1);
    expect(shownScreens.map((screen) => screen.id)).toEqual(['settings']);
    expect(lastActionsSeen).toEqual([
      undefined,
      'publish',
      'update',
      'branches',
      'auth',
      'settings',
    ]);
    expect(ui.showGoodbye).toHaveBeenCalledTimes(1);
    expect(ui.showCancelled).not.toHaveBeenCalled();
  });

  it('exits cleanly when user chooses exit from a placeholder screen', async () => {
    const { ui } = createMockUI(['settings'], ['exit']);
    const orchestrator = new AppOrchestrator({ ui, version: '0.1.0' });

    const result = await orchestrator.start();

    expect(result).toEqual({
      reason: 'exit',
      visitedScreens: ['settings'],
    });
    expect(ui.showGoodbye).toHaveBeenCalledTimes(1);
    expect(ui.showCancelled).not.toHaveBeenCalled();
  });

  it('handles cancellation (Ctrl+C) cleanly at the main menu', async () => {
    const { ui } = createMockUI([null]);
    const orchestrator = new AppOrchestrator({ ui, version: '0.1.0' });

    const result = await orchestrator.start();

    expect(result).toEqual({
      reason: 'cancelled',
      visitedScreens: [],
    });
    expect(ui.showCancelled).toHaveBeenCalledTimes(1);
    expect(ui.showGoodbye).not.toHaveBeenCalled();
  });

  it('handles cancellation (Ctrl+C) cleanly on the post-screen navigation prompt', async () => {
    const { ui } = createMockUI(['settings'], [null]);
    const orchestrator = new AppOrchestrator({ ui, version: '0.1.0' });

    const result = await orchestrator.start();

    expect(result).toEqual({
      reason: 'cancelled',
      visitedScreens: ['settings'],
    });
    expect(ui.showCancelled).toHaveBeenCalledTimes(1);
    expect(ui.showGoodbye).not.toHaveBeenCalled();
  });

  it('prevents infinite loops with maxIterations guard', async () => {
    const { ui } = createMockUI(
      ['publish', 'update', 'branches'],
      ['back', 'back', 'back'],
    );
    const orchestrator = new AppOrchestrator({
      ui,
      version: '0.1.0',
      maxIterations: 2,
    });

    const result = await orchestrator.start();

    expect(result).toEqual({
      reason: 'max-iterations',
      visitedScreens: ['publish', 'update'],
    });
    expect(ui.showGoodbye).toHaveBeenCalledTimes(1);
  });

  it('runs project analysis on analyze and delegates publish to runPublishFlow', async () => {
    const fakeAnalysis: ProjectAnalysisResult = {
      analyzedAt: '2026-12-11T00:00:00.000Z',
      targetPath: '/tmp/demo',
      project: {
        path: '/tmp/demo',
        name: 'demo',
        accessible: true,
        hasFiles: true,
        fileCount: 2,
        isSoftwareProject: true,
        projectType: 'node',
        configFiles: ['package.json'],
        largeDirectories: [],
        nestedProjects: [],
      },
      git: {
        isInstalled: true,
        version: '2.50.0',
        isRepository: false,
        isNestedRepository: false,
        hasCommits: false,
        currentBranch: null,
        isDetachedHead: false,
        modifiedFiles: [],
        untrackedFiles: [],
        deletedFiles: [],
        stagedFiles: [],
        hasUncommittedChanges: false,
        unpushedCommits: null,
        remotes: [],
        hasGitHubRemote: false,
      },
      framework: {
        primaryTechnology: 'Node.js',
        technologies: [],
        languages: ['JavaScript'],
        recommendedProviders: ['render'],
      },
      secrets: {
        scannedFilesCount: 2,
        skippedDirectories: [],
        findings: [],
        hasSecrets: false,
        truncated: false,
      },
      errors: [],
    };

    const { ui } = createMockUI(
      ['analyze', 'publish', 'exit'],
      ['back'],
      fakeAnalysis,
    );
    const orchestrator = new AppOrchestrator({ ui, version: '0.1.0' });

    const result = await orchestrator.start();

    expect(result).toEqual({
      reason: 'exit',
      visitedScreens: ['analyze', 'publish'],
    });
    expect(ui.analyzeProject).toHaveBeenCalledTimes(1);
    expect(ui.showProjectAnalysis).toHaveBeenCalledTimes(1);
    expect(ui.runPublishFlow).toHaveBeenCalledTimes(1);
  });
});

describe('getPlaceholderScreen content', () => {
  it('provides temporary development status for settings', () => {
    const screen = getPlaceholderScreen('settings');
    expect(screen.statusMessage.toLowerCase()).toContain('en cours de développement');
  });
});
