import { execFile } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { simpleGit } from 'simple-git';

import { parseRemoteInfo, sanitizeRemoteUrl } from '../detectors/git.detector.js';
import { redactSensitiveData } from '../security/credential-manager.js';
import { validateBranchName } from '../security/validation.js';
import type {
  BranchMergeCheckResult,
  BranchOverview,
  GitignorePreparationPlan,
  LocalBranchInfo,
  MergeBranchResult,
  ProjectAnalysisResult,
  RemoteBranchInfo,
  RemoteInfo,
  RemoteSyncStatus,
  RenamedFileEntry,
  WorkingTreeChanges,
} from '../types/index.js';
import { OsbornError } from '../utils/errors.js';

const execFileAsync = promisify(execFile);

export type ExecFileLike = (
  file: string,
  args: readonly string[],
  options: {
    readonly cwd?: string;
    readonly env?: NodeJS.ProcessEnv;
    readonly timeout?: number;
    readonly signal?: AbortSignal;
    readonly windowsHide?: boolean;
  },
) => Promise<{ readonly stdout: string; readonly stderr: string }>;

export interface GitServiceOptions {
  readonly binary?: string;
  readonly timeoutMs?: number;
  readonly execFileFn?: ExecFileLike;
}

export interface PushBranchOptions {
  readonly remote?: string;
  readonly branch: string;
  readonly token?: string;
  readonly signal?: AbortSignal;
}

export interface FetchRemoteOptions {
  readonly remote?: string;
  readonly token?: string;
  readonly signal?: AbortSignal;
}

export interface PullRemoteOptions {
  readonly remote?: string;
  readonly branch: string;
  readonly token?: string;
  readonly signal?: AbortSignal;
}

export interface SafeDiffOptions {
  readonly excludedPaths?: readonly string[];
  readonly maxLines?: number;
}

export interface CreateBranchOptions {
  readonly name: string;
  readonly startPoint?: string;
  readonly track?: boolean;
}

export interface MergeBranchOptions {
  readonly sourceBranch: string;
  readonly targetBranch: string;
}

export interface DeleteRemoteBranchOptions {
  readonly remote?: string;
  readonly branch: string;
  readonly token?: string;
  readonly signal?: AbortSignal;
}

export interface TrackRemoteBranchOptions {
  readonly localBranch: string;
  readonly remote?: string;
  readonly remoteBranch?: string;
}

export interface GitService {
  readonly name: 'git';
  initRepository(cwd: string, defaultBranch?: string): Promise<{ readonly branch: string }>;
  getCurrentBranch(cwd: string): Promise<string | null>;
  getTrackedFiles(cwd: string): Promise<readonly string[]>;
  isPathIgnored(cwd: string, relativePath: string): Promise<boolean>;
  planGitignoreAdditions(
    cwd: string,
    analysis: ProjectAnalysisResult,
    extraEntries?: readonly string[],
  ): Promise<GitignorePreparationPlan>;
  applyGitignoreAdditions(cwd: string, additions: readonly string[]): Promise<boolean>;
  getFilesPendingCommit(cwd: string): Promise<readonly string[]>;
  getWorkingTreeChanges(cwd: string): Promise<WorkingTreeChanges>;
  getSafeDiffPreview(cwd: string, options?: SafeDiffOptions): Promise<string>;
  stageAllChanges(cwd: string): Promise<void>;
  hasStagedChanges(cwd: string): Promise<boolean>;
  createCommit(
    cwd: string,
    message: string,
  ): Promise<{ readonly created: boolean; readonly hash?: string }>;
  getRemotes(cwd: string): Promise<readonly RemoteInfo[]>;
  configureOriginRemote(
    cwd: string,
    cleanUrl: string,
    options?: { readonly replaceExisting?: boolean },
  ): Promise<void>;
  fetchRemote(cwd: string, options?: FetchRemoteOptions): Promise<void>;
  getRemoteSyncStatus(
    cwd: string,
    options: { readonly remote?: string; readonly branch: string },
  ): Promise<RemoteSyncStatus>;
  pullRemoteChanges(cwd: string, options: PullRemoteOptions): Promise<void>;
  pushBranch(cwd: string, options: PushBranchOptions): Promise<void>;
  listBranches(cwd: string): Promise<BranchOverview>;
  isBranchMerged(
    cwd: string,
    branchName: string,
    referenceBranch: string,
  ): Promise<BranchMergeCheckResult>;
  createBranch(cwd: string, options: CreateBranchOptions): Promise<void>;
  switchBranch(cwd: string, branchName: string): Promise<void>;
  mergeBranch(cwd: string, options: MergeBranchOptions): Promise<MergeBranchResult>;
  deleteLocalBranch(cwd: string, branchName: string): Promise<void>;
  deleteRemoteBranch(cwd: string, options: DeleteRemoteBranchOptions): Promise<void>;
  trackRemoteBranch(cwd: string, options: TrackRemoteBranchOptions): Promise<void>;
}

const DEFAULT_GIT_TIMEOUT_MS = 30_000;

const COMMON_HEAVY_EXCLUSIONS: readonly string[] = [
  'node_modules/',
  'dist/',
  'build/',
  '.venv/',
  'venv/',
  '__pycache__/',
  '.next/',
  'coverage/',
];

const ASKPASS_NODE_SCRIPT = [
  'const prompt = (process.argv[2] ?? "").toLowerCase();',
  'if (prompt.includes("username")) {',
  '  process.stdout.write("x-access-token\\n");',
  '} else if (prompt.includes("password")) {',
  '  process.stdout.write((process.env.OSBORN_GIT_ASKPASS_TOKEN ?? "") + "\\n");',
  '}',
  '',
].join('\n');

