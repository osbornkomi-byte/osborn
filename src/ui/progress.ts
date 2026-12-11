import type { Writable } from 'node:stream';

import { spinner } from '@clack/prompts';

import { redactSensitiveData } from '../security/credential-manager.js';
import { formatError, formatStep, formatSuccess } from './messages.js';

export interface ProgressOptions {
  readonly output?: Writable & { readonly isTTY?: boolean };
  readonly signal?: AbortSignal;
  readonly enabled?: boolean;
}

export interface ProgressHandle {
  start(message: string): void;
  update(message: string): void;
  succeed(message: string): void;
  fail(message: string): void;
  stop(message?: string): void;
}

/**
 * Creates a clean terminal progress indicator.
 * Automatically disables animation in non-TTY streams to prevent ANSI residue.
 */
export function createProgressIndicator(
  options: ProgressOptions = {},
): ProgressHandle {
  const output = options.output ?? process.stdout;
  const interactive = options.enabled ?? Boolean(output.isTTY);

  if (!interactive) {
    return {
      start: () => undefined,
      update: () => undefined,
      succeed: () => undefined,
      fail: () => undefined,
      stop: () => undefined,
    };
  }

  const instance = spinner({
    output,
    signal: options.signal,
  });
  let running = false;

  return {
    start: (message: string): void => {
      running = true;
      instance.start(redactSensitiveData(message));
    },
    update: (message: string): void => {
      if (running) {
        instance.message(redactSensitiveData(message));
      }
    },
    succeed: (message: string): void => {
      if (running) {
        running = false;
        instance.stop(formatSuccess(message));
      }
    },
    fail: (message: string): void => {
      if (running) {
        running = false;
        instance.error(formatError(message));
      }
    },
    stop: (message?: string): void => {
      if (running) {
        running = false;
        instance.stop(message ? redactSensitiveData(message) : '');
      }
    },
  };
}

/**
 * Executes an async operation wrapped with a real progress spinner that always stops cleanly.
 */
export async function runWithProgress<T>(
  label: string,
  task: () => Promise<T>,
  options?: ProgressOptions & {
    readonly successMessage?: string | ((result: T) => string);
    readonly errorMessage?: string;
    readonly step?: { readonly current: number; readonly total: number };
  },
): Promise<T> {
  const progress = createProgressIndicator(options);
  const startLabel = options?.step
    ? formatStep(options.step.current, options.step.total, label)
    : label;

  progress.start(startLabel);
  try {
    const result = await task();
    const doneMessage =
      typeof options?.successMessage === 'function'
        ? options.successMessage(result)
        : (options?.successMessage ?? label);
    progress.succeed(doneMessage);
    return result;
  } catch (error: unknown) {
    progress.fail(options?.errorMessage ?? `Échec : ${label}`);
    throw error;
  }
}
