import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { createBranchManager } from '../../src/core/branch-manager.js';
import { createProjectAnalyzer } from '../../src/core/project-analyzer.js';
import type { CredentialManager } from '../../src/security/credential-manager.js';
import type { AuthService } from '../../src/services/auth.service.js';
import {
  createGitService,
  type ExecFileLike,
} from '../../src/services/git.service.js';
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

async function initSampleRepo(cwd: string): Promise<string> {
  await runGit(cwd, ['init', '-b', 'main']);
  await runGit(cwd, ['config', 'user.email', 'test@osborn.local']);
  await runGit(cwd, ['config', 'user.name', 'OSBORN Test']);
  await runGit(cwd, [
    'remote',
    'add',
    'origin',
    'https://github.com/osborn-tester/branches-demo.git',
  ]);
  await writeFile(join(cwd, 'shared.txt'), 'line 1\n', 'utf8');
  await runGit(cwd, ['add', '.']);
  await runGit(cwd, ['commit', '-m', 'Initial commit']);
  const head = await runGit(cwd, ['rev-parse', 'HEAD']);
  await runGit(cwd, ['update-ref', 'refs/remotes/origin/main', head]);
  await runGit(cwd, ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main']);
  return head;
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
    saveSession: vi.fn(),
    getSession: vi.fn(async () => ({
      token,
      tokenType: 'bearer',
      scopes: ['read:user', 'repo'],
      authenticatedAt: '2026-12-11T11:00:00.000Z',
    })),
    deleteSession: vi.fn(),
    isAvailable: vi.fn(async () => true),
  };

  return { authService, credentialManager };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
});

