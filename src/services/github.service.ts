import { Octokit } from '@octokit/rest';

import { redactSensitiveData } from '../security/credential-manager.js';
import { validateRepositoryName } from '../security/validation.js';
import type {
  CreatedGitHubRepository,
  GitHubConnectionCheck,
  GitHubPermissionsInfo,
  GitHubUserProfile,
  RepositoryConfig,
} from '../types/index.js';
import { OsbornError } from '../utils/errors.js';

export const GITHUB_REQUIRED_SCOPES = ['read:user', 'repo'] as const;

export const GITHUB_SCOPE_DESCRIPTIONS: Readonly<Record<string, string>> = {
  'read:user':
    'Identifier votre compte et consulter les informations publiques de votre profil.',
  repo: 'Créer des dépôts personnels publics ou privés et y publier vos projets.',
};

export interface OctokitUserResponse {
  readonly data: {
    readonly id: number;
    readonly login: string;
    readonly name?: string | null;
    readonly avatar_url?: string | null;
    readonly html_url?: string;
  };
  readonly headers: Readonly<Record<string, string | number | undefined>>;
}

export interface OctokitRepoResponse {
  readonly data: {
    readonly id: number;
    readonly name: string;
    readonly full_name: string;
    readonly private: boolean;
    readonly html_url: string;
    readonly clone_url: string;
    readonly default_branch?: string;
    readonly owner?: {
      readonly login?: string;
    } | null;
  };
}

export interface OctokitClientLike {
  readonly rest: {
    readonly users: {
      getAuthenticated(): Promise<OctokitUserResponse>;
    };
    readonly repos?: {
      get(params: { readonly owner: string; readonly repo: string }): Promise<OctokitRepoResponse>;
      createForAuthenticatedUser(params: {
        readonly name: string;
        readonly description?: string;
        readonly private: boolean;
        readonly auto_init: boolean;
      }): Promise<OctokitRepoResponse>;
    };
  };
}

export interface GitHubServiceOptions {
  readonly requiredScopes?: readonly string[];
  readonly octokitFactory?: (token: string) => OctokitClientLike;
  readonly userAgent?: string;
}

export interface GitHubService {
  readonly name: 'github';
  checkConnection(token: string): Promise<GitHubConnectionCheck>;
  getAuthenticatedProfile(
    token: string,
  ): Promise<{
    readonly user: GitHubUserProfile;
    readonly permissions: GitHubPermissionsInfo;
  }>;
  getUsername(token: string): Promise<string>;
  getPublicName(token: string): Promise<string | null>;
  getAvatarUrl(token: string): Promise<string | null>;
  getPermissions(token: string): Promise<GitHubPermissionsInfo>;
  repositoryExists(token: string, owner: string, repoName: string): Promise<boolean>;
  createPersonalRepository(
    token: string,
    config: RepositoryConfig,
  ): Promise<CreatedGitHubRepository>;
}

export function parseScopesHeader(headerValue: string | number | undefined): string[] {
  if (typeof headerValue !== 'string' || headerValue.trim().length === 0) {
    return [];
  }

  return [
    ...new Set(
      headerValue
        .split(/[,\s]+/)
        .map((scope) => scope.trim())
        .filter((scope) => scope.length > 0),
    ),
  ];
}

export function evaluateScopeCoverage(
  grantedScopes: readonly string[],
  requiredScopes: readonly string[] = GITHUB_REQUIRED_SCOPES,
): GitHubPermissionsInfo {
  const grantedSet = new Set(grantedScopes);

  const missingScopes = requiredScopes.filter((required) => {
    if (grantedSet.has(required)) {
      return false;
    }
    // `user` scope implies `read:user` on GitHub OAuth Apps.
    if (required === 'read:user' && grantedSet.has('user')) {
      return false;
    }
    return true;
  });

  return {
    grantedScopes: [...grantedSet].sort((a, b) => a.localeCompare(b)),
    requiredScopes: [...requiredScopes],
    missingScopes,
    hasRequiredScopes: missingScopes.length === 0,
  };
}

function extractHttpStatus(error: unknown): number | null {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === 'number') {
      return status;
    }
  }
  return null;
}

