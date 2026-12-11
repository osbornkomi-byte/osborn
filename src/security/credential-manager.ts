import { AsyncEntry } from '@napi-rs/keyring';
import { z } from 'zod';

import type { StoredGitHubSession } from '../types/index.js';
import { OsbornError } from '../utils/errors.js';

export const DEFAULT_CREDENTIAL_NAMESPACE = 'osborn';
export const GITHUB_SESSION_ACCOUNT = 'github-oauth-session';

const StoredGitHubSessionSchema = z.object({
  token: z.string().min(1),
  tokenType: z.string().min(1),
  scopes: z.array(z.string()),
  authenticatedAt: z.string().min(1),
});

export interface KeyringAdapter {
  getPassword(service: string, account: string): Promise<string | null>;
  setPassword(service: string, account: string, password: string): Promise<void>;
  deletePassword(service: string, account: string): Promise<boolean>;
}

export interface CredentialManager {
  readonly namespace: string;
  saveSession(session: StoredGitHubSession): Promise<void>;
  getSession(): Promise<StoredGitHubSession | null>;
  deleteSession(): Promise<boolean>;
  isAvailable(): Promise<boolean>;
}

export interface CredentialManagerOptions {
  readonly namespace?: string;
  readonly account?: string;
  readonly adapter?: KeyringAdapter;
}

const TOKEN_PATTERNS: readonly RegExp[] = [
  /\bgh[pousr]_[A-Za-z0-9_]{10,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{10,}\b/g,
  /\bBearer\s+[A-Za-z0-9._-]{10,}\b/gi,
  /\btoken\s+[A-Za-z0-9._-]{10,}\b/gi,
  /access_token=[^&\s"']+/gi,
];

/**
 * Redacts potential tokens and explicit secrets from error or log messages.
 */
export function redactSensitiveData(
  input: string,
  explicitSecrets: readonly string[] = [],
): string {
  let sanitized = input;

  for (const secret of explicitSecrets) {
    if (secret && secret.length >= 4) {
      sanitized = sanitized.split(secret).join('[REDACTED]');
    }
  }

  for (const pattern of TOKEN_PATTERNS) {
    sanitized = sanitized.replace(pattern, '[REDACTED]');
  }

  return sanitized;
}

function isUnavailableKeyringError(error: unknown): boolean {
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();

  const unavailableHints = [
    'no storage',
    'no keyring',
    'secret service',
    'dbus',
    'd-bus',
    'keychain',
    'unavailable',
    'platform failure',
    'cannot communicate',
    'no such interface',
    'locked',
    'access denied',
    'not supported',
    'failed to load native binding',
  ];

  return unavailableHints.some((hint) => message.includes(hint));
}

function buildUnavailableStoreError(): OsbornError {
  return new OsbornError(
    "Le gestionnaire d'identifiants sécurisé du système d'exploitation est indisponible. " +
      "Par sécurité, OSBORN n'enregistre jamais votre jeton GitHub en clair dans un fichier. " +
      'Vérifiez que Windows Credential Manager, macOS Keychain ou le service de trousseau Linux (Secret Service / gnome-keyring) est actif et déverrouillé.',
    'CREDENTIAL_STORE_UNAVAILABLE',
  );
}

export class NativeKeyringAdapter implements KeyringAdapter {
  public async getPassword(service: string, account: string): Promise<string | null> {
    const entry = new AsyncEntry(service, account);
    return entry.getPassword();
  }

  public async setPassword(
    service: string,
    account: string,
    password: string,
  ): Promise<void> {
    const entry = new AsyncEntry(service, account);
    await entry.setPassword(password);
  }

  public async deletePassword(service: string, account: string): Promise<boolean> {
    const entry = new AsyncEntry(service, account);
    return entry.deleteCredential();
  }
}

export class OsCredentialManager implements CredentialManager {
  public readonly namespace: string;
  private readonly account: string;
  private readonly adapter: KeyringAdapter;

  public constructor(options: CredentialManagerOptions = {}) {
    this.namespace = options.namespace ?? DEFAULT_CREDENTIAL_NAMESPACE;
    this.account = options.account ?? GITHUB_SESSION_ACCOUNT;
    this.adapter = options.adapter ?? new NativeKeyringAdapter();
  }

  public async isAvailable(): Promise<boolean> {
    try {
      await this.adapter.getPassword(this.namespace, this.account);
      return true;
    } catch {
      return false;
    }
  }

  public async saveSession(session: StoredGitHubSession): Promise<void> {
    const validated = StoredGitHubSessionSchema.parse(session);
    const payload = JSON.stringify(validated);

    try {
      await this.adapter.setPassword(this.namespace, this.account, payload);
    } catch (error: unknown) {
      if (isUnavailableKeyringError(error)) {
        throw buildUnavailableStoreError();
      }
      const rawMessage = error instanceof Error ? error.message : String(error);
      throw new OsbornError(
        `Impossible d'enregistrer la session dans le gestionnaire sécurisé : ${redactSensitiveData(rawMessage, [session.token])}`,
        'CREDENTIAL_STORE_ERROR',
      );
    }
  }

  public async getSession(): Promise<StoredGitHubSession | null> {
    let rawPayload: string | null;

    try {
      rawPayload = await this.adapter.getPassword(this.namespace, this.account);
    } catch (error: unknown) {
      if (isUnavailableKeyringError(error)) {
        throw buildUnavailableStoreError();
      }
      const rawMessage = error instanceof Error ? error.message : String(error);
      throw new OsbornError(
        `Impossible de lire la session dans le gestionnaire sécurisé : ${redactSensitiveData(rawMessage)}`,
        'CREDENTIAL_STORE_ERROR',
      );
    }

    if (!rawPayload) {
      return null;
    }

    try {
      const parsed: unknown = JSON.parse(rawPayload);
      const validated = StoredGitHubSessionSchema.safeParse(parsed);
      if (!validated.success) {
        return null;
      }
      return validated.data;
    } catch {
      return null;
    }
  }

  public async deleteSession(): Promise<boolean> {
    try {
      return await this.adapter.deletePassword(this.namespace, this.account);
    } catch (error: unknown) {
      if (isUnavailableKeyringError(error)) {
        throw buildUnavailableStoreError();
      }
      const rawMessage = error instanceof Error ? error.message : String(error);
      throw new OsbornError(
        `Impossible de supprimer la session du gestionnaire sécurisé : ${redactSensitiveData(rawMessage)}`,
        'CREDENTIAL_STORE_ERROR',
      );
    }
  }
}

export function createCredentialManager(
  options?: CredentialManagerOptions,
): CredentialManager {
  return new OsCredentialManager(options);
}
