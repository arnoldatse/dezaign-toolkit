// The pure rules of the development tools (scripts/dev/lib/rules.mts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publishedManifest } from '../../scripts/dev/lib/build.mts';
import { CODE_FOLDERS, PACKAGE_ROOTS, inPackage, layersFor, formatProblems, forbiddenPackagePaths, packedPaths, definedRequirements, citedRequirements } from '../../scripts/dev/lib/rules.mts';

test('a layer alone, or with its dependents', () => {
  assert.deepEqual(layersFor('app'), ['app']);
  assert.deepEqual(layersFor('core', ['--dependents']), ['core', 'app', 'details']);
  assert.deepEqual(layersFor('details', ['--dependents']), ['details']);
  assert.deepEqual(layersFor('all'), ['core', 'app', 'details', 'e2e', 'tooling']);
  assert.deepEqual(layersFor('e2e'), ['e2e']);
});

test('unknown layers and arguments fail loudly', () => {
  assert.throws(() => layersFor('nope'), /Unknown layer: nope/);
  assert.throws(() => layersFor(undefined), /Unknown layer/);
  assert.throws(() => layersFor('core', ['--dependent']), /Unknown argument: --dependent/);
  assert.throws(() => layersFor('all', ['--dependents']), /applies to a layer/);
  assert.throws(() => layersFor('e2e', ['--dependents']), /applies to a layer/);
});

test('format rules, one by one', () => {
  assert.deepEqual(formatProblems('a.js', 'ok\n'), []);
  assert.deepEqual(formatProblems('a.js', ''), []);
  assert.deepEqual(formatProblems('a.js', 'a\r\n'), ['format: a.js has CR line ends']);
  assert.deepEqual(formatProblems('a.js', 'a'), ['format: a.js has no final newline']);
  assert.deepEqual(formatProblems('a.js', 'a\n\n'), ['format: a.js ends with a blank line']);
  assert.deepEqual(formatProblems('a.js', '\ta\n'), ['format: a.js:1 has a tab']);
  assert.deepEqual(formatProblems('a.js', 'ok\nb \n'), ['format: a.js:2 has trailing space']);
});

test('Markdown keeps its tabs and trailing spaces (hard line breaks) but not the other rules', () => {
  assert.deepEqual(formatProblems('a.md', 'line  \n\ttab\n'), []);
  assert.deepEqual(formatProblems('a.md', 'a'), ['format: a.md has no final newline']);
});

test('the package ships only what it should', () => {
  const allowed = ['package.json', 'README.md', 'LICENSE', 'bin/dezaign.mjs', 'toolkit/lib/x.js', 'content/design.json',
    '.agents/skills/design-toolkit/SKILL.md', '.agents/skills/design-prototyping/references/a.md', '.agents/agents/design-guardian.md'];
  assert.deepEqual(forbiddenPackagePaths(allowed), []);
  const forbidden = ['AGENTS.md', '.agents/models.json', '.dev-agents/models.json', '.dev-agents/skills/dezaign-toolkit-conventions/SKILL.md', '.agents/skills/dezaign-toolkit-conventions/SKILL.md', '.agents/skills/design-toolkit-x/SKILL.md',
    '.agents/agents/planner.md', 'content/ui/screenshots/a.png', 'content/.delivery/x', 'docs/x.md', 'tests/a.test.mjs', 'scripts/dev/test.mjs',
    'design/design.json', '.github/workflows/ci.yml', 'package-lock.json', 'pnpm-lock.yaml'];
  assert.deepEqual(forbiddenPackagePaths(forbidden), forbidden);
});

