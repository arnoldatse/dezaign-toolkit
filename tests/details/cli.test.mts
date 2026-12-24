// The CLI modules and the composition of the commands, on throw-away copies of the example design. The exact texts of the
// commands are pinned end to end (tests/e2e/); here: what each module wires, its branches and its exit codes.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DesignError, fileMissingError } from '../../dist/toolkit/tools/core/errors.mjs';
import { runCheck } from '../../dist/toolkit/tools/details/cli/check.mjs';
import { runComments } from '../../dist/toolkit/tools/details/cli/comments.mjs';
import { runDeliver } from '../../dist/toolkit/tools/details/cli/deliver.mjs';
import { runDiagrams } from '../../dist/toolkit/tools/details/cli/diagrams.mjs';
import { runDocuments } from '../../dist/toolkit/tools/details/cli/documents.mjs';
import { failureOf, runCommand, workError } from '../../dist/toolkit/tools/details/cli/failure.mjs';
import { runMigrate } from '../../dist/toolkit/tools/details/cli/migrate.mjs';
import { setupCommands } from '../../dist/toolkit/tools/details/cli/setup.mjs';
import { runShoot } from '../../dist/toolkit/tools/details/cli/shoot.mjs';
import { runStatus } from '../../dist/toolkit/tools/details/cli/status.mjs';
import { runWireframes } from '../../dist/toolkit/tools/details/cli/wireframes.mjs';
import { composeAnchors } from '../../dist/toolkit/tools/details/composition-browser.mjs';
import { repositoryRoot } from '../../dist/toolkit/tools/details/composition-commands.mjs';
import { MemoryOutput } from '../app/helpers/fake-browser.mts';
import type { BrowserType } from 'playwright-core';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';
import type { Comment } from '../../dist/toolkit/tools/core/comments.mjs';
import type { CheckAnchorsUseCase, ComputeAnchorUseCase } from '../../dist/toolkit/tools/app/anchors/use-cases.mjs';
import type { DeliverDesignUseCase, PullDesignUseCase } from '../../dist/toolkit/tools/app/deliver/use-cases.mjs';
import type { Output, ProcessRunner } from '../../dist/toolkit/tools/app/ports.mjs';
import type { CommentsCommandInput } from '../../dist/toolkit/tools/details/cli/comments.mjs';
import type { DeliverCommandInput } from '../../dist/toolkit/tools/details/cli/deliver.mjs';
import type { WireframesCommandInput } from '../../dist/toolkit/tools/details/cli/wireframes.mjs';
import type { AnchorUseCases } from '../../dist/toolkit/tools/details/composition-browser.mjs';
import { CheckCommentAnchorsUseCase, ReanchorCommentUseCase } from '../../dist/toolkit/tools/app/comments/use-cases.mjs';
import { withCleanup } from '../../dist/toolkit/tools/app/shared/cleanup.mjs';
import { composeDesign } from '../../dist/toolkit/tools/details/composition.mjs';
import { ScriptedPrompt } from '../app/helpers/scripted-prompt.mts';
import { makeDesignCopy, makeGit, hasGit, childEnvironment, FIXTURES } from '../e2e/helpers/design-fixture.mts';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const DIST = join(ROOT, 'dist');
const toolkit = join(DIST, 'toolkit');

type CommentsFile = { comments: Comment[] };
type Compose = NonNullable<DeliverCommandInput['compose']>;
type Manifest = { name: string; devDependencies: Record<string, string> };

async function withDesign<Result>(work: (dir: string, output: MemoryOutput) => Result | Promise<Result>, source?: string) {
  const copy = makeDesignCopy(source);
  try {
    return await work(copy.dir, new MemoryOutput());
  } finally {
    copy.cleanup();
  }
}
// only what these tests read of a comment
const comment = (id: string, status: string, on = '2000-01-02') => ({ id, status, page: '/pages/home/', state: 'default', lang: 'en', anchor: { selector: 'h1', text: 'Home' }, body: `body ${id}`, createdOn: '2000-01-01', history: [{ on, by: 'x', status, note: '' }] }) as Comment;
const writeComments = (dir: string, list: Comment[]) => writeFileSync(join(dir, 'comments.json'), JSON.stringify({ comments: list }));
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

