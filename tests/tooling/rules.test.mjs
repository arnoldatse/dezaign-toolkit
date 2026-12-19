// The pure rules of the development tools (scripts/dev/lib/rules.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { layersFor, formatProblems, forbiddenPackagePaths, packedPaths, definedRequirements, citedRequirements } from '../../scripts/dev/lib/rules.mjs';

test('a layer alone, or with its dependents and the legacy tests', () => {
  assert.deepEqual(layersFor('app'), ['app']);
  assert.deepEqual(layersFor('core', ['--dependents']), ['core', 'app', 'details', 'legacy']);
  assert.deepEqual(layersFor('details', ['--dependents']), ['details', 'legacy']);
  assert.deepEqual(layersFor('all'), ['core', 'app', 'details', 'e2e', 'legacy', 'tooling']);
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
