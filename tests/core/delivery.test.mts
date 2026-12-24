// Rules of the delivery (toolkit/tools/core/delivery.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as d from '../../dist/toolkit/tools/core/delivery.mjs';
import type { Change } from '../../dist/toolkit/tools/core/journal.mjs';
import type { Delivery } from '../../dist/toolkit/lib/core/design-config.js';
import { refused } from './helpers/refused.mts';

const delivery = { repository: '../dev', base: 'main', folder: 'design/', parts: { documents: { repository: 'https://x/y.git', base: 'develop', path: 'docs/', host: 'github' } } };

test('the parts, frozen', () => {
  assert.deepEqual([...d.PARTS], ['ui', 'architecture', 'documents', 'toolkit']);
  assert.equal(Object.isFrozen(d.PARTS), true);
});

test('the arguments: flags, message, pull, parts split on commas', () => {
  const parsed = d.parseArguments(['pull', 'ui,documents', 'architecture', '--yes', '--message', 'hello world', '--dry-run']);
  assert.deepEqual([...parsed.flags], ['--yes', '--dry-run']);
  assert.deepEqual([parsed.customMessage, parsed.pulling, parsed.asked], ['hello world', true, ['ui', 'documents', 'architecture']]);
  assert.deepEqual(d.parseArguments(['all']).asked, ['all']);
  assert.deepEqual(d.parseArguments(['ui', ' , documents']).asked, ['ui', 'documents']);
  assert.deepEqual([d.parseArguments([]).customMessage, d.parseArguments([]).pulling], [null, false]);
  assert.equal(d.parseArguments(['ui', 'pull']).pulling, false);
});

test('the request is checked in order against the configuration', () => {
  const ok = { delivery, asked: ['ui'], pulling: false, packaged: false };
  d.checkRequest(ok);
  d.checkRequest({ ...ok, asked: ['all'] });
  d.checkRequest({ ...ok, asked: ['toolkit'] });
  const config = 'no "delivery" in design.json: set { "repository": "<git URL or local path>", "base": "main", "folder": "design" } (skill design-toolkit, "Delivering the design")';
  refused(() => d.checkRequest({ ...ok, delivery: {} }), 'delivery-config', config);
  refused(() => d.checkRequest({ ...ok, delivery: undefined }), 'delivery-config', config);
  d.checkRequest({ ...ok, delivery: { parts: { ui: { repository: 'r' } } } });
  refused(() => d.checkRequest({ ...ok, asked: [] }), 'delivery-nothing-asked', 'say what to deliver: ui, architecture, documents, toolkit, all (several: ui documents)');
  refused(() => d.checkRequest({ ...ok, asked: [], pulling: true }), 'delivery-nothing-asked', 'say what to pull: ui, architecture, documents, toolkit, all (several: ui documents)');
  refused(() => d.checkRequest({ ...ok, asked: ['ui', 'x'] }), 'delivery-unknown-part', 'unknown part: x (ui, architecture, documents, toolkit, all)');
  refused(() => d.checkRequest({ ...ok, asked: ['toolkit', 'ui'] }), 'delivery-toolkit-alone', 'the toolkit goes alone, in its own pull request: npm run deliver -- toolkit');
  refused(() => d.checkRequest({ ...ok, asked: ['toolkit'], packaged: true }), 'delivery-toolkit-packaged', 'the toolkit is installed as a package here: the developers update it with npm (npm install --save-dev dezaign-toolkit@latest in the folder of the package.json that has the toolkit), it is not delivered');
});

test('the parts considered, and what is said about a part with nothing here', () => {
  assert.deepEqual(d.candidateParts(['all'], { architecture: false }), ['ui', 'documents']);
  assert.deepEqual(d.candidateParts(['all'], { ui: true, documents: false }), ['ui', 'architecture']);
  assert.deepEqual(d.candidateParts(['all', 'toolkit'], undefined), ['ui', 'architecture', 'documents', 'toolkit']);
  assert.deepEqual(d.candidateParts(['ui', 'ui'], undefined), ['ui']);
  assert.equal(d.noLocalPart('ui', false), 'there is no content/ui/ here: nothing to deliver');
  assert.equal(d.noLocalPart('ui', true), 'there is no content/ui/ here: nothing to pull into (create the folder first)');
  assert.equal(d.skippedPart('ui', false), 'ui: no content/ui/ here, not sent.');
  assert.equal(d.skippedPart('ui', true), 'ui: no content/ui/ here, not pulled.');
});

test('where a part goes: its own settings first, then the top level, then the defaults', () => {
  assert.deepEqual(d.targetOf(delivery, 'ui'), { repository: '../dev', local: true, base: 'main', folder: 'design', host: null, path: 'design/content/ui' });
  assert.deepEqual(d.targetOf(delivery, 'documents'), { repository: 'https://x/y.git', local: false, base: 'develop', folder: 'design', host: 'github', path: 'docs' });
  assert.deepEqual(d.targetOf({ repository: 'r', host: 'gitlab' }, 'ui'), { repository: 'r', local: false, base: 'main', folder: 'design', host: 'gitlab', path: 'design/content/ui' });
  assert.equal(d.targetOf({ ...delivery, layout: 'package' }, 'ui').path, 'design/ui');
  assert.equal(d.targetOf({ ...delivery, parts: { ui: { layout: 'package', folder: 'x/' } } }, 'ui').path, 'x/ui');
  assert.equal(d.targetOf({ ...delivery, paths: { ui: 'front/ui/' } }, 'ui').path, 'front/ui');
  refused(() => d.targetOf({}, 'ui'), 'delivery-no-repository', 'ui: no repository for it in design.json "delivery" (nor "parts.ui.repository")', { part: 'ui' });
  assert.deepEqual(['./a', '/a', 'C:\\a', 'C:/a', 'git@h:a.git', 'https://h/a'].map(d.isLocal), [true, true, true, true, false, false]);
  assert.deepEqual([d.designFolder({ folder: 'x/' }, {}), d.designFolder({ folder: 'x' }, { layout: 'package' }), d.designFolder({}, {})], ['x/content', 'x', 'design/content']);
});