describe('the failure of a command', () => {
  test('a design error is a plain Error with its message, any other error as it is', async () => {
    const plain = await failureOf('/c', new DesignError('x', 'said')) as Error;
    assert.deepEqual([plain.constructor, plain.message], [Error, 'said']);
    const defect = new TypeError('broken');
    assert.equal(await failureOf('/c', defect), defect);
  });

  test('a missing file is the system\'s error on its absolute path', async () => {
    const failure = await failureOf(join(ROOT, 'content'), fileMissingError('ui/nope.json'));
    assert.match((failure as Error).message, /^ENOENT: no such file or directory, open '.*nope\.json'$/);
  });

  test('an AggregateError (work and clean-up failed) is the error of the work', async () => {
    const both = new AggregateError([new DesignError('x', 'work'), new Error('clean-up')], 'work');
    assert.equal((workError(both) as Error).message, 'work');
    assert.equal((await failureOf('/c', both) as Error).message, 'work');
  });

  test('the error of the work is found under nested AggregateErrors, and each further one is said once', async () => {
    const work = new DesignError('x', 'work');
    const inner = new AggregateError([work, new Error('page')], 'work');
    const outer = new AggregateError([inner, new Error('server')], 'work');
    assert.equal(workError(outer), work);
    const lines: string[] = [];
    await assert.rejects(runCommand('/c', async () => {
      throw outer;
    }, (line) => lines.push(line)), { name: 'Error', message: 'work' });
    assert.deepEqual(lines, ['clean-up also failed: page', 'clean-up also failed: server']);
    const none: string[] = [];
    await assert.rejects(runCommand('/c', async () => {
      throw work;
    }, (line) => none.push(line)), { message: 'work' });
    assert.deepEqual(none, []);
  });

  test('with no writer given, each further error is a line of the standard error', async (context) => {
    const both = new AggregateError([new AggregateError([new DesignError('x', 'work'), new Error('page')], 'work'), new Error('server')], 'work');
    const written: string[] = [];
    const stderr = context.mock.method(process.stderr, 'write', (text: string) => written.push(text));
    const failure = await runCommand('/c', async () => {
      throw both;
    }).catch((error) => error);
    stderr.mock.restore();
    assert.equal(failure.message, 'work');
    assert.deepEqual(written, ['clean-up also failed: page\n', 'clean-up also failed: server\n']);
  });

  test('runCommand gives the result, or ends on the failure', async () => {
    assert.equal(await runCommand('/c', async () => 5), 5);
    await assert.rejects(runCommand('/c', async () => {
      throw new DesignError('x', 'said');
    }), { name: 'Error', message: 'said' });
  });
});

describe('check, status, migrate', () => {
  test('check writes its lines and gives the exit code', () => withDesign(async (dir, output) => {
    assert.equal(await runCheck({ content: dir, toolkit, designDir: 'design', output }), 0);
    assert.equal(output.lines.at(-1), '\nDesign check: OK');
    rmSync(join(dir, 'ui', 'pages', 'home', 'page.md'));
    assert.equal(await runCheck({ content: dir, toolkit, designDir: 'design', output: new MemoryOutput() }), 1);
  }));

  test('status writes its lines to the output given', () => withDesign(async (dir, output) => {
    writeComments(dir, [comment('C-001', 'open')]);
    await runStatus({ content: dir, toolkit, output });
    assert.equal(output.lines[0], '\nDesign changes in progress (not finished): 0');
    assert.equal(output.lines.includes('  - C-001 · /pages/home/?state=default · body C-001'), true);
  }));

  test('migrate says what moved', () => withDesign(async (dir, output) => {
    assert.equal(await runMigrate({ content: dir, toolkit, output, args: [] }), 0);
    // `!`: a migration that moves says it
    assert.match(output.lines[0]!, /^Moved: pages, tokens/);
    assert.equal(existsSync(join(dir, 'ui', 'pages', 'home', 'page.md')), true);
  }, join(FIXTURES, 'old-layout')));

  const TSCONFIG_LINE = 'If this project has a tsconfig.json that covers the design folder, add that folder to its "exclude" (if it has no "exclude" yet, list its output folder there too, such as "dist"), or its own type check reads the design.';

  const stayed = (dir: string) => [existsSync(join(dir, 'pages', 'home', 'page.md')), existsSync(join(dir, 'ui'))];

  test('migrate --dry-run, or npm\'s own option, says what would move and moves nothing', () => withDesign(async (dir, output) => {
    assert.equal(await runMigrate({ content: dir, toolkit, output, args: ['--dry-run'] }), 0);
    const converted = 'Would convert to typed texts (keys.ts and <lang>.ts beside them): ui/i18n/en.json';
    assert.deepEqual(output.lines, ['Would move: pages, tokens, i18n, DECISIONS.md', converted, TSCONFIG_LINE, 'Dry run: nothing changed.']);
    const fromNpm = new MemoryOutput();
    assert.equal(await runMigrate({ content: dir, toolkit, output: fromNpm, args: [], npmDryRun: 'true' }), 0);
    assert.deepEqual(fromNpm.lines, ['Would move: pages, tokens, i18n, DECISIONS.md', converted, TSCONFIG_LINE, "Dry run (npm's dry-run option is on): nothing changed. To migrate: run it again with npm's --no-dry-run option (before the command name with npx)"]);
    assert.deepEqual(stayed(dir), [true, false]);
  }, join(FIXTURES, 'old-layout')));

  test('migrate ends on 1 when the texts are not converted, in a dry run too: the moves are still made', () => withDesign(async (dir, output) => {
    writeFileSync(join(dir, 'i18n', 'en.json'), '{ bad');
    const why = ['  ui/i18n/en.json: not valid JSON'];
    assert.equal(await runMigrate({ content: dir, toolkit, output, args: ['--dry-run'] }), 1);
    assert.deepEqual(output.lines, ['Would move: pages, tokens, i18n, DECISIONS.md', 'Texts that would not be converted (none would be):', ...why, 'Dry run: nothing changed.']);
    assert.deepEqual(stayed(dir), [true, false]);
    const real = new MemoryOutput();
    assert.equal(await runMigrate({ content: dir, toolkit, output: real, args: [] }), 1);
    assert.deepEqual(real.lines, ['Moved: pages, tokens, i18n, DECISIONS.md', 'Texts not converted (none was):', ...why, 'Then: npm run check, and commit the move (git sees it as renames).']);
    assert.deepEqual(readdirSync(join(dir, 'ui', 'i18n')), ['en.json']);
  }, join(FIXTURES, 'old-layout')));

  test('a failure of the migration itself is not turned into a refusal: it ends as it did', () => withDesign(async (dir, output) => {
    // a file where the folder ui/ must be made
    writeFileSync(join(dir, 'ui'), 'a file');
    const errors = new MemoryOutput();
    await assert.rejects(runMigrate({ content: dir, toolkit, output, errors, args: [] }), { code: 'EEXIST' });
    assert.deepEqual(errors.lines, []);
    assert.deepEqual(output.lines, []);
    assert.deepEqual(stayed(dir), [true, true]);
    assert.equal(readFileSync(join(dir, 'ui'), 'utf8'), 'a file');
  }, join(FIXTURES, 'old-layout')));

  test('migrate refuses an unknown argument, nothing said, nothing moved', () => withDesign(async (dir, output) => {
    const errors = new MemoryOutput();
    assert.equal(await runMigrate({ content: dir, toolkit, output, errors, args: ['--dryrun'] }), 1);
    assert.deepEqual(errors.lines, ['migrate: unknown argument "--dryrun" (the only option is --dry-run)']);
    assert.deepEqual(output.lines, []);
    assert.deepEqual(stayed(dir), [true, false]);
  }, join(FIXTURES, 'old-layout')));
});

