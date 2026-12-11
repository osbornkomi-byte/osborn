import { cancel, intro, log, note, outro } from '@clack/prompts';

import {
  formatCancelled,
  formatError,
  formatInfo,
  formatStep,
  formatSuccess,
  formatWarning,
  type StructuredErrorDetails,
} from '../ui/messages.js';
import { theme } from '../ui/theme.js';

export { theme };

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface Logger {
  debug(message: string): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export class TerminalLogger implements Logger {
  private readonly verbose: boolean;

  public constructor(options?: { verbose?: boolean }) {
    this.verbose = options?.verbose ?? false;
  }

  public debug(message: string): void {
    if (this.verbose) {
      log.message(theme.muted(`[debug] ${message}`));
    }
  }

  public info(message: string): void {
    log.info(formatInfo(message));
  }

  public success(message: string): void {
    log.success(formatSuccess(message));
  }

  public warn(message: string): void {
    log.warn(formatWarning(message));
  }

  public error(message: string, details?: StructuredErrorDetails): void {
    log.error(formatError(message, details));
  }

  public step(current: number, total: number, label: string): void {
    log.step(formatStep(current, total, label));
  }

  public raw(text: string): void {
    console.log(text);
  }

  public intro(title: string): void {
    intro(title);
  }

  public outro(message: string): void {
    outro(message);
  }

  public cancel(message: string): void {
    cancel(formatCancelled(message));
  }

  public note(message: string, title?: string): void {
    note(message, title);
  }
}

export function createTerminalLogger(options?: { verbose?: boolean }): TerminalLogger {
  return new TerminalLogger(options);
}