test('parts to the same repository and branch travel together; another repository or branch is another group', () => {
  const targets = { ui: { url: 'u', base: 'main' }, architecture: { url: 'u', base: 'main' }, documents: { url: 'u', base: 'develop' }, toolkit: { url: 'v', base: 'main' } };
  assert.deepEqual(d.groupParts(['ui', 'architecture', 'documents', 'toolkit'], (part) => targets[part as keyof typeof targets]), [
    { target: targets.ui, parts: ['ui', 'architecture'] },
    { target: targets.documents, parts: ['documents'] },
    { target: targets.toolkit, parts: ['toolkit'] },
  ]);
});

test('two maps are the same only when both exist with the same entries', () => {
  assert.deepEqual([d.same({ a: '1' }, { a: '1' }), d.same({ a: '1' }, { a: '2' }), d.same({ a: '1' }, { a: '1', b: '2' }), d.same({ a: '1', b: '2' }, { a: '1' }), d.same(null, {}), d.same({}, undefined), d.same({}, {})], [true, false, false, false, false, false, true]);
});

test('parseArguments: --message as the first argument, its text is not a part', () => {
  assert.deepEqual(d.parseArguments(['--message', 'hello', 'pull', 'a']), { flags: new Set(), customMessage: 'hello', pulling: true, asked: ['a'], dryRunFromNpm: false });
  assert.deepEqual(d.parseArguments(['--message', 'hi', 'x,y']), { flags: new Set(), customMessage: 'hi', pulling: false, asked: ['x', 'y'], dryRunFromNpm: false });
});

test('what the toolkit part sends: two folders and the root files of the package', () => {
  assert.deepEqual([...d.TOOLKIT_FOLDERS], ['toolkit', '.agents']);
  assert.equal(Object.isFrozen(d.TOOLKIT_FOLDERS), true);
  const sent = ['README.md', 'README.fr.md', 'LICENSE', 'package.json', 'package-lock.json', '.gitignore', '.gitattributes'];
  const kept = ['README', 'README.txt', 'LICENSE.md', 'package-lock.yaml', 'packages.json', 'pnpm-lock.yaml', 'xpackage.json', 'node_modules', '.gitignore2'];
  assert.deepEqual([sent.map(d.isToolkitRootFile), kept.map(d.isToolkitRootFile)], [sent.map(() => true), kept.map(() => false)]);
});

test('a target is owned when it is inside one of the folders of the part', () => {
  assert.deepEqual([d.isOwned(['design/ui'], 'design/ui/a.css'), d.isOwned(['design/ui'], 'design/ui'), d.isOwned(['design/ui'], 'design/uix/a.css'), d.isOwned([], 'a'), d.isOwned(['a', 'design/ui'], 'design/ui/b/c')], [true, false, false, false, true]);
});

test('the fingerprint of a text file ignores CRLF, a file with a zero byte is taken as it is (the limit is the 8000th byte)', () => {
  assert.equal(d.hashInput(Buffer.from('a\r\nb\r\n')), 'a\nb\n');
  assert.equal(d.hashInput(Buffer.from('a\rb\n')), 'a\rb\n');
  const binary = Buffer.from([97, 13, 10, 0, 98]);
  assert.equal(d.hashInput(binary), binary);
  const late = Buffer.concat([Buffer.alloc(7999, 97), Buffer.from([0]), Buffer.from('\r\n')]);
  assert.equal(d.hashInput(late), late);
  const past = Buffer.concat([Buffer.alloc(8000, 97), Buffer.from([0]), Buffer.from('\r\n')]);
  assert.equal(d.hashInput(past), `${'a'.repeat(8000)}\u0000\n`);
});

test('the fingerprint keeps a byte order mark and a bad byte as 0.1.x did (the text of Buffer.toString, then LF newlines)', () => {
  const sha1 = (input: string | Uint8Array) => createHash('sha1').update(input).digest('hex');
  const before = (bytes: Buffer) => (bytes.subarray(0, 8000).includes(0) ? bytes : bytes.toString('utf8').replace(/\r\n/g, '\n'));
  const withBom = Buffer.from([0xef, 0xbb, 0xbf, 97, 13, 10, 98]);
  assert.equal(d.hashInput(withBom), '\uFEFFa\nb');
  assert.equal(d.hashInput(Buffer.from([0xef, 0xbb, 0xbf])), '\uFEFF');
  const badByte = Buffer.from([97, 0xff, 13, 10, 0xc3]);
  assert.equal(d.hashInput(badByte), 'a\uFFFD\n\uFFFD');
  for (const bytes of [withBom, badByte, Buffer.from('é\r\nü', 'utf8'), Buffer.from([1, 0, 2]), Buffer.alloc(0), Buffer.from('plain')]) assert.equal(sha1(d.hashInput(bytes)), sha1(before(bytes)));
  assert.equal(d.hashInput(new Uint8Array([104, 105, 13, 10])), 'hi\n');
});

test('the targets that differ between two maps, the remote ones first', () => {
  assert.deepEqual(d.differing({ a: '1', b: '2', c: '3' }, { b: '2', c: 'x', d: '4' }), ['a', 'c', 'd']);
  assert.deepEqual(d.differing({}, {}), []);
});

test('a pull deletes the differing files the developers do not have, in the folders of the part only', () => {
  const owned = ['design/content/ui'];
  const remote = { 'design/content/ui/added.md': '1', 'design/content/ui/replaced.md': '2' };
  const local = { 'design/content/ui/replaced.md': 'x', 'design/content/ui/deleted.md': '3', 'design/design.json': '4', 'design/content/ui2/a': '5' };
  assert.deepEqual(d.ownedAndAbsent(d.differing(remote, local), remote, owned), ['design/content/ui/deleted.md']);
});

test('a pull empties a part when it deletes files and the developers have none in its folders', () => {
  const owned = ['design/content/ui'];
  const deleted = ['design/content/ui/a.md'];
  assert.equal(d.isEmptiedByPull({}, owned, deleted), true);
  assert.equal(d.isEmptiedByPull({ 'design/design.json': '1' }, owned, deleted), true);
  assert.equal(d.isEmptiedByPull({ 'design/content/ui/b.md': '1' }, owned, deleted), false);
  assert.equal(d.isEmptiedByPull({}, owned, []), false);
  assert.equal(d.isEmptiedByPull({ 'design/.agents/x': '1' }, ['design/toolkit', 'design/.agents'], ['design/toolkit/a']), false);
});

