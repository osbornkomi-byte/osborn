import { redactSensitiveData } from '../security/credential-manager.js';
import { getUiSymbols, isUnicodeSupported, theme } from './theme.js';

export interface StructuredErrorDetails {
  readonly cause?: string;
  readonly solution?: string;
  readonly secrets?: readonly string[];
}

export function formatSuccess(
  message: string,
  unicode: boolean = isUnicodeSupported(),
): string {
  const { check } = getUiSymbols(unicode);
  return `${theme.success(`[${check}]`)} ${redactSensitiveData(message)}`;
}

export function formatInfo(
  message: string,
  unicode: boolean = isUnicodeSupported(),
): string {
  const { info } = getUiSymbols(unicode);
  return `${theme.accent(`[${info}]`)} ${redactSensitiveData(message)}`;
}

export function formatWarning(
  message: string,
  unicode: boolean = isUnicodeSupported(),
): string {
  const { warn } = getUiSymbols(unicode);
  return `${theme.status(`[${warn}]`)} ${redactSensitiveData(message)}`;
}

export function formatCancelled(
  message = "Opération annulée par l'utilisateur.",
  unicode: boolean = isUnicodeSupported(),
): string {
  const { cancel } = getUiSymbols(unicode);
  return `${theme.status(`[${cancel}]`)} ${theme.muted(redactSensitiveData(message))}`;
}

export function formatError(
  message: string,
  details?: StructuredErrorDetails,
  unicode: boolean = isUnicodeSupported(),
): string {
  const { cross } = getUiSymbols(unicode);
  const secrets = details?.secrets ?? [];
  const lines: string[] = [
    `${theme.error(`[${cross}]`)} ${theme.error(redactSensitiveData(message, secrets))}`,
  ];

  if (details?.cause) {
    lines.push(
      `    ${theme.key('Cause   :')} ${theme.muted(redactSensitiveData(details.cause, secrets))}`,
    );
  }

  if (details?.solution) {
    lines.push(
      `    ${theme.accent('Solution :')} ${theme.value(redactSensitiveData(details.solution, secrets))}`,
    );
  }

  return lines.join('\n');
}

export function formatStep(
  step: number,
  total: number,
  label: string,
): string {
  return `${theme.violet(`[${step}/${total}]`)} ${theme.title(redactSensitiveData(label))}`;
}
