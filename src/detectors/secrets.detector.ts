import type { Dirent } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { extname, join, relative, resolve } from 'node:path';

import type {
  SecretDetectionResult,
  SecretFinding,
  SecretRiskType,
  SecretSeverity,
} from '../types/index.js';

export interface SecretFileRule {
  readonly id: string;
  readonly riskType: SecretRiskType;
  readonly severity: SecretSeverity;
  readonly reason: string;
  readonly matchFileName: (fileName: string, relativePath: string) => boolean;
}

export interface SecretContentRule {
  readonly id: string;
  readonly riskType: SecretRiskType;
  readonly severity: SecretSeverity;
  readonly reason: string;
  readonly pattern: RegExp;
  readonly checkPlaceholder?: boolean;
}

export interface SecretsDetectorOptions {
  readonly maxDepth?: number;
  readonly maxFiles?: number;
  readonly maxFileSizeBytes?: number;
  readonly excludedDirs?: ReadonlySet<string>;
  readonly fileRules?: readonly SecretFileRule[];
  readonly contentRules?: readonly SecretContentRule[];
}

export interface SecretsDetector {
  scan(cwd: string): Promise<SecretDetectionResult>;
}

const DEFAULT_MAX_DEPTH = 8;
const DEFAULT_MAX_FILES = 1000;
const DEFAULT_MAX_FILE_SIZE_BYTES = 256 * 1024;

export const DEFAULT_EXCLUDED_DIRS = new Set<string>([
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.astro',
  '.vite',
  '.cache',
  '.turbo',
  'vendor',
  'target',
  '__pycache__',
  '.venv',
  'venv',
  '.idea',
  '.vscode',
]);

const SKIP_CONTENT_FILES = new Set<string>([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'Cargo.lock',
  'poetry.lock',
  'composer.lock',
  'Gemfile.lock',
]);

const BINARY_EXTENSIONS = new Set<string>([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.bmp',
  '.svg',
  '.pdf',
  '.zip',
  '.tar',
  '.gz',
  '.7z',
  '.rar',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.wasm',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.mp3',
  '.mp4',
  '.mov',
  '.avi',
  '.sqlite',
  '.db',
]);

function isExampleOrTemplateFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return (
    lower.endsWith('.example') ||
    lower.endsWith('.sample') ||
    lower.endsWith('.template') ||
    lower.endsWith('.dist') ||
    lower.includes('.example.') ||
    lower.includes('.sample.') ||
    lower.includes('.template.')
  );
}