test('the lines and the question of a pull that deletes files, word for word', () => {
  assert.equal(d.differLines('ui', ['x/a.md', 'x/b.md'], []), "ui: 2 file(s) differ from the developers' version:\n  x/a.md\n  x/b.md");
  assert.equal(d.differLines('ui', ['x/a.md', 'x/b.md'], ['x/a.md']), "ui: 2 file(s) differ from the developers' version, 1 of them to be deleted here:\n  x/a.md (to be deleted)\n  x/b.md");
  assert.equal(d.differLines('ui', ['x/a.md', 'x/b.md'], ['x/a.md', 'x/b.md']), "ui: 2 file(s) differ from the developers' version, 2 of them to be deleted here:\n  x/a.md (to be deleted)\n  x/b.md (to be deleted)");
  assert.equal(d.emptiedLine('ui', ['design/content/ui']), 'ui: the developers\' repository has no file in design/content/ui: the pull empties this part here. If that is not expected, check "delivery" in design.json.');
  assert.equal(d.emptiedLine('toolkit', ['design/toolkit', 'design/.agents']), 'toolkit: the developers\' repository has no file in design/toolkit, design/.agents: the pull empties this part here. If that is not expected, check "delivery" in design.json.');
  assert.equal(d.pullQuestion(0), "Replace them here with the developers' version?");
  assert.equal(d.pullQuestion(1), "Replace them here with the developers' version, and delete 1 file(s) here?");
  assert.equal(d.pullQuestion(3), "Replace them here with the developers' version, and delete 3 file(s) here?");
});

test('a folder in the way of their file keeps what a pull does not delete, its names compared whatever their letter case', () => {
  assert.deepEqual(d.keptUnder(['documents/Notes/a.md', 'documents/Notes/.git', 'documents/Notes/b.md'], ['documents/notes/a.md']), ['documents/Notes/.git', 'documents/Notes/b.md']);
  assert.deepEqual(d.keptUnder([], ['x']), []);
  assert.equal(d.pullStoppedLine('ui'), 'ui: the pull stopped before its end: some files may already be deleted or replaced here. Run it again once the cause is fixed.');
});

test('what changed in the developers copy since the baseline: neither the delivered nor the earlier version', () => {
  const baseline = { before: { a: '1', b: '2', e: '5' }, delivered: { a: '9', b: '2', c: '3' } };
  assert.deepEqual(d.changedSinceBaseline({ a: '1', b: '2', c: '3', d: '7', e: '5' }, baseline), ['d']);
  assert.deepEqual(d.changedSinceBaseline({ a: '8', b: '2' }, baseline), ['a']);
  assert.deepEqual(d.changedSinceBaseline({}, { before: { c: '1' }, delivered: { c: '3' } }), ['c']);
  assert.deepEqual(d.changedSinceBaseline({ a: '9' }, { before: {}, delivered: { a: '9' } }), []);
  assert.deepEqual(d.changedSinceBaseline({ a: '1' }, { before: { a: '1' } }), []);
  assert.deepEqual(d.changedSinceBaseline({ a: '2' }, { before: { a: '1' } }), ['a']);
});

test('the copy changed: a baseline exists and the copy is neither the one before nor the one delivered', () => {
  const baseline = { before: { a: '1' }, delivered: { a: '2' } };
  assert.deepEqual([d.copyChanged(null, { a: '3' }), d.copyChanged(baseline, { a: '1' }), d.copyChanged(baseline, { a: '2' }), d.copyChanged(baseline, { a: '3' })], [false, false, false, true]);
});

test('waiting for a merge: the same content was delivered, the copy is still the old one, and the delivery changed something', () => {
  const baseline = { before: { a: '1' }, delivered: { a: '2' } };
  assert.deepEqual([d.waitingForMerge(baseline, { a: '2' }, { a: '1' }), d.waitingForMerge(null, { a: '2' }, { a: '1' }), d.waitingForMerge(baseline, { a: '3' }, { a: '1' }), d.waitingForMerge(baseline, { a: '2' }, { a: '2' }), d.waitingForMerge({ before: { a: '1' }, delivered: { a: '1' } }, { a: '1' }, { a: '1' })], [true, false, false, false, false]);
});

test('the summary of a delivery: added, changed, removed, and its lines', () => {
  const summary = d.summaryOf({ a: '1', b: '2', c: '3' }, { b: '2', c: 'x', e: '5' });
  assert.deepEqual(summary, { added: ['a'], changed: ['c'], removed: ['e'] });
  assert.equal(d.countLine('ui', summary), 'ui: 1 added, 1 changed, 1 removed');
  assert.deepEqual(d.dryRunLines('ui', summary), ['  ui + a', '  ui ~ c', '  ui - e']);
  assert.deepEqual([d.isEmptySummary(summary), d.isEmptySummary({ added: [], changed: [], removed: [] }), d.isEmptySummary({ added: [], changed: ['x'], removed: [] }), d.isEmptySummary({ added: [], changed: [], removed: ['x'] }), d.isEmptySummary({ added: ['x'], changed: [], removed: [] })], [false, true, false, false, false]);
  assert.deepEqual(d.summaryOf({}, {}), { added: [], changed: [], removed: [] });
});

test('what is still open: changes not done (by id, else by file) and open comments', () => {
  const changes = [{ id: 'DC-1', status: 'in-progress' }, { file: 'changes/x.md', invalid: 'no front matter' }, { id: 'DC-2', status: 'done' }] as Change[];
  assert.deepEqual(d.openNotes(changes, [{}, {}]), ['changes still in progress: DC-1, changes/x.md', 'open review comments: 2']);
  assert.deepEqual(d.openNotes([{ id: 'DC-2', status: 'done' }] as Change[], [{}]), ['open review comments: 1']);
  assert.deepEqual(d.openNotes([{ id: 'DC-3' }] as Change[], []), ['changes still in progress: DC-3']);
  assert.deepEqual(d.openNotes([], []), []);
});

