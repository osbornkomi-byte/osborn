#!/usr/bin/env node

import { Command } from 'commander';

import { createTerminalLogger } from '../utils/logger.js';
import {
  authCommand,
  runAuthCommand,
  runAuthStatusCommand,
} from './commands/auth.js';
import {
  branchesCommand,
  runBranchesCommand,
  runBranchesListCommand,
} from './commands/branches.js';
import { publishCommand, runPublishCommand } from './commands/publish.js';
import {
  analyzeCommand,
  readAppVersion,
  runAnalyzeCommand,
  runStartCommand,
  startCommand,
} from './commands/start.js';
import { runUpdateCommand, updateCommand } from './commands/update.js';

export function createCliProgram(): Command {
  const program = new Command();

  program
    .name('osborn')
    .description('Interface CLI interactive pour simplifier Git et GitHub')
    .version(readAppVersion(), '-V, --version', 'Afficher la version actuelle')
    .helpOption('-h, --help', "Afficher l'aide")
    .action(async () => {
      await runStartCommand();
    });

  program
    .command(startCommand.name)
    .description(startCommand.description)
    .action(async () => {
      await runStartCommand();
    });

  program
    .command(`${analyzeCommand.name} [path]`)
    .description(analyzeCommand.description)
    .action(async (targetPath?: string) => {
      await runAnalyzeCommand(targetPath ?? process.cwd());
    });

  program
    .command(authCommand.name)
    .description(authCommand.description)
    .option('-s, --status', "Afficher uniquement l'état de connexion GitHub")
    .action(async (opts: { status?: boolean }) => {
      if (opts.status) {
        await runAuthStatusCommand();
        return;
      }
      await runAuthCommand();
    });

  program
    .command(publishCommand.name)
    .description(publishCommand.description)
    .action(async () => {
      await runPublishCommand();
    });

  program
    .command(updateCommand.name)
    .description(updateCommand.description)
    .action(async () => {
      await runUpdateCommand();
    });

  program
    .command(branchesCommand.name)
    .description(branchesCommand.description)
    .option('-l, --list', 'Afficher uniquement la liste des branches locales et distantes')
    .action(async (opts: { list?: boolean }) => {
      if (opts.list) {
        await runBranchesListCommand();
        return;
      }
      await runBranchesCommand();
    });

  return program;
}

export async function runCli(argv: readonly string[] = process.argv): Promise<void> {
  const program = createCliProgram();
  await program.parseAsync([...argv]);
}

runCli().catch((error: unknown) => {
  const logger = createTerminalLogger();
  const message =
    error instanceof Error ? error.message : 'Une erreur inattendue est survenue.';
  logger.error(`Erreur lors de l'exécution d'OSBORN : ${message}`);
  process.exitCode = 1;
});
