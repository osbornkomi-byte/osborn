import { constants, type Dirent } from 'node:fs';
import { access, readdir, readFile, stat } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';

import type { LargeDirectoryInfo, ProjectInfo, ProjectType } from '../types/index.js';

export type ProjectDetectionResult = ProjectInfo;

export interface ProjectDetector {
  detect(cwd: string): Promise<ProjectInfo>;
}

export interface ProjectDetectorOptions {
  readonly largeDirectoryEntryThreshold?: number;
  readonly maxNestedDepth?: number;
}

const KNOWN_CONFIG_FILES = new Set<string>([
  'package.json',
  'pyproject.toml',
  'requirements.txt',
  'Cargo.toml',
  'go.mod',
  'pom.xml',
  'composer.json',
  'Gemfile',
  'index.html',
  'README.md',
  'tsconfig.json',
  'build.gradle',
  'build.gradle.kts',
  'manage.py',
  'artisan',
  'Pipfile',
  'angular.json',
]);

const CONFIG_FILE_PREFIXES = [
  'next.config.',
  'vite.config.',
  'nuxt.config.',
  'astro.config.',
  'svelte.config.',
] as const;

const NESTED_PROJECT_MARKERS = new Set<string>([
  'package.json',
  'pyproject.toml',
  'Cargo.toml',
  'go.mod',
  'pom.xml',
  'composer.json',
  'Gemfile',
]);

const GENERATED_OR_HEAVY_DIRS = new Set<string>([
  'node_modules',
  '.venv',
  'venv',
  'target',
  'vendor',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'coverage',
  '__pycache__',
  '.cache',
]);

const SKIP_SCAN_DIRS = new Set<string>([
  '.git',
  ...GENERATED_OR_HEAVY_DIRS,
]);

const DEFAULT_LARGE_DIR_THRESHOLD = 200;
const DEFAULT_MAX_NESTED_DEPTH = 2;

function isKnownConfigFile(fileName: string): boolean {
  if (KNOWN_CONFIG_FILES.has(fileName)) {
    return true;
  }

  return CONFIG_FILE_PREFIXES.some((prefix) => fileName.startsWith(prefix));
}

async function safeReadText(filePath: string, maxBytes = 65_536): Promise<string | null> {
  try {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile() || fileStat.size > maxBytes) {
      return null;
    }
    return await readFile(filePath, 'utf8');
  } catch {
    return null;
  }
}

async function safeReadDir(dirPath: string): Promise<Dirent[] | null> {
  try {
    return await readdir(dirPath, { withFileTypes: true });
  } catch {
    return null;
  }
}

async function extractProjectName(
  rootPath: string,
  configFiles: readonly string[],
): Promise<string> {
  const fallbackName = basename(rootPath) || rootPath;

  if (configFiles.includes('package.json')) {
    const raw = await safeReadText(join(rootPath, 'package.json'));
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (
          typeof parsed === 'object' &&
          parsed !== null &&
          'name' in parsed &&
          typeof parsed.name === 'string' &&
          parsed.name.trim().length > 0
        ) {
          return parsed.name.trim();
        }
      } catch {
        // Ignore malformed package.json and continue fallback chain.
      }
    }
  }

  if (configFiles.includes('Cargo.toml')) {
    const raw = await safeReadText(join(rootPath, 'Cargo.toml'));
    const match = raw?.match(/^\s*name\s*=\s*["']([^"']+)["']/m);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }

  if (configFiles.includes('pyproject.toml')) {
    const raw = await safeReadText(join(rootPath, 'pyproject.toml'));
    const match = raw?.match(/^\s*name\s*=\s*["']([^"']+)["']/m);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }

  if (configFiles.includes('composer.json')) {
    const raw = await safeReadText(join(rootPath, 'composer.json'));
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (
          typeof parsed === 'object' &&
          parsed !== null &&
          'name' in parsed &&
          typeof parsed.name === 'string' &&
          parsed.name.trim().length > 0
        ) {
          return parsed.name.trim();
        }
      } catch {
        // Ignore malformed composer.json.
      }
    }
  }

  return fallbackName;
}

async function validateJsonManifest(filePath: string): Promise<boolean> {
  const raw = await safeReadText(filePath);
  if (!raw) {
    return false;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
  } catch {
    return false;
  }
}