test('the branch: the parts, the stamp of the minute, the single change done', () => {
  assert.equal(d.stampOf('2026-12-18T09:05:42.123Z'), '202612180905');
  assert.equal(d.branchName(['ui'], '202612180905', []), 'design/ui-202612180905');
  assert.equal(d.branchName(['ui', 'documents'], '202612180905', [{ id: 'DC-1' }, { id: 'DC-2' }] as Change[]), 'design/ui-documents-202612180905');
  assert.equal(d.branchName(['ui', 'architecture', 'documents'], '202612180905', []), 'design/all-202612180905');
  assert.equal(d.branchName(['ui'], '202612180905', [{ id: 'DC-12' }] as Change[]), 'design/ui-202612180905-dc-12');
  assert.equal(d.branchName(['ui'], '202612180905', [{ title: 'no id' }] as Change[]), 'design/ui-202612180905');
  assert.equal(d.branchName(['toolkit'], '202612180905', []), 'design/toolkit-202612180905');
});

test('the commit title and body', () => {
  assert.equal(d.deliveryTitle('my title', ['ui'], [{ id: 'DC-1' }] as Change[]), 'my title');
  assert.equal(d.deliveryTitle(null, ['ui', 'documents'], []), 'design: deliver ui, documents');
  // only the fields that matter here
  const changes: Partial<Change>[] = [{ id: 'DC-1' }, { title: 'no id' }, { id: 'DC-3' }];
  assert.equal(d.deliveryTitle(null, ['ui'], changes as Change[]), 'design: deliver ui (DC-1, DC-3)');
  assert.equal(d.deliveryTitle('', ['ui'], []), '');
  const summaries = [{ part: 'ui', added: ['a'], changed: [], removed: [] }, { part: 'documents', added: [], changed: ['b', 'c'], removed: ['d'] }];
  assert.equal(d.deliveryBody(['ui', 'documents'], summaries, []), 'Delivered from the design repository with npm run deliver -- ui documents.\n\n- ui: 1 added, 0 changed, 0 removed\n- documents: 0 added, 2 changed, 1 removed');
  assert.equal(
    d.deliveryBody(['all'], summaries.slice(0, 1), [{ id: 'DC-1', title: 'Zoom', design: 'validated' }, { file: 'changes/x.md' }] as Change[]),
    'Delivered from the design repository with npm run deliver -- all.\n\n- ui: 1 added, 0 changed, 0 removed\n\nDesign changes (content/ui/changes/):\n- DC-1: Zoom (design: validated)\n- changes/x.md:  (design: ?)',
  );
});

test('the baseline file: fixed key order, two spaces, a closing newline', () => {
  assert.equal(
    d.baselineText({ repository: '../dev', base: 'main', branch: null, updated: '2026-12-18T09:05:42.123Z', before: { a: '1' }, delivered: { a: '2' } }),
    '{\n  "repository": "../dev",\n  "base": "main",\n  "branch": null,\n  "updated": "2026-12-18T09:05:42.123Z",\n  "before": {\n    "a": "1"\n  },\n  "delivered": {\n    "a": "2"\n  }\n}\n',
  );
});

test('the baseline file keeps the repository address without its user name, password or token', () => {
  assert.equal(
    d.baselineText({ repository: 'https://ana:s3cr3t@h.test/x.git', base: 'main', branch: 'design/ui-1', updated: '2026-12-18T09:05:42.123Z', before: {}, delivered: {} }),
    '{\n  "repository": "https://h.test/x.git",\n  "base": "main",\n  "branch": "design/ui-1",\n  "updated": "2026-12-18T09:05:42.123Z",\n  "before": {},\n  "delivered": {}\n}\n',
  );
  assert.equal(
    d.baselineText({ repository: 'https://ana:s3\u00A0cr3t@h.test/x.git', base: 'main', branch: null, updated: '2026-12-18T09:05:42.123Z', before: {}, delivered: {} }),
    '{\n  "repository": "https://h.test/x.git",\n  "base": "main",\n  "branch": null,\n  "updated": "2026-12-18T09:05:42.123Z",\n  "before": {},\n  "delivered": {}\n}\n',
  );
});

test('an old baseline loses the credentials of its repository address, the rest of the text stays as it is', () => {
  for (const [kept, cleaned] of [
    ['{\n  "repository": "https://ana:s3cr3t@h.test/x.git",\n  "base": "main"\n}\n', '{\n  "repository": "https://h.test/x.git",\n  "base": "main"\n}\n'],
    ['{"repository":"https://ana:s3\u00A0cr3t@h.test/x.git"}', '{"repository":"https://h.test/x.git"}'],
    ['{"repository":"https:///ana:s3cr3t@h.test/x.git"}', '{"repository":"https:///h.test/x.git"}'],
    ['{"repository":"https://s3cr3t@h.test/x.git"}', '{"repository":"https://h.test/x.git"}'],
    ['{\n  "repository": "https://ana:s3\\"cr3t@h.test/x.git",\n  "base": "main"\n}\n', '{\n  "repository": "https://h.test/x.git",\n  "base": "main"\n}\n'],
    ['{\r\n  "repository" : "https://ana:s3@cr3t@h.test/x.git",\r\n  "base": "main"\r\n}\r\n', '{\r\n  "repository" : "https://h.test/x.git",\r\n  "base": "main"\r\n}\r\n'],
    ['{"repository":"https://ana:s3cr3t@h.test/x.git","before":{"https://ana@h.test/a@b.md":"1"}}', '{"repository":"https://h.test/x.git","before":{"https://ana@h.test/a@b.md":"1"}}'],
    ['<<<<<<< HEAD\n  "repository": "https://ana:s3cr3t@h.test/x.git",\n=======\n  "repository": "https://ana:s3cr3t@h.test/y.git",\n>>>>>>> other\n', '<<<<<<< HEAD\n  "repository": "https://h.test/x.git",\n=======\n  "repository": "https://h.test/y.git",\n>>>>>>> other\n'],
  ] as [string, string][]) assert.equal(d.cleanedBaseline(kept), cleaned);
  for (const text of ['{"repository":"https://h.test","x":"a@b"}', '{"repository":"https://h.test/x.git"}', '{"repository":"../dev"}', '{"repository":"git@h:a.git"}', '']) assert.equal(d.cleanedBaseline(text), text);
});

test('the line of a baseline cleaned of credentials, word for word', () => {
  assert.equal(
    d.credentialsRemovedLine('ui'),
    "ui: the user name, password or token of the repository address was removed from .delivery/ui.json. If a password or token was there and the file was ever committed, revoke it: git's history still holds it.",
  );
});

