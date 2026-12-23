// `npm run check`: the checks of the design folder, printed; gives the exit code (the rules: app/check/use-cases.mts).
import { composeDesign } from '../composition.mjs';
import type { DesignWiring } from '../composition.mjs';

export interface CheckCommandInput extends DesignWiring {
  designDir: string;
}

export async function runCheck({ content, toolkit, designDir, output }: CheckCommandInput): Promise<0 | 1> {
  const { checkDesign, closeChecker, output: said } = await composeDesign({ content, toolkit, output });
  try {
    const { lines, exitCode } = await checkDesign.execute({ designDir });
    lines.forEach((line) => said.write(line));
    return exitCode;
  } finally {
    // a type checker left running would keep the command from ending
    await closeChecker();
  }
}