describe('comments', () => {
  const run = (dir: string, output: MemoryOutput, args: string[], anchors?: CommentsCommandInput['anchors']) => runComments({ content: dir, toolkit, args, output, ...(anchors ? { anchors } : {}) });

  test('the open ones by default, all, and the cleaning advice', () => withDesign(async (dir, output) => {
    writeComments(dir, [comment('C-001', 'open'), comment('C-002', 'done')]);
    await run(dir, output, []);
    assert.equal(output.lines[0], '1 open comment(s)');
    // `!`: the review says at least the number of comments
    assert.match(output.lines.at(-1)!, /^\n1 comment\(s\) done/);
    const all = new MemoryOutput();
    await run(dir, all, ['all']);
    assert.equal(all.lines[0], '2 comment(s)');
  }));

  test('resolve is by the agent with the note, reopen by the owner', () => withDesign(async (dir, output) => {
    writeComments(dir, [comment('C-001', 'open')]);
    await run(dir, output, ['resolve', 'C-001', 'did', 'it']);
    await run(dir, output, ['reopen', 'C-001']);
    assert.deepEqual(output.lines, ['C-001 is now resolved', 'C-001 is now open']);
    // `!`: the one comment written above
    const { history } = (readJson(join(dir, 'comments.json')) as CommentsFile).comments[0]!;
    assert.deepEqual(history.slice(1).map(({ by, note }) => [by, note]), [['agent', 'did it'], ['Your name', '']]);
  }));

  test('refusals: done, a resolve or an anchor without its arguments, a comment that is not there', () => withDesign(async (dir, output) => {
    writeComments(dir, []);
    await assert.rejects(run(dir, output, ['done', 'C-001']), /Only the design owner marks a comment done/);
    await assert.rejects(run(dir, output, ['resolve']), /Usage: npm run comments -- resolve C-001 "note"/);
    await assert.rejects(run(dir, output, ['anchor', 'C-001']), /Usage: npm run comments -- anchor/);
    await assert.rejects(run(dir, output, ['anchor', 'C-009', 'h1']), { message: 'No comment C-009' });
  }));

  test('check and anchor use the pages: lost, changed and moved', () => withDesign(async (dir, output) => {
    writeComments(dir, [comment('C-001', 'open'), comment('C-002', 'open')]);
    const seen: { check: string[][]; compute: string[][] } = { check: [], compute: [] };
    const checkAnchors = { execute: async ({ comments }) => (seen.check.push(comments.map(({ id }) => id)), [{ comment: comments[0], problem: 'lost' }, { comment: comments[1], problem: 'changed', now: 'New' }]) } as CheckAnchorsUseCase;
    const computeAnchor = { execute: async (input) => (seen.compute.push([(input.comment as Comment).id, input.selector]), { selector: input.selector, text: 'T'.repeat(70) }) } as ComputeAnchorUseCase;
    const anchors = async () => {
      const { listComments, moveCommentAnchor } = await composeDesign({ content: dir, toolkit });
      return {
        checkCommentAnchors: new CheckCommentAnchorsUseCase({ listComments, checkAnchors }),
        reanchorComment: new ReanchorCommentUseCase({ listComments, computeAnchor, moveCommentAnchor }),
      } as AnchorUseCases;
    };
    await run(dir, output, ['check'], anchors);
    assert.equal(output.lines[0], '2 comment(s) to re-anchor (npm run comments -- anchor C-00x "<css selector>"):');
    // `!` (both): the two problems above are listed after the header
    assert.match(output.lines[1]!, /\n {2}LOST: no element at this place any more$/);
    assert.match(output.lines[2]!, /\n {2}CHANGED: the element there now reads "New"$/);
    const moved = new MemoryOutput();
    await run(dir, moved, ['anchor', 'C-001', '.a', 'why', 'now'], anchors);
    assert.deepEqual(moved.lines, [`C-001 now points at .a ("${'T'.repeat(60)}")`]);
    assert.deepEqual(seen, { check: [['C-001', 'C-002']], compute: [['C-001', '.a']] });
    const [first] = (readJson(join(dir, 'comments.json')) as CommentsFile).comments;
    // `!` (all): the first comment was just moved, which keeps where it was and adds to its history
    assert.deepEqual([first!.anchor.selector, first!.origin!.selector], ['.a', 'h1']);
    assert.match(first!.history.at(-1)!.note, /; why now$/);
    const fine = new MemoryOutput();
    // only the use case `check` calls is there, and its `execute` alone
    await run(dir, fine, ['check'], async () => ({ checkCommentAnchors: { execute: async () => [] } }) as unknown as AnchorUseCases);
    assert.deepEqual(fine.lines, ['Every comment still points at its element.']);
  }));

  test('clean shows the old done ones, and deletes them with --yes', () => withDesign(async (dir, output) => {
    // ten days old, away from both ages asked (7 and 30): each age gives another result
    const tenDaysAgo = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
    const all = [comment('C-001', 'done'), comment('C-002', 'open'), comment('C-003', 'done', tenDaysAgo)];
    const ids = () => (readJson(join(dir, 'comments.json')) as CommentsFile).comments.map(({ id }) => id);
    writeComments(dir, all);
    await run(dir, output, ['clean']);
    assert.deepEqual(output.lines, ['1 comment(s) done more than 30 days ago (add --yes to delete them, only after the design owner said yes)', '  C-001 · done 2000-01-02 · /pages/home/ · body C-001']);
    const week = new MemoryOutput();
    await run(dir, week, ['clean', '7']);
    assert.deepEqual(week.lines.map((line) => line.split(' · ')[0]), ['2 comment(s) done more than 7 days ago (add --yes to delete them, only after the design owner said yes)', '  C-001', '  C-003']);
    const byDefault = new MemoryOutput();
    await run(dir, byDefault, ['clean', '--yes']);
    assert.deepEqual([byDefault.lines, ids()], [['1 comment(s) done more than 30 days ago deleted: C-001'], ['C-002', 'C-003']]);
    writeComments(dir, all);
    const deleted = new MemoryOutput();
    await run(dir, deleted, ['clean', '7', '--yes']);
    assert.deepEqual([deleted.lines, ids()], [['2 comment(s) done more than 7 days ago deleted: C-001, C-003'], ['C-002']]);
    const none = new MemoryOutput();
    await run(dir, none, ['clean']);
    assert.deepEqual(none.lines, ['0 comment(s) done more than 30 days ago']);
  }));

  test('the anchors of a design are wired with a browser and a server', () => withDesign(async (dir) => {
    const events: string[] = [];
    // only what the anchors check calls of playwright's chromium
    const chromium = {
      launch: async () => {
        events.push('launch');
        return { close: async () => events.push('close'), newPage: async () => ({ goto: async (url: string) => events.push(url.replace(/:\d+/, ':0')), waitForSelector: async () => {}, evaluate: async () => null, close: async () => {} }) };
      },
    } as unknown as BrowserType;
    const { checkAnchors } = await composeAnchors({ content: dir, toolkit, environment: {}, chromium });
    const problems = await checkAnchors.execute({ comments: [comment('C-001', 'open')] });
    assert.deepEqual(problems.map(({ problem }) => problem), ['lost']);
    assert.deepEqual(events, ['launch', 'http://localhost:0/pages/home/?state=default&lang=en&shot=1', 'close']);
  }));
});