describe('BranchManager Git integration (isolated temporary repositories)', () => {
  it(
    'lists local/remote branches, creates and switches branches, and protects uncommitted modifications',
    async () => {
      const repoDir = await makeTempDir('osborn-branch-it-');
      const head = await initSampleRepo(repoDir);
      // Create a remote-only ref to verify local/remote diff detection
      await runGit(repoDir, ['update-ref', 'refs/remotes/origin/remote-only', head]);

      const mockExec: ExecFileLike = vi.fn(async () => ({ stdout: '', stderr: '' }));
      const gitService = createGitService({ execFileFn: mockExec });
      const { authService, credentialManager } = makeAuthMocks(
        ['gho', 'BranchIntegrationToken777'].join('_'),
      );
      const manager = createBranchManager({
        gitService,
        authService,
        credentialManager,
        projectAnalyzer: createProjectAnalyzer(),
      });

      // 1. Create feature branch and switch to it
      const created = await manager.createBranch(repoDir, {
        name: 'feature/new-panel',
        startPoint: 'main',
        switchAfter: true,
      });
      expect(created.ok).toBe(true);
      expect(created.overview?.currentBranch).toBe('feature/new-panel');
      expect(created.overview?.remoteOnlyBranches).toContain('remote-only');
      expect(created.overview?.localOnlyBranches).toContain('feature/new-panel');

      // 2. Make uncommitted modification -> switching back must be blocked
      await writeFile(join(repoDir, 'feature.txt'), 'work in progress\n', 'utf8');
      const dirtySwitch = await manager.switchBranch(repoDir, 'main');
      expect(dirtySwitch.ok).toBe(false);
      expect(dirtySwitch.errorCode).toBe('DIRTY_WORKING_TREE');
    },
    40000,
  );

  it(
    'detects unmerged commits, refuses unsafe delete, merges cleanly, then deletes merged branch safely',
    async () => {
      const repoDir = await makeTempDir('osborn-branch-merge-');
      await initSampleRepo(repoDir);

      await runGit(repoDir, ['checkout', '-b', 'feature/clean-merge']);
      await writeFile(join(repoDir, 'feature.txt'), 'completed feature\n', 'utf8');
      await runGit(repoDir, ['add', 'feature.txt']);
      await runGit(repoDir, ['commit', '-m', 'Add feature file']);
      await runGit(repoDir, ['checkout', 'main']);

      const manager = createBranchManager({
        gitService: createGitService(),
        projectAnalyzer: createProjectAnalyzer(),
      });

      const { overview } = await manager.getBranchesOverview(repoDir);
      const featureMeta = overview.localBranches.find(
        (b) => b.name === 'feature/clean-merge',
      );
      expect(featureMeta?.hasUnmergedCommits).toBe(true);

      // Refuses deleting unmerged branch
      const refusedDelete = await manager.deleteLocalBranch(
        repoDir,
        'feature/clean-merge',
      );
      expect(refusedDelete.ok).toBe(false);
      expect(refusedDelete.errorCode).toBe('BRANCH_NOT_MERGED');

      // Merge feature/clean-merge into main -> safe delete succeeds
      const merged = await manager.mergeBranches(repoDir, {
        sourceBranch: 'feature/clean-merge',
        targetBranch: 'main',
      });
      expect(merged.ok).toBe(true);

      const deleted = await manager.deleteLocalBranch(repoDir, 'feature/clean-merge');
      expect(deleted.ok).toBe(true);
      expect(
        deleted.overview?.localBranches.some((b) => b.name === 'feature/clean-merge'),
      ).toBe(false);
    },
    40000,
  );

  it(
    'detects merge conflicts accurately without choosing any file version automatically',
    async () => {
      const repoDir = await makeTempDir('osborn-branch-conflict-');
      await initSampleRepo(repoDir);

      // Branch A edits shared.txt
      await runGit(repoDir, ['checkout', '-b', 'branch-a']);
      await writeFile(join(repoDir, 'shared.txt'), 'version from branch A\n', 'utf8');
      await runGit(repoDir, ['add', 'shared.txt']);
      await runGit(repoDir, ['commit', '-m', 'Edit shared on branch A']);

      // Main edits the same line in shared.txt
      await runGit(repoDir, ['checkout', 'main']);
      await writeFile(join(repoDir, 'shared.txt'), 'version from main\n', 'utf8');
      await runGit(repoDir, ['add', 'shared.txt']);
      await runGit(repoDir, ['commit', '-m', 'Edit shared on main']);

      const manager = createBranchManager({
        gitService: createGitService(),
        projectAnalyzer: createProjectAnalyzer(),
      });

      const result = await manager.mergeBranches(repoDir, {
        sourceBranch: 'branch-a',
        targetBranch: 'main',
      });

      expect(result.ok).toBe(false);
      expect(result.errorCode).toBe('MERGE_CONFLICT');
      expect(result.conflictedFiles).toEqual(['shared.txt']);
    },
    40000,
  );

  it(
    'allows deleting a branch pointing to the exact same commit as main even when its local upstream tracking ref is behind (reproduces test-osborn-branches bug)',
    async () => {
      const repoDir = await makeTempDir('osborn-branch-same-commit-');
      await initSampleRepo(repoDir);

      // Reproduce exact real-world scenario:
      // 1. Branch `test-osborn-branches` created tracking `origin/main` (at initial commit)
      await runGit(repoDir, [
        'checkout',
        '-b',
        'test-osborn-branches',
        '--track',
        'origin/main',
      ]);
      await writeFile(join(repoDir, 'fusion.txt'), 'Test de fusion OSBORN\n', 'utf8');
      await runGit(repoDir, ['add', 'fusion.txt']);
      await runGit(repoDir, ['commit', '-m', 'Test de fusion OSBORN']);

      // 2. Fast-forward merge into main -> both `main` and `test-osborn-branches` point to the exact same commit
      await runGit(repoDir, ['checkout', 'main']);
      await runGit(repoDir, ['merge', 'test-osborn-branches']);

      const mainHash = await runGit(repoDir, ['rev-parse', 'refs/heads/main']);
      const featureHash = await runGit(repoDir, [
        'rev-parse',
        'refs/heads/test-osborn-branches',
      ]);
      expect(mainHash).toBe(featureHash);

      const gitService = createGitService();
      const manager = createBranchManager({
        gitService,
        projectAnalyzer: createProjectAnalyzer(),
      });

      // Verify `isBranchMerged` confirms 0 unmerged commits
      const mergeCheck = await gitService.isBranchMerged(
        repoDir,
        'test-osborn-branches',
        'main',
      );
      expect(mergeCheck).toEqual({
        merged: true,
        unmergedCommitCount: 0,
        referenceBranch: 'main',
      });

      // Verify active branch & default branch protections still hold
      const activeBlocked = await manager.deleteLocalBranch(repoDir, 'main');
      expect(activeBlocked.ok).toBe(false);
      expect(activeBlocked.errorCode).toBe('CANNOT_DELETE_ACTIVE_BRANCH');

      // Delete merged branch `test-osborn-branches` -> MUST succeed safely without `-D`!
      const deleted = await manager.deleteLocalBranch(
        repoDir,
        'test-osborn-branches',
      );
      expect(deleted.ok).toBe(true);
      expect(
        deleted.overview?.localBranches.some(
          (branch) => branch.name === 'test-osborn-branches',
        ),
      ).toBe(false);

      // History on `main` is completely untouched
      expect(await runGit(repoDir, ['rev-parse', 'refs/heads/main'])).toBe(mainHash);
    },
    40000,
  );
});
