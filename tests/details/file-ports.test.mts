// The contract of the DesignFiles, ProjectFiles and ToolkitFiles ports (app/ports.mts), run against the in-memory fake and the
// file system adapter, so that the fake never gives more than the adapter does (CR-16). What only the file system can fail with
// is pinned on the adapters alone.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AddCommentUseCase } from '../../dist/toolkit/tools/app/comments/use-cases.mjs';
import { walk } from '../../dist/toolkit/tools/app/shared/files.mjs';
import { FsDesignFiles, nothingThere, readOnlyFiles } from '../../dist/toolkit/tools/details/fs/design-files.mjs';
import { FsProjectFiles } from '../../dist/toolkit/tools/details/fs/project-files.mjs';
import { FixedClock, MemoryDesignFiles, MemoryToolkitFiles } from '../app/helpers/memory-design-files.mts';
import { MemoryProjectFiles } from '../app/helpers/memory-project-files.mts';
import { deliverWorld } from '../app/helpers/deliver-world.mts';
import { LinkedDesignFiles } from '../app/helpers/linked-design-files.mts';
import { refusedLater } from '../app/helpers/refused.mts';
import type { PrivateFiles } from '../../dist/toolkit/tools/app/deliver/ports.mjs';
import type { DesignFiles, ListedEntry, ProjectFiles, ToolkitFiles } from '../../dist/toolkit/tools/app/ports.mjs';

type Content = Record<string, string | Uint8Array>;
type Made<Files> = { files: Files; cleanup: () => void };
type Make<Files> = (content: Content) => Made<Files>;
/** A DesignFiles, with the methods of the other ports that some of the adapters also have. */
type Files = DesignFiles & Partial<Pick<ProjectFiles, 'readBytes' | 'writeBytes'> & PrivateFiles>;

