import { readdir, readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import type {
  DeploymentProvider,
  DetectedTechnology,
  FrameworkInfo,
  TechnologyCategory,
} from '../types/index.js';

export type FrameworkDetectionResult = FrameworkInfo;

export interface FrameworkDetector {
  detect(cwd: string): Promise<FrameworkInfo>;
}

interface PackageJsonShape {
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
  readonly peerDependencies?: Record<string, string>;
  readonly engines?: Record<string, string>;
  readonly type?: string;
}

const PRIMARY_PRIORITY: readonly string[] = [
  'Next.js',
  'Nuxt',
  'SvelteKit',
  'Astro',
  'Angular',
  'NestJS',
  'React',
  'Vue.js',
  'Svelte',
  'Express',
  'Django',
  'FastAPI',
  'Flask',
  'Streamlit',
  'Laravel',
  'Spring Boot',
  'Ruby on Rails',
  'Vite',
  'Node.js',
  'Python',
  'Go',
  'Rust',
  'Java',
  'PHP',
  'Ruby',
  'TypeScript',
];

async function safeReadText(filePath: string, maxBytes = 131_072): Promise<string | null> {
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

async function safeListFiles(dirPath: string): Promise<Set<string>> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    return new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name));
  } catch {
    return new Set();
  }
}

function hasConfigPrefix(files: ReadonlySet<string>, prefix: string): string | null {
  for (const file of files) {
    if (file.startsWith(prefix)) {
      return file;
    }
  }
  return null;
}

function parsePackageJson(raw: string): PackageJsonShape | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as PackageJsonShape;
    }
    return null;
  } catch {
    return null;
  }
}

function collectPackageDeps(pkg: PackageJsonShape): Set<string> {
  const deps = new Set<string>();
  for (const section of [pkg.dependencies, pkg.devDependencies, pkg.peerDependencies]) {
    if (section && typeof section === 'object') {
      for (const name of Object.keys(section)) {
        deps.add(name);
      }
    }
  }
  return deps;
}

function extractPythonDependencies(text: string): Set<string> {
  const deps = new Set<string>();
  const normalized = text.toLowerCase();

  for (const line of normalized.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    // Matches requirements.txt lines like "fastapi>=0.110.0" or "django[argon2]==5.0"
    const reqMatch = trimmed.match(/^([a-z0-9][a-z0-9._-]*)(?:\[[^\]]+\])?(?:\s*[=<>!~]|$)/);
    if (reqMatch?.[1]) {
      deps.add(reqMatch[1]);
    }
    // Matches quoted deps inside pyproject.toml arrays or poetry tables
    for (const quotedMatch of trimmed.matchAll(/["']([a-z0-9][a-z0-9._-]*)(?:\[[^\]]+\])?(?:\s*[=<>!~^][^"']*)?["']/g)) {
      if (quotedMatch[1]) {
        deps.add(quotedMatch[1]);
      }
    }
    const tableKeyMatch = trimmed.match(/^([a-z0-9][a-z0-9._-]*)\s*=/);
    if (tableKeyMatch?.[1]) {
      deps.add(tableKeyMatch[1]);
    }
  }

  return deps;
}

function addTechnology(
  map: Map<string, DetectedTechnology>,
  name: string,
  category: TechnologyCategory,
  confidence: 'high' | 'medium',
  evidence: readonly string[],
): void {
  const existing = map.get(name);
  if (!existing) {
    map.set(name, { name, category, confidence, evidence: [...evidence] });
    return;
  }

  const mergedEvidence = [...new Set([...existing.evidence, ...evidence])];
  const mergedConfidence =
    existing.confidence === 'high' || confidence === 'high' ? 'high' : 'medium';
  map.set(name, {
    name,
    category: existing.category,
    confidence: mergedConfidence,
    evidence: mergedEvidence,
  });
}

function computeRecommendedProviders(
  techNames: ReadonlySet<string>,
): DeploymentProvider[] {
  const providers = new Set<DeploymentProvider>();

  if (
    techNames.has('Next.js') ||
    techNames.has('Nuxt') ||
    techNames.has('SvelteKit') ||
    techNames.has('Astro') ||
    techNames.has('React') ||
    techNames.has('Vue.js') ||
    techNames.has('Svelte') ||
    techNames.has('Vite')
  ) {
    providers.add('vercel');
    providers.add('netlify');
  }

  if (
    techNames.has('Express') ||
    techNames.has('NestJS') ||
    techNames.has('Node.js') ||
    techNames.has('Django') ||
    techNames.has('Flask') ||
    techNames.has('FastAPI') ||
    techNames.has('Streamlit') ||
    techNames.has('Go') ||
    techNames.has('Rust') ||
    techNames.has('Ruby on Rails') ||
    techNames.has('Spring Boot') ||
    techNames.has('Laravel')
  ) {
    providers.add('render');
  }

  return [...providers];
}