function normalizeIgnoreEntry(entry: string): string {
  return entry.trim().replace(/^\/+/, '').replace(/\/+$/, '');
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await stat(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function createEphemeralAskPassHelper(): Promise<{
  readonly tempDir: string;
  readonly wrapperPath: string;
}> {
  const tempDir = await mkdtemp(join(tmpdir(), 'osborn-askpass-'));
  const scriptPath = join(tempDir, 'askpass.mjs');
  await writeFile(scriptPath, ASKPASS_NODE_SCRIPT, { encoding: 'utf8', mode: 0o600 });

  if (process.platform === 'win32') {
    const wrapperPath = join(tempDir, 'askpass.cmd');
    const cmdContent = `@echo off\r\n"${process.execPath}" "${scriptPath}" %*\r\n`;
    await writeFile(wrapperPath, cmdContent, { encoding: 'utf8' });
    return { tempDir, wrapperPath };
  }

  const wrapperPath = join(tempDir, 'askpass.sh');
  const shContent = `#!/bin/sh\nexec "${process.execPath}" "${scriptPath}" "$@"\n`;
  await writeFile(wrapperPath, shContent, { encoding: 'utf8', mode: 0o700 });
  await chmod(wrapperPath, 0o700);
  return { tempDir, wrapperPath };
}

function classifyPushError(error: unknown, token?: string): OsbornError {
  const secrets = token ? [token] : [];

  if (error instanceof Error && error.name === 'AbortError') {
    return new OsbornError(
      "Envoi vers GitHub annulé par l'utilisateur.",
      'PUBLICATION_CANCELLED',
    );
  }

  const stderr =
    typeof error === 'object' &&
    error !== null &&
    'stderr' in error &&
    typeof (error as { stderr?: unknown }).stderr === 'string'
      ? (error as { stderr: string }).stderr
      : '';
  const rawMessage = [
    error instanceof Error ? error.message : String(error),
    stderr,
  ]
    .filter(Boolean)
    .join('\n');

  const safeMessage = redactSensitiveData(rawMessage, secrets);
  const lower = safeMessage.toLowerCase();

  if (
    lower.includes('non-fast-forward') ||
    lower.includes('fetch first') ||
    lower.includes('rejected')
  ) {
    return new OsbornError(
      `Conflit de branche lors du push vers GitHub : ${safeMessage}`,
      'BRANCH_CONFLICT',
    );
  }

  if (
    lower.includes('could not resolve host') ||
    lower.includes('failed to connect') ||
    lower.includes('network is unreachable') ||
    lower.includes('timed out')
  ) {
    return new OsbornError(
      `Connexion Internet ou accès réseau à GitHub indisponible pendant le push : ${safeMessage}`,
      'AUTH_NETWORK_ERROR',
    );
  }

  if (
    lower.includes('authentication failed') ||
    lower.includes('invalid username or password') ||
    lower.includes('401')
  ) {
    return new OsbornError(
      "L'authentification GitHub a été refusée lors du push. Vérifiez votre session OAuth.",
      'AUTH_INVALID_TOKEN',
    );
  }

  if (lower.includes('permission') || lower.includes('403')) {
    return new OsbornError(
      'Permissions GitHub insuffisantes pour pousser sur ce dépôt.',
      'AUTH_INSUFFICIENT_PERMISSIONS',
    );
  }

  return new OsbornError(
    `Échec de l'envoi (git push) vers GitHub : ${safeMessage}`,
    'PUSH_FAILED',
  );
}

function classifySyncError(
  error: unknown,
  operation: 'fetch' | 'pull',
  token?: string,
): OsbornError {
  const secrets = token ? [token] : [];

  if (error instanceof Error && error.name === 'AbortError') {
    return new OsbornError(
      "Synchronisation Git annulée par l'utilisateur.",
      'PUBLICATION_CANCELLED',
    );
  }

  const stderr =
    typeof error === 'object' &&
    error !== null &&
    'stderr' in error &&
    typeof (error as { stderr?: unknown }).stderr === 'string'
      ? (error as { stderr: string }).stderr
      : '';
  const rawMessage = [
    error instanceof Error ? error.message : String(error),
    stderr,
  ]
    .filter(Boolean)
    .join('\n');

  const safeMessage = redactSensitiveData(rawMessage, secrets);
  const lower = safeMessage.toLowerCase();

  if (
    lower.includes('conflict') ||
    lower.includes('automatic merge failed') ||
    lower.includes('unmerged') ||
    lower.includes('would be overwritten')
  ) {
    return new OsbornError(
      `Conflit détecté lors de la synchronisation avec GitHub : ${safeMessage}`,
      'SYNC_CONFLICT',
    );
  }

  if (
    lower.includes('could not resolve host') ||
    lower.includes('failed to connect') ||
    lower.includes('network is unreachable') ||
    lower.includes('timed out')
  ) {
    return new OsbornError(
      `Impossible de contacter GitHub (vérifiez votre connexion Internet) : ${safeMessage}`,
      'AUTH_NETWORK_ERROR',
    );
  }

  if (
    lower.includes('authentication failed') ||
    lower.includes('invalid username or password') ||
    lower.includes('401')
  ) {
    return new OsbornError(
      "L'authentification GitHub a été refusée lors de la synchronisation. Reconnectez votre compte.",
      'AUTH_INVALID_TOKEN',
    );
  }

  if (lower.includes('repository not found') || lower.includes('404')) {
    return new OsbornError(
      'Le dépôt GitHub distant est introuvable ou inaccessible avec votre compte actuel.',
      'REMOTE_REPO_INACCESSIBLE',
    );
  }

  if (lower.includes('permission') || lower.includes('403')) {
    return new OsbornError(
      'Permissions GitHub insuffisantes pour accéder à ce dépôt.',
      'AUTH_INSUFFICIENT_PERMISSIONS',
    );
  }

  const label = operation === 'fetch' ? 'la récupération (git fetch)' : 'la synchronisation (git pull)';
  return new OsbornError(`Échec de ${label} : ${safeMessage}`, 'AUTH_NETWORK_ERROR');
}

export class LocalGitService implements GitService {
  public readonly name = 'git' as const;

  private readonly binary: string;
  private readonly timeoutMs: number;
  private readonly execFileFn: ExecFileLike;

  public constructor(options: GitServiceOptions = {}) {
    this.binary = options.binary ?? 'git';
    this.timeoutMs = options.timeoutMs ?? DEFAULT_GIT_TIMEOUT_MS;
    this.execFileFn =
      options.execFileFn ??
      (async (file, args, opts) => {
        const result = await execFileAsync(file, [...args], opts);
        return {
          stdout: String(result.stdout ?? ''),
          stderr: String(result.stderr ?? ''),
        };
      });
  }

  private createClient(cwd: string) {
    return simpleGit({
      baseDir: resolve(cwd),
      binary: this.binary,
      maxConcurrentProcesses: 2,
      timeout: { block: this.timeoutMs },
    });
  }

  public async initRepository(
    cwd: string,
    defaultBranch = 'main',
  ): Promise<{ readonly branch: string }> {
    const resolvedCwd = resolve(cwd);
    const localGitDir = join(resolvedCwd, '.git');

    if (await pathExists(localGitDir)) {
      const existingBranch = (await this.getCurrentBranch(resolvedCwd)) ?? defaultBranch;
      return { branch: existingBranch };
    }

    const git = this.createClient(resolvedCwd);

    try {
      await git.init(['-b', defaultBranch]);
      return { branch: defaultBranch };
    } catch {
      try {
        await git.init();
        await git.raw(['symbolic-ref', 'HEAD', `refs/heads/${defaultBranch}`]);
        return { branch: defaultBranch };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        throw new OsbornError(
          `Impossible d'initialiser Git dans ${resolvedCwd} : ${redactSensitiveData(message)}`,
          'GIT_INIT_FAILED',
        );
      }
    }
  }

  public async getCurrentBranch(cwd: string): Promise<string | null> {
    const git = this.createClient(cwd);

    try {
      const symbolic = (await git.raw(['symbolic-ref', '--short', 'HEAD'])).trim();
      if (symbolic.length > 0) {
        return symbolic;
      }
    } catch {
      // Fallback for detached HEAD or unusual state.
    }

    try {
      const abbrev = (await git.revparse(['--abbrev-ref', 'HEAD'])).trim();
      if (abbrev.length > 0 && abbrev !== 'HEAD') {
        return abbrev;
      }
    } catch {
      return null;
    }

    return null;
  }

  public async getTrackedFiles(cwd: string): Promise<readonly string[]> {
    const resolvedCwd = resolve(cwd);
    if (!(await pathExists(join(resolvedCwd, '.git')))) {
      return [];
    }

    const git = this.createClient(resolvedCwd);
    try {
      const raw = await git.raw(['ls-files']);
      return raw
        .split(/\r?\n/)
        .map((line) => line.trim().replaceAll('\\', '/'))
        .filter((line) => line.length > 0);
    } catch {
      return [];
    }
  }

  public async isPathIgnored(cwd: string, relativePath: string): Promise<boolean> {
    const resolvedCwd = resolve(cwd);
    const normalized = relativePath.replaceAll('\\', '/');

    if (await pathExists(join(resolvedCwd, '.git'))) {
      try {
        await execFileAsync(
          this.binary,
          ['check-ignore', '-q', '--', normalized],
          {
            cwd: resolvedCwd,
            timeout: 5000,
            windowsHide: true,
          },
        );
        return true;
      } catch {
        return false;
      }
    }

    // Fallback check against local .gitignore before Git is initialized.
    const gitignorePath = join(resolvedCwd, '.gitignore');
    try {
      const raw = await readFile(gitignorePath, 'utf8');
      const lines = raw
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('!'));

      const targetBase = normalized.split('/').pop() ?? normalized;
      for (const pattern of lines) {
        const cleanPattern = normalizeIgnoreEntry(pattern);
        if (cleanPattern === normalized || cleanPattern === targetBase) {
          return true;
        }
        if (cleanPattern === '.env.*' && targetBase.startsWith('.env.')) {
          return true;
        }
        if (normalized.startsWith(`${cleanPattern}/`)) {
          return true;
        }
      }
    } catch {
      // No .gitignore yet.
    }

    return false;
  }

  public async planGitignoreAdditions(
    cwd: string,
    analysis: ProjectAnalysisResult,
    extraEntries: readonly string[] = [],
  ): Promise<GitignorePreparationPlan> {
    const resolvedCwd = resolve(cwd);
    const gitignorePath = join(resolvedCwd, '.gitignore');
    let exists = false;
    let existingLines: string[] = [];

    try {
      const content = await readFile(gitignorePath, 'utf8');
      exists = true;
      existingLines = content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith('#'));
    } catch {
      exists = false;
    }

    const existingNormalized = new Set(existingLines.map(normalizeIgnoreEntry));
    const candidates: string[] = [];

    // Include actually detected heavy/generated directories in the workspace.
    for (const largeDir of analysis.project.largeDirectories) {
      if (largeDir.reason === 'generated') {
        candidates.push(`${largeDir.path.replaceAll('\\', '/')}/`);
      }
    }

    // Include ecosystem-specific standard generated folders.
    const projectType = analysis.project.projectType;
    const techNames = new Set(analysis.framework.technologies.map((tech) => tech.name));

    if (projectType === 'node' || techNames.has('Node.js') || techNames.has('React')) {
      candidates.push('node_modules/', 'dist/', 'build/', 'coverage/');
    }
    if (techNames.has('Next.js')) {
      candidates.push('.next/');
    }
    if (projectType === 'python' || techNames.has('Python')) {
      candidates.push('.venv/', 'venv/', '__pycache__/');
    }
    if (projectType === 'rust') {
      candidates.push('target/');
    }
    if (projectType === 'php') {
      candidates.push('vendor/');
    }

    // Ensure common heavy directories that exist on disk are always considered.
    for (const heavy of COMMON_HEAVY_EXCLUSIONS) {
      const dirName = normalizeIgnoreEntry(heavy);
      if (await pathExists(join(resolvedCwd, dirName))) {
        candidates.push(heavy);
      }
    }

    // Always recommend protecting .env files while keeping .env.example tracked.
    candidates.push('.env', '.env.*', '!.env.example');

    for (const extra of extraEntries) {
      const trimmed = extra.trim().replaceAll('\\', '/');
      if (trimmed.length > 0) {
        candidates.push(trimmed);
      }
    }

    const seenCandidates = new Set<string>();
    const suggestedAdditions: string[] = [];

    for (const candidate of candidates) {
      const norm = normalizeIgnoreEntry(candidate);
      if (seenCandidates.has(norm) || existingNormalized.has(norm)) {
        continue;
      }
      seenCandidates.add(norm);
      suggestedAdditions.push(candidate);
    }

    return {
      exists,
      existingEntries: existingLines,
      suggestedAdditions,
    };
  }

  public async applyGitignoreAdditions(
    cwd: string,
    additions: readonly string[],
  ): Promise<boolean> {
    if (additions.length === 0) {
      return false;
    }

    const resolvedCwd = resolve(cwd);
    const gitignorePath = join(resolvedCwd, '.gitignore');
    let originalContent = '';

    try {
      originalContent = await readFile(gitignorePath, 'utf8');
    } catch {
      originalContent = '';
    }

    const block = ['# Exclusions ajoutées par OSBORN', ...additions, ''].join('\n');
    const separator =
      originalContent.length === 0
        ? ''
        : originalContent.endsWith('\n\n')
          ? ''
          : originalContent.endsWith('\n')
            ? '\n'
            : '\n\n';

    await writeFile(gitignorePath, `${originalContent}${separator}${block}`, 'utf8');
    return true;
  }

  public async getFilesPendingCommit(cwd: string): Promise<readonly string[]> {
    const git = this.createClient(cwd);
    try {
      const status = await git.status();
      return [...new Set(status.files.map((file) => file.path))].sort((a, b) =>
        a.localeCompare(b),
      );
    } catch {
      return [];
    }
  }

  public async getWorkingTreeChanges(cwd: string): Promise<WorkingTreeChanges> {
    const git = this.createClient(cwd);
    try {
      const status = await git.status();

      const renamedMap = new Map<string, RenamedFileEntry>();
      const renamedSources = new Set<string>();
      const renamedTargets = new Set<string>();

      for (const item of status.renamed) {
        const from = item.from.replaceAll('\\', '/');
        const to = item.to.replaceAll('\\', '/');
        renamedMap.set(`${from}->${to}`, { from, to });
        renamedSources.add(from);
        renamedTargets.add(to);
      }

      const deletedSet = new Set<string>();
      for (const file of status.deleted) {
        const normalized = file.replaceAll('\\', '/');
        if (!renamedSources.has(normalized)) {
          deletedSet.add(normalized);
        }
      }

      const addedSet = new Set<string>();
      for (const file of [...status.not_added, ...status.created]) {
        const normalized = file.replaceAll('\\', '/');
        if (!renamedTargets.has(normalized) && !deletedSet.has(normalized)) {
          addedSet.add(normalized);
        }
      }

      const modifiedSet = new Set<string>();
      for (const file of status.modified) {
        const normalized = file.replaceAll('\\', '/');
        if (
          !renamedTargets.has(normalized) &&
          !addedSet.has(normalized) &&
          !deletedSet.has(normalized)
        ) {
          modifiedSet.add(normalized);
        }
      }

      const modified = [...modifiedSet].sort((a, b) => a.localeCompare(b));
      const added = [...addedSet].sort((a, b) => a.localeCompare(b));
      const deleted = [...deletedSet].sort((a, b) => a.localeCompare(b));
      const renamed = [...renamedMap.values()].sort((a, b) =>
        a.to.localeCompare(b.to),
      );
      const totalChanges =
        modified.length + added.length + deleted.length + renamed.length;

      return {
        modified,
        added,
        deleted,
        renamed,
        totalChanges,
        hasChanges: totalChanges > 0,
      };
    } catch {
      return {
        modified: [],
        added: [],
        deleted: [],
        renamed: [],
        totalChanges: 0,
        hasChanges: false,
      };
    }
  }

  public async getSafeDiffPreview(
    cwd: string,
    options: SafeDiffOptions = {},
  ): Promise<string> {
    const resolvedCwd = resolve(cwd);
    const maxLines = Math.max(10, options.maxLines ?? 120);
    const excludeSpecs = (options.excludedPaths ?? []).map(
      (filePath) => `:(exclude)${filePath.replaceAll('\\', '/')}`,
    );
    const pathspecArgs = ['--', '.', ...excludeSpecs];

    const git = this.createClient(resolvedCwd);
    const sections: string[] = [];

    try {
      const unstaged = (await git.raw(['diff', ...pathspecArgs])).trim();
      if (unstaged.length > 0) {
        sections.push(unstaged);
      }
    } catch {
      // Ignore diff errors on unusual repository states.
    }

    try {
      const staged = (await git.raw(['diff', '--cached', ...pathspecArgs])).trim();
      if (staged.length > 0) {
        sections.push(staged);
      }
    } catch {
      // Ignore cached diff errors on unborn repos.
    }

    if (sections.length === 0) {
      return 'Aucun diff textuel à afficher (fichiers nouvellement ajoutés ou changements binaires uniquement).';
    }

    const sanitized = redactSensitiveData(sections.join('\n\n'));
    const lines = sanitized.split(/\r?\n/);

    if (lines.length <= maxLines) {
      return sanitized;
    }

    return [
      ...lines.slice(0, maxLines),
      `... (${lines.length - maxLines} ligne(s) supplémentaire(s) masquée(s))`,
    ].join('\n');
  }

  public async stageAllChanges(cwd: string): Promise<void> {
    const git = this.createClient(cwd);
    try {
      await git.add(['--all']);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw new OsbornError(
        `Impossible de préparer les fichiers (git add) : ${redactSensitiveData(message)}`,
        'COMMIT_FAILED',
      );
    }
  }

  public async hasStagedChanges(cwd: string): Promise<boolean> {
    const git = this.createClient(cwd);
    try {
      const staged = (await git.raw(['diff', '--cached', '--name-only'])).trim();
      return staged.length > 0;
    } catch {
      return false;
    }
  }

  public async createCommit(
    cwd: string,
    message: string,
  ): Promise<{ readonly created: boolean; readonly hash?: string }> {
    const trimmedMessage = message.trim();
    if (trimmedMessage.length === 0) {
      throw new OsbornError(
        'Le message de commit ne peut pas être vide.',
        'COMMIT_FAILED',
      );
    }

    const staged = await this.hasStagedChanges(cwd);
    if (!staged) {
      return { created: false };
    }

    const git = this.createClient(cwd);
    try {
      const result = await git.commit(trimmedMessage);
      return {
        created: true,
        hash: result.commit || undefined,
      };
    } catch (error: unknown) {
      const rawMessage = error instanceof Error ? error.message : String(error);
      const safeMessage = redactSensitiveData(rawMessage);
      const lower = safeMessage.toLowerCase();

      if (lower.includes('author identity unknown') || lower.includes('user.name')) {
        throw new OsbornError(
          'Identité Git non configurée. Configurez votre nom et email Git (`git config --global user.name "Votre Nom"` et `git config --global user.email "vous@exemple.com"`) puis relancez la publication.',
          'COMMIT_FAILED',
        );
      }

      throw new OsbornError(
        `Échec de la création du commit : ${safeMessage}`,
        'COMMIT_FAILED',
      );
    }
  }

  public async getRemotes(cwd: string): Promise<readonly RemoteInfo[]> {
    const git = this.createClient(cwd);
    try {
      const rawRemotes = await git.getRemotes(true);
      return rawRemotes.map((remote) =>
        parseRemoteInfo(remote.name, remote.refs.fetch || remote.refs.push || ''),
      );
    } catch {
      return [];
    }
  }

  public async configureOriginRemote(
    cwd: string,
    cleanUrl: string,
    options?: { readonly replaceExisting?: boolean },
  ): Promise<void> {
    const sanitized = sanitizeRemoteUrl(cleanUrl);
    if (sanitized !== cleanUrl.trim()) {
      throw new OsbornError(
        "Refus d'enregistrer une URL de remote contenant des identifiants ou un jeton.",
        'REMOTE_CONFLICT',
      );
    }

    const git = this.createClient(cwd);
    const remotes = await this.getRemotes(cwd);
    const existingOrigin = remotes.find((remote) => remote.name === 'origin');

    if (!existingOrigin) {
      await git.addRemote('origin', sanitized);
      return;
    }

    if (existingOrigin.url === sanitized) {
      return;
    }

    if (!options?.replaceExisting) {
      throw new OsbornError(
        `Un remote "origin" pointe déjà vers ${existingOrigin.url}. Confirmez explicitement avant de le modifier.`,
        'REMOTE_CONFLICT',
      );
    }

    await git.remote(['set-url', 'origin', sanitized]);
  }

  private async runAuthenticatedGit(
    cwd: string,
    subcommandArgs: readonly string[],
    options: { readonly token?: string; readonly signal?: AbortSignal },
  ): Promise<void> {
    const resolvedCwd = resolve(cwd);
    let askPassDir: string | undefined;

    try {
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GCM_INTERACTIVE: 'never',
      };

      const gitArgs = options.token
        ? ['-c', 'credential.helper=', ...subcommandArgs]
        : [...subcommandArgs];

      if (options.token) {
        const helper = await createEphemeralAskPassHelper();
        askPassDir = helper.tempDir;
        env['GIT_ASKPASS'] = helper.wrapperPath;
        env['OSBORN_GIT_ASKPASS_TOKEN'] = options.token;
      }

      await this.execFileFn(this.binary, gitArgs, {
        cwd: resolvedCwd,
        env,
        timeout: this.timeoutMs,
        signal: options.signal,
        windowsHide: true,
      });
    } finally {
      if (askPassDir) {
        try {
          await rm(askPassDir, { recursive: true, force: true });
        } catch {
          // Best-effort cleanup of ephemeral helper wrapper (contains no secrets).
        }
      }
    }
  }

  public async fetchRemote(
    cwd: string,
    options: FetchRemoteOptions = {},
  ): Promise<void> {
    const remote = options.remote ?? 'origin';

    if (options.signal?.aborted) {
      throw new OsbornError(
        "Synchronisation Git annulée par l'utilisateur.",
        'PUBLICATION_CANCELLED',
      );
    }

    try {
      await this.runAuthenticatedGit(cwd, ['fetch', '--prune', remote], {
        token: options.token,
        signal: options.signal,
      });
    } catch (error: unknown) {
      throw classifySyncError(error, 'fetch', options.token);
    }
  }

  public async getRemoteSyncStatus(
    cwd: string,
    options: { readonly remote?: string; readonly branch: string },
  ): Promise<RemoteSyncStatus> {
    const remote = options.remote ?? 'origin';
    const remoteRef = `refs/remotes/${remote}/${options.branch}`;
    const git = this.createClient(cwd);

    let hasLocalHead = false;
    try {
      await git.raw(['rev-parse', '--verify', 'HEAD']);
      hasLocalHead = true;
    } catch {
      hasLocalHead = false;
    }

    let remoteBranchExists = false;
    try {
      await git.raw(['rev-parse', '--verify', remoteRef]);
      remoteBranchExists = true;
    } catch {
      remoteBranchExists = false;
    }

    if (!remoteBranchExists) {
      let localCommitCount = 0;
      if (hasLocalHead) {
        try {
          const countRaw = (await git.raw(['rev-list', '--count', 'HEAD'])).trim();
          const parsed = Number.parseInt(countRaw, 10);
          localCommitCount = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
        } catch {
          localCommitCount = 0;
        }
      }
      return {
        remoteBranchExists: false,
        ahead: localCommitCount,
        behind: 0,
        diverged: false,
        upToDate: localCommitCount === 0,
      };
    }

    if (!hasLocalHead) {
      let remoteCommitCount = 0;
      try {
        const countRaw = (await git.raw(['rev-list', '--count', remoteRef])).trim();
        const parsed = Number.parseInt(countRaw, 10);
        remoteCommitCount = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
      } catch {
        remoteCommitCount = 0;
      }
      return {
        remoteBranchExists: true,
        ahead: 0,
        behind: remoteCommitCount,
        diverged: false,
        upToDate: remoteCommitCount === 0,
      };
    }

    try {
      const rawCounts = (
        await git.raw(['rev-list', '--left-right', '--count', `HEAD...${remoteRef}`])
      ).trim();
      const [aheadRaw, behindRaw] = rawCounts.split(/\s+/);
      const ahead = Math.max(0, Number.parseInt(aheadRaw ?? '0', 10) || 0);
      const behind = Math.max(0, Number.parseInt(behindRaw ?? '0', 10) || 0);

      return {
        remoteBranchExists: true,
        ahead,
        behind,
        diverged: ahead > 0 && behind > 0,
        upToDate: ahead === 0 && behind === 0,
      };
    } catch {
      return {
        remoteBranchExists: true,
        ahead: 0,
        behind: 0,
        diverged: false,
        upToDate: true,
      };
    }
  }

  public async pullRemoteChanges(
    cwd: string,
    options: PullRemoteOptions,
  ): Promise<void> {
    const remote = options.remote ?? 'origin';

    if (options.signal?.aborted) {
      throw new OsbornError(
        "Synchronisation Git annulée par l'utilisateur.",
        'PUBLICATION_CANCELLED',
      );
    }

    try {
      // Non-destructive pull without rebase and without force, invoked only with explicit user consent.
      await this.runAuthenticatedGit(
        cwd,
        ['pull', '--no-rebase', remote, options.branch],
        {
          token: options.token,
          signal: options.signal,
        },
      );
    } catch (error: unknown) {
      throw classifySyncError(error, 'pull', options.token);
    }
  }

  public async pushBranch(cwd: string, options: PushBranchOptions): Promise<void> {
    const remote = options.remote ?? 'origin';
    const branch = options.branch;

    if (options.signal?.aborted) {
      throw new OsbornError(
        "Envoi vers GitHub annulé par l'utilisateur.",
        'PUBLICATION_CANCELLED',
      );
    }

    try {
      await this.runAuthenticatedGit(cwd, ['push', '-u', remote, branch], {
        token: options.token,
        signal: options.signal,
      });
    } catch (error: unknown) {
      throw classifyPushError(error, options.token);
    }
  }

  private async localBranchExists(cwd: string, branchName: string): Promise<boolean> {
    try {
      await execFileAsync(
        this.binary,
        ['show-ref', '--verify', '--quiet', `refs/heads/${branchName}`],
        {
          cwd: resolve(cwd),
          timeout: 5000,
          windowsHide: true,
        },
      );
      return true;
    } catch {
      return false;
    }
  }

  public async listBranches(cwd: string): Promise<BranchOverview> {
    const git = this.createClient(cwd);
    const remotes = await this.getRemotes(cwd);
    const hasOriginRemote = remotes.some((remote) => remote.name === 'origin');

    let currentBranch: string | null = null;
    let isDetachedHead = false;
    try {
      const symbolic = (await git.raw(['symbolic-ref', '--short', 'HEAD'])).trim();
      if (symbolic.length > 0) {
        currentBranch = symbolic;
      }
    } catch {
      try {
        const abbrev = (await git.revparse(['--abbrev-ref', 'HEAD'])).trim();
        if (abbrev === 'HEAD') {
          isDetachedHead = true;
        } else if (abbrev.length > 0) {
          currentBranch = abbrev;
        }
      } catch {
        currentBranch = null;
      }
    }

    let remoteDefaultBranch: string | null = null;
    try {
      const originHead = (
        await git.raw(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])
      ).trim();
      if (originHead.startsWith('origin/')) {
        remoteDefaultBranch = originHead.slice('origin/'.length);
      } else if (originHead.length > 0) {
        remoteDefaultBranch = originHead;
      }
    } catch {
      remoteDefaultBranch = null;
    }

    interface RawLocalBranch {
      readonly name: string;
      readonly tracking?: string;
      readonly isCurrent: boolean;
    }

    const rawLocals: RawLocalBranch[] = [];
    try {
      const output = await git.raw([
        'for-each-ref',
        '--format=%(refname:short)|%(upstream:short)|%(HEAD)',
        'refs/heads',
      ]);
      for (const line of output.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) {
          continue;
        }
        const [name = '', tracking = '', headMarker = ''] = trimmed.split('|');
        if (name.length > 0) {
          rawLocals.push({
            name,
            tracking: tracking.length > 0 ? tracking : undefined,
            isCurrent: headMarker === '*' || name === currentBranch,
          });
        }
      }
    } catch {
      // Unborn repository with no commits yet: include current branch if known.
      if (currentBranch) {
        rawLocals.push({ name: currentBranch, isCurrent: true });
      }
    }

    const localNameSet = new Set(rawLocals.map((branch) => branch.name));
    const defaultBranch =
      remoteDefaultBranch ??
      (localNameSet.has('main')
        ? 'main'
        : localNameSet.has('master')
          ? 'master'
          : null);

    // Detect local branches with unmerged commits relative to defaultBranch (or currentBranch).
    const unmergedSet = new Set<string>();
    const mergeBaseRef =
      defaultBranch && localNameSet.has(defaultBranch)
        ? defaultBranch
        : currentBranch && localNameSet.has(currentBranch)
          ? currentBranch
          : null;

    if (mergeBaseRef) {
      try {
        const { stdout: noMergedOutput } = await execFileAsync(
          this.binary,
          [
            'branch',
            '--no-merged',
            `refs/heads/${mergeBaseRef}`,
            '--format=%(refname:short)',
          ],
          {
            cwd: resolve(cwd),
            timeout: 5000,
            windowsHide: true,
          },
        );
        for (const line of noMergedOutput.split(/\r?\n/)) {
          const cleaned = line.trim();
          if (cleaned.length > 0 && cleaned !== mergeBaseRef) {
            unmergedSet.add(cleaned);
          }
        }
      } catch {
        // Ignore on unborn repository without commits.
      }
    }

    const localBranches: LocalBranchInfo[] = rawLocals
      .map((branch) => ({
        name: branch.name,
        isCurrent: branch.isCurrent,
        isDefault: defaultBranch !== null && branch.name === defaultBranch,
        tracking: branch.tracking,
        hasUnmergedCommits: unmergedSet.has(branch.name),
      }))
      .sort((a, b) => {
        if (a.isCurrent !== b.isCurrent) {
          return a.isCurrent ? -1 : 1;
        }
        if (a.isDefault !== b.isDefault) {
          return a.isDefault ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });

    const remoteBranches: RemoteBranchInfo[] = [];
    const remoteShortNameSet = new Set<string>();

    try {
      const remoteOutput = await git.raw([
        'for-each-ref',
        '--format=%(refname:short)',
        'refs/remotes',
      ]);
      for (const line of remoteOutput.split(/\r?\n/)) {
        const fullName = line.trim();
        if (!fullName || fullName.endsWith('/HEAD') || !fullName.includes('/')) {
          continue;
        }
        const slashIdx = fullName.indexOf('/');
        const remote = fullName.slice(0, slashIdx);
        const shortName = fullName.slice(slashIdx + 1);
        if (!shortName || shortName === 'HEAD') {
          continue;
        }
        remoteShortNameSet.add(shortName);
        remoteBranches.push({
          remote,
          name: shortName,
          fullName,
          isDefault: defaultBranch !== null && shortName === defaultBranch,
          hasLocalMatch: localNameSet.has(shortName),
        });
      }
    } catch {
      // No remote branches available.
    }

    remoteBranches.sort((a, b) => a.fullName.localeCompare(b.fullName));

    const localOnlyBranches = localBranches
      .map((branch) => branch.name)
      .filter((name) => !remoteShortNameSet.has(name))
      .sort((a, b) => a.localeCompare(b));

    const remoteOnlyBranches = [...remoteShortNameSet]
      .filter((name) => !localNameSet.has(name))
      .sort((a, b) => a.localeCompare(b));

    return {
      currentBranch,
      isDetachedHead,
      defaultBranch,
      localBranches,
      remoteBranches,
      localOnlyBranches,
      remoteOnlyBranches,
      hasOriginRemote,
    };
  }

  public async createBranch(
    cwd: string,
    options: CreateBranchOptions,
  ): Promise<void> {
    const check = validateBranchName(options.name);
    if (!check.valid || !check.value) {
      throw new OsbornError(
        check.errors?.[0] ?? 'Nom de branche invalide.',
        'INVALID_BRANCH_NAME',
      );
    }

    const branchName = check.value;
    if (await this.localBranchExists(cwd, branchName)) {
      throw new OsbornError(
        `La branche "${branchName}" existe déjà localement. OSBORN ne l'écrasera pas.`,
        'BRANCH_ALREADY_EXISTS',
      );
    }

    const git = this.createClient(cwd);
    const args = ['branch'];
    if (options.track && options.startPoint) {
      args.push('--track');
    }
    args.push(branchName);
    if (options.startPoint) {
      args.push(options.startPoint);
    }

    try {
      await git.raw(args);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw new OsbornError(
        `Impossible de créer la branche "${branchName}" : ${redactSensitiveData(message)}`,
        'GIT_INIT_FAILED',
      );
    }
  }

  public async switchBranch(cwd: string, branchName: string): Promise<void> {
    if (!(await this.localBranchExists(cwd, branchName))) {
      throw new OsbornError(
        `La branche locale "${branchName}" est introuvable.`,
        'BRANCH_NOT_FOUND',
      );
    }

    const changes = await this.getWorkingTreeChanges(cwd);
    if (changes.hasChanges) {
      throw new OsbornError(
        `Changement de branche bloqué : ${changes.totalChanges} modification(s) locale(s) non enregistrée(s) pourraient être perdues ou entrer en conflit. Enregistrez vos changements (commit) ou mettez-les de côté avant de changer de branche.`,
        'DIRTY_WORKING_TREE',
      );
    }

    const git = this.createClient(cwd);
    try {
      await git.checkout(branchName);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw new OsbornError(
        `Impossible de basculer sur la branche "${branchName}" : ${redactSensitiveData(message)}`,
        'BRANCH_CONFLICT',
      );
    }
  }

  public async mergeBranch(
    cwd: string,
    options: MergeBranchOptions,
  ): Promise<MergeBranchResult> {
    const { sourceBranch, targetBranch } = options;

    if (sourceBranch === targetBranch) {
      throw new OsbornError(
        'La branche source et la branche de destination doivent être différentes.',
        'MERGE_FAILED',
      );
    }

    if (!(await this.localBranchExists(cwd, sourceBranch))) {
      throw new OsbornError(
        `La branche source "${sourceBranch}" est introuvable.`,
        'BRANCH_NOT_FOUND',
      );
    }

    if (!(await this.localBranchExists(cwd, targetBranch))) {
      throw new OsbornError(
        `La branche de destination "${targetBranch}" est introuvable.`,
        'BRANCH_NOT_FOUND',
      );
    }

    const changes = await this.getWorkingTreeChanges(cwd);
    if (changes.hasChanges) {
      throw new OsbornError(
        'Fusion impossible : des modifications locales non enregistrées sont présentes. Enregistrez vos changements avant de fusionner.',
        'DIRTY_WORKING_TREE',
      );
    }

    const current = await this.getCurrentBranch(cwd);
    if (current !== targetBranch) {
      await this.switchBranch(cwd, targetBranch);
    }

    const resolvedCwd = resolve(cwd);
    try {
      const { stdout } = await execFileAsync(this.binary, ['merge', sourceBranch], {
        cwd: resolvedCwd,
        timeout: this.timeoutMs,
        windowsHide: true,
      });
      const lower = stdout.toLowerCase();
      return {
        merged: true,
        fastForward: lower.includes('fast-forward'),
        alreadyUpToDate: lower.includes('already up to date'),
        conflictedFiles: [],
      };
    } catch (error: unknown) {
      // Check for unmerged/conflicted paths without auto-resolving or resetting anything.
      let conflictedFiles: string[] = [];
      try {
        const { stdout: unmergedRaw } = await execFileAsync(
          this.binary,
          ['diff', '--name-only', '--diff-filter=U'],
          {
            cwd: resolvedCwd,
            timeout: 5000,
            windowsHide: true,
          },
        );
        conflictedFiles = unmergedRaw
          .split(/\r?\n/)
          .map((line) => line.trim().replaceAll('\\', '/'))
          .filter((line) => line.length > 0)
          .sort((a, b) => a.localeCompare(b));
      } catch {
        conflictedFiles = [];
      }

      if (conflictedFiles.length > 0) {
        return {
          merged: false,
          fastForward: false,
          alreadyUpToDate: false,
          conflictedFiles,
        };
      }

      const message = error instanceof Error ? error.message : String(error);
      throw new OsbornError(
        `Échec de la fusion de "${sourceBranch}" dans "${targetBranch}" : ${redactSensitiveData(message)}`,
        'MERGE_FAILED',
      );
    }
  }

  public async isBranchMerged(
    cwd: string,
    branchName: string,
    referenceBranch: string,
  ): Promise<BranchMergeCheckResult> {
    const resolvedCwd = resolve(cwd);

    if (!(await this.localBranchExists(resolvedCwd, branchName))) {
      throw new OsbornError(
        `La branche locale "${branchName}" est introuvable.`,
        'BRANCH_NOT_FOUND',
      );
    }

    if (!(await this.localBranchExists(resolvedCwd, referenceBranch))) {
      throw new OsbornError(
        `La branche de référence "${referenceBranch}" est introuvable.`,
        'BRANCH_NOT_FOUND',
      );
    }

    try {
      const [{ stdout: countRaw }, { stdout: mergedRaw }] = await Promise.all([
        execFileAsync(
          this.binary,
          [
            'rev-list',
            '--count',
            `refs/heads/${referenceBranch}..refs/heads/${branchName}`,
          ],
          {
            cwd: resolvedCwd,
            timeout: 5000,
            windowsHide: true,
          },
        ),
        execFileAsync(
          this.binary,
          [
            'branch',
            '--merged',
            `refs/heads/${referenceBranch}`,
            '--format=%(refname:short)',
          ],
          {
            cwd: resolvedCwd,
            timeout: 5000,
            windowsHide: true,
          },
        ),
      ]);

      const trimmedCount = countRaw.trim();
      if (!/^\d+$/.test(trimmedCount)) {
        throw new OsbornError(
          `Résultat Git inattendu lors de la vérification de fusion de "${branchName}".`,
          'BRANCH_DELETE_FAILED',
        );
      }

      const unmergedCommitCount = Number.parseInt(trimmedCount, 10);
      const mergedBranches = new Set(
        mergedRaw
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0),
      );

      const merged = unmergedCommitCount === 0 && mergedBranches.has(branchName);
      return {
        merged,
        unmergedCommitCount,
        referenceBranch,
      };
    } catch (error: unknown) {
      if (error instanceof OsbornError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new OsbornError(
        `Impossible de vérifier l'état de fusion de "${branchName}" par rapport à "${referenceBranch}" : ${redactSensitiveData(message)}`,
        'BRANCH_DELETE_FAILED',
      );
    }
  }

  public async deleteLocalBranch(
    cwd: string,
    branchName: string,
  ): Promise<void> {
    const resolvedCwd = resolve(cwd);

    if (!(await this.localBranchExists(resolvedCwd, branchName))) {
      throw new OsbornError(
        `La branche locale "${branchName}" est introuvable.`,
        'BRANCH_NOT_FOUND',
      );
    }

    const current = await this.getCurrentBranch(resolvedCwd);
    if (current === branchName) {
      throw new OsbornError(
        `Impossible de supprimer la branche active "${branchName}". Basculez d'abord sur une autre branche.`,
        'CANNOT_DELETE_ACTIVE_BRANCH',
      );
    }

    // Safe deletion ONLY (-d, never -D).
    try {
      await execFileAsync(this.binary, ['branch', '-d', branchName], {
        cwd: resolvedCwd,
        timeout: 5000,
        windowsHide: true,
      });
      return;
    } catch (error: unknown) {
      const stderr =
        typeof error === 'object' &&
        error !== null &&
        'stderr' in error &&
        typeof (error as { stderr?: unknown }).stderr === 'string'
          ? (error as { stderr: string }).stderr
          : '';
      const rawMessage = [
        error instanceof Error ? error.message : String(error),
        stderr,
      ]
        .filter(Boolean)
        .join('\n');
      const safeMessage = redactSensitiveData(rawMessage);
      const lower = safeMessage.toLowerCase();

      // If Git warns that the branch IS merged into HEAD but its local upstream ref is behind,
      // verify strictly that HEAD..refs/heads/<branch> has 0 commits, unset stale local tracking,
      // and retry safe `git branch -d` (still never using `-D`).
      if (lower.includes('even though it is merged to head')) {
        try {
          const { stdout: headAheadRaw } = await execFileAsync(
            this.binary,
            ['rev-list', '--count', `HEAD..refs/heads/${branchName}`],
            {
              cwd: resolvedCwd,
              timeout: 5000,
              windowsHide: true,
            },
          );
          if (headAheadRaw.trim() === '0') {
            await execFileAsync(
              this.binary,
              ['branch', '--unset-upstream', branchName],
              {
                cwd: resolvedCwd,
                timeout: 5000,
                windowsHide: true,
              },
            );
            await execFileAsync(this.binary, ['branch', '-d', branchName], {
              cwd: resolvedCwd,
              timeout: 5000,
              windowsHide: true,
            });
            return;
          }
        } catch (retryError: unknown) {
          const retryMsg =
            retryError instanceof Error ? retryError.message : String(retryError);
          throw new OsbornError(
            `Impossible de supprimer la branche locale "${branchName}" : ${redactSensitiveData(retryMsg)}`,
            'BRANCH_DELETE_FAILED',
          );
        }
      }

      if (lower.includes('not fully merged')) {
        throw new OsbornError(
          `Suppression refusée par sécurité : la branche "${branchName}" contient des commits non fusionnés.`,
          'BRANCH_NOT_MERGED',
        );
      }

      throw new OsbornError(
        `Impossible de supprimer la branche locale "${branchName}" : ${safeMessage}`,
        'BRANCH_DELETE_FAILED',
      );
    }
  }

  public async deleteRemoteBranch(
    cwd: string,
    options: DeleteRemoteBranchOptions,
  ): Promise<void> {
    const remote = options.remote ?? 'origin';

    if (options.signal?.aborted) {
      throw new OsbornError(
        "Suppression distante annulée par l'utilisateur.",
        'PUBLICATION_CANCELLED',
      );
    }

    try {
      await this.runAuthenticatedGit(cwd, ['push', remote, '--delete', options.branch], {
        token: options.token,
        signal: options.signal,
      });
    } catch (error: unknown) {
      throw classifyPushError(error, options.token);
    }
  }

  public async trackRemoteBranch(
    cwd: string,
    options: TrackRemoteBranchOptions,
  ): Promise<void> {
    const remote = options.remote ?? 'origin';
    const remoteBranch = options.remoteBranch ?? options.localBranch;
    const remoteRef = `${remote}/${remoteBranch}`;
    const git = this.createClient(cwd);

    if (await this.localBranchExists(cwd, options.localBranch)) {
      try {
        await git.raw([
          'branch',
          `--set-upstream-to=${remoteRef}`,
          options.localBranch,
        ]);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        throw new OsbornError(
          `Impossible d'associer "${options.localBranch}" à "${remoteRef}" : ${redactSensitiveData(message)}`,
          'BRANCH_CONFLICT',
        );
      }
      return;
    }

    await this.createBranch(cwd, {
      name: options.localBranch,
      startPoint: remoteRef,
      track: true,
    });
  }
}

export function createGitService(options?: GitServiceOptions): GitService {
  return new LocalGitService(options);
}
