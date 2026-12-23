// The world of the setup tests: a fake package of the toolkit (a small example design, two skills, one review agent), a fake repository,
// a runner that knows `git config user.name` and each package manager's `install`, and the other ports. The files are small on purpose; the binary one
// proves that the bytes are not touched.
import { PACKAGE_MANAGERS } from '../../../dist/toolkit/tools/core/setup.mjs';
import { FakeProcessRunner, notInstalled } from './fake-process-runner.mts';
import { MemoryProjectFiles } from './memory-project-files.mts';
import { RecordingOutput, ScriptedPrompt } from './scripted-prompt.mts';

export const BINARY = Uint8Array.from([0, 255, 13, 10, 128]);
export const AGENT = '---\nname: design-guardian\ndescription: Reviews the design.\ndisallowedTools: Edit, Write\n---\nYou review the design.\n';

/** The files of the package of the toolkit that the setup commands read. */
export const packageFiles = () => ({
  'content/design.json': '{"name":"Example","pages":[{"id":"home"}],"components":[{"id":"card"}],"languages":["en","fr"]}\n',
  'content/comments.json': '{"comments":[{"id":"C1"}]}\n',
  'content/.delivery/ui.json': '{}\n',
  'content/ui/pages/home/page.md': '# Home\n',
  'content/ui/components/.gitkeep': '',
  'content/ui/components/card/card.css': '.card {}\n',
  'content/ui/components/index.js': 'import "./card/card.css";\n',
  'content/ui/components/components.css': '@import "./card/card.css";\n',
  'content/ui/i18n/en.json': '{"hello":"Hello"}\n',
  'content/ui/i18n/fr.json': '{"hello":"Bonjour"}\n',
  'content/ui/tokens/tokens.css': ':root { --a: 1px; }\n',
  'content/ui/assets/logo.bin': BINARY,
  'content/ui/screenshots/home.png': BINARY,
  'content/ui/wireframes/w.json': '{}\n',
  'content/architecture/diagrams/d.json': '{}\n',
  'content/architecture/screenshots/d.png': BINARY,
  'content/architecture/docs/a.md': '# A\n',
  'content/documents/readme.md': '# Doc\n',
  '.agents/skills/design-toolkit/SKILL.md': 'toolkit skill\n',
  '.agents/skills/design-toolkit/references/a.md': 'reference\n',
  '.agents/skills/design-prototyping/SKILL.md': 'prototyping skill\n',
  '.agents/agents/design-guardian.md': AGENT,
  '.agents/agents/notes.txt': 'not an agent\n',
});

export type WorldOptions = {
  project?: Record<string, string | Uint8Array>;
  package?: Record<string, string | Uint8Array>;
  /** what `git config user.name` says (null: git is not installed) */
  owner?: string | null;
  /** what `<package manager> install` says, whichever the manager */
  install?: { status: number | null; error?: string };
  explicit?: boolean;
  interactive?: boolean;
  answers?: string[];
};

export function world(options: WorldOptions = {}) {
  const project = new MemoryProjectFiles(options.project ?? {}, 'R:/repo', { followLinks: true });
  const toolkitPackage = new MemoryProjectFiles(options.package ?? packageFiles(), 'P:/pkg');
  const runner = new FakeProcessRunner(({ command, args }) => {
    if (command === 'git' && args.join(' ') === 'config user.name') return options.owner === null ? notInstalled('git') : { stdout: `${options.owner ?? 'Ada Lovelace'}\n` };
    if (PACKAGE_MANAGERS.some((manager) => manager === command) && args.join(' ') === 'install') return options.install ?? { status: 0 };
    return undefined;
  });
  const prompt = new ScriptedPrompt(options.answers ?? [], options.interactive ?? false);
  const output = new RecordingOutput();
  return { project, toolkitPackage, runner, prompt, output, spec: '^9.9.9', explicit: options.explicit ?? false, projectName: 'my-app' };
}
