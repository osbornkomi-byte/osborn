import { describe, expect, it, vi } from 'vitest';

import {
  runBranchesFlow,
  type BranchesFlowUI,
} from '../../src/cli/commands/branches.js';
import { createBranchManager } from '../../src/core/branch-manager.js';
import type { ProjectAnalyzer } from '../../src/core/project-analyzer.js';
import {
  BRANCH_MENU_OPTIONS,
  formatBranchOverviewCard,
} from '../../src/prompts/branches.js';
import type { CredentialManager } from '../../src/security/credential-manager.js';
import { validateBranchName } from '../../src/security/validation.js';
import type { AuthService } from '../../src/services/auth.service.js';
import type { GitService } from '../../src/services/git.service.js';
import type {
  AuthStatus,
  BranchMenuAction,
  BranchOverview,
  ProjectAnalysisResult,
  RemoteInfo,
} from '../../src/types/index.js';
import { OsbornError } from '../../src/utils/errors.js';

function syntheticToken(suffix = 'BranchesUnitToken12345'): string {
  return ['gho', suffix].join('_');
}

const DEFAULT_ORIGIN: RemoteInfo = {
  name: 'origin',
  url: 'https://github.com/octocat/demo.git',
  transport: 'https',
  isGitHub: true,
  owner: 'octocat',
  repository: 'demo',
};

function makeOverview(overrides?: Partial<BranchOverview>): BranchOverview {
  return {
    currentBranch: 'main',
    isDetachedHead: false,
    defaultBranch: 'main',
    localBranches: [
      {
        name: 'main',
        isCurrent: true,
        isDefault: true,
        tracking: 'origin/main',
        hasUnmergedCommits: false,
      },
      {
        name: 'feature/ui',
        isCurrent: false,
        isDefault: false,
        hasUnmergedCommits: true,
      },
      {
        name: 'fix/old',
        isCurrent: false,
        isDefault: false,
        hasUnmergedCommits: false,
      },
    ],
    remoteBranches: [
      {
        remote: 'origin',
        name: 'main',
        fullName: 'origin/main',
        isDefault: true,
        hasLocalMatch: true,
      },
      {
        remote: 'origin',
        name: 'release/v1',
        fullName: 'origin/release/v1',
        isDefault: false,
        hasLocalMatch: false,
      },
    ],
    localOnlyBranches: ['feature/ui', 'fix/old'],
    remoteOnlyBranches: ['release/v1'],
    hasOriginRemote: true,
    ...overrides,
  };
}

function makeReadyAnalysis(): ProjectAnalysisResult {
  return {
    analyzedAt: '2026-12-11T11:00:00.000Z',
    targetPath: '/tmp/demo',
    project: {
      path: '/tmp/demo',
      name: 'demo',
      accessible: true,
      hasFiles: true,
      fileCount: 3,
      isSoftwareProject: true,
      projectType: 'node',
      configFiles: ['package.json'],
      largeDirectories: [],
      nestedProjects: [],
    },
    git: {
      isInstalled: true,
      version: '2.56.0',
      isRepository: true,
      repositoryRoot: '/tmp/demo',
      isNestedRepository: false,
      hasCommits: true,
      currentBranch: 'main',
      isDetachedHead: false,
      modifiedFiles: [],
      untrackedFiles: [],
      deletedFiles: [],
      stagedFiles: [],
      hasUncommittedChanges: false,
      unpushedCommits: 0,
      remotes: [DEFAULT_ORIGIN],
      hasGitHubRemote: true,
    },
    framework: {
      primaryTechnology: 'Node.js',
      technologies: [],
      languages: ['TypeScript'],
      recommendedProviders: ['render'],
    },
    secrets: {
      scannedFilesCount: 3,
      skippedDirectories: [],
      findings: [],
      hasSecrets: false,
      truncated: false,
    },
    errors: [],
  };
}

