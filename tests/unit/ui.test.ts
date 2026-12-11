import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import type { ProjectAnalysisResult } from '../../src/types/index.js';
import { renderStartupDashboard } from '../../src/ui/branding.js';
import {
  OSBORN_SIGNATURE,
  OSBORN_TAGLINE,
  renderOsbornLogo,
  selectLogoVariant,
} from '../../src/ui/logo.js';
import {
  formatCancelled,
  formatError,
  formatInfo,
  formatStep,
  formatSuccess,
  formatWarning,
} from '../../src/ui/messages.js';
import {
  renderDivider,
  renderFramedBanner,
  renderKeyValueList,
  renderStatusLine,
} from '../../src/ui/panels.js';
import { runWithProgress } from '../../src/ui/progress.js';
import { isUnicodeSupported, stripAnsi } from '../../src/ui/theme.js';

function makeSampleAnalysis(
  overrides?: Partial<ProjectAnalysisResult>,
): ProjectAnalysisResult {
  return {
    analyzedAt: '2026-12-11T12:00:00.000Z',
    targetPath: 'C:\\Users\\demo\\my-app',
    project: {
      path: 'C:\\Users\\demo\\my-app',
      name: 'my-app',
      accessible: true,
      hasFiles: true,
      fileCount: 10,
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
      repositoryRoot: 'C:\\Users\\demo\\my-app',
      isNestedRepository: false,
      hasCommits: true,
      currentBranch: 'main',
      isDetachedHead: false,
      modifiedFiles: [],
      untrackedFiles: [],
      deletedFiles: [],
      stagedFiles: [],
      hasUncommittedChanges: false,
      unpushedCommits: 0,
      remotes: [],
      hasGitHubRemote: false,
    },
    framework: {
      primaryTechnology: 'React',
      technologies: [
        { name: 'React', category: 'frontend', confidence: 'high', evidence: ['package.json:react'] },
        { name: 'TypeScript', category: 'language', confidence: 'high', evidence: ['tsconfig.json'] },
      ],
      languages: ['TypeScript'],
      recommendedProviders: ['vercel'],
    },
    secrets: {
      scannedFilesCount: 10,
      skippedDirectories: [],
      findings: [],
      hasSecrets: false,
      truncated: false,
    },
    errors: [],
    ...overrides,
  };
}

describe('OSBORN Logo & Terminal Capabilities', () => {
  it('selects responsive logo variants according to width and Unicode support', () => {
    expect(selectLogoVariant(100, true)).toBe('unicode-full');
    expect(selectLogoVariant(100, false)).toBe('ascii-full');
    expect(selectLogoVariant(50, true)).toBe('ascii-full');
    expect(selectLogoVariant(35, true)).toBe('compact');
    expect(selectLogoVariant(35, false)).toBe('compact');
  });

  it('detects Unicode support cleanly across Windows PowerShell 5.1, Windows Terminal, and Unix', () => {
    expect(isUnicodeSupported({}, 'win32')).toBe(false);
    expect(isUnicodeSupported({ WT_SESSION: 'wt-123' }, 'win32')).toBe(true);
    expect(isUnicodeSupported({ TERM_PROGRAM: 'vscode' }, 'win32')).toBe(true);
    expect(isUnicodeSupported({ OSBORN_ASCII: '1', WT_SESSION: 'wt-123' }, 'win32')).toBe(false);
    expect(isUnicodeSupported({ TERM: 'xterm-256color' }, 'linux')).toBe(true);
    expect(isUnicodeSupported({ TERM: 'linux' }, 'linux')).toBe(false);
  });

  it('renders Unicode, ASCII, and compact OSBORN logos with signature, tagline, and version', () => {
    const unicodeLogo = stripAnsi(
      renderOsbornLogo({ version: '0.1.0', width: 90, unicode: true }),
    );
    expect(unicodeLogo).toContain('██████╗');
    expect(unicodeLogo).toContain(OSBORN_SIGNATURE);
    expect(unicodeLogo).toContain(OSBORN_TAGLINE);
    expect(unicodeLogo).toContain('v0.1.0');

    const asciiLogo = stripAnsi(
      renderOsbornLogo({ version: '0.1.0', width: 90, unicode: false }),
    );
    expect(asciiLogo).toContain('/ _ \\');
    expect(asciiLogo).toContain(OSBORN_SIGNATURE);
    expect(asciiLogo).not.toContain('██████');

    const compactLogo = stripAnsi(
      renderOsbornLogo({ version: '0.1.0', width: 32, unicode: false }),
    );
    expect(compactLogo).toContain('OSBORN');
    expect(compactLogo).toContain('v0.1.0');
  });
});

