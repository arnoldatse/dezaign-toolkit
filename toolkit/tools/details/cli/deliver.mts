// `npm run deliver`: sends parts of the design to the developers' repository, or brings theirs back (`pull`); gives the exit
// code. A refusal of the delivery or of its arguments is `deliver: <message>` on the standard error and 1 (app/deliver/errors.mts,
// core/delivery.mts, core/command-line.mts).
import { isArgumentRefusal } from '../../core/command-line.mjs';
import { parseArguments } from '../../core/delivery.mjs';
import type { NpmDeliveryOptions } from '../../core/delivery.mjs';
import { DesignError } from '../../core/errors.mjs';
import { composeDelivery } from '../composition-commands.mjs';
import { errorOutput } from '../composition.mjs';
import { workError, writeFurtherErrors } from './failure.mjs';
import type { DeliveryWiring } from '../composition-commands.mjs';

export interface DeliverCommandInput extends DeliveryWiring {
  args: string[];
  packaged: boolean;
  /** npm's own options, when the command was run through npm */
  npm?: NpmDeliveryOptions;
  compose?: typeof composeDelivery;
}

export async function runDeliver({ args, packaged, npm = {}, compose = composeDelivery, ...wiring }: DeliverCommandInput): Promise<0 | 1> {
  // read before anything of the design is: a damaged file does not hide a refused argument (the use case reads them again)
  let pulling: boolean;
  try {
    ({ pulling } = parseArguments(args, npm));
  } catch (error) {
    if (!isArgumentRefusal(error)) throw error;
    errorOutput(wiring.errors).write(`deliver: ${error.message}`);
    return 1;
  }
  const { deliver, pull, errors } = await compose(wiring);
  try {
    await (pulling ? pull : deliver).execute({ args, packaged, npm });
  } catch (error) {
    const cause = workError(error);
    // a file that must be there stops the command on the system's error, as any other failure
    if (!(cause instanceof DesignError) || cause.code === 'file-missing') throw error;
    errors.write(`deliver: ${cause.message}`);
    writeFurtherErrors(error, (line) => errors.write(line));
    return 1;
  }
  return 0;
}