test('a yes is y, yes, o or oui, in any case and with spaces around; anything else is a no', () => {
  for (const answer of ['y', 'Y', ' yes ', 'YES', 'o', 'Oui', '\toui\n']) assert.equal(d.isYesAnswer(answer), true, answer);
  for (const answer of ['', 'n', 'no', 'non', 'yep', 'y y', 'yess']) assert.equal(d.isYesAnswer(answer), false, answer);
});

test('a question is asked with its choice and a space after it', () => {
  assert.equal(d.confirmPrompt('Deliver anyway?'), 'Deliver anyway? [y/N] ');
});

test('the user name and the token of a repository URL are never shown, in a URL or in a text that holds one', () => {
  assert.equal(d.withoutCredentials('https://user:tok3n@github.com/a/b.git'), 'https://github.com/a/b.git');
  assert.equal(d.withoutCredentials('https://tok3n@github.com/a/b.git'), 'https://github.com/a/b.git');
  assert.equal(d.withoutCredentials('https://ana:s3@cr3t@h.test/x.git'), 'https://h.test/x.git');
  assert.equal(d.withoutCredentials('HTTPS://ana:s3cr3t@h.test/x.git'), 'HTTPS://h.test/x.git');
  assert.equal(d.withoutCredentials('https://ana:s3\u00A0cr3t@h.test/x.git'), 'https://h.test/x.git');
  assert.equal(d.withoutCredentials('https:///ana:s3cr3t@h.test/x.git'), 'https:///h.test/x.git');
  assert.equal(d.withoutCredentials('file://ana:s3cr3t@h/x'), 'file://h/x');
  assert.equal(d.withoutCredentials('xfile:///ana:s3cr3t@h/x'), 'xfile:///h/x');
  assert.equal(d.withoutCredentials("fatal: unable to access 'https://u:p@h.test/x.git/' and 'ssh://git@h.test/y.git'"), "fatal: unable to access 'https://h.test/x.git/' and 'ssh://h.test/y.git'");
  for (const text of ['https://github.com/a/b.git', 'git@github.com:a/b.git', '../dev', 'C:/dev/app', 'https://h.test/a@b', 'https://h.test and ana@example.test', 'https://h.test\nana@example.test', 'https://h.test\tana@example.test', 'https://h.test\rana@example.test', 'file:///d@x/y', 'FILE:///d@x/y', '']) assert.equal(d.withoutCredentials(text), text);
});

test('a long run before an address with credentials is read in one pass', () => {
  const runs = ['a-'.repeat(100000), 'a.'.repeat(100000)];
  const started = performance.now();
  for (const run of runs) assert.equal(d.withoutCredentials(`${run} https://ana:s3cr3t@h.test/x.git`), `${run} https://h.test/x.git`);
  assert.equal(performance.now() - started < 1000, true);
});

test('the error lines of the check are the ones that start with error', () => {
  assert.deepEqual(d.errorLinesOf('warning: a\nerror: b\n  error: c\nerror: d\n'), ['error: b', 'error: d']);
  assert.deepEqual(d.errorLinesOf(''), []);
});

test('a time in milliseconds is an ISO date in UTC', () => {
  assert.equal(d.isoOf(Date.UTC(2031, 2, 4, 5, 6, 7, 89)), '2031-03-04T05:06:07.089Z');
  assert.equal(d.isoOf(0), '1970-01-01T00:00:00.000Z');
});

test('what the delivery says and asks, word for word', () => {
  assert.equal(d.stillOpenQuestion(['changes still in progress: DC-1', 'open review comments: 2']), 'Still open: changes still in progress: DC-1; open review comments: 2. Deliver anyway?');
  assert.equal(d.readingLine('https://u:p@h.test/a.git', 'main', ['ui', 'documents']), 'Reading https://h.test/a.git (main) for ui, documents…');
  assert.equal(d.alreadySameLine('ui'), "ui: already the same as the developers' version.");
  assert.equal(d.pullDryRunLine(false), 'Dry run: nothing changed here.');
  assert.equal(d.pulledLine('ui'), 'ui: pulled. Look at the change (git diff), run npm run check, and commit it here.');
  assert.equal(d.replaceQuestion('ui', 3), "ui: the developers' repository already has 3 file(s) there and this repository never delivered nor pulled it. Replace them?");
  assert.equal(d.alreadyDeliveredLine('ui', 'design/ui-1'), 'ui: already delivered (branch design/ui-1), waiting for its merge.');
  assert.equal(d.alreadyDeliveredLine('ui', null), 'ui: already delivered, waiting for its merge.');
  assert.equal(d.alreadyDeliveredLine('ui', undefined), 'ui: already delivered, waiting for its merge.');
  assert.equal(d.OTHER_TOOLKIT_LINE, "Note: the developers' toolkit is another version than yours. Deliver it apart when they agree: npm run deliver -- toolkit");
  assert.equal(d.NOTHING_TO_DELIVER_LINE, 'Nothing to deliver: the developers already have this version.');
  assert.equal(d.deliverDryRunLine(false), 'Dry run: nothing was sent.');
  assert.equal(d.sendingLine('design/ui-1'), 'Sending the branch design/ui-1…');
  assert.equal(d.sentNoPullRequestLine('design/ui-1', 'https://u:p@h.test/a.git'), 'Branch design/ui-1 sent to https://h.test/a.git (no pull request, as asked).');
  assert.equal(d.pullRequestOpenedLine('https://h.test/pr/1\n'), 'Pull request opened: https://h.test/pr/1');
  assert.equal(d.branchSentLine('design/ui-1', 'main', 'gh', 'https://u:p@h.test/a.git'), 'Branch design/ui-1 sent. Open its pull request into main (gh is not installed or not signed in) on https://h.test/a.git.');
  assert.equal(d.branchSentLine('design/ui-1', 'develop', null, '../dev'), 'Branch design/ui-1 sent. Open its pull request into develop on ../dev.');
});

