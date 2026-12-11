export type OsbornCommandName =
  | 'start'
  | 'analyze'
  | 'publish'
  | 'update'
  | 'branches'
  | 'auth';

/**
 * Planned deployment providers for future platform integrations.
 */
export type DeploymentProvider = 'vercel' | 'netlify' | 'render';

/**
 * Extensible contract for future deployment platform adapters.
 */
export interface DeploymentProviderAdapter {
  readonly provider: DeploymentProvider;
  readonly displayName: string;
}

export interface CommandDefinition {
  readonly name: OsbornCommandName;
  readonly description: string;
}

export type MainMenuAction =
  | 'publish'
  | 'update'
  | 'branches'
  | 'auth'
  | 'analyze'
  | 'settings'
  | 'exit';

export type PlaceholderScreenAction = Exclude<
  MainMenuAction,
  'exit' | 'analyze' | 'auth' | 'publish' | 'update' | 'branches'
>;

export type VisitedScreenAction = Exclude<MainMenuAction, 'exit'>;

export type ScreenNavigationChoice = 'back' | 'exit';

export type NavigationExitReason =
  | 'exit'
  | 'cancelled'
  | 'non-interactive'
  | 'max-iterations';

export interface MenuOption<TValue extends string> {
  readonly value: TValue;
  readonly label: string;
  readonly hint: string;
}

export interface PlaceholderScreenContent {
  readonly id: PlaceholderScreenAction;
  readonly title: string;
  readonly summary: string;
  readonly upcomingFeatures?: readonly string[];
  readonly statusMessage: string;
}

export interface NavigationResult {
  readonly reason: NavigationExitReason;
  readonly visitedScreens: readonly VisitedScreenAction[];
}

export type ProjectType =
  | 'node'
  | 'python'
  | 'rust'
  | 'go'
  | 'java'
  | 'php'
  | 'ruby'
  | 'web'
  | 'unknown';

export interface LargeDirectoryInfo {
  readonly path: string;
  readonly entryCount: number;
  readonly reason: 'generated' | 'large';
}

export interface ProjectInfo {
  readonly path: string;
  readonly name: string;
  readonly accessible: boolean;
  readonly hasFiles: boolean;
  readonly fileCount: number;
  readonly isSoftwareProject: boolean;
  readonly projectType: ProjectType;
  readonly configFiles: readonly string[];
  readonly largeDirectories: readonly LargeDirectoryInfo[];
  readonly nestedProjects: readonly string[];
  readonly error?: string;
}

export type RemoteTransport = 'https' | 'ssh' | 'git' | 'file' | 'unknown';

export interface RemoteInfo {
  readonly name: string;
  readonly url: string;
  readonly transport: RemoteTransport;
  readonly isGitHub: boolean;
  readonly owner?: string;
  readonly repository?: string;
}

export interface GitInfo {
  readonly isInstalled: boolean;
  readonly version?: string;
  readonly isRepository: boolean;
  readonly repositoryRoot?: string;
  readonly isNestedRepository: boolean;
  readonly hasCommits: boolean;
  readonly currentBranch: string | null;
  readonly isDetachedHead: boolean;
  readonly modifiedFiles: readonly string[];
  readonly untrackedFiles: readonly string[];
  readonly deletedFiles: readonly string[];
  readonly stagedFiles: readonly string[];
  readonly hasUncommittedChanges: boolean;
  readonly unpushedCommits: number | null;
  readonly remotes: readonly RemoteInfo[];
  readonly hasGitHubRemote: boolean;
  readonly diagnostic?: string;
}

export type TechnologyCategory =
  | 'frontend'
  | 'backend'
  | 'fullstack'
  | 'runtime'
  | 'language'
  | 'build-tool'
  | 'data';

export interface DetectedTechnology {
  readonly name: string;
  readonly category: TechnologyCategory;
  readonly confidence: 'high' | 'medium';
  readonly evidence: readonly string[];
}

export interface FrameworkInfo {
  readonly primaryTechnology: string | null;
  readonly technologies: readonly DetectedTechnology[];
  readonly languages: readonly string[];
  readonly recommendedProviders: readonly DeploymentProvider[];
}

export type SecretSeverity = 'high' | 'medium' | 'low';

export type SecretRiskType =
  | 'env-file'
  | 'private-key'
  | 'certificate'
  | 'credentials-file'
  | 'api-key'
  | 'access-token'
  | 'password';

export interface SecretFinding {
  readonly filePath: string;
  readonly rule: string;
  readonly riskType: SecretRiskType;
  readonly severity: SecretSeverity;
  readonly reason: string;
}

export interface SecretDetectionResult {
  readonly scannedFilesCount: number;
  readonly skippedDirectories: readonly string[];
  readonly findings: readonly SecretFinding[];
  readonly hasSecrets: boolean;
  readonly truncated: boolean;
}