async function determineProjectType(
  rootPath: string,
  configFiles: readonly string[],
  rootEntries: readonly Dirent[],
): Promise<{ projectType: ProjectType; isSoftwareProject: boolean }> {
  const configSet = new Set(configFiles);

  if (configSet.has('package.json')) {
    const valid = await validateJsonManifest(join(rootPath, 'package.json'));
    if (valid) {
      return { projectType: 'node', isSoftwareProject: true };
    }
  }

  if (configSet.has('Cargo.toml')) {
    const raw = await safeReadText(join(rootPath, 'Cargo.toml'));
    if (raw && (/\[package\]/i.test(raw) || /\[workspace\]/i.test(raw))) {
      return { projectType: 'rust', isSoftwareProject: true };
    }
  }

  if (configSet.has('go.mod')) {
    const raw = await safeReadText(join(rootPath, 'go.mod'));
    if (raw && /^\s*module\s+\S+/m.test(raw)) {
      return { projectType: 'go', isSoftwareProject: true };
    }
  }

  if (configSet.has('pyproject.toml')) {
    const raw = await safeReadText(join(rootPath, 'pyproject.toml'));
    if (
      raw &&
      (/\[project\]/i.test(raw) ||
        /\[tool\./i.test(raw) ||
        /\[build-system\]/i.test(raw))
    ) {
      return { projectType: 'python', isSoftwareProject: true };
    }
  }

  if (configSet.has('requirements.txt')) {
    const raw = await safeReadText(join(rootPath, 'requirements.txt'));
    const hasDependencies = Boolean(
      raw &&
        raw
          .split(/\r?\n/)
          .some((line) => {
            const trimmed = line.trim();
            return trimmed.length > 0 && !trimmed.startsWith('#');
          }),
    );
    const hasPythonFiles = rootEntries.some(
      (entry) => entry.isFile() && entry.name.endsWith('.py'),
    );
    if (hasDependencies || hasPythonFiles) {
      return { projectType: 'python', isSoftwareProject: true };
    }
  }

  if (
    configSet.has('pom.xml') ||
    configSet.has('build.gradle') ||
    configSet.has('build.gradle.kts')
  ) {
    return { projectType: 'java', isSoftwareProject: true };
  }

  if (configSet.has('composer.json')) {
    const valid = await validateJsonManifest(join(rootPath, 'composer.json'));
    if (valid) {
      return { projectType: 'php', isSoftwareProject: true };
    }
  }

  if (configSet.has('Gemfile')) {
    const raw = await safeReadText(join(rootPath, 'Gemfile'));
    if (raw && (/\bsource\b/.test(raw) || /\bgem\b/.test(raw))) {
      return { projectType: 'ruby', isSoftwareProject: true };
    }
  }

  if (configSet.has('index.html')) {
    const raw = await safeReadText(join(rootPath, 'index.html'));
    const hasHtmlMarkup = Boolean(raw && /<!doctype\s+html|<html[\s>]/i.test(raw));
    const hasWebAssets = rootEntries.some(
      (entry) =>
        (entry.isFile() && /\.(css|js|mjs|ts|svg)$/i.test(entry.name)) ||
        (entry.isDirectory() && /^(styles?|css|js|scripts?|assets|public)$/i.test(entry.name)),
    );
    if (hasHtmlMarkup && (hasWebAssets || raw!.trim().length > 0)) {
      return { projectType: 'web', isSoftwareProject: true };
    }
  }

  return { projectType: 'unknown', isSoftwareProject: false };
}

async function detectNestedProjects(
  rootPath: string,
  currentDir: string,
  depth: number,
  maxDepth: number,
  results: string[],
): Promise<void> {
  if (depth > maxDepth) {
    return;
  }

  const entries = await safeReadDir(currentDir);
  if (!entries) {
    return;
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || SKIP_SCAN_DIRS.has(entry.name) || entry.name.startsWith('.')) {
      continue;
    }

    const childPath = join(currentDir, entry.name);
    const childEntries = await safeReadDir(childPath);
    if (!childEntries) {
      continue;
    }

    const hasMarker = childEntries.some(
      (child) => child.isFile() && NESTED_PROJECT_MARKERS.has(child.name),
    );

    if (hasMarker) {
      const rel = relative(rootPath, childPath).replaceAll('\\', '/');
      results.push(rel);
      continue;
    }

    if (depth < maxDepth) {
      await detectNestedProjects(rootPath, childPath, depth + 1, maxDepth, results);
    }
  }
}

export class DefaultProjectDetector implements ProjectDetector {
  private readonly largeDirectoryEntryThreshold: number;
  private readonly maxNestedDepth: number;

