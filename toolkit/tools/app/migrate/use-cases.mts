// The use case of `npm run migrate` (behavior of migrate.mjs of 0.1.x): moves a design made with an older toolkit into the current
// layout. Safe to run again: it only moves what is still in the old place, never overwrites. The rules (what moves where, what is
// said) are in core/migration.mts; this looks at the design through the DesignFiles port, moves, and gives the lines to print.
import { OLD_LAYOUT, isOnlyGitkeep, migrationReport, planMigration, probedPaths } from '../../core/migration.mjs';
import { parentOf } from '../shared/files.mjs';

import type { DesignFiles, FilesPorts } from '../ports.mjs';

/** What moved (its labels), what stayed because its new place is taken, and the lines the command prints, in order. */
export interface MigrationResult {
  moved: string[];
  skipped: string[];
  lines: string[];
}

export class MigrateDesignUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute(): Promise<MigrationResult> {
    const present = new Set<string>();
    for (const path of probedPaths()) if ((await this.files.kind(path)) !== null) present.add(path);
    const { moves, skipped } = planMigration(present);
    for (const { from, to } of moves) {
      await this.files.makeFolder(parentOf(to));
      await this.files.move(from, to);
    }
    // the old folder goes once nothing but its .gitkeep is left in it
    const old = OLD_LAYOUT.screenshots;
    if ((await this.files.kind(old)) === 'folder' && isOnlyGitkeep((await this.files.list(old)).map((entry) => entry.name))) await this.files.removeFolder(old);
    const moved = moves.map((move) => move.label);
    return { moved, skipped, lines: migrationReport(moved, skipped) };
  }
}
