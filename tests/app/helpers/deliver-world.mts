// The world of the delivery tests: the design folder and the package of the toolkit in memory, the developers' repositories as maps of
// files that a fake `git clone` writes into the temporary folder, and the other ports. `events` keeps, in order, what crossed a port
// (a question, a program run, a line said, a check), so that a test can prove the order of 0.1.x (CR-17).
import { FakeDesignChecker } from './fake-design-checker.mts';
import { FakeProcessRunner, notInstalled, type Answer, type RunCall } from './fake-process-runner.mts';
import { FixedClock } from './memory-design-files.mts';
import { MemoryProjectFiles, MemoryTempFolders } from './memory-project-files.mts';
import { RecordingOutput, ScriptedPrompt } from './scripted-prompt.mts';
import { sha1 } from './sha1.mts';
import type { CheckOutcome, PrivateFiles, RepositoryResolver } from '../../../dist/toolkit/tools/app/deliver/ports.mjs';
import type { ListCommentsUseCase } from '../../../dist/toolkit/tools/app/comments/use-cases.mjs';
import type { ReadChangesUseCase } from '../../../dist/toolkit/tools/app/journal/use-cases.mjs';
import type { Change } from '../../../dist/toolkit/tools/core/journal.mjs';
import type { Comment } from '../../../dist/toolkit/tools/core/comments.mjs';

export const REMOTE = 'https://git.example.test/devs/app.git';
export const BINARY = Uint8Array.from([0, 159, 146, 150, 13, 10]);

/** The arguments of a git call from its verb on: the `-c <setting>` pairs that give it a credential come before. */
export function gitVerbOf(args: string[]): string[] {
  let at = 0;
  while (args[at] === '-c') at += 2;
  return args.slice(at);
}

/** design.json of the designers' repository with a "delivery" section. */
export const designJson = (delivery: object | null = { repository: REMOTE, base: 'main', folder: 'design' }, extra: object = {}) => `${JSON.stringify({ name: 'Shop', pages: [], components: [], delivery, ...extra }, null, 2)}\n`;

/** The files of the design folder. */
export const designFiles = (delivery?: object | null): Record<string, string | Uint8Array> => ({
  'design.json': designJson(delivery),
  'comments.json': '{\n  "comments": []\n}\n',
  'ui/pages/home/page.md': '# Home\n',
  'ui/tokens/tokens.css': ':root { --a: 1px; }\n',
  'ui/screenshots/home.png': BINARY,
  'architecture/diagrams/d.json': '{}\n',
  'documents/readme.md': '# Doc\n',
});

/** The files of the package of the toolkit that the toolkit part delivers (and its runtime, which the other parts compare). */
export const packageFiles = () => ({
  'toolkit/lib/runtime.js': '// runtime 2\n',
  'toolkit/tools/a.mjs': '// a\n',
  '.agents/skills/design-toolkit/SKILL.md': 'skill\n',
  'package.json': '{"name":"dezaign-toolkit"}\n',
  'README.md': '# Toolkit\n',
  'README.fr.md': '# Boîte\n',
  LICENSE: 'MIT\n',
  'other.txt': 'not delivered\n',
  'content/design.json': '{}\n',
});

export type DeliverWorldOptions = {
  design?: Record<string, string | Uint8Array>;
  package?: Record<string, string | Uint8Array>;
  /** the files of each repository (by URL or resolved path) that `git clone` writes in the clone */
  remotes?: Record<string, Record<string, string | Uint8Array>>;
  origin?: string;
  interactive?: boolean;
  answers?: string[];
  check?: CheckOutcome;
  changes?: Change[] | Error;
  comments?: Comment[] | Error;
  /** answers a git call before the usual script (return nothing to let it through) */
  git?: (call: RunCall) => Answer | undefined;
  /** the answer of `gh` and `glab` */
  tools?: Record<string, Answer>;
};
/** What `deliverWorld` gives. */
export type DeliverWorld = ReturnType<typeof deliverWorld>;

export function deliverWorld(options: DeliverWorldOptions = {}) {
  const events: string[] = [];
  const design = new MemoryProjectFiles(options.design ?? designFiles(), 'R:/design');
  const toolkitPackage = new MemoryProjectFiles(options.package ?? packageFiles(), 'P:/pkg');
  const writeDesign = design.write.bind(design);
  design.write = (path, text) => {
    events.push(`write:${path}`);
    return writeDesign(path, text);
  };
  const tempFolders = new MemoryTempFolders();
  const remotes = options.remotes ?? { [REMOTE]: { 'README.md': 'devs\n' } };
  // what the clone held at each commit (its paths and its files: the clone is gone after the delivery)
  const commits: { args: string[]; clone: string[]; files: Map<string, Uint8Array> }[] = [];
  const runner = new FakeProcessRunner(async (call) => {
    events.push(`run:${call.command} ${call.args[0]}`);
    const early = options.git?.(call);
    if (early) return early;
    if (call.command === 'git') {
      const [verb] = gitVerbOf(call.args);
      // git runs after a temporary folder was made
      const temp = tempFolders.made.at(-1)!.files;
      if (verb === 'clone') {
        // `git clone ... <url> <folder>`
        const url = call.args.at(-2)!;
        const files = remotes[url];
        if (!files) return { status: 128, stderr: `fatal: repository '${url}' does not exist\n` };
        for (const [path, content] of Object.entries(files)) {
          await temp.makeFolder(path.split('/').slice(0, -1).join('/'));
          await temp.writeBytes(path, typeof content === 'string' ? new TextEncoder().encode(content) : content);
        }
        return { status: 0 };
      }
      if (verb === 'commit') commits.push({ args: call.args, clone: temp.paths(), files: new Map(temp.files) });
      if (verb === 'remote') return { stdout: `${options.origin ?? REMOTE}\n` };
      return { status: 0 };
    }
    const tool = options.tools?.[call.command];
    return tool ?? notInstalled(call.command);
  });
  const prompt = new ScriptedPrompt(options.answers ?? [], options.interactive ?? false);
  const originalAsk = prompt.ask.bind(prompt);
  prompt.ask = (question) => {
    events.push('ask');
    return originalAsk(question);
  };
  const output = new RecordingOutput();
  const originalWrite = output.write.bind(output);
  output.write = (text) => {
    events.push('say');
    originalWrite(text);
  };
  const checker = new FakeDesignChecker(options.check, events);
  // the use cases of the journal and of the comments, as hand fakes that keep their real answer (CR-14): the changes and the comments
  const source = <Item,>(name: string, value: Item[] | Error | undefined) => ({ execute: async (): Promise<Item[]> => { events.push(name); if (value instanceof Error) throw value; return value ?? []; } });
  // the private files are written into the design folder, each call kept
  const privateWrites: [path: string, text: string][] = [];
  const privateFiles: PrivateFiles = {
    writePrivate: (path, text) => {
      privateWrites.push([path, text]);
      return design.write(path, text);
    },
  };
  return {
    design,
    privateFiles,
    privateWrites,
    toolkitPackage,
    tempFolders,
    runner,
    prompt,
    output,
    clock: new FixedClock(),
    fingerprint: { sha1 },
    checker,
    // hand fakes with only `execute`, which is all the delivery calls
    readChanges: source<Change>('changes', options.changes) as ReadChangesUseCase,
    listComments: source<Comment>('comments', options.comments) as ListCommentsUseCase,
    repositories: { resolve: (repository) => `D:/resolved/${repository.replace(/^\.\//, '')}` } satisfies RepositoryResolver,
    events,
    commits,
  };
}
