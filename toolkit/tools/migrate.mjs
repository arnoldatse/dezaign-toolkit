// Moves a design made with an older toolkit into the current layout. Safe to run again: it only moves what is still in
// the old place, never overwrites, and says what it did.
//   npm run migrate
// 1. The UI design moves from content/ to content/ui/ (pages, components, tokens, styles, texts, spec, wireframes and the
//    journal); design.json and comments.json stay at the root of content/ (they cover the whole project).
// 2. The screenshots move from content/screenshots/ to the root of the part they show: content/ui/screenshots/ (pages,
//    components, spec, wireframes) and content/architecture/screenshots/ (diagrams). They are not committed.
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { CONTENT } from './serve.mjs';
import { OLD_LAYOUT, isOnlyGitkeep, migrationReport, planMigration, probedPaths } from './core/migration.mjs';

const exists = (path) => stat(path).then(() => true, () => false);
const here = (path) => join(CONTENT, ...path.split('/'));

const present = new Set();
for (const path of probedPaths()) if (await exists(here(path))) present.add(path);
const { moves, skipped } = planMigration(present);
for (const { from, to } of moves) {
  await mkdir(dirname(here(to)), { recursive: true });
  await rename(here(from), here(to));
}
// the old folder goes once nothing but its .gitkeep is left in it
if ((await exists(here(OLD_LAYOUT.screenshots))) && isOnlyGitkeep(await readdir(here(OLD_LAYOUT.screenshots)))) await rm(here(OLD_LAYOUT.screenshots), { recursive: true, force: true });

for (const line of migrationReport(moves.map((move) => move.label), skipped)) console.log(line);
