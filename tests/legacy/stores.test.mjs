// Characterization of the pure helpers exported by the stores of toolkit/tools/ and by journal.mjs (behavior of 0.1.x, to
// keep through the refactor). The stores read the design folder when they are imported: it is a throw-away copy.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { makeDesignCopy } from '../e2e/helpers/design-fixture.mjs';

const copy = makeDesignCopy();
process.env.DEZAIGN_CONTENT = copy.dir;
after(() => copy.cleanup());
const { editRule } = await import('../../toolkit/tools/styles-store.mjs');
const { declarations } = await import('../../toolkit/tools/themes-store.mjs');
const documents = await import('../../toolkit/tools/documents-store.mjs');
const comments = await import('../../toolkit/tools/comments-store.mjs');
const journal = await import('../../toolkit/tools/journal.mjs');

const NOT_A_DOCUMENT = (path) => `Not a document path: ${path} (documents/<folders>/<name>.md or architecture/docs/<folders>/<name>.md)`;
const today = () => new Date().toISOString().slice(0, 10);
const anchor = { selector: 'h1', marker: '', component: '', i18n: '', text: '', tag: '' };
const comment = (id, status, doneOn, extra = {}) => ({
  id, status, page: '/pages/home/', state: 'default', lang: 'en', anchor, body: 'Body', createdOn: '2000-01-01',
  history: [{ on: '2000-01-01', by: 'owner', status: 'open', note: '' }, ...(status === 'done' ? [{ on: doneOn, by: 'owner', status: 'done', note: '' }] : [])],
  ...extra,
});

test('editRule adds a rule at the end of a stylesheet when the selector has none', () => {
  assert.equal(editRule('', '.a', 'color', 'red'), '\n.a {\n  color: red;\n}\n');
  assert.equal(editRule('.b { x: 1; }\n', '.a', 'color', 'red'), '.b { x: 1; }\n\n.a {\n  color: red;\n}\n');
  assert.equal(editRule('.b { x: 1; }', '.a', 'color', 'red'), '.b { x: 1; }\n\n.a {\n  color: red;\n}\n');
});

test('editRule replaces, adds and removes one declaration of an existing rule', () => {
  const text = '.a {\n  color: blue;\n  margin: 0;\n}\n';
  assert.equal(editRule(text, '.a', 'color', 'red'), '.a {\n  color: red;\n  margin: 0;\n}\n');
  assert.equal(editRule(text, '.a', 'padding', '4px'), '.a {\n  color: blue;\n  margin: 0;\n  padding: 4px;\n}\n');
  assert.equal(editRule(text, '.a', 'color', ''), '.a {\n  margin: 0;\n}\n');
  assert.equal(editRule(text, '.a', 'width', ''), text);
  assert.equal(editRule('.a {\n  color : blue;\n}\n', '.a', 'color', 'red'), '.a {\n  color: red;\n}\n');
});

test('editRule leaves the stylesheet alone when there is nothing to remove from a missing rule', () => {
  assert.equal(editRule('.b { x: 1; }\n', '.a', 'color', ''), '.b { x: 1; }\n');
});

test('editRule edits only top-level rules and ignores comments', () => {
  assert.equal(
    editRule('@media (min-width: 1px) {\n  .a {\n    color: blue;\n  }\n}\n', '.a', 'color', 'red'),
    '@media (min-width: 1px) {\n  .a {\n    color: blue;\n  }\n}\n\n.a {\n  color: red;\n}\n',
  );
  assert.equal(editRule('/* .a { color: blue; } */\n.a {\n  color: green;\n}\n', '.a', 'color', 'red'), '/* .a { color: blue; } */\n.a {\n  color: red;\n}\n');
  assert.equal(editRule('.a { color: blue; ', '.a', 'color', 'red'), '.a { color: blue; \n\n.a {\n  color: red;\n}\n');
});

test('editRule writes the line ends it is given', () => {
  assert.equal(editRule('.a {\r\n  color: blue;\r\n}\r\n', '.a', 'padding', '1px', '\r\n'), '.a {\r\n  color: blue;\r\n  padding: 1px;\r\n}\r\n');
});

test('editRule on a rule with an empty body keeps its quirky layout', () => {
  assert.equal(editRule('.a {}\n', '.a', 'color', 'red'), '.a {\n  color: red;}\n');
  assert.equal(editRule('.a {\n}\n', '.a', 'color', 'red'), '.a {\n\n  color: red;}\n');
  assert.equal(editRule('.a {\n  color: blue;\n\n}\n', '.a', 'margin', '0'), '.a {\n  color: blue;\n  margin: 0;\n\n}\n');
});

test('declarations lists every custom property of a stylesheet, in order', () => {
  assert.deepEqual(declarations(':root {\n  --a: 1px;\n  --b : red ;\n  color: x;\n}\n/* --c: 3; */\n  --d:4px;'), [
    { name: '--a', value: '1px' },
    { name: '--b', value: 'red' },
    { name: '--d', value: '4px' },
  ]);
  assert.deepEqual(declarations(''), []);
});

test('checkPath accepts the documents of the two roots and cleans back slashes', () => {
  assert.deepEqual(documents.ROOTS, ['documents', 'architecture/docs']);
  assert.equal(documents.checkPath('documents/a.md'), 'documents/a.md');
  assert.equal(documents.checkPath('documents\\a\\b.md'), 'documents/a/b.md');
  assert.equal(documents.checkPath('architecture/docs/x/y.md'), 'architecture/docs/x/y.md');
});

