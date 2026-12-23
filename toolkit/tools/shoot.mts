// Screenshots of every scenario of screens.json, in every language and viewport.
//   npm run shoot                          everything
//   npm run shoot -- pages/home            one page (or components/button, spec, wireframes, wireframes/<id>, diagrams, diagrams/<id>)
//   npm run shoot -- client/web/pages/home  a page of a space (lib/spaces.js); client/web: everything of that space
//   npm run shoot -- pages/home --lang fr --viewport mobile
// Output: content/ui/screenshots/[<space>/]<pages/<id>|components/<id>|spec>/<scenario>.<lang>.<viewport>.png (the old ones of
// the target are replaced); a wireframe: content/ui/screenshots/wireframes/<id>.png, a diagram: content/architecture/screenshots/diagrams/<id>.png,
// its SVG image drawn at twice its size. Never committed (content/*/screenshots/* in .gitignore).
// Browser: playwright-core drives the installed Chrome, else Edge, else the executable in DESIGN_BROWSER. No download.
import { CONTENT, DESIGN_DIR, TOOLKIT } from './paths.mjs';
import { runCommand } from './details/cli/failure.mjs';
import { runShoot } from './details/cli/shoot.mjs';

process.exitCode = await runCommand(CONTENT, () => runShoot({ content: CONTENT, toolkit: TOOLKIT, designDir: DESIGN_DIR, args: process.argv.slice(2) }));
