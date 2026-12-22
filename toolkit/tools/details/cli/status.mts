// `npm run status`: what is left to carry from the design into the backlog and the shared memory (app/status/use-cases.mts,
// which writes each line as it goes).
import { composeDesign } from '../composition.mjs';
import type { DesignWiring } from '../composition.mjs';

export async function runStatus({ content, toolkit, output }: DesignWiring): Promise<void> {
  const { reportStatus } = await composeDesign({ content, toolkit, output });
  await reportStatus.execute();
}
