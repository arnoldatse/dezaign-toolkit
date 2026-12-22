// `npm run deliver`: sends parts of the design to the developers' repository, or brings theirs back (`pull`); gives the exit
// code. A refusal of the delivery is `deliver: <message>` on the standard error and 1 (app/deliver/errors.mjs, core/delivery.mjs).
import { parseArguments } from '../../core/delivery.mjs';
import { DesignError } from '../../core/errors.mjs';
import { composeDelivery } from '../composition-commands.mjs';
import { workError, writeFurtherErrors } from './failure.mjs';

/**
 * @param {{ args: string[], packaged: boolean, compose?: typeof composeDelivery }
 *   & Parameters<typeof composeDelivery>[0]} options
 * @returns {Promise<0 | 1>}
 */
export async function runDeliver({ args, packaged, compose = composeDelivery, ...wiring }) {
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
