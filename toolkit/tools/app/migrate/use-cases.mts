// The use case of `npm run migrate` (behavior of migrate.mjs of 0.1.x): moves a design made with an older toolkit into the current
// layout. Safe to run again: it only moves what is still in the old place, never overwrites. The rules (what moves where, what is
// said) are in core/migration.mts; this looks at the design through the DesignFiles port, moves, and gives the lines to print.
// It also converts the JSON texts into typed texts: planned before the first move, each file read where it is then, applied
// after the moves. A conversion that is refused converts nothing and does not stop the moves. A dry run only reads: it says
// what a run would do.
import { OLD_LAYOUT, designToConvert, isEmptiedBy, isOnlyGitkeep, migrationPreview, migrationReport, placeNow, planMigration, planTextConversion, probedPaths } from '../../core/migration.mjs';
import { textFileTakenError } from '../../core/text-files.mjs';
import { DesignError } from '../../core/errors.mjs';
import { LAYOUT } from '../../core/layout.mjs';
import { parentOf } from '../shared/files.mjs';
import { applyConversion, hasJsonTexts, readTextsToConvert, takenTexts } from '../shared/texts.mjs';
import type { TextConversion } from '../../core/migration.mjs';

import type { DesignFiles, FilesPorts } from '../ports.mjs';

/**
 * What moved (its labels; in a dry run, what would move), what stayed because its new place is taken, the .json files
 * converted to typed texts, why the texts were not converted (`failed` then), and the lines the command prints, in order.
 */
export interface MigrationResult {
  moved: string[];
  skipped: string[];
  converted: string[];
  problems: string[];
  failed: boolean;
  lines: string[];
}

/** The conversion of the texts as planned: what it writes and removes, or why there is none. */
type TextsPlan = TextConversion & { sources: ReadonlyMap<string, string>; problems: string[] };

const noConversion = (problems: string[] = []): TextsPlan => ({ writes: [], removals: [], left: [], sources: new Map(), problems });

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
    const texts = await this.#planTexts((path) => placeNow(moves, path));
    const { removals: converted, left, problems } = texts;
    const result = { moved, skipped, converted, problems, failed: problems.length > 0 };
    if (dryRun) {
      const names = await this.#oldShots();
      const emptied = names !== null && isEmptiedBy(moves, names);
      return { ...result, lines: migrationPreview({ moved, skipped, emptied, fromNpm, converted, left, problems }) };
    }
    for (const { from, to } of moves) {
      await this.files.makeFolder(parentOf(to));
      await this.files.move(from, to);
    }
    const applied = await this.#convert(texts);
    // the old folder goes once nothing but its .gitkeep is left in it, read after the moves (CR-75)
    const names = await this.#oldShots();
    if (names !== null && isOnlyGitkeep(names)) await this.files.removeFolder(OLD_LAYOUT.screenshots);
    return { ...result, ...applied, failed: applied.problems.length > 0, lines: migrationReport(moved, skipped, { ...applied, left }) };
  }

  // a .json file that changed since it was read converts nothing: the moves stay
  async #convert(texts: TextsPlan) {
    try {
      await applyConversion(this.files, texts, texts.sources);
    } catch (error) {
      if (!(error instanceof DesignError) || error.code !== 'text-changed') throw error;
      return { converted: [], problems: [error.message] };
    }
    return { converted: texts.removals, problems: texts.problems };
  }

  // everything read and checked: one problem anywhere converts nothing. design.json stops nothing when there is nothing to convert
  async #planTexts(at: (path: string) => string): Promise<TextsPlan> {
    const design = designToConvert(await this.files.read(LAYOUT.designFile));
    if ('problems' in design) return noConversion((await hasJsonTexts(this.files, at)) ? design.problems : []);
    const read = [];
    for (const id of design.spaces) read.push(await readTextsToConvert(this.files, id, design.languages, at));
    const unreadable = read.flatMap((item) => item.unreadable);
    if (unreadable.length) return noConversion(unreadable);
    const plan = planTextConversion({ ...design, spaces: read.map((item) => item.space) });
    if ('problems' in plan) return noConversion(plan.problems);
    const taken = await takenTexts(this.files, plan.writes, at);
    if (taken.length) return noConversion(taken.map((path) => textFileTakenError(path).message));
    return { ...plan, sources: new Map(read.flatMap((item) => [...item.sources])), problems: [] };
  }

  // the names in the old screenshots folder, null when there is no such folder
  async #oldShots() {
    const old = OLD_LAYOUT.screenshots;
    if ((await this.files.kind(old)) !== 'folder') return null;
    return (await this.files.list(old)).map((entry) => entry.name);
  }
}
