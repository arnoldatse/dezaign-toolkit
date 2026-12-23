// `dezaign init`, `adopt` and `skills` (app/setup/use-cases.mts). A refusal is thrown with its message: bin/dezaign.mts prints it
// after `dezaign: `.
import type { SetupCommand } from '../../core/setup.mjs';
import { composeSetup } from '../composition-commands.mjs';
import { npmOption } from '../system/npm-options.mjs';
import type { SetupWiring } from '../composition-commands.mjs';

/** The three commands, each taking the words after its name. */
// `as`: the entries are the three commands; `satisfies` refuses one that is not a SetupCommand (not one that is missing)
export const setupCommands = (wiring: SetupWiring) => Object.fromEntries((['init', 'adopt', 'skills'] as const satisfies readonly SetupCommand[]).map((name) => [name, async (args: string[]) => {
  const useCases = await composeSetup(wiring);
  // npm's own --dry-run, given to npm instead of the command
  await useCases[name].execute({ args, npmDryRun: npmOption(wiring.environment ?? {}, 'dry_run') });
}])) as Record<SetupCommand, (args: string[]) => Promise<void>>;