describe('the compiler of the commands that drive a browser', () => {
  const programs = () => process.getActiveResourcesInfo().filter((name) => name === 'ProcessWrap').length;
  // the program's handle may be closed a little after its end
  async function none(before: number) {
    for (let time = 0; time < 100 && programs() > before; time += 1) await new Promise((done) => setTimeout(done, 20));
    return programs() === before;
  }
  /** A browser whose pages ask the server for a script compiled from TypeScript, as a page of the design would. */
  function askingChromium(asked: string[]) {
    const page = () => ({
      on() {},
      goto: async (url: string) => asked.push(await (await fetch(new URL('/pages/home/helper.js', url))).text()),
      waitForSelector: async () => {},
      // the anchor of a selector (computeAnchor gives a text); nothing for the rest
      evaluate: async (_fn: unknown, argument: unknown) => (typeof argument === 'string' ? { selector: argument } : null),
      screenshot: async () => Buffer.from([1]),
      close: async () => {},
    });
    const context = { newPage: async () => page(), close: async () => {} };
    // only what the commands call of playwright's chromium
    return { launch: async () => ({ newPage: async () => page(), newContext: async () => context, close: async () => {} }) } as unknown as BrowserType;
  }
  const typed = (dir: string) => writeFileSync(join(dir, 'ui', 'pages', 'home', 'helper.ts'), 'export const a: number = 1;\n');

  test('the anchors check leaves no program running', () => withDesign(async (dir) => {
    typed(dir);
    const asked: string[] = [];
    const before = programs();
    const { checkAnchors } = await composeAnchors({ content: dir, toolkit, environment: {}, chromium: askingChromium(asked) });
    await checkAnchors.execute({ comments: [comment('C-001', 'open')] });
    assert.deepEqual(asked, ['export const a = 1;\n']);
    assert.equal(await none(before), true);
  }));

  test('two sessions of one composition both get the compiled script, and leave no program running', () => withDesign(async (dir) => {
    typed(dir);
    const asked: string[] = [];
    const before = programs();
    const { checkAnchors, computeAnchor } = await composeAnchors({ content: dir, toolkit, environment: {}, chromium: askingChromium(asked) });
    await checkAnchors.execute({ comments: [comment('C-001', 'open')] });
    assert.deepEqual(await computeAnchor.execute({ comment: comment('C-001', 'open'), selector: 'h1' }), { selector: 'h1' });
    assert.deepEqual(asked, ['export const a = 1;\n', 'export const a = 1;\n']);
    assert.equal(await none(before), true);
  }));

  test('shoot leaves no program running', () => withDesign(async (dir, output) => {
    typed(dir);
    writeFileSync(join(dir, 'ui', 'pages', 'home', 'screens.json'), '[{ "name": "default", "viewports": ["mobile"] }]');
    const asked: string[] = [];
    const before = programs();
    await runShoot({ content: dir, toolkit, designDir: 'design', args: ['pages/home', '--lang', 'en'], output, chromium: askingChromium(asked), environment: {} });
    assert.deepEqual(asked, ['export const a = 1;\n']);
    assert.equal(await none(before), true);
  }));
});

