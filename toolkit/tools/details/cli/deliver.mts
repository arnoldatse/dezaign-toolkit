// `npm run deliver`: sends parts of the design to the developers' repository, or brings theirs back (`pull`); gives the exit
// code. A refusal of the delivery is `deliver: <message>` on the standard error and 1 (app/deliver/errors.mts, core/delivery.mts).
import { parseArguments } from '../../core/delivery.mjs';
import { DesignError } from '../../core/errors.mjs';
import { composeDelivery } from '../composition-commands.mjs';
import { workError, writeFurtherErrors } from './failure.mjs';
import type { DeliveryWiring } from '../composition-commands.mjs';

export interface DeliverCommandInput extends DeliveryWiring {
  args: string[];
  packaged: boolean;
  compose?: typeof composeDelivery;
}

export async function runDeliver({ args, packaged, compose = composeDelivery, ...wiring }: DeliverCommandInput): Promise<0 | 1> {
  const { deliver, pull, errors } = await compose(wiring);
  const useCase = parseArguments(args).pulling ? pull : deliver;
  try {
    await useCase.execute({ args, packaged });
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
