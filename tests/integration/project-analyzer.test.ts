import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { afterEach, describe, expect, it } from 'vitest';

import { createProjectAnalyzer } from '../../src/core/project-analyzer.js';
import { createGitDetector } from '../../src/detectors/git.detector.js';
import { formatProjectAnalysisReport } from '../../src/prompts/analysis.js';

const execFileAsync = promisify(execFile);
const tempDirs: string[] = [];

async function createIsolatedDir(prefix = 'osborn-it-'): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function runGit(cwd: string, args: readonly string[]): Promise<void> {
  await execFileAsync('git', [...args], {
    cwd,
    timeout: 5000,
    windowsHide: true,
  });
}

async function initGitRepo(cwd: string, initialBranch = 'main'): Promise<void> {
  await runGit(cwd, ['init', '-b', initialBranch]);
  await runGit(cwd, ['config', 'user.email', 'test@osborn.local']);
  await runGit(cwd, ['config', 'user.name', 'OSBORN Test']);
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
});

describe('ProjectAnalyzer integration scenarios', () => {
  const analyzer = createProjectAnalyzer();

  it('analyzes a freshly initialized Git repository without any commit (Scenario 7)', async () => {
    const dir = await createIsolatedDir('osborn-git-nocommit-');
    await initGitRepo(dir, 'main');
    await writeFile(join(dir, 'package.json'), '{"name": "fresh-repo"}', 'utf8');

    const result = await analyzer.analyze(dir);

    expect(result.git.isInstalled).toBe(true);
    expect(result.git.isRepository).toBe(true);
    expect(result.git.hasCommits).toBe(false);
    expect(result.git.currentBranch).toBe('main');
    expect(result.git.untrackedFiles).toContain('package.json');
    expect(result.errors).toEqual([]);
  });

  it('analyzes a Git repository with an initial commit (Scenario 8)', async () => {
    const dir = await createIsolatedDir('osborn-git-commit-');
    await initGitRepo(dir, 'main');
    await writeFile(join(dir, 'README.md'), '# Demo\n', 'utf8');
    await runGit(dir, ['add', 'README.md']);
    await runGit(dir, ['commit', '-m', 'Initial commit']);

    const result = await analyzer.analyze(dir);

    expect(result.git.isRepository).toBe(true);
    expect(result.git.hasCommits).toBe(true);
    expect(result.git.currentBranch).toBe('main');
    expect(result.git.hasUncommittedChanges).toBe(false);
  });

  it('detects a non-main branch accurately (Scenario 9)', async () => {
    const dir = await createIsolatedDir('osborn-git-branch-');
    await initGitRepo(dir, 'main');
    await writeFile(join(dir, 'README.md'), '# Branch test\n', 'utf8');
    await runGit(dir, ['add', '.']);
    await runGit(dir, ['commit', '-m', 'Initial commit']);
    await runGit(dir, ['checkout', '-b', 'feature/detection-engine']);

    const result = await analyzer.analyze(dir);

    expect(result.git.currentBranch).toBe('feature/detection-engine');
    expect(result.git.isDetachedHead).toBe(false);
  });

  it('detects a GitHub remote and strips embedded tokens from URL and report (Scenario 10)', async () => {
    const dir = await createIsolatedDir('osborn-git-remote-');
    const fakeToken = ['ghp', '1234567890SecretRemoteTokenXYZ'].join('_');
    await initGitRepo(dir, 'main');
    await runGit(dir, [
      'remote',
      'add',
      'origin',
      `https://${fakeToken}@github.com/osborn-org/osborn-sample.git`,
    ]);

    const result = await analyzer.analyze(dir);
    const report = formatProjectAnalysisReport(result);

    expect(result.git.hasGitHubRemote).toBe(true);
    expect(result.git.remotes).toEqual([
      {
        name: 'origin',
        url: 'https://github.com/osborn-org/osborn-sample.git',
        transport: 'https',
        isGitHub: true,
        owner: 'osborn-org',
        repository: 'osborn-sample',
      },
    ]);
    expect(JSON.stringify(result)).not.toContain(fakeToken);
    expect(report).not.toContain(fakeToken);
    expect(report).toContain('origin');
  });

  it('detects modified, untracked, and deleted files accurately (Scenario 11)', async () => {
    const dir = await createIsolatedDir('osborn-git-dirty-');
    await initGitRepo(dir, 'main');
    await writeFile(join(dir, 'keep.txt'), 'v1\n', 'utf8');
    await writeFile(join(dir, 'remove.txt'), 'bye\n', 'utf8');
    await runGit(dir, ['add', '.']);
    await runGit(dir, ['commit', '-m', 'Add baseline files']);

    await writeFile(join(dir, 'keep.txt'), 'v2\n', 'utf8');
    await writeFile(join(dir, 'new-file.txt'), 'hello\n', 'utf8');
    await unlink(join(dir, 'remove.txt'));

    const result = await analyzer.analyze(dir);

    expect(result.git.hasUncommittedChanges).toBe(true);
    expect(result.git.modifiedFiles).toContain('keep.txt');
    expect(result.git.untrackedFiles).toContain('new-file.txt');
    expect(result.git.deletedFiles).toContain('remove.txt');
  });

  it('still analyzes project, frameworks, and secrets when Git is unavailable (Scenario 12)', async () => {
    const dir = await createIsolatedDir('osborn-no-git-');
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({
        name: 'offline-react-app',
        dependencies: { react: '^19.0.0' },
        devDependencies: { vite: '^6.0.0' },
      }),
      'utf8',
    );
    const syntheticApiLine = `${['API', 'KEY'].join('_')}=real_looking_secret_value_12345\n`;
    await writeFile(join(dir, '.env'), syntheticApiLine, 'utf8');

    const analyzerWithoutGit = createProjectAnalyzer({
      gitDetector: createGitDetector({ binary: 'osborn-missing-git-xyz' }),
    });

    const result = await analyzerWithoutGit.analyze(dir);

    expect(result.git.isInstalled).toBe(false);
    expect(result.project.name).toBe('offline-react-app');
    expect(result.framework.technologies.map((t) => t.name)).toEqual(
      expect.arrayContaining(['React', 'Vite']),
    );
    expect(result.secrets.hasSecrets).toBe(true);
  });

  it('handles paths with spaces and accented characters and does not modify analyzed project', async () => {
    const base = await createIsolatedDir('osborn-accent-');
    const projectDir = join(base, 'projet spécial été');
    await mkdir(projectDir, { recursive: true });
    await writeFile(
      join(projectDir, 'requirements.txt'),
      'fastapi>=0.115.0\nstreamlit>=1.39.0\n',
      'utf8',
    );

    const beforeFiles = (await readdir(projectDir)).sort();
    const result = await analyzer.analyze(projectDir);
    const afterFiles = (await readdir(projectDir)).sort();

    expect(result.project.accessible).toBe(true);
    expect(result.project.name).toBe('projet spécial été');
    expect(result.framework.technologies.map((t) => t.name)).toEqual(
      expect.arrayContaining(['FastAPI', 'Streamlit', 'Python']),
    );
    expect(afterFiles).toEqual(beforeFiles);
  });

  it('isolates individual detector failures without failing the entire analysis', async () => {
    const dir = await createIsolatedDir('osborn-fault-');
    await writeFile(join(dir, 'package.json'), '{"name": "resilient-app"}', 'utf8');

    const resilientAnalyzer = createProjectAnalyzer({
      secretsDetector: {
        scan: async () => {
          throw new Error('Simulated permission failure');
        },
      },
    });

    const result = await resilientAnalyzer.analyze(dir);

    expect(result.project.name).toBe('resilient-app');
    expect(result.errors).toEqual([
      {
        detector: 'secrets',
        message: 'Simulated permission failure',
      },
    ]);
    expect(result.secrets.hasSecrets).toBe(false);
  });
});