export class DefaultFrameworkDetector implements FrameworkDetector {
  public async detect(cwd: string): Promise<FrameworkInfo> {
    const resolvedPath = resolve(cwd);
    const rootFiles = await safeListFiles(resolvedPath);
    const detected = new Map<string, DetectedTechnology>();
    const languages = new Set<string>();

    // 1. JavaScript / TypeScript ecosystem via package.json & configs
    if (rootFiles.has('package.json')) {
      const rawPkg = await safeReadText(join(resolvedPath, 'package.json'));
      const pkg = rawPkg ? parsePackageJson(rawPkg) : null;

      if (pkg) {
        const deps = collectPackageDeps(pkg);
        const jsFrameworks: ReadonlyArray<{
          readonly depNames: readonly string[];
          readonly configPrefix?: string;
          readonly name: string;
          readonly category: TechnologyCategory;
        }> = [
          { depNames: ['next'], configPrefix: 'next.config.', name: 'Next.js', category: 'fullstack' },
          { depNames: ['react', 'react-dom'], name: 'React', category: 'frontend' },
          { depNames: ['nuxt', 'nuxt3'], configPrefix: 'nuxt.config.', name: 'Nuxt', category: 'fullstack' },
          { depNames: ['vue'], name: 'Vue.js', category: 'frontend' },
          { depNames: ['@angular/core'], configPrefix: 'angular.json', name: 'Angular', category: 'frontend' },
          { depNames: ['@sveltejs/kit'], name: 'SvelteKit', category: 'fullstack' },
          { depNames: ['svelte'], configPrefix: 'svelte.config.', name: 'Svelte', category: 'frontend' },
          { depNames: ['astro'], configPrefix: 'astro.config.', name: 'Astro', category: 'fullstack' },
          { depNames: ['express'], name: 'Express', category: 'backend' },
          { depNames: ['@nestjs/core'], name: 'NestJS', category: 'backend' },
          { depNames: ['vite'], configPrefix: 'vite.config.', name: 'Vite', category: 'build-tool' },
        ];

        for (const item of jsFrameworks) {
          const matchedDeps = item.depNames.filter((dep) => deps.has(dep));
          const matchedConfig = item.configPrefix
            ? hasConfigPrefix(rootFiles, item.configPrefix)
            : null;

          if (matchedDeps.length > 0 || matchedConfig) {
            const evidence: string[] = [];
            for (const dep of matchedDeps) {
              evidence.push(`package.json:${dep}`);
            }
            if (matchedConfig) {
              evidence.push(matchedConfig);
            }
            addTechnology(
              detected,
              item.name,
              item.category,
              matchedDeps.length > 0 ? 'high' : 'medium',
              evidence,
            );
          }
        }

        if (deps.has('typescript') || rootFiles.has('tsconfig.json')) {
          const evidence: string[] = [];
          if (deps.has('typescript')) {
            evidence.push('package.json:typescript');
          }
          if (rootFiles.has('tsconfig.json')) {
            evidence.push('tsconfig.json');
          }
          addTechnology(detected, 'TypeScript', 'language', 'high', evidence);
          languages.add('TypeScript');
        } else {
          languages.add('JavaScript');
        }

        const hasBackendOrRuntimeSignal =
          Boolean(pkg.engines?.node) ||
          deps.has('express') ||
          deps.has('@nestjs/core') ||
          deps.has('@types/node') ||
          deps.has('commander') ||
          detected.size === 0 ||
          (detected.size === 1 && detected.has('TypeScript'));

        if (hasBackendOrRuntimeSignal) {
          addTechnology(detected, 'Node.js', 'runtime', 'high', ['package.json']);
        }
      }
    }

    // 2. Python ecosystem (pyproject.toml, requirements.txt, Pipfile, manage.py)
    const pythonConfigFiles = ['pyproject.toml', 'requirements.txt', 'Pipfile'].filter((file) =>
      rootFiles.has(file),
    );
    if (pythonConfigFiles.length > 0) {
      const pythonDeps = new Set<string>();
      const validPythonEvidence: string[] = [];

      for (const file of pythonConfigFiles) {
        const raw = await safeReadText(join(resolvedPath, file));
        if (raw && raw.trim().length > 0) {
          validPythonEvidence.push(file);
          for (const dep of extractPythonDependencies(raw)) {
            pythonDeps.add(dep);
          }
        }
      }

      if (validPythonEvidence.length > 0) {
        languages.add('Python');
        addTechnology(detected, 'Python', 'language', 'high', validPythonEvidence);

        if (pythonDeps.has('django') || rootFiles.has('manage.py')) {
          const evidence = pythonDeps.has('django') ? ['django'] : ['manage.py'];
          addTechnology(detected, 'Django', 'backend', 'high', evidence);
        }
        if (pythonDeps.has('flask')) {
          addTechnology(detected, 'Flask', 'backend', 'high', ['flask']);
        }
        if (pythonDeps.has('fastapi')) {
          addTechnology(detected, 'FastAPI', 'backend', 'high', ['fastapi']);
        }
        if (pythonDeps.has('streamlit')) {
          addTechnology(detected, 'Streamlit', 'data', 'high', ['streamlit']);
        }
      }
    }

    // 3. PHP / Laravel
    if (rootFiles.has('composer.json')) {
      const rawComposer = await safeReadText(join(resolvedPath, 'composer.json'));
      if (rawComposer) {
        try {
          const parsed: unknown = JSON.parse(rawComposer);
          if (typeof parsed === 'object' && parsed !== null) {
            languages.add('PHP');
            addTechnology(detected, 'PHP', 'language', 'high', ['composer.json']);
            const requireMap =
              'require' in parsed && typeof parsed.require === 'object' && parsed.require !== null
                ? (parsed.require as Record<string, unknown>)
                : {};
            if ('laravel/framework' in requireMap || rootFiles.has('artisan')) {
              const evidence =
                'laravel/framework' in requireMap
                  ? ['composer.json:laravel/framework']
                  : ['artisan'];
              addTechnology(detected, 'Laravel', 'backend', 'high', evidence);
            }
          }
        } catch {
          // Ignore malformed composer.json.
        }
      }
    }

    // 4. Java / Spring Boot
    const javaManifests = ['pom.xml', 'build.gradle', 'build.gradle.kts'].filter((file) =>
      rootFiles.has(file),
    );
    if (javaManifests.length > 0) {
      languages.add('Java');
      addTechnology(detected, 'Java', 'language', 'high', javaManifests);

      for (const manifest of javaManifests) {
        const raw = await safeReadText(join(resolvedPath, manifest));
        if (raw && /spring-boot|org\.springframework\.boot/i.test(raw)) {
          addTechnology(detected, 'Spring Boot', 'backend', 'high', [manifest]);
          break;
        }
      }
    }

    // 5. Go
    if (rootFiles.has('go.mod')) {
      const rawGoMod = await safeReadText(join(resolvedPath, 'go.mod'));
      if (rawGoMod && /^\s*module\s+\S+/m.test(rawGoMod)) {
        languages.add('Go');
        addTechnology(detected, 'Go', 'language', 'high', ['go.mod']);
      }
    }

    // 6. Rust
    if (rootFiles.has('Cargo.toml')) {
      const rawCargo = await safeReadText(join(resolvedPath, 'Cargo.toml'));
      if (rawCargo && (/\[package\]/i.test(rawCargo) || /\[workspace\]/i.test(rawCargo))) {
        languages.add('Rust');
        addTechnology(detected, 'Rust', 'language', 'high', ['Cargo.toml']);
      }
    }

    // 7. Ruby / Ruby on Rails
    if (rootFiles.has('Gemfile')) {
      const rawGemfile = await safeReadText(join(resolvedPath, 'Gemfile'));
      if (rawGemfile && (/\bsource\b/.test(rawGemfile) || /\bgem\b/.test(rawGemfile))) {
        languages.add('Ruby');
        addTechnology(detected, 'Ruby', 'language', 'high', ['Gemfile']);
        if (/gem\s+['"]rails['"]/i.test(rawGemfile)) {
          addTechnology(detected, 'Ruby on Rails', 'fullstack', 'high', ['Gemfile:rails']);
        }
      }
    }

    const technologies = [...detected.values()].sort((a, b) => {
      const idxA = PRIMARY_PRIORITY.indexOf(a.name);
      const idxB = PRIMARY_PRIORITY.indexOf(b.name);
      const rankA = idxA === -1 ? Number.MAX_SAFE_INTEGER : idxA;
      const rankB = idxB === -1 ? Number.MAX_SAFE_INTEGER : idxB;
      return rankA - rankB || a.name.localeCompare(b.name);
    });

    const primaryTechnology = technologies[0]?.name ?? null;
    const techNames = new Set(technologies.map((tech) => tech.name));

    return {
      primaryTechnology,
      technologies,
      languages: [...languages].sort((a, b) => a.localeCompare(b)),
      recommendedProviders: computeRecommendedProviders(techNames),
    };
  }
}

export function createFrameworkDetector(): FrameworkDetector {
  return new DefaultFrameworkDetector();
}