function isPlaceholderValue(rawValue: string): boolean {
  const cleaned = rawValue.trim().replace(/^['"`]|['"`]$/g, '').trim();
  if (cleaned.length < 8) {
    return true;
  }

  const lower = cleaned.toLowerCase();
  const placeholderPatterns = [
    /^<.*>$/,
    /^\$\{.*\}$/,
    /^\{\{.*\}\}$/,
    /^process\.env\./i,
    /^import\.meta\.env\./i,
    /^os\.environ/i,
    /^your[_-]/i,
    /^my[_-]/i,
    /^replace[_-]/i,
    /^change[_-]?me/i,
    /^placeholder/i,
    /^example/i,
    /^sample/i,
    /^dummy/i,
    /^fake/i,
    /^test[_-]/i,
    /^[x*#._-]+$/i,
    /^(true|false|null|undefined|none|empty)$/i,
  ];

  return placeholderPatterns.some((pattern) => pattern.test(lower));
}

export const DEFAULT_FILE_RULES: readonly SecretFileRule[] = [
  {
    id: 'env-file',
    riskType: 'env-file',
    severity: 'high',
    reason: "Fichier de variables d'environnement susceptible de contenir des secrets.",
    matchFileName: (fileName) => {
      const lower = fileName.toLowerCase();
      if (isExampleOrTemplateFile(lower)) {
        return false;
      }
      return lower === '.env' || lower.startsWith('.env.');
    },
  },
  {
    id: 'private-key-file',
    riskType: 'private-key',
    severity: 'high',
    reason: 'Fichier de clé privée potentiellement sensible.',
    matchFileName: (fileName) => {
      const lower = fileName.toLowerCase();
      if (isExampleOrTemplateFile(lower)) {
        return false;
      }
      return (
        lower.endsWith('.pem') ||
        lower.endsWith('.key') ||
        lower === 'id_rsa' ||
        lower === 'id_ed25519' ||
        lower === 'id_dsa' ||
        lower === 'id_ecdsa'
      );
    },
  },
  {
    id: 'private-certificate-file',
    riskType: 'certificate',
    severity: 'high',
    reason: 'Fichier de certificat privé ou magasin de clés.',
    matchFileName: (fileName) => {
      const lower = fileName.toLowerCase();
      return (
        lower.endsWith('.p12') ||
        lower.endsWith('.pfx') ||
        lower.endsWith('.jks') ||
        lower.endsWith('.keystore')
      );
    },
  },
  {
    id: 'credentials-config-file',
    riskType: 'credentials-file',
    severity: 'high',
    reason: "Fichier de configuration d'identifiants sensibles.",
    matchFileName: (fileName) => {
      const lower = fileName.toLowerCase();
      if (isExampleOrTemplateFile(lower)) {
        return false;
      }
      return (
        lower === 'credentials.json' ||
        lower === 'secrets.json' ||
        lower === 'secrets.yaml' ||
        lower === 'secrets.yml' ||
        lower === '.pypirc' ||
        lower === '.netrc' ||
        /^service[-_]?account.*\.json$/i.test(lower)
      );
    },
  },
];

export const DEFAULT_CONTENT_RULES: readonly SecretContentRule[] = [
  {
    id: 'private-key-header',
    riskType: 'private-key',
    severity: 'high',
    reason: 'Bloc de clé privée détecté dans le contenu du fichier.',
    pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/,
  },
  {
    id: 'github-access-token',
    riskType: 'access-token',
    severity: 'high',
    reason: "Jeton d'accès GitHub potentiel détecté.",
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/,
  },
  {
    id: 'aws-access-key',
    riskType: 'api-key',
    severity: 'high',
    reason: "Clé d'accès AWS potentielle détectée.",
    pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  },
  {
    id: 'provider-api-key',
    riskType: 'api-key',
    severity: 'high',
    reason: 'Clé API de service tiers potentielle détectée.',
    pattern: /\b(?:sk_live_[A-Za-z0-9]{16,}|sk-proj-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{16,})\b/,
  },
  {
    id: 'npmrc-auth-token',
    riskType: 'access-token',
    severity: 'high',
    reason: "Jeton d'authentification npm détecté dans le fichier.",
    pattern: /_authToken\s*=\s*([^\s#]+)/,
    checkPlaceholder: true,
  },
  {
    id: 'generic-api-key-assignment',
    riskType: 'api-key',
    severity: 'medium',
    reason: 'Clé API potentielle définie en dur dans le fichier.',
    pattern:
      /(?:^|[\s,{])["']?[A-Z0-9_]*API[_-]?KEY["']?\s*[:=]\s*["']?([^\s"',;}{]+)["']?/m,
    checkPlaceholder: true,
  },
  {
    id: 'generic-token-assignment',
    riskType: 'access-token',
    severity: 'medium',
    reason: "Jeton d'accès ou secret d'authentification potentiel défini en dur.",
    pattern:
      /(?:^|[\s,{])["']?[A-Z0-9_]*(?:ACCESS[_-]?TOKEN|AUTH[_-]?TOKEN|CLIENT[_-]?SECRET)["']?\s*[:=]\s*["']?([^\s"',;}{]+)["']?/m,
    checkPlaceholder: true,
  },
  {
    id: 'generic-password-assignment',
    riskType: 'password',
    severity: 'medium',
    reason: 'Mot de passe potentiel défini en dur dans le fichier.',
    pattern:
      /(?:^|[\s,{])["']?[A-Z0-9_]*(?:DB_PASSWORD|DATABASE_PASSWORD|SECRET_PASSWORD|ADMIN_PASSWORD|PASSWORD)["']?\s*[:=]\s*["']?([^\s"',;}{]+)["']?/m,
    checkPlaceholder: true,
  },
];

function isLikelyBinary(buffer: Buffer): boolean {
  const sampleLength = Math.min(buffer.length, 1024);
  for (let index = 0; index < sampleLength; index += 1) {
    if (buffer[index] === 0) {
      return true;
    }
  }
  return false;
}

export class DefaultSecretsDetector implements SecretsDetector {
  private readonly maxDepth: number;
  private readonly maxFiles: number;
  private readonly maxFileSizeBytes: number;
  private readonly excludedDirs: ReadonlySet<string>;
  private readonly fileRules: readonly SecretFileRule[];
  private readonly contentRules: readonly SecretContentRule[];

  public constructor(options: SecretsDetectorOptions = {}) {
    this.maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
    this.maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;
    this.maxFileSizeBytes = options.maxFileSizeBytes ?? DEFAULT_MAX_FILE_SIZE_BYTES;
    this.excludedDirs = options.excludedDirs ?? DEFAULT_EXCLUDED_DIRS;
    this.fileRules = options.fileRules ?? DEFAULT_FILE_RULES;
    this.contentRules = options.contentRules ?? DEFAULT_CONTENT_RULES;
  }

  public async scan(cwd: string): Promise<SecretDetectionResult> {
    const rootPath = resolve(cwd);
    const findings: SecretFinding[] = [];
    const skippedDirectories = new Set<string>();
    const state = { scannedFilesCount: 0, truncated: false };

    await this.walkDirectory(rootPath, rootPath, 0, findings, skippedDirectories, state);

    findings.sort(
      (a, b) =>
        a.filePath.localeCompare(b.filePath) || a.rule.localeCompare(b.rule),
    );

    return {
      scannedFilesCount: state.scannedFilesCount,
      skippedDirectories: [...skippedDirectories].sort((a, b) => a.localeCompare(b)),
      findings,
      hasSecrets: findings.length > 0,
      truncated: state.truncated,
    };
  }

  private async walkDirectory(
    rootPath: string,
    currentDir: string,
    depth: number,
    findings: SecretFinding[],
    skippedDirectories: Set<string>,
    state: { scannedFilesCount: number; truncated: boolean },
  ): Promise<void> {
    if (depth > this.maxDepth || state.truncated) {
      return;
    }

    let entries: Dirent[];
    try {
      entries = await readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (state.scannedFilesCount >= this.maxFiles) {
        state.truncated = true;
        return;
      }

      const fullPath = join(currentDir, entry.name);
      const relPath = relative(rootPath, fullPath).replaceAll('\\', '/');

      if (entry.isDirectory()) {
        if (this.excludedDirs.has(entry.name)) {
          skippedDirectories.add(relPath);
          continue;
        }
        await this.walkDirectory(
          rootPath,
          fullPath,
          depth + 1,
          findings,
          skippedDirectories,
          state,
        );
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      state.scannedFilesCount += 1;
      await this.inspectFile(fullPath, entry.name, relPath, findings);
    }
  }

  private async inspectFile(
    fullPath: string,
    fileName: string,
    relPath: string,
    findings: SecretFinding[],
  ): Promise<void> {
    const matchedRules = new Set<string>();

    for (const rule of this.fileRules) {
      if (rule.matchFileName(fileName, relPath)) {
        matchedRules.add(rule.id);
        findings.push({
          filePath: relPath,
          rule: rule.id,
          riskType: rule.riskType,
          severity: rule.severity,
          reason: rule.reason,
        });
      }
    }

    if (
      SKIP_CONTENT_FILES.has(fileName) ||
      isExampleOrTemplateFile(fileName) ||
      BINARY_EXTENSIONS.has(extname(fileName).toLowerCase())
    ) {
      return;
    }

    // If already flagged as a private key/certificate file, avoid duplicate noisy scanning.
    if (
      matchedRules.has('private-key-file') ||
      matchedRules.has('private-certificate-file')
    ) {
      return;
    }

    let buffer: Buffer;
    try {
      const fileStat = await stat(fullPath);
      if (!fileStat.isFile() || fileStat.size === 0 || fileStat.size > this.maxFileSizeBytes) {
        return;
      }
      buffer = await readFile(fullPath);
    } catch {
      return;
    }

    if (isLikelyBinary(buffer)) {
      return;
    }

    const content = buffer.toString('utf8');

    for (const rule of this.contentRules) {
      if (matchedRules.has(rule.id)) {
        continue;
      }

      const match = content.match(rule.pattern);
      if (!match) {
        continue;
      }

      if (rule.checkPlaceholder) {
        const capturedValue = match[1] ?? '';
        if (isPlaceholderValue(capturedValue)) {
          continue;
        }
      }

      matchedRules.add(rule.id);
      // Security invariant: never store or return the matched secret value.
      findings.push({
        filePath: relPath,
        rule: rule.id,
        riskType: rule.riskType,
        severity: rule.severity,
        reason: rule.reason,
      });
    }
  }
}

export function createSecretsDetector(
  options?: SecretsDetectorOptions,
): SecretsDetector {
  return new DefaultSecretsDetector(options);
}
