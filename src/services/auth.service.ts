import {
  createCredentialManager,
  redactSensitiveData,
  type CredentialManager,
} from '../security/credential-manager.js';
import type {
  AuthErrorCode,
  AuthStatus,
  DeviceCodeResponse,
  GitHubPermissionsInfo,
  GitHubUserProfile,
  StoredGitHubSession,
} from '../types/index.js';
import { OsbornError } from '../utils/errors.js';
import {
  createGitHubService,
  evaluateScopeCoverage,
  GITHUB_REQUIRED_SCOPES,
  type GitHubService,
} from './github.service.js';

/**
 * Official public OAuth App Client ID for OSBORN (GitHub Device Flow enabled).
 * Client IDs are public identifiers; no Client Secret is ever bundled or used.
 */
export const DEFAULT_GITHUB_CLIENT_ID = 'Ov23ctViDDJM30v1EzTN';
export const GITHUB_CLIENT_ID_ENV_VAR = 'OSBORN_GITHUB_CLIENT_ID';
export const GITHUB_DEVICE_CODE_URL = 'https://github.com/login/device/code';
export const GITHUB_ACCESS_TOKEN_URL = 'https://github.com/login/oauth/access_token';

const DEFAULT_MAX_POLL_ATTEMPTS = 120;
const SLOW_DOWN_INCREMENT_SECONDS = 5;

export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<{
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
}>;

export type SleepLike = (ms: number, signal?: AbortSignal) => Promise<void>;

export interface AuthServiceOptions {
  readonly clientId?: string;
  readonly scopes?: readonly string[];
  readonly credentialManager?: CredentialManager;
  readonly githubService?: GitHubService;
  readonly fetchFn?: FetchLike;
  readonly sleepFn?: SleepLike;
  readonly nowFn?: () => number;
  readonly maxPollAttempts?: number;
}

export interface AuthenticateCallbacks {
  readonly scopes?: readonly string[];
  readonly signal?: AbortSignal;
  readonly onDeviceCode?: (code: DeviceCodeResponse) => void;
  readonly onPollStatus?: (status: 'pending' | 'slow_down', intervalSeconds: number) => void;
}

export interface AuthService {
  readonly name: 'auth';
  getClientId(): string | undefined;
  isAuthenticated(): Promise<boolean>;
  getAuthStatus(): Promise<AuthStatus>;
  requestDeviceCode(options?: {
    readonly scopes?: readonly string[];
    readonly signal?: AbortSignal;
  }): Promise<DeviceCodeResponse>;
  pollForAccessToken(
    deviceCode: DeviceCodeResponse,
    options?: {
      readonly signal?: AbortSignal;
      readonly onStatus?: (status: 'pending' | 'slow_down', intervalSeconds: number) => void;
    },
  ): Promise<StoredGitHubSession>;
  authenticate(options?: AuthenticateCallbacks): Promise<{
    readonly user: GitHubUserProfile;
    readonly permissions: GitHubPermissionsInfo;
  }>;
  validateSession(): Promise<AuthStatus>;
  getCurrentUser(): Promise<GitHubUserProfile | null>;
  logout(): Promise<{ readonly removed: boolean }>;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(
      new OsbornError("Authentification annulée par l'utilisateur.", 'AUTH_CANCELLED'),
    );
  }

  return new Promise((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(
        new OsbornError("Authentification annulée par l'utilisateur.", 'AUTH_CANCELLED'),
      );
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function parseScopeString(scopeValue: unknown): string[] {
  if (typeof scopeValue !== 'string' || scopeValue.trim().length === 0) {
    return [];
  }
  return [
    ...new Set(
      scopeValue
        .split(/[,\s]+/)
        .map((scope) => scope.trim())
        .filter((scope) => scope.length > 0),
    ),
  ];
}

function isAbortError(error: unknown): boolean {
  if (error instanceof OsbornError && error.code === 'AUTH_CANCELLED') {
    return true;
  }
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.message.toLowerCase().includes('aborted'))
  );
}

export class GitHubAuthService implements AuthService {
  public readonly name = 'auth' as const;

  private readonly configuredClientId?: string;
  private readonly scopes: readonly string[];
  private readonly credentialManager: CredentialManager;
  private readonly githubService: GitHubService;
  private readonly fetchFn: FetchLike;
  private readonly sleepFn: SleepLike;
  private readonly nowFn: () => number;
  private readonly maxPollAttempts: number;

