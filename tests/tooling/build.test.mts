// The build (scripts/dev/build.mts, its rules in scripts/dev/lib/build.mts) and the emit comparison (compare-emit.mts), run as
// real processes on small repositories in temporary folders, with the real tsconfig files.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { ATTEMPTS, BUSY, STALE_AFTER, TSC_TIMEOUT, compilationFailure, dictionaryJson, dictionaryJsonPath, differences, isCompiled, isPureSource, isStaged, isTypeSource, javaScriptPath, leftOver, publishedManifest, isStaleTempFolder, removeStaleTempFolders, syncPlan, unwantedFolders, whenFree, writtenTwice } from '../../scripts/dev/lib/build.mts';
import { childEnvironment, hasGit, makeGit, makeTempFolder } from '../e2e/helpers/design-fixture.mts';
import { ROOT, repository, runScript, scriptEnvironment, write } from './helpers/repository.mts';

const BUILD = join(ROOT, 'scripts', 'dev', 'build.mts');
const COMPARE = join(ROOT, 'scripts', 'dev', 'compare-emit.mts');
const TSC = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
/** The files of the smallest repository with no TypeScript. */
const PLAIN: Record<string, string> = {
  'bin/x.mjs': '#!/usr/bin/env node\nconsole.log(1);\n',
  'toolkit/lib/plain.js': 'export const plain  =  1;\n',
  'toolkit/lib/style.css': 'a { b: c; }\n',
  'content/design.json': '{}\n',
  'content/ui/screenshots/a.png': 'picture',
  'content/.delivery/ui.json': '{}',
  '.agents/skills/design-toolkit/SKILL.md': 'skill\n',
  '.agents/skills/other/SKILL.md': 'other\n',
  '.agents/agents/design-guardian.md': 'agent\n',
  'README.md': 'readme\n',
  'LICENSE': 'licence\n',
  'docs/x.md': 'not shipped\n',
};
const PLAIN_DIST = [
  '.agents/agents/design-guardian.md', '.agents/skills/design-toolkit/SKILL.md', 'LICENSE', 'README.md', 'bin/x.mjs', 'content/design.json',
  'package.json', 'toolkit/lib/plain.js', 'toolkit/lib/style.css',
];
const TYPED = {
  'toolkit/tools/core/a.mts': 'export const a: number = 1;\n',
  'toolkit/lib/core/b.ts': 'export const b = (value: string): string => value;\n',
};

/** Texts of the toolkit: the keys and two languages, in the form of the real ones. */
const keysSource = (...keys: string[]) => `export const StringKeys = {\n${keys.map((key) => `  '${key}': '${key}',\n`).join('')}} as const;
export type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];
export type StringsType = Record<StringKeys, string>;\n`;
const textsSource = (lang: string, texts: Record<string, string>) => `import type { StringsType } from './keys.js';
const ${lang}: StringsType = {
${Object.entries(texts).map(([key, value]) => `  '${key}': '${value}',\n`).join('')}};
export default ${lang};\n`;
const TEXTS = {
  'toolkit/lib/i18n/keys.ts': keysSource('b.title', 'a.count'),
  'toolkit/lib/i18n/en.ts': textsSource('en', { 'b.title': 'Title', 'a.count': '{n} items' }),
  'toolkit/lib/i18n/fr.ts': textsSource('fr', { 'b.title': "L\\'été", 'a.count': '{n} éléments' }),
};

const build = (root: string) => {
  const { status, output } = runScript(BUILD, [root]);
  return { status, output };
};
const built = (root: string) => assert.deepEqual(build(root), { status: 0, output: '' });
const listed = (root: string, kind?: 'folders') => readdirSync(join(root, 'dist'), { recursive: true, withFileTypes: true })
  .filter((entry) => (kind === 'folders' ? entry.isDirectory() : entry.isFile()))
  .map((entry) => join(entry.parentPath, entry.name).slice(join(root, 'dist').length + 1).split('\\').join('/'))
  .sort();
const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');
const leftovers = (root: string) => readdirSync(root).filter((name) => name.startsWith('.dist-tmp-'));