  public constructor(options: ProjectDetectorOptions = {}) {
    this.largeDirectoryEntryThreshold =
      options.largeDirectoryEntryThreshold ?? DEFAULT_LARGE_DIR_THRESHOLD;
    this.maxNestedDepth = options.maxNestedDepth ?? DEFAULT_MAX_NESTED_DEPTH;
  }

  public async detect(cwd: string): Promise<ProjectInfo> {
    const resolvedPath = resolve(cwd);
    const fallbackName = basename(resolvedPath) || resolvedPath;

    try {
      await access(resolvedPath, constants.R_OK);
      const dirStat = await stat(resolvedPath);
      if (!dirStat.isDirectory()) {
        return {
          path: resolvedPath,
          name: fallbackName,
          accessible: false,
          hasFiles: false,
          fileCount: 0,
          isSoftwareProject: false,
          projectType: 'unknown',
          configFiles: [],
          largeDirectories: [],
          nestedProjects: [],
          error: "Le chemin cible n'est pas un répertoire.",
        };
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Impossible de lire le répertoire cible.';
      return {
        path: resolvedPath,
        name: fallbackName,
        accessible: false,
        hasFiles: false,
        fileCount: 0,
        isSoftwareProject: false,
        projectType: 'unknown',
        configFiles: [],
        largeDirectories: [],
        nestedProjects: [],
        error: `Répertoire inaccessible : ${message}`,
      };
    }

    const rootEntries = await safeReadDir(resolvedPath);
    if (!rootEntries) {
      return {
        path: resolvedPath,
        name: fallbackName,
        accessible: false,
        hasFiles: false,
        fileCount: 0,
        isSoftwareProject: false,
        projectType: 'unknown',
        configFiles: [],
        largeDirectories: [],
        nestedProjects: [],
        error: 'Droits insuffisants pour lister le contenu du répertoire.',
      };
    }

    const visibleEntries = rootEntries.filter((entry) => entry.name !== '.git');
    const fileEntries = visibleEntries.filter((entry) => entry.isFile());
    const dirEntries = visibleEntries.filter((entry) => entry.isDirectory());

    const configFiles = fileEntries
      .map((entry) => entry.name)
      .filter((name) => isKnownConfigFile(name))
      .sort((a, b) => a.localeCompare(b));

    let totalFileCount = fileEntries.length;
    if (totalFileCount === 0) {
      for (const dirEntry of dirEntries) {
        if (SKIP_SCAN_DIRS.has(dirEntry.name)) {
          continue;
        }
        const subEntries = await safeReadDir(join(resolvedPath, dirEntry.name));
        if (subEntries && subEntries.some((sub) => sub.isFile())) {
          totalFileCount += subEntries.filter((sub) => sub.isFile()).length;
          break;
        }
      }
    }

    const largeDirectories: LargeDirectoryInfo[] = [];
    for (const dirEntry of dirEntries) {
      if (dirEntry.name === '.git') {
        continue;
      }
      const dirPath = join(resolvedPath, dirEntry.name);
      const isKnownGenerated = GENERATED_OR_HEAVY_DIRS.has(dirEntry.name);
      const subEntries = await safeReadDir(dirPath);
      const entryCount = subEntries?.length ?? 0;

      if (isKnownGenerated) {
        largeDirectories.push({
          path: dirEntry.name,
          entryCount,
          reason: 'generated',
        });
      } else if (entryCount >= this.largeDirectoryEntryThreshold) {
        largeDirectories.push({
          path: dirEntry.name,
          entryCount,
          reason: 'large',
        });
      }
    }

    const nestedProjects: string[] = [];
    await detectNestedProjects(
      resolvedPath,
      resolvedPath,
      1,
      this.maxNestedDepth,
      nestedProjects,
    );
    nestedProjects.sort((a, b) => a.localeCompare(b));

    const [{ projectType, isSoftwareProject }, name] = await Promise.all([
      determineProjectType(resolvedPath, configFiles, visibleEntries),
      extractProjectName(resolvedPath, configFiles),
    ]);

    return {
      path: resolvedPath,
      name,
      accessible: true,
      hasFiles: totalFileCount > 0,
      fileCount: totalFileCount,
      isSoftwareProject,
      projectType,
      configFiles,
      largeDirectories,
      nestedProjects,
    };
  }
}

export function createProjectDetector(
  options?: ProjectDetectorOptions,
): ProjectDetector {
  return new DefaultProjectDetector(options);
}