test('the `.` and empty segments of a folder or a path are dropped, as the join of 0.1.x did', () => {
  const at = (extra: Partial<Delivery>, part = 'ui', own: Partial<Delivery> = {}) => d.targetOf({ repository: 'r', ...extra, ...own }, part);
  const cases: [string, string, string][] = [['.', 'content', 'content/ui'], ['', 'content', 'content/ui'], ['./design', 'design/content', 'design/content/ui'], ['design//x', 'design/x/content', 'design/x/content/ui']];
  for (const [folder, content, path] of cases) {
    assert.equal(d.designFolder({ folder }), content, folder);
    assert.equal(at({ folder }).path, path, folder);
  }
  assert.equal(d.designFolder({ folder: '.', layout: 'package' }), '');
  assert.equal(at({ folder: '.', layout: 'package' }).path, 'ui');
  assert.equal(at({ paths: { documents: './docs' } }, 'documents').path, 'docs');
});

test('a design part whose path is the root of the developers\' repository is refused; the toolkit goes by its folder', () => {
  const message = (part: string) => `${part}: its path in design.json "delivery" is the root of the developers' repository: give it a folder of its own, for example "paths": { "${part}": "design-${part}" }`;
  for (const path of ['.', './', '/', '']) {
    refused(() => d.targetOf({ repository: 'r', paths: { documents: path } }, 'documents'), 'delivery-path-root', message('documents'), { part: 'documents' });
    refused(() => d.targetOf({ repository: 'r', parts: { ui: { path } } }, 'ui'), 'delivery-path-root', message('ui'), { part: 'ui' });
  }
  assert.equal(d.targetOf({ repository: 'r', folder: '.', paths: { toolkit: '.' } }, 'toolkit').folder, '');
});

test('a delivery path never leaves the repository nor enters the folder of git (DT-39)', () => {
  const message = (part: string, path: string) => `${part}: "${path}" in design.json "delivery" is not a safe path (".." and ".git" are refused)`;
  for (const bad of ['..', '../out', 'a/../../b', 'a\\..\\b', '.git', '.GIT/hooks', 'git~1', '.git.', '.git /x', 'a/.git::$INDEX_ALLOCATION']) {
    refused(() => d.targetOf({ repository: 'r', parts: { toolkit: { folder: bad } } }, 'toolkit'), 'delivery-path-unsafe', message('toolkit', bad), { part: 'toolkit', path: bad });
    refused(() => d.targetOf({ repository: 'r', folder: bad }, 'toolkit'), 'delivery-path-unsafe', message('toolkit', bad), { part: 'toolkit', path: bad });
    refused(() => d.targetOf({ repository: 'r', folder: bad }, 'ui'), 'delivery-path-unsafe', message('ui', bad), { part: 'ui', path: bad });
    refused(() => d.targetOf({ repository: 'r', paths: { ui: bad } }, 'ui'), 'delivery-path-unsafe', message('ui', bad), { part: 'ui', path: bad });
    refused(() => d.targetOf({ repository: 'r', parts: { ui: { path: bad } } }, 'ui'), 'delivery-path-unsafe', message('ui', bad), { part: 'ui', path: bad });
  }
  for (const good of ['.github', 'a/.gitignore', '..a', 'a..', 'git~2']) assert.equal(d.targetOf({ repository: 'r', paths: { ui: good } }, 'ui').path, good);
});

test('git\'s own folder and the temporary file of a write are not files of the design, at any depth (DT-39)', () => {
  const temporary = '.a.json.0f8fad5b-d9cb-469f-a165-70867728950e.tmp';
  for (const path of [temporary, `ui/pages/${temporary}`, '.git', 'ui/vendor/.git/config', 'ui/vendor/.GIT']) assert.equal(d.isDeliverable(path), false, path);
  for (const path of ['ui/a.json', 'ui/.gitkeep', 'ui/a.tmp', `ui/${temporary}/a.json`, '.github/x']) assert.equal(d.isDeliverable(path), true, path);
});

test('a private file, or what a private folder holds, is not a file of the design (DT-116)', () => {
  for (const path of ['.dezaign-credentials', 'ui/.dezaign-x', 'ui/.DEZAIGN-X', '.dezaign-cache/a.json']) assert.equal(d.isDeliverable(path), false, path);
  for (const path of ['.agents/x', 'ui/.gitkeep', '.delivery/ui.json', 'ui/dezaign-x']) assert.equal(d.isDeliverable(path), true, path);
});

test('names that a system without letter case takes for one: case and accent forms only (DT-39)', () => {
  for (const [first, second] of [['docs', 'Docs'], ['docs', 'DOCS'], ['\u00e9t\u00e9', 'E\u0301TE\u0301'], ['a', 'a']] as [string, string][]) assert.equal(d.mayBeSameName(first, second), true, `${first} ${second}`);
  for (const [first, second] of [['docs', 'doc'], ['docs', 'docs '], ['ete', '\u00e9t\u00e9'], ['a.md', 'a-md']] as [string, string][]) assert.equal(d.mayBeSameName(first, second), false, `${first} ${second}`);
});

test('what a program said of an address: the password it repeats without a scheme is removed too, as written and decoded', () => {
  const address = 'ssh://ana:s3cr%23t@h.test:1/x.git';
  assert.equal(d.withoutSecretsOf('ana:s3cr%23t@h.test: Permission denied\nana:s3cr#t@h.test: again, ana:s3cr#t@h.test', address), 'h.test: Permission denied\nh.test: again, h.test');
  assert.equal(d.withoutSecretsOf('fatal: https://u:p@h.test/x.git', address), 'fatal: https://h.test/x.git');
  // a %xx that cannot be read: the written form is removed
  assert.equal(d.withoutSecretsOf('ana:s3%ZZ@h.test: no', 'ssh://ana:s3%ZZ@h.test/x'), 'h.test: no');
  // a user name alone stays, and an address without a scheme or without credentials removes nothing
  assert.equal(d.withoutSecretsOf('git@github.com: Permission denied', 'ssh://git@github.com/a/b.git'), 'git@github.com: Permission denied');
  assert.equal(d.withoutSecretsOf('ana:s3cr3t@h.test: no', 'ana:s3cr3t@h.test:x.git'), 'ana:s3cr3t@h.test: no');
  assert.equal(d.withoutSecretsOf('a:b@h.test', 'https://h.test/a:b@c'), 'a:b@h.test');
});

test('the address of a pull request is said without the credentials a tool put in it', () => {
  assert.equal(d.pullRequestOpenedLine(' https://ana:s3cr3t@h.test/x/pull/1\n'), 'Pull request opened: https://h.test/x/pull/1');
  assert.equal(d.pullRequestOpenedLine('https://h.test/x/pull/1\n'), 'Pull request opened: https://h.test/x/pull/1');
});

