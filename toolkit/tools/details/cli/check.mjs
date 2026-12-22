// `npm run check`: the checks of the design folder, printed; gives the exit code (the rules: app/check/use-cases.mjs).
import { composeDesign } from '../composition.mjs';

/**
 * @param {{ content: string, toolkit: string, designDir: string, output?: import('../../app/ports.mjs').Output }} options
 * @returns {Promise<0 | 1>}
 */
export async function runCheck({ content, toolkit, designDir, output }) {
  const { checkDesign, output: said } = await composeDesign({ content, toolkit, output });
  const { lines, exitCode } = await checkDesign.execute({ designDir });
  lines.forEach((line) => said.write(line));
  return exitCode;
}