test('a private file (.dezaign-*) is never published, wherever it is; a name that only looks like it is', () => {
  const forbidden = ['content/.dezaign-credentials', 'content/ui/.dezaign-x.json', 'toolkit/.dezaign-x/a.js', '.agents/skills/design-toolkit/.dezaign-credentials', 'content/ui/pages/home/.Dezaign-Notes', 'bin/.DEZAIGN-X/a.mjs'];
  assert.deepEqual(forbiddenPackagePaths(forbidden), forbidden);
  assert.deepEqual(forbiddenPackagePaths(['content/dezaign-credentials.md', 'content/x.dezaign-y']), []);
  assert.equal(manifest.files.includes('!**/.dezaign-*'), true);
  // git ignores them too, at any depth
  assert.equal(readFileSync(new URL('../../.gitignore', import.meta.url), 'utf8').split(/\r?\n/).includes('.dezaign-*'), true);
});

test('under bin/ and toolkit/ only the listed extensions are published: declarations yes, TypeScript sources no', () => {
  const allowed = ['bin/a.mjs', 'bin/a.d.mts', 'toolkit/a.js', 'toolkit/a.d.ts', 'toolkit/x/a.d.mts', 'toolkit/a.css', 'toolkit/a.html', 'toolkit/a.svg', 'toolkit/a.json'];
  assert.deepEqual(forbiddenPackagePaths(allowed), []);
  const forbidden = ['bin/a.mts', 'toolkit/a.ts', 'toolkit/x/a.mts', 'toolkit/a.map', 'toolkit/a.md', 'toolkit/a.cts', 'toolkit/a.tsx', 'toolkit/a.tsbuildinfo', 'toolkit/noextension'];
  assert.deepEqual(forbiddenPackagePaths(forbidden), forbidden);
});

const manifest: Record<string, unknown> & { private: boolean; files: string[] } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

test('what the package is made of is listed once, and holds every entry of package.json "files"', () => {
  assert.deepEqual([...CODE_FOLDERS], ['bin', 'toolkit']);
  assert.deepEqual([...PACKAGE_ROOTS], ['bin', 'toolkit', 'content', '.agents', 'README.md', 'LICENSE']);
  assert.deepEqual([CODE_FOLDERS, PACKAGE_ROOTS].map(Object.isFrozen), [true, true]);
  const entries = manifest.files.filter((entry) => !entry.startsWith('!'));
  assert.deepEqual(entries, ['bin/', 'toolkit/', 'content/', '.agents/skills/design-toolkit/', '.agents/skills/design-prototyping/', '.agents/agents/design-guardian.md']);
  // split gives at least one part
  assert.deepEqual(entries.filter((entry) => !inPackage(entry) || !PACKAGE_ROOTS.includes(entry.split('/')[0]!)), []);
});

test('the repository is private, so it cannot be published, and these keys of its manifest are published', () => {
  assert.equal(manifest.private, true);
  assert.deepEqual(Object.keys(publishedManifest(manifest)), ['name', 'version', 'description', 'type', 'license', 'author', 'repository', 'homepage', 'bugs', 'bin', 'files', 'engines', 'keywords', 'dependencies']);
});

test('npm pack answers are read, anything else is an error', () => {
  assert.deepEqual(packedPaths('[{"files":[{"path":"a"},{"path":"b"}]}]'), ['a', 'b']);
  assert.deepEqual(packedPaths('{"files":[{"path":"a"}]}'), ['a']);
  assert.throws(() => packedPaths('not json'), /not JSON/);
  assert.throws(() => packedPaths('[]'), /no file list/);
  assert.throws(() => packedPaths('{"files":3}'), /no file list/);
});

test('requirements are defined in headings, lists, tables, bold and code, and cited by tests', () => {
  const md = '### FEAT-001 Title\n- REQ-002 item\n| NFR-003 | text |\n**FEAT-004** bold\n`REQ-005` code\nText mentions FEAT-006 inline.\nUTF-8 and DC-001 are not requirements.\n';
  assert.deepEqual([...definedRequirements(md)].sort(), ['FEAT-001', 'FEAT-004', 'NFR-003', 'REQ-002', 'REQ-005']);
  assert.deepEqual([...citedRequirements('// FEAT-001 and DC-001 and UTF-8, FEAT-001')], ['FEAT-001']);
  assert.deepEqual([...citedRequirements('nothing')], []);
});
