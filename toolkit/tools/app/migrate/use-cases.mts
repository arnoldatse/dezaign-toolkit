// The use case of `npm run migrate` (behavior of migrate.mjs of 0.1.x): moves a design made with an older toolkit into the current
// layout. Safe to run again: it only moves what is still in the old place, never overwrites. The rules (what moves where, what is
// said) are in core/migration.mts; this looks at the design through the DesignFiles port, moves, and gives the lines to print.
// A dry run only reads: it says what a run would do.
import { OLD_LAYOUT, isEmptiedBy, isOnlyGitkeep, migrationPreview, migrationReport, planMigration, probedPaths } from '../../core/migration.mjs';
import { parentOf } from '../shared/files.mjs';

import type { DesignFiles, FilesPorts } from '../ports.mjs';

/**
 * What moved (its labels; in a dry run, what would move), what stayed because its new place is taken, and the lines the command
 * prints, in order.
 */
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

  async execute({ dryRun = false, fromNpm = false }: { dryRun?: boolean; fromNpm?: boolean } = {}): Promise<MigrationResult> {
    const present = new Set<string>();
    for (const path of probedPaths()) if ((await this.files.kind(path)) !== null) present.add(path);
    const { moves, skipped } = planMigration(present);
    const moved = moves.map((move) => move.label);
    if (dryRun) {
      const names = await this.#oldShots();
      const emptied = names !== null && isEmptiedBy(moves, names);
      return { moved, skipped, lines: migrationPreview({ moved, skipped, emptied, fromNpm }) };
    }
    for (const { from, to } of moves) {
      await this.files.makeFolder(parentOf(to));
      await this.files.move(from, to);
    }
    // the old folder goes once nothing but its .gitkeep is left in it, read after the moves (CR-75)
    const names = await this.#oldShots();
    if (names !== null && isOnlyGitkeep(names)) await this.files.removeFolder(OLD_LAYOUT.screenshots);
    return { moved, skipped, lines: migrationReport(moved, skipped) };
  }

  // the names in the old screenshots folder, null when there is no such folder
  async #oldShots() {
    const old = OLD_LAYOUT.screenshots;
    if ((await this.files.kind(old)) !== 'folder') return null;
    return (await this.files.list(old)).map((entry) => entry.name);
  }
}
