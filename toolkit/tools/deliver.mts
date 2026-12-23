// Delivers the design to the developers' repository in one command, as a branch and a pull request they review.
// For teams where the design lives in its own repository (the designers') and the application in another (the developers').
//   npm run deliver -- ui                       the UI design (content/ui/, design.json, comments.json)
//   npm run deliver -- architecture documents   several parts (or ui,documents): one branch and one pull request per repository
//   npm run deliver -- all                      every part of the design (ui, architecture, documents)
//   npm run deliver -- toolkit                  the toolkit itself (toolkit/, .agents/, package files, READMEs), alone
//   npm run deliver -- pull ui documents        brings the developers' version of one part, several or all back here
// Options: --dry-run (says what would change, sends nothing), --yes (goes on without asking: open changes or comments,
// a pull that overwrites), --no-pr (pushes the branch only), --message "…" (the first line of the commit). Any other option is
// refused. npm's own --dry-run and --no-pr (given without `--`) are followed too.
// Set up once in design.json:
//   "delivery": { "repository": "<git URL or local path>", "base": "main", "folder": "design",
//                 "paths": { "documents": "docs" },       where a part is instead of <folder>/content/<part>
//                 "parts": { "documents": { "repository": "<another repository>", "base": "develop", "path": "docs" } } }
// "parts" gives a part its own repository (any key left out comes from the top level). Any git host works (GitHub,
// GitLab, Bitbucket, Azure, a self-hosted server, a local path): git clones and pushes, with your own credentials.
// The same settings serve both ways: run from the developers' repository, "repository" is the designers' one and
// npm run deliver -- pull <parts> brings the design from there.
// Safety: npm run check must pass; the developers' copy of a part is compared with the one this repository last delivered
// or pulled (content/.delivery/<part>.json): if someone changed it there since, nothing is sent and the files are listed
// (pull them first). The toolkit is never sent with the design.
// Signing in: design.json holds the address only. The entry saved for the address is used first, also with --yes or without a
// terminal; if it is refused, the run asks, or stops when nobody can be asked. Without an entry, git signs in by itself. When
// it cannot, a token, or a user name and a password, is asked (never without a terminal or with --yes) and used for that run only; the person may then save it in
// .dezaign-credentials, next to design.json, which is ignored by git and never delivered, packaged or served (https, and
// http on this machine only).
import { CONTENT, PACKAGE, PACKAGED, ROOT, TOOLKIT } from './paths.mjs';
import { runDeliver } from './details/cli/deliver.mjs';
import { runCommand } from './details/cli/failure.mjs';
import { npmOption } from './details/system/npm-options.mjs';

const npm = { dryRun: npmOption(process.env, 'dry_run'), pr: npmOption(process.env, 'pr') };
const code = await runCommand(CONTENT, () => runDeliver({ args: process.argv.slice(2), packaged: PACKAGED, npm, content: CONTENT, toolkit: TOOLKIT, packageFolder: PACKAGE, root: ROOT }));
if (code) process.exit(code);