test('the lines of a record that the system refuses, word for word', () => {
  assert.equal(d.credentialsKeptLine('documents', 'EPERM'), 'documents: .delivery/documents.json still holds the user name, password or token of the repository address and could not be written (EPERM): remove it by hand.');
  assert.equal(d.baselineUnreadLine('documents', 'EACCES'), 'documents: .delivery/documents.json could not be read (EACCES), so it was not checked for a user name, password or token of the repository address.');
});

const heldBy = (repository: string) => d.heldCredentials({ repository });

test('an address holds a password when what is before its @ has a colon, whatever its protocol (DT-112)', () => {
  for (const address of ['https://ana:s3cr3t@h.test/x.git', 'https://ana:s3@cr3t@h.test/x', 'https:///ana:s3cr3t@h.test/x', 'HTTPS://ana:s3cr3t@h.test/x', 'https://s3cr3t:@h.test/x', 'ssh://ana:s3cr3t@h.test/x', 'https://ana:s3\u00A0cr3t@h.test/x', 'ssh://ana%3As3cr3t@h.test/x', 'ssh://ana%3as3cr3t@h.test/x', 'https://ana@h.test/?u=https://ana:s3cr3t@h.test/x']) {
    assert.deepEqual(heldBy(address), { passwords: ['delivery.repository'], names: [] }, address);
  }
});

test('a user name alone is held whatever the protocol but those of ssh, for it may be a token (DT-112)', () => {
  for (const address of ['https://s3cr3t@h.test/x', 'http://s3cr3t@h.test/x', 'HTTPS://s3cr3t@h.test/x', ' https://s3cr3t@h.test/x', 'https:///s3cr3t@h.test/x', 'ftp://s3cr3t@h.test/x', 'ftps://s3cr3t@h.test/x', 'gcrypt::https://s3cr3t@h.test/x', 'hg::https://s3cr3t@h.test/x', 'persistent-https://s3cr3t@h.test/x', 'xssh://s3cr3t@h.test/x', 'x-ssh://s3cr3t@h.test/x', 'ssh://git@h.test/?u=https://s3cr3t@h.test/x']) {
    assert.deepEqual(heldBy(address), { passwords: [], names: ['delivery.repository'] }, address);
  }
  for (const address of ['git@h.test:a.git', 'ssh://git@h.test/x', 'SSH://git@h.test/x', 'git+ssh://git@h.test/x', 'ssh+git://git@h.test/x', 'gcrypt::ssh://git@h.test/x', 'ssh://git@h.test/https:x', 'https://h.test/a@b', 'file:///C:/a@b', 'C:/a@b', '../dev', '']) {
    assert.deepEqual(heldBy(address), { passwords: [], names: [] }, address);
  }
});

test('an http(s) address whose port is no number, with an @ further, holds a password written with a / ? or # (DT-112)', () => {
  for (const address of ['https://ana:s3/cr3t@h.test/x', 'http://ana:s3?cr3t@h.test/x', 'https://ana:s3#cr3t@h.test/x', 'gcrypt::https://ana:s3/cr3t@h.test/x', 'https://[::1]:s3/cr3t@h.test/x']) {
    assert.deepEqual(heldBy(address), { passwords: ['delivery.repository'], names: [] }, address);
  }
  for (const address of ['https://h.test:80/a@b', 'https://h.test:/x', 'https://h.test:/a@b', 'https://[::1]/a@b', 'https://[::1]:80/a@b', 'https://[fe80::1]/x', 'https://github.com:org/repo', 'ssh://h.test:org/a@b']) {
    assert.deepEqual(heldBy(address), { passwords: [], names: [] }, address);
  }
});

test('an http(s) address with a query parameter named for a secret holds one (DT-112)', () => {
  for (const address of ['https://h.test/x?access_token=s3cr3t', 'https://h.test/x?ref=main&Password=s3cr3t', 'https://h.test/x?passwd=s3cr3t', 'http://h.test?client_SECRET=s3cr3t', 'https://h.test/x?api_key=s3cr3t#top', 'https://h.test/x?u=https://h.test/y?token=s3cr3t']) {
    assert.deepEqual(heldBy(address), { passwords: ['delivery.repository'], names: [] }, address);
  }
  for (const address of ['https://h.test/x?ref=main', 'https://h.test/x?token=', 'https://h.test/x?token', 'https://h.test/x?ref=token', 'https://h.test/token=1', 'https://h.test/x#?token=1', 'ssh://h.test/x?token=1']) {
    assert.deepEqual(heldBy(address), { passwords: [], names: [] }, address);
  }
});

test('every text of "delivery" is looked at with its key path: the top address first, then the order of the file (DT-112)', () => {
  assert.deepEqual(d.heldCredentials({ repository: '../dev', parts: { ui: { repository: 'git@h.test:a.git' }, documents: { repository: 'https://ana:s3cr3t@h.test/x' } } }), {
    passwords: ['delivery.parts.documents.repository'],
    names: [],
  });
  assert.deepEqual(d.heldCredentials({ parts: { documents: { repository: 'https://s3cr3t@h.test/x' }, ui: { repository: 'ssh://ana:s3cr3t@h.test/x' }, architecture: { repository: 'http://ana@h.test/x' } }, repository: 'https://ana:s3cr3t@h.test/x' }), {
    passwords: ['delivery.repository', 'delivery.parts.ui.repository'],
    names: ['delivery.parts.documents.repository', 'delivery.parts.architecture.repository'],
  });
});

test('a credential in a shape or a key the delivery does not expect is held too (DT-112)', () => {
  const address = 'https://ana:s3cr3t@h.test/x';
  // @ts-expect-error: texts and a list where the delivery expects objects, keys it does not have
  assert.deepEqual(d.heldCredentials({ parts: { documents: address, ui: { repository: ['../dev', address] } }, host: address, base: { deep: [[address]] }, url: 'https://s3cr3t@h.test/x' }), {
    passwords: ['delivery.parts.documents', 'delivery.parts.ui.repository[1]', 'delivery.host', 'delivery.base.deep[0][0]'],
    names: ['delivery.url'],
  });
  // @ts-expect-error: a text where the delivery is an object
  assert.deepEqual(d.heldCredentials(address), { passwords: ['delivery'], names: [] });
});