function makeDeps(options?: {
  overview?: BranchOverview;
  gitOverrides?: Partial<GitService>;
  authStatus?: AuthStatus;
}) {
  const token = syntheticToken();
  const overview = options?.overview ?? makeOverview();
  const authStatus: AuthStatus = options?.authStatus ?? {
    authenticated: true,
    user: {
      id: 1,
      login: 'octocat',
      name: 'The Octocat',
      avatarUrl: null,
      profileUrl: 'https://github.com/octocat',
    },
    permissions: {
      grantedScopes: ['read:user', 'repo'],
      requiredScopes: ['read:user', 'repo'],
      missingScopes: [],
      hasRequiredScopes: true,
    },
  };

  const gitService: GitService = {
    name: 'git',
    initRepository: vi.fn(),
    getCurrentBranch: vi.fn(async () => overview.currentBranch),
    getTrackedFiles: vi.fn(async () => []),
    isPathIgnored: vi.fn(async () => false),
    planGitignoreAdditions: vi.fn(),
    applyGitignoreAdditions: vi.fn(),
    getFilesPendingCommit: vi.fn(async () => []),
    getWorkingTreeChanges: vi.fn(async () => ({
      modified: [],
      added: [],
      deleted: [],
      renamed: [],
      totalChanges: 0,
      hasChanges: false,
    })),
    getSafeDiffPreview: vi.fn(async () => ''),
    stageAllChanges: vi.fn(),
    hasStagedChanges: vi.fn(async () => false),
    createCommit: vi.fn(),
    getRemotes: vi.fn(async () => [DEFAULT_ORIGIN]),
    configureOriginRemote: vi.fn(),
    fetchRemote: vi.fn(async () => undefined),
    getRemoteSyncStatus: vi.fn(),
    pullRemoteChanges: vi.fn(),
    pushBranch: vi.fn(async () => undefined),
    listBranches: vi.fn(async () => overview),
    isBranchMerged: vi.fn(async (_cwd, branchName, referenceBranch) => {
      const target = overview.localBranches.find((b) => b.name === branchName);
      const unmerged = target?.hasUnmergedCommits ?? true;
      return {
        merged: !unmerged,
        unmergedCommitCount: unmerged ? 1 : 0,
        referenceBranch,
      };
    }),
    createBranch: vi.fn(async () => undefined),
    switchBranch: vi.fn(async () => undefined),
    mergeBranch: vi.fn(async () => ({
      merged: true,
      fastForward: false,
      alreadyUpToDate: false,
      conflictedFiles: [],
    })),
    deleteLocalBranch: vi.fn(async () => undefined),
    deleteRemoteBranch: vi.fn(async () => undefined),
    trackRemoteBranch: vi.fn(async () => undefined),
    ...options?.gitOverrides,
  };

  const authService: AuthService = {
    name: 'auth',
    getClientId: () => 'test-client',
    isAuthenticated: async () => authStatus.authenticated,
    getAuthStatus: vi.fn(async () => authStatus),
    requestDeviceCode: vi.fn(),
    pollForAccessToken: vi.fn(),
    authenticate: vi.fn(),
    validateSession: async () => authStatus,
    getCurrentUser: async () => authStatus.user ?? null,
    logout: async () => ({ removed: true }),
  };

  const credentialManager: CredentialManager = {
    namespace: 'osborn',
    saveSession: vi.fn(),
    getSession: vi.fn(async () => ({
      token,
      tokenType: 'bearer',
      scopes: ['read:user', 'repo'],
      authenticatedAt: '2026-12-11T10:00:00.000Z',
    })),
    deleteSession: vi.fn(),
    isAvailable: vi.fn(async () => true),
  };

  const projectAnalyzer: ProjectAnalyzer = {
    name: 'project-analyzer',
    analyze: vi.fn(async () => makeReadyAnalysis()),
  };

  return { token, gitService, authService, credentialManager, projectAnalyzer };
}