function mapGitHubApiError(error: unknown, token: string): OsbornError {
  if (error instanceof OsbornError) {
    return error;
  }

  const status = extractHttpStatus(error);
  const rawMessage = error instanceof Error ? error.message : String(error);
  const safeMessage = redactSensitiveData(rawMessage, [token]);

  if (status === 401) {
    return new OsbornError(
      'Votre session GitHub est invalide ou a expiré. Veuillez vous reconnecter.',
      'AUTH_INVALID_TOKEN',
    );
  }

  if (status === 403) {
    return new OsbornError(
      'Permissions GitHub insuffisantes ou accès refusé par API GitHub. Une réautorisation peut être nécessaire.',
      'AUTH_INSUFFICIENT_PERMISSIONS',
    );
  }

  if (status === 404) {
    return new OsbornError(
      'Compte GitHub introuvable ou inaccessible avec cette session.',
      'AUTH_USER_NOT_FOUND',
    );
  }

  return new OsbornError(
    `Impossible de contacter l'API GitHub : ${safeMessage}`,
    'AUTH_NETWORK_ERROR',
  );
}

function mapRepositoryCreationError(
  error: unknown,
  token: string,
  repoName: string,
): OsbornError {
  if (error instanceof OsbornError) {
    return error;
  }

  const status = extractHttpStatus(error);
  const rawMessage = error instanceof Error ? error.message : String(error);
  const safeMessage = redactSensitiveData(rawMessage, [token]);
  const lower = safeMessage.toLowerCase();

  if (status === 422) {
    if (lower.includes('already exists') || lower.includes('name already exists')) {
      return new OsbornError(
        `Le dépôt GitHub "${repoName}" existe déjà sur votre compte. OSBORN ne l'écrasera pas.`,
        'REPO_ALREADY_EXISTS',
      );
    }
    return new OsbornError(
      `Nom ou configuration de dépôt refusé par GitHub : ${safeMessage}`,
      'INVALID_REPO_NAME',
    );
  }

  if (status === 401 || status === 403) {
    return mapGitHubApiError(error, token);
  }

  if (
    lower.includes('fetch failed') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('network')
  ) {
    return new OsbornError(
      `Impossible de joindre GitHub (vérifiez votre connexion Internet) : ${safeMessage}`,
      'AUTH_NETWORK_ERROR',
    );
  }

  return new OsbornError(
    `Échec de la création du dépôt GitHub "${repoName}" : ${safeMessage}`,
    'REPO_CREATION_FAILED',
  );
}

export class OctokitGitHubService implements GitHubService {
  public readonly name = 'github' as const;

  private readonly requiredScopes: readonly string[];
  private readonly octokitFactory: (token: string) => OctokitClientLike;

  public constructor(options: GitHubServiceOptions = {}) {
    this.requiredScopes = options.requiredScopes ?? GITHUB_REQUIRED_SCOPES;
    const userAgent = options.userAgent ?? 'osborn-cli/0.1.1';
    this.octokitFactory =
      options.octokitFactory ??
      ((token: string): OctokitClientLike =>
        new Octokit({
          auth: token,
          userAgent,
        }));
  }

  public async getAuthenticatedProfile(token: string): Promise<{
    readonly user: GitHubUserProfile;
    readonly permissions: GitHubPermissionsInfo;
  }> {
    if (!token || token.trim().length === 0) {
      throw new OsbornError(
        'Aucun jeton GitHub disponible pour authentifier la requête.',
        'AUTH_INVALID_TOKEN',
      );
    }

    const octokit = this.octokitFactory(token);

    try {
      const response = await octokit.rest.users.getAuthenticated();
      const data = response.data;

      if (!data || typeof data.login !== 'string' || data.login.trim().length === 0) {
        throw new OsbornError(
          'Compte GitHub introuvable dans la réponse de API.',
          'AUTH_USER_NOT_FOUND',
        );
      }

      const grantedScopes = parseScopesHeader(response.headers['x-oauth-scopes']);
      const permissions = evaluateScopeCoverage(grantedScopes, this.requiredScopes);

      const user: GitHubUserProfile = {
        id: data.id,
        login: data.login,
        name: data.name ?? null,
        avatarUrl: data.avatar_url ?? null,
        profileUrl: data.html_url ?? `https://github.com/${data.login}`,
      };

      return { user, permissions };
    } catch (error: unknown) {
      throw mapGitHubApiError(error, token);
    }
  }

