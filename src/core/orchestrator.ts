import type {
  AuthFlowExitReason,
  BranchFlowExitReason,
  MainMenuAction,
  NavigationResult,
  PlaceholderScreenAction,
  PlaceholderScreenContent,
  ProjectAnalysisResult,
  PublishFlowExitReason,
  ScreenNavigationChoice,
  UpdateFlowExitReason,
  VisitedScreenAction,
} from '../types/index.js';

export interface Orchestrator {
  readonly name: 'orchestrator';
  start(): Promise<NavigationResult>;
}

export interface OrchestratorUI {
  showWelcome(version: string): void;
  selectMainMenuAction(lastAction?: VisitedScreenAction): Promise<MainMenuAction | null>;
  showPlaceholderScreen(screen: PlaceholderScreenContent): void;
  analyzeProject?: () => Promise<ProjectAnalysisResult>;
  showProjectAnalysis?: (analysis: ProjectAnalysisResult) => void;
  runAuthFlow?: () => Promise<AuthFlowExitReason>;
  runPublishFlow?: () => Promise<PublishFlowExitReason>;
  runUpdateFlow?: () => Promise<UpdateFlowExitReason>;
  runBranchesFlow?: () => Promise<BranchFlowExitReason>;
  promptAfterScreen(): Promise<ScreenNavigationChoice | null>;
  showGoodbye(): void;
  showCancelled(): void;
}

export interface AppOrchestratorOptions {
  readonly ui: OrchestratorUI;
  readonly version: string;
  readonly maxIterations?: number;
}

export const PLACEHOLDER_SCREENS: Readonly<
  Record<PlaceholderScreenAction, PlaceholderScreenContent>
> = {
  settings: {
    id: 'settings',
    title: "Paramètres d'OSBORN",
    summary:
      "Cet espace présentera les futurs réglages d'OSBORN pour adapter l'outil à votre façon de travailler :",
    upcomingFeatures: [
      'Branche par défaut et préférences de synchronisation',
      "Préférences d'affichage du terminal",
      'Futures intégrations de déploiement (Vercel, Netlify, Render)',
    ],
    statusMessage: 'Fonctionnalité en cours de développement.',
  },
};

export function getPlaceholderScreen(
  action: PlaceholderScreenAction,
): PlaceholderScreenContent {
  return PLACEHOLDER_SCREENS[action];
}

const DEFAULT_MAX_ITERATIONS = 1000;

export class AppOrchestrator implements Orchestrator {
  public readonly name = 'orchestrator' as const;

  private readonly ui: OrchestratorUI;
  private readonly version: string;
  private readonly maxIterations: number;

  public constructor(options: AppOrchestratorOptions) {
    this.ui = options.ui;
    this.version = options.version;
    this.maxIterations = Math.max(1, options.maxIterations ?? DEFAULT_MAX_ITERATIONS);
  }

  public async start(): Promise<NavigationResult> {
    const visitedScreens: VisitedScreenAction[] = [];
    let lastAction: VisitedScreenAction | undefined;
    let iterations = 0;

    this.ui.showWelcome(this.version);

    while (iterations < this.maxIterations) {
      iterations += 1;

      const selectedAction = await this.ui.selectMainMenuAction(lastAction);

      if (selectedAction === null) {
        this.ui.showCancelled();
        return {
          reason: 'cancelled',
          visitedScreens,
        };
      }

      if (selectedAction === 'exit') {
        this.ui.showGoodbye();
        return {
          reason: 'exit',
          visitedScreens,
        };
      }

      visitedScreens.push(selectedAction);
      lastAction = selectedAction;

      if (selectedAction === 'auth') {
        if (this.ui.runAuthFlow) {
          const authOutcome = await this.ui.runAuthFlow();
          if (authOutcome === 'cancelled') {
            this.ui.showCancelled();
            return {
              reason: 'cancelled',
              visitedScreens,
            };
          }
          continue;
        }
        continue;
      }

      if (selectedAction === 'publish') {
        if (this.ui.runPublishFlow) {
          const publishOutcome = await this.ui.runPublishFlow();
          if (publishOutcome === 'cancelled') {
            this.ui.showCancelled();
            return {
              reason: 'cancelled',
              visitedScreens,
            };
          }
          if (publishOutcome === 'exit') {
            this.ui.showGoodbye();
            return {
              reason: 'exit',
              visitedScreens,
            };
          }
          continue;
        }
        continue;
      }

      if (selectedAction === 'update') {
        if (this.ui.runUpdateFlow) {
          const updateOutcome = await this.ui.runUpdateFlow();
          if (updateOutcome === 'cancelled') {
            this.ui.showCancelled();
            return {
              reason: 'cancelled',
              visitedScreens,
            };
          }
          if (updateOutcome === 'exit') {
            this.ui.showGoodbye();
            return {
              reason: 'exit',
              visitedScreens,
            };
          }
          continue;
        }
        continue;
      }

      if (selectedAction === 'branches') {
        if (this.ui.runBranchesFlow) {
          const branchOutcome = await this.ui.runBranchesFlow();
          if (branchOutcome === 'cancelled') {
            this.ui.showCancelled();
            return {
              reason: 'cancelled',
              visitedScreens,
            };
          }
          continue;
        }
        continue;
      }

      if (selectedAction === 'analyze') {
        if (this.ui.analyzeProject && this.ui.showProjectAnalysis) {
          const analysis = await this.ui.analyzeProject();
          this.ui.showProjectAnalysis(analysis);
        }
      } else {
        const screen = getPlaceholderScreen(selectedAction);
        this.ui.showPlaceholderScreen(screen);
      }

      const nextStep = await this.ui.promptAfterScreen();

      if (nextStep === null) {
        this.ui.showCancelled();
        return {
          reason: 'cancelled',
          visitedScreens,
        };
      }

      if (nextStep === 'exit') {
        this.ui.showGoodbye();
        return {
          reason: 'exit',
          visitedScreens,
        };
      }
    }

    this.ui.showGoodbye();
    return {
      reason: 'max-iterations',
      visitedScreens,
    };
  }
}