test('checkPath refuses everything else, with the path in the message', () => {
  for (const path of ['documents/.md', 'documents/a.txt', 'documents/../a.md', 'documents//a.md', 'docs/a.md', 'documents/a b.md', 'documents/-a.md', 'documents/a..b.md', 'documents/_a.md']) {
    assert.throws(() => documents.checkPath(path), { message: NOT_A_DOCUMENT(path) });
  }
  assert.throws(() => documents.checkPath(undefined), { message: NOT_A_DOCUMENT('undefined') });
});

test('readEmbeds lists the canvases a document shows', () => {
  assert.deepEqual(documents.readEmbeds('![Plan](../../architecture/diagrams/overview.svg "dezaign:diagram/overview")\n\n[Home](x "dezaign:page/home?state=empty")\n'), [
    { kind: 'diagram', id: 'overview', query: '', alt: 'Plan' },
    { kind: 'page', id: 'home', query: '?state=empty', alt: 'Home' },
  ]);
  assert.deepEqual(documents.readEmbeds('nothing'), []);
});

test('the comment constants', () => {
  assert.deepEqual(comments.STATUSES, ['open', 'resolved', 'done']);
  assert.equal(comments.CLEAN_AFTER_DAYS, 30);
  assert.equal(comments.DONE_MANY, 20);
});

test('doneOn gives the date of the last done entry, else the creation date', () => {
  assert.equal(comments.doneOn(comment('C-001', 'done', '2000-02-02')), '2000-02-02');
  assert.equal(comments.doneOn(comment('C-002', 'open')), '2000-01-01');
});

test('oldDone keeps the comments done for more than the given days', () => {
  const all = [comment('C-001', 'done', '2000-02-02'), comment('C-002', 'done', today()), comment('C-003', 'open'), comment('C-004', 'done', '2000-02-02')];
  assert.deepEqual(comments.oldDone(all).map((item) => item.id), ['C-001', 'C-004']);
  assert.deepEqual(comments.oldDone([comment('C-002', 'done', today())], 0), []);
});

test('cleaningAdvice speaks only when many comments are done or one is old', () => {
  const advice = (done, old) => `${done} comment(s) done, ${old} done more than 30 days ago: ask the design owner whether to delete the old done ones (npm run comments -- clean shows them; -- clean --yes deletes them, only after the owner's OK).`;
  assert.equal(comments.cleaningAdvice([comment('C-001', 'open')]), '');
  assert.equal(comments.cleaningAdvice([comment('C-001', 'done', '2000-02-02')]), advice(1, 1));
  assert.equal(comments.cleaningAdvice(Array.from({ length: 20 }, (_, index) => comment(`C-${index}`, 'done', today()))), advice(20, 0));
  assert.equal(comments.cleaningAdvice(Array.from({ length: 19 }, (_, index) => comment(`C-${index}`, 'done', today()))), '');
});

test('describe gives one line an agent can act on', () => {
  assert.equal(comments.describe(comment('C-001', 'open')), 'C-001 [open] /pages/home/?state=default&lang=en\n  element: h1\n  comment: Body');
  assert.equal(
    comments.describe(comment('C-002', 'resolved', null, { anchor: { selector: '.a > b', marker: 'hero', component: 'button', i18n: 'home.title', text: 'Hello', tag: 'b' } })),
    'C-002 [resolved] /pages/home/?state=default&lang=en\n  element: .a > b\n  section hero, component button, text key home.title\n  text: "Hello"\n  comment: Body',
  );
});

test('describe says where a moved comment was first pinned, only when that differs', () => {
  const moved = comment('C-003', 'open', null, { origin: { selector: '.old', text: 'Old text' }, anchor: { ...anchor, selector: '.new', text: 'N' } });
  assert.equal(comments.describe(moved), 'C-003 [open] /pages/home/?state=default&lang=en\n  element: .new\n  text: "N"\n  first pinned on: .old ("Old text")\n  comment: Body');
  const same = comment('C-004', 'open', null, { origin: { selector: 'h1', text: '' } });
  assert.equal(comments.describe(same), 'C-004 [open] /pages/home/?state=default&lang=en\n  element: h1\n  comment: Body');
});

test('journalErrors reports every problem of the changes and the decisions', () => {
  assert.deepEqual(journal.CHANGE_FIELDS, { status: ['in-progress', 'done'], design: ['draft', 'review', 'validated'], backlog: ['not-synced', 'synced'] });
  assert.deepEqual(journal.journalErrors([], []), []);
  const changes = [
    { file: 'changes/x.md', invalid: 'no front matter' },
    { file: 'changes/DC-001-a.md', id: 'DC-001', status: 'weird', design: 'draft', backlog: 'synced', ticket: 'none', syncedOn: 'none' },
    { file: 'changes/DC-002-b.md', id: 'DC-001', status: 'done', design: 'draft', backlog: 'not-synced' },
    { file: 'changes/DC-003-c.md', id: 'DC-009', status: 'done', design: 'draft', backlog: 'not-synced' },
  ];
  const decisions = [
    { id: 'D-001', decision: 'a', why: 'b', memory: 'c' },
    { id: 'D-001', decision: 'a', why: 'b', memory: 'c' },
    { id: 'X', decision: null, why: 'b', memory: 'c' },
  ];
  assert.deepEqual(journal.journalErrors(changes, decisions), [
    'changes/x.md: no front matter',
    'changes/DC-001-a.md: status must be in-progress | done',
    'changes/DC-001-a.md: synced needs a ticket and a syncedOn date',
    'changes/DC-002-b.md: id DC-001 does not match the file name',
    'changes/DC-003-c.md: id DC-009 does not match the file name',
    'changes: DC-001 used twice',
    'DECISIONS.md: D-001 used twice',
    'DECISIONS.md: "X" is not an id like D-001',
    'DECISIONS.md: X needs Decision, Why and Memory lines',
  ]);
});
