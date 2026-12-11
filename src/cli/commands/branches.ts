import type { Readable, Writable } from 'node:stream';

import {
  createBranchManager,
  type BranchManager,
} from '../../core/branch-manager.js';
import {
  displayBranchOverview,
  displayMergeConflicts,
  displayMergeSummary,
  promptBranchMenu,
  promptDeleteScope,
  promptNewBranchName,
  promptRemoteDeleteConfirmation,
  promptSelectBranch,
} from '../../prompts/branches.js';
import { promptYesNoConfirmation } from '../../prompts/confirmation.js';
import type { PromptIOOptions } from '../../prompts/main-menu.js';
import type {
  BranchFlowExitReason,
  BranchMenuAction,
  BranchOverview,
  CommandDefinition,
} from '../../types/index.js';
import { createTerminalLogger, type TerminalLogger } from '../../utils/logger.js';

export const branchesCommand: CommandDefinition = {
  name: 'branches',
  description: 'Gérer les branches Git de manière interactive',
};

export interface BranchesFlowUI {
  showOverview(overview: BranchOverview): void;
  selectMenuAction(): Promise<BranchMenuAction | null>;
  promptNewBranchName(): Promise<string | null>;
  selectBranch(
    message: string,
    options: readonly { readonly value: string; readonly label: string; readonly hint?: string }[],
    initialValue?: string,
  ): Promise<string | null>;
  confirmYesNo(message: string, defaultYes?: boolean): Promise<boolean | null>;
  showMergeSummary(sourceBranch: string, targetBranch: string): void;
  showMergeConflicts(
    sourceBranch: string,
    targetBranch: string,
    conflictedFiles: readonly string[],
  ): void;
  selectDeleteScope(hasRemoteCandidates: boolean): Promise<'local' | 'remote' | 'cancel' | null>;
  confirmRemoteDelete(branchName: string): Promise<boolean | null>;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface RunBranchesFlowOptions {
  readonly cwd?: string;
  readonly branchManager?: BranchManager;
  readonly logger?: TerminalLogger;
  readonly ui?: BranchesFlowUI;
  readonly io?: PromptIOOptions;
  readonly maxIterations?: number;
}

export interface RunBranchesCommandOptions extends RunBranchesFlowOptions {
  readonly input?: Readable & { isTTY?: boolean };
  readonly output?: Writable & { isTTY?: boolean };
  readonly forceInteractive?: boolean;
}

const DEFAULT_MAX_BRANCH_ITERATIONS = 100;

export function createTerminalBranchesUI(
  logger: TerminalLogger,
  io?: PromptIOOptions,
): BranchesFlowUI {
  return {
    showOverview: (overview) => displayBranchOverview(overview, logger),
    selectMenuAction: () => promptBranchMenu(io),
    promptNewBranchName: () => promptNewBranchName(io),
    selectBranch: (message, options, initialValue) =>
      promptSelectBranch(message, options, initialValue, io),
    confirmYesNo: (message, defaultYes = true) =>
      promptYesNoConfirmation(message, defaultYes, io),
    showMergeSummary: (source, target) => displayMergeSummary(source, target, logger),
    showMergeConflicts: (source, target, files) =>
      displayMergeConflicts(source, target, files, logger),
    selectDeleteScope: (hasRemoteCandidates) =>
      promptDeleteScope(hasRemoteCandidates, io),
    confirmRemoteDelete: (branchName) =>
      promptRemoteDeleteConfirmation(branchName, io),
    info: (message) => logger.info(message),
    warn: (message) => logger.warn(message),
    error: (message) => logger.error(message),
  };
}

export async function runBranchesListCommand(options?: {
  readonly cwd?: string;
  readonly branchManager?: BranchManager;
  readonly logger?: TerminalLogger;
  readonly refreshRemote?: boolean;
}): Promise<BranchOverview | null> {
  const cwd = options?.cwd ?? process.cwd();
  const manager = options?.branchManager ?? createBranchManager();
  const logger = options?.logger ?? createTerminalLogger();

  const ready = await manager.ensureRepositoryReady(cwd);
  if (!ready.ok) {
    logger.warn(ready.message);
    return null;
  }

  const { overview, remoteWarning } = await manager.getBranchesOverview(cwd, {
    refreshRemote: options?.refreshRemote ?? false,
  });
  if (remoteWarning) {
    logger.warn(remoteWarning);
  }
  displayBranchOverview(overview, logger);
  return overview;
}

export async function runBranchesFlow(
  options: RunBranchesFlowOptions = {},
): Promise<BranchFlowExitReason> {
  const cwd = options.cwd ?? process.cwd();
  const manager = options.branchManager ?? createBranchManager();
  const logger = options.logger ?? createTerminalLogger();
  const ui = options.ui ?? createTerminalBranchesUI(logger, options.io);
  const maxIterations = Math.max(
    1,
    options.maxIterations ?? DEFAULT_MAX_BRANCH_ITERATIONS,
  );

  const ready = await manager.ensureRepositoryReady(cwd);
  if (!ready.ok) {
    ui.warn(ready.message);
    return 'back';
  }

  let iterations = 0;

  while (iterations < maxIterations) {
    iterations += 1;

    const action = await ui.selectMenuAction();
    if (action === null) {
      return 'cancelled';
    }
    if (action === 'back') {
      return 'back';
    }

    if (action === 'list') {
      const { overview, remoteWarning } = await manager.getBranchesOverview(cwd, {
        refreshRemote: true,
        signal: options.io?.signal,
      });
      if (remoteWarning) {
        ui.warn(remoteWarning);
      }
      ui.showOverview(overview);
      continue;
    }

    if (action === 'create') {
      const { overview } = await manager.getBranchesOverview(cwd);
      const newName = await ui.promptNewBranchName();
      if (newName === null) {
        return 'cancelled';
      }

      const startCandidates: Array<{ value: string; label: string; hint?: string }> = [
        ...overview.localBranches.map((branch) => ({
          value: branch.name,
          label: branch.name,
          hint: branch.isCurrent
            ? 'Branche active'
            : branch.isDefault
              ? 'Branche par défaut'
              : 'Branche locale',
        })),
        ...overview.remoteBranches
          .filter((remoteBranch) => !remoteBranch.hasLocalMatch)
          .map((remoteBranch) => ({
            value: remoteBranch.fullName,
            label: remoteBranch.fullName,
            hint: 'Branche distante',
          })),
      ];

      let startPoint: string | undefined;
      if (startCandidates.length > 0) {
        const selectedStart = await ui.selectBranch(
          'Choisissez la branche de départ :',
          startCandidates,
          overview.currentBranch ?? overview.defaultBranch ?? undefined,
        );
        if (selectedStart === null) {
          return 'cancelled';
        }
        startPoint = selectedStart;
      }

      const confirmed = await ui.confirmYesNo(
        `Créer la branche "${newName}"${startPoint ? ` depuis "${startPoint}"` : ''} ?`,
        true,
      );
      if (confirmed === null) {
        return 'cancelled';
      }
      if (!confirmed) {
        ui.info('Création de branche annulée.');
        continue;
      }

      const switchAfter = await ui.confirmYesNo(
        `Basculer immédiatement sur "${newName}" après création ?`,
        true,
      );
      if (switchAfter === null) {
        return 'cancelled';
      }

      const result = await manager.createBranch(cwd, {
        name: newName,
        startPoint,
        switchAfter,
      });
      if (result.ok) {
        ui.info(result.message);
      } else {
        ui.error(result.message);
      }
      continue;
    }

    if (action === 'switch') {
      const { overview } = await manager.getBranchesOverview(cwd);
      const targets: Array<{ value: string; label: string; hint?: string }> = [
        ...overview.localBranches
          .filter((branch) => !branch.isCurrent)
          .map((branch) => ({
            value: branch.name,
            label: branch.name,
            hint: branch.isDefault ? 'Locale (défaut)' : 'Branche locale',
          })),
        ...overview.remoteBranches
          .filter((remoteBranch) => !remoteBranch.hasLocalMatch)
          .map((remoteBranch) => ({
            value: remoteBranch.fullName,
            label: remoteBranch.fullName,
            hint: 'Créer un suivi local depuis origin',
          })),
      ];

      if (targets.length === 0) {
        ui.info('Aucune autre branche disponible pour basculer.');
        continue;
      }

      const selected = await ui.selectBranch(
        'Sélectionnez la branche vers laquelle basculer :',
        targets,
      );
      if (selected === null) {
        return 'cancelled';
      }

      const result = await manager.switchBranch(cwd, selected);
      if (result.ok) {
        ui.info(result.message);
      } else {
        ui.warn(result.message);
      }
      continue;
    }

    if (action === 'merge') {
      const { overview } = await manager.getBranchesOverview(cwd);
      if (overview.localBranches.length < 2) {
        ui.warn('Il faut au moins deux branches locales pour effectuer une fusion.');
        continue;
      }

      const sourceBranch = await ui.selectBranch(
        'Choisissez la branche source (à fusionner) :',
        overview.localBranches.map((branch) => ({
          value: branch.name,
          label: branch.name,
          hint: branch.hasUnmergedCommits
            ? 'Contient des commits non fusionnés'
            : branch.isCurrent
              ? 'Branche active'
              : 'Branche locale',
        })),
      );
      if (sourceBranch === null) {
        return 'cancelled';
      }

      const targetOptions = overview.localBranches
        .filter((branch) => branch.name !== sourceBranch)
        .map((branch) => ({
          value: branch.name,
          label: branch.name,
          hint: branch.isDefault ? 'Branche par défaut' : 'Branche locale',
        }));

      const targetBranch = await ui.selectBranch(
        'Choisissez la branche de destination (qui recevra les commits) :',
        targetOptions,
        overview.defaultBranch && overview.defaultBranch !== sourceBranch
          ? overview.defaultBranch
          : undefined,
      );
      if (targetBranch === null) {
        return 'cancelled';
      }

      ui.showMergeSummary(sourceBranch, targetBranch);
      const confirmed = await ui.confirmYesNo(
        `Confirmer la fusion de "${sourceBranch}" dans "${targetBranch}" ?`,
        true,
      );
      if (confirmed === null) {
        return 'cancelled';
      }
      if (!confirmed) {
        ui.info('Fusion annulée.');
        continue;
      }

      const result = await manager.mergeBranches(cwd, {
        sourceBranch,
        targetBranch,
      });

      if (result.ok) {
        ui.info(result.message);
      } else if (
        result.errorCode === 'MERGE_CONFLICT' &&
        result.conflictedFiles &&
        result.conflictedFiles.length > 0
      ) {
        ui.showMergeConflicts(sourceBranch, targetBranch, result.conflictedFiles);
      } else {
        ui.error(result.message);
      }
      continue;
    }

    if (action === 'delete') {
      const { overview } = await manager.getBranchesOverview(cwd);
      const remoteDeletable = overview.remoteBranches.filter(
        (remoteBranch) => remoteBranch.remote === 'origin' && !remoteBranch.isDefault,
      );

      const scope = await ui.selectDeleteScope(remoteDeletable.length > 0);
      if (scope === null) {
        return 'cancelled';
      }
      if (scope === 'cancel') {
        continue;
      }

      if (scope === 'local') {
        const localCandidates = overview.localBranches.filter(
          (branch) => !branch.isCurrent && !branch.isDefault,
        );
        if (localCandidates.length === 0) {
          ui.warn(
            'Aucune branche locale supprimable (la branche active et la branche par défaut sont protégées).',
          );
          continue;
        }

        const targetBranch = await ui.selectBranch(
          'Choisissez la branche locale à supprimer :',
          localCandidates.map((branch) => ({
            value: branch.name,
            label: branch.name,
            hint: branch.hasUnmergedCommits
              ? 'Attention : commits non fusionnés (suppression refusée par sécurité)'
              : 'Branche fusionnée',
          })),
        );
        if (targetBranch === null) {
          return 'cancelled';
        }

        const confirmed = await ui.confirmYesNo(
          `Confirmer la suppression de la branche locale "${targetBranch}" ?`,
          false,
        );
        if (confirmed === null) {
          return 'cancelled';
        }
        if (!confirmed) {
          ui.info('Suppression annulée.');
          continue;
        }

        const result = await manager.deleteLocalBranch(cwd, targetBranch);
        if (result.ok) {
          ui.info(result.message);
        } else {
          ui.error(result.message);
        }
        continue;
      }

      if (scope === 'remote') {
        const targetRemote = await ui.selectBranch(
          'Choisissez la branche distante à supprimer sur GitHub (origin) :',
          remoteDeletable.map((remoteBranch) => ({
            value: remoteBranch.name,
            label: remoteBranch.fullName,
            hint: 'Branche distante',
          })),
        );
        if (targetRemote === null) {
          return 'cancelled';
        }

        const confirmed = await ui.confirmRemoteDelete(targetRemote);
        if (confirmed === null) {
          return 'cancelled';
        }
        if (!confirmed) {
          ui.info('Suppression distante annulée (le nom saisi ne correspond pas).');
          continue;
        }

        const result = await manager.deleteRemoteBranch(cwd, targetRemote, {
          signal: options.io?.signal,
        });
        if (result.ok) {
          ui.info(result.message);
        } else {
          ui.error(result.message);
        }
      }
      continue;
    }

    if (action === 'publish-branch') {
      const { overview } = await manager.getBranchesOverview(cwd);
      if (overview.localBranches.length === 0) {
        ui.warn('Aucune branche locale disponible à publier.');
        continue;
      }

      const branchToPublish = await ui.selectBranch(
        'Choisissez la branche locale à publier sur GitHub :',
        overview.localBranches.map((branch) => ({
          value: branch.name,
          label: branch.name,
          hint: branch.tracking
            ? `Déjà suivie par ${branch.tracking}`
            : 'Locale uniquement',
        })),
        overview.currentBranch ?? undefined,
      );
      if (branchToPublish === null) {
        return 'cancelled';
      }

      const confirmed = await ui.confirmYesNo(
        `Publier la branche "${branchToPublish}" vers GitHub (origin/${branchToPublish}) ?`,
        true,
      );
      if (confirmed === null) {
        return 'cancelled';
      }
      if (!confirmed) {
        ui.info('Publication de branche annulée.');
        continue;
      }

      const result = await manager.publishBranchToGitHub(cwd, branchToPublish, {
        signal: options.io?.signal,
      });
      if (result.ok) {
        ui.info(result.message);
      } else {
        ui.error(result.message);
      }
    }
  }

  return 'back';
}

export async function runBranchesCommand(
  options: RunBranchesCommandOptions = {},
): Promise<BranchFlowExitReason> {
  const logger = options.logger ?? createTerminalLogger();
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const isTTY = Boolean(input.isTTY && output.isTTY);

  if (!options.forceInteractive && !isTTY) {
    await runBranchesListCommand({
      cwd: options.cwd,
      branchManager: options.branchManager,
      logger,
      refreshRemote: false,
    });
    logger.warn(
      'Un terminal interactif (TTY) est requis pour gérer les branches de manière interactive.',
    );
    return 'non-interactive';
  }

  const abortController = new AbortController();
  const handleSigInt = (): void => {
    if (!abortController.signal.aborted) {
      abortController.abort();
    }
  };
  process.once('SIGINT', handleSigInt);

  try {
    return await runBranchesFlow({
      cwd: options.cwd,
      branchManager: options.branchManager,
      logger,
      ui: options.ui,
      io: {
        input,
        output,
        signal: abortController.signal,
      },
      maxIterations: options.maxIterations,
    });
  } finally {
    process.off('SIGINT', handleSigInt);
  }
}
