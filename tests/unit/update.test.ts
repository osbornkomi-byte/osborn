import { describe, expect, it, vi } from 'vitest';

import type { ProjectAnalyzer } from '../../src/core/project-analyzer.js';
import {
  createUpdateManager,
  suggestCommitMessage,
  type UpdateUI,
} from '../../src/core/update-manager.js';
import type { CredentialManager } from '../../src/security/credential-manager.js';
import type { AuthService } from '../../src/services/auth.service.js';
import type { GitService } from '../../src/services/git.service.js';
import type { GitHubService } from '../../src/services/github.service.js';
import type {
  AuthStatus,
  ProjectAnalysisResult,
  RemoteInfo,
  RemoteSyncStatus,
  WorkingTreeChanges,
} from '../../src/types/index.js';
import { OsbornError } from '../../src/utils/errors.js';

function syntheticToken(suffix = 'UpdateUnitMockToken123'): string {
  return ['gho', suffix].join('_');
}

const DEFAULT_ORIGIN: RemoteInfo = {
  name: 'origin',
  url: 'https://github.com/octocat/demo-app.git',
  transport: 'https',
  isGitHub: true,
  owner: 'octocat',
  repository: 'demo-app',
};

function makeAnalysis(
  overrides?: Partial<ProjectAnalysisResult>,
): ProjectAnalysisResult {
  return {
    analyzedAt: '2026-12-11T10:45:00.000Z',
    targetPath: '/tmp/demo-app',
    project: {
      path: '/tmp/demo-app',
      name: 'demo-app',
      accessible: true,
      hasFiles: true,
      fileCount: 5,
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
      repositoryRoot: '/tmp/demo-app',
      isNestedRepository: false,
      hasCommits: true,
      currentBranch: 'main',
      isDetachedHead: false,
      modifiedFiles: ['src/app.ts'],
      untrackedFiles: [],
      deletedFiles: [],
      stagedFiles: [],
      hasUncommittedChanges: true,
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
      scannedFilesCount: 5,
      skippedDirectories: [],
      findings: [],
      hasSecrets: false,
      truncated: false,
    },
    errors: [],
    ...overrides,
  };
}

function makeAuthStatus(hasRequiredScopes = true): AuthStatus {
  return {
    authenticated: true,
    user: {
      id: 1,
      login: 'octocat',
      name: 'The Octocat',
      avatarUrl: null,
      profileUrl: 'https://github.com/octocat',
    },
    permissions: {
      grantedScopes: hasRequiredScopes ? ['read:user', 'repo'] : ['read:user'],
      requiredScopes: ['read:user', 'repo'],
      missingScopes: hasRequiredScopes ? [] : ['repo'],
      hasRequiredScopes,
    },
    needsReauthorization: !hasRequiredScopes,
  };
}

function makeChanges(overrides?: Partial<WorkingTreeChanges>): WorkingTreeChanges {
  const modified = overrides?.modified ?? ['src/app.ts'];
  const added = overrides?.added ?? [];
  const deleted = overrides?.deleted ?? [];
  const renamed = overrides?.renamed ?? [];
  const totalChanges =
    overrides?.totalChanges ??
    modified.length + added.length + deleted.length + renamed.length;

  return {
    modified,
    added,
    deleted,
    renamed,
    totalChanges,
    hasChanges: overrides?.hasChanges ?? totalChanges > 0,
  };
}

function makeSync(overrides?: Partial<RemoteSyncStatus>): RemoteSyncStatus {
  const ahead = overrides?.ahead ?? 1;
  const behind = overrides?.behind ?? 0;
  return {
    remoteBranchExists: overrides?.remoteBranchExists ?? true,
    ahead,
    behind,
    diverged: overrides?.diverged ?? (ahead > 0 && behind > 0),
    upToDate: overrides?.upToDate ?? (ahead === 0 && behind === 0),
  };
}