describe('Branch name validation and menu options', () => {
  it('validates Git branch names strictly and rejects invalid names', () => {
    expect(validateBranchName('feature/auth-flow').valid).toBe(true);
    expect(validateBranchName('fix/issue-42').valid).toBe(true);
    expect(validateBranchName('').valid).toBe(false);
    expect(validateBranchName('bad name with spaces').valid).toBe(false);
    expect(validateBranchName('feature..broken').valid).toBe(false);
    expect(validateBranchName('-starts-with-dash').valid).toBe(false);
    expect(validateBranchName('ends-with.lock').valid).toBe(false);
    expect(validateBranchName('/leading-slash').valid).toBe(false);
    expect(validateBranchName('HEAD').valid).toBe(false);
    expect(validateBranchName('bad~name^1').valid).toBe(false);
  });

  it('defines all 7 required branch menu options and formats local/remote overview clearly', () => {
    expect(BRANCH_MENU_OPTIONS.map((opt) => opt.value)).toEqual([
      'list',
      'create',
      'switch',
      'merge',
      'delete',
      'publish-branch',
      'back',
    ]);

    const card = formatBranchOverviewCard(makeOverview());
    expect(card).toContain('main');
    expect(card).toContain('feature/ui');
    expect(card).toContain('commits non fusionnés');
    expect(card).toContain('origin/release/v1');
    expect(card).toContain('Uniquement en local');
    expect(card).toContain('Uniquement sur origin');
  });
});

