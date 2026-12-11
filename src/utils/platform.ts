import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface PlatformInfo {
  readonly os: NodeJS.Platform;
  readonly arch: string;
  readonly nodeVersion: string;
}

export function getPlatformInfo(): PlatformInfo {
  return {
    os: process.platform,
    arch: process.arch,
    nodeVersion: process.version,
  };
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Opens an HTTP(S) URL in the user's default browser in a cross-platform, injection-safe way.
 */
export async function openUrlInBrowser(
  url: string,
  platform: NodeJS.Platform = process.platform,
): Promise<boolean> {
  if (!isSafeHttpUrl(url)) {
    return false;
  }

  try {
    if (platform === 'win32') {
      await execFileAsync('rundll32.exe', ['url.dll,FileProtocolHandler', url], {
        windowsHide: true,
        timeout: 5000,
      });
      return true;
    }

    if (platform === 'darwin') {
      await execFileAsync('open', [url], { timeout: 5000 });
      return true;
    }

    await execFileAsync('xdg-open', [url], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}
