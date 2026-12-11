import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { createFrameworkDetector } from '../../src/detectors/framework.detector.js';
import {
  createGitDetector,
  parseRemoteInfo,
  sanitizeRemoteUrl,
} from '../../src/detectors/git.detector.js';
import { createProjectDetector } from '../../src/detectors/project.detector.js';
import { createSecretsDetector } from '../../src/detectors/secrets.detector.js';

const FIXTURES_DIR = resolve(process.cwd(), 'tests/fixtures');
const tempDirs: string[] = [];

async function createTempDir(prefix = 'osborn-unit-'): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('ProjectDetector', () => {
  const detector = createProjectDetector();

  it('identifies a React + Vite project fixture accurately', async () => {
    const result = await detector.detect(join(FIXTURES_DIR, 'react-vite'));

    expect(result.accessible).toBe(true);
    expect(result.name).toBe('fixture-react-vite');
    expect(result.isSoftwareProject).toBe(true);
    expect(result.projectType).toBe('node');
    expect(result.configFiles).toEqual(
      expect.arrayContaining(['index.html', 'package.json', 'tsconfig.json', 'vite.config.ts']),
    );
  });

  it('does not misclassify a folder with only README.md as a software project', async () => {
    const result = await detector.detect(join(FIXTURES_DIR, 'no-framework'));

    expect(result.accessible).toBe(true);
    expect(result.hasFiles).toBe(true);
    expect(result.isSoftwareProject).toBe(false);
    expect(result.projectType).toBe('unknown');
    expect(result.configFiles).toContain('README.md');
  });

  it('handles an empty directory cleanly', async () => {
    const emptyDir = await createTempDir('osborn-empty-');
    const result = await detector.detect(emptyDir);

    expect(result.accessible).toBe(true);
    expect(result.hasFiles).toBe(false);
    expect(result.fileCount).toBe(0);
    expect(result.isSoftwareProject).toBe(false);
    expect(result.projectType).toBe('unknown');
  });

  it('detects nested projects without merging their configuration files into parent', async () => {
    const result = await detector.detect(join(FIXTURES_DIR, 'nested-monorepo'));

    expect(result.accessible).toBe(true);
    expect(result.name).toBe('fixture-monorepo');
    expect(result.configFiles).toEqual(['package.json']);
    expect(result.nestedProjects).toEqual(['apps/web', 'services/api']);
  });

  it('identifies heavy/generated directories and handles missing directories safely', async () => {
    const dir = await createTempDir('osborn-heavy-');
    await mkdir(join(dir, 'node_modules'));
    await writeFile(join(dir, 'package.json'), '{"name": "heavy-app"}', 'utf8');

    const result = await detector.detect(dir);
    expect(result.largeDirectories).toEqual([
      expect.objectContaining({ path: 'node_modules', reason: 'generated' }),
    ]);

    const missing = await detector.detect(join(dir, 'dossier-inexistant'));
    expect(missing.accessible).toBe(false);
    expect(missing.error).toBeTruthy();
  });

  it('handles paths containing spaces and accented characters', async () => {
    const base = await createTempDir('osborn-path-');
    const accentedDir = join(base, 'mon projet été éàç');
    await mkdir(accentedDir, { recursive: true });
    await writeFile(join(accentedDir, 'go.mod'), 'module example.com/ete\n\ngo 1.23\n', 'utf8');

    const result = await detector.detect(accentedDir);
    expect(result.accessible).toBe(true);
    expect(result.name).toBe('mon projet été éàç');
    expect(result.projectType).toBe('go');
    expect(result.isSoftwareProject).toBe(true);
  });
});

describe('FrameworkDetector', () => {
  const detector = createFrameworkDetector();

  it('detects React, Vite, and TypeScript in the React+Vite fixture', async () => {
    const result = await detector.detect(join(FIXTURES_DIR, 'react-vite'));
    const names = result.technologies.map((tech) => tech.name);

    expect(names).toEqual(expect.arrayContaining(['React', 'Vite', 'TypeScript']));
    expect(result.primaryTechnology).toBe('React');
    expect(result.languages).toContain('TypeScript');
  });

  it('detects Next.js, React, and TypeScript in the Next.js fixture', async () => {
    const result = await detector.detect(join(FIXTURES_DIR, 'nextjs-app'));
    const names = result.technologies.map((tech) => tech.name);

    expect(names).toEqual(expect.arrayContaining(['Next.js', 'React', 'TypeScript']));
    expect(result.primaryTechnology).toBe('Next.js');
    expect(result.recommendedProviders).toContain('vercel');
  });

  it('detects FastAPI and Python in the Python FastAPI fixture', async () => {
    const result = await detector.detect(join(FIXTURES_DIR, 'python-fastapi'));
    const names = result.technologies.map((tech) => tech.name);

    expect(names).toEqual(expect.arrayContaining(['FastAPI', 'Python']));
    expect(result.primaryTechnology).toBe('FastAPI');
    expect(result.languages).toContain('Python');
  });

  it('returns no frameworks for a folder without identifiable technologies', async () => {
    const result = await detector.detect(join(FIXTURES_DIR, 'no-framework'));

    expect(result.technologies).toEqual([]);
    expect(result.primaryTechnology).toBeNull();
  });

  it('detects additional ecosystems (Express, Django, Laravel, Spring Boot, Rust, Rails)', async () => {
    const dir = await createTempDir('osborn-multi-tech-');
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({ dependencies: { express: '^5.0.0' } }),
      'utf8',
    );
    await writeFile(join(dir, 'Cargo.toml'), '[package]\nname = "demo"\n', 'utf8');
    await writeFile(
      join(dir, 'composer.json'),
      JSON.stringify({ require: { 'laravel/framework': '^11.0' } }),
      'utf8',
    );
    await writeFile(
      join(dir, 'pom.xml'),
      '<project><dependencies><dependency><artifactId>spring-boot-starter</artifactId></dependency></dependencies></project>',
      'utf8',
    );
    await writeFile(join(dir, 'Gemfile'), 'source "https://rubygems.org"\ngem "rails"\n', 'utf8');

    const result = await detector.detect(dir);
    const names = result.technologies.map((tech) => tech.name);

    expect(names).toEqual(
      expect.arrayContaining([
        'Express',
        'Node.js',
        'Rust',
        'Laravel',
        'PHP',
        'Spring Boot',
        'Java',
        'Ruby on Rails',
        'Ruby',
      ]),
    );
  });
});