describe('wireframes, diagrams, documents', () => {
  test('wireframes: the list, one, the images again', () => withDesign(async (dir, output) => {
    const run = (args: string[], out: MemoryOutput) => runWireframes({ content: dir, toolkit, designDir: 'design', args, output: out });
    await run([], output);
    assert.equal(output.lines.at(-1), '\nDetails: npm run wireframes -- <id>');
    const one = new MemoryOutput();
    await run(['home'], one);
    // `!`: a wireframe that is there is described
    assert.match(one.lines[0]!, /^Wireframe home:/);
    writeFileSync(join(dir, 'ui', 'wireframes', 'home.svg'), 'stale');
    const svg = new MemoryOutput();
    await run(['svg'], svg);
    assert.deepEqual(svg.lines, ['1 image(s) made again in design/ui/wireframes/']);
    assert.equal(readFileSync(join(dir, 'ui', 'wireframes', 'home.svg'), 'utf8').startsWith('<svg'), true);
    rmSync(join(dir, 'ui', 'wireframes'), { recursive: true });
    const none = new MemoryOutput();
    await run([], none);
    assert.deepEqual(none.lines, ['No wireframe yet (the owner draws them at /wireframes/ with npm run serve).']);
  }));

  test('diagrams: the list, one, the shapes, the images again', () => withDesign(async (dir, output) => {
    const run = (args: string[], out: MemoryOutput) => runDiagrams({ content: dir, toolkit, designDir: 'design', args, output: out });
    await run([], output);
    assert.equal(output.lines.at(-1), '\nDetails: npm run diagrams -- <id>');
    const one = new MemoryOutput();
    await run(['overview'], one);
    // `!`: a diagram that is there is described
    assert.match(one.lines.at(-1)!, /^\nFiles: design\/architecture\/diagrams\/overview\.json/);
    const shapes = new MemoryOutput();
    mkdirSync(join(dir, 'architecture', 'shapes'), { recursive: true });
    writeFileSync(join(dir, 'architecture', 'shapes', 'mine.svg'), readFileSync(join(toolkit, 'shapes', 'rect.svg')));
    await run(['shapes'], shapes);
    assert.equal(shapes.lines.some((line) => line.includes('design/architecture/shapes/mine.svg')), true);
    const svg = new MemoryOutput();
    await run(['svg'], svg);
    assert.deepEqual(svg.lines, ['1 image(s) made again in design/architecture/diagrams/']);
    rmSync(join(dir, 'architecture', 'diagrams'), { recursive: true });
    const none = new MemoryOutput();
    await run([], none);
    assert.deepEqual(none.lines, ['No diagram yet (drawn at /architecture/ with npm run serve, or written as JSON: npm run diagrams -- shapes).']);
  }));

  test('documents: both roots with what each one shows, or where they go', () => withDesign(async (dir, output) => {
    await runDocuments({ content: dir, toolkit, designDir: 'design', output });
    assert.deepEqual(output.lines.filter((line) => !line.startsWith('  ')), ['design/documents/', 'design/architecture/docs/']);
    writeFileSync(join(dir, 'documents', 'plain.md'), '# Plain\n');
    const plain = new MemoryOutput();
    await runDocuments({ content: dir, toolkit, designDir: 'design', output: plain });
    assert.equal(plain.lines.some((line) => line.startsWith('  plain.md') && !line.includes('shows:')), true);
    rmSync(join(dir, 'documents'), { recursive: true });
    rmSync(join(dir, 'architecture'), { recursive: true });
    const none = new MemoryOutput();
    await runDocuments({ content: dir, toolkit, designDir: 'design', output: none });
    assert.equal(none.lines.length, 1);
  }));
});

test('shoot takes the pictures of the targets through the browser', () => withDesign(async (dir, output) => {
  const context = { newPage: async () => ({ setContent: async () => {}, locator: () => ({ screenshot: async () => Buffer.from('png') }) }), close: async () => {} };
  // only what the shoot of a wireframe calls of playwright's chromium
  const chromium = { launch: async () => ({ newContext: async () => context, close: async () => {} }) } as unknown as BrowserType;
  assert.equal(await runShoot({ content: dir, toolkit, designDir: 'design', args: ['wireframes/home'], output, chromium, environment: {} }), 0);
  assert.deepEqual(output.lines, ['1 screenshot(s) in design/ui/screenshots/ and design/architecture/screenshots/']);
  assert.equal(readFileSync(join(dir, 'ui', 'screenshots', 'wireframes', 'home.png'), 'utf8'), 'png');
}));