  public constructor(options: AuthServiceOptions = {}) {
    this.configuredClientId = options.clientId;
    this.scopes = options.scopes ?? GITHUB_REQUIRED_SCOPES;
    this.credentialManager = options.credentialManager ?? createCredentialManager();
    this.githubService = options.githubService ?? createGitHubService({
      requiredScopes: this.scopes,
    });
    this.fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
    this.sleepFn = options.sleepFn ?? defaultSleep;
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.maxPollAttempts = Math.max(1, options.maxPollAttempts ?? DEFAULT_MAX_POLL_ATTEMPTS);
  }

  public getClientId(): string | undefined {
    if (this.configuredClientId !== undefined) {
      const configured = this.configuredClientId.trim();
      return configured.length > 0 ? configured : undefined;
    }

    const envOverride = process.env[GITHUB_CLIENT_ID_ENV_VAR]?.trim();
    if (envOverride && envOverride.length > 0) {
      return envOverride;
    }

    const fallback = DEFAULT_GITHUB_CLIENT_ID.trim();
    return fallback.length > 0 ? fallback : undefined;
  }

  private requireClientId(): string {
    const clientId = this.getClientId();
    if (!clientId) {
      throw new OsbornError(
        "Aucun Client ID OAuth GitHub valide n'est disponible pour démarrer l'authentification.",
        'AUTH_CLIENT_ID_MISSING',
      );
    }
    return clientId;
  }