describe('SecretsDetector', () => {
  const detector = createSecretsDetector();

  it('detects .env files and secrets without exposing secret values or flagging examples/excluded dirs', async () => {
    const dir = await createTempDir('osborn-secrets-');
    const syntheticToken = ['ghp', '1234567890abcdefghijklmnopQRSTUV'].join('_');
    const syntheticPassword = ['SuperSecret', 'Password_987654!'].join('');
    const dbPasswordKey = ['DB', 'PASSWORD'].join('_');

    await writeFile(join(dir, '.env'), `GITHUB_TOKEN=${syntheticToken}\n`, 'utf8');
    await writeFile(
      join(dir, '.env.example'),
      'GITHUB_TOKEN=your_token_here\nDB_PASSWORD=changeme\n',
      'utf8',
    );
    await writeFile(
      join(dir, 'config.ts'),
      `export const ${dbPasswordKey} = "${syntheticPassword}";\n`,
      'utf8',
    );
    await writeFile(join(dir, 'server.key'), 'private-key-placeholder', 'utf8');
    await mkdir(join(dir, 'node_modules', 'pkg'), { recursive: true });
    await writeFile(
      join(dir, 'node_modules', 'pkg', '.env'),
      `API_KEY=${syntheticToken}\n`,
      'utf8',
    );

    const result = await detector.scan(dir);
    const serialized = JSON.stringify(result);

    expect(result.hasSecrets).toBe(true);
    expect(result.skippedDirectories).toContain('node_modules');
    expect(result.findings.some((f) => f.filePath === '.env' && f.riskType === 'env-file')).toBe(
      true,
    );
    expect(
      result.findings.some((f) => f.filePath === 'server.key' && f.riskType === 'private-key'),
    ).toBe(true);
    expect(
      result.findings.some((f) => f.filePath === 'config.ts' && f.riskType === 'password'),
    ).toBe(true);
    expect(result.findings.some((f) => f.filePath === '.env.example')).toBe(false);
    expect(result.findings.some((f) => f.filePath.includes('node_modules'))).toBe(false);

    // Security invariant: raw secret values MUST NEVER appear in findings.
    expect(serialized).not.toContain(syntheticToken);
    expect(serialized).not.toContain(syntheticPassword);
  });
});

describe('GitDetector helpers and missing Git simulation', () => {
  it('sanitizes tokens and credentials from remote URLs and parses GitHub remotes', () => {
    const fakeRemoteToken = ['ghp', 'secretTokenValue1234567890'].join('_');
    const httpsWithToken =
      `https://${fakeRemoteToken}@github.com/octocat/osborn-demo.git`;
    const sanitized = sanitizeRemoteUrl(httpsWithToken);

    expect(sanitized).toBe('https://github.com/octocat/osborn-demo.git');
    expect(sanitized).not.toContain(fakeRemoteToken);

    const httpsInfo = parseRemoteInfo('origin', httpsWithToken);
    expect(httpsInfo).toEqual({
      name: 'origin',
      url: 'https://github.com/octocat/osborn-demo.git',
      transport: 'https',
      isGitHub: true,
      owner: 'octocat',
      repository: 'osborn-demo',
    });

    const sshInfo = parseRemoteInfo('origin', 'git@github.com:octocat/osborn-demo.git');
    expect(sshInfo).toEqual({
      name: 'origin',
      url: 'git@github.com:octocat/osborn-demo.git',
      transport: 'ssh',
      isGitHub: true,
      owner: 'octocat',
      repository: 'osborn-demo',
    });
  });

  it('reports Git as absent cleanly when Git binary is unavailable (simulated)', async () => {
    const gitDetector = createGitDetector({
      binary: 'osborn-nonexistent-git-binary-xyz',
      timeoutMs: 3000,
    });

    const result = await gitDetector.detect(join(FIXTURES_DIR, 'react-vite'));

    expect(result.isInstalled).toBe(false);
    expect(result.isRepository).toBe(false);
    expect(result.diagnostic).toContain('Git');
  });
});