function createMockUI(overrides?: Partial<UpdateUI>): UpdateUI {
  return {
    showAuthRequired: vi.fn(),
    confirmLoginNow: vi.fn(async () => false),
    runLogin: vi.fn(async () => false),
    showUpdateSummary: vi.fn(),
    confirmViewDiff: vi.fn(async () => false),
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

function createMockDeps(options?: {
  authStatus?: AuthStatus;
  analysis?: ProjectAnalysisResult;
  changes?: WorkingTreeChanges;
  syncQueue?: RemoteSyncStatus[];
  gitOverrides?: Partial<GitService>;
  githubOverrides?: Partial<GitHubService>;
}) {
  const token = syntheticToken();
  const authStatus = options?.authStatus ?? makeAuthStatus();
  const syncQueue = [...(options?.syncQueue ?? [makeSync({ ahead: 0 }), makeSync({ ahead: 1 })])];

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
    saveSession: vi.fn(async () => undefined),
    getSession: vi.fn(async () => ({
      token,
      tokenType: 'bearer',
      scopes: ['read:user', 'repo'],
      authenticatedAt: '2026-12-11T09:00:00.000Z',
    })),
    deleteSession: vi.fn(async () => true),
    isAvailable: vi.fn(async () => true),
  };

  const projectAnalyzer: ProjectAnalyzer = {
    name: 'project-analyzer',
    analyze: vi.fn(async () => options?.analysis ?? makeAnalysis()),
  };

  const gitService: GitService = {
    name: 'git',
    initRepository: vi.fn(async () => ({ branch: 'main' })),
    getCurrentBranch: vi.fn(async () => 'main'),
    getTrackedFiles: vi.fn(async () => ['src/app.ts']),
    isPathIgnored: vi.fn(async () => false),
    planGitignoreAdditions: vi.fn(),
    applyGitignoreAdditions: vi.fn(),
    getFilesPendingCommit: vi.fn(async () => ['src/app.ts']),
    getWorkingTreeChanges: vi.fn(async () => options?.changes ?? makeChanges()),
    getSafeDiffPreview: vi.fn(async () => 'diff --git a/src/app.ts b/src/app.ts\n+console.log("ok")'),
    stageAllChanges: vi.fn(async () => undefined),
    hasStagedChanges: vi.fn(async () => true),
    createCommit: vi.fn(async () => ({ created: true, hash: 'def5678' })),
    getRemotes: vi.fn(async () => [DEFAULT_ORIGIN]),
    configureOriginRemote: vi.fn(),
    fetchRemote: vi.fn(async () => undefined),
    getRemoteSyncStatus: vi.fn(async () => syncQueue.shift() ?? makeSync({ ahead: 1 })),
    pullRemoteChanges: vi.fn(async () => undefined),
    pushBranch: vi.fn(async () => undefined),
    listBranches: vi.fn(),
    isBranchMerged: vi.fn(),
    createBranch: vi.fn(),
    switchBranch: vi.fn(),
    mergeBranch: vi.fn(),
    deleteLocalBranch: vi.fn(),
    deleteRemoteBranch: vi.fn(),
    trackRemoteBranch: vi.fn(),
    ...options?.gitOverrides,
  };

  const githubService: GitHubService = {
    name: 'github',
    checkConnection: vi.fn(),
    getAuthenticatedProfile: vi.fn(),
    getUsername: vi.fn(async () => 'octocat'),
    getPublicName: vi.fn(async () => 'The Octocat'),
    getAvatarUrl: vi.fn(async () => null),
    getPermissions: vi.fn(),
    repositoryExists: vi.fn(async () => true),
    createPersonalRepository: vi.fn(),
    ...options?.githubOverrides,
  };

  return { token, authService, credentialManager, projectAnalyzer, gitService, githubService };
}

describe('suggestCommitMessage', () => {
  it('generates clear French commit suggestions for single and multi-file changes', () => {
    expect(suggestCommitMessage(makeChanges({ modified: ['README.md'] }))).toBe(
      'Mise à jour de README.md',
    );
    expect(
      suggestCommitMessage(makeChanges({ modified: [], added: ['src/new.ts'] })),
    ).toBe('Ajout de src/new.ts');
    expect(
      suggestCommitMessage(makeChanges({ modified: [], deleted: ['old.txt'] })),
    ).toBe('Suppression de old.txt');
    expect(
      suggestCommitMessage(
        makeChanges({
          modified: ['a.ts'],
          added: ['b.ts', 'c.ts'],
          deleted: ['d.ts'],
        }),
      ),
    ).toBe('Ajout de 2 fichier(s), mise à jour de 1 fichier(s), suppression de 1 fichier(s)');
  });
});

describe('UpdateManager unit scenarios', () => {
  it('returns up-to-date when there are no local changes and no pending commits', async () => {
    const deps = createMockDeps({
      changes: makeChanges({ modified: [], totalChanges: 0, hasChanges: false }),
      syncQueue: [makeSync({ ahead: 0, behind: 0 })],
    });
    const ui = createMockUI();

    const result = await createUpdateManager(deps).update({ cwd: '/tmp/demo-app', ui });

    expect(result.status).toBe('up-to-date');
    expect(result.pushedCommits).toBe(0);
    expect(deps.gitService.createCommit).not.toHaveBeenCalled();
    expect(deps.gitService.pushBranch).not.toHaveBeenCalled();
    expect(ui.info).toHaveBeenCalledTimes(1);
  }, 5000);

  it('commits local changes, optionally shows diff, and pushes cleanly', async () => {
    const deps = createMockDeps({
      changes: makeChanges({
        modified: ['src/app.ts'],
        added: ['src/new.ts'],
        deleted: ['legacy.ts'],
      }),
      syncQueue: [makeSync({ ahead: 0, behind: 0 }), makeSync({ ahead: 1, behind: 0 })],
    });
    const ui = createMockUI({ confirmViewDiff: vi.fn(async () => true) });

    const result = await createUpdateManager(deps).update({ cwd: '/tmp/demo-app', ui });

    expect(result.status).toBe('updated');
    expect(result.commitCreated).toBe(true);
    expect(result.commitHash).toBe('def5678');
    expect(result.pushedCommits).toBe(1);
    expect(ui.showUpdateSummary).toHaveBeenCalledTimes(1);
    expect(ui.showDiffPreview).toHaveBeenCalledTimes(1);
    expect(deps.gitService.createCommit).toHaveBeenCalledTimes(1);
    expect(deps.gitService.pushBranch).toHaveBeenCalledWith(
      '/tmp/demo-app',
      expect.objectContaining({
        remote: 'origin',
        branch: 'main',
        token: deps.token,
      }),
    );
    expect(ui.showUpdateResult).toHaveBeenCalledTimes(1);
  }, 5000);

  it('pushes pending local commits without creating a new commit when working tree is clean', async () => {
    const deps = createMockDeps({
      changes: makeChanges({ modified: [], totalChanges: 0, hasChanges: false }),
      syncQueue: [makeSync({ ahead: 2, behind: 0 }), makeSync({ ahead: 2, behind: 0 })],
    });
    const ui = createMockUI();

    const result = await createUpdateManager(deps).update({ cwd: '/tmp/demo-app', ui });

    expect(result.status).toBe('updated');
    expect(result.commitCreated).toBe(false);
    expect(result.pushedCommits).toBe(2);
    expect(deps.gitService.createCommit).not.toHaveBeenCalled();
    expect(deps.gitService.pushBranch).toHaveBeenCalledTimes(1);
  }, 5000);

  it('interrupts push on remote divergence when user declines synchronization (never force-pushes)', async () => {
    const deps = createMockDeps({
      changes: makeChanges({ modified: [], totalChanges: 0, hasChanges: false }),
      syncQueue: [makeSync({ ahead: 1, behind: 2 }), makeSync({ ahead: 1, behind: 2 })],
    });
    const ui = createMockUI({
      promptDivergenceResolution: vi.fn(async () => 'cancel'),
    });

    const result = await createUpdateManager(deps).update({ cwd: '/tmp/demo-app', ui });

    expect(result.status).toBe('blocked');
    expect(result.errorCode).toBe('REMOTE_DIVERGED');
    expect(ui.showDivergenceWarning).toHaveBeenCalledTimes(1);
    expect(deps.gitService.pullRemoteChanges).not.toHaveBeenCalled();
    expect(deps.gitService.pushBranch).not.toHaveBeenCalled();
  }, 5000);

  it('performs non-destructive pull when user consents on divergence, then pushes cleanly', async () => {
    const deps = createMockDeps({
      changes: makeChanges({ modified: [], totalChanges: 0, hasChanges: false }),
      syncQueue: [
        makeSync({ ahead: 1, behind: 2 }),
        makeSync({ ahead: 1, behind: 2 }),
        makeSync({ ahead: 2, behind: 0 }),
      ],
    });
    const ui = createMockUI({
      promptDivergenceResolution: vi.fn(async () => 'pull-merge'),
    });

    const result = await createUpdateManager(deps).update({ cwd: '/tmp/demo-app', ui });

    expect(result.status).toBe('updated');
    expect(result.syncedRemoteChanges).toBe(true);
    expect(result.pushedCommits).toBe(2);
    expect(deps.gitService.pullRemoteChanges).toHaveBeenCalledTimes(1);
    expect(deps.gitService.pushBranch).toHaveBeenCalledTimes(1);
  }, 5000);

  it('handles merge conflicts cleanly during synchronization', async () => {
    const deps = createMockDeps({
      changes: makeChanges({ modified: [], totalChanges: 0, hasChanges: false }),
      syncQueue: [makeSync({ ahead: 1, behind: 1 }), makeSync({ ahead: 1, behind: 1 })],
      gitOverrides: {
        pullRemoteChanges: vi.fn(async () => {
          throw new OsbornError('Conflit de fusion dans src/app.ts', 'SYNC_CONFLICT');
        }),
      },
    });
    const ui = createMockUI({
      promptDivergenceResolution: vi.fn(async () => 'pull-merge'),
    });

    const result = await createUpdateManager(deps).update({ cwd: '/tmp/demo-app', ui });

    expect(result.status).toBe('failed');
    expect(result.errorCode).toBe('SYNC_CONFLICT');
    expect(deps.gitService.pushBranch).not.toHaveBeenCalled();
  }, 5000);

  it('blocks update when unignored or tracked secrets are detected without modifying .gitignore', async () => {
    const analysisWithSecret = makeAnalysis({
      secrets: {
        scannedFilesCount: 6,
        skippedDirectories: [],
        findings: [
          {
            filePath: '.env',
            rule: 'env-file',
            riskType: 'env-file',
            severity: 'high',
            reason: 'Fichier .env sensible.',
          },
        ],
        hasSecrets: true,
        truncated: false,
      },
    });

    const deps = createMockDeps({
      analysis: analysisWithSecret,
      gitOverrides: {
        getTrackedFiles: vi.fn(async () => ['src/app.ts']),
        isPathIgnored: vi.fn(async () => false),
      },
    });
    const ui = createMockUI();

    const result = await createUpdateManager(deps).update({ cwd: '/tmp/demo-app', ui });

    expect(result.status).toBe('blocked');
    expect(result.errorCode).toBe('SECRETS_DETECTED');
    expect(ui.showSecurityAudit).toHaveBeenCalledTimes(1);
    expect(deps.gitService.applyGitignoreAdditions).not.toHaveBeenCalled();
    expect(deps.gitService.createCommit).not.toHaveBeenCalled();
    expect(deps.gitService.pushBranch).not.toHaveBeenCalled();
  }, 5000);

  it('handles missing Git repo, missing origin remote, inaccessible GitHub repo, push failure, and cancellation', async () => {
    // 1. Not a Git repo
    const base = makeAnalysis();
    const resNoGit = await createUpdateManager(
      createMockDeps({
        analysis: makeAnalysis({ git: { ...base.git, isRepository: false } }),
      }),
    ).update({ cwd: '/tmp/demo-app', ui: createMockUI() });
    expect(resNoGit.errorCode).toBe('NOT_A_GIT_REPOSITORY');

    // 2. Missing origin remote
    const resNoOrigin = await createUpdateManager(
      createMockDeps({ gitOverrides: { getRemotes: vi.fn(async () => []) } }),
    ).update({ cwd: '/tmp/demo-app', ui: createMockUI() });
    expect(resNoOrigin.errorCode).toBe('NO_ORIGIN_REMOTE');

    // 3. Inaccessible remote GitHub repository
    const resInaccessible = await createUpdateManager(
      createMockDeps({
        githubOverrides: { repositoryExists: vi.fn(async () => false) },
      }),
    ).update({ cwd: '/tmp/demo-app', ui: createMockUI() });
    expect(resInaccessible.errorCode).toBe('REMOTE_REPO_INACCESSIBLE');

    // 4. Push failure without token leak
    const depsPushFail = createMockDeps({
      syncQueue: [makeSync({ ahead: 0 }), makeSync({ ahead: 1 })],
      gitOverrides: {
        pushBranch: vi.fn(async () => {
          throw new OsbornError('Push rejected', 'PUSH_FAILED');
        }),
      },
    });
    const resPushFail = await createUpdateManager(depsPushFail).update({
      cwd: '/tmp/demo-app',
      ui: createMockUI(),
    });
    expect(resPushFail.status).toBe('failed');
    expect(resPushFail.errorCode).toBe('PUSH_FAILED');
    expect(resPushFail.errorMessage).not.toContain(depsPushFail.token);

    // 5. User cancellation
    const resCancel = await createUpdateManager(createMockDeps()).update({
      cwd: '/tmp/demo-app',
      ui: createMockUI({ promptCommitAction: vi.fn(async () => null) }),
    });
    expect(resCancel.status).toBe('cancelled');
  }, 5000);
});
