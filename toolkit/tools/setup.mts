// Installs the design in a repository, when the toolkit is used as a package (bin/dezaign.mts, the commands dezaign-toolkit and dezaign):
//   init    creates design/ from the example design (content/ of the package), adds the scripts to a package.json (the
//           repository's own for a JavaScript project, else design/package.json), the .gitignore lines, the skills and
//           the review agent, a short note in AGENTS.md / CLAUDE.md, then installs the packages. It never overwrites a design
//           nor a script of the project, and never commits.
//   adopt   a design/ folder cloned from the toolkit (design/toolkit/ and design/content/) becomes this install: the
//           design moves up to design/, the copy of the toolkit goes.
//   skills  puts the skills and the review agent where each agent tool reads them (again, after an update):
//           skills in .agents/skills/ (Codex and the tools of the .agents/ convention) and .claude/skills/ (Claude Code);
//           the agent in .claude/agents/<name>.md (Claude Code) and .codex/agents/<name>.toml (Codex), or .agents/agents/
//           when no such tool is found. The skills and agents of the toolkit are replaced; nothing else is touched.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupCommands } from './details/cli/setup.mjs';

// the package, found without paths.mts: it looks for a design, and there is none before init
const PACKAGE = resolve(fileURLToPath(new URL('../..', import.meta.url)));

export const { init, adopt, skills } = setupCommands({ packageFolder: PACKAGE, environment: process.env });
