import { describe, expect, it, vi } from 'vitest';

import { runAuthFlow, type AuthFlowUI } from '../../src/cli/commands/auth.js';
import {
  createCredentialManager,
  redactSensitiveData,
  type KeyringAdapter,
} from '../../src/security/credential-manager.js';
import {
  createAuthService,
  DEFAULT_GITHUB_CLIENT_ID,
  GITHUB_CLIENT_ID_ENV_VAR,
  type FetchLike,
  type SleepLike,
} from '../../src/services/auth.service.js';
import {
  createGitHubService,
  type OctokitClientLike,
} from '../../src/services/github.service.js';
import type {
  ConnectedAuthMenuAction,
  DisconnectedAuthMenuAction,
  StoredGitHubSession,
} from '../../src/types/index.js';
import { OsbornError } from '../../src/utils/errors.js';

function buildSyntheticToken(suffix = 'TestTokenValue1234567890'): string {
  return ['gho', suffix].join('_');
}

function createInMemoryKeyring(initial?: Record<string, string>): KeyringAdapter & {
  readonly store: Map<string, string>;
} {
  const store = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    store,
    getPassword: vi.fn(async (service: string, account: string) => {
      return store.get(`${service}:${account}`) ?? null;
    }),
    setPassword: vi.fn(async (service: string, account: string, password: string) => {
      store.set(`${service}:${account}`, password);
    }),
    deletePassword: vi.fn(async (service: string, account: string) => {
      return store.delete(`${service}:${account}`);
    }),
  };
}

function createMockOctokitFactory(handler: () => Promise<unknown>): (token: string) => OctokitClientLike {
  return () => ({
    rest: {
      users: {
        getAuthenticated: vi.fn(handler as OctokitClientLike['rest']['users']['getAuthenticated']),
      },
    },
  });
}

function createInstantSleep(recordedIntervals?: number[]): SleepLike {
  return async (ms: number, signal?: AbortSignal) => {
    if (signal?.aborted) {
      throw new OsbornError("Authentification annulée par l'utilisateur.", 'AUTH_CANCELLED');
    }
    recordedIntervals?.push(ms / 1000);
  };
}

function createJsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe('GitHubAuthService & GitHubService (12 required scenarios)', () => {
  it('1. detects when no user is authenticated', async () => {
    const keyring = createInMemoryKeyring();
    const authService = createAuthService({
      clientId: 'osborn-test-client-id',
      credentialManager: createCredentialManager({ adapter: keyring }),
      githubService: createGitHubService({
        octokitFactory: createMockOctokitFactory(async () => {
          throw new Error('Should not be called without stored session');
        }),
      }),
    });

    expect(await authService.isAuthenticated()).toBe(false);
    const status = await authService.getAuthStatus();
    expect(status.authenticated).toBe(false);
    expect(status.user).toBeUndefined();
    expect(await authService.getCurrentUser()).toBeNull();
  }, 5000);

  it('2. recognizes an already authenticated user and returns profile + scopes', async () => {
    const token = buildSyntheticToken('AlreadyConnected999999');
    const session: StoredGitHubSession = {
      token,
      tokenType: 'bearer',
      scopes: ['read:user', 'repo'],
      authenticatedAt: '2026-12-11T09:00:00.000Z',
    };
    const keyring = createInMemoryKeyring({
      'osborn:github-oauth-session': JSON.stringify(session),
    });

    const githubService = createGitHubService({
      octokitFactory: createMockOctokitFactory(async () => ({
        data: {
          id: 42,
          login: 'octocat',
          name: 'The Octocat',
          avatar_url: 'https://avatars.githubusercontent.com/u/42',
          html_url: 'https://github.com/octocat',
        },
        headers: {
          'x-oauth-scopes': 'repo, read:user',
        },
      })),
    });

    const authService = createAuthService({
      clientId: 'osborn-test-client-id',
      credentialManager: createCredentialManager({ adapter: keyring }),
      githubService,
    });

    expect(await authService.isAuthenticated()).toBe(true);
    const status = await authService.getAuthStatus();
    expect(status.authenticated).toBe(true);
    expect(status.user?.login).toBe('octocat');
    expect(status.user?.name).toBe('The Octocat');
    expect(status.user?.avatarUrl).toBe('https://avatars.githubusercontent.com/u/42');
    expect(status.permissions?.hasRequiredScopes).toBe(true);
    expect(status.needsReauthorization).toBe(false);
  }, 5000);

  it('3. completes OAuth Device Flow authentication and stores session securely', async () => {
    const token = buildSyntheticToken('FreshDeviceFlowToken123');
    const keyring = createInMemoryKeyring();

    const fetchMock: FetchLike = vi.fn(async (url) => {
      if (String(url).includes('/login/device/code')) {
        return createJsonResponse({
          device_code: 'dev_code_123',
          user_code: 'WDJB-MJHT',
          verification_uri: 'https://github.com/login/device',
          expires_in: 900,
          interval: 5,
        });
      }
      return createJsonResponse({
        access_token: token,
        token_type: 'bearer',
        scope: 'read:user repo',
      });
    });

    const githubService = createGitHubService({
      octokitFactory: createMockOctokitFactory(async () => ({
        data: {
          id: 7,
          login: 'dev-user',
          name: 'Dev User',
          avatar_url: 'https://avatars.githubusercontent.com/u/7',
          html_url: 'https://github.com/dev-user',
        },
        headers: {
          'x-oauth-scopes': 'read:user, repo',
        },
      })),
    });

    const authService = createAuthService({
      clientId: 'osborn-test-client-id',
      credentialManager: createCredentialManager({ adapter: keyring }),
      githubService,
      fetchFn: fetchMock,
      sleepFn: createInstantSleep(),
    });

    const onDeviceCode = vi.fn();
    const result = await authService.authenticate({ onDeviceCode });

    expect(onDeviceCode).toHaveBeenCalledWith(
      expect.objectContaining({
        userCode: 'WDJB-MJHT',
        verificationUri: 'https://github.com/login/device',
      }),
    );
    expect(result.user.login).toBe('dev-user');
    expect(result.permissions.hasRequiredScopes).toBe(true);
    expect(keyring.setPassword).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).not.toContain(token);
  }, 5000);

  it('4. handles authorization_pending and slow_down by increasing poll interval', async () => {
    const token = buildSyntheticToken('DelayedApprovalToken456');
    const keyring = createInMemoryKeyring();
    const intervals: number[] = [];
    const pollStates: string[] = [];
    let pollCall = 0;

    const fetchMock: FetchLike = vi.fn(async (url) => {
      if (String(url).includes('/login/device/code')) {
        return createJsonResponse({
          device_code: 'dev_code_pending',
          user_code: 'ABCD-1234',
          verification_uri: 'https://github.com/login/device',
          expires_in: 900,
          interval: 5,
        });
      }
      pollCall += 1;
      if (pollCall === 1) {
        return createJsonResponse({ error: 'authorization_pending' });
      }
      if (pollCall === 2) {
        return createJsonResponse({ error: 'slow_down', interval: 10 });
      }
      return createJsonResponse({
        access_token: token,
        token_type: 'bearer',
        scope: 'read:user repo',
      });
    });

    const authService = createAuthService({
      clientId: 'osborn-test-client-id',
      credentialManager: createCredentialManager({ adapter: keyring }),
      githubService: createGitHubService({
        octokitFactory: createMockOctokitFactory(async () => ({
          data: { id: 1, login: 'alice', name: 'Alice' },
          headers: { 'x-oauth-scopes': 'read:user, repo' },
        })),
      }),
      fetchFn: fetchMock,
      sleepFn: createInstantSleep(intervals),
    });

    const result = await authService.authenticate({
      onPollStatus: (state) => pollStates.push(state),
    });

    expect(result.user.login).toBe('alice');
    expect(pollStates).toEqual(['pending', 'slow_down']);
    expect(intervals).toEqual([5, 5, 10]);
  }, 5000);

  it('5. fails cleanly when the device code expires', async () => {
    const keyring = createInMemoryKeyring();
    const fetchMock: FetchLike = vi.fn(async (url) => {
      if (String(url).includes('/login/device/code')) {
        return createJsonResponse({
          device_code: 'dev_code_exp',
          user_code: 'EXP0-0000',
          verification_uri: 'https://github.com/login/device',
          expires_in: 60,
          interval: 5,
        });
      }
      return createJsonResponse({ error: 'expired_token' });
    });

    const authService = createAuthService({
      clientId: 'osborn-test-client-id',
      credentialManager: createCredentialManager({ adapter: keyring }),
      fetchFn: fetchMock,
      sleepFn: createInstantSleep(),
    });

    await expect(authService.authenticate()).rejects.toMatchObject({
      name: 'OsbornError',
      code: 'AUTH_EXPIRED_TOKEN',
    });
    expect(keyring.setPassword).not.toHaveBeenCalled();
  }, 5000);

  it('6. fails cleanly when user denies authorization on GitHub', async () => {
    const keyring = createInMemoryKeyring();
    const fetchMock: FetchLike = vi.fn(async (url) => {
      if (String(url).includes('/login/device/code')) {
        return createJsonResponse({
          device_code: 'dev_code_denied',
          user_code: 'DENY-0000',
          verification_uri: 'https://github.com/login/device',
          expires_in: 300,
          interval: 5,
        });
      }
      return createJsonResponse({ error: 'access_denied' });
    });

    const authService = createAuthService({
      clientId: 'osborn-test-client-id',
      credentialManager: createCredentialManager({ adapter: keyring }),
      fetchFn: fetchMock,
      sleepFn: createInstantSleep(),
    });

    await expect(authService.authenticate()).rejects.toMatchObject({
      name: 'OsbornError',
      code: 'AUTH_ACCESS_DENIED',
    });
    expect(keyring.setPassword).not.toHaveBeenCalled();
  }, 5000);

  it('7. handles network errors cleanly without leaking raw internals', async () => {
    const authService = createAuthService({
      clientId: 'osborn-test-client-id',
      credentialManager: createCredentialManager({ adapter: createInMemoryKeyring() }),
      fetchFn: vi.fn(async () => {
        throw new Error('ECONNREFUSED github.com');
      }),
      sleepFn: createInstantSleep(),
    });

    await expect(authService.requestDeviceCode()).rejects.toMatchObject({
      name: 'OsbornError',
      code: 'AUTH_NETWORK_ERROR',
    });
  }, 5000);

  it('8. handles invalid/revoked token (401) and clears stored invalid session', async () => {
    const token = buildSyntheticToken('RevokedInvalidToken789');
    const keyring = createInMemoryKeyring({
      'osborn:github-oauth-session': JSON.stringify({
        token,
        tokenType: 'bearer',
        scopes: ['read:user', 'repo'],
        authenticatedAt: '2026-12-11T09:00:00.000Z',
      }),
    });

    const githubService = createGitHubService({
      octokitFactory: createMockOctokitFactory(async () => {
        const err = Object.assign(new Error(`Bad credentials for ${token}`), { status: 401 });
        throw err;
      }),
    });

    const authService = createAuthService({
      clientId: 'osborn-test-client-id',
      credentialManager: createCredentialManager({ adapter: keyring }),
      githubService,
    });

    const status = await authService.validateSession();
    expect(status.authenticated).toBe(false);
    expect(status.errorCode).toBe('AUTH_INVALID_TOKEN');
    expect(keyring.deletePassword).toHaveBeenCalledTimes(1);
    expect(status.message).not.toContain(token);
  }, 5000);

  it('9. handles GitHub account not found (404)', async () => {
    const token = buildSyntheticToken('NotFoundAccountToken000');
    const githubService = createGitHubService({
      octokitFactory: createMockOctokitFactory(async () => {
        const err = Object.assign(new Error('Not Found'), { status: 404 });
        throw err;
      }),
    });

    const check = await githubService.checkConnection(token);
    expect(check.authenticated).toBe(false);
    expect(check.reachable).toBe(true);
    expect(check.errorCode).toBe('AUTH_USER_NOT_FOUND');
  }, 5000);

  it('10. logs out cleanly and removes credentials after explicit confirmation', async () => {
    const token = buildSyntheticToken('LogoutSessionToken111');
    const keyring = createInMemoryKeyring({
      'osborn:github-oauth-session': JSON.stringify({
        token,
        tokenType: 'bearer',
        scopes: ['read:user', 'repo'],
        authenticatedAt: '2026-12-11T09:00:00.000Z',
      }),
    });

    const authService = createAuthService({
      clientId: 'osborn-test-client-id',
      credentialManager: createCredentialManager({ adapter: keyring }),
      githubService: createGitHubService({
        octokitFactory: createMockOctokitFactory(async () => ({
          data: { id: 9, login: 'bob', name: 'Bob' },
          headers: { 'x-oauth-scopes': 'read:user, repo' },
        })),
      }),
    });

    const connectedQueue: ConnectedAuthMenuAction[] = ['logout'];
    const disconnectedQueue: DisconnectedAuthMenuAction[] = ['back'];
    const ui: AuthFlowUI = {
      showDisconnected: vi.fn(),
      showConnected: vi.fn(),
      showPermissions: vi.fn(),
      showDeviceCode: vi.fn(),
      selectDisconnectedAction: vi.fn(async () => disconnectedQueue.shift() ?? 'back'),
      selectConnectedAction: vi.fn(async () => connectedQueue.shift() ?? 'back'),
      confirmLogout: vi.fn(async () => true),
      createSpinner: () => ({
        start: vi.fn(),
        update: vi.fn(),
        stop: vi.fn(),
        fail: vi.fn(),
      }),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    const exitReason = await runAuthFlow({ authService, ui });

    expect(exitReason).toBe('back');
    expect(ui.confirmLogout).toHaveBeenCalledTimes(1);
    expect(keyring.deletePassword).toHaveBeenCalledTimes(1);
    expect(keyring.store.size).toBe(0);
    expect(ui.showDisconnected).toHaveBeenCalledTimes(1);
  }, 5000);

  it('11. fails safely when OS credential manager is unavailable (no plaintext fallback)', async () => {
    const unavailableAdapter: KeyringAdapter = {
      getPassword: vi.fn(async () => {
        throw new Error('Cannot communicate with D-Bus Secret Service');
      }),
      setPassword: vi.fn(async () => {
        throw new Error('Cannot communicate with D-Bus Secret Service');
      }),
      deletePassword: vi.fn(async () => {
        throw new Error('Cannot communicate with D-Bus Secret Service');
      }),
    };

    const manager = createCredentialManager({ adapter: unavailableAdapter });
    expect(await manager.isAvailable()).toBe(false);

    await expect(
      manager.saveSession({
        token: buildSyntheticToken('NoPlaintextFallback222'),
        tokenType: 'bearer',
        scopes: ['read:user', 'repo'],
        authenticatedAt: '2026-12-11T09:00:00.000Z',
      }),
    ).rejects.toMatchObject({
      name: 'OsbornError',
      code: 'CREDENTIAL_STORE_UNAVAILABLE',
    });
  }, 5000);

  it('12. never leaks tokens in logs, errors, or UI messages and supports cancellation + bounded polling', async () => {
    const secretToken = buildSyntheticToken('UltraSensitiveLeakCheck999');

    const redacted = redactSensitiveData(
      `Authorization: Bearer ${secretToken} failed for access_token=${secretToken}`,
      [secretToken],
    );
    expect(redacted).not.toContain(secretToken);
    expect(redacted).toContain('[REDACTED]');

    // Verify error thrown by failing keyring never contains token
    const failingAdapter: KeyringAdapter = {
      getPassword: async () => null,
      setPassword: async () => {
        throw new Error(`Unexpected write error with ${secretToken}`);
      },
      deletePassword: async () => false,
    };
    const manager = createCredentialManager({ adapter: failingAdapter });

    try {
      await manager.saveSession({
        token: secretToken,
        tokenType: 'bearer',
        scopes: ['read:user'],
        authenticatedAt: '2026-12-11T09:00:00.000Z',
      });
      expect.unreachable('Expected saveSession to throw');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(OsbornError);
      expect((error as OsbornError).message).not.toContain(secretToken);
    }

    // Verify AbortSignal cancels Device Flow polling immediately
    const controller = new AbortController();
    const authService = createAuthService({
      clientId: 'osborn-test-client-id',
      credentialManager: createCredentialManager({ adapter: createInMemoryKeyring() }),
      fetchFn: vi.fn(async () =>
        createJsonResponse({ error: 'authorization_pending' }),
      ),
      sleepFn: createInstantSleep(),
      maxPollAttempts: 3,
    });

    controller.abort();
    await expect(
      authService.pollForAccessToken(
        {
          deviceCode: 'dev_abort',
          userCode: 'ABRT-0000',
          verificationUri: 'https://github.com/login/device',
          expiresIn: 600,
          interval: 5,
        },
        { signal: controller.signal },
      ),
    ).rejects.toMatchObject({
      code: 'AUTH_CANCELLED',
    });

    // Verify polling stops at maxPollAttempts (never infinite)
    await expect(
      authService.pollForAccessToken({
        deviceCode: 'dev_limit',
        userCode: 'LIMT-0000',
        verificationUri: 'https://github.com/login/device',
        expiresIn: 600,
        interval: 5,
      }),
    ).rejects.toMatchObject({
      code: 'AUTH_POLL_LIMIT_REACHED',
    });
  }, 5000);

  it('13. uses the official built-in GitHub OAuth Client ID by default and supports developer env override without any Client Secret', async () => {
    const previousEnvValue = process.env[GITHUB_CLIENT_ID_ENV_VAR];

    try {
      delete process.env[GITHUB_CLIENT_ID_ENV_VAR];

      const capturedBodies: string[] = [];
      const fetchMock: FetchLike = vi.fn(async (url, init) => {
        capturedBodies.push(String(init?.body ?? ''));
        if (String(url).includes('/login/device/code')) {
          return createJsonResponse({
            device_code: 'dev_default_id',
            user_code: 'OSBN-2026',
            verification_uri: 'https://github.com/login/device',
            expires_in: 900,
            interval: 5,
          });
        }
        return createJsonResponse({
          access_token: buildSyntheticToken('DefaultClientIdToken01'),
          token_type: 'bearer',
          scope: 'read:user repo',
        });
      });

      const defaultService = createAuthService({
        credentialManager: createCredentialManager({ adapter: createInMemoryKeyring() }),
        fetchFn: fetchMock,
        sleepFn: createInstantSleep(),
      });

      expect(defaultService.getClientId()).toBe(DEFAULT_GITHUB_CLIENT_ID);
      expect(DEFAULT_GITHUB_CLIENT_ID).toBe('Ov23ctViDDJM30v1EzTN');

      const deviceCode = await defaultService.requestDeviceCode();
      expect(deviceCode.userCode).toBe('OSBN-2026');
      await defaultService.pollForAccessToken(deviceCode);

      expect(capturedBodies).toHaveLength(2);
      for (const body of capturedBodies) {
        expect(body).toContain(`client_id=${DEFAULT_GITHUB_CLIENT_ID}`);
        expect(body).not.toContain('client_secret');
      }

      // Whitespace-only env var falls back to the built-in official Client ID
      process.env[GITHUB_CLIENT_ID_ENV_VAR] = '   ';
      expect(defaultService.getClientId()).toBe(DEFAULT_GITHUB_CLIENT_ID);

      // Non-empty env var overrides the built-in default for developers/tests
      process.env[GITHUB_CLIENT_ID_ENV_VAR] = 'dev-override-client-id';
      expect(defaultService.getClientId()).toBe('dev-override-client-id');

      // Explicit constructor clientId takes precedence over env var
      const explicitService = createAuthService({
        clientId: 'explicit-client-id',
        credentialManager: createCredentialManager({ adapter: createInMemoryKeyring() }),
      });
      expect(explicitService.getClientId()).toBe('explicit-client-id');

      // Explicit empty clientId rejects with AUTH_CLIENT_ID_MISSING without instructing end users to set an env var
      const emptyOverrideService = createAuthService({
        clientId: '',
        credentialManager: createCredentialManager({ adapter: createInMemoryKeyring() }),
      });
      expect(emptyOverrideService.getClientId()).toBeUndefined();
      await expect(emptyOverrideService.requestDeviceCode()).rejects.toMatchObject({
        code: 'AUTH_CLIENT_ID_MISSING',
      });
      try {
        await emptyOverrideService.requestDeviceCode();
        expect.unreachable('Expected AUTH_CLIENT_ID_MISSING');
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(OsbornError);
        expect((error as OsbornError).message).not.toContain(GITHUB_CLIENT_ID_ENV_VAR);
      }
    } finally {
      if (previousEnvValue === undefined) {
        delete process.env[GITHUB_CLIENT_ID_ENV_VAR];
      } else {
        process.env[GITHUB_CLIENT_ID_ENV_VAR] = previousEnvValue;
      }
    }
  }, 5000);
});
