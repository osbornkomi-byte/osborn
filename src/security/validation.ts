export interface ValidationResult<T> {
  readonly valid: boolean;
  readonly value?: T;
  readonly errors?: readonly string[];
}

const MAX_REPO_NAME_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 350;
const VALID_REPO_NAME_PATTERN = /^[A-Za-z0-9._-]+$/;

/**
 * Validates a GitHub repository name according to GitHub naming rules.
 */
export function validateRepositoryName(rawName: string): ValidationResult<string> {
  const name = rawName.trim();
  const errors: string[] = [];

  if (name.length === 0) {
    errors.push('Le nom du dépôt ne peut pas être vide.');
  } else {
    if (name.length > MAX_REPO_NAME_LENGTH) {
      errors.push(
        `Le nom du dépôt ne peut pas dépasser ${MAX_REPO_NAME_LENGTH} caractères.`,
      );
    }

    if (name === '.' || name === '..') {
      errors.push('Le nom du dépôt ne peut pas être "." ou "..".');
    }

    if (name.startsWith('.') || name.endsWith('.')) {
      errors.push('Le nom du dépôt ne peut ni commencer ni se terminer par un point.');
    }

    if (name.toLowerCase().endsWith('.git')) {
      errors.push('Le nom du dépôt ne doit pas se terminer par ".git".');
    }

    if (!VALID_REPO_NAME_PATTERN.test(name)) {
      errors.push(
        'Le nom du dépôt ne peut contenir que des lettres ASCII, chiffres, points (.), tirets (-) ou underscores (_).',
      );
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, value: name };
}

/**
 * Converts a local folder or package name into a valid GitHub repository name suggestion.
 */
export function suggestRepositoryName(rawName: string): string {
  const normalized = rawName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/^@[^/]+\//, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .replace(/\.git$/i, '')
    .slice(0, MAX_REPO_NAME_LENGTH);

  if (normalized.length === 0 || normalized === '.' || normalized === '..') {
    return 'mon-projet';
  }

  return normalized;
}

export function validateRepositoryDescription(
  rawDescription: string,
): ValidationResult<string> {
  const cleaned = rawDescription.trim();
  const errors: string[] = [];

  if (cleaned.length > MAX_DESCRIPTION_LENGTH) {
    errors.push(
      `La description ne peut pas dépasser ${MAX_DESCRIPTION_LENGTH} caractères.`,
    );
  }

  if (/[\r\n\0]/.test(cleaned)) {
    errors.push('La description doit tenir sur une seule ligne.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, value: cleaned };
}

export function validateCommitMessage(rawMessage: string): ValidationResult<string> {
  const cleaned = rawMessage.trim();
  if (cleaned.length === 0) {
    return {
      valid: false,
      errors: ['Le message de commit ne peut pas être vide.'],
    };
  }

  return { valid: true, value: cleaned };
}

const MAX_BRANCH_NAME_LENGTH = 200;

/**
 * Validates a Git branch name according to git-check-ref-format rules.
 */
export function validateBranchName(rawName: string): ValidationResult<string> {
  const name = rawName.trim();
  const errors: string[] = [];

  if (name.length === 0) {
    errors.push('Le nom de la branche ne peut pas être vide.');
  } else {
    if (name.length > MAX_BRANCH_NAME_LENGTH) {
      errors.push(
        `Le nom de la branche ne peut pas dépasser ${MAX_BRANCH_NAME_LENGTH} caractères.`,
      );
    }

    if (name === '@' || name === 'HEAD') {
      errors.push(`"${name}" est un nom réservé par Git.`);
    }

    if (name.startsWith('-')) {
      errors.push('Le nom de la branche ne peut pas commencer par un tiret ("-").');
    }

    if (name.startsWith('/') || name.endsWith('/')) {
      errors.push('Le nom de la branche ne peut ni commencer ni se terminer par "/".');
    }

    if (name.startsWith('.') || name.endsWith('.')) {
      errors.push('Le nom de la branche ne peut ni commencer ni se terminer par un point.');
    }

    if (name.endsWith('.lock')) {
      errors.push('Le nom de la branche ne peut pas se terminer par ".lock".');
    }

    if (
      /[\s\x00-\x1f\x7f~^:?*[\]\\]/.test(name) ||
      name.includes('..') ||
      name.includes('//') ||
      name.includes('@{')
    ) {
      errors.push(
        'Le nom de la branche contient des caractères ou séquences interdits par Git (espaces, "..", "//", "@{", "~", "^", ":", "?", "*", "[", "\\").',
      );
    }

    const segments = name.split('/');
    if (segments.some((segment) => segment.startsWith('.') || segment.endsWith('.'))) {
      errors.push(
        'Aucun segment du nom de branche ne peut commencer ou se terminer par un point.',
      );
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, value: name };
}