describe('Uniform Message & Panel System', () => {
  it('formats success, info, warning, error, cancel, and step messages and redacts tokens', () => {
    const fakeToken = ['gho', 'UiTestNeverLeakSecret999'].join('_');

    expect(stripAnsi(formatSuccess('Projet publié', true))).toBe('[✓] Projet publié');
    expect(stripAnsi(formatInfo('Branche active : main', true))).toBe(
      '[i] Branche active : main',
    );
    expect(stripAnsi(formatWarning('Modifications locales', true))).toBe(
      '[!] Modifications locales',
    );
    expect(stripAnsi(formatCancelled('Annulé', true))).toBe('[↩] Annulé');
    expect(stripAnsi(formatStep(2, 4, 'Préparation du dépôt Git...'))).toBe(
      '[2/4] Préparation du dépôt Git...',
    );

    const err = stripAnsi(
      formatError(
        `Impossible de contacter GitHub avec ${fakeToken}`,
        {
          cause: `Rejeté pour ${fakeToken}`,
          solution: 'Reconnectez-vous via osborn auth.',
          secrets: [fakeToken],
        },
        true,
      ),
    );
    expect(err).toContain('[✗]');
    expect(err).toContain('Cause   :');
    expect(err).toContain('Solution :');
    expect(err).not.toContain(fakeToken);
  });

  it('renders framed banners, dividers, key/value lists, and status badges in Unicode and ASCII', () => {
    const unicodeBanner = stripAnsi(
      renderFramedBanner('PUBLICATION RÉUSSIE', { unicode: true, width: 80 }),
    );
    expect(unicodeBanner).toContain('╭');
    expect(unicodeBanner).toContain('╰');
    expect(unicodeBanner).toContain('PUBLICATION RÉUSSIE');

    const asciiBanner = stripAnsi(
      renderFramedBanner('PUBLICATION RÉUSSIE', { unicode: false, width: 80 }),
    );
    expect(asciiBanner).toContain('+');
    expect(asciiBanner).toContain('|');
    expect(asciiBanner).not.toContain('╭');

    expect(stripAnsi(renderDivider(80, false))).toMatch(/^-+$/);
    expect(stripAnsi(renderStatusLine('ok', 'Prêt', true))).toBe('✓ Prêt');
    expect(stripAnsi(renderKeyValueList([['Projet', 'osborn'], ['Branche', 'main']]))).toContain(
      'Projet  : osborn',
    );
  });
});

describe('Startup Dashboard Truthfulness & Progress Helper', () => {
  it('accurately displays disconnected GitHub and empty non-Git directory without fabricating status', () => {
    const base = makeSampleAnalysis();
    const emptyAnalysis = makeSampleAnalysis({
      project: {
        ...base.project,
        hasFiles: false,
        fileCount: 0,
        isSoftwareProject: false,
        projectType: 'unknown',
      },
      git: {
        ...base.git,
        isRepository: false,
        currentBranch: null,
        hasCommits: false,
      },
      framework: {
        primaryTechnology: null,
        technologies: [],
        languages: [],
        recommendedProviders: [],
      },
    });

    const dashboard = stripAnsi(
      renderStartupDashboard({
        version: '0.1.0',
        width: 90,
        unicode: true,
        snapshot: {
          analysis: emptyAnalysis,
          authStatus: { authenticated: false },
        },
      }),
    );

    expect(dashboard).toContain('SYSTEM STATUS');
    expect(dashboard).toContain('PROJECT INFORMATION');
    expect(dashboard).toContain('GitHub non connecté');
    expect(dashboard).not.toContain('GitHub connecté');
    expect(dashboard).toContain('Dossier vide');
    expect(dashboard).toContain('Dépôt Git non initialisé');
  });

  it('displays real connected GitHub user and real project details when available', () => {
    const dashboard = stripAnsi(
      renderStartupDashboard({
        version: '0.1.0',
        width: 90,
        unicode: true,
        snapshot: {
          analysis: makeSampleAnalysis(),
          authStatus: {
            authenticated: true,
            user: {
              id: 1,
              login: 'octocat',
              name: 'The Octocat',
              avatarUrl: null,
              profileUrl: 'https://github.com/octocat',
            },
            permissions: {
              grantedScopes: ['read:user', 'repo'],
              requiredScopes: ['read:user', 'repo'],
              missingScopes: [],
              hasRequiredScopes: true,
            },
            needsReauthorization: false,
          },
        },
      }),
    );

    expect(dashboard).toContain('GitHub connecté (@octocat)');
    expect(dashboard).toContain('my-app (React, TypeScript)');
    expect(dashboard).toContain('Branche');
    expect(dashboard).toContain('main');
  });

  it('runs progress wrapper cleanly on non-TTY streams for both success and error paths', async () => {
    const out = new PassThrough();
    try {
      const value = await runWithProgress('Test step', async () => 42, {
        output: out,
        step: { current: 1, total: 2 },
      });
      expect(value).toBe(42);

      await expect(
        runWithProgress(
          'Failing step',
          async () => {
            throw new Error('boom');
          },
          { output: out },
        ),
      ).rejects.toThrow('boom');
    } finally {
      out.destroy();
    }
  });
});
