import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

import { simpleGit } from 'simple-git';

import type { GitInfo, RemoteInfo, RemoteTransport } from '../types/index.js';

const execFileAsync = promisify(execFile);

export type GitDetectionResult = GitInfo;

export interface GitDetector {
  detect(cwd: string): Promise<GitInfo>;
}

export interface GitDetectorOptions {
  readonly binary?: string;
  readonly timeoutMs?: number;
}

const DEFAULT_GIT_TIMEOUT_MS = 5000;

export function sanitizeRemoteUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }

  // Standard URL schemes (https://, http://, ssh://, git://, file://)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.username || parsed.password) {
        // Preserve canonical "git" username for ssh://git@host/... without password.
        if (parsed.protocol === 'ssh:' && parsed.username === 'git' && !parsed.password) {
          return trimmed;
        }
        parsed.username = '';
        parsed.password = '';
      }
      return parsed.toString();
    } catch {
      return trimmed.replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[^/@]+@/, '$1');
    }
  }

  // SCP-like SSH syntax: user:secret@host:owner/repo.git -> user@host:owner/repo.git
  const scpWithPassword = /^([^:@/\s]+):([^@/\s]+)@([^:\s]+:.+)$/;
  if (scpWithPassword.test(trimmed)) {
    return trimmed.replace(scpWithPassword, '$1@$3');
  }

  // Token-only SCP-like prefix if not a simple unix username (e.g. ghp_xxx@github.com:...)
  const scpTokenPrefix = /^((?:gh[pousr]_|github_pat_)[^@/\s]+)@([^:\s]+:.+)$/i;
  if (scpTokenPrefix.test(trimmed)) {
    return trimmed.replace(scpTokenPrefix, '$2');
  }

  return trimmed;
}

export function detectRemoteTransport(url: string): RemoteTransport {
  const lower = url.toLowerCase();
  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    return 'https';
  }
  if (lower.startsWith('ssh://') || /^[^/\s]+@[^:\s]+:.+/.test(url)) {
    return 'ssh';
  }
  if (lower.startsWith('git://')) {
    return 'git';
  }
  if (lower.startsWith('file://') || /^[a-zA-Z]:[\\/]/.test(url) || url.startsWith('/')) {
    return 'file';
  }
  return 'unknown';
}

