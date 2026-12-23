// Symbolic links of a design or of a clone, which may come from other people: nothing outside the folder is read, written or
// served through one. The links are junctions on Windows (no special right needed), symbolic links elsewhere. Every refused
// case has a target that exists and would be read or written without the guard (CR-26).
import test, { describe, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir, userInfo } from 'node:os';
import path, { dirname, join } from 'node:path';
import { GitSignIn } from '../../dist/toolkit/tools/app/deliver/sign-in.mjs';
import { FakeProcessRunner } from '../app/helpers/fake-process-runner.mts';
import { RecordingOutput, ScriptedPrompt } from '../app/helpers/scripted-prompt.mts';
import { FsDesignFiles } from '../../dist/toolkit/tools/details/fs/design-files.mjs';
import { FsFileTimes } from '../../dist/toolkit/tools/details/fs/file-times.mjs';
import { leadsOutside, mayReach, realPathOf, segmentsBetween } from '../../dist/toolkit/tools/details/fs/links.mjs';
import { FsProjectFiles } from '../../dist/toolkit/tools/details/fs/project-files.mjs';
import { FsScreenshots } from '../../dist/toolkit/tools/details/fs/screenshots.mjs';
import { FsTempFolders } from '../../dist/toolkit/tools/details/fs/temp-folders.mjs';

const link = (target: string, path: string) => symlinkSync(target, path, 'junction');

function put(folder: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
}