const startBuild = (root: string) => new Promise((done) => {
  const child = spawn(process.execPath, [BUILD, root], { env: scriptEnvironment(), stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  child.once('close', (status) => done({ status, output }));
});

describe('the build', () => {
  test('a repository with no TypeScript: the shipped files are copied byte for byte, no temporary folder is left', () => repository(PLAIN, (root) => {
    built(root);
    assert.deepEqual(listed(root), PLAIN_DIST);
    for (const path of PLAIN_DIST.filter((name) => name !== 'package.json')) assert.equal(read(root, `dist/${path}`), PLAIN[path], path);
    assert.deepEqual(leftovers(root), []);
  }));

  test('the published manifest has no private, scripts nor devDependencies, and keeps the rest', () => repository(PLAIN, (root) => {
    built(root);
    assert.deepEqual(JSON.parse(read(root, 'dist/package.json')), {
      name: 'fixture', version: '1.0.0', type: 'module', bin: { x: 'bin/x.mjs' }, files: ['toolkit/'], engines: { node: '>=26' }, dependencies: { a: '1.0.0' },
    });
  }));

  test('a .mts and a .ts become .mjs and .js with their declarations; the sources are not shipped', () => repository({ ...PLAIN, ...TYPED }, (root) => {
    built(root);
    assert.deepEqual(listed(root), [...PLAIN_DIST, 'toolkit/lib/core/b.d.ts', 'toolkit/lib/core/b.js', 'toolkit/tools/core/a.d.mts', 'toolkit/tools/core/a.mjs'].sort());
    assert.equal(read(root, 'dist/toolkit/tools/core/a.mjs'), 'export const a = 1;\n');
    assert.equal(read(root, 'dist/toolkit/tools/core/a.d.mts'), 'export declare const a: number;\n');
    assert.equal(read(root, 'dist/toolkit/lib/core/b.js'), 'export const b = (value) => value;\n');
    assert.equal(read(root, 'dist/toolkit/lib/core/b.d.ts'), 'export declare const b: (value: string) => string;\n');
  }));

  test('the texts of the toolkit are published as JSON, with keys.js and its declaration and no <lang>.js', () => repository({ ...PLAIN, ...TEXTS }, (root) => {
    built(root);
    assert.deepEqual(listed(root), [...PLAIN_DIST, 'toolkit/lib/i18n/en.json', 'toolkit/lib/i18n/fr.json', 'toolkit/lib/i18n/keys.d.ts', 'toolkit/lib/i18n/keys.js'].sort());
    // the order of the file, two spaces of indentation and a final newline
    assert.equal(read(root, 'dist/toolkit/lib/i18n/fr.json'), '{\n  "b.title": "L\'été",\n  "a.count": "{n} éléments"\n}\n');
    assert.deepEqual(leftovers(root), []);
    write(root, { 'toolkit/lib/i18n/en.ts': textsSource('en', { 'b.title': 'Other', 'a.count': '{n} items' }) });
    built(root);
    assert.equal(read(root, 'dist/toolkit/lib/i18n/en.json'), '{\n  "b.title": "Other",\n  "a.count": "{n} items"\n}\n');
  }));

  test('a language of the toolkit with a missing or an extra key fails the build, and dist/ is as it was', () => repository(PLAIN, (root) => {
    cpSync(join(ROOT, 'toolkit', 'lib', 'i18n'), join(root, 'toolkit', 'lib', 'i18n'), { recursive: true });
    built(root);
    const before = read(root, 'dist/toolkit/lib/i18n/fr.json');
    const french = read(root, 'toolkit/lib/i18n/fr.ts');
    const changes = {
      TS2741: french.replace(/\n {2}'nav\.label': [^\n]*/, ''),
      TS2353: french.replace('\n};', "\n  'no.such.key': 'x',\n};"),
    };
    for (const [code, text] of Object.entries(changes)) {
      assert.notEqual(text, french, code);
      write(root, { 'toolkit/lib/i18n/fr.ts': text });
      const result = build(root);
      assert.equal(result.status, 1, code);
      assert.match(result.output, new RegExp(`toolkit/lib/i18n/fr\\.ts\\(\\d+,\\d+\\): error ${code}:`), code);
      assert.equal(read(root, 'dist/toolkit/lib/i18n/fr.json'), before);
    }
  }));

  test('a JSON file left beside its dictionary is refused, and dist/ is as it was', () => repository({ ...PLAIN, ...TEXTS, 'toolkit/lib/i18n/en.json': '{}\n' }, (root) => {
    const refusal = { status: 1, output: 'Build: a JSON file and a dictionary give the same output: toolkit/lib/i18n/en.json\n' };
    assert.deepEqual(build(root), refusal);
    assert.equal(existsSync(join(root, 'dist')), false);
    assert.deepEqual(leftovers(root), []);
    rmSync(join(root, 'toolkit', 'lib', 'i18n', 'en.json'));
    built(root);
    const before = [listed(root), read(root, 'dist/toolkit/lib/i18n/en.json')];
    write(root, { 'toolkit/lib/i18n/en.json': '{}\n' });
    assert.deepEqual(build(root), refusal);
    assert.deepEqual([listed(root), read(root, 'dist/toolkit/lib/i18n/en.json')], before);
    assert.deepEqual(leftovers(root), []);
  }));

  test('a dictionary that does not export its texts, or cannot be loaded, is named; dist/ is as it was', () => repository({ ...PLAIN, ...TEXTS }, (root) => {
    built(root);
    const before = [listed(root), read(root, 'dist/toolkit/lib/i18n/en.json')];
    const failures = {
      'export {};\n': 'Build: toolkit/lib/i18n/en.ts does not export its texts by default\n',
      "export default {};\nthrow new Error('boom');\n": 'Build: toolkit/lib/i18n/en.ts could not be loaded: boom\n',
    };
    for (const [source, output] of Object.entries(failures)) {
      write(root, { 'toolkit/lib/i18n/en.ts': source });
      assert.deepEqual(build(root), { status: 1, output });
      assert.deepEqual([listed(root), read(root, 'dist/toolkit/lib/i18n/en.json')], before);
      assert.deepEqual(leftovers(root), []);
    }
  }));

  test('a type error: exit 1, and dist/ is as it was', () => repository(PLAIN, (root) => {
    built(root);
    write(root, { 'toolkit/lib/plain.js': 'changed\n', 'toolkit/tools/core/a.mts': "export const a: number = 'x';\n" });
    const result = build(root);
    assert.equal(result.status, 1);
    assert.match(result.output, /^Build: the compilation failed\n/);
    assert.match(result.output, /toolkit\/tools\/core\/a\.mts.*TS2322/);
    assert.deepEqual(listed(root), PLAIN_DIST);
    assert.equal(read(root, 'dist/toolkit/lib/plain.js'), PLAIN['toolkit/lib/plain.js']);
    assert.deepEqual(leftovers(root), []);
  }));

  test('a DOM global in a core: exit 1 (the same line outside the cores and the app is accepted)', () => repository(PLAIN, (root) => {
    const text = 'export const title = (): string => document.title;\n';
    write(root, { 'toolkit/tools/details/a.mts': text });
    built(root);
    write(root, { 'toolkit/tools/core/a.mts': text });
    const result = build(root);
    assert.equal(result.status, 1);
    assert.match(result.output, /toolkit\/tools\/core\/a\.mts.*TS2584/);
  }));

  test('a deleted source leaves dist/', () => repository({ ...PLAIN, ...TYPED }, (root) => {
    built(root);
    rmSync(join(root, 'toolkit', 'lib', 'core', 'b.ts'));
    rmSync(join(root, 'toolkit', 'lib', 'style.css'));
    built(root);
    assert.deepEqual(listed(root), [...PLAIN_DIST.filter((path) => path !== 'toolkit/lib/style.css'), 'toolkit/tools/core/a.d.mts', 'toolkit/tools/core/a.mjs'].sort());
    assert.equal(listed(root, 'folders').includes('toolkit/lib/core'), false, 'the emptied folder is removed');
  }));

  test('a second build writes nothing', () => repository({ ...PLAIN, ...TYPED, ...TEXTS }, (root) => {
    built(root);
    const old = new Date('2000-01-01T00:00:00Z');
    for (const path of listed(root)) utimesSync(join(root, 'dist', path), old, old);
    built(root);
    assert.deepEqual(listed(root).map((path) => statSync(join(root, 'dist', path)).mtimeMs), listed(root).map(() => old.getTime()));
  }));

  test('a stray file and a stray folder placed in dist/ disappear, and a file where a folder goes is replaced', () => repository(PLAIN, (root) => {
    built(root);
    rmSync(join(root, 'dist', 'toolkit', 'lib'), { recursive: true });
    rmSync(join(root, 'dist', 'README.md'));
    write(root, { 'dist/toolkit/lib': 'in the way', 'dist/stray.txt': 'x', 'dist/old/deep/er.js': 'x', 'dist/README.md/inside': 'x' });
    mkdirSync(join(root, 'dist', 'empty', 'folder'), { recursive: true });
    rmSync(join(root, 'dist', 'LICENSE'));
    built(root);
    assert.deepEqual(listed(root), PLAIN_DIST);
    assert.deepEqual(listed(root, 'folders'), ['.agents', '.agents/agents', '.agents/skills', '.agents/skills/design-toolkit', 'bin', 'content', 'toolkit', 'toolkit/lib']);
  }));

  test('a source renamed from .mjs to .mts leaves one output', () => repository({ ...PLAIN, 'toolkit/tools/core/a.mjs': 'export const a = 1;\n' }, (root) => {
    built(root);
    renameSync(join(root, 'toolkit', 'tools', 'core', 'a.mjs'), join(root, 'toolkit', 'tools', 'core', 'a.mts'));
    built(root);
    assert.deepEqual(listed(root), [...PLAIN_DIST, 'toolkit/tools/core/a.d.mts', 'toolkit/tools/core/a.mjs'].sort());
  }));

  test('a JavaScript file left beside its TypeScript file is refused', () => repository({ ...PLAIN, ...TYPED, 'toolkit/tools/core/a.mjs': 'export const a = 2;\n' }, (root) => {
    assert.deepEqual(build(root), { status: 1, output: 'Build: a JavaScript file and a TypeScript file give the same output: toolkit/tools/core/a.mjs\n' });
    assert.equal(existsSync(join(root, 'dist')), false);
  }));

  test('dist/ that is a link is refused, and what it points at is untouched', () => repository(PLAIN, (root) => {
    const target = makeTempFolder();
    try {
      write(target.dir, { 'keep.txt': 'kept' });
      symlinkSync(target.dir, join(root, 'dist'), 'junction');
      assert.deepEqual(build(root), { status: 1, output: 'Build: dist/ is a link; remove it\n' });
      assert.deepEqual(readdirSync(target.dir), ['keep.txt']);
    } finally {
      unlinkSync(join(root, 'dist'));
      target.cleanup();
    }
  }));

  test('a link inside dist/ is removed without touching its target, a link where a folder goes too', () => repository(PLAIN, (root) => {
    const target = makeTempFolder();
    const links: [string, string] = [join(root, 'dist', 'stray'), join(root, 'dist', 'toolkit')];
    try {
      write(target.dir, { 'keep.txt': 'kept' });
      built(root);
      rmSync(links[1], { recursive: true });
      for (const link of links) symlinkSync(target.dir, link, 'junction');
      built(root);
      assert.equal(existsSync(links[0]), false);
      assert.deepEqual(listed(root), PLAIN_DIST);
      assert.deepEqual(readdirSync(target.dir), ['keep.txt']);
    } finally {
      // a link a failing build left is removed before the folders are
      for (const link of links) if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(link);
      target.cleanup();
    }
  }));

  test('a read-only source that changes is copied again', () => repository(PLAIN, (root) => {
    const source = join(root, 'toolkit', 'lib', 'plain.js');
    const published = join(root, 'dist', 'toolkit', 'lib', 'plain.js');
    chmodSync(source, 0o444);
    built(root);
    assert.equal(statSync(published).mode & 0o200, 0o200, 'the copy of a read-only source is writable');
    // a read-only file already in dist/ is replaced too
    chmodSync(published, 0o444);
    chmodSync(source, 0o644);
    write(root, { 'toolkit/lib/plain.js': 'changed\n' });
    chmodSync(source, 0o444);
    built(root);
    assert.equal(read(root, 'dist/toolkit/lib/plain.js'), 'changed\n');
    chmodSync(source, 0o644);
  }));

  test('the temporary folder of a stopped build is removed after an hour, a recent one is left', () => repository(PLAIN, (root) => {
    write(root, { '.dist-tmp-old/out/a': 'x', '.dist-tmp-recent/out/a': 'x' });
    const old = new Date(Date.now() - 2 * STALE_AFTER);
    utimesSync(join(root, '.dist-tmp-old'), old, old);
    built(root);
    assert.deepEqual(leftovers(root), ['.dist-tmp-recent']);
  }));

  test('a run of tsc by hand with the build project writes nothing beside the sources', () => repository({ ...PLAIN, ...TYPED }, (root) => {
    const entries = () => (readdirSync(root, { recursive: true }) as string[]).filter((path) => !path.startsWith('node_modules')).sort();
    const before = entries();
    const result = spawnSync(process.execPath, [TSC, '-p', 'tsconfig.build.json'], { cwd: root, encoding: 'utf8', env: scriptEnvironment() });
    assert.deepEqual([result.status, result.stdout], [0, '']);
    assert.deepEqual(entries(), before);
  }));

  test('a DOM or Node global in any core or in the app is refused', () => {
    const files: Record<string, string> = {};
    const expected: [path: string, code: string][] = [];
    for (const folder of ['toolkit/lib/core', 'toolkit/tools/core', 'toolkit/tools/app']) {
      for (const [name, text, code] of [
        ['env', 'export const home = (): unknown => process.env;\n', 'TS2591'],
        ['path', "import { join } from 'node:path';\nexport const joined: unknown = join;\n", 'TS2591'],
        ['dom', 'export const title = (): string => document.title;\n', 'TS2584'],
      ] as [name: string, text: string, code: string][]) {
        files[`${folder}/${name}.mts`] = text;
        expected.push([`${folder}/${name}.mts`, code]);
      }
    }
    return repository({ ...PLAIN, ...files }, (root) => {
      const { status, output } = build(root);
      assert.equal(status, 1);
      for (const [path, code] of expected) assert.match(output, new RegExp(`${path}\\(\\d+,\\d+\\): error ${code}:`), `${path} ${code}`);
    });
  });

  test('a core may use URL and TextDecoder, and the details the DOM', () => repository({
    ...PLAIN,
    'toolkit/tools/core/url.mts': "export const href = (): string => new URL('a', 'http://x').href;\nexport const text = (bytes: Uint8Array): string => new TextDecoder('utf-8').decode(bytes);\n",
    'toolkit/tools/details/dom.mts': 'export const title = (): string => document.title;\n',
  }, built));

  test('an unchecked index, a parameter property and a type imported without "type" are refused', () => repository({
    ...PLAIN,
    'toolkit/tools/details/index.mts': 'export const first = (list: string[]): string => list[0];\n',
    'toolkit/tools/details/property.mts': 'export class A {\n  constructor(readonly a: string) {}\n}\n',
    'toolkit/tools/details/type.mts': 'export type T = string;\n',
    'toolkit/tools/details/use.mts': "import { T } from './type.mjs';\nexport const x: T = 'a';\n",
  }, (root) => {
    const { status, output } = build(root);
    assert.equal(status, 1);
    for (const [file, code] of [['index', 'TS2322'], ['property', 'TS1294'], ['use', 'TS1484']]) {
      assert.match(output, new RegExp(`toolkit/tools/details/${file}\\.mts\\(\\d+,\\d+\\): error ${code}:`), code);
    }
  }));

  test('without the compiler the build says to run npm ci', () => repository({ ...PLAIN, ...TYPED }, (root) => {
    const result = runScript(join(root, 'scripts', 'dev', 'build.mts'));
    assert.deepEqual([result.status, result.output], [1, 'Build: TypeScript is not installed; run npm ci first\n']);
  }, { copied: ['scripts/dev'], modules: false }));

  test('builds started together while dist/ holds folders to remove all succeed', () => repository(PLAIN, async (root) => {
    built(root);
    const stray: Record<string, string> = {};
    for (let index = 0; index < 40; index += 1) stray[`dist/old${index}/a/b/c.js`] = 'x';
    write(root, stray);
    const results = await Promise.all([1, 2, 3, 4, 5, 6].map(() => startBuild(root)));
    assert.deepEqual(results, results.map(() => ({ status: 0, output: '' })));
    assert.deepEqual(listed(root), PLAIN_DIST);
  }));

  test('two builds started together both succeed and leave the exact list', () => repository({ ...PLAIN, ...TYPED }, async (root) => {
    assert.deepEqual(await Promise.all([startBuild(root), startBuild(root)]), [{ status: 0, output: '' }, { status: 0, output: '' }]);
    assert.deepEqual(listed(root), [...PLAIN_DIST, 'toolkit/lib/core/b.d.ts', 'toolkit/lib/core/b.js', 'toolkit/tools/core/a.d.mts', 'toolkit/tools/core/a.mjs'].sort());
    assert.deepEqual(leftovers(root), []);
  }));
});

describe('the rules of the build', () => {
  test('a type source is .ts or .mts, not a declaration', () => {
    assert.deepEqual(['a.ts', 'a.mts', 'a.d.ts', 'a.d.mts', 'a.js', 'a.mjs', 'a.tsx'].map(isTypeSource), [true, true, false, false, false, false, false]);
  });

  test('what is compiled, and what the pure project checks', () => {
    const paths = ['bin/a.mts', 'toolkit/lib/core/a.ts', 'toolkit/tools/core/a.mts', 'toolkit/tools/app/x/a.mts', 'toolkit/tools/details/a.mts', 'content/a.ts', 'types/a.ts'];
    assert.deepEqual(paths.map(isCompiled), [true, true, true, true, true, false, false]);
    assert.deepEqual(paths.map(isPureSource), [false, true, true, true, false, false, false]);
  });

  test('what is copied into the package', () => {
    const copied = ['bin/a.mjs', 'toolkit/x/a.d.ts', 'content/a.ts', 'README.md', 'LICENSE', '.agents/agents/design-guardian.md', '.agents/skills/design-prototyping/a.md'];
    const left = ['toolkit/a.ts', 'bin/a.mts', 'content/ui/screenshots/a.png', 'content/.delivery/a', 'package.json', 'docs/a.md', '.agents/agents/planner.md', 'README.fr.md'];
    assert.deepEqual(copied.map(isStaged), copied.map(() => true));
    assert.deepEqual(left.map(isStaged), left.map(() => false));
  });

  test('a compiled dictionary of the toolkit is published as JSON, and nothing else', () => {
    assert.deepEqual(['toolkit/lib/i18n/en.js', 'toolkit/lib/i18n/pt-BR.js'].map(dictionaryJsonPath), ['toolkit/lib/i18n/en.json', 'toolkit/lib/i18n/pt-BR.json']);
    const others = ['toolkit/lib/i18n/keys.js', 'toolkit/lib/i18n/en.d.ts', 'toolkit/lib/i18n/en.mjs', 'toolkit/lib/i18n/x/en.js', 'toolkit/lib/en.js', 'content/ui/i18n/en.js'];
    assert.deepEqual(others.map(dictionaryJsonPath), others.map(() => null));
  });

  test('the JSON of a dictionary: its texts in their order; anything but a plain object of texts is refused', () => {
    assert.equal(dictionaryJson('x/en.ts', { b: 'two', a: 'one' }), '{\n  "b": "two",\n  "a": "one"\n}\n');
    for (const texts of [undefined, null, 'a', 3, ['a'], () => 'a', new Map([['a', 'b']]), {}, { a: 'one', b: 2 }, { a: { b: 'c' } }]) {
      assert.throws(() => dictionaryJson('x/en.ts', texts), { message: 'Build: x/en.ts does not export its texts by default' });
    }
  });

  test('a link in dist/ is removed, never written through', () => {
    assert.deepEqual(syncPlan(new Map([['a', '1']]), new Map([['a', 'link'], ['b', 'link']])), { write: ['a'], remove: ['a', 'b'] });
  });

  test('what is still wrong in dist/: each kind of difference, or nothing', () => {
    const wanted = new Map([['a/b', '1']]);
    const found = (files: [string, string][], folders = ['a']) => ({ files: new Map(files), folders });
    assert.equal(leftOver(wanted, found([['a/b', '1']])), null);
    assert.equal(leftOver(wanted, found([])), 'Build: dist/ is not what was built: a/b');
    assert.equal(leftOver(wanted, found([['a/b', '2']])), 'Build: dist/ is not what was built: a/b');
    assert.equal(leftOver(wanted, found([['a/b', '1'], ['c', '1']])), 'Build: dist/ is not what was built: c');
    assert.equal(leftOver(wanted, found([['a/b', '1']], ['a', 'd'])), 'Build: dist/ is not what was built: d');
    assert.deepEqual(differences(wanted, found([['c', '1']], ['a', 'd'])), { write: ['a/b'], remove: ['c'], folders: ['d'] });
  });

  test('a busy file is tried again with a longer pause each time, and the other errors are thrown at once', () => {
    const failing = (code: string, failures: number) => {
      // error and run are set right below
      const state = { calls: 0, pauses: [] as number[] } as { calls: number; pauses: number[]; error: Error; run: () => string };
      state.error = Object.assign(new Error(code), { code });
      state.run = () => whenFree(() => {
        state.calls += 1;
        if (state.calls <= failures) throw state.error;
        return 'done';
      }, (milliseconds) => state.pauses.push(milliseconds));
      return state;
    };
    assert.deepEqual([...BUSY], ['EPERM', 'EACCES', 'EBUSY']);
    assert.equal(Object.isFrozen(BUSY), true);
    for (const code of BUSY) {
      const once = failing(code, 1);
      assert.deepEqual([once.run(), once.calls, once.pauses], ['done', 2, [20]]);
    }
    const other = failing('ENOENT', 1);
    assert.throws(other.run, (error) => error === other.error);
    assert.deepEqual([other.calls, other.pauses], [1, []]);
    const last = failing('EPERM', ATTEMPTS - 1);
    assert.deepEqual([last.run(), last.calls], ['done', 10]);
    const never = failing('EPERM', ATTEMPTS);
    assert.throws(never.run, (error) => error === never.error);
    assert.deepEqual([never.calls, never.pauses], [10, [20, 40, 60, 80, 100, 120, 140, 160, 180]]);
  });

  test('a temporary folder is stale after one hour, not on the limit, and only a temporary folder', () => {
    assert.equal(STALE_AFTER, 3_600_000);
    const now = 1000 + STALE_AFTER;
    assert.deepEqual(([['.dist-tmp-old', 999], ['.dist-tmp-limit', 1000], ['toolkit', 0]] as [string, number][]).map(([name, modified]) => isStaleTempFolder(name, modified, now)), [true, false, false]);
  });

  // the folders of a root in memory: the names listed, the time of each (none: gone meanwhile), the removals refused
  const cleanUp = ({ names, gone = [], refused = [], unreadable = false }: { names: string[]; gone?: string[]; refused?: string[]; unreadable?: boolean }) => {
    const removed: string[] = [];
    const warnings: string[] = [];
    removeStaleTempFolders({
      list: () => {
        if (unreadable) throw new Error('EACCES root');
        return names;
      },
      modified: (name) => (gone.includes(name) ? undefined : 0),
      remove: (name) => {
        if (refused.includes(name)) throw new Error(`EPERM ${name}`);
        removed.push(name);
      },
      warn: (message) => warnings.push(message),
    }, STALE_AFTER + 1);
    return { removed, warnings };
  };
  const NAMES = ['.dist-tmp-a', '.dist-tmp-b', 'toolkit', '.dist-tmp-c'];

  test('a temporary folder gone meanwhile is no failure, and the others are removed', () => {
    assert.deepEqual(cleanUp({ names: NAMES, gone: ['.dist-tmp-a'] }), { removed: ['.dist-tmp-b', '.dist-tmp-c'], warnings: [] });
  });

  test('a folder that cannot be removed is warned about once, and the others are removed', () => {
    assert.deepEqual(cleanUp({ names: NAMES, refused: ['.dist-tmp-b'] }), { removed: ['.dist-tmp-a', '.dist-tmp-c'], warnings: ['Build: an old temporary folder was not removed: EPERM .dist-tmp-b'] });
  });

  test('a root that cannot be listed is warned about and does not throw', () => {
    assert.deepEqual(cleanUp({ names: NAMES, unreadable: true }), { removed: [], warnings: ['Build: an old temporary folder was not removed: EACCES root'] });
  });

  test('why a compilation failed', () => {
    assert.equal(TSC_TIMEOUT, 120_000);
    assert.equal(compilationFailure('Build', { status: 0, stdout: 'x', stderr: '' }), null);
    assert.equal(compilationFailure('Build', { status: 2, stdout: 'out\n', stderr: 'err\n' }), 'Build: the compilation failed\nout\nerr\n');
    assert.equal(compilationFailure('compare-emit', { status: null, error: Object.assign(new Error('spawn'), { code: 'ETIMEDOUT' }) }), 'compare-emit: the compilation took more than 120 s');
    assert.equal(compilationFailure('Build', { status: null, error: new Error('spawn failed') }), 'Build: the compilation failed\nspawn failed');
  });

  test('the folders each tsconfig compiles', () => {
    const include = (name: string) => (JSON.parse(readFileSync(join(ROOT, name), 'utf8')) as { include: string[] }).include;
    assert.deepEqual(include('tsconfig.build.json'), ['bin', 'toolkit', 'types']);
    assert.deepEqual(include('tsconfig.pure.json'), ['toolkit/lib/core', 'toolkit/tools/core', 'toolkit/tools/app', 'types/pure-globals.d.ts']);
  });

  test('the published manifest', () => {
    assert.deepEqual(publishedManifest({ name: 'a', private: true, scripts: {}, devDependencies: {}, files: [] }), { name: 'a', files: [] });
  });

  test('what two sources would both write', () => {
    assert.deepEqual(writtenTwice(['a.mjs', 'b.mjs'], ['b.mjs', 'c.mjs']), ['b.mjs']);
  });

  test('what is written and removed, from the hashes wanted and present', () => {
    const wanted = new Map([['same', '1'], ['changed', '2'], ['new', '3']]);
    const present = new Map([['same', '1'], ['changed', '0'], ['gone', '4']]);
    assert.deepEqual(syncPlan(wanted, present), { write: ['changed', 'new'], remove: ['gone'] });
  });

  test('the folders with no wanted file, the deepest first', () => {
    assert.deepEqual(unwantedFolders(['a', 'a/b', 'c', 'c/d', 'c/d/e'], ['a/b/f']), ['c/d/e', 'c/d', 'c']);
  });

  test('the JavaScript file a TypeScript file replaces', () => {
    assert.deepEqual(['x/a.ts', 'x/a.mts'].map(javaScriptPath), ['x/a.js', 'x/a.mjs']);
  });
});

describe('the emit comparison', { skip: hasGit ? false : 'git is not installed' }, () => {
  const OLD = '/** @param {number} value */\nexport const double = (value) => value * 2;\n';
  const compare = (root: string, ...args: string[]) => {
    const result = spawnSync(process.execPath, [COMPARE, ...args, root], { encoding: 'utf8', env: childEnvironment() });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  };
  const converted = <T,>(typed: string, work: (root: string) => T) => repository({ 'toolkit/lib/core/a.js': OLD }, (root) => {
    const git = makeGit({ GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' });
    git(root, 'init', '--quiet');
    git(root, 'add', 'toolkit');
    git(root, 'commit', '--quiet', '-m', 'before');
    rmSync(join(root, 'toolkit', 'lib', 'core', 'a.js'));
    write(root, { 'toolkit/lib/core/a.ts': typed, 'toolkit/lib/core/new.ts': 'export type New = string;\n' });
    return work(root);
  });

  test('types alone change nothing; a new file is said and left out', () => converted('export const double = (value: number): number => value * 2;\n', (root) => {
    assert.deepEqual(compare(root, 'HEAD'), {
      status: 0, stderr: '',
      stdout: 'toolkit/lib/core/new.ts: no toolkit/lib/core/new.js at HEAD, not compared\ncompare-emit: 1 file(s) compared, 0 differ\n',
    });
  }));

  test('a change of behavior is shown and fails', () => converted('export const double = (value: number): number => value * 3;\n', (root) => {
    const result = compare(root, 'HEAD');
    assert.equal(result.status, 1);
    assert.match(result.stdout, /toolkit\/lib\/core\/a\.ts: the output differs from toolkit\/lib\/core\/a\.js\n/);
    assert.match(result.stdout, /\n-export const double = \(value\) => value \* 2;\n\+export const double = \(value\) => value \* 3;\n/);
    assert.match(result.stdout, /compare-emit: 1 file\(s\) compared, 1 differ\n$/);
  }));

  test('nothing converted is said as such; a .mts file is compared with its .mjs', () => repository({ 'toolkit/tools/core/b.mjs': OLD }, (root) => {
    const git = makeGit({ GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' });
    git(root, 'init', '--quiet');
    git(root, 'add', 'toolkit');
    git(root, 'commit', '--quiet', '-m', 'before');
    assert.deepEqual(compare(root, 'HEAD'), { status: 0, stdout: 'compare-emit: no converted file since HEAD\n', stderr: '' });
    rmSync(join(root, 'toolkit', 'tools', 'core', 'b.mjs'));
    write(root, { 'toolkit/tools/core/b.mts': 'export const double = (value: number): number => value * 2;\n' });
    assert.deepEqual(compare(root, 'HEAD'), { status: 0, stderr: '', stdout: 'compare-emit: 1 file(s) compared, 0 differ\n' });
  }));

  test('the scripts and the tests are compared too, an import of a .mts as one of its .mjs; the fixtures are left out', () => repository({
    'scripts/a.mjs': OLD, 'tests/core/b.test.mjs': "import { double } from '../../scripts/a.mjs';\nexport const four = double(2);\n",
  }, (root) => {
    const git = makeGit({ GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' });
    git(root, 'init', '--quiet');
    git(root, 'add', 'scripts', 'tests');
    git(root, 'commit', '--quiet', '-m', 'before');
    for (const path of ['scripts/a.mjs', 'tests/core/b.test.mjs']) rmSync(join(root, path));
    write(root, {
      'scripts/a.mts': 'export const double = (value: number): number => value * 2;\n',
      'tests/core/b.test.mts': "import { double } from '../../scripts/a.mts';\nexport const four: number = double(2);\n",
      'tests/fixtures/c.mts': 'export const c: number = 1;\n',
    });
    assert.deepEqual(compare(root, 'HEAD'), { status: 0, stderr: '', stdout: 'compare-emit: 2 file(s) compared, 0 differ\n' });
  }));

  test('the base must be named', () => {
    const result = spawnSync(process.execPath, [COMPARE], { encoding: 'utf8', env: childEnvironment() });
    assert.deepEqual([result.status, result.stdout, result.stderr], [1, '', 'Usage: node scripts/dev/compare-emit.mts <base-ref> [root]\n']);
  });

  test('a git that does not answer stops the comparison: a file is never taken for a new one', () => repository({}, (root) => {
    const env = childEnvironment();
    for (const name of Object.keys(env)) if (name.toUpperCase() === 'PATH') delete env[name];
    env.PATH = join(root, 'no-program-here');
    const result = spawnSync(process.execPath, [COMPARE, 'HEAD', root], { encoding: 'utf8', env });
    assert.deepEqual([result.status, result.stdout], [1, '']);
    assert.match(result.stderr, /^compare-emit: git rev-parse did not answer: /);
  }));

  test('the base must be known', () => repository({}, (root) => {
    assert.deepEqual(compare(root, 'nothing'), { status: 1, stdout: '', stderr: 'compare-emit: unknown base: nothing\n' });
  }));
});