export interface DetectorError {
  readonly detector: 'project' | 'git' | 'framework' | 'secrets';
  readonly message: string;
}

export interface ProjectAnalysisResult {
  readonly analyzedAt: string;
  readonly targetPath: string;
  readonly project: ProjectInfo;
  readonly git: GitInfo;
  readonly framework: FrameworkInfo;
  readonly secrets: SecretDetectionResult;
  readonly errors: readonly DetectorError[];
}

export type AuthErrorCode =
  | 'AUTH_CLIENT_ID_MISSING'
  | 'AUTH_EXPIRED_TOKEN'
  | 'AUTH_ACCESS_DENIED'
  | 'AUTH_CANCELLED'
  | 'AUTH_NETWORK_ERROR'
  | 'AUTH_INVALID_TOKEN'
  | 'AUTH_USER_NOT_FOUND'
  | 'AUTH_INSUFFICIENT_PERMISSIONS'
  | 'AUTH_POLL_LIMIT_REACHED'
  | 'CREDENTIAL_STORE_UNAVAILABLE'
  | 'CREDENTIAL_STORE_ERROR';

export interface GitHubUserProfile {
  readonly id: number;
  readonly login: string;
  readonly name: string | null;
  readonly avatarUrl: string | null;
  readonly profileUrl: string;
}

export interface GitHubPermissionsInfo {
  readonly grantedScopes: readonly string[];
  readonly requiredScopes: readonly string[];
  readonly missingScopes: readonly string[];
  readonly hasRequiredScopes: boolean;
}

export interface GitHubConnectionCheck {
  readonly reachable: boolean;
  readonly authenticated: boolean;
  readonly user?: GitHubUserProfile;
  readonly permissions?: GitHubPermissionsInfo;
  readonly errorCode?: AuthErrorCode;
  readonly error?: string;
}

export interface StoredGitHubSession {
  readonly token: string;
  readonly tokenType: string;
  readonly scopes: readonly string[];
  readonly authenticatedAt: string;
}

export interface DeviceCodeResponse {
  readonly deviceCode: string;
  readonly userCode: string;
  readonly verificationUri: string;
  readonly expiresIn: number;
  readonly interval: number;
}

export interface AuthStatus {
  readonly authenticated: boolean;
  readonly user?: GitHubUserProfile;
  readonly permissions?: GitHubPermissionsInfo;
  readonly needsReauthorization?: boolean;
  readonly errorCode?: AuthErrorCode;
  readonly message?: string;
}

export type DisconnectedAuthMenuAction = 'login' | 'check' | 'back';

export type ConnectedAuthMenuAction = 'profile' | 'permissions' | 'logout' | 'back';

export type AuthFlowExitReason = 'back' | 'cancelled' | 'non-interactive';

export type RepositoryVisibility = 'public' | 'private';

export interface RepositoryConfig {
  readonly name: string;
  readonly description: string;
  readonly visibility: RepositoryVisibility;
}

export interface CreatedGitHubRepository {
  readonly id: number;
  readonly name: string;
  readonly fullName: string;
  readonly owner: string;
  readonly visibility: RepositoryVisibility;
  readonly htmlUrl: string;
  readonly cloneUrl: string;
  readonly defaultBranch: string;
}

export interface GitignorePreparationPlan {
  readonly exists: boolean;
  readonly existingEntries: readonly string[];
  readonly suggestedAdditions: readonly string[];
}

export interface SecurityAuditSummary {
  readonly findings: readonly SecretFinding[];
  readonly trackedSecretFiles: readonly string[];
  readonly unignoredSecretFiles: readonly string[];
  readonly ignoredSecretFiles: readonly string[];
  readonly hasBlockingHistoryRisk: boolean;
  readonly hasUnignoredSecrets: boolean;
}

export type PublicationErrorCode =
  | AuthErrorCode
  | 'GIT_NOT_INSTALLED'
  | 'PROJECT_INACCESSIBLE'
  | 'PROJECT_EMPTY'
  | 'SECRETS_DETECTED'
  | 'SECRETS_IN_GIT_HISTORY'
  | 'INVALID_REPO_NAME'
  | 'REPO_ALREADY_EXISTS'
  | 'REPO_CREATION_FAILED'
  | 'GIT_INIT_FAILED'
  | 'REMOTE_CONFLICT'
  | 'BRANCH_CONFLICT'
  | 'COMMIT_FAILED'
  | 'EMPTY_COMMIT_AVOIDED'
  | 'PUSH_FAILED'
  | 'PUBLICATION_CANCELLED';

export type PostPublishAction = 'open-browser' | 'menu' | 'exit';

export type PublishFlowExitReason =
  | 'back'
  | 'exit'
  | 'cancelled'
  | 'non-interactive';