  public async requestDeviceCode(options?: {
    readonly scopes?: readonly string[];
    readonly signal?: AbortSignal;
  }): Promise<DeviceCodeResponse> {
    if (options?.signal?.aborted) {
      throw new OsbornError(
        "Authentification annulée par l'utilisateur.",
        'AUTH_CANCELLED',
      );
    }

    const clientId = this.requireClientId();
    const requestedScopes = options?.scopes ?? this.scopes;
    const body = new URLSearchParams({
      client_id: clientId,
      scope: requestedScopes.join(' '),
    });

    let response: Awaited<ReturnType<FetchLike>>;
    try {
      response = await this.fetchFn(GITHUB_DEVICE_CODE_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'osborn-cli/0.1.1',
        },
        body: body.toString(),
        signal: options?.signal,
      });
    } catch (error: unknown) {
      if (isAbortError(error)) {
        throw new OsbornError(
          "Authentification annulée par l'utilisateur.",
          'AUTH_CANCELLED',
        );
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new OsbornError(
        `Erreur réseau lors de la demande de code GitHub : ${redactSensitiveData(message)}`,
        'AUTH_NETWORK_ERROR',
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new OsbornError(
        'Réponse invalide reçue de GitHub lors de la demande de code.',
        'AUTH_NETWORK_ERROR',
      );
    }

    const record =
      typeof payload === 'object' && payload !== null
        ? (payload as Record<string, unknown>)
        : {};

    if (!response.ok || typeof record['error'] === 'string') {
      const description =
        typeof record['error_description'] === 'string'
          ? record['error_description']
          : typeof record['error'] === 'string'
            ? record['error']
            : `HTTP ${response.status}`;
      throw new OsbornError(
        `Impossible d'obtenir un code d'autorisation GitHub : ${redactSensitiveData(description)}`,
        'AUTH_NETWORK_ERROR',
      );
    }

    const deviceCode = record['device_code'];
    const userCode = record['user_code'];
    const verificationUri = record['verification_uri'];
    const expiresIn = record['expires_in'];
    const interval = record['interval'];

    if (
      typeof deviceCode !== 'string' ||
      typeof userCode !== 'string' ||
      typeof verificationUri !== 'string' ||
      typeof expiresIn !== 'number'
    ) {
      throw new OsbornError(
        'Réponse Device Flow incomplète reçue de GitHub.',
        'AUTH_NETWORK_ERROR',
      );
    }

    return {
      deviceCode,
      userCode,
      verificationUri,
      expiresIn,
      interval: typeof interval === 'number' && interval > 0 ? interval : 5,
    };
  }

  public async pollForAccessToken(
    deviceCode: DeviceCodeResponse,
    options?: {
      readonly signal?: AbortSignal;
      readonly onStatus?: (status: 'pending' | 'slow_down', intervalSeconds: number) => void;
    },
  ): Promise<StoredGitHubSession> {
    const clientId = this.requireClientId();
    const expiresAt = this.nowFn() + deviceCode.expiresIn * 1000;
    let intervalSeconds = Math.max(1, deviceCode.interval);
    let attempts = 0;

    while (attempts < this.maxPollAttempts) {
      if (options?.signal?.aborted) {
        throw new OsbornError(
          "Authentification annulée par l'utilisateur.",
          'AUTH_CANCELLED',
        );
      }

      if (this.nowFn() >= expiresAt) {
        throw new OsbornError(
          "Le code d'autorisation GitHub a expiré. Relancez la connexion pour obtenir un nouveau code.",
          'AUTH_EXPIRED_TOKEN',
        );
      }

      await this.sleepFn(intervalSeconds * 1000, options?.signal);

      if (options?.signal?.aborted) {
        throw new OsbornError(
          "Authentification annulée par l'utilisateur.",
          'AUTH_CANCELLED',
        );
      }

      if (this.nowFn() >= expiresAt) {
        throw new OsbornError(
          "Le code d'autorisation GitHub a expiré. Relancez la connexion pour obtenir un nouveau code.",
          'AUTH_EXPIRED_TOKEN',
        );
      }

      attempts += 1;

      const body = new URLSearchParams({
        client_id: clientId,
        device_code: deviceCode.deviceCode,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      });

      let response: Awaited<ReturnType<FetchLike>>;
      try {
        response = await this.fetchFn(GITHUB_ACCESS_TOKEN_URL, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'osborn-cli/0.1.1',
          },
          body: body.toString(),
          signal: options?.signal,
        });
      } catch (error: unknown) {
        if (isAbortError(error)) {
          throw new OsbornError(
            "Authentification annulée par l'utilisateur.",
            'AUTH_CANCELLED',
          );
        }
        const message = error instanceof Error ? error.message : String(error);
        throw new OsbornError(
          `Erreur réseau pendant la vérification de l'autorisation GitHub : ${redactSensitiveData(message)}`,
          'AUTH_NETWORK_ERROR',
        );
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new OsbornError(
          "Réponse invalide reçue de GitHub pendant l'attente d'autorisation.",
          'AUTH_NETWORK_ERROR',
        );
      }

      const record =
        typeof payload === 'object' && payload !== null
          ? (payload as Record<string, unknown>)
          : {};

      const accessToken = record['access_token'];
      if (typeof accessToken === 'string' && accessToken.trim().length > 0) {
        const tokenType =
          typeof record['token_type'] === 'string' && record['token_type'].trim().length > 0
            ? record['token_type'].trim()
            : 'bearer';

        return {
          token: accessToken.trim(),
          tokenType,
          scopes: parseScopeString(record['scope']),
          authenticatedAt: new Date(this.nowFn()).toISOString(),
        };
      }

      const errorCode = typeof record['error'] === 'string' ? record['error'] : '';

      if (errorCode === 'authorization_pending') {
        options?.onStatus?.('pending', intervalSeconds);
        continue;
      }

      if (errorCode === 'slow_down') {
        const serverInterval =
          typeof record['interval'] === 'number' && record['interval'] > 0
            ? record['interval']
            : intervalSeconds + SLOW_DOWN_INCREMENT_SECONDS;
        intervalSeconds = Math.max(
          intervalSeconds + SLOW_DOWN_INCREMENT_SECONDS,
          serverInterval,
        );
        options?.onStatus?.('slow_down', intervalSeconds);
        continue;
      }

      if (errorCode === 'expired_token') {
        throw new OsbornError(
          "Le code d'autorisation GitHub a expiré. Relancez la connexion pour obtenir un nouveau code.",
          'AUTH_EXPIRED_TOKEN',
        );
      }

      if (errorCode === 'access_denied') {
        throw new OsbornError(
          "Autorisation refusée sur GitHub. Aucun identifiant n'a été enregistré.",
          'AUTH_ACCESS_DENIED',
        );
      }

      if (errorCode === 'incorrect_client_credentials' || errorCode === 'incorrect_device_code') {
        throw new OsbornError(
          "Configuration OAuth GitHub invalide ou code d'autorisation rejeté.",
          'AUTH_INVALID_TOKEN',
        );
      }

      const description =
        typeof record['error_description'] === 'string'
          ? record['error_description']
          : errorCode || `HTTP ${response.status}`;

      throw new OsbornError(
        `Échec de l'authentification GitHub : ${redactSensitiveData(description)}`,
        'AUTH_NETWORK_ERROR',
      );
    }

    throw new OsbornError(
      "Nombre maximal de vérifications atteint sans réponse d'autorisation GitHub.",
      'AUTH_POLL_LIMIT_REACHED',
    );
  }

  public async authenticate(options?: AuthenticateCallbacks): Promise<{
    readonly user: GitHubUserProfile;
    readonly permissions: GitHubPermissionsInfo;
  }> {
    const requestedScopes = options?.scopes ?? this.scopes;
    const deviceCode = await this.requestDeviceCode({
      scopes: requestedScopes,
      signal: options?.signal,
    });

    options?.onDeviceCode?.(deviceCode);

    const session = await this.pollForAccessToken(deviceCode, {
      signal: options?.signal,
      onStatus: options?.onPollStatus,
    });

    const profile = await this.githubService.getAuthenticatedProfile(session.token);

    const effectiveScopes =
      profile.permissions.grantedScopes.length > 0
        ? profile.permissions.grantedScopes
        : session.scopes;

    const permissions = evaluateScopeCoverage(effectiveScopes, requestedScopes);

    await this.credentialManager.saveSession({
      ...session,
      scopes: effectiveScopes,
    });

    return {
      user: profile.user,
      permissions,
    };
  }

  public async validateSession(): Promise<AuthStatus> {
    let session: StoredGitHubSession | null;
    try {
      session = await this.credentialManager.getSession();
    } catch (error: unknown) {
      const code =
        error instanceof OsbornError
          ? (error.code as AuthErrorCode)
          : 'CREDENTIAL_STORE_ERROR';
      const message =
        error instanceof Error
          ? redactSensitiveData(error.message)
          : "Impossible d'accéder au gestionnaire sécurisé.";
      return {
        authenticated: false,
        errorCode: code,
        message,
      };
    }

    if (!session) {
      return {
        authenticated: false,
        message: "Vous n'êtes pas encore connecté.",
      };
    }

    try {
      const { user, permissions } = await this.githubService.getAuthenticatedProfile(
        session.token,
      );

      const effectiveScopes =
        permissions.grantedScopes.length > 0 ? permissions.grantedScopes : session.scopes;
      const evaluatedPermissions = evaluateScopeCoverage(effectiveScopes, this.scopes);

      return {
        authenticated: true,
        user,
        permissions: evaluatedPermissions,
        needsReauthorization: !evaluatedPermissions.hasRequiredScopes,
        message: evaluatedPermissions.hasRequiredScopes
          ? 'Session GitHub active et valide.'
          : 'Session active, mais certaines autorisations recommandées manquent.',
      };
    } catch (error: unknown) {
      if (error instanceof OsbornError) {
        if (error.code === 'AUTH_INVALID_TOKEN') {
          try {
            await this.credentialManager.deleteSession();
          } catch {
            // Keep clean invalid-token response even if cleanup fails.
          }
        }

        return {
          authenticated: false,
          errorCode: error.code as AuthErrorCode,
          message: redactSensitiveData(error.message, [session.token]),
        };
      }

      return {
        authenticated: false,
        errorCode: 'AUTH_NETWORK_ERROR',
        message: redactSensitiveData(
          error instanceof Error ? error.message : String(error),
          [session.token],
        ),
      };
    }
  }

  public async isAuthenticated(): Promise<boolean> {
    const status = await this.validateSession();
    return status.authenticated;
  }

  public async getAuthStatus(): Promise<AuthStatus> {
    return this.validateSession();
  }

  public async getCurrentUser(): Promise<GitHubUserProfile | null> {
    const status = await this.validateSession();
    return status.authenticated ? (status.user ?? null) : null;
  }

  public async logout(): Promise<{ readonly removed: boolean }> {
    const removed = await this.credentialManager.deleteSession();
    return { removed };
  }
}

export function createAuthService(options?: AuthServiceOptions): AuthService {
  return new GitHubAuthService(options);
}
