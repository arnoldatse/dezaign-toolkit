// The use case of the style edits, on the in-memory design (behavior of the styles store of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SetStyleDeclarationUseCase } from '../../dist/toolkit/tools/app/styles/use-cases.mjs';
import { MemoryDesignFiles } from './helpers/memory-design-files.mts';
import { refusedLater } from './helpers/refused.mts';

const BUTTON = '.ds-button {\n  color: blue;\n  padding: 4px;\n}\n';
// the stylesheets of a design, under ui/
const setup = (files: Record<string, string | Uint8Array> = { 'ui/components/button/button.css': BUTTON }) => {
  const design = new MemoryDesignFiles(files);
  return { design, style: new SetStyleDeclarationUseCase({ files: design }) };
};
const GOOD = { file: 'components/button/button.css', selector: '.ds-button', property: 'color', value: 'red' };

test('a request that is not valid is refused with the text of the problem, before anything is read or written', async () => {
  const { design, style } = setup({ 'ui/components/button/button.css': BUTTON });
  await refusedLater(() => style.execute({ ...GOOD, file: '../x.css' }), 'style-file', 'Not an editable stylesheet: ../x.css', { file: '../x.css' });
  await refusedLater(() => style.execute({ ...GOOD, file: undefined }), 'style-file', 'Not an editable stylesheet: undefined', { file: undefined });
  await refusedLater(() => style.execute({ ...GOOD, selector: 'div' }), 'style-selector', 'Only a single class selector can be edited: div', { selector: 'div' });
  await refusedLater(() => style.execute({ ...GOOD, property: 'Color' }), 'style-property', 'Not a CSS property: Color', { property: 'Color' });
  await refusedLater(() => style.execute({ ...GOOD, value: 'a;b' }), 'style-value', 'Not an acceptable value: a;b', { value: 'a;b' });
  assert.deepEqual({ reads: design.reads, writes: design.writes }, { reads: [], writes: [] });
  assert.deepEqual([...design.files], [['ui/components/button/button.css', BUTTON]]);
});

test('a write lands on the stylesheet under ui/ (a space\'s too), and no other file or folder is made', async () => {
  const { design, style } = setup({ 'ui/components/button/button.css': BUTTON, 'ui/client/components/card/card.css': BUTTON });
  await style.execute(GOOD);
  assert.deepEqual([...design.files], [['ui/components/button/button.css', BUTTON.replace('blue', 'red')], ['ui/client/components/card/card.css', BUTTON]]);
  await style.execute({ ...GOOD, file: 'client/components/card/card.css', value: 'green' });
  assert.deepEqual([...design.files], [['ui/components/button/button.css', BUTTON.replace('blue', 'red')], ['ui/client/components/card/card.css', BUTTON.replace('blue', 'green')]]);
  assert.deepEqual([...design.folders], ['', 'ui', 'ui/components', 'ui/components/button', 'ui/client', 'ui/client/components', 'ui/client/components/card']);
});

test('a stylesheet in a folder that is not there is refused, and nothing is made', async () => {
  const { design, style } = setup();
  // the text of the rejection is the in-memory fake's
  await assert.rejects(() => style.execute({ ...GOOD, file: 'components/nope/nope.css' }), { message: "ENOENT: no such file or directory, open 'ui/components/nope/nope.css'" });
  assert.deepEqual([...design.files], [['ui/components/button/button.css', BUTTON]]);
  assert.deepEqual([...design.folders], ['', 'ui', 'ui/components', 'ui/components/button']);
});

test('a declaration of the rule takes the new value, trimmed, and the request is returned cleaned', async () => {
  const { design, style } = setup();
  assert.deepEqual(await style.execute({ ...GOOD, value: '  red ' }), { file: 'components/button/button.css', selector: '.ds-button', property: 'color', value: 'red' });
  assert.equal(design.files.get('ui/components/button/button.css'), '.ds-button {\n  color: red;\n  padding: 4px;\n}\n');
});

