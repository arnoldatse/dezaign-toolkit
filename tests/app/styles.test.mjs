// The use case of the style edits, on the in-memory design (behavior of the styles store of 0.1.x, its known path bug included).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SetStyleDeclarationUseCase } from '../../dist/toolkit/tools/app/styles/use-cases.mjs';
import { MemoryDesignFiles } from './helpers/memory-design-files.mjs';
import { refusedLater } from './helpers/refused.mjs';

const BUTTON = '.ds-button {\n  color: blue;\n  padding: 4px;\n}\n';
// 0.1.x builds the path 'ui' + file: the files below are where it reads and writes (a design never has them: the known bug)
const setup = (files = { 'uicomponents/button/button.css': BUTTON }) => {
  const design = new MemoryDesignFiles(files);
  return { design, style: new SetStyleDeclarationUseCase({ files: design }) };
};
const GOOD = { file: 'components/button/button.css', selector: '.ds-button', property: 'color', value: 'red' };

test('a request that is not valid is refused with the text of the problem, before anything is read or written', async () => {
  const { design, style } = setup({ 'uicomponents/button/button.css': BUTTON });
  await refusedLater(() => style.execute({ ...GOOD, file: '../x.css' }), 'style-file', 'Not an editable stylesheet: ../x.css', { file: '../x.css' });
  await refusedLater(() => style.execute({ ...GOOD, file: undefined }), 'style-file', 'Not an editable stylesheet: undefined', { file: undefined });
  await refusedLater(() => style.execute({ ...GOOD, selector: 'div' }), 'style-selector', 'Only a single class selector can be edited: div', { selector: 'div' });
  await refusedLater(() => style.execute({ ...GOOD, property: 'Color' }), 'style-property', 'Not a CSS property: Color', { property: 'Color' });
  await refusedLater(() => style.execute({ ...GOOD, value: 'a;b' }), 'style-value', 'Not an acceptable value: a;b', { value: 'a;b' });
  assert.deepEqual({ reads: design.reads, writes: design.writes }, { reads: [], writes: [] });
  assert.deepEqual([...design.files], [['uicomponents/button/button.css', BUTTON]]);
});

test('KNOWN BUG: a valid change on the real stylesheet (ui/components/…) fails on the path without separator (uicomponents/…); the error text is the DesignFiles fake\'s', async () => {
  const { design, style } = setup({ 'ui/components/button/button.css': BUTTON });
  // the text of the rejection is the in-memory fake's (it mirrors node's ENOENT); the contract suite of unit 3a pins the adapter's
  await assert.rejects(() => style.execute(GOOD), { message: "ENOENT: no such file or directory, open 'uicomponents/button/button.css'" });
  assert.deepEqual([...design.files], [['ui/components/button/button.css', BUTTON]]);
});

test('a declaration of the rule takes the new value, trimmed, and the request is returned cleaned', async () => {
  const { design, style } = setup();
  assert.deepEqual(await style.execute({ ...GOOD, value: '  red ' }), { file: 'components/button/button.css', selector: '.ds-button', property: 'color', value: 'red' });
  assert.equal(design.files.get('uicomponents/button/button.css'), '.ds-button {\n  color: red;\n  padding: 4px;\n}\n');
});

test('a new property is added after the last declaration of the rule', async () => {
  const { design, style } = setup();
  await style.execute({ ...GOOD, property: 'margin', value: '0' });
  assert.equal(design.files.get('uicomponents/button/button.css'), '.ds-button {\n  color: blue;\n  padding: 4px;\n  margin: 0;\n}\n');
});

test('an empty value removes the declaration', async () => {
  const { design, style } = setup();
  assert.deepEqual(await style.execute({ ...GOOD, property: 'padding', value: undefined }), { file: 'components/button/button.css', selector: '.ds-button', property: 'padding', value: '' });
  assert.equal(design.files.get('uicomponents/button/button.css'), '.ds-button {\n  color: blue;\n}\n');
});

test('a rule that is missing is added at the end of the stylesheet', async () => {
  const { design, style } = setup();
  await style.execute({ ...GOOD, selector: '.ds-link' });
  assert.equal(design.files.get('uicomponents/button/button.css'), `${BUTTON}\n.ds-link {\n  color: red;\n}\n`);
});

test('a stylesheet written with CRLF keeps CRLF', async () => {
  const { design, style } = setup({ 'uicomponents/button/button.css': '.ds-button {\r\n  color: blue;\r\n}\r\n' });
  await style.execute({ ...GOOD, property: 'margin', value: '0' });
  assert.equal(design.files.get('uicomponents/button/button.css'), '.ds-button {\r\n  color: blue;\r\n  margin: 0;\r\n}\r\n');
});

test('a missing stylesheet in a folder that exists is written from nothing; an empty value on it writes it empty', async () => {
  const { design, style } = setup({});
  await design.makeFolder('uiclient/pages/home');
  await style.execute({ file: 'client/pages/home/page.css', selector: '.home', property: 'gap', value: '8px' });
  assert.equal(design.files.get('uiclient/pages/home/page.css'), '\n.home {\n  gap: 8px;\n}\n');
  await design.makeFolder('uistyles');
  await style.execute({ file: 'styles/base.css', selector: '.home', property: 'gap', value: '' });
  assert.equal(design.files.get('uistyles/base.css'), '');
});