/** A design folder `root` and a folder `outside` beside it, with the links of the tests. */
function world() {
  const base = mkdtempSync(join(tmpdir(), 'dezaign-links-'));
  const [root, outside] = [join(base, 'root'), join(base, 'outside')];
  put(root, { 'a.txt': 'alpha', 'sub/b.txt': 'beta', '.git/config': 'mine', '..notes': 'dots' });
  put(outside, { 'secret.txt': 'secret', 'folder/inner.txt': 'inner' });
  link(outside, join(root, 'out'));
  link(join(root, 'sub'), join(root, 'in'));
  link(join(root, '.git'), join(root, 'gitlink'));
  mkdirSync(join(base, 'gone'));
  link(join(base, 'gone'), join(root, 'broken'));
  rmSync(join(base, 'gone'), { recursive: true });
  link(join(root, 'loop'), join(root, 'loop2'));
  link(join(root, 'loop2'), join(root, 'loop'));
  return { base, root, outside, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}

type World = ReturnType<typeof world>;
/** An adapter of the file ports, with the methods only `FsProjectFiles` has. */
type Adapter = new (root: string, options?: { followLinks?: boolean }) => FsDesignFiles & Partial<Pick<FsProjectFiles, 'readBytes' | 'writeBytes' | 'writePrivate'>>;

const using = (body: (made: World, context: TestContext) => Promise<void>) => async (context: TestContext) => {
  const made = world();
  try {
    await body(made, context);
  } finally {
    made.cleanup();
  }
};

const refused = (path: string) => ({ message: `Path not allowed: ${path}` });
// what leads outside or nowhere: through the folder, a broken link, a loop
const NOWHERE = ['out/secret.txt', 'broken', 'broken/x', 'loop', 'loop/x'];

describe('where a link leads', () => {
  test('realPathOf follows the links; what is not there is below the folder above; a broken link and a loop are null', using(async ({ root, outside }) => {
    assert.equal(await realPathOf(join(root, 'in', 'b.txt')), realpathSync.native(join(root, 'sub', 'b.txt')));
    assert.equal(await realPathOf(join(root, 'out', 'new', 'x.txt')), join(realpathSync.native(outside), 'new', 'x.txt'));
    assert.equal(await realPathOf(join(root, 'a.txt', 'x')), join(realpathSync.native(join(root, 'a.txt')), 'x'));
    for (const path of ['broken', 'broken/x', 'loop', 'loop/x']) assert.equal(await realPathOf(join(root, path)), null, path);
    await assert.rejects(realPathOf(`${root}/a\u0000b`), { code: 'ERR_INVALID_ARG_VALUE' });
  }));

  test('segmentsBetween: only below the root, on the paths of Windows (another drive, a share) and of the others', () => {
    const win = (root: string, real: string) => segmentsBetween(root, real, path.win32);
    assert.deepEqual([win('C:\\root', 'C:\\root\\a\\b'), win('C:\\root', 'c:\\ROOT'), win('C:\\root', 'C:\\root\\..notes')], [['a', 'b'], [''], ['..notes']]);
    for (const real of ['D:\\x\\y', '\\\\host\\share\\x', 'C:\\root-2\\a', 'C:\\', 'C:\\other']) assert.equal(win('C:\\root', real), null, real);
    const posix = (real: string) => segmentsBetween('/srv/root', real, path.posix);
    assert.deepEqual([posix('/srv/root/a'), posix('/srv/root'), posix('/srv/root/..a')], [['a'], [''], ['..a']]);
    for (const real of ['/srv', '/srv/root-2', '/etc/passwd']) assert.equal(posix(real), null, real);
  });

  // only Windows has drives that are not there: the root `/` of the others always is, so the CI cannot run this one
  test('realPathOf of a path on a drive that is not there is the path itself', { skip: process.platform !== 'win32' && 'drives are a Windows thing' }, async (context) => {
    const drive = [...'QRSTUVWXYZ'].find((letter) => !existsSync(`${letter}:\\`));
    if (!drive) return context.skip('every drive letter is taken');
    assert.equal(await realPathOf(`${drive}:\\nowhere\\x`), `${drive}:\\nowhere\\x`);
  });

  test('leadsOutside and mayReach: inside, outside, a sibling whose name starts like the root, git\'s folder', using(async ({ base, root }) => {
    mkdirSync(join(base, 'root-2'));
    link(join(base, 'root-2'), join(root, 'sibling'));
    link(base, join(root, 'up'));
    const answers = async (asked: string) => [await leadsOutside(root, join(root, asked)), await mayReach(root, join(root, asked))];
    for (const asked of ['', 'a.txt', '..notes', 'in/b.txt', 'new/x']) assert.deepEqual(await answers(asked), [false, true], asked);
    for (const asked of [...NOWHERE, 'out', 'sibling', 'up']) assert.deepEqual(await answers(asked), [true, false], asked);
    for (const asked of ['.git', '.git/config', 'gitlink/config', '.GIT/x', 'git~1']) assert.deepEqual(await answers(asked), [false, false], asked);
  }));
});

// `as`: each adapter is typed with the methods only one of them has
for (const [name, Adapter] of [['FsDesignFiles', FsDesignFiles], ['FsProjectFiles', FsProjectFiles]] as [string, Adapter][]) {
  describe(`${name} and links`, () => {
    test('read, kind and list: nothing there for what leads outside or nowhere', using(async ({ root }) => {
      const files = new Adapter(root);
      for (const path of NOWHERE) assert.deepEqual([path, await files.read(path), await files.readToEdit(path), await files.kind(path), await files.list(path)], [path, null, null, null, []]);
      assert.deepEqual([await files.read('out'), await files.kind('out'), await files.list('out'), await files.list('out/folder')], [null, null, [], []]);
    }));

    test('git\'s folder is nothing there to read, named or reached through a link', using(async ({ root }) => {
      const files = new Adapter(root);
      for (const asked of ['.git/config', 'gitlink/config', 'gitlink']) assert.deepEqual([asked, await files.read(asked), await files.readToEdit(asked), await files.kind(asked), await files.list(asked)], [asked, null, null, null, []]);
      if (files.readBytes) assert.equal(await files.readBytes('gitlink/config'), null);
      assert.equal(await new FsFileTimes(root).modifiedAt('gitlink/config'), null);
      const followed = new Adapter(root, { followLinks: true });
      assert.deepEqual([await followed.read('gitlink/config'), await followed.readToEdit('gitlink/config')], ['mine', 'mine']);
    }));

    test('removeFolder of the root removes it and nothing beside it; of a root that is a link, the link only', using(async ({ base, root, outside }) => {
      link(root, join(base, 'linked-root'));
      await new Adapter(join(base, 'linked-root')).removeFolder('');
      assert.deepEqual([lstatSync(join(base, 'linked-root'), { throwIfNoEntry: false }), existsSync(join(root, 'a.txt'))], [undefined, true]);
      await new Adapter(root).removeFolder('');
      assert.deepEqual([existsSync(root), existsSync(join(outside, 'secret.txt'))], [false, true]);
    }));

    test('a link that stays inside is followed, to read and to write, and stays a link', using(async ({ root }) => {
      const files = new Adapter(root);
      assert.deepEqual([await files.read('in/b.txt'), await files.readToEdit('in/b.txt'), await files.kind('in'), await files.list('in')], ['beta', 'beta', 'folder', [{ name: 'b.txt', folder: false }]]);
      await files.write('in/b.txt', 'two');
      await files.write('in/c.txt', 'new');
      assert.deepEqual([readFileSync(join(root, 'sub', 'b.txt'), 'utf8'), readFileSync(join(root, 'sub', 'c.txt'), 'utf8')], ['two', 'new']);
      assert.equal(lstatSync(join(root, 'in')).isSymbolicLink(), true);
    }));

    test('write and makeFolder are refused outside, through a broken link or a loop, and into git\'s folder', using(async ({ root, outside }) => {
      const files = new Adapter(root);
      for (const path of [...NOWHERE, 'out/new.txt', 'gitlink/config', '.git/config']) await assert.rejects(files.write(path, 'x'), refused(path), path);
      for (const path of ['out/made', 'broken', 'loop/made', 'gitlink/made']) await assert.rejects(files.makeFolder(path), refused(path), path);
      assert.deepEqual([readFileSync(join(outside, 'secret.txt'), 'utf8'), readFileSync(join(root, '.git', 'config'), 'utf8')], ['secret', 'mine']);
      assert.deepEqual([existsSync(join(outside, 'new.txt')), existsSync(join(outside, 'made')), existsSync(join(root, '.git', 'made'))], [false, false, false]);
    }));

    test('removeFile, removeFolder and move are refused below a folder that leads outside, nowhere or into git', using(async ({ root, outside }) => {
      const files = new Adapter(root);
      await assert.rejects(files.removeFile('out/secret.txt'), refused('out/secret.txt'));
      await assert.rejects(files.removeFolder('out/folder'), refused('out/folder'));
      await assert.rejects(files.removeFile('gitlink/config'), refused('gitlink/config'));
      for (const asked of ['broken/x', 'loop/x']) {
        await assert.rejects(files.removeFile(asked), refused(asked), asked);
        await assert.rejects(files.removeFolder(asked), refused(asked), asked);
        await assert.rejects(files.move(asked, 'z'), refused(asked), asked);
        await assert.rejects(files.move('a.txt', asked), refused(asked), asked);
      }
      await assert.rejects(files.move('out/secret.txt', 'stolen.txt'), refused('out/secret.txt'));
      await assert.rejects(files.move('a.txt', 'out/a.txt'), refused('out/a.txt'));
      await assert.rejects(files.move('a.txt', 'gitlink/a.txt'), refused('gitlink/a.txt'));
      assert.deepEqual([readFileSync(join(outside, 'secret.txt'), 'utf8'), existsSync(join(outside, 'folder', 'inner.txt')), existsSync(join(outside, 'a.txt'))], ['secret', true, false]);
      assert.deepEqual([readFileSync(join(root, 'a.txt'), 'utf8'), existsSync(join(root, 'stolen.txt')), existsSync(join(root, '.git', 'config'))], ['alpha', false, true]);
    }));

    test('a link itself is removed or renamed, never what it leads to', using(async ({ root, outside }) => {
      const files = new Adapter(root);
      await files.move('out', 'moved');
      assert.equal(lstatSync(join(root, 'moved')).isSymbolicLink(), true);
      await files.removeFolder('moved');
      await files.removeFile('broken');
      await files.removeFile('loop');
      for (const path of ['moved', 'broken', 'loop']) assert.equal(lstatSync(join(root, path), { throwIfNoEntry: false }), undefined, path);
      assert.equal(readFileSync(join(outside, 'secret.txt'), 'utf8'), 'secret');
    }));

    test('a root that is itself a link reads and writes as any folder', using(async ({ base, root }) => {
      link(root, join(base, 'linked-root'));
      const files = new Adapter(join(base, 'linked-root'));
      await files.write('a.txt', 'through');
      assert.deepEqual([await files.read('a.txt'), await files.kind(''), await files.read('out/secret.txt')], ['through', 'folder', null]);
      assert.equal(readFileSync(join(root, 'a.txt'), 'utf8'), 'through');
    }));

    test('followLinks: the links are followed wherever they lead (the user\'s own repository)', using(async ({ root, outside }) => {
      const files = new Adapter(root, { followLinks: true });
      assert.deepEqual([await files.read('out/secret.txt'), await files.readToEdit('out/secret.txt')], ['secret', 'secret']);
      await files.write('out/new.txt', 'x');
      await files.removeFile('out/secret.txt');
      assert.deepEqual([readFileSync(join(outside, 'new.txt'), 'utf8'), existsSync(join(outside, 'secret.txt'))], ['x', false]);
    }));
  });
}

describe('the bytes, the times and the pictures', () => {
  test('readBytes is null and writeBytes refused where a link leads outside or nowhere', using(async ({ root, outside }) => {
    const files = new FsProjectFiles(root);
    for (const path of NOWHERE) {
      assert.equal(await files.readBytes(path), null, path);
      await assert.rejects(files.writeBytes(path, Uint8Array.of(1)), refused(path), path);
    }
    await assert.rejects(files.writeBytes('gitlink/config', Uint8Array.of(1)), refused('gitlink/config'));
    assert.equal(readFileSync(join(outside, 'secret.txt'), 'utf8'), 'secret');
    assert.deepEqual(await files.readBytes('in/b.txt'), new Uint8Array(Buffer.from('beta')));
  }));

  test('removeFolder says nothing about a file outside: it is refused, not "not a directory"', using(async ({ root }) => {
    await assert.rejects(new FsProjectFiles(root).removeFolder('out/secret.txt'), refused('out/secret.txt'));
    await assert.rejects(new FsProjectFiles(root).move('a.txt', 'out/secret.txt'), refused('out/secret.txt'));
  }));

  test('modifiedAt is null where a link leads outside or nowhere', using(async ({ root }) => {
    const times = new FsFileTimes(root);
    for (const path of NOWHERE) assert.equal(await times.modifiedAt(path), null, path);
    assert.equal(typeof (await times.modifiedAt('in/b.txt')), 'number');
  }));

  test('writePrivate is refused where a link leads outside or nowhere, or into git', using(async ({ root, outside }) => {
    const files = new FsProjectFiles(root);
    for (const path of [...NOWHERE, 'out/new.txt', 'gitlink/config', '.git/config']) await assert.rejects(files.writePrivate(path, 'x'), refused(path), path);
    assert.deepEqual([readFileSync(join(outside, 'secret.txt'), 'utf8'), readFileSync(join(root, '.git', 'config'), 'utf8'), existsSync(join(outside, 'new.txt'))], ['secret', 'mine', false]);
  }));

  // a junction to a folder on Windows (without the guard: EISDIR, another error), a link to a file elsewhere
  test('writePrivate is refused on a link that stays inside, broken or not, and written through a linked folder', using(async ({ root }) => {
    const files = new FsProjectFiles(root);
    link(process.platform === 'win32' ? join(root, 'sub') : join(root, 'a.txt'), join(root, 'private'));
    mkdirSync(join(root, 'later'));
    link(join(root, 'later'), join(root, 'private-broken'));
    rmSync(join(root, 'later'), { recursive: true });
    for (const path of ['private', 'private-broken']) await assert.rejects(files.writePrivate(path, 'secret'), refused(path), path);
    assert.deepEqual([readFileSync(join(root, 'a.txt'), 'utf8'), existsSync(join(root, 'later'))], ['alpha', false]);
    await files.writePrivate('in/kept', 'secret');
    assert.equal(readFileSync(join(root, 'sub', 'kept'), 'utf8'), 'secret');
  }));

  test('writePrivate is refused on a link to a file inside', using(async ({ root }, context) => {
    try {
      symlinkSync(join(root, 'a.txt'), join(root, 'to-file'), 'file');
    } catch (error) {
      return context.skip(`the system refuses to make a link to a file: ${(error as NodeJS.ErrnoException).code}`);
    }
    await assert.rejects(new FsProjectFiles(root).writePrivate('to-file', 'secret'), refused('to-file'));
    assert.equal(readFileSync(join(root, 'a.txt'), 'utf8'), 'alpha');
  }));

  test('a picture is not written through a link that leads outside', using(async ({ root, outside }) => {
    await assert.rejects(new FsScreenshots(root).write('out/secret.txt', Uint8Array.of(1)), refused('out/secret.txt'));
    assert.equal(readFileSync(join(outside, 'secret.txt'), 'utf8'), 'secret');
  }));
});

// a file whose folder cannot be searched: realpath is refused, and the refusal names the target outside
describe('a link to what cannot be read', () => {
  const DENIED = ['deep', 'deep/x'];
  const asRefused = async (root: string, outside: string) => {
    const files = new FsProjectFiles(root);
    for (const asked of DENIED) {
      assert.deepEqual([asked, await files.read(asked), await files.readToEdit(asked), await files.kind(asked), await files.list(asked)], [asked, null, null, null, []]);
      assert.deepEqual([await files.readBytes(asked), await new FsFileTimes(root).modifiedAt(asked)], [null, null]);
      await assert.rejects(files.write(asked, 'x'), refused(asked));
      await assert.rejects(files.writeBytes(asked, Uint8Array.of(1)), refused(asked));
      await assert.rejects(files.makeFolder(asked), refused(asked));
    }
    assert.equal(existsSync(join(outside, 'denied', 'x')), false);
  };

  test('is nothing there and refused to write, without naming the target (no right to search its folder)', { skip: process.platform === 'win32' && 'needs POSIX rights' }, async (context) => {
    // `!`: the test is skipped on Windows, and POSIX has user ids
    if (process.getuid!() === 0) return context.skip('root searches every folder');
    const made = world();
    const denied = join(made.outside, 'denied');
    try {
      put(made.outside, { 'denied/inner/secret.txt': 'secret' });
      symlinkSync(join(denied, 'inner'), join(made.root, 'deep'));
      chmodSync(denied, 0);
      await asRefused(made.root, made.outside);
    } finally {
      chmodSync(denied, 0o755);
      made.cleanup();
    }
  });

  test('is nothing there and refused to write (access denied to the account on Windows)', { skip: process.platform !== 'win32' && 'needs icacls' }, async (context) => {
    const made = world();
    const denied = join(made.outside, 'denied');
    const inner = join(denied, 'inner');
    try {
      put(made.outside, { 'denied/inner/secret.txt': 'secret' });
      link(inner, join(made.root, 'deep'));
      for (const folder of [inner, denied]) execFileSync('icacls', [folder, '/deny', `${userInfo().username}:(F)`], { stdio: 'ignore' });
      try {
        statSync(join(inner, 'secret.txt'));
        return context.skip('this account can still look at a denied file');
      } catch {
        // the case of the test: the system refuses
      }
      await asRefused(made.root, made.outside);
    } finally {
      for (const folder of [denied, inner]) execFileSync('icacls', [folder, '/reset'], { stdio: 'ignore' });
      made.cleanup();
    }
  });
});

describe('the temporary folder of a clone', () => {
  test('is confined like any other: a link of the clone that leads outside reads and writes nothing', async () => {
    const work = await new FsTempFolders().make('dezaign-clone-');
    const outside = mkdtempSync(join(tmpdir(), 'dezaign-outside-'));
    try {
      writeFileSync(join(outside, 'secret.txt'), 'secret');
      link(outside, join(work.files.locate(''), 'out'));
      assert.equal(await work.files.read('out/secret.txt'), null);
      await assert.rejects(work.files.write('out/secret.txt', 'x'), refused('out/secret.txt'));
      assert.equal(readFileSync(join(outside, 'secret.txt'), 'utf8'), 'secret');
    } finally {
      await work.remove();
      rmSync(outside, { recursive: true, force: true });
    }
  });
});

// the sign-in of a delivery over the real adapter: the delivery is done, so a link that leads outside is one line, and nothing is
// written through it
describe('saving the credentials when a link leads outside', () => {
  const ORIGIN = 'https://git.example.test';
  // a file where the system links files; Windows makes a junction, to a folder
  const target = (outside: string) => join(outside, process.platform === 'win32' ? 'folder' : 'secret.txt');

  async function saving(root: string, ignored: number) {
    const design = new FsProjectFiles(root);
    const output = new RecordingOutput();
    const runner = new FakeProcessRunner((call) => {
      if (call.args.includes('check-ignore')) return { status: ignored };
      // `!`: the sign-in gives every push its environment
      if (call.args.includes('push') && !call.env!.DEZAIGN_GIT_PASSWORD) return { status: 128, stderr: `fatal: could not read Username for '${ORIGIN}': terminal prompts disabled\n` };
      return { status: 0 };
    });
    const signIn = new GitSignIn({ design, privateFiles: design, runner, prompt: new ScriptedPrompt(['t', 'tok-invented-9', 'y']), output });
    await signIn.run({ cwd: root, url: `${ORIGIN}/devs/docs.git` }, ['push'], true);
    await signIn.offerToSave();
    return output.lines.at(-1);
  }

  test('.dezaign-credentials leads outside: not saved, path not allowed', using(async ({ root, outside }) => {
    link(target(outside), join(root, '.dezaign-credentials'));
    assert.equal(await saving(root, 0), 'Not saved: .dezaign-credentials could not be read or written (path not allowed).');
    assert.deepEqual([readFileSync(join(outside, 'secret.txt'), 'utf8'), existsSync(join(outside, 'folder', '.dezaign-credentials'))], ['secret', false]);
  }));

  test('.dezaign-credentials leads to a file inside that is not there: not saved, nothing written there', using(async ({ root }) => {
    mkdirSync(join(root, 'later'));
    link(join(root, 'later'), join(root, '.dezaign-credentials'));
    rmSync(join(root, 'later'), { recursive: true });
    assert.equal(await saving(root, 0), 'Not saved: .dezaign-credentials could not be read or written (path not allowed).');
    assert.equal(existsSync(join(root, 'later')), false);
  }));

  test('.gitignore leads outside: the rule cannot be added, path not allowed, nothing saved', using(async ({ root, outside }) => {
    link(target(outside), join(root, '.gitignore'));
    assert.equal(await saving(root, 1), 'Not saved: .gitignore could not be read or written (path not allowed).');
    assert.deepEqual([readFileSync(join(outside, 'secret.txt'), 'utf8'), existsSync(join(root, '.dezaign-credentials'))], ['secret', false]);
  }));
});

// A private file (.dezaign-*) is reached by a path that names it, never by another: a link of the design, which a colleague can
// commit, would have it delivered or served (DT-116). A junction to a private folder on Windows, a link to it elsewhere; a link to
// the file where the system makes one.
describe('a link with a public name to a private file', () => {
  const SECRET = 'invented-secret';
  const ADAPTERS: [string, Adapter][] = [['FsDesignFiles', FsDesignFiles], ['FsProjectFiles', FsProjectFiles]];
  const privateWorld = () => {
    const root = mkdtempSync(join(tmpdir(), 'dezaign-private-'));
    put(root, { 'a.txt': 'alpha', '.dezaign-credentials': SECRET, '.dezaign-dir/inner.txt': SECRET });
    link(join(root, '.dezaign-dir'), join(root, 'open'));
    return { root, cleanup: () => rmSync(root, { recursive: true, force: true }) };
  };
  const inWorld = (body: (made: { root: string }, context: TestContext) => Promise<void>) => async (context: TestContext) => {
    const made = privateWorld();
    try {
      await body(made, context);
    } finally {
      made.cleanup();
    }
  };
  const untouched = (root: string) => assert.deepEqual([readFileSync(join(root, '.dezaign-dir', 'inner.txt'), 'utf8'), readFileSync(join(root, '.dezaign-credentials'), 'utf8'), readFileSync(join(root, 'a.txt'), 'utf8')], [SECRET, SECRET, 'alpha']);

  for (const [name, Adapter] of ADAPTERS) {
    test(`${name}: through a linked folder nothing is there to read, by any method`, inWorld(async ({ root }) => {
      const files = new Adapter(root);
      for (const path of ['open', 'open/inner.txt']) assert.deepEqual([path, await files.read(path), await files.readToEdit(path), await files.kind(path), await files.list(path)], [path, null, null, null, []]);
      if (files.readBytes) assert.equal(await files.readBytes('open/inner.txt'), null);
      assert.equal(await new FsFileTimes(root).modifiedAt('open/inner.txt'), null);
    }));

    test(`${name}: through a linked folder nothing is written, removed or moved`, inWorld(async ({ root }) => {
      const files = new Adapter(root);
      const writes: (() => Promise<unknown>)[] = [() => files.write('open/inner.txt', 'x'), () => files.makeFolder('open/made')];
      // `!` (both): the adapter that has `writeBytes` has `writePrivate` too, and each call is made once it was found
      if (files.writeBytes) writes.push(() => files.writeBytes!('open/inner.txt', Uint8Array.of(1)), () => files.writePrivate!('open/inner.txt', 'x'));
      for (const call of writes) await assert.rejects(call(), /^Error: Path not allowed: open\//);
      await assert.rejects(files.removeFile('open/inner.txt'), refused('open/inner.txt'));
      await assert.rejects(files.removeFolder('open/inner.txt'), refused('open/inner.txt'));
      await assert.rejects(files.move('open/inner.txt', 'out.txt'), refused('open/inner.txt'));
      await assert.rejects(files.move('a.txt', 'open/a.txt'), refused('open/a.txt'));
      await assert.rejects(new FsScreenshots(root).write('open/inner.txt', Uint8Array.of(1)), refused('open/inner.txt'));
      assert.equal(existsSync(join(root, '.dezaign-dir', 'made')), false);
      untouched(root);
    }));

    test(`${name}: a link to a private file is nothing there to read and is not written`, inWorld(async ({ root }, context) => {
      try {
        symlinkSync(join(root, '.dezaign-credentials'), join(root, 'pub.json'), 'file');
      } catch (error) {
        return context.skip(`the system refuses to make a link to a file: ${(error as NodeJS.ErrnoException).code}`);
      }
      const files = new Adapter(root);
      assert.deepEqual([await files.read('pub.json'), await files.readToEdit('pub.json'), await files.kind('pub.json'), await files.list('pub.json')], [null, null, null, []]);
      if (files.readBytes) assert.equal(await files.readBytes('pub.json'), null);
      await assert.rejects(files.write('pub.json', 'x'), refused('pub.json'));
      if (files.writeBytes) await assert.rejects(files.writeBytes('pub.json', Uint8Array.of(1)), refused('pub.json'));
      untouched(root);
      // the link itself is removed, not what it leads to
      await files.removeFile('pub.json');
      untouched(root);
    }));

    test(`${name}: by its own name the private file is read and written; a followed link still reads it`, inWorld(async ({ root }) => {
      const files = new Adapter(root);
      assert.deepEqual([await files.read('.dezaign-credentials'), await files.readToEdit('.dezaign-dir/inner.txt'), await files.kind('.dezaign-dir')], [SECRET, SECRET, 'folder']);
      await files.write('.dezaign-dir/inner.txt', 'two');
      assert.equal(await files.read('.dezaign-dir/inner.txt'), 'two');
      assert.equal(await new Adapter(root, { followLinks: true }).read('open/inner.txt'), 'two');
    }));
  }

  test('a folder above the root that looks private does not make the files private', inWorld(async ({ root }) => {
    put(join(root, '.dezaign-dir'), { 'content/b.txt': 'beta' });
    assert.equal(await new FsDesignFiles(join(root, '.dezaign-dir', 'content')).read('b.txt'), 'beta');
  }));
});