export interface PublicationStepsSummary {
  readonly analyzed: boolean;
  readonly securityVerified: boolean;
  readonly repositoryCreated: boolean;
  readonly commitPrepared: boolean;
  readonly commitReused: boolean;
  readonly pushed: boolean;
}

export interface PublicationResult {
  readonly status: 'published' | 'cancelled' | 'blocked' | 'failed' | 'partial';
  readonly steps: PublicationStepsSummary;
  readonly repository?: CreatedGitHubRepository;
  readonly accountLogin?: string;
  readonly branch?: string;
  readonly errorCode?: PublicationErrorCode;
  readonly errorMessage?: string;
  readonly canResumePush?: boolean;
}

export interface RenamedFileEntry {
  readonly from: string;
  readonly to: string;
}

export interface WorkingTreeChanges {
  readonly modified: readonly string[];
  readonly added: readonly string[];
  readonly deleted: readonly string[];
  readonly renamed: readonly RenamedFileEntry[];
  readonly totalChanges: number;
  readonly hasChanges: boolean;
}

export interface RemoteSyncStatus {
  readonly remoteBranchExists: boolean;
  readonly ahead: number;
  readonly behind: number;
  readonly diverged: boolean;
  readonly upToDate: boolean;
}

export interface UpdateRepositorySummary {
  readonly projectName: string;
  readonly path: string;
  readonly branch: string;
  readonly remote: RemoteInfo;
  readonly changes: WorkingTreeChanges;
  readonly sync: RemoteSyncStatus;
}

export type UpdateErrorCode =
  | PublicationErrorCode
  | 'NOT_A_GIT_REPOSITORY'
  | 'NO_ORIGIN_REMOTE'
  | 'DETACHED_HEAD'
  | 'NO_CHANGES_TO_PUSH'
  | 'REMOTE_REPO_INACCESSIBLE'
  | 'REMOTE_DIVERGED'
  | 'SYNC_CONFLICT';

export type DivergenceResolutionAction = 'pull-merge' | 'cancel';

export type UpdateFlowExitReason =
  | 'back'
  | 'exit'
  | 'cancelled'
  | 'non-interactive';

export interface UpdateResult {
  readonly status: 'updated' | 'up-to-date' | 'blocked' | 'cancelled' | 'failed';
  readonly branch?: string;
  readonly remote?: RemoteInfo;
  readonly accountLogin?: string;
  readonly commitCreated: boolean;
  readonly commitHash?: string;
  readonly pushedCommits: number;
  readonly syncedRemoteChanges: boolean;
  readonly errorCode?: UpdateErrorCode;
  readonly errorMessage?: string;
}

export type BranchMenuAction =
  | 'list'
  | 'create'
  | 'switch'
  | 'merge'
  | 'delete'
  | 'publish-branch'
  | 'back';

export type BranchFlowExitReason = 'back' | 'cancelled' | 'non-interactive';

export interface LocalBranchInfo {
  readonly name: string;
  readonly isCurrent: boolean;
  readonly isDefault: boolean;
  readonly tracking?: string;
  readonly hasUnmergedCommits: boolean;
}

export interface RemoteBranchInfo {
  readonly remote: string;
  readonly name: string;
  readonly fullName: string;
  readonly isDefault: boolean;
  readonly hasLocalMatch: boolean;
}

export interface BranchOverview {
  readonly currentBranch: string | null;
  readonly isDetachedHead: boolean;
  readonly defaultBranch: string | null;
  readonly localBranches: readonly LocalBranchInfo[];
  readonly remoteBranches: readonly RemoteBranchInfo[];
  readonly localOnlyBranches: readonly string[];
  readonly remoteOnlyBranches: readonly string[];
  readonly hasOriginRemote: boolean;
}

export interface MergeBranchResult {
  readonly merged: boolean;
  readonly fastForward: boolean;
  readonly alreadyUpToDate: boolean;
  readonly conflictedFiles: readonly string[];
}

export interface BranchMergeCheckResult {
  readonly merged: boolean;
  readonly unmergedCommitCount: number;
  readonly referenceBranch: string;
}

export type BranchErrorCode =
  | UpdateErrorCode
  | 'INVALID_BRANCH_NAME'
  | 'BRANCH_ALREADY_EXISTS'
  | 'BRANCH_NOT_FOUND'
  | 'DIRTY_WORKING_TREE'
  | 'MERGE_CONFLICT'
  | 'MERGE_FAILED'
  | 'CANNOT_DELETE_ACTIVE_BRANCH'
  | 'CANNOT_DELETE_DEFAULT_BRANCH'
  | 'BRANCH_NOT_MERGED'
  | 'BRANCH_DELETE_FAILED';

export interface BranchOperationResult {
  readonly ok: boolean;
  readonly message: string;
  readonly errorCode?: BranchErrorCode;
  readonly conflictedFiles?: readonly string[];
  readonly overview?: BranchOverview;
}




