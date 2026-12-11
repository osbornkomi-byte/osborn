import chalk from 'chalk';

import { getTerminalWidth, isUnicodeSupported, theme } from './theme.js';

export const OSBORN_SIGNATURE = 'YOUR GIT & GITHUB ASSISTANT';
export const OSBORN_TAGLINE =
  'Publish, manage and maintain your projects with confidence.';

export type LogoVariant = 'unicode-full' | 'ascii-full' | 'compact';

export interface RenderLogoOptions {
  readonly version?: string;
  readonly width?: number;
  readonly unicode?: boolean;
  readonly includeTagline?: boolean;
}

const UNICODE_LOGO_LINES: readonly string[] = [
  ' ██████╗ ███████╗██████╗  ██████╗ ██████╗ ███╗   ██╗',
  '██╔═══██╗██╔════╝██╔══██╗██╔═══██╗██╔══██╗████╗  ██║',
  '██║   ██║███████╗██████╔╝██║   ██║██████╔╝██╔██╗ ██║',
  '██║   ██║╚════██║██╔══██╗██║   ██║██╔══██╗██║╚██╗██║',
  '╚██████╔╝███████║██████╔╝╚██████╔╝██║  ██║██║ ╚████║',
  ' ╚═════╝ ╚══════╝╚═════╝  ╚═════╝ ╚═╝  ╚═╝╚═╝  ╚═══╝',
];

const ASCII_LOGO_LINES: readonly string[] = [
  '  ___  ____  ____   ___  ____  _   _ ',
  ' / _ \\/ ___|| __ ) / _ \\|  _ \\| \\ | |',
  '| | | \\___ \\|  _ \\| | | | |_) |  \\| |',
  '| |_| |___) | |_) | |_| |  _ <| |\\  |',
  ' \\___/|____/|____/ \\___/|_| \\_\\_| \\_|',
];

const GRADIENT_STOPS: ReadonlyArray<(line: string) => string> = [
  (line) => chalk.bold.cyanBright(line),
  (line) => chalk.bold.cyan(line),
  (line) => chalk.bold.blueBright(line),
  (line) => chalk.bold.blueBright(line),
  (line) => chalk.bold.magentaBright(line),
  (line) => chalk.magenta(line),
];

export function selectLogoVariant(
  width: number = getTerminalWidth(),
  unicode: boolean = isUnicodeSupported(),
): LogoVariant {
  if (unicode && width >= 58) {
    return 'unicode-full';
  }
  if (width >= 42) {
    return 'ascii-full';
  }
  return 'compact';
}

function applyLogoGradient(lines: readonly string[]): string[] {
  return lines.map((line, index) => {
    const colorizer =
      GRADIENT_STOPS[Math.min(index, GRADIENT_STOPS.length - 1)] ?? theme.brand;
    return colorizer(line);
  });
}

export function renderOsbornLogo(options: RenderLogoOptions = {}): string {
  const width = options.width ?? getTerminalWidth();
  const unicode = options.unicode ?? isUnicodeSupported();
  const includeTagline = options.includeTagline ?? true;
  const variant = selectLogoVariant(width, unicode);

  const normalizedVersion = options.version
    ? options.version.startsWith('v')
      ? options.version
      : `v${options.version}`
    : undefined;

  const lines: string[] = [];

  if (variant === 'unicode-full') {
    lines.push(...applyLogoGradient(UNICODE_LOGO_LINES));
  } else if (variant === 'ascii-full') {
    lines.push(...applyLogoGradient(ASCII_LOGO_LINES));
  } else {
    const versionSuffix = normalizedVersion ? ` ${theme.version(normalizedVersion)}` : '';
    lines.push(`${theme.brandBadge('OSBORN')}${versionSuffix}`);
  }

  if (includeTagline) {
    const versionPart =
      normalizedVersion && variant !== 'compact'
        ? `  ${theme.version(normalizedVersion)}`
        : '';
    lines.push('');
    lines.push(`${theme.brandSecondary(OSBORN_SIGNATURE)}${versionPart}`);
    lines.push(theme.muted(OSBORN_TAGLINE));
  }

  return lines.join('\n');
}
