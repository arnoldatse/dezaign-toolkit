// `npm run status`: what is left to carry from the design into the backlog and the shared memory (app/status/use-cases.mjs,
// which writes each line as it goes).
import { composeDesign } from '../composition.mjs';

/** @param {{ content: string, toolkit: string, output?: import('../../app/ports.mjs').Output }} options */
export async function runStatus({ content, toolkit, output }) {
  const { reportStatus } = await composeDesign({ content, toolkit, output });
  await reportStatus.execute();
}
