import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

const CLI_ENTRY_PATH = resolve(process.cwd(), 'dist/cli/index.js');

interface CliRunResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

const activeChildren = new Set<ChildProcess>();

function cleanupChild(child: ChildProcess): void {
  if (child.exitCode === null && !child.killed) {
    child.kill();
  }
  activeChildren.delete(child);
}

function runCompiledCli(
  args: readonly string[],
  timeoutMs = 15000,
): Promise<CliRunResult> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [CLI_ENTRY_PATH, ...args], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    activeChildren.add(child);
    child.stdin.end();

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanupChild(child);
        rejectPromise(
          new Error(`CLI timed out after ${timeoutMs}ms (args: ${args.join(' ')})`),
        );
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (error: Error) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        cleanupChild(child);
        rejectPromise(error);
      }
    });

    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        activeChildren.delete(child);
        resolvePromise({ code, stdout, stderr });
      }
    });
  });
}

afterEach(() => {
  for (const child of activeChildren) {
    cleanupChild(child);
  }
});

describe('Compiled OSBORN CLI (non-TTY automated checks)', () => {
  it(
    'displays current version with --version and exits with code 0',
    async () => {
      const result = await runCompiledCli(['--version']);

      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe('0.1.1');
    },
    15000,
  );

  it(
    'displays French CLI help with --help and exits with code 0',
    async () => {
      const result = await runCompiledCli(['--help']);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('Usage: osborn');
      expect(result.stdout).toContain('Interface CLI interactive');
      expect(result.stdout).toContain('start');
    },
    15000,
  );

  it(
    'displays welcome banner and exits cleanly when started without a TTY',
    async () => {
      const result = await runCompiledCli([]);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('OSBORN');
      expect(result.stdout).toContain('v0.1.1');
      expect(result.stdout).toContain('terminal interactif');
    },
    15000,
  );

  it(
    'runs real project analysis via `osborn analyze <path>` and exits cleanly',
    async () => {
      const fixturePath = resolve(process.cwd(), 'tests/fixtures/react-vite');
      const result = await runCompiledCli(['analyze', fixturePath]);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('OSBORN — ANALYSE DU PROJET');
      expect(result.stdout).toContain('fixture-react-vite');
      expect(result.stdout).toContain('React');
      expect(result.stdout).toContain('Vite');
      expect(result.stdout).toContain('Analyse terminée.');
    },
    15000,
  );

  it(
    'displays GitHub auth status cleanly via `osborn auth --status` without hanging',
    async () => {
      const result = await runCompiledCli(['auth', '--status']);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('OSBORN — COMPTE GITHUB');
    },
    15000,
  );

  it(
    'exits cleanly with non-TTY notice when `osborn publish` is invoked without a TTY',
    async () => {
      const result = await runCompiledCli(['publish']);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('terminal interactif');
    },
    15000,
  );

  it(
    'exits cleanly with non-TTY notice when `osborn update` is invoked without a TTY',
    async () => {
      const result = await runCompiledCli(['update']);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('terminal interactif');
    },
    15000,
  );

  it(
    'exits cleanly with non-TTY notice when `osborn branches` is invoked without a TTY',
    async () => {
      const result = await runCompiledCli(['branches']);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('terminal interactif');
    },
    15000,
  );
});
