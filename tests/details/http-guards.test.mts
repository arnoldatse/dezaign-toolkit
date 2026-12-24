// What the server and the composition keep out: a request under another name than this machine, a file a link leads to outside
// the design, and what `check` says of links on the real file system. Every test works on a copy of the example design.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { composeDesign, composeServer } from '../../dist/toolkit/tools/details/composition.mjs';
import { composeSetup } from '../../dist/toolkit/tools/details/composition-commands.mjs';
import { listen } from '../../dist/toolkit/tools/details/http/server.mjs';
import { errorText } from '../../dist/toolkit/tools/details/error-text.mjs';
import { FsProjectFiles } from '../../dist/toolkit/tools/details/fs/project-files.mjs';
import { FsTempFolders } from '../../dist/toolkit/tools/details/fs/temp-folders.mjs';
import { SystemClock } from '../../dist/toolkit/tools/details/system/clock.mjs';
import { sha1Fingerprint } from '../../dist/toolkit/tools/details/system/fingerprint.mjs';
import { PullDesignUseCase } from '../../dist/toolkit/tools/app/deliver/use-cases.mjs';
import { fileMissingError } from '../../dist/toolkit/tools/core/errors.mjs';
import { isLocalHost } from '../../dist/toolkit/tools/details/http/wire.mjs';
import { DIST, childEnvironment, makeDesignCopy, send } from '../e2e/helpers/design-fixture.mts';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';
import type { DeliveryPorts } from '../../dist/toolkit/tools/app/deliver/use-cases.mjs';
import type { DesignError } from '../../dist/toolkit/tools/core/errors.mjs';

const TOOLKIT = join(DIST, 'toolkit');
const link = (target: string, path: string) => symlinkSync(target, path, 'junction');

