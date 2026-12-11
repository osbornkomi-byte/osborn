import { describe, expect, it, vi } from 'vitest';

import type { ProjectAnalyzer } from '../../src/core/project-analyzer.js';
import {
  createPublicationManager,
  type PublicationUI,
} from '../../src/core/publication-manager.js';
import type { CredentialManager } from '../../src/security/credential-manager.js';
import {
  suggestRepositoryName,
  validateRepositoryName,
} from '../../src/security/validation.js';
import type { AuthService } from '../../src/services/auth.service.js';
import type { GitService } from '../../src/services/git.service.js';
import {
  createGitHubService,
  type GitHubService,
  type OctokitClientLike,
} from '../../src/services/github.service.js';
import type {
  AuthStatus,
  CreatedGitHubRepository,
  ProjectAnalysisResult,
  RepositoryConfig,
  StoredGitHubSession,
} from '../../src/types/index.js';
import { OsbornError } from '../../src/utils/errors.js';

function syntheticToken(suffix = 'PublishMockToken123456'): string {
  return ['gho', suffix].join('_');
}

function makeBaseAnalysis(
  overrides?: Partial<ProjectAnalysisResult>,
): ProjectAnalysisResult {
  return {
    analyzedAt: '2026-12-11T10:00:00.000Z',
    targetPath: '/tmp/my-app',
    project: {
      path: '/tmp/my-app',
      name: 'my-app',
      accessible: true,
      hasFiles: true,
      fileCount: 4,
      isSoftwareProject: true,
      projectType: 'node',
      configFiles: ['package.json'],
      largeDirectories: [],
      nestedProjects: [],
    },
    git: {
      isInstalled: true,
      version: '2.50.0',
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
    },
    framework: {
      primaryTechnology: 'React',
      technologies: [
        { name: 'React', category: 'frontend', confidence: 'high', evidence: ['package.json:react'] },
      ],
      languages: ['TypeScript'],
      recommendedProviders: ['vercel', 'netlify'],
    },
    secrets: {
      scannedFilesCount: 4,
      skippedDirectories: [],
      findings: [],
      hasSecrets: false,
      truncated: false,
    },
    errors: [],
    ...overrides,
  };
}

