// `npm run migrate`: a design of an older toolkit moved into the current layout (app/migrate/use-cases.mts); gives the exit code.
// 1 too when the texts could not be converted, in a dry run as well (the lines say why; the moves are made).
// An argument it does not know is `migrate: <message>` on the standard error and 1, before anything is read or moved.
import { DesignError } from '../../core/errors.mjs';
import { migrateOptions } from '../../core/migration.mjs';
import { composeMigration } from '../composition.mjs';
import type { MigrationWiring } from '../composition.mjs';

export interface MigrateCommandInput extends MigrationWiring {
  args: string[];
  /** `npm_config_dry_run`: set when `--dry-run` was given to npm itself. */
  npmDryRun?: string | undefined;
}

export async function runMigrate({ args, npmDryRun, ...wiring }: MigrateCommandInput): Promise<0 | 1> {
  const { migrateDesign, output, errors } = composeMigration(wiring);
  let options: ReturnType<typeof migrateOptions>;
  try {
    options = migrateOptions(args, npmDryRun);
  } catch (error) {
    if (!(error instanceof DesignError)) throw error;
    errors.write(`migrate: ${error.message}`);
    return 1;
  }
  const { lines, failed } = await migrateDesign.execute(options);
  lines.forEach((line) => output.write(line));
  return failed ? 1 : 0;
}