test('shoot: a refused argument is one line and the exit code 1, with no browser started', () => withDesign(async (dir, output) => {
  const errors = new MemoryOutput();
  const launched: unknown[] = [];
  // only the launch is there: it must not be called
  const chromium = { launch: async (options: unknown) => { launched.push(options); throw new Error('no browser here'); } } as unknown as BrowserType;
  const cases: [string[], string][] = [
    [['--foo'], 'shoot: unknown argument "--foo" (options: --lang <code>, --viewport <name>)'],
    [['pages/home', '--lang'], 'shoot: --lang needs a value, for example --lang fr'],
  ];
  for (const [args] of cases) assert.equal(await runShoot({ content: dir, toolkit, designDir: 'design', args, output, errors, chromium, environment: {} }), 1);
  assert.deepEqual([errors.lines, output.lines, launched], [cases.map(([, line]) => line), [], []]);
}));

test('shoot and deliver refuse an argument before they read a damaged design.json', () => withDesign(async (dir, output) => {
  writeFileSync(join(dir, 'design.json'), '{');
  const errors = new MemoryOutput();
  assert.equal(await runShoot({ content: dir, toolkit, designDir: 'design', args: ['--foo'], output, errors, environment: {} }), 1);
  assert.equal(await runDeliver({ args: ['ui', '--foo'], packaged: false, content: dir, toolkit, packageFolder: DIST, root: dirname(dir), output, errors, environment: childEnvironment() }), 1);
  assert.deepEqual([errors.lines, output.lines], [[
    'shoot: unknown argument "--foo" (options: --lang <code>, --viewport <name>)',
    'deliver: unknown argument "--foo" (options: --dry-run, --yes, --no-pr, --message <text>)',
  ], []]);
}));

test('shoot: a failure that is not a refusal of the arguments is thrown on', () => withDesign(async (dir, output) => {
  const errors = new MemoryOutput();
  // only what is called before the targets are refused
  const chromium = { launch: async () => ({ newContext: async () => ({ close: async () => {} }), close: async () => {} }) } as BrowserType;
  await assert.rejects(runShoot({ content: dir, toolkit, designDir: 'design', args: ['nope/zz'], output, errors, chromium, environment: {} }), { code: 'shoot-unknown-target' });
  assert.deepEqual(errors.lines, []);
}));

test('the wireframes, diagrams and documents do not need design.json: one being repaired does not stop them', () => withDesign(async (dir) => {
  // the day `documents` shows is the time of the file: set here, on the copy (CR-28)
  const time = new Date('2026-03-04T12:00:00.000Z');
  for (const path of [['documents', 'features', 'home.md'], ['architecture', 'docs', 'overview.md']]) utimesSync(join(dir, ...path), time, time);
  const WIREFRAMES = ['home  "Home (example)"  page: home  375 × 812  6 element(s), 4 note(s)  (2026-12-12)', '\nDetails: npm run wireframes -- <id>'];
  const OVERVIEW = [
    [
      'Diagram overview: "System overview (example)"  9 element(s), 8 link(s)  (2026-12-12)',
      'The architect says: Example diagram of the starter kit: how the application is deployed. Replace it with yours.',
      '',
      'Elements, top to bottom:',
      '  n4 "Cloud (one region)" (Zone)',
      '  n6 "Orders DB" (Database)  in Cloud (one region)',
      '  n2 "Web app" (Web app)',
      '  n1 "Customer" (User)',
      '  [1] n5 "API" (Service)  in Cloud (one region)  NOTE: REST, JSON; the only entry point.',
      '  n9 "Payment provider" (Cloud)',
      '  n3 "Mobile app" (Mobile app)',
      '  n7 "Events" (Queue)  in Cloud (one region)',
      '  n8 "Worker" (Server)  in Cloud (one region)',
      '',
      'Links:',
      '  "Customer" (User) → "Web app" (Web app): uses',
      '  "Customer" (User) → "Mobile app" (Mobile app): uses',
      '  "Web app" (Web app) → "API" (Service): HTTPS',
      '  "Mobile app" (Mobile app) → "API" (Service): HTTPS',
      '  "API" (Service) → "Orders DB" (Database): SQL',
      '  "API" (Service) → "Events" (Queue): publishes (dashed)',
      '  "Events" (Queue) → "Worker" (Server): consumes (dashed)',
      '  [2] "API" (Service) → "Payment provider" (Cloud): charges  NOTE: Card data never reaches our servers.',
    ].join('\n'),
    '\nFiles: design/architecture/diagrams/overview.json (exact), design/architecture/diagrams/overview.svg (the image, notes numbered under it), design/architecture/screenshots/diagrams/overview.png (after npm run shoot -- diagrams)',
  ];
  const DOCUMENTS = [
    'design/documents/',
    '  features/home.md                         "Home (example feature)"  shows: wireframe home, page home?state=empty  (2026-03-04)',
    'design/architecture/docs/',
    '  overview.md                              "Architecture overview (example)"  shows: diagram overview  (2026-03-04)',
  ];
  const damaged = { code: 'file-not-json', message: 'design.json is not valid JSON: correct it, or restore it from git. Its text is not shown: it may hold private data, such as a password or a token.', params: { path: 'design.json' } };
  for (const [text, reason] of [['{ bad', damaged], ['null', TypeError]] as const) {
    writeFileSync(join(dir, 'design.json'), text);
    const said = async (run: (input: WireframesCommandInput) => Promise<void>, args: string[]) => {
      const output = new MemoryOutput();
      await run({ content: dir, toolkit, designDir: 'design', args, output });
      return output.lines;
    };
    assert.deepEqual(await said(runWireframes, []), WIREFRAMES, text);
    assert.deepEqual(await said(runDiagrams, ['overview']), OVERVIEW, text);
    assert.deepEqual(await said(runDocuments, []), DOCUMENTS, text);
    await assert.rejects(runStatus({ content: dir, toolkit, output: new MemoryOutput() }), reason);
    await assert.rejects(runComments({ content: dir, toolkit, args: [], output: new MemoryOutput() }), reason);
  }
}));

