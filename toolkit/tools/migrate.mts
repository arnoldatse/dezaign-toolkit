// Moves a design made with an older toolkit into the current layout. Safe to run again: it only moves what is still in
// the old place, never overwrites, and says what it did.
//   npm run migrate
//   npm run migrate -- --dry-run      only says what would change (any other argument is refused)
// 1. The UI design moves from content/ to content/ui/ (pages, components, tokens, styles, texts, spec, wireframes and the
//    journal); design.json and comments.json stay at the root of content/ (they cover the whole project).
// 2. The screenshots move from content/screenshots/ to the root of the part they show: content/ui/screenshots/ (pages,
//    components, spec, wireframes) and content/architecture/screenshots/ (diagrams). They are not committed.
import { CONTENT, TOOLKIT } from './paths.mjs';
import { runCommand } from './details/cli/failure.mjs';
import { runMigrate } from './details/cli/migrate.mjs';

const code = await runCommand(CONTENT, () => runMigrate({ content: CONTENT, toolkit: TOOLKIT, args: process.argv.slice(2), npmDryRun: process.env.npm_config_dry_run }));
if (code) process.exit(code);
