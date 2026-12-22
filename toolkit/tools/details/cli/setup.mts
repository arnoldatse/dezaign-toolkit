// `dezaign init`, `adopt` and `skills` (app/setup/use-cases.mts). A refusal is thrown with its message: bin/dezaign.mts prints it
// after `dezaign: `.
import { composeSetup } from '../composition-commands.mjs';
import type { SetupWiring } from '../composition-commands.mjs';

export type SetupCommand = 'init' | 'adopt' | 'skills';

/** The three commands, each taking the words after its name. */
// `as`: the entries are the three commands; `satisfies` refuses one that is not a SetupCommand (not one that is missing)
export const setupCommands = (wiring: SetupWiring) => Object.fromEntries((['init', 'adopt', 'skills'] as const satisfies readonly SetupCommand[]).map((name) => [name, async (args: string[]) => {
  const useCases = await composeSetup(wiring);
  await useCases[name].execute({ args });
}])) as Record<SetupCommand, (args: string[]) => Promise<void>>;
