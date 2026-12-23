// Checks of the design folder. No dependency.   npm run check
// Errors (exit 1): a page or component missing a file or its registration, a language missing a key,
// a text key used but not defined, a raw value in a stylesheet, an inline style.
// The design's own TypeScript is type-checked with the toolkit library, without emitting anything.
// Also the design journal (DECISIONS.md, changes/DC-*.md): ids, fields, values.
// Warnings: unused text keys, screenshots older than the files they show, journal entries not carried to the backlog or memory,
// no design.json "target", a page.md or component .md without its sections for the development session.
// Spaces (lib/spaces.js): every space of design.json "spaces" is checked like the shared one, and a page or a component
// only uses the components and the texts its chain sees.
import { CONTENT, DESIGN_DIR, TOOLKIT } from './paths.mjs';
import { runCheck } from './details/cli/check.mjs';
import { runCommand } from './details/cli/failure.mjs';

process.exit(await runCommand(CONTENT, () => runCheck({ content: CONTENT, toolkit: TOOLKIT, designDir: DESIGN_DIR })));