test('a new property is added after the last declaration of the rule', async () => {
  const { design, style } = setup();
  await style.execute({ ...GOOD, property: 'margin', value: '0' });
  assert.equal(design.files.get('ui/components/button/button.css'), '.ds-button {\n  color: blue;\n  padding: 4px;\n  margin: 0;\n}\n');
});

test('an empty value removes the declaration', async () => {
  const { design, style } = setup();
  assert.deepEqual(await style.execute({ ...GOOD, property: 'padding', value: undefined }), { file: 'components/button/button.css', selector: '.ds-button', property: 'padding', value: '' });
  assert.equal(design.files.get('ui/components/button/button.css'), '.ds-button {\n  color: blue;\n}\n');
});

test('a rule that is missing is added at the end of the stylesheet', async () => {
  const { design, style } = setup();
  await style.execute({ ...GOOD, selector: '.ds-link' });
  assert.equal(design.files.get('ui/components/button/button.css'), `${BUTTON}\n.ds-link {\n  color: red;\n}\n`);
});

test('a stylesheet written with CRLF keeps CRLF', async () => {
  const { design, style } = setup({ 'ui/components/button/button.css': '.ds-button {\r\n  color: blue;\r\n}\r\n' });
  await style.execute({ ...GOOD, property: 'margin', value: '0' });
  assert.equal(design.files.get('ui/components/button/button.css'), '.ds-button {\r\n  color: blue;\r\n  margin: 0;\r\n}\r\n');
});

test('a missing stylesheet in a folder that exists is written from nothing; an empty value on a missing one makes nothing', async () => {
  const { design, style } = setup({});
  await design.makeFolder('ui/client/pages/home');
  await style.execute({ file: 'client/pages/home/page.css', selector: '.home', property: 'gap', value: '8px' });
  assert.equal(design.files.get('ui/client/pages/home/page.css'), '\n.home {\n  gap: 8px;\n}\n');
  await design.makeFolder('ui/styles');
  assert.deepEqual(await style.execute({ file: 'styles/base.css', selector: '.home', property: 'gap', value: '' }), { file: 'styles/base.css', selector: '.home', property: 'gap', value: '' });
  assert.deepEqual([...design.files.keys()], ['ui/client/pages/home/page.css']);
  assert.deepEqual([...design.folders], ['', 'ui', 'ui/client', 'ui/client/pages', 'ui/client/pages/home', 'ui/styles']);
});

const PATH = 'ui/components/button/button.css';

// the refusal, then: nothing written, and the file as it was
async function refusedUntouched(content: string | Uint8Array, request: typeof GOOD, ...refusal: [string, string, Record<string, unknown>?]) {
  const { design, style } = setup({ [PATH]: content });
  await refusedLater(() => style.execute(request), ...refusal);
  assert.deepEqual(design.writes, []);
  assert.deepEqual([...design.files], [[PATH, content]]);
}

test('a damaged stylesheet is refused with its path, and nothing is written', async () => {
  await refusedUntouched('.ds-button {\n  color: blue;\n', GOOD, 'css-unreadable', `${PATH} cannot be edited safely: a brace is not closed (line 1). Correct the file first`, { path: PATH, problem: 'block', line: 1 });
});

test('a stylesheet that is not UTF-8 is not rewritten', async () => {
  await refusedUntouched(new Uint8Array(Buffer.from(`${BUTTON}/* é */\n`, 'latin1')), GOOD, 'file-not-utf8', `${PATH} is not UTF-8 text: save it as UTF-8 first`, { path: PATH });
});

test('a value that is not closed is refused before anything is read', async () => {
  const { design, style } = setup();
  for (const value of ['calc(1px', "'"]) await refusedLater(() => style.execute({ ...GOOD, value }), 'style-value', `Not an acceptable value: ${value}`, { value });
  assert.deepEqual({ reads: design.reads, writes: design.writes }, { reads: [], writes: [] });
});