describe('BranchManager unit scenarios', () => {
  it('rejects invalid and already-existing branch names on creation', async () => {
    const deps = makeDeps();
    const manager = createBranchManager(deps);

    const invalid = await manager.createBranch('/tmp/demo', { name: 'invalid name' });
    expect(invalid.ok).toBe(false);
    expect(invalid.errorCode).toBe('INVALID_BRANCH_NAME');

    const duplicate = await manager.createBranch('/tmp/demo', { name: 'feature/ui' });
    expect(duplicate.ok).toBe(false);
    expect(duplicate.errorCode).toBe('BRANCH_ALREADY_EXISTS');
    expect(deps.gitService.createBranch).not.toHaveBeenCalled();
  });

  it('blocks switching branches when uncommitted local modifications exist', async () => {
    const deps = makeDeps({
      gitOverrides: {
        getWorkingTreeChanges: vi.fn(async () => ({
          modified: ['src/index.ts'],
          added: ['notes.txt'],
          deleted: [],
          renamed: [],
          totalChanges: 2,
          hasChanges: true,
        })),
      },
    });
    const manager = createBranchManager(deps);

    const result = await manager.switchBranch('/tmp/demo', 'feature/ui');

    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('DIRTY_WORKING_TREE');
    expect(deps.gitService.switchBranch).not.toHaveBeenCalled();
  });

  it('refuses to delete active branch, default branch, or unmerged branch', async () => {
    const deps = makeDeps({
      overview: makeOverview({
        currentBranch: 'feature/ui',
        defaultBranch: 'main',
        localBranches: [
          {
            name: 'main',
            isCurrent: false,
            isDefault: true,
            hasUnmergedCommits: false,
          },
          {
            name: 'feature/ui',
            isCurrent: true,
            isDefault: false,
            hasUnmergedCommits: true,
          },
          {
            name: 'feature/unmerged',
            isCurrent: false,
            isDefault: false,
            hasUnmergedCommits: true,
          },
          {
            name: 'fix/merged',
            isCurrent: false,
            isDefault: false,
            hasUnmergedCommits: false,
          },
        ],
      }),
    });
    const manager = createBranchManager(deps);

    const resActive = await manager.deleteLocalBranch('/tmp/demo', 'feature/ui');
    expect(resActive.ok).toBe(false);
    expect(resActive.errorCode).toBe('CANNOT_DELETE_ACTIVE_BRANCH');

    const resDefault = await manager.deleteLocalBranch('/tmp/demo', 'main');
    expect(resDefault.ok).toBe(false);
    expect(resDefault.errorCode).toBe('CANNOT_DELETE_DEFAULT_BRANCH');

    const resUnmerged = await manager.deleteLocalBranch('/tmp/demo', 'feature/unmerged');
    expect(resUnmerged.ok).toBe(false);
    expect(resUnmerged.errorCode).toBe('BRANCH_NOT_MERGED');

    const resRemoteDefault = await manager.deleteRemoteBranch('/tmp/demo', 'main');
    expect(resRemoteDefault.ok).toBe(false);
    expect(resRemoteDefault.errorCode).toBe('CANNOT_DELETE_DEFAULT_BRANCH');

    // Merged non-active non-default branch deletes safely (strictly via git branch -d)
    const resMerged = await manager.deleteLocalBranch('/tmp/demo', 'fix/merged');
    expect(resMerged.ok).toBe(true);
    expect(deps.gitService.deleteLocalBranch).toHaveBeenCalledWith(
      '/tmp/demo',
      'fix/merged',
    );
  });

  it('never allows branch deletion when Git merge verification fails (fail-closed)', async () => {
    const deps = makeDeps({
      gitOverrides: {
        isBranchMerged: vi.fn(async () => {
          throw new OsbornError(
            'Git rev-list failed with exit code 128',
            'BRANCH_DELETE_FAILED',
          );
        }),
      },
    });
    const manager = createBranchManager(deps);

    const result = await manager.deleteLocalBranch('/tmp/demo', 'fix/old');

    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('BRANCH_DELETE_FAILED');
    expect(deps.gitService.deleteLocalBranch).not.toHaveBeenCalled();
  });

  it('publishes a local branch to GitHub using secure auth and handles network errors cleanly without leaking token', async () => {
    const deps = makeDeps();
    const manager = createBranchManager(deps);

    const okResult = await manager.publishBranchToGitHub('/tmp/demo', 'feature/ui');
    expect(okResult.ok).toBe(true);
    expect(deps.gitService.fetchRemote).toHaveBeenCalledTimes(1);
    expect(deps.gitService.pushBranch).toHaveBeenCalledWith(
      '/tmp/demo',
      expect.objectContaining({
        remote: 'origin',
        branch: 'feature/ui',
        token: deps.token,
      }),
    );

    const failDeps = makeDeps({
      gitOverrides: {
        pushBranch: vi.fn(async () => {
          throw new OsbornError(
            `Network timeout with ${deps.token}`,
            'AUTH_NETWORK_ERROR',
          );
        }),
      },
    });
    const failResult = await createBranchManager(failDeps).publishBranchToGitHub(
      '/tmp/demo',
      'feature/ui',
    );
    expect(failResult.ok).toBe(false);
    expect(failResult.errorCode).toBe('AUTH_NETWORK_ERROR');
    expect(failResult.message).not.toContain(failDeps.token);
  });

  it('handles interactive cancellation cleanly in runBranchesFlow', async () => {
    const deps = makeDeps();
    const manager = createBranchManager(deps);
    const queue: Array<BranchMenuAction | null> = ['list', null];

    const ui: BranchesFlowUI = {
      showOverview: vi.fn(),
      selectMenuAction: vi.fn(async () => queue.shift() ?? null),
      promptNewBranchName: vi.fn(async () => null),
      selectBranch: vi.fn(async () => null),
      confirmYesNo: vi.fn(async () => null),
      showMergeSummary: vi.fn(),
      showMergeConflicts: vi.fn(),
      selectDeleteScope: vi.fn(async () => null),
      confirmRemoteDelete: vi.fn(async () => null),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    const outcome = await runBranchesFlow({
      cwd: '/tmp/demo',
      branchManager: manager,
      ui,
    });

    expect(outcome).toBe('cancelled');
    expect(ui.showOverview).toHaveBeenCalledTimes(1);
  });
});