  public async checkConnection(token: string): Promise<GitHubConnectionCheck> {
    try {
      const { user, permissions } = await this.getAuthenticatedProfile(token);
      return {
        reachable: true,
        authenticated: true,
        user,
        permissions,
      };
    } catch (error: unknown) {
      const mapped = mapGitHubApiError(error, token);
      const isNetworkError = mapped.code === 'AUTH_NETWORK_ERROR';
      return {
        reachable: !isNetworkError,
        authenticated: false,
        errorCode: mapped.code as GitHubConnectionCheck['errorCode'],
        error: mapped.message,
      };
    }
  }

  public async getUsername(token: string): Promise<string> {
    const { user } = await this.getAuthenticatedProfile(token);
    return user.login;
  }

  public async getPublicName(token: string): Promise<string | null> {
    const { user } = await this.getAuthenticatedProfile(token);
    return user.name;
  }

  public async getAvatarUrl(token: string): Promise<string | null> {
    const { user } = await this.getAuthenticatedProfile(token);
    return user.avatarUrl;
  }

  public async getPermissions(token: string): Promise<GitHubPermissionsInfo> {
    const { permissions } = await this.getAuthenticatedProfile(token);
    return permissions;
  }

  public async repositoryExists(
    token: string,
    owner: string,
    repoName: string,
  ): Promise<boolean> {
    if (!token || token.trim().length === 0) {
      throw new OsbornError(
        'Aucun jeton GitHub disponible pour vérifier le dépôt.',
        'AUTH_INVALID_TOKEN',
      );
    }

    const octokit = this.octokitFactory(token);
    if (!octokit.rest.repos) {
      throw new OsbornError(
        'Client GitHub repositories indisponible.',
        'REPO_CREATION_FAILED',
      );
    }

    try {
      await octokit.rest.repos.get({ owner, repo: repoName });
      return true;
    } catch (error: unknown) {
      if (extractHttpStatus(error) === 404) {
        return false;
      }
      throw mapGitHubApiError(error, token);
    }
  }

  public async createPersonalRepository(
    token: string,
    config: RepositoryConfig,
  ): Promise<CreatedGitHubRepository> {
    if (!token || token.trim().length === 0) {
      throw new OsbornError(
        'Aucun jeton GitHub disponible pour créer le dépôt.',
        'AUTH_INVALID_TOKEN',
      );
    }

    const nameCheck = validateRepositoryName(config.name);
    if (!nameCheck.valid || !nameCheck.value) {
      throw new OsbornError(
        nameCheck.errors?.[0] ?? 'Nom de dépôt invalide.',
        'INVALID_REPO_NAME',
      );
    }

    const octokit = this.octokitFactory(token);
    if (!octokit.rest.repos) {
      throw new OsbornError(
        'Client GitHub repositories indisponible.',
        'REPO_CREATION_FAILED',
      );
    }

    try {
      const response = await octokit.rest.repos.createForAuthenticatedUser({
        name: nameCheck.value,
        description: config.description.trim() || undefined,
        private: config.visibility === 'private',
        auto_init: false,
      });

      const data = response.data;
      const ownerLogin = data.owner?.login ?? data.full_name.split('/')[0] ?? '';

      return {
        id: data.id,
        name: data.name,
        fullName: data.full_name,
        owner: ownerLogin,
        visibility: data.private ? 'private' : 'public',
        htmlUrl: data.html_url,
        cloneUrl: data.clone_url,
        defaultBranch: data.default_branch ?? 'main',
      };
    } catch (error: unknown) {
      throw mapRepositoryCreationError(error, token, nameCheck.value);
    }
  }
}

export function createGitHubService(options?: GitHubServiceOptions): GitHubService {
  return new OctokitGitHubService(options);
}
