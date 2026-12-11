import chalk from 'chalk';

export interface TerminalCapabilities {
  readonly width: number;
  readonly unicode: boolean;
  readonly isTTY: boolean;
}

export interface UiSymbols {
  readonly check: string;
  readonly cross: string;
  readonly warn: string;
  readonly info: string;
  readonly cancel: string;
  readonly arrow: string;
  readonly bullet: string;
  readonly line: string;
  readonly box: {
    readonly topLeft: string;
    readonly topRight: string;
    readonly bottomLeft: string;
    readonly bottomRight: string;
    readonly horizontal: string;
    readonly vertical: string;
  };
}

const UNICODE_SYMBOLS: UiSymbols = {
  check: '✓',
  cross: '✗',
  warn: '!',
  info: 'i',
  cancel: '↩',
  arrow: '→',
  bullet: '•',
  line: '─',
  box: {
    topLeft: '╭',
    topRight: '╮',
    bottomLeft: '╰',
    bottomRight: '╯',
    horizontal: '─',
    vertical: '│',
  },
};

const ASCII_SYMBOLS: UiSymbols = {
  check: 'v',
  cross: 'x',
  warn: '!',
  info: 'i',
  cancel: '<-',
  arrow: '->',
  bullet: '-',
  line: '-',
  box: {
    topLeft: '+',
    topRight: '+',
    bottomLeft: '+',
    bottomRight: '+',
    horizontal: '-',
    vertical: '|',
  },
};

/**
 * Detects whether the current terminal reliably renders Unicode box-drawing and block characters.
 * Falls back to pure ASCII on legacy Windows PowerShell 5.1 / CMD consoles when UTF-8 support is uncertain.
 */
export function isUnicodeSupported(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): boolean {
  if (env['OSBORN_ASCII'] === '1') {
    return false;
  }

  if (platform !== 'win32') {
    return env['TERM'] !== 'linux';
  }

  return Boolean(
    env['WT_SESSION'] ||
      env['TERMINUS_SUBLIME'] ||
      env['ConEmuTask'] === '{cmd::Cmder}' ||
      env['TERM_PROGRAM'] === 'vscode' ||
      env['TERM_PROGRAM'] === 'WezTerm' ||
      env['TERM_PROGRAM'] === 'Hyper' ||
      env['TERM'] === 'xterm-256color' ||
      env['TERM'] === 'alacritty' ||
      env['CI'],
  );
}

export function getTerminalWidth(
  stream: { readonly columns?: number } = process.stdout,
): number {
  const columns = stream.columns;
  if (typeof columns === 'number' && Number.isFinite(columns) && columns >= 20) {
    return columns;
  }
  return 80;
}

export function getTerminalCapabilities(
  stream: { readonly columns?: number; readonly isTTY?: boolean } = process.stdout,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): TerminalCapabilities {
  return {
    width: getTerminalWidth(stream),
    unicode: isUnicodeSupported(env, platform),
    isTTY: Boolean(stream.isTTY),
  };
}

export function getUiSymbols(unicode: boolean = isUnicodeSupported()): UiSymbols {
  return unicode ? UNICODE_SYMBOLS : ASCII_SYMBOLS;
}

const ANSI_ESCAPE_PATTERN = /\x1B\[[0-9;]*m/g;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_ESCAPE_PATTERN, '');
}

/**
 * OSBORN official dark-terminal graphic palette:
 * - Primary: Electric cyan
 * - Secondary: Violet / soft magenta
 * - Semantic: Green (success), Yellow (warning), Red (error), Gray/dim (metadata)
 */
export const theme = {
  brand: (text: string): string => chalk.bold.cyanBright(text),
  brandSecondary: (text: string): string => chalk.bold.magentaBright(text),
  brandBadge: (text: string): string => chalk.bgCyanBright.black.bold(` ${text} `),
  violetBadge: (text: string): string => chalk.bgMagenta.white.bold(` ${text} `),
  version: (text: string): string => chalk.dim(text),
  title: (text: string): string => chalk.bold.white(text),
  subtitle: (text: string): string => chalk.bold.cyan(text),
  section: (text: string): string => chalk.bold.magentaBright(text.toUpperCase()),
  accent: (text: string): string => chalk.cyanBright(text),
  violet: (text: string): string => chalk.magentaBright(text),
  muted: (text: string): string => chalk.gray(text),
  subtle: (text: string): string => chalk.dim(text),
  status: (text: string): string => chalk.yellow(text),
  success: (text: string): string => chalk.greenBright(text),
  error: (text: string): string => chalk.redBright(text),
  key: (text: string): string => chalk.gray(text),
  value: (text: string): string => chalk.white(text),
  highlight: (text: string): string => chalk.bold.cyanBright(text),
} as const;
