// `npm run shoot`: the screenshots of every scenario of the design (app/shoot/use-cases.mjs).
import { composeShoot } from '../composition-browser.mjs';

/**
 * @param {{ content: string, toolkit: string, designDir: string, args: string[] } & Omit<Parameters<typeof composeShoot>[0], 'content' | 'toolkit'>} options
 */
export async function runShoot({ designDir, args, ...wiring }) {
  const shoot = await composeShoot(wiring);
  await shoot.execute({ args, designDir });
}
