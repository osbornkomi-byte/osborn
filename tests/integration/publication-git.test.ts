import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { createProjectAnalyzer } from '../../src/core/project-analyzer.js';
import {
  createPublicationManager,
  type PublicationUI,
} from '../../src/core/publication-manager.js';
import type { CredentialManager } from '../../src/security/credential-manager.js';
import type { AuthService } from '../../src/services/auth.service.js';
import {
  createGitService,
  LocalGitService,
  type ExecFileLike,
} from '../../src/services/git.service.js';
import type { GitHubService } from '../../src/services/github.service.js';
import type {
  AuthStatus,
  CreatedGitHubRepository,
  RepositoryConfig,
} from '../../src/types/index.js';
import { OsbornError } from '../../src/utils/errors.js';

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

function makeAutoConfirmUI(repoConfig: RepositoryConfig): PublicationUI {
  return {
    showAuthRequired: vi.fn(),
    confirmLoginNow: vi.fn(async () => false),
    runLogin: vi.fn(async () => false),
    showAnalysisSummary: vi.fn(),
    confirmPublishProject: vi.fn(async () => true),
    showSecurityAudit: vi.fn(),
    confirmExcludeSecrets: vi.fn(async () => true),
    confirmGitignorePlan: vi.fn(async () => true),
    promptRepositoryConfig: vi.fn(async () => repoConfig),
    confirmRepositorySummary: vi.fn(async () => true),
    confirmCommitCreation: vi.fn(async (_files, msg) => ({
      confirmed: true,
      message: msg,
    })),
    confirmReplaceOriginRemote: vi.fn(async () => true),
    confirmRetryPush: vi.fn(async () => false),
    showPublicationResult: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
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

describe('Publication Git integration (isolated temporary repositories)', () => {
  it(
    'preserves existing .gitignore & local files, excludes node_modules and .env, commits, configures clean remote URL, and executes secure GIT_ASKPASS push (Scenarios 4, 8, 10, 11, 18, 20, 22, 25)',
    async () => {
      const projectDir = await makeTempDir('osborn-pub-project-');

      const secretToken = ['gho', 'IntegrationNeverInGitConfig777'].join('_');
      const envSecretVal = ['SuperPrivate', 'EnvValue_123456'].join('');

      // Create realistic local project with existing .gitignore, node_modules, and .env
      await writeFile(join(projectDir, '.gitignore'), '# Custom rule\n*.custom-keep\n', 'utf8');
      await writeFile(
        join(projectDir, 'package.json'),
        JSON.stringify({ name: 'integration-app', dependencies: { react: '^19.0.0' } }),
        'utf8',
      );
      await writeFile(join(projectDir, 'index.ts'), 'export const ok = true;\n', 'utf8');
      await writeFile(
        join(projectDir, '.env'),
        `${['API', 'KEY'].join('_')}=${envSecretVal}\n`,
        'utf8',
      );
      await mkdir(join(projectDir, 'node_modules', 'dep'), { recursive: true });
      await writeFile(
        join(projectDir, 'node_modules', 'dep', 'index.js'),
        'module.exports = 1;\n',
        'utf8',
      );

      let capturedArgs: readonly string[] = [];
      let capturedAskPassDir = '';
      let askPassWrapperContent = '';
      let askPassScriptContent = '';
      let askPassUsernameOutput = '';
      let askPassPasswordOutput = '';

      const mockExecFile: ExecFileLike = vi.fn(async (_file, args, opts) => {
        capturedArgs = args;
        const askPassPath = opts.env?.['GIT_ASKPASS'] ?? '';
        expect(askPassPath.length).toBeGreaterThan(0);
        expect(opts.env?.['GIT_TERMINAL_PROMPT']).toBe('0');
        expect(opts.env?.['OSBORN_GIT_ASKPASS_TOKEN']).toBe(secretToken);

        capturedAskPassDir = dirname(askPassPath);
        askPassWrapperContent = await readFile(askPassPath, 'utf8');
        const scriptPath = join(capturedAskPassDir, 'askpass.mjs');
        askPassScriptContent = await readFile(scriptPath, 'utf8');

        // Execute the real ephemeral askpass.mjs script with the child env to verify credential output
        const userRes = await execFileAsync(
          process.execPath,
          [scriptPath, "Username for 'https://github.com':"],
          { env: opts.env, windowsHide: true, timeout: 5000 },
        );
        const passRes = await execFileAsync(
          process.execPath,
          [scriptPath, "Password for 'https://x-access-token@github.com':"],
          { env: opts.env, windowsHide: true, timeout: 5000 },
        );
        askPassUsernameOutput = userRes.stdout.trim();
        askPassPasswordOutput = passRes.stdout.trim();

        return { stdout: '', stderr: '' };
      });

      class IsolatedTestGitService extends LocalGitService {
        public override async initRepository(cwd: string, defaultBranch?: string) {
          const res = await super.initRepository(cwd, defaultBranch);
          await runGit(cwd, ['config', 'user.email', 'test@osborn.local']);
          await runGit(cwd, ['config', 'user.name', 'OSBORN Test']);
          return res;
        }
      }

      const gitService = new IsolatedTestGitService({ execFileFn: mockExecFile });

      const createdRepo: CreatedGitHubRepository = {
        id: 500,
        name: 'integration-app',
        fullName: 'osborn-tester/integration-app',
        owner: 'osborn-tester',
        visibility: 'private',
        htmlUrl: 'https://github.com/osborn-tester/integration-app',
        cloneUrl: 'https://github.com/osborn-tester/integration-app.git',
        defaultBranch: 'main',
      };

      const githubService: GitHubService = {
        name: 'github',
        checkConnection: vi.fn(),
        getAuthenticatedProfile: vi.fn(),
        getUsername: vi.fn(async () => 'osborn-tester'),
        getPublicName: vi.fn(async () => 'OSBORN Tester'),
        getAvatarUrl: vi.fn(async () => null),
        getPermissions: vi.fn(),
        repositoryExists: vi.fn(async () => false),
        createPersonalRepository: vi.fn(async () => createdRepo),
      };

      const { authService, credentialManager } = makeAuthMocks(secretToken);
      const manager = createPublicationManager({
        authService,
        credentialManager,
        projectAnalyzer: createProjectAnalyzer(),
        gitService,
        githubService,
      });

      const ui = makeAutoConfirmUI({
        name: 'integration-app',
        description: 'Test intégration local',
        visibility: 'private',
      });

      const result = await manager.publish({ cwd: projectDir, ui });

      expect(result.status).toBe('published');
      expect(result.branch).toBe('main');
      expect(result.steps.commitPrepared).toBe(true);
      expect(result.steps.pushed).toBe(true);

      // 1. Existing .gitignore content was preserved (not overwritten)
      const gitignoreContent = await readFile(join(projectDir, '.gitignore'), 'utf8');
      expect(gitignoreContent).toContain('# Custom rule');
      expect(gitignoreContent).toContain('*.custom-keep');
      expect(gitignoreContent).toContain('node_modules/');
      expect(gitignoreContent).toContain('.env');

      // 2. Local .env and node_modules were NOT deleted on disk (Scenario 25)
      const envStillOnDisk = await readFile(join(projectDir, '.env'), 'utf8');
      expect(envStillOnDisk).toContain(envSecretVal);

      // 3. Committed files do NOT include .env or node_modules (Scenarios 8, 10)
      const committedFiles = (
        await runGit(projectDir, ['ls-tree', '-r', '--name-only', 'HEAD'])
      ).split(/\r?\n/);
      expect(committedFiles).toContain('package.json');
      expect(committedFiles).toContain('index.ts');
      expect(committedFiles).toContain('.gitignore');
      expect(committedFiles).not.toContain('.env');
      expect(committedFiles.some((f) => f.startsWith('node_modules/'))).toBe(false);

      // 4. Token NEVER appears in .git/config, remote URL, command args, or temporary askpass files (Scenario 22)
      const gitConfig = await readFile(join(projectDir, '.git', 'config'), 'utf8');
      expect(gitConfig).toContain('https://github.com/osborn-tester/integration-app.git');
      expect(gitConfig).not.toContain(secretToken);
      expect(gitConfig).not.toContain(envSecretVal);
      expect(capturedArgs.join(' ')).not.toContain(secretToken);
      expect(askPassWrapperContent).not.toContain(secretToken);
      expect(askPassScriptContent).not.toContain(secretToken);
      expect(askPassUsernameOutput).toBe('x-access-token');
      expect(askPassPasswordOutput).toBe(secretToken);

      // 5. Ephemeral GIT_ASKPASS directory was deleted unconditionally after push
      await expect(stat(capturedAskPassDir)).rejects.toThrow();
    },
    40000,
  );

  it(
    'preserves existing repository history, existing non-main branch, and avoids empty commits (Scenarios 5, 6, 19, 25)',
    async () => {
      const projectDir = await makeTempDir('osborn-pub-existing-');

      await runGit(projectDir, ['init', '-b', 'develop']);
      await runGit(projectDir, ['config', 'user.email', 'test@osborn.local']);
      await runGit(projectDir, ['config', 'user.name', 'OSBORN Test']);
      await writeFile(join(projectDir, 'README.md'), '# Existing repo\n', 'utf8');
      await writeFile(
        join(projectDir, '.gitignore'),
        'node_modules/\ndist/\nbuild/\n.env\n.env.*\n!.env.example\n',
        'utf8',
      );
      await runGit(projectDir, ['add', '.']);
      await runGit(projectDir, ['commit', '-m', 'Existing baseline commit']);

      const originalHash = await runGit(projectDir, ['rev-parse', 'HEAD']);

      const pushMock: ExecFileLike = vi.fn(async () => ({ stdout: '', stderr: '' }));
      const gitService = createGitService({ execFileFn: pushMock });

      const createdRepo: CreatedGitHubRepository = {
        id: 501,
        name: 'existing-app',
        fullName: 'osborn-tester/existing-app',
        owner: 'osborn-tester',
        visibility: 'public',
        htmlUrl: 'https://github.com/osborn-tester/existing-app',
        cloneUrl: 'https://github.com/osborn-tester/existing-app.git',
        defaultBranch: 'develop',
      };

      const githubService: GitHubService = {
        name: 'github',
        checkConnection: vi.fn(),
        getAuthenticatedProfile: vi.fn(),
        getUsername: vi.fn(async () => 'osborn-tester'),
        getPublicName: vi.fn(async () => 'OSBORN Tester'),
        getAvatarUrl: vi.fn(async () => null),
        getPermissions: vi.fn(),
        repositoryExists: vi.fn(async () => false),
        createPersonalRepository: vi.fn(async () => createdRepo),
      };

      const { authService, credentialManager } = makeAuthMocks(
        ['gho', 'ExistingRepoToken321'].join('_'),
      );
      const manager = createPublicationManager({
        authService,
        credentialManager,
        projectAnalyzer: createProjectAnalyzer(),
        gitService,
        githubService,
      });

      const ui = makeAutoConfirmUI({
        name: 'existing-app',
        description: '',
        visibility: 'public',
      });

      const result = await manager.publish({ cwd: projectDir, ui });

      expect(result.status).toBe('published');
      expect(result.branch).toBe('develop');
      expect(result.steps.commitReused).toBe(true);
      expect(pushMock).toHaveBeenCalledTimes(1);

      // Existing commit hash is 100% preserved (no destructive rewrite, no empty commit!)
      const finalHash = await runGit(projectDir, ['rev-parse', 'HEAD']);
      expect(finalHash).toBe(originalHash);
    },
    40000,
  );

  it(
    'cleans up ephemeral GIT_ASKPASS directory and redacts token even when push fails (Scenarios 21, 22)',
    async () => {
      const projectDir = await makeTempDir('osborn-pub-pushfail-');
      const secretToken = ['gho', 'PushErrorLeakGuard555'].join('_');
      let askPassDir = '';

      const failingExec: ExecFileLike = vi.fn(async (_file, _args, opts) => {
        askPassDir = dirname(opts.env?.['GIT_ASKPASS'] ?? '');
        const err = Object.assign(
          new Error(`remote rejected with ${secretToken}`),
          { stderr: `fatal: authentication failed for ${secretToken}` },
        );
        throw err;
      });

      const gitService = createGitService({ execFileFn: failingExec });

      try {
        await gitService.pushBranch(projectDir, {
          remote: 'origin',
          branch: 'main',
          token: secretToken,
        });
        expect.unreachable('Expected pushBranch to throw');
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(OsbornError);
        expect((error as OsbornError).message).not.toContain(secretToken);
      }

      expect(askPassDir.length).toBeGreaterThan(0);
      await expect(stat(askPassDir)).rejects.toThrow();
    },
    5000,
  );
});
