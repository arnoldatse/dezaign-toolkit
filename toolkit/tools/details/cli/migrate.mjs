// `npm run migrate`: a design of an older toolkit moved into the current layout (app/migrate/use-cases.mjs).
import { composeDesign } from '../composition.mjs';

/** @param {{ content: string, toolkit: string, output?: import('../../app/ports.mjs').Output }} options */
export async function runMigrate({ content, toolkit, output }) {
  const { migrateDesign, output: said } = await composeDesign({ content, toolkit, output });
  const { lines } = await migrateDesign.execute();
  lines.forEach((line) => said.write(line));
}