function makeAuthenticatedStatus(hasRequiredScopes = true): AuthStatus {
  return {
    authenticated: true,
    user: {
      id: 1,
      login: 'octocat',
      name: 'The Octocat',
      avatarUrl: 'https://avatars.githubusercontent.com/u/1',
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

function createMockUI(overrides?: Partial<PublicationUI>): PublicationUI {
  return {
    showAuthRequired: vi.fn(),
    confirmLoginNow: vi.fn(async () => false),
    runLogin: vi.fn(async () => false),
    showAnalysisSummary: vi.fn(),
    confirmPublishProject: vi.fn(async () => true),
    showSecurityAudit: vi.fn(),
    confirmExcludeSecrets: vi.fn(async () => true),
    confirmGitignorePlan: vi.fn(async () => true),
    promptRepositoryConfig: vi.fn(async (defaultName: string): Promise<RepositoryConfig> => ({
      name: defaultName,
      description: 'Mon projet',
      visibility: 'private',
    })),
    confirmRepositorySummary: vi.fn(async () => true),
    confirmCommitCreation: vi.fn(async (_files, defaultMsg) => ({
      confirmed: true,
      message: defaultMsg,
    })),
    confirmReplaceOriginRemote: vi.fn(async () => false),
    confirmRetryPush: vi.fn(async () => false),
    showPublicationResult: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    ...overrides,
  };
}

function createMockDeps(options?: {
  authStatus?: AuthStatus;
  session?: StoredGitHubSession | null;
  analysis?: ProjectAnalysisResult;
  gitOverrides?: Partial<GitService>;
  githubOverrides?: Partial<GitHubService>;
}) {
  const token = syntheticToken();
  const authStatus = options?.authStatus ?? makeAuthenticatedStatus();
  const session =
    options?.session !== undefined
      ? options.session
      : {
          token,
          tokenType: 'bearer',
          scopes: ['read:user', 'repo'],
          authenticatedAt: '2026-12-11T09:00:00.000Z',
        };

  const authService: AuthService = {
    name: 'auth',
    getClientId: vi.fn(() => 'test-client'),
    isAuthenticated: vi.fn(async () => authStatus.authenticated),
    getAuthStatus: vi.fn(async () => authStatus),
    requestDeviceCode: vi.fn(),
    pollForAccessToken: vi.fn(),
    authenticate: vi.fn(),
    validateSession: vi.fn(async () => authStatus),
    getCurrentUser: vi.fn(async () => authStatus.user ?? null),
    logout: vi.fn(async () => ({ removed: true })),
  };

  const credentialManager: CredentialManager = {
    namespace: 'osborn',
    saveSession: vi.fn(async () => undefined),
    getSession: vi.fn(async () => session),
    deleteSession: vi.fn(async () => true),
    isAvailable: vi.fn(async () => true),
  };

  const projectAnalyzer: ProjectAnalyzer = {
    name: 'project-analyzer',
    analyze: vi.fn(async () => options?.analysis ?? makeBaseAnalysis()),
  };

  const gitService: GitService = {
    name: 'git',
    initRepository: vi.fn(async () => ({ branch: 'main' })),
    getCurrentBranch: vi.fn(async () => 'main'),
    getTrackedFiles: vi.fn(async () => []),
    isPathIgnored: vi.fn(async () => false),
    planGitignoreAdditions: vi.fn(async () => ({
      exists: false,
      existingEntries: [],
      suggestedAdditions: ['node_modules/', '.env'],
    })),
    applyGitignoreAdditions: vi.fn(async () => true),
    getFilesPendingCommit: vi.fn(async () => ['package.json', 'src/index.ts']),
    getWorkingTreeChanges: vi.fn(async () => ({
      modified: [],
      added: ['package.json', 'src/index.ts'],
      deleted: [],
      renamed: [],
      totalChanges: 2,
      hasChanges: true,
    })),
    getSafeDiffPreview: vi.fn(async () => ''),
    stageAllChanges: vi.fn(async () => undefined),
    hasStagedChanges: vi.fn(async () => true),
    createCommit: vi.fn(async () => ({ created: true, hash: 'abc1234' })),
    getRemotes: vi.fn(async () => []),
    configureOriginRemote: vi.fn(async () => undefined),
    fetchRemote: vi.fn(async () => undefined),
    getRemoteSyncStatus: vi.fn(async () => ({
      remoteBranchExists: false,
      ahead: 1,
      behind: 0,
      diverged: false,
      upToDate: false,
    })),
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

  const createdRepo: CreatedGitHubRepository = {
    id: 101,
    name: 'my-app',
    fullName: 'octocat/my-app',
    owner: 'octocat',
    visibility: 'private',
    htmlUrl: 'https://github.com/octocat/my-app',
    cloneUrl: 'https://github.com/octocat/my-app.git',
    defaultBranch: 'main',
  };

  const githubService: GitHubService = {
    name: 'github',
    checkConnection: vi.fn(),
    getAuthenticatedProfile: vi.fn(),
    getUsername: vi.fn(async () => 'octocat'),
    getPublicName: vi.fn(async () => 'The Octocat'),
    getAvatarUrl: vi.fn(async () => null),
    getPermissions: vi.fn(),
    repositoryExists: vi.fn(async () => false),
    createPersonalRepository: vi.fn(async (_t, cfg) => ({
      ...createdRepo,
      name: cfg.name,
      fullName: `octocat/${cfg.name}`,
      visibility: cfg.visibility,
      htmlUrl: `https://github.com/octocat/${cfg.name}`,
      cloneUrl: `https://github.com/octocat/${cfg.name}.git`,
    })),
    ...options?.githubOverrides,
  };

  return {
    token,
    authService,
    credentialManager,
    projectAnalyzer,
    gitService,
    githubService,
    createdRepo,
  };
}

describe('Repository name validation', () => {
  it('accepts valid GitHub names and rejects invalid names (Scenario 12)', () => {
    expect(validateRepositoryName('mon-application_01').valid).toBe(true);
    expect(validateRepositoryName('').valid).toBe(false);
    expect(validateRepositoryName('mon projet avec espaces').valid).toBe(false);
    expect(validateRepositoryName('bad/name').valid).toBe(false);
    expect(validateRepositoryName('.hidden').valid).toBe(false);
    expect(validateRepositoryName('repo.git').valid).toBe(false);
    expect(validateRepositoryName('..').valid).toBe(false);
    expect(suggestRepositoryName('Mon Projet Été 2026')).toBe('Mon-Projet-Ete-2026');
  });
});

describe('PublicationManager unit scenarios', () => {
  it('1. blocks cleanly when user is not logged in and declines login', async () => {
    const deps = createMockDeps({
      authStatus: {
        authenticated: false,
        message: "Vous n'êtes pas encore connecté.",
      },
    });
    const ui = createMockUI({ confirmLoginNow: vi.fn(async () => false) });
    const manager = createPublicationManager(deps);

    const result = await manager.publish({ cwd: '/tmp/my-app', ui });

    expect(result.status).toBe('blocked');
    expect(ui.showAuthRequired).toHaveBeenCalledTimes(1);
    expect(deps.githubService.createPersonalRepository).not.toHaveBeenCalled();
  }, 5000);

  it('2. blocks cleanly when OAuth session is invalid or missing repo scope', async () => {
    const depsInvalid = createMockDeps({
      authStatus: {
        authenticated: false,
        errorCode: 'AUTH_INVALID_TOKEN',
        message: 'Session expirée.',
      },
    });
    const ui = createMockUI({ confirmLoginNow: vi.fn(async () => false) });
    const resInvalid = await createPublicationManager(depsInvalid).publish({
      cwd: '/tmp/my-app',
      ui,
    });
    expect(resInvalid.status).toBe('blocked');
    expect(resInvalid.errorCode).toBe('AUTH_INVALID_TOKEN');

    const depsNoScope = createMockDeps({
      authStatus: makeAuthenticatedStatus(false),
    });
    const resNoScope = await createPublicationManager(depsNoScope).publish({
      cwd: '/tmp/my-app',
      ui: createMockUI(),
    });
    expect(resNoScope.status).toBe('blocked');
    expect(resNoScope.errorCode).toBe('AUTH_INSUFFICIENT_PERMISSIONS');
  }, 5000);

  it('3 & 4 & 14 & 16 & 20. analyzes project, initializes Git, creates private repo, commits, and pushes', async () => {
    const deps = createMockDeps();
    const ui = createMockUI();
    const manager = createPublicationManager(deps);

    const result = await manager.publish({ cwd: '/tmp/my-app', ui });

    expect(result.status).toBe('published');
    expect(result.repository?.visibility).toBe('private');
    expect(result.steps).toEqual({
      analyzed: true,
      securityVerified: true,
      repositoryCreated: true,
      commitPrepared: true,
      commitReused: false,
      pushed: true,
    });
    expect(deps.projectAnalyzer.analyze).toHaveBeenCalledTimes(1);
    expect(deps.gitService.initRepository).toHaveBeenCalledWith('/tmp/my-app', 'main');
    expect(deps.gitService.configureOriginRemote).toHaveBeenCalledWith(
      '/tmp/my-app',
      'https://github.com/octocat/my-app.git',
    );
    expect(deps.gitService.pushBranch).toHaveBeenCalledWith(
      '/tmp/my-app',
      expect.objectContaining({
        remote: 'origin',
        branch: 'main',
        token: deps.token,
      }),
    );
    expect(ui.showPublicationResult).toHaveBeenCalledTimes(1);
  }, 5000);

  it('13. creates a public repository when user selects public visibility', async () => {
    const deps = createMockDeps();
    const ui = createMockUI({
      promptRepositoryConfig: vi.fn(async () => ({
        name: 'open-source-demo',
        description: 'Projet public',
        visibility: 'public' as const,
      })),
    });

    const result = await createPublicationManager(deps).publish({
      cwd: '/tmp/my-app',
      ui,
    });

    expect(result.status).toBe('published');
    expect(result.repository?.visibility).toBe('public');
    expect(deps.githubService.createPersonalRepository).toHaveBeenCalledWith(
      deps.token,
      expect.objectContaining({ name: 'open-source-demo', visibility: 'public' }),
    );
  }, 5000);

  it('5. reuses existing Git repository and existing commits without reinitializing', async () => {
    const base = makeBaseAnalysis();
    const analysis = makeBaseAnalysis({
      git: {
        ...base.git,
        isRepository: true,
        hasCommits: true,
        currentBranch: 'develop',
      },
    });
    const deps = createMockDeps({
      analysis,
      gitOverrides: {
        getFilesPendingCommit: vi.fn(async () => []),
      },
    });
    const ui = createMockUI();

    const result = await createPublicationManager(deps).publish({
      cwd: '/tmp/my-app',
      ui,
    });

    expect(result.status).toBe('published');
    expect(result.branch).toBe('develop');
    expect(result.steps.commitReused).toBe(true);
    expect(deps.gitService.initRepository).not.toHaveBeenCalled();
    expect(deps.gitService.createCommit).not.toHaveBeenCalled();
  }, 5000);

  it('7. does not silently overwrite an existing origin remote pointing elsewhere', async () => {
    const deps = createMockDeps({
      gitOverrides: {
        getRemotes: vi.fn(async () => [
          {
            name: 'origin',
            url: 'https://github.com/other/existing-repo.git',
            transport: 'https' as const,
            isGitHub: true,
          },
        ]),
      },
    });
    const ui = createMockUI({
      confirmReplaceOriginRemote: vi.fn(async () => false),
    });

    const result = await createPublicationManager(deps).publish({
      cwd: '/tmp/my-app',
      ui,
    });

    expect(result.status).toBe('partial');
    expect(result.errorCode).toBe('REMOTE_CONFLICT');
    expect(result.canResumePush).toBe(true);
    expect(ui.confirmReplaceOriginRemote).toHaveBeenCalledTimes(1);
    expect(deps.gitService.pushBranch).not.toHaveBeenCalled();
  }, 5000);

  it('8 & 9. blocks when .env/secret is detected and user declines excluding it, and blocks tracked Git history secrets', async () => {
    const analysisWithEnv = makeBaseAnalysis({
      secrets: {
        scannedFilesCount: 5,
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

    const depsUntracked = createMockDeps({ analysis: analysisWithEnv });
    const uiDecline = createMockUI({
      confirmExcludeSecrets: vi.fn(async () => false),
    });
    const resUntracked = await createPublicationManager(depsUntracked).publish({
      cwd: '/tmp/my-app',
      ui: uiDecline,
    });
    expect(resUntracked.status).toBe('blocked');
    expect(resUntracked.errorCode).toBe('SECRETS_DETECTED');
    expect(depsUntracked.githubService.createPersonalRepository).not.toHaveBeenCalled();

    // Tracked secret in Git history MUST always block with SECRETS_IN_GIT_HISTORY
    const depsTracked = createMockDeps({
      analysis: analysisWithEnv,
      gitOverrides: {
        getTrackedFiles: vi.fn(async () => ['.env', 'package.json']),
      },
    });
    const resTracked = await createPublicationManager(depsTracked).publish({
      cwd: '/tmp/my-app',
      ui: createMockUI(),
    });
    expect(resTracked.status).toBe('blocked');
    expect(resTracked.errorCode).toBe('SECRETS_IN_GIT_HISTORY');
  }, 5000);

  it('12. rejects invalid repository name before touching Git or GitHub', async () => {
    const deps = createMockDeps();
    const ui = createMockUI({
      promptRepositoryConfig: vi.fn(async () => ({
        name: 'invalid name/with spaces',
        description: '',
        visibility: 'private' as const,
      })),
    });

    const result = await createPublicationManager(deps).publish({
      cwd: '/tmp/my-app',
      ui,
    });

    expect(result.status).toBe('blocked');
    expect(result.errorCode).toBe('INVALID_REPO_NAME');
    expect(deps.githubService.createPersonalRepository).not.toHaveBeenCalled();
  }, 5000);

  it('15. stops cleanly when the GitHub repository already exists', async () => {
    const deps = createMockDeps({
      githubOverrides: {
        repositoryExists: vi.fn(async () => true),
      },
    });

    const result = await createPublicationManager(deps).publish({
      cwd: '/tmp/my-app',
      ui: createMockUI(),
    });

    expect(result.status).toBe('blocked');
    expect(result.errorCode).toBe('REPO_ALREADY_EXISTS');
    expect(deps.githubService.createPersonalRepository).not.toHaveBeenCalled();
  }, 5000);

  it('17. handles GitHub repository creation failure cleanly', async () => {
    const token = syntheticToken('CreateFailSecret999');
    const octokitFactory = (): OctokitClientLike => ({
      rest: {
        users: {
          getAuthenticated: vi.fn(),
        },
        repos: {
          get: vi.fn(async () => {
            throw Object.assign(new Error('Not Found'), { status: 404 });
          }),
          createForAuthenticatedUser: vi.fn(async () => {
            throw Object.assign(new Error(`Server error with ${token}`), { status: 500 });
          }),
        },
      },
    });

    const githubService = createGitHubService({ octokitFactory });
    const deps = createMockDeps({
      session: {
        token,
        tokenType: 'bearer',
        scopes: ['read:user', 'repo'],
        authenticatedAt: '2026-12-11T09:00:00.000Z',
      },
      githubOverrides: {
        repositoryExists: (t, o, r) => githubService.repositoryExists(t, o, r),
        createPersonalRepository: (t, cfg) =>
          githubService.createPersonalRepository(t, cfg),
      },
    });

    const result = await createPublicationManager(deps).publish({
      cwd: '/tmp/my-app',
      ui: createMockUI(),
    });

    expect(result.status).toBe('failed');
    expect(result.errorCode).toBe('REPO_CREATION_FAILED');
    expect(result.errorMessage).not.toContain(token);
  }, 5000);

  it('19. avoids creating an empty commit when no files are staged on an unborn repository', async () => {
    const deps = createMockDeps({
      gitOverrides: {
        hasStagedChanges: vi.fn(async () => false),
      },
    });

    const result = await createPublicationManager(deps).publish({
      cwd: '/tmp/my-app',
      ui: createMockUI(),
    });

    expect(result.status).toBe('blocked');
    expect(result.errorCode).toBe('EMPTY_COMMIT_AVOIDED');
    expect(deps.gitService.createCommit).not.toHaveBeenCalled();
  }, 5000);

  it('21 & 22 & 24. preserves created repo on push failure, redacts token, and supports resume without creating a second repo', async () => {
    const secretToken = syntheticToken('NeverLeakOnPushFail888');
    let pushCall = 0;

    const deps = createMockDeps({
      session: {
        token: secretToken,
        tokenType: 'bearer',
        scopes: ['read:user', 'repo'],
        authenticatedAt: '2026-12-11T09:00:00.000Z',
      },
      gitOverrides: {
        pushBranch: vi.fn(async () => {
          pushCall += 1;
          if (pushCall === 1) {
            throw new OsbornError(
              `Push failed with ${secretToken}`,
              'PUSH_FAILED',
            );
          }
        }),
      },
    });

    // First: user declines retry -> partial status, repo preserved, no token leak
    const uiNoRetry = createMockUI({
      confirmRetryPush: vi.fn(async () => false),
    });
    const partialResult = await createPublicationManager(deps).publish({
      cwd: '/tmp/my-app',
      ui: uiNoRetry,
    });

    expect(partialResult.status).toBe('partial');
    expect(partialResult.canResumePush).toBe(true);
    expect(partialResult.repository?.fullName).toBe('octocat/my-app');
    expect(partialResult.errorMessage).not.toContain(secretToken);
    expect(JSON.stringify(partialResult)).not.toContain(secretToken);
    expect(deps.githubService.createPersonalRepository).toHaveBeenCalledTimes(1);

    // Second: resume with existingRepository -> does NOT create a second repository, push succeeds!
    const resumedResult = await createPublicationManager(deps).publish({
      cwd: '/tmp/my-app',
      ui: createMockUI(),
      existingRepository: partialResult.repository,
    });

    expect(resumedResult.status).toBe('published');
    expect(deps.githubService.createPersonalRepository).toHaveBeenCalledTimes(1);
    expect(deps.gitService.pushBranch).toHaveBeenCalledTimes(2);
  }, 5000);

  it('23. stops cleanly when user cancels publication at confirmation', async () => {
    const deps = createMockDeps();
    const ui = createMockUI({
      confirmPublishProject: vi.fn(async () => null),
    });

    const result = await createPublicationManager(deps).publish({
      cwd: '/tmp/my-app',
      ui,
    });

    expect(result.status).toBe('cancelled');
    expect(result.errorCode).toBe('PUBLICATION_CANCELLED');
    expect(deps.gitService.initRepository).not.toHaveBeenCalled();
    expect(deps.githubService.createPersonalRepository).not.toHaveBeenCalled();
  }, 5000);
});
