// `npm run shoot`: the screenshots of every scenario of the design (app/shoot/use-cases.mts); gives the exit code. A refusal of
// the arguments is `shoot: <message>` on the standard error and 1 (core/command-line.mts); any other failure ends the command.
import { isArgumentRefusal } from '../../core/command-line.mjs';
import { parseShootArguments } from '../../core/shots.mjs';
import { composeShoot } from '../composition-browser.mjs';
import { errorOutput } from '../composition.mjs';
import type { Output } from '../../app/ports.mjs';
import type { ShootWiring } from '../composition-browser.mjs';

export interface ShootCommandInput extends ShootWiring {
  designDir: string;
  args: string[];
  errors?: Output;
}

export async function runShoot({ designDir, args, errors, ...wiring }: ShootCommandInput): Promise<0 | 1> {
  // read before anything of the design is: a damaged file does not hide a refused argument (the use case reads them again)
  try {
    parseShootArguments(args);
  } catch (error) {
    if (!isArgumentRefusal(error)) throw error;
    errorOutput(errors).write(`shoot: ${error.message}`);
    return 1;
  }
  const shoot = await composeShoot(wiring);
  await shoot.execute({ args, designDir });
  return 0;
}
