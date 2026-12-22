// `npm run shoot`: the screenshots of every scenario of the design (app/shoot/use-cases.mts).
import { composeShoot } from '../composition-browser.mjs';
import type { ShootWiring } from '../composition-browser.mjs';

export interface ShootCommandInput extends ShootWiring {
  designDir: string;
  args: string[];
}

export async function runShoot({ designDir, args, ...wiring }: ShootCommandInput): Promise<void> {
  const shoot = await composeShoot(wiring);
  await shoot.execute({ args, designDir });
}
