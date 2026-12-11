import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { createProjectAnalyzer } from '../../src/core/project-analyzer.js';
import { createUpdateManager, type UpdateUI } from '../../src/core/update-manager.js';
import type { CredentialManager } from '../../src/security/credential-manager.js';
import type { AuthService } from '../../src/services/auth.service.js';
import {
  createGitService,
  type ExecFileLike,
} from '../../src/services/git.service.js';
import type { GitHubService } from '../../src/services/github.service.js';
import type { AuthStatus } from '../../src/types/index.js';

const execFileAsync = promisify(execFile);
const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function runGit(cwd: string, args: readonly string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', [...args], {
    cwd,
    timeout: 5000,
    windowsHide: true,
  });
  return stdout.trim();
}

async function initTrackedRepo(cwd: string): Promise<string> {
  await runGit(cwd, ['init', '-b', 'main']);
  await runGit(cwd, ['config', 'user.email', 'test@osborn.local']);
  await runGit(cwd, ['config', 'user.name', 'OSBORN Test']);
  await runGit(cwd, [
    'remote',
    'add',
    'origin',
    'https://github.com/osborn-tester/update-demo.git',
  ]);

  await writeFile(join(cwd, 'README.md'), '# Update Demo\n', 'utf8');
  await writeFile(join(cwd, 'keep.txt'), 'line 1\n', 'utf8');
  await writeFile(join(cwd, 'old.txt'), 'to be removed\n', 'utf8');
  await writeFile(join(cwd, '.gitignore'), '.env\nnode_modules/\n', 'utf8');
  await runGit(cwd, ['add', '.']);
  await runGit(cwd, ['commit', '-m', 'Initial commit']);

  const initialHash = await runGit(cwd, ['rev-parse', 'HEAD']);
  // Simulate existing remote tracking ref origin/main pointing at initialHash
  await runGit(cwd, ['update-ref', 'refs/remotes/origin/main', initialHash]);
  return initialHash;
}

function makeAuthMocks(token: string) {
  const status: AuthStatus = {
    authenticated: true,
    user: {
      id: 42,
      login: 'osborn-tester',
      name: 'OSBORN Tester',
      avatarUrl: null,
      profileUrl: 'https://github.com/osborn-tester',
    },
    permissions: {
      grantedScopes: ['read:user', 'repo'],
      requiredScopes: ['read:user', 'repo'],
      missingScopes: [],
      hasRequiredScopes: true,
    },
  };

  const authService: AuthService = {
    name: 'auth',
    getClientId: () => 'mock-client',
    isAuthenticated: async () => true,
    getAuthStatus: async () => status,
    requestDeviceCode: vi.fn(),
    pollForAccessToken: vi.fn(),
    authenticate: vi.fn(),
    validateSession: async () => status,
    getCurrentUser: async () => status.user ?? null,
    logout: async () => ({ removed: true }),
  };

  const credentialManager: CredentialManager = {
    namespace: 'osborn',
    saveSession: vi.fn(async () => undefined),
    getSession: vi.fn(async () => ({
      token,
      tokenType: 'bearer',
      scopes: ['read:user', 'repo'],
      authenticatedAt: '2026-12-11T10:00:00.000Z',
    })),
    deleteSession: vi.fn(async () => true),
    isAvailable: vi.fn(async () => true),
  };

  return { authService, credentialManager };
}

function makeAutoUI(overrides?: Partial<UpdateUI>): UpdateUI {
  return {
    showAuthRequired: vi.fn(),
    confirmLoginNow: vi.fn(async () => false),
    runLogin: vi.fn(async () => false),
    showUpdateSummary: vi.fn(),
    confirmViewDiff: vi.fn(async () => true),
    showDiffPreview: vi.fn(),
    showSecurityAudit: vi.fn(),
    promptCommitAction: vi.fn(async (_changes, suggested) => ({
      confirmed: true,
      message: suggested,
    })),
    showDivergenceWarning: vi.fn(),
    promptDivergenceResolution: vi.fn(async () => 'cancel'),
    confirmPush: vi.fn(async () => true),
    showUpdateResult: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    ...overrides,
  };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
});

