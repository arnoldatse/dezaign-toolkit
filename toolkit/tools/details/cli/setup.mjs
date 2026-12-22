// `dezaign init`, `adopt` and `skills` (app/setup/use-cases.mjs). A refusal is thrown with its message: bin/dezaign.mjs prints it
// after `dezaign: `.
import { composeSetup } from '../composition-commands.mjs';

/**
 * The three commands, each taking the words after its name.
 * @param {Parameters<typeof composeSetup>[0]} wiring
 */
export const setupCommands = (wiring) => Object.fromEntries(['init', 'adopt', 'skills'].map((name) => [name, async (args) => {
  const useCases = await composeSetup(wiring);
  await useCases[name].execute({ args });
}]));
