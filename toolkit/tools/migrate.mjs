// Moves a design made with an older toolkit into the current layout. Safe to run again: it only moves what is still in
// the old place, never overwrites, and says what it did.
//   npm run migrate
// 1. The UI design moves from content/ to content/ui/ (pages, components, tokens, styles, texts, spec, wireframes and the
//    journal); design.json and comments.json stay at the root of content/ (they cover the whole project).
// 2. The screenshots move from content/screenshots/ to the root of the part they show: content/ui/screenshots/ (pages,
//    components, spec, wireframes) and content/architecture/screenshots/ (diagrams). They are not committed.
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { CONTENT, SHOTS, UI } from './serve.mjs';

const UI_ENTRIES = ['pages', 'components', 'tokens', 'styles', 'i18n', 'spec', 'wireframes', 'changes', 'DECISIONS.md'];
const exists = (path) => stat(path).then(() => true, () => false);

const moved = [];
const skipped = [];
for (const entry of UI_ENTRIES) {
  const from = join(CONTENT, entry);
  const to = join(UI, entry);
  if (!(await exists(from))) continue;
  if (await exists(to)) {
    skipped.push(entry);
    continue;
  }
  await mkdir(UI, { recursive: true });
  await rename(from, to);
  moved.push(entry);
}

// 2. the screenshots, kind by kind (a kind already in its new place stays where it was, to merge by hand)
const OLD_SHOTS = join(CONTENT, 'screenshots');
for (const kind of Object.keys(SHOTS)) {
  const from = join(OLD_SHOTS, kind);
  const to = join(SHOTS[kind], kind);
  if (!(await exists(from))) continue;
  if (await exists(to)) {
    skipped.push(`screenshots/${kind}`);
    continue;
  }
  await mkdir(SHOTS[kind], { recursive: true });
  await rename(from, to);
  moved.push(`screenshots/${kind} → ${to.slice(CONTENT.length + 1).replace(/\\/g, '/')}`);
}
// the old folder goes once nothing but its .gitkeep is left in it
if ((await exists(OLD_SHOTS)) && (await readdir(OLD_SHOTS)).every((name) => name === '.gitkeep')) await rm(OLD_SHOTS, { recursive: true, force: true });

if (moved.length) console.log(`Moved: ${moved.join(', ')}`);
if (skipped.length) console.log(`Left in place (already in their new place, merge them by hand): ${skipped.join(', ')}`);
if (!moved.length && !skipped.length) console.log('Nothing to move: the design is already in the current layout.');
if (moved.length) console.log('Then: npm run check, and commit the move (git sees it as renames).');