export function parseRemoteInfo(name: string, rawUrl: string): RemoteInfo {
  const sanitizedUrl = sanitizeRemoteUrl(rawUrl);
  const transport = detectRemoteTransport(sanitizedUrl);

  const httpsMatch = sanitizedUrl.match(
    /^https?:\/\/(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?\/?$/i,
  );
  if (httpsMatch?.[1] && httpsMatch[2]) {
    return {
      name,
      url: sanitizedUrl,
      transport,
      isGitHub: true,
      owner: httpsMatch[1],
      repository: httpsMatch[2],
    };
  }

  const sshScpMatch = sanitizedUrl.match(
    /^(?:[^@\s]+@)?github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i,
  );
  if (sshScpMatch?.[1] && sshScpMatch[2]) {
    return {
      name,
      url: sanitizedUrl,
      transport,
      isGitHub: true,
      owner: sshScpMatch[1],
      repository: sshScpMatch[2],
    };
  }

  const sshUrlMatch = sanitizedUrl.match(
    /^ssh:\/\/(?:[^@\s]+@)?github\.com(?::\d+)?\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i,
  );
  if (sshUrlMatch?.[1] && sshUrlMatch[2]) {
    return {
      name,
      url: sanitizedUrl,
      transport,
      isGitHub: true,
      owner: sshUrlMatch[1],
      repository: sshUrlMatch[2],
    };
  }

  const isGitHubHost = /github\.com/i.test(sanitizedUrl);
  return {
    name,
    url: sanitizedUrl,
    transport,
    isGitHub: isGitHubHost,
  };
}

function normalizeComparablePath(targetPath: string): string {
  const resolved = resolve(targetPath).replaceAll('\\', '/').replace(/\/+$/, '');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function deduplicateSorted(items: readonly string[]): string[] {
  return [...new Set(items)].sort((a, b) => a.localeCompare(b));
}

export class DefaultGitDetector implements GitDetector {
  private readonly binary: string;
  private readonly timeoutMs: number;

  public constructor(options: GitDetectorOptions = {}) {
    this.binary = options.binary ?? 'git';
    this.timeoutMs = options.timeoutMs ?? DEFAULT_GIT_TIMEOUT_MS;
  }

  private async checkGitVersion(): Promise<string | null> {
    try {
      const { stdout } = await execFileAsync(this.binary, ['--version'], {
        timeout: this.timeoutMs,
        windowsHide: true,
      });
      const trimmed = stdout.trim();
      const match = trimmed.match(/git version\s+([^\s]+)/i);
      return match?.[1] ?? (trimmed.length > 0 ? trimmed : 'unknown');
    } catch {
      return null;
    }
  }

  public async detect(cwd: string): Promise<GitInfo> {
    const resolvedCwd = resolve(cwd);
    const version = await this.checkGitVersion();

    if (!version) {
      return {
        isInstalled: false,
        isRepository: false,
        isNestedRepository: false,
        hasCommits: false,
        currentBranch: null,
        isDetachedHead: false,
        modifiedFiles: [],
        untrackedFiles: [],
        deletedFiles: [],
        stagedFiles: [],
        hasUncommittedChanges: false,
        unpushedCommits: null,
        remotes: [],
        hasGitHubRemote: false,
        diagnostic:
          "Git n'est pas installé ou introuvable dans le PATH. Installez Git pour activer les fonctionnalités de dépôt.",
      };
    }

    const git = simpleGit({
      baseDir: resolvedCwd,
      binary: this.binary,
      maxConcurrentProcesses: 2,
      timeout: { block: this.timeoutMs },
    });

    let repositoryRoot: string;
    try {
      const topLevel = await git.revparse(['--show-toplevel']);
      repositoryRoot = resolve(topLevel.trim());
    } catch {
      return {
        isInstalled: true,
        version,
        isRepository: false,
        isNestedRepository: false,
        hasCommits: false,
        currentBranch: null,
        isDetachedHead: false,
        modifiedFiles: [],
        untrackedFiles: [],
        deletedFiles: [],
        stagedFiles: [],
        hasUncommittedChanges: false,
        unpushedCommits: null,
        remotes: [],
        hasGitHubRemote: false,
        diagnostic: "Aucun dépôt Git n'est initialisé dans ce répertoire.",
      };
    }

    const isNestedRepository =
      normalizeComparablePath(repositoryRoot) !== normalizeComparablePath(resolvedCwd);

    let hasCommits = false;
    try {
      await git.raw(['rev-parse', '--verify', 'HEAD']);
      hasCommits = true;
    } catch {
      hasCommits = false;
    }

    let currentBranch: string | null = null;
    let isDetachedHead = false;
    try {
      const symbolicRef = await git.raw(['symbolic-ref', '--short', 'HEAD']);
      const trimmedBranch = symbolicRef.trim();
      if (trimmedBranch.length > 0) {
        currentBranch = trimmedBranch;
      }
    } catch {
      if (hasCommits) {
        try {
          const abbrev = (await git.revparse(['--abbrev-ref', 'HEAD'])).trim();
          if (abbrev === 'HEAD') {
            isDetachedHead = true;
            currentBranch = null;
          } else if (abbrev.length > 0) {
            currentBranch = abbrev;
          }
        } catch {
          currentBranch = null;
        }
      }
    }

    let modifiedFiles: string[] = [];
    let untrackedFiles: string[] = [];
    let deletedFiles: string[] = [];
    let stagedFiles: string[] = [];
    let hasUncommittedChanges = false;

    try {
      const status = await git.status();
      if (!currentBranch && !isDetachedHead && status.current && status.current !== 'HEAD') {
        currentBranch = status.current;
      }
      modifiedFiles = deduplicateSorted(status.modified);
      untrackedFiles = deduplicateSorted(status.not_added);
      deletedFiles = deduplicateSorted(status.deleted);
      stagedFiles = deduplicateSorted([...status.staged, ...status.created]);
      hasUncommittedChanges =
        !status.isClean() ||
        modifiedFiles.length > 0 ||
        untrackedFiles.length > 0 ||
        deletedFiles.length > 0 ||
        stagedFiles.length > 0;
    } catch {
      // Keep safe defaults if status fails on an unusual repository state.
    }

    let unpushedCommits: number | null = null;
    if (hasCommits) {
      try {
        await git.raw(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}']);
        const countRaw = await git.raw(['rev-list', '--count', '@{upstream}..HEAD']);
        const parsedCount = Number.parseInt(countRaw.trim(), 10);
        if (!Number.isNaN(parsedCount) && parsedCount >= 0) {
          unpushedCommits = parsedCount;
        }
      } catch {
        // No local upstream configured: unpushed commit count cannot be known without network.
        unpushedCommits = null;
      }
    }

    const remotes: RemoteInfo[] = [];
    try {
      const rawRemotes = await git.getRemotes(true);
      for (const remote of rawRemotes) {
        const rawUrl = remote.refs.fetch || remote.refs.push || '';
        remotes.push(parseRemoteInfo(remote.name, rawUrl));
      }
    } catch {
      // Keep empty remotes if listing fails.
    }

    const hasGitHubRemote = remotes.some((remote) => remote.isGitHub);

    let diagnostic: string | undefined;
    if (!hasCommits) {
      diagnostic = 'Dépôt Git initialisé sans commit pour le moment.';
    } else if (isDetachedHead) {
      diagnostic = 'Dépôt en état HEAD détaché (aucune branche active).';
    } else if (isNestedRepository) {
      diagnostic = `Dépôt Git parent détecté à la racine : ${repositoryRoot}`;
    }

    return {
      isInstalled: true,
      version,
      isRepository: true,
      repositoryRoot,
      isNestedRepository,
      hasCommits,
      currentBranch,
      isDetachedHead,
      modifiedFiles,
      untrackedFiles,
      deletedFiles,
      stagedFiles,
      hasUncommittedChanges,
      unpushedCommits,
      remotes,
      hasGitHubRemote,
      diagnostic,
    };
  }
}

export function createGitDetector(options?: GitDetectorOptions): GitDetector {
  return new DefaultGitDetector(options);
}
