import { basename, resolve } from 'node:path';

import {
  createFrameworkDetector,
  type FrameworkDetector,
} from '../detectors/framework.detector.js';
import { createGitDetector, type GitDetector } from '../detectors/git.detector.js';
import {
  createProjectDetector,
  type ProjectDetector,
} from '../detectors/project.detector.js';
import {
  createSecretsDetector,
  type SecretsDetector,
} from '../detectors/secrets.detector.js';
import type {
  DetectorError,
  FrameworkInfo,
  GitInfo,
  ProjectAnalysisResult,
  ProjectInfo,
  SecretDetectionResult,
} from '../types/index.js';

export interface ProjectAnalyzer {
  readonly name: 'project-analyzer';
  analyze(cwd?: string): Promise<ProjectAnalysisResult>;
}

export interface ProjectAnalyzerDependencies {
  readonly projectDetector?: ProjectDetector;
  readonly gitDetector?: GitDetector;
  readonly frameworkDetector?: FrameworkDetector;
  readonly secretsDetector?: SecretsDetector;
}

function formatDetectorErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Erreur interne inattendue.';
}

function createFallbackProjectInfo(targetPath: string, errorMessage: string): ProjectInfo {
  return {
    path: targetPath,
    name: basename(targetPath) || targetPath,
    accessible: false,
    hasFiles: false,
    fileCount: 0,
    isSoftwareProject: false,
    projectType: 'unknown',
    configFiles: [],
    largeDirectories: [],
    nestedProjects: [],
    error: errorMessage,
  };
}

function createFallbackGitInfo(diagnostic: string): GitInfo {
  return {
    isInstalled: false,
    isRepository: false,
    isNestedRepository: false,
    hasCommits: false,
    currentBranch: null,
    isDetachedHead: false,
    modifiedFiles: [],
    untrackedFiles: [],
    deletedFiles: [],
    stagedFiles: [],
    hasUncommittedChanges: false,
    unpushedCommits: null,
    remotes: [],
    hasGitHubRemote: false,
    diagnostic,
  };
}

function createEmptyFrameworkInfo(): FrameworkInfo {
  return {
    primaryTechnology: null,
    technologies: [],
    languages: [],
    recommendedProviders: [],
  };
}

function createEmptySecretsResult(): SecretDetectionResult {
  return {
    scannedFilesCount: 0,
    skippedDirectories: [],
    findings: [],
    hasSecrets: false,
    truncated: false,
  };
}

export class DefaultProjectAnalyzer implements ProjectAnalyzer {
  public readonly name = 'project-analyzer' as const;

  private readonly projectDetector: ProjectDetector;
  private readonly gitDetector: GitDetector;
  private readonly frameworkDetector: FrameworkDetector;
  private readonly secretsDetector: SecretsDetector;

  public constructor(dependencies: ProjectAnalyzerDependencies = {}) {
    this.projectDetector = dependencies.projectDetector ?? createProjectDetector();
    this.gitDetector = dependencies.gitDetector ?? createGitDetector();
    this.frameworkDetector =
      dependencies.frameworkDetector ?? createFrameworkDetector();
    this.secretsDetector = dependencies.secretsDetector ?? createSecretsDetector();
  }

  public async analyze(cwd: string = process.cwd()): Promise<ProjectAnalysisResult> {
    const targetPath = resolve(cwd);
    const errors: DetectorError[] = [];

    let project: ProjectInfo;
    try {
      project = await this.projectDetector.detect(targetPath);
    } catch (error: unknown) {
      const message = formatDetectorErrorMessage(error);
      errors.push({ detector: 'project', message });
      project = createFallbackProjectInfo(targetPath, message);
    }

    const runGit = async (): Promise<GitInfo> => {
      try {
        return await this.gitDetector.detect(targetPath);
      } catch (error: unknown) {
        const message = formatDetectorErrorMessage(error);
        errors.push({ detector: 'git', message });
        return createFallbackGitInfo(`Analyse Git impossible : ${message}`);
      }
    };

    const runFramework = async (): Promise<FrameworkInfo> => {
      if (!project.accessible) {
        return createEmptyFrameworkInfo();
      }
      try {
        return await this.frameworkDetector.detect(targetPath);
      } catch (error: unknown) {
        const message = formatDetectorErrorMessage(error);
        errors.push({ detector: 'framework', message });
        return createEmptyFrameworkInfo();
      }
    };

    const runSecrets = async (): Promise<SecretDetectionResult> => {
      if (!project.accessible) {
        return createEmptySecretsResult();
      }
      try {
        return await this.secretsDetector.scan(targetPath);
      } catch (error: unknown) {
        const message = formatDetectorErrorMessage(error);
        errors.push({ detector: 'secrets', message });
        return createEmptySecretsResult();
      }
    };

    const [git, framework, secrets] = await Promise.all([
      runGit(),
      runFramework(),
      runSecrets(),
    ]);

    return {
      analyzedAt: new Date().toISOString(),
      targetPath,
      project,
      git,
      framework,
      secrets,
      errors,
    };
  }
}

export function createProjectAnalyzer(
  dependencies?: ProjectAnalyzerDependencies,
): ProjectAnalyzer {
  return new DefaultProjectAnalyzer(dependencies);
}