test('a "delivery" of any depth is read without failing (DT-112)', () => {
  let deep: unknown = 'https://s3cr3t@h.test/x';
  for (let depth = 0; depth < 20000; depth += 1) deep = [deep];
  // @ts-expect-error: a key a delivery does not have
  assert.deepEqual(d.heldCredentials({ deep }), { passwords: [], names: [`delivery.deep${'[0]'.repeat(20000)}`] });
});

test('a "delivery" of any shape, not checked yet, holds nothing where it has no address text (DT-112)', () => {
  for (const delivery of [undefined, null, 1, {}, { parts: null }, { parts: { ui: null } }, { repository: 1, parts: { ui: { repository: ['../dev', true] } } }] as Delivery[]) { // shapes that no delivery has
    assert.deepEqual(d.heldCredentials(delivery), { passwords: [], names: [] });
  }
});

test('long texts made to be read again and again are read in one pass (DT-112)', () => {
  const none = { passwords: [], names: [] };
  const cases: [string, { passwords: string[]; names: string[] }][] = [
    ['http://h:a '.repeat(50000), none],
    [`https://h.test/x?${'token&'.repeat(50000)}`, none],
    [`${'http://'.repeat(50000)}@`, none],
    ['a://b@'.repeat(50000), { passwords: [], names: ['delivery.repository'] }],
  ];
  const started = performance.now();
  for (const [text, held] of cases) assert.deepEqual(heldBy(text), held);
  assert.equal(performance.now() - started < 1000, true);
});

test('a key that holds a credential is held as a text is, and never written in a key path (DT-112)', () => {
  const hidden = '<key with a credential>';
  assert.deepEqual(d.heldCredentials({ parts: { 'https://ana:s3cr3t@h.test/x': { base: 'main' } } }), { passwords: [`delivery.parts.${hidden}`], names: [] });
  assert.deepEqual(d.heldCredentials({ paths: { 'https://ana:s3cr3t@h.test/x': 'design' } }), { passwords: [`delivery.paths.${hidden}`], names: [] });
  assert.deepEqual(d.heldCredentials({ parts: { 'https://ana:s3/cr3t@h.test/x': { repository: 'https://s3cr3t@h.test/x' } } }), { passwords: [`delivery.parts.${hidden}`], names: [`delivery.parts.${hidden}.repository`] });
  assert.deepEqual(d.heldCredentials({ parts: { 'https://s3cr3t@h.test/x': {} } }), { passwords: [], names: [`delivery.parts.${hidden}`] });
});

test('the whole of design.json holds its passwords anywhere and its lone user names under "delivery" only (DT-112)', () => {
  const password = 'https://ana:s3cr3t@h.test/x';
  const name = 'https://s3cr3t@h.test/x';
  assert.deepEqual(d.heldInDesign({ pages: [{ url: password }], delivery_old: { repository: password }, homepage: name, delivery: { repository: name } }), { passwords: ['pages[0].url', 'delivery_old.repository'], names: ['delivery.repository'] });
  assert.deepEqual(d.heldInDesign({ [password]: 1, other: { [name]: 1 } }), { passwords: ['<key with a credential>'], names: [] });
  for (const config of [undefined, null, {}, { name: 'Shop' }]) assert.deepEqual(d.heldInDesign(config), { passwords: [], names: [] });
});

test('a credential of the text that the parsed value does not hold is hidden by a key written twice (DT-112)', () => {
  const hides = (text: string) => d.hidesCredential(text, JSON.parse(text));
  for (const text of [
    '{"a":"https://ana:s3cr3t@h.test/x","a":""}',
    '{"delivery":{"repository":"https://s3cr3t@h.test/x"},"delivery":{}}',
    '{"a":"https:\\/\\/ana:s3cr3t\\u0040h.test/x","a":""}',
    '{"a":{"https://ana:s3cr3t@h.test/x":1},"a":1}',
  ]) assert.equal(hides(text), true, text);
  for (const text of [
    '{}',
    '{"a":"https://ana:s3cr3t@h.test/x"}',
    '{"a":"https:\\/\\/ana:s3cr3t\\u0040h.test/x","b":"quote \\" and \\\\"}',
    '{"a":"git@h.test:a.git","a":"../dev"}',
    `{"a":"${'\\\\x'.repeat(100000)}","a":"${'y'.repeat(100000)}"}`,
  ]) assert.equal(hides(text), false, text.slice(0, 80));
});

test('targetOf refuses a folder, a path or a branch that holds a credential, on the text as written, and names its key only (DT-112)', () => {
  const password = 'https://ana:s3cr3t@h.test/../x';
  const name = 'https://s3cr3t@h.test/x';
  const message = (key: string) => `ui: "${key}" in design.json holds a password, a token or a user name that may be one, where a folder or a branch is expected: nothing was sent or changed. Write the folder or the branch there. Write the address without it: git signs in by itself (its credential manager, or an ssh key), or over https the deliver command asks, or reads .dezaign-credentials. If design.json was ever committed or delivered with it, revoke it: git's history still holds it.`;
  const cases: [object, string][] = [
    [{ folder: password }, 'delivery.folder'],
    [{ paths: { ui: name } }, 'delivery.paths.ui'],
    [{ base: password }, 'delivery.base'],
    [{ base: [name] }, 'delivery.base'],
    [{ parts: { ui: { folder: name } } }, 'delivery.parts.ui.folder'],
    [{ parts: { ui: { path: password } } }, 'delivery.parts.ui.path'],
    [{ parts: { ui: { base: name } } }, 'delivery.parts.ui.base'],
    // a null of the part is replaced by the top level value, which is then used
    [{ folder: password, parts: { ui: { folder: null } } }, 'delivery.folder'],
    [{ paths: { ui: name }, parts: { ui: { path: null } } }, 'delivery.paths.ui'],
    [{ base: password, parts: { ui: { base: null } } }, 'delivery.base'],
  ];
  for (const [settings, key] of cases) refused(() => d.targetOf({ repository: 'r', ...settings }, 'ui'), 'delivery-credential-in-setting', message(key), { part: 'ui', key });
  // a value of the top level that the part replaces is not used, so it is not shown
  assert.equal(d.targetOf({ repository: 'r', base: name, parts: { ui: { base: 'main' } } }, 'ui').base, 'main');
});
