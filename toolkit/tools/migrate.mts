// Brings a design made with an older toolkit up to date. Safe to run again: it only moves what is still in the old place
// and converts what is still JSON, never overwrites, and says what it did.
//   npm run migrate
//   npm run migrate -- --dry-run      only says what would change (any other argument is refused)
// 1. The UI design moves from content/ to content/ui/ (pages, components, tokens, styles, texts, spec, wireframes and the
//    journal); design.json and comments.json stay at the root of content/ (they cover the whole project).
// 2. The screenshots move from content/screenshots/ to the root of the part they show: content/ui/screenshots/ (pages,
//    components, spec, wireframes) and content/architecture/screenshots/ (diagrams). They are not committed.
// 3. The JSON texts become typed texts (keys.ts and <lang>.ts), all of them or none. When none can be converted, the
//    command ends on 1; the moves are still made.
import { CONTENT, TOOLKIT } from './paths.mjs';
import { runCommand } from './details/cli/failure.mjs';
import { runMigrate } from './details/cli/migrate.mjs';
import { npmOption } from './details/system/npm-options.mjs';

const code = await runCommand(CONTENT, () => runMigrate({ content: CONTENT, toolkit: TOOLKIT, args: process.argv.slice(2), npmDryRun: npmOption(process.env, 'dry_run') }));
// not process.exit: a long report on a pipe would be cut (CR-35)
process.exitCode = code;
