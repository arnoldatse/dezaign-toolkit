// The contract of the DesignFiles, ProjectFiles and ToolkitFiles ports (app/ports.mjs), run against the in-memory fake and the
// file system adapter, so that the fake never gives more than the adapter does (CR-16). What only the file system can fail with
// is pinned on the adapters alone.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AddCommentUseCase } from '../../dist/toolkit/tools/app/comments/use-cases.mjs';
import { walk } from '../../dist/toolkit/tools/app/shared/files.mjs';
import { FsDesignFiles, nothingThere, readOnlyFiles } from '../../dist/toolkit/tools/details/fs/design-files.mjs';
import { FsProjectFiles } from '../../dist/toolkit/tools/details/fs/project-files.mjs';
import { FixedClock, MemoryDesignFiles, MemoryToolkitFiles } from '../app/helpers/memory-design-files.mjs';
import { MemoryProjectFiles } from '../app/helpers/memory-project-files.mjs';

const onDisk = (Adapter) => (content) => {
  const root = mkdtempSync(join(tmpdir(), 'dezaign-files-'));
  for (const [path, text] of Object.entries(content)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return { files: new Adapter(root), root, cleanup: () => rmSync(root, { recursive: true, force: true }) };
};
const inMemory = (Fake) => (content) => ({ files: new Fake(content), cleanup: () => {} });

const DESIGN_KINDS = [['the fake DesignFiles', inMemory(MemoryDesignFiles)], ['the adapter FsDesignFiles', onDisk(FsDesignFiles)]];
const PROJECT_KINDS = [['the fake ProjectFiles', inMemory(MemoryProjectFiles)], ['the adapter FsProjectFiles', onDisk(FsProjectFiles)]];

const CONTENT = { 'a.txt': 'alpha', 'sub/b.txt': 'béta', 'sub/deep/c.txt': '﻿gamma' };
const sorted = (entries) => [...entries].sort((x, y) => x.name.localeCompare(y.name));
const REFUSED = ['/a.txt', 'sub//b.txt', 'sub/', '.', '..', 'sub/../a.txt', 'sub\\b.txt', './a.txt', undefined, null, 3];

function designContract(name, make) {
  describe(name, () => {
    const run = (title, body) => test(title, async () => {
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
          (path) => made.files.read(path), (path) => made.files.write(path, 'x'), (path) => made.files.makeFolder(path), (path) => made.files.list(path),
          (path) => made.files.kind(path), (path) => made.files.removeFile(path), (path) => made.files.removeFolder(path),
          (path) => made.files.move(path, 'z'), (path) => made.files.move('a.txt', path),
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

function projectContract(name, make) {
  describe(`${name}: bytes and the stricter answers`, () => {
    const run = (title, body) => test(title, async () => {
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

const TOOLKIT_KINDS = [
  ['the fake ToolkitFiles', inMemory(MemoryToolkitFiles)],
  ['the adapter readOnlyFiles', (content) => {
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
          for (const method of ['read', 'list', 'kind']) await assert.rejects(files[method](path), { message: `Path not allowed: ${path}` });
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
    assert.deepEqual([fallback({ code: 'ENOENT' }), fallback({ code: 'ENOTDIR' })], ['fallback', 'fallback']);
    for (const code of ['EACCES', 'EPERM']) {
      const error = Object.assign(new Error(code), { code });
      assert.throws(() => fallback(error), (thrown) => thrown === error);
    }
  });

  // a NUL passes the grammar of the port and node refuses it: a portable error that is not "nothing there"
  test('another error rejects read, list, kind and readBytes: never a null nor an empty list', async () => {
    const made = onDisk(FsProjectFiles)(CONTENT);
    try {
      for (const method of ['read', 'list', 'kind', 'readBytes']) await assert.rejects(made.files[method]('a\u0000b'), { code: 'ERR_INVALID_ARG_VALUE' }, method);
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
      async read(path) {
        if (path === 'comments.json') throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
        return super.read(path);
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
  for (const [name, Adapter] of [['FsDesignFiles', FsDesignFiles], ['FsProjectFiles', FsProjectFiles]]) {
    test(`${name}: a link to the parent folder is listed as a file, walked once, and followed by read and kind`, async (context) => {
      const made = onDisk(Adapter)(CONTENT);
      try {
        try {
          symlinkSync(made.root, join(made.root, 'sub', 'loop'), 'junction');
        } catch (error) {
          context.skip(`the system refuses to make a link: ${error.code}`);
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

describe('broken links', () => {
  for (const [name, Adapter] of [['FsDesignFiles', FsDesignFiles], ['FsProjectFiles', FsProjectFiles]]) {
    test(`${name}: removeFile removes a broken link, which kind does not see`, async (context) => {
      const made = onDisk(Adapter)(CONTENT);
      try {
        mkdirSync(join(made.root, 'gone'));
        try {
          symlinkSync(join(made.root, 'gone'), join(made.root, 'link'), 'junction');
        } catch (error) {
          context.skip(`the system refuses to make a link: ${error.code}`);
          return;
        }
        rmSync(join(made.root, 'gone'), { recursive: true });
        assert.equal(await made.files.kind('link'), null);
        await made.files.removeFile('link');
        assert.equal((await made.files.list('')).some((entry) => entry.name === 'link'), false);
      } finally {
        made.cleanup();
      }
    });
  }
});
