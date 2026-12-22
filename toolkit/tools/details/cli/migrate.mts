// `npm run migrate`: a design of an older toolkit moved into the current layout (app/migrate/use-cases.mts).
import { composeDesign } from '../composition.mjs';
import type { DesignWiring } from '../composition.mjs';

export async function runMigrate({ content, toolkit, output }: DesignWiring): Promise<void> {
  const { migrateDesign, output: said } = await composeDesign({ content, toolkit, output });
  const { lines } = await migrateDesign.execute();
  lines.forEach((line) => said.write(line));
}
