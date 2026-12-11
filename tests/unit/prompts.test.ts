import { PassThrough } from 'node:stream';

import { describe, expect, it, vi } from 'vitest';

import {
  isInteractiveTerminal,
  readAppVersion,
  runStartCommand,
} from '../../src/cli/commands/start.js';
import { getPlaceholderScreen } from '../../src/core/orchestrator.js';
import {
  promptScreenNavigation,
  SCREEN_NAVIGATION_OPTIONS,
} from '../../src/prompts/confirmation.js';
import {
  formatPlaceholderScreenBody,
  MAIN_MENU_OPTIONS,
  promptMainMenu,
} from '../../src/prompts/main-menu.js';
import { buildWelcomeContent } from '../../src/prompts/welcome.js';
import type { TerminalLogger } from '../../src/utils/logger.js';

function createSilentLogger(): TerminalLogger {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    intro: vi.fn(),
    outro: vi.fn(),
    cancel: vi.fn(),
    note: vi.fn(),
  } as unknown as TerminalLogger;
}

describe('Interactive menu and welcome prompt definitions', () => {
  it('defines the main menu options including analyze in the expected order with hints', () => {
    expect(MAIN_MENU_OPTIONS.map((option) => option.value)).toEqual([
      'publish',
      'update',
      'branches',
      'auth',
      'analyze',
      'settings',
      'exit',
    ]);

    for (const option of MAIN_MENU_OPTIONS) {
      expect(option.label.trim().length).toBeGreaterThan(0);
      expect(option.hint.trim().length).toBeGreaterThan(0);
    }
  });

  it('defines return and exit options for post-screen navigation', () => {
    expect(SCREEN_NAVIGATION_OPTIONS.map((option) => option.value)).toEqual([
      'back',
      'exit',
    ]);
  });

  it('builds welcome screen content with OSBORN name, version, presentation, and guidance', () => {
    const content = buildWelcomeContent('0.1.0');

    expect(content.header).toContain('OSBORN');
    expect(content.header).toContain('v0.1.0');
    expect(content.noteTitle).toContain('Bienvenue');
    expect(content.body).toContain('Git');
    expect(content.body).toContain('GitHub');
    expect(content.body).toContain('Pour commencer');
  });

  it('formats placeholder screen body with summary, features list, and status', () => {
    const settingsScreen = getPlaceholderScreen('settings');
    const formatted = formatPlaceholderScreenBody(settingsScreen);

    expect(formatted).toContain(settingsScreen.summary);
    expect(formatted).toContain('Branche par défaut');
    expect(formatted).toContain('Statut :');
  });

  it('reads current package version from package.json', () => {
    expect(readAppVersion()).toBe('0.1.1');
  });
});

describe('Controlled prompt cancellation and SIGINT handling', () => {
  it(
    'returns null immediately when promptMainMenu is aborted via AbortSignal',
    async () => {
      const input = new PassThrough();
      const output = new PassThrough();
      const controller = new AbortController();

      try {
        const promise = promptMainMenu(undefined, {
          input,
          output,
          signal: controller.signal,
        });

        controller.abort();
        const result = await promise;

        expect(result).toBeNull();
      } finally {
        input.destroy();
        output.destroy();
      }
    },
    5000,
  );

  it(
    'returns null immediately when promptScreenNavigation is aborted via AbortSignal',
    async () => {
      const input = new PassThrough();
      const output = new PassThrough();
      const controller = new AbortController();

      try {
        const promise = promptScreenNavigation({
          input,
          output,
          signal: controller.signal,
        });

        controller.abort();
        const result = await promise;

        expect(result).toBeNull();
      } finally {
        input.destroy();
        output.destroy();
      }
    },
    5000,
  );

  it(
    'exits cleanly without hanging when runStartCommand runs in non-TTY mode',
    async () => {
      const input = new PassThrough();
      const output = new PassThrough();
      const logger = createSilentLogger();

      try {
        expect(isInteractiveTerminal(input, output)).toBe(false);

        const result = await runStartCommand({ input, output, logger });

        expect(result).toEqual({
          reason: 'non-interactive',
          visitedScreens: [],
        });
        expect(logger.intro).toHaveBeenCalledTimes(1);
        expect(logger.warn).toHaveBeenCalledTimes(1);
      } finally {
        input.destroy();
        output.destroy();
      }
    },
    5000,
  );

  it(
    'handles SIGINT cleanly in runStartCommand and removes its listener afterwards',
    async () => {
      const input = new PassThrough();
      const output = new PassThrough();
      const logger = createSilentLogger();
      const listenersBefore = process.listenerCount('SIGINT');

      try {
        const runPromise = runStartCommand({
          input,
          output,
          logger,
          forceInteractive: true,
        });

        await new Promise((resolve) => setTimeout(resolve, 20));
        process.emit('SIGINT', 'SIGINT');

        const result = await runPromise;

        expect(result).toEqual({
          reason: 'cancelled',
          visitedScreens: [],
        });
        expect(logger.cancel).toHaveBeenCalledTimes(1);
        expect(process.listenerCount('SIGINT')).toBe(listenersBefore);
      } finally {
        input.destroy();
        output.destroy();
      }
    },
    5000,
  );
});