const onDisk = <Adapted,>(Adapter: new (root: string) => Adapted) => (content: Content) => {
  const root = mkdtempSync(join(tmpdir(), 'dezaign-files-'));
  for (const [path, text] of Object.entries(content)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return { files: new Adapter(root), root, cleanup: () => rmSync(root, { recursive: true, force: true }) };
};
const inMemory = <Faked,>(Fake: new (content: Content) => Faked) => (content: Content) => ({ files: new Fake(content), cleanup: () => {} });

const DESIGN_KINDS: [string, Make<Files>][] = [['the fake DesignFiles', inMemory(MemoryDesignFiles)], ['the adapter FsDesignFiles', onDisk(FsDesignFiles)]];
const PROJECT_KINDS: [string, Make<ProjectFiles & Partial<PrivateFiles>>][] = [['the fake ProjectFiles', inMemory(MemoryProjectFiles)], ['the adapter FsProjectFiles', onDisk(FsProjectFiles)]];

const CONTENT = { 'a.txt': 'alpha', 'sub/b.txt': 'béta', 'sub/deep/c.txt': '﻿gamma' };
const sorted = (entries: ListedEntry[]) => [...entries].sort((x, y) => x.name.localeCompare(y.name));
// the last three are no text at all: a path of a request is not always one
const REFUSED = ['/a.txt', 'sub//b.txt', 'sub/', '.', '..', 'sub/../a.txt', 'sub\\b.txt', './a.txt', `${'a/'.repeat(2047)}bbb`, undefined, null, 3] as unknown as string[];

function designContract(name: string, make: Make<DesignFiles>) {
  describe(name, () => {
    const run = (title: string, body: (files: DesignFiles) => Promise<void>) => test(title, async () => {
      const made = make(CONTENT);
      try {
        await body(made.files);
      } finally {
        made.cleanup();
      }
    });

    run('read: the text (BOM kept); null for a missing file, a folder, the root and a path under a file', async (files) => {
      assert.equal(await files.read('a.txt'), 'alpha');
      assert.equal(await files.read('sub/b.txt'), 'béta');
      assert.equal(await files.read('sub/deep/c.txt'), '﻿gamma');
      for (const path of ['nope.txt', 'nope/x', 'sub', '', 'a.txt/x']) assert.equal(await files.read(path), null, path);
    });

    run('write: creates and replaces; rejects a missing folder and a folder', async (files) => {
      await files.write('sub/new.txt', 'né');
      await files.write('a.txt', 'two');
      assert.deepEqual([await files.read('sub/new.txt'), await files.read('a.txt')], ['né', 'two']);
      await assert.rejects(files.write('nope/x.txt', 'x'), /ENOENT/);
      await assert.rejects(files.write('sub', 'x'), /EISDIR/);
    });

    run('makeFolder: with the folders above, nothing when it exists, rejects over a file', async (files) => {
      await files.makeFolder('x/y/z');
      await files.makeFolder('x/y/z');
      await files.makeFolder('sub');
      assert.equal(await files.kind('x/y/z'), 'folder');
      await assert.rejects(files.makeFolder('a.txt'), /EEXIST/);
      await assert.rejects(files.makeFolder('a.txt/under'), /ENOTDIR|ENOENT|EEXIST/);
    });

    run('list: the entries; [] for a missing folder, a file and a path under a file', async (files) => {
      assert.deepEqual(sorted(await files.list('')), [{ name: 'a.txt', folder: false }, { name: 'sub', folder: true }]);
      assert.deepEqual(sorted(await files.list('sub')), [{ name: 'b.txt', folder: false }, { name: 'deep', folder: true }]);
      for (const path of ['nope', 'a.txt', 'a.txt/x']) assert.deepEqual(await files.list(path), [], path);
    });

    run('kind: file, folder or null', async (files) => {
      assert.deepEqual([await files.kind('a.txt'), await files.kind('sub'), await files.kind(''), await files.kind('nope'), await files.kind('a.txt/x')], ['file', 'folder', 'folder', null, null]);
    });

    run('removeFile: a file, nothing for a missing one, rejects a folder', async (files) => {
      await files.removeFile('a.txt');
      await files.removeFile('a.txt');
      await files.removeFile('nope/x');
      assert.equal(await files.kind('a.txt'), null);
      await assert.rejects(files.removeFile('sub'), /EISDIR/);
      assert.equal(await files.kind('sub/b.txt'), 'file');
    });

    run('removeFolder: with everything in it, nothing for a missing one', async (files) => {
      await files.removeFolder('sub');
      await files.removeFolder('sub');
      await files.removeFolder('a.txt/x');
      assert.deepEqual([await files.kind('sub'), await files.kind('sub/deep/c.txt'), await files.kind('a.txt')], [null, null, 'file']);
    });

    run('move: a file and a folder; rejects a missing source and a missing target folder', async (files) => {
      await files.move('a.txt', 'sub/a.txt');
      await files.move('sub', 'moved');
      assert.deepEqual([await files.read('moved/a.txt'), await files.read('moved/deep/c.txt'), await files.kind('sub'), await files.kind('a.txt')], ['alpha', '﻿gamma', null, null]);
      await assert.rejects(files.move('nope', 'other'), /ENOENT/);
      await assert.rejects(files.move('moved/a.txt', 'no/folder.txt'), /ENOENT/);
    });

    test('every method refuses a path outside the grammar with "Path not allowed: <path>"', async () => {
      const made = make(CONTENT);
      try {
        const calls = [
          (path: string) => made.files.read(path), (path: string) => made.files.write(path, 'x'), (path: string) => made.files.makeFolder(path), (path: string) => made.files.list(path),
          (path: string) => made.files.kind(path), (path: string) => made.files.removeFile(path), (path: string) => made.files.removeFolder(path),
          (path: string) => made.files.move(path, 'z'), (path: string) => made.files.move('a.txt', path),
        ];
        for (const path of REFUSED) {
          for (const call of calls) await assert.rejects(call(path), { message: `Path not allowed: ${path}` });
        }
        assert.equal(await made.files.read('a.txt'), 'alpha');
      } finally {
        made.cleanup();
      }
    });
  });
}

function projectContract(name: string, make: Make<ProjectFiles>) {
  describe(`${name}: bytes and the stricter answers`, () => {
    const run = (title: string, body: (files: ProjectFiles) => Promise<void>) => test(title, async () => {
      const made = make(CONTENT);
      try {
        await body(made.files);
      } finally {
        made.cleanup();
      }
    });

    run('bytes: written and read as they are; null for a missing file and a folder', async (files) => {
      await files.writeBytes('bin', Uint8Array.of(0, 255, 13, 10));
      assert.deepEqual(await files.readBytes('bin'), Uint8Array.of(0, 255, 13, 10));
      assert.deepEqual([await files.readBytes('nope'), await files.readBytes('sub'), await files.readBytes('a.txt/x')], [null, null, null]);
      await assert.rejects(files.writeBytes('nope/bin', Uint8Array.of(1)), /ENOENT/);
    });

    run('removeFolder rejects a file', async (files) => {
      await assert.rejects(files.removeFolder('a.txt'), /ENOTDIR/);
      assert.equal(await files.read('a.txt'), 'alpha');
    });

    run('move rejects a taken target', async (files) => {
      await assert.rejects(files.move('a.txt', 'sub/b.txt'), /EEXIST/);
      await assert.rejects(files.move('a.txt', 'sub'), /EEXIST/);
      assert.equal(await files.read('sub/b.txt'), 'béta');
    });

    test('the byte methods and locate refuse a path outside the grammar with "Path not allowed: <path>"', async () => {
      const made = make(CONTENT);
      try {
        for (const path of REFUSED) {
          const refusal = { message: `Path not allowed: ${path}` };
          await assert.rejects(made.files.readBytes(path), refusal);
          await assert.rejects(made.files.writeBytes(path, Uint8Array.of(1)), refusal);
          assert.throws(() => made.files.locate(path), refusal);
        }
      } finally {
        made.cleanup();
      }
    });

    run('locate: an absolute path that ends with the port path; the root for an empty one', async (files) => {
      const root = files.locate('');
      assert.equal(files.locate('sub/b.txt').replaceAll('\\', '/'), `${root.replaceAll('\\', '/')}/sub/b.txt`);
      assert.throws(() => files.locate('..'), { message: 'Path not allowed: ..' });
    });
  });
}

for (const [name, make] of DESIGN_KINDS) designContract(name, make);
for (const [name, make] of PROJECT_KINDS) {
  designContract(name, make);
  projectContract(name, make);
}

// readToEdit is a method of both ports
for (const [name, make] of [...DESIGN_KINDS, ...PROJECT_KINDS]) {
  test(`${name}: readToEdit answers as read, with the same refused paths`, async () => {
    const made = make(CONTENT);
    try {
      for (const path of ['a.txt', 'sub/b.txt', 'sub/deep/c.txt', 'nope.txt', 'nope/x', 'sub', '', 'a.txt/x']) assert.equal(await made.files.readToEdit(path), await made.files.read(path), path);
      for (const path of REFUSED) await assert.rejects(made.files.readToEdit(path), { message: `Path not allowed: ${path}` });
    } finally {
      made.cleanup();
    }
  });

  test(`${name}: readToEdit refuses bytes that are not UTF-8 text and keeps a UTF-8 byte order mark; read takes them all`, async () => {
    // [path, bytes, what read gives]
    const refusedFiles: [string, Uint8Array, string][] = [
      ['broken.css', Uint8Array.of(0x61, 0xc3, 0x28), 'a\uFFFD('],
      ['windows-1252.css', Uint8Array.of(0x2f, 0x2a, 0x93, 0xe9, 0x94, 0x2a, 0x2f), '/*\uFFFD\uFFFD*/'],
      ['utf-16.css', Uint8Array.of(0xff, 0xfe, 0x61, 0x00), '\uFFFD\uFFFDa\u0000'],
      ['utf-16-no-mark.css', Uint8Array.of(0x61, 0x00), 'a\u0000'],
    ];
    const made = make({ ...Object.fromEntries(refusedFiles.map(([path, bytes]) => [path, bytes])), 'bom.css': Uint8Array.of(0xef, 0xbb, 0xbf, 0x61) });
    try {
      for (const [path, , text] of refusedFiles) {
        await refusedLater(() => made.files.readToEdit(path), 'file-not-utf8', `${path} is not UTF-8 text: save it as UTF-8 first`, { path });
        assert.equal(await made.files.read(path), text, path);
      }
      assert.equal(await made.files.readToEdit('bom.css'), '\uFEFFa');
    } finally {
      made.cleanup();
    }
  });
}

test('the adapter keeps what the decoding failed with as the cause', async () => {
  const made = onDisk(FsDesignFiles)({ 'broken.css': Uint8Array.of(0xc3, 0x28) });
  try {
    await assert.rejects(made.files.readToEdit('broken.css'), (error) => ((error as Error).cause as NodeJS.ErrnoException).code === 'ERR_ENCODING_INVALID_ENCODED_DATA');
  } finally {
    made.cleanup();
  }
});

const TOOLKIT_KINDS: [string, Make<ToolkitFiles>][] = [
  ['the fake ToolkitFiles', inMemory(MemoryToolkitFiles)],
  ['the adapter readOnlyFiles', (content: Content) => {
    const made = onDisk(FsDesignFiles)(content);
    return { ...made, files: readOnlyFiles(made.root) };
  }],
];

for (const [name, make] of TOOLKIT_KINDS) {
  describe(name, () => {
    test('read, list and kind, with their refused paths, and nothing that writes', async () => {
      const made = make(CONTENT);
      try {
        const { files } = made;
        assert.deepEqual([await files.read('a.txt'), await files.read('nope'), await files.read('sub'), await files.kind('sub'), await files.kind('a.txt/x')], ['alpha', null, null, 'folder', null]);
        assert.deepEqual([sorted(await files.list('sub')).map((entry) => entry.name), await files.list('nope'), await files.list('a.txt')], [['b.txt', 'deep'], [], []]);
        for (const path of REFUSED) {
          for (const method of ['read', 'list', 'kind'] as const) await assert.rejects(files[method](path), { message: `Path not allowed: ${path}` });
        }
        assert.deepEqual(['write', 'makeFolder', 'removeFile', 'removeFolder', 'move'].filter((method) => method in files), []);
      } finally {
        made.cleanup();
      }
    });
  });
}

describe('what only the file system answers', () => {
  test('only "nothing there" is the fallback: a refused access is thrown', () => {
    const fallback = nothingThere('fallback');
    assert.deepEqual([fallback({ code: 'ENOENT' } as NodeJS.ErrnoException), fallback({ code: 'ENOTDIR' } as NodeJS.ErrnoException)], ['fallback', 'fallback']);
    for (const code of ['EACCES', 'EPERM']) {
      const error = Object.assign(new Error(code), { code });
      assert.throws(() => fallback(error), (thrown) => thrown === error);
    }
  });

  // a NUL passes the grammar of the port and node refuses it: a portable error that is not "nothing there"
  test('another error rejects read, readToEdit, list, kind and readBytes: never a null nor an empty list', async () => {
    const made = onDisk(FsProjectFiles)(CONTENT);
    try {
      for (const method of ['read', 'readToEdit', 'list', 'kind', 'readBytes'] as const) await assert.rejects(made.files[method]('a\u0000b'), { code: 'ERR_INVALID_ARG_VALUE' }, method);
    } finally {
      made.cleanup();
    }
  });

  test('the refusals of FsProjectFiles carry their code and the absolute paths', async () => {
    const made = onDisk(FsProjectFiles)(CONTENT);
    try {
      const [file, taken] = [made.files.locate('a.txt'), made.files.locate('sub/b.txt')];
      await assert.rejects(made.files.removeFolder('a.txt'), { code: 'ENOTDIR', message: `ENOTDIR: not a directory, rm '${file}'` });
      await assert.rejects(made.files.move('a.txt', 'sub/b.txt'), { code: 'EEXIST', message: `EEXIST: file already exists, rename '${file}' -> '${taken}'` });
    } finally {
      made.cleanup();
    }
  });

  test('a comment added when the read of comments.json is refused fails and writes nothing', async () => {
    class Refused extends FsDesignFiles {
      override async readToEdit(path: string) {
        if (path === 'comments.json') throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
        return super.readToEdit(path);
      }
    }
    const made = onDisk(Refused)({ 'comments.json': '{"comments":[{"id":"C-001"}]}' });
    try {
      const add = new AddCommentUseCase({ files: made.files, clock: new FixedClock(), owner: 'Ana' });
      await assert.rejects(add.execute({ body: 'x', page: '/p' }), { code: 'EACCES' });
      assert.equal(readFileSync(join(made.root, 'comments.json'), 'utf8'), '{"comments":[{"id":"C-001"}]}');
    } finally {
      made.cleanup();
    }
  });
});

describe('symbolic links', () => {
  // a junction on Windows (no special right needed), a symbolic link elsewhere
  for (const [name, Adapter] of [['FsDesignFiles', FsDesignFiles], ['FsProjectFiles', FsProjectFiles]] as const) {
    test(`${name}: a link to the parent folder is listed as a file, walked once, and followed by read and kind`, async (context) => {
      const made = onDisk(Adapter)(CONTENT);
      try {
        try {
          symlinkSync(made.root, join(made.root, 'sub', 'loop'), 'junction');
        } catch (error) {
          context.skip(`the system refuses to make a link: ${(error as NodeJS.ErrnoException).code}`);
          return;
        }
        assert.deepEqual(sorted(await made.files.list('sub')), [{ name: 'b.txt', folder: false }, { name: 'deep', folder: true }, { name: 'loop', folder: false }]);
        const entries = await walk(made.files, '');
        assert.deepEqual(entries.map((entry) => entry.path).sort(), ['a.txt', 'sub', 'sub/b.txt', 'sub/deep', 'sub/deep/c.txt', 'sub/loop']);
        assert.deepEqual([await made.files.kind('sub/loop'), await made.files.read('sub/loop/a.txt')], ['folder', 'alpha']);
      } finally {
        made.cleanup();
      }
    });
  }
});

// The links of the fake (tests/app/helpers/linked-design-files.mts) against the adapters, so that the fake says what they do: a
// broken link and a link that leads outside the design are nothing there, a link to a folder of the design is a folder.
const LINKED = { 'kept/a.txt': 'alpha', 'other.txt': 'o' };
const onDiskWithLinks = <Adapted,>(Adapter: new (root: string) => Adapted) => () => {
  const made = onDisk(Adapter)(LINKED);
  const outside = mkdtempSync(join(tmpdir(), 'dezaign-outside-'));
  symlinkSync(join(made.root, 'kept'), join(made.root, 'to-folder'), 'junction');
  symlinkSync(outside, join(made.root, 'leads-out'), 'junction');
  mkdirSync(join(outside, 'gone'));
  symlinkSync(join(outside, 'gone'), join(made.root, 'broken'), 'junction');
  rmSync(join(outside, 'gone'), { recursive: true });
  return { ...made, cleanup: () => {
    made.cleanup();
    rmSync(outside, { recursive: true, force: true });
  } };
};
const LINK_KINDS: [string, () => Made<Files>][] = [
  ['the fake DesignFiles', () => ({ files: new LinkedDesignFiles(LINKED, ['broken', 'leads-out'], ['to-folder']), cleanup: () => {} })],
  ['the adapter FsDesignFiles', onDiskWithLinks(FsDesignFiles)],
  ['the adapter FsProjectFiles', onDiskWithLinks(FsProjectFiles)],
];

for (const [name, make] of LINK_KINDS) {
  describe(`${name}: the links`, () => {
    test('listed as files; a broken one and one leading outside are nothing there, one to a folder is a folder', async () => {
      const made = make();
      try {
        const { files } = made;
        assert.deepEqual(sorted(await files.list('')), [{ name: 'broken', folder: false }, { name: 'kept', folder: true }, { name: 'leads-out', folder: false }, { name: 'other.txt', folder: false }, { name: 'to-folder', folder: false }]);
        const seen: unknown[][] = [];
        for (const path of ['broken', 'leads-out', 'to-folder']) seen.push([path, await files.kind(path), await files.read(path), await files.readToEdit(path)]);
        assert.deepEqual(seen, [['broken', null, null, null], ['leads-out', null, null, null], ['to-folder', 'folder', null, null]]);
      } finally {
        made.cleanup();
      }
    });
  });
}

describe('broken links', () => {
  for (const [name, Adapter] of [['FsDesignFiles', FsDesignFiles], ['FsProjectFiles', FsProjectFiles]] as const) {
    test(`${name}: removeFile removes a broken link, which kind does not see`, async (context) => {
      const made = onDisk(Adapter)(CONTENT);
      try {
        mkdirSync(join(made.root, 'gone'));
        try {
          symlinkSync(join(made.root, 'gone'), join(made.root, 'link'), 'junction');
        } catch (error) {
          context.skip(`the system refuses to make a link: ${(error as NodeJS.ErrnoException).code}`);
          return;
        }
        rmSync(join(made.root, 'gone'), { recursive: true });
        assert.equal(await made.files.kind('link'), null);
        assert.equal(await made.files.read('link'), null);
        assert.deepEqual((await made.files.list('')).filter((entry) => entry.name === 'link'), [{ name: 'link', folder: false }]);
        await made.files.removeFile('link');
        assert.equal((await made.files.list('')).some((entry) => entry.name === 'link'), false);
      } finally {
        made.cleanup();
      }
    });
  }
});

// Git's own folder and the writes through a link: what the fakes refuse is what the adapters refuse (CR-16).
const GIT_CONTENT = { 'a.txt': 'alpha', '.git/config': 'secret', 'sub/.GIT/x': 'x' };
const refusal = (path: string) => ({ message: `Path not allowed: ${path}` });
for (const [name, make] of [...DESIGN_KINDS, ...PROJECT_KINDS]) {
  describe(`${name}: git's own folder`, () => {
    test('nothing is there to read, and nothing is written, removed or moved in it', async () => {
      const made = make(GIT_CONTENT);
      try {
        const { files } = made;
        for (const path of ['.git', '.git/config', 'sub/.GIT/x']) assert.deepEqual([path, await files.read(path), await files.kind(path), await files.list(path)], [path, null, null, []]);
        if (files.readBytes) assert.equal(await files.readBytes('.git/config'), null);
        for (const path of ['.git', '.git/config', 'sub/.GIT/x']) assert.equal(await files.readToEdit(path), null, path);
        await assert.rejects(files.write('.git/config', 'x'), refusal('.git/config'));
        await assert.rejects(files.makeFolder('.git/hooks'), refusal('.git/hooks'));
        if (files.writeBytes) await assert.rejects(files.writeBytes('.git/config', Uint8Array.of(1)), refusal('.git/config'));
        if (files.writePrivate) await assert.rejects(files.writePrivate('.git/config', 'x'), refusal('.git/config'));
        await assert.rejects(files.removeFile('.git/config'), refusal('.git/config'));
        await assert.rejects(files.removeFolder('.git/hooks'), refusal('.git/hooks'));
        await assert.rejects(files.move('.git/config', 'b.txt'), refusal('.git/config'));
        await assert.rejects(files.move('a.txt', '.git/a.txt'), refusal('.git/a.txt'));
        assert.equal(await files.read('a.txt'), 'alpha');
      } finally {
        made.cleanup();
      }
    });
  });
}

for (const [name, make] of LINK_KINDS) {
  describe(`${name}: writing and removing through the links`, () => {
    const using = (body: (files: Files) => Promise<void>) => async () => {
      const made = make();
      try {
        await body(made.files);
      } finally {
        made.cleanup();
      }
    };
    const names = async (files: DesignFiles) => sorted(await files.list('')).map((entry) => entry.name);

    test('write and makeFolder are refused at and below a link that is broken or leads outside', using(async (files) => {
      for (const path of ['broken', 'broken/x', 'leads-out/x']) {
        await assert.rejects(files.write(path, 'x'), refusal(path), path);
        await assert.rejects(files.makeFolder(path), refusal(path), path);
        if (files.writePrivate) await assert.rejects(files.writePrivate(path, 'x'), refusal(path), path);
      }
    }));

    test('removeFile, removeFolder and move are refused below such a link', using(async (files) => {
      for (const path of ['broken/x', 'leads-out/x']) {
        await assert.rejects(files.removeFile(path), refusal(path), path);
        await assert.rejects(files.removeFolder(path), refusal(path), path);
        await assert.rejects(files.move(path, 'z'), refusal(path), path);
        await assert.rejects(files.move('other.txt', path), refusal(path), path);
      }
      assert.equal(await files.read('other.txt'), 'o');
    }));

    test('a link itself is removed or renamed, not what it leads to', using(async (files) => {
      await files.removeFile('broken');
      await files.removeFolder('leads-out');
      await files.move('to-folder', 'renamed');
      assert.deepEqual(await names(files), ['kept', 'other.txt', 'renamed']);
      assert.deepEqual([await files.kind('renamed'), await files.read('kept/a.txt')], ['folder', 'alpha']);
    }));
  });
}

test('a name the system cannot hold: nothing to read, and a write fails', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dezaign-long-'));
  try {
    const files = new FsDesignFiles(root);
    const long = `${'a'.repeat(300)}/b.txt`;
    assert.equal(await files.read(long), null);
    assert.equal(await files.kind(long), null);
    await assert.rejects(files.write(long, 'x'), Error);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// -- the PrivateFiles port (app/deliver/ports.mts): the fake of the delivery's world, which writes into its design, and the adapter
type PrivateWorld = { privateFiles: PrivateFiles; files: Pick<DesignFiles, 'read'>; cleanup: () => void };
const PRIVATE_KINDS: [string, () => PrivateWorld][] = [
  ['the fake PrivateFiles', () => {
    const world = deliverWorld({ design: { 'a.txt': 'alpha', 'sub/b.txt': 'beta' } });
    return { privateFiles: world.privateFiles, files: world.design, cleanup: () => {} };
  }],
  ['the adapter FsProjectFiles', () => {
    const made = onDisk(FsProjectFiles)({ 'a.txt': 'alpha', 'sub/b.txt': 'beta' });
    return { privateFiles: made.files, files: made.files, cleanup: made.cleanup };
  }],
];
for (const [name, make] of PRIVATE_KINDS) {
  describe(name, () => {
    const run = (title: string, body: (made: PrivateWorld) => Promise<void>) => test(title, async () => {
      const made = make();
      try {
        await body(made);
      } finally {
        made.cleanup();
      }
    });

    run('writePrivate: creates, and replaces all of a longer text', async ({ privateFiles, files }) => {
      await privateFiles.writePrivate('.dezaign-credentials', '{"a":"é, a long first text"}\n');
      await privateFiles.writePrivate('.dezaign-credentials', '{}\n');
      await privateFiles.writePrivate('a.txt', 'two');
      assert.deepEqual([await files.read('.dezaign-credentials'), await files.read('a.txt')], ['{}\n', 'two']);
    });

    run('writePrivate: rejects a missing folder and a folder', async ({ privateFiles }) => {
      await assert.rejects(privateFiles.writePrivate('nope/x', 'x'), /ENOENT/);
      await assert.rejects(privateFiles.writePrivate('sub', 'x'), /EISDIR/);
    });

    run('writePrivate: refuses a path outside the grammar with "Path not allowed: <path>"', async ({ privateFiles }) => {
      for (const path of REFUSED) await assert.rejects(privateFiles.writePrivate(path, 'x'), refusal(path), String(path));
    });
  });
}

describe('a private file on the file system', () => {
  const using = (body: (made: { files: FsProjectFiles; root: string }) => Promise<void>) => async () => {
    const made = onDisk(FsProjectFiles)({ 'sub/b.txt': 'beta' });
    try {
      await body(made);
    } finally {
      made.cleanup();
    }
  };

  test('a refusal of the system has its code', using(async ({ files }) => {
    await assert.rejects(files.writePrivate('nope/x', 'x'), { code: 'ENOENT' });
    await assert.rejects(files.writePrivate('sub', 'x'), { code: 'EISDIR' });
  }));

  test('only its owner reads it: a new file, and one others could read', { skip: process.platform === 'win32' && 'Windows keeps no mode 0600' }, using(async ({ files, root }) => {
    writeFileSync(join(root, 'open'), 'x');
    chmodSync(join(root, 'open'), 0o644);
    await files.writePrivate('open', 'secret');
    await files.writePrivate('new', 'secret');
    assert.deepEqual(['open', 'new'].map((name) => statSync(join(root, name)).mode & 0o777), [0o600, 0o600]);
  }));
});
