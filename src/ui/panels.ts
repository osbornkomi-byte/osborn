import {
  getTerminalWidth,
  getUiSymbols,
  isUnicodeSupported,
  stripAnsi,
  theme,
} from './theme.js';

export type StatusKind = 'ok' | 'warn' | 'error' | 'neutral';

export function renderDivider(
  width: number = getTerminalWidth(),
  unicode: boolean = isUnicodeSupported(),
): string {
  const { line } = getUiSymbols(unicode);
  const effectiveWidth = Math.max(20, Math.min(width - 6, 56));
  return theme.subtle(line.repeat(effectiveWidth));
}

export function renderSectionHeader(title: string): string {
  return theme.section(title);
}

export function renderStatusLine(
  kind: StatusKind,
  label: string,
  unicode: boolean = isUnicodeSupported(),
): string {
  const symbols = getUiSymbols(unicode);

  if (kind === 'ok') {
    return `${theme.success(symbols.check)} ${label}`;
  }
  if (kind === 'warn') {
    return `${theme.status(symbols.warn)} ${theme.status(label)}`;
  }
  if (kind === 'error') {
    return `${theme.error(symbols.cross)} ${theme.error(label)}`;
  }
  return `${theme.muted('-')} ${theme.muted(label)}`;
}

export function renderKeyValueList(
  entries: ReadonlyArray<readonly [string, string]>,
): string {
  if (entries.length === 0) {
    return '';
  }

  const maxKeyLen = Math.max(...entries.map(([key]) => key.length));
  return entries
    .map(([key, value]) => {
      const paddedKey = key.padEnd(maxKeyLen, ' ');
      return `${theme.key(paddedKey)} ${theme.subtle(':')} ${value}`;
    })
    .join('\n');
}

export function renderFramedBanner(
  title: string,
  options?: {
    readonly width?: number;
    readonly unicode?: boolean;
    readonly tone?: 'brand' | 'success' | 'warn' | 'error';
  },
): string {
  const unicode = options?.unicode ?? isUnicodeSupported();
  const terminalWidth = options?.width ?? getTerminalWidth();
  const tone = options?.tone ?? 'brand';
  const { box } = getUiSymbols(unicode);

  const plainTitle = stripAnsi(title).trim();
  const minInner = plainTitle.length + 4;
  const maxInner = Math.max(minInner, Math.min(terminalWidth - 8, 44));
  const innerWidth = Math.max(minInner, Math.min(maxInner, 40));

  const totalPad = Math.max(0, innerWidth - plainTitle.length);
  const leftPad = Math.floor(totalPad / 2);
  const rightPad = totalPad - leftPad;

  const borderColor =
    tone === 'success'
      ? theme.success
      : tone === 'warn'
        ? theme.status
        : tone === 'error'
          ? theme.error
          : theme.accent;

  const titleColor =
    tone === 'success'
      ? theme.success
      : tone === 'warn'
        ? theme.status
        : tone === 'error'
          ? theme.error
          : theme.brand;

  const top = borderColor(
    `${box.topLeft}${box.horizontal.repeat(innerWidth)}${box.topRight}`,
  );
  const middle = `${borderColor(box.vertical)}${' '.repeat(leftPad)}${titleColor(plainTitle)}${' '.repeat(rightPad)}${borderColor(box.vertical)}`;
  const bottom = borderColor(
    `${box.bottomLeft}${box.horizontal.repeat(innerWidth)}${box.bottomRight}`,
  );

  return [top, middle, bottom].join('\n');
}