/** A folder beside the design, with files that exist (CR-26). */
function outsideFolder() {
  const dir = mkdtempSync(join(tmpdir(), 'dezaign-outside-'));
  writeFileSync(join(dir, 'secret.txt'), 'secret');
  writeFileSync(join(dir, 'index.html'), '<p>secret</p>');
  writeFileSync(join(dir, 'home.md'), '# Secret\n');
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

describe('the Host of a request', () => {
  // a request that holds only what the rule reads
  const asked = (host: string | undefined, localPort = 4300) => isLocalHost({ headers: { host }, socket: { localPort } } as IncomingMessage);

  test('the three local names with the port of the server, in any case; no port stands for 80 only', () => {
    for (const host of ['localhost:4300', '127.0.0.1:4300', '[::1]:4300', 'LOCALHOST:4300']) assert.equal(asked(host), true, host);
    for (const host of ['evil.test', 'evil.test:4300', 'localhost', 'localhost:4301', 'localhost.:4300', 'a.localhost:4300', '127.0.0.2:4300', '::1:4300', '', undefined]) assert.equal(asked(host), false, String(host));
    for (const host of ['localhost', '127.0.0.1', '[::1]', 'localhost:80']) assert.equal(asked(host, 80), true, host);
    assert.equal(asked('evil.test', 80), false);
  });

  test('a request with no Host is 403, and no route is reached', async () => {
    let reached = 0;
    const server = await listen(async (_request, response) => {
      reached += 1;
      response.end('ok');
    }, 0);
    try {
      // a server that listens on a TCP port has an address object
      const { port } = server.address() as AddressInfo;
      const answer = await new Promise<string>((done) => {
        let text = '';
        const socket = connect(port, '127.0.0.1', () => socket.write('GET / HTTP/1.0\r\n\r\n'));
        socket.on('data', (chunk) => { text += chunk; });
        socket.on('close', () => done(text));
      });
      assert.match(answer, /^HTTP\/1\.1 403 /);
      assert.equal(answer.split('\r\n\r\n')[1], `Forbidden: open http://localhost:${port}/`);
      assert.equal(reached, 0);
    } finally {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  });
});

describe('the files served through a link', () => {
  test('outside every folder served is 404, a folder\'s index.html too; inside the design it is served', async (context) => {
    const [copy, outside] = [makeDesignCopy(), outsideFolder()];
    const content = copy.dir;
    link(outside.dir, join(content, 'ui', 'leads-out'));
    link(join(content, 'documents'), join(content, 'ui', 'docs-of-the-design'));
    mkdirSync(join(content, 'ui', 'pages', 'linked'));
    link(outside.dir, join(content, 'ui', 'pages', 'linked', 'index.html'));
    const { answer } = (await composeServer({ content, toolkit: TOOLKIT })).openAnswer();
    const server = await listen(answer, 0);
    try {
      const get = async (path: string) => {
        // a server that listens on a TCP port has an address object
        const response = await send((server.address() as AddressInfo).port, 'GET', path);
        return [path, response.status, response.status === 200 ? response.text.length > 0 : response.text];
      };
      for (const path of ['/leads-out/secret.txt', '/ui/leads-out/secret.txt', '/leads-out/', '/leads-out/index.html', '/pages/linked/']) assert.deepEqual(await get(path), [path, 404, 'Not found']);
      assert.deepEqual(await get('/docs-of-the-design/features/home.md'), ['/docs-of-the-design/features/home.md', 200, true]);
      assert.deepEqual(await get('/lib/runtime.js'), ['/lib/runtime.js', 200, true]);
      // an index.html that is itself a link to a file outside
      mkdirSync(join(content, 'ui', 'pages', 'file-linked'));
      try {
        symlinkSync(join(outside.dir, 'index.html'), join(content, 'ui', 'pages', 'file-linked', 'index.html'), 'file');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EPERM') return context.diagnostic('the system refuses to make a link to a file: that case is not run');
        throw error;
      }
      assert.deepEqual(await get('/pages/file-linked/'), ['/pages/file-linked/', 404, 'Not found']);
    } finally {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      copy.cleanup();
      outside.cleanup();
    }
  });
});

describe('the UI folder of the design is a link', () => {
  // the status of each path on the server of a design; `prepare` changes its copy first
  async function served(prepare: (content: string, outside: string) => string | undefined, paths: string[]) {
    const [copy, outside] = [makeDesignCopy(), outsideFolder()];
    try {
      const content = prepare(copy.dir, outside.dir) ?? copy.dir;
      const { answer } = (await composeServer({ content, toolkit: TOOLKIT })).openAnswer();
      const server = await listen(answer, 0);
      try {
        const statuses: [string, number][] = [];
        // a server that listens on a TCP port has an address object
        for (const path of paths) statuses.push([path, (await send((server.address() as AddressInfo).port, 'GET', path)).status]);
        return statuses;
      } finally {
        server.closeAllConnections();
        await new Promise((done) => server.close(done));
      }
    } finally {
      copy.cleanup();
      outside.cleanup();
    }
  }
  const PATHS = ['/secret.txt', '/ui/secret.txt'];

  test('that leads outside the design: nothing behind it is served', async () => {
    const statuses = await served((content, outside) => {
      rmSync(join(content, 'ui'), { recursive: true });
      link(outside, join(content, 'ui'));
    }, [...PATHS, '/ui/index.html']);
    assert.deepEqual(statuses, [['/secret.txt', 404], ['/ui/secret.txt', 404], ['/ui/index.html', 404]]);
  });

  test('that stays inside the design: served as before', async () => {
    const statuses = await served((content) => {
      renameSync(join(content, 'ui'), join(content, 'screens'));
      writeFileSync(join(content, 'screens', 'secret.txt'), 'ours');
      link(join(content, 'screens'), join(content, 'ui'));
    }, PATHS);
    assert.deepEqual(statuses, [['/secret.txt', 200], ['/ui/secret.txt', 200]]);
  });

  test('a design folder that is itself a link is served', async () => {
    const statuses = await served((content, outside) => {
      writeFileSync(join(content, 'ui', 'secret.txt'), 'ours');
      link(content, join(outside, 'linked-design'));
      return join(outside, 'linked-design');
    }, PATHS);
    assert.deepEqual(statuses, [['/secret.txt', 200], ['/ui/secret.txt', 200]]);
  });
});

describe('a style write through a link', () => {
  test('a component folder linked outside is refused, and the file there is unchanged', async () => {
    const [copy, outside] = [makeDesignCopy(), outsideFolder()];
    const css = '.out {\n  color: blue;\n}\n';
    writeFileSync(join(outside.dir, 'out.css'), css);
    link(outside.dir, join(copy.dir, 'ui', 'components', 'out'));
    const { answer } = (await composeServer({ content: copy.dir, toolkit: TOOLKIT })).openAnswer();
    const server = await listen(answer, 0);
    try {
      const body = { file: 'components/out/out.css', selector: '.out', property: 'color', value: 'red' };
      const response = await send((server.address() as AddressInfo).port, 'PATCH', '/__styles', { body });
      assert.deepEqual([response.status, response.text], [400, 'Path not allowed: ui/components/out/out.css']);
      assert.equal(readFileSync(join(outside.dir, 'out.css'), 'utf8'), css);
    } finally {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      copy.cleanup();
      outside.cleanup();
    }
  });
});

describe('check with real links', () => {
  const UNREACHABLE = (path: string) => `${path}: cannot be read (a broken link, or a link that leads outside the design): copy it into the design`;
  const checked = async (content: string) => (await composeDesign({ content, toolkit: TOOLKIT })).checkDesign.execute({ designDir: 'design' });

  test('a link that leads outside is one warning; a link inside and a linked design folder say nothing', async () => {
    const [copy, outside] = [makeDesignCopy(), outsideFolder()];
    try {
      const expected = await checked(copy.dir);
      link(join(copy.dir, 'documents', 'features'), join(copy.dir, 'documents', 'inside'));
      const inside = await checked(copy.dir);
      assert.deepEqual([inside.errors, inside.warnings], [expected.errors, expected.warnings]);
      link(outside.dir, join(copy.dir, 'documents', 'out'));
      const found = await checked(copy.dir);
      // the links are reported first
      assert.deepEqual(found.warnings, [UNREACHABLE('documents/out'), ...expected.warnings]);
      const linked = join(outside.dir, 'design-link');
      link(copy.dir, linked);
      assert.deepEqual(await checked(linked), found);
    } finally {
      copy.cleanup();
      outside.cleanup();
    }
  });

  test('a required file behind a link that leads outside: the link, one error per hidden file, and nothing else', async () => {
    const [copy, outside] = [makeDesignCopy(), outsideFolder()];
    try {
      const tokens = join(copy.dir, 'ui', 'tokens');
      rmSync(tokens, { recursive: true });
      mkdirSync(join(outside.dir, 'tokens'));
      writeFileSync(join(outside.dir, 'tokens', 'tokens.css'), ':root {}\n');
      link(join(outside.dir, 'tokens'), tokens);
      const { errors, warnings, exitCode } = await checked(copy.dir);
      assert.deepEqual({ errors, warnings, exitCode }, { errors: ['No such file: ui/tokens/tokens.css'], warnings: [UNREACHABLE('ui/tokens')], exitCode: 1 });
    } finally {
      copy.cleanup();
      outside.cleanup();
    }
  });
});

describe('the repository `skills` sets up', () => {
  test('is the user\'s own: a linked folder there is written through', async () => {
    const [project, shared] = [mkdtempSync(join(tmpdir(), 'dezaign-project-')), outsideFolder()];
    try {
      // the linked folder is one `skills` writes files in: Node on Windows cannot always make a new folder through a junction
      mkdirSync(join(project, '.claude'));
      link(shared.dir, join(project, '.claude', 'agents'));
      // without the GIT_* variables a hook would give, and git looking no higher than the project
      const environment = childEnvironment({ GIT_CEILING_DIRECTORIES: dirname(project) });
      const { skills } = await composeSetup({ packageFolder: DIST, current: project, environment, output: { write: () => {} } });
      await skills.execute({ args: ['--agents', 'claude'] });
      assert.equal(existsSync(join(shared.dir, 'design-guardian.md')), true);
    } finally {
      rmSync(project, { recursive: true, force: true });
      shared.cleanup();
    }
  });
});

describe('the text of a missing file, behind a link', () => {
  const textOf = (content: string, path: string, extra?: Parameters<typeof fileMissingError>[1]) => errorText(content, fileMissingError(path, extra));

  test('says only the file of the design that is missing: nothing outside is looked at', async () => {
    const [copy, outside] = [makeDesignCopy(), outsideFolder()];
    try {
      mkdirSync(join(outside.dir, 'folder'));
      link(outside.dir, join(copy.dir, 'out'));
      link(join(outside.dir, 'gone'), join(copy.dir, 'broken'));
      for (const path of ['out/secret.txt', 'out/absent.txt', 'out/folder', 'out', 'broken', '.git/config']) {
        assert.deepEqual([path, await textOf(copy.dir, path)], [path, `No such file: ${path}`]);
      }
      // a file of a clone or of the package is told from its own folder
      // the system's text of each would differ: opened, missing, a folder
      for (const path of ['out/secret.txt', 'out/absent.txt', 'out/folder']) {
        assert.deepEqual([path, await textOf('unused', path, { file: join(copy.dir, path) })], [path, `No such file: ${path}`]);
      }
    } finally {
      copy.cleanup();
      outside.cleanup();
    }
  });

  test('a path the check of links cannot be asked about says the message: an error answer never fails', async () => {
    const copy = makeDesignCopy();
    try {
      assert.equal(await textOf(copy.dir, 'a\u0000b'), 'No such file: a\u0000b');
    } finally {
      copy.cleanup();
    }
  });

  test('inside the design the texts of 0.1.x stay: a missing file, a folder, a file that is there', async () => {
    const copy = makeDesignCopy();
    try {
      assert.equal(await textOf(copy.dir, 'documents/zz.md'), `ENOENT: no such file or directory, open '${join(copy.dir, 'documents', 'zz.md')}'`);
      assert.equal(await textOf(copy.dir, 'documents'), 'EISDIR: illegal operation on a directory, read');
      assert.equal(await textOf(copy.dir, 'design.json'), 'No such file: design.json');
    } finally {
      copy.cleanup();
    }
  });

  test('a pipe is never opened: the answer comes, with the message alone', { skip: process.platform === 'win32' && 'needs mkfifo' }, async () => {
    const copy = makeDesignCopy();
    try {
      execFileSync('mkfifo', [join(copy.dir, 'pipe')]);
      assert.equal(await textOf(copy.dir, 'pipe'), 'No such file: pipe');
    } finally {
      copy.cleanup();
    }
  });

  test('a read of a document behind a link that leads outside answers 404 with the message alone', async () => {
    const [copy, outside] = [makeDesignCopy(), outsideFolder()];
    const { answer } = (await composeServer({ content: copy.dir, toolkit: TOOLKIT })).openAnswer();
    link(outside.dir, join(copy.dir, 'documents', 'out'));
    const server = await listen(answer, 0);
    try {
      const response = await send((server.address() as AddressInfo).port, 'GET', '/__documents?path=documents/out/home.md');
      assert.deepEqual([response.status, response.text], [404, 'No such file: documents/out/home.md']);
    } finally {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      copy.cleanup();
      outside.cleanup();
    }
  });
});

describe('a clone whose documents folder is a link', () => {
  const OTHER_TEXT = 'private of A';
  const OWN_GIT_TEXT = 'https://x:s3cr3t@git.example.test';
  const everyText = (folder: string) => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8')).join('');

  // pulls the documents of the design from a repository whose documents folder links to `target(clone, other)`; `other` is a
  // folder of a clone of another repository, still there when the link is followed
  async function pulled(target: (clone: string, other: string) => string, name = 'documents') {
    const [copy, other] = [makeDesignCopy(), outsideFolder()];
    const content = copy.dir;
    try {
      const architecture = join(other.dir, 'design', 'content', 'architecture');
      mkdirSync(architecture, { recursive: true });
      writeFileSync(join(architecture, 'private.md'), OTHER_TEXT);
      const design: DesignConfig = JSON.parse(readFileSync(join(content, 'design.json'), 'utf8'));
      design.delivery = { repository: 'https://git.example.test/a.git', base: 'main', folder: 'design' };
      writeFileSync(join(content, 'design.json'), JSON.stringify(design));
      const clones: string[] = [];
      // stands for git: the clone holds a private file in its .git, and its documents folder is the link
      const runner = { run: async (_command: string, args: string[]) => {
        if (args[0] !== 'clone') return { status: 0, stdout: '', stderr: '' };
        // `!`: a clone command ends with the folder to make
        const folder = args.at(-1)!;
        clones.push(folder);
        mkdirSync(join(folder, '.git'), { recursive: true });
        writeFileSync(join(folder, '.git', 'private.md'), OWN_GIT_TEXT);
        mkdirSync(join(folder, 'design', 'content'), { recursive: true });
        link(target(folder, architecture), join(folder, 'design', 'content', name));
        return { status: 0, stdout: '', stderr: '' };
      } };
      // a pull asks for no secret and keeps none: `privateFiles` and `askSecret` are not there
      const pull = new PullDesignUseCase({
        design: new FsProjectFiles(content), toolkitPackage: new FsProjectFiles(DIST), tempFolders: new FsTempFolders(), runner,
        prompt: { interactive: false, ask: async () => '' }, output: { write: () => {} }, clock: new SystemClock(), fingerprint: sha1Fingerprint,
        repositories: { resolve: (repository: string) => repository },
      } as unknown as DeliveryPorts);
      const result = await pull.execute({ args: ['pull', 'documents', '--yes'], packaged: false }).catch((error) => ({ code: (error as DesignError).code, params: (error as DesignError).params }));
      return { result, clones, private: existsSync(join(content, 'documents', 'private.md')), text: everyText(content), left: existsSync(join(content, 'documents', 'features', 'home.md')) };
    } finally {
      copy.cleanup();
      other.cleanup();
    }
  }

  // whether the temporary folder, where the clones are, takes `a` and `A` for one name
  const ignoresCase = () => {
    const probe = mkdtempSync(join(tmpdir(), 'dezaign-case-'));
    try {
      writeFileSync(join(probe, 'a'), '');
      return existsSync(join(probe, 'A'));
    } finally {
      rmSync(probe, { recursive: true, force: true });
    }
  };
  // the linked folder cannot be reached: the pull is refused, ours stay
  const NOTHING_OF_IT = { result: { code: 'delivery-part-unreachable', params: { part: 'documents', path: 'design/content/documents' } }, private: false, left: true };
  const summary = ({ result, private: found, left }: Awaited<ReturnType<typeof pulled>>) => ({ result, private: found, left });

  test('to the clone of another repository: nothing of it comes', async () => {
    const pull = await pulled((_folder, other) => other);
    assert.deepEqual(summary(pull), NOTHING_OF_IT);
    assert.equal(pull.text.includes(OTHER_TEXT), false);
    // each clone is a temporary folder itself, not a folder of one they would share
    assert.deepEqual(pull.clones.map((folder) => dirname(folder)), [tmpdir()]);
  });

  test('that leads nowhere: the pull is refused too', async () => {
    assert.deepEqual(summary(await pulled((folder) => join(folder, 'gone'))), NOTHING_OF_IT);
  });

  test('named in another letter case: refused too, where the system takes the two for one', async (context) => {
    if (!ignoresCase()) return context.skip('this file system tells letter cases apart');
    assert.deepEqual(summary(await pulled((_folder, other) => other, 'Documents')), NOTHING_OF_IT);
  });

  test('that stays inside the clone is their documents folder', async () => {
    const pull = await pulled((folder) => {
      mkdirSync(join(folder, 'kept'));
      writeFileSync(join(folder, 'kept', 'theirs.md'), '# Theirs\n');
      return join(folder, 'kept');
    });
    assert.deepEqual([pull.result, pull.text.includes('# Theirs'), pull.left], [{ branches: [] }, true, false]);
  });

  test('to its own .git: nothing of it comes', async () => {
    const pull = await pulled((folder) => join(folder, '.git'));
    assert.deepEqual(summary(pull), NOTHING_OF_IT);
    assert.equal(pull.text.includes(OWN_GIT_TEXT), false);
  });
});