describe('UpdateManager Git integration (isolated temporary repositories)', () => {
  it(
    'detects modified, added, and deleted files, shows safe diff, creates commit without altering old commits, and pushes securely via GIT_ASKPASS',
    async () => {
      const repoDir = await makeTempDir('osborn-upd-repo-');
      const initialHash = await initTrackedRepo(repoDir);
      const secretToken = ['gho', 'UpdateIntegrationSecret999'].join('_');

      // Apply real local modifications: modify keep.txt, add feature.ts, delete old.txt
      await writeFile(join(repoDir, 'keep.txt'), 'line 1\nline 2\n', 'utf8');
      await writeFile(join(repoDir, 'feature.ts'), 'export const feature = 42;\n', 'utf8');
      await unlink(join(repoDir, 'old.txt'));

      const gitCalls: string[][] = [];
      const mockExecFile: ExecFileLike = vi.fn(async (_file, args, opts) => {
        gitCalls.push([...args]);
        expect(args.join(' ')).not.toContain(secretToken);
        expect(opts.env?.['GIT_TERMINAL_PROMPT']).toBe('0');
        expect(opts.env?.['OSBORN_GIT_ASKPASS_TOKEN']).toBe(secretToken);
        return { stdout: '', stderr: '' };
      });

      const gitService = createGitService({ execFileFn: mockExecFile });
      const githubService: GitHubService = {
        name: 'github',
        checkConnection: vi.fn(),
        getAuthenticatedProfile: vi.fn(),
        getUsername: vi.fn(async () => 'osborn-tester'),
        getPublicName: vi.fn(async () => 'OSBORN Tester'),
        getAvatarUrl: vi.fn(async () => null),
        getPermissions: vi.fn(),
        repositoryExists: vi.fn(async () => true),
        createPersonalRepository: vi.fn(),
      };

      const { authService, credentialManager } = makeAuthMocks(secretToken);
      const ui = makeAutoUI();

      const result = await createUpdateManager({
        authService,
        credentialManager,
        projectAnalyzer: createProjectAnalyzer(),
        gitService,
        githubService,
      }).update({ cwd: repoDir, ui });

      expect(result.status).toBe('updated');
      expect(result.commitCreated).toBe(true);
      expect(result.pushedCommits).toBe(1);

      // Summary accurately detected modified, added, and deleted files
      expect(ui.showUpdateSummary).toHaveBeenCalledWith(
        expect.objectContaining({
          branch: 'main',
          changes: expect.objectContaining({
            modified: ['keep.txt'],
            added: ['feature.ts'],
            deleted: ['old.txt'],
            totalChanges: 3,
          }),
        }),
      );

      // Safe diff preview ran and showed real diff
      expect(ui.showDiffPreview).toHaveBeenCalledWith(
        expect.stringContaining('+line 2'),
      );

      // Old commit was NEVER rewritten (initialHash is direct parent of new HEAD)
      const parentHash = await runGit(repoDir, ['rev-parse', 'HEAD~1']);
      expect(parentHash).toBe(initialHash);

      // Both fetch and push ran via authenticated Git helper without leaking token
      expect(gitCalls.some((call) => call.includes('fetch'))).toBe(true);
      expect(gitCalls.some((call) => call.includes('push'))).toBe(true);

      const gitConfig = await readFile(join(repoDir, '.git', 'config'), 'utf8');
      expect(gitConfig).not.toContain(secretToken);
    },
    40000,
  );

  it(
    'detects real divergence between local HEAD and refs/remotes/origin/main and blocks push without force',
    async () => {
      const repoDir = await makeTempDir('osborn-upd-diverge-');
      await initTrackedRepo(repoDir);
      const secretToken = ['gho', 'DivergenceCheckSecret321'].join('_');

      // Create a remote-only commit and point refs/remotes/origin/main to it
      await runGit(repoDir, ['checkout', '-b', 'tmp-remote']);
      await writeFile(join(repoDir, 'remote-change.txt'), 'from github\n', 'utf8');
      await runGit(repoDir, ['add', 'remote-change.txt']);
      await runGit(repoDir, ['commit', '-m', 'Remote commit']);
      const remoteHash = await runGit(repoDir, ['rev-parse', 'HEAD']);
      await runGit(repoDir, ['update-ref', 'refs/remotes/origin/main', remoteHash]);

      // Switch back to main and create a divergent local commit
      await runGit(repoDir, ['checkout', 'main']);
      await runGit(repoDir, ['branch', '-D', 'tmp-remote']);
      await writeFile(join(repoDir, 'local-change.txt'), 'from local\n', 'utf8');
      await runGit(repoDir, ['add', 'local-change.txt']);
      await runGit(repoDir, ['commit', '-m', 'Local commit']);

      const gitService = createGitService({
        execFileFn: vi.fn(async () => ({ stdout: '', stderr: '' })),
      });
      const githubService: GitHubService = {
        name: 'github',
        checkConnection: vi.fn(),
        getAuthenticatedProfile: vi.fn(),
        getUsername: vi.fn(async () => 'osborn-tester'),
        getPublicName: vi.fn(async () => 'OSBORN Tester'),
        getAvatarUrl: vi.fn(async () => null),
        getPermissions: vi.fn(),
        repositoryExists: vi.fn(async () => true),
        createPersonalRepository: vi.fn(),
      };

      const { authService, credentialManager } = makeAuthMocks(secretToken);
      const ui = makeAutoUI({
        promptDivergenceResolution: vi.fn(async () => 'cancel'),
      });

      const result = await createUpdateManager({
        authService,
        credentialManager,
        projectAnalyzer: createProjectAnalyzer(),
        gitService,
        githubService,
      }).update({ cwd: repoDir, ui });

      expect(result.status).toBe('blocked');
      expect(result.errorCode).toBe('REMOTE_DIVERGED');
      expect(ui.showDivergenceWarning).toHaveBeenCalledWith(
        expect.objectContaining({ ahead: 1, behind: 1, diverged: true }),
        'main',
      );
    },
    40000,
  );
});