describe('deliver', () => {
  const run = async (dir: string, args: string[], extra: Partial<DeliverCommandInput> = {}) => {
    const output = new MemoryOutput();
    const errors = new MemoryOutput();
    const code = await runDeliver({ args, packaged: false, content: dir, toolkit, packageFolder: DIST, root: dirname(dir), output, errors, prompt: new ScriptedPrompt([], false), environment: childEnvironment(), ...extra });
    return { code, output: output.lines, errors: errors.lines };
  };

  test('a refusal is `deliver: <message>` and the exit code 1, for a delivery and for a pull', () => withDesign(async (dir) => {
    for (const args of [['ui'], ['pull', 'ui']]) {
      const result = await run(dir, args);
      assert.equal(result.code, 1);
      // `!`: a refusal says one line
      assert.match(result.errors[0]!, /^deliver: no "delivery" in design\.json/);
    }
  }));

  test('a refused argument is `deliver: <message>` and the exit code 1, nothing said', () => withDesign(async (dir) => {
    for (const [args, line] of [
      [['ui', '--dryrun'], 'deliver: unknown argument "--dryrun" (options: --dry-run, --yes, --no-pr, --message <text>)'],
      [['pull', 'ui', '-y'], 'deliver: unknown argument "-y" (options: --dry-run, --yes, --no-pr, --message <text>)'],
    ] satisfies [string[], string][]) assert.deepEqual(await run(dir, args), { code: 1, output: [], errors: [line] });
  }));

  test('npm\'s own options are given to the use case', async () => {
    const received: unknown[] = [];
    // the use cases hold only what the command calls
    const compose = (async () => ({ deliver: { execute: async (input: unknown) => received.push(input) } as unknown as DeliverDesignUseCase, pull: {} as PullDesignUseCase, errors: new MemoryOutput() })) as Compose;
    // no folder is given: `compose` above reads none
    assert.equal(await runDeliver({ args: ['ui'], packaged: false, npm: { dryRun: 'true', pr: '' }, compose } as DeliverCommandInput), 0);
    assert.deepEqual(received, [{ args: ['ui'], packaged: false, npm: { dryRun: 'true', pr: '' } }]);
  });

  // use cases that hold only what the command calls
  const composing = (deliverError: unknown, errors: Output) => (async () => ({ deliver: { execute: () => Promise.reject(deliverError) } as unknown as DeliverDesignUseCase, pull: {} as PullDesignUseCase, errors })) as Compose;
  const failingCleanUp = async (error: Error) => withCleanup(() => Promise.reject(error), [() => Promise.reject(new Error('cannot remove'))]).catch((thrown) => thrown);

  test('a refusal whose clean-up failed too is `deliver: <message>`, the failed clean-up on its own line, and the exit code 1', async () => {
    const errors = new MemoryOutput();
    const thrown = await failingCleanUp(new DesignError('delivery-nothing-to-do', 'nothing to deliver.'));
    assert.equal(await runDeliver({ args: ['ui'], packaged: false, compose: composing(thrown, errors) } as DeliverCommandInput), 1);
    assert.deepEqual(errors.lines, ['deliver: nothing to deliver.', 'clean-up also failed: cannot remove']);
  });

  test('an ordinary failure with a failed clean-up is thrown on: runCommand says the clean-up once', async () => {
    const errors = new MemoryOutput();
    const thrown = await failingCleanUp(new TypeError('a defect'));
    const lines: string[] = [];
    await assert.rejects(runCommand('/c', () => runDeliver({ args: ['ui'], packaged: false, compose: composing(thrown, errors) } as DeliverCommandInput), (line) => lines.push(line)), { name: 'TypeError', message: 'a defect' });
    assert.deepEqual([errors.lines, lines], [[], ['clean-up also failed: cannot remove']]);
  });

  test('a design.json that is not there is not a refusal: it ends the command', () => withDesign(async (dir) => {
    rmSync(join(dir, 'design.json'));
    await assert.rejects(run(dir, ['ui']), { code: 'file-missing' });
  }));

  test('a dry run against a repository on this machine checks the design first and sends nothing', { skip: hasGit ? false : 'git is not installed' }, () => withDesign(async (dir) => {
    const remote = join(dirname(dir), 'remote');
    mkdirSync(remote);
    try {
      const git = makeGit({ GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' });
      git(remote, 'init', '--quiet', '-b', 'main');
      writeFileSync(join(remote, 'README.md'), 'x\n');
      git(remote, 'add', '-A');
      git(remote, 'commit', '--quiet', '-m', 'first');
      const config = readJson(join(dir, 'design.json')) as DesignConfig;
      // written relative: it is looked for from the root of the repository (dirname(dir)), not from where the command runs
      config.delivery = { repository: `./${basename(remote)}`, base: 'main', folder: 'design' };
      writeFileSync(join(dir, 'design.json'), JSON.stringify(config));
      const result = await run(dir, ['ui', '--dry-run']);
      assert.equal(result.code, 0);
      assert.equal(result.output.at(-1), 'Dry run: nothing was sent.');
      assert.deepEqual(result.errors, []);
      // the check runs first and on this design: a broken one is refused before anything is read in the repository
      rmSync(join(dir, 'ui', 'pages', 'home', 'page.md'));
      const broken = await run(dir, ['ui', '--dry-run']);
      assert.equal(broken.code, 1);
      // `!` (both): a refusal says one line, and a split text has a first part
      assert.equal(broken.errors[0]!.split('\n')[0], 'deliver: npm run check fails: fix the design first.');
      assert.equal(broken.output.some((line) => line.startsWith('Reading ')), false);
    } finally {
      rmSync(remote, { recursive: true, force: true });
    }
  }));
});

describe('the setup', () => {
  test('the repository root: git\'s, else the folder above the design folder, else the current one', async () => {
    // the answers hold only what the setup reads: no stderr
    const runner = (answer: object) => ({ run: async () => answer }) as ProcessRunner;
    assert.equal(await repositoryRoot(runner({ status: 0, stdout: '/repo\n' }), '/x'), '/repo');
    assert.equal(await repositoryRoot(runner({ status: 128, stdout: '' }), ROOT), ROOT);
    assert.equal(await repositoryRoot(runner({ status: null, stdout: '' }), join(ROOT, 'content')), ROOT);
    assert.equal(await repositoryRoot(runner({ status: 0, stdout: '  ' }), ROOT), ROOT);
  });

  test('git is asked for the top of the repository, from the current folder', async () => {
    const calls: unknown[][] = [];
    // the answer holds only what the setup reads: no stderr
    await repositoryRoot({ run: async (...call) => (calls.push(call), { status: 0, stdout: '/repo\n' }) } as ProcessRunner, '/x');
    assert.deepEqual(calls, [['git', ['rev-parse', '--show-toplevel'], { cwd: '/x' }]]);
  });

  test('init from a folder of a git repository installs at its root', { skip: hasGit ? false : 'git is not installed' }, async () => {
    const temp = mkdtempSync(join(tmpdir(), 'dezaign-setup-'));
    try {
      makeGit({})(temp, 'init', '--quiet');
      const below = join(temp, 'sub');
      mkdirSync(below);
      const commands = setupCommands({ packageFolder: DIST, current: below, output: new MemoryOutput(), prompt: new ScriptedPrompt([], false), environment: childEnvironment({ DEZAIGN_SPEC: 'file:x' }) });
      await commands.init(['--empty', '--yes', '--no-install']);
      assert.deepEqual([existsSync(join(temp, 'design', 'design.json')), existsSync(join(below, 'design'))], [true, false]);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  });

  test('only DEZAIGN_SPEC replaces a toolkit declared from a folder', async () => {
    for (const [environment, written] of [[{}, 'file:../dz'], [{ DEZAIGN_SPEC: 'file:x' }, 'file:x']] satisfies [Record<string, string>, string][]) {
      const temp = mkdtempSync(join(tmpdir(), 'dezaign-setup-'));
      try {
        writeFileSync(join(temp, 'package.json'), '{"devDependencies":{"dezaign-toolkit":"file:../dz"}}');
        const commands = setupCommands({ packageFolder: DIST, current: temp, output: new MemoryOutput(), prompt: new ScriptedPrompt([], false), environment: childEnvironment({ ...environment, GIT_CEILING_DIRECTORIES: dirname(temp) }) });
        await commands.init(['--empty', '--yes', '--root', '--no-install']);
        assert.equal((readJson(join(temp, 'package.json')) as Manifest).devDependencies['dezaign-toolkit'], written);
      } finally {
        rmSync(temp, { recursive: true, force: true });
      }
    }
  });

  test('init, then skills, in a folder of its own', async () => {
    const temp = mkdtempSync(join(tmpdir(), 'dezaign-setup-'));
    try {
      const output = new MemoryOutput();
      const commands = setupCommands({ packageFolder: DIST, current: temp, output, prompt: new ScriptedPrompt([], false), environment: childEnvironment({ DEZAIGN_SPEC: 'file:x', GIT_CEILING_DIRECTORIES: dirname(temp) }) });
      assert.deepEqual(Object.keys(commands), ['init', 'adopt', 'skills']);
      // npm's own --dry-run reaches the use case from the environment: init, which has no dry run, writes nothing
      const npm = setupCommands({ packageFolder: DIST, current: temp, output, prompt: new ScriptedPrompt([], false), environment: childEnvironment({ npm_config_dry_run: 'true', GIT_CEILING_DIRECTORIES: dirname(temp) }) });
      await assert.rejects(npm.init(['--empty', '--yes', '--no-install']), { code: 'setup-no-dry-run' });
      const upper = setupCommands({ packageFolder: DIST, current: temp, output, prompt: new ScriptedPrompt([], false), environment: { ...childEnvironment({ GIT_CEILING_DIRECTORIES: dirname(temp) }), NPM_CONFIG_DRY_RUN: 'true' } });
      await assert.rejects(upper.init(['--empty', '--yes', '--no-install']), { code: 'setup-no-dry-run' });
      assert.deepEqual(readdirSync(temp), []);
      await commands.init(['--empty', '--yes', '--no-install']);
      assert.equal((readJson(join(temp, 'design', 'package.json')) as Manifest).devDependencies['dezaign-toolkit'], 'file:x');
      assert.equal((readJson(join(temp, 'design', 'package.json')) as Manifest).name, `${basename(temp)}-design`);
      const skill = join(temp, '.agents', 'skills', 'design-toolkit');
      rmSync(skill, { recursive: true });
      await commands.skills([]);
      assert.equal(existsSync(join(skill, 'SKILL.md')), true);
      await assert.rejects(commands.adopt(['--dry-run']), { code: 'setup-nothing-to-adopt' });
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  });
});
