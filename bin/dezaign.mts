#!/usr/bin/env node
// The dezaign command (also dezaign-toolkit, the package's name, for npx before it is installed): installs the design in a repository and runs the toolkit on it.
//   npx dezaign-toolkit init [--root | --inside] [--yes] [--empty] [--no-install] [--agents claude,codex] [--dir design]
//   npx dezaign-toolkit adopt [--yes] [--dry-run]       a design/ folder cloned from the toolkit becomes a package install
//   npx dezaign skills [--agents …]             puts the skills and the review agent (again) where the agent tools read them
//   dezaign serve | check | shoot | status | comments | wireframes | diagrams | documents | deliver | migrate  [their options]
//   dezaign --content <folder> <command> …      works on that design folder instead of the one found from here (not init, adopt)
//   dezaign help | --version
// The engine (the server, the screens, the tools) stays in node_modules; the design is the project's design/ folder
// (toolkit/tools/paths.mts finds it). The tools' own options are passed through unchanged.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { looksLikeAnOption } from '../toolkit/tools/core/command-line.mjs';
import type { SetupCommand } from '../toolkit/tools/core/setup.mjs';

const PACKAGE = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TOOLS = join(PACKAGE, 'toolkit', 'tools');
const { version }: { version: string } = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8'));
const TOOL_COMMANDS = ['serve', 'check', 'shoot', 'status', 'comments', 'wireframes', 'diagrams', 'documents', 'deliver', 'migrate'];
const SETUP_COMMANDS: string[] = ['init', 'adopt', 'skills'] satisfies SetupCommand[];

const HELP = `Dezaign Toolkit ${version} (npm package dezaign-toolkit; command dezaign once installed)

Set up (npx dezaign-toolkit <command> before the package is installed)
  dezaign init        creates design/ (the design), adds the scripts, installs the skills and the review agent
                        --root | --inside   package.json at the repository's root (JS project) or in design/ (any other)
                        --yes               no question (the default answers)   --empty   no example pages
                        --no-install        does not run npm install            --dir <name>   another folder than design
                        --agents <list>     claude, codex (default: the tools found in the repository)
  dezaign adopt       turns a design/ cloned from the toolkit into this install (keeps the design, removes the copy)
                        --dry-run           only says what would change   --yes   no question
                        --root | --inside, --no-install, --dir <name>, --agents <list>   as for init
  dezaign skills      updates the skills and the review agent after an update of the package
                        --agents <list>     as for init

Work
  dezaign serve       the toolkit in the browser (http://localhost:4300/)
  dezaign check       checks the design            dezaign shoot      screenshots
  dezaign status      where the design stands      dezaign comments   the review comments
  dezaign wireframes  dezaign diagrams  dezaign documents             read them as text
  dezaign deliver     sends or brings back parts of the design (ui, architecture, documents, all)
                        pull <parts>        brings the developers' version back
                        --dry-run           only says what would change   --yes   no question
                        --no-pr             pushes the branch only        --message <text>   the commit's first line
  dezaign migrate     brings a design made with an older version up to date
                        --dry-run           only says what would change

  --content <folder>  works on that design folder (default: design/ found from the current folder)
                      not for init and adopt, which take --dir`;

const args = process.argv.slice(2);
const contentIndex = args.indexOf('--content');
const env = { ...process.env };
if (contentIndex >= 0) {
  // an option is never taken for the folder
  if (!args[contentIndex + 1] || looksLikeAnOption(args[contentIndex + 1]!)) fail('--content needs a folder');
  // `!`: checked on the line above
  env.DEZAIGN_CONTENT = resolve(args[contentIndex + 1]!);
  args.splice(contentIndex, 2);
}
const [command, ...rest] = args;

function fail(message: string): never {
  console.error(`dezaign: ${message}`);
  process.exit(1);
}

if (!command || command === 'help' || command === '--help' || command === '-h') {
  console.log(HELP);
} else if (command === '--version' || command === '-v' || command === 'version') {
  console.log(version);
} else if (SETUP_COMMANDS.includes(command)) {
  // `skills` takes it: the scripts `init` writes are `dezaign --content "<folder>" skills`
  if (contentIndex >= 0 && command !== 'skills') fail(`--content is not an option of ${command}: use --dir <name>`);
  // `as`: import() takes a URL, which its type does not say; SETUP_COMMANDS holds the command
  const setup: typeof import('../toolkit/tools/setup.mjs') = await import(new URL('../toolkit/tools/setup.mjs', import.meta.url) as unknown as string);
  await setup[command as SetupCommand](rest).catch((error: Error) => fail(error.message));
} else if (TOOL_COMMANDS.includes(command)) {
  // each tool reads its own options: it runs as its own process, as with npm run <tool>
  const result = spawnSync(process.execPath, [join(TOOLS, `${command}.mjs`), ...rest], { stdio: 'inherit', env });
  process.exit(result.status ?? 1);
} else {
  fail(`unknown command "${command}" (dezaign help)`);
}
