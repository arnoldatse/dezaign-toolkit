// Writes one CSS declaration into a stylesheet of the design (the Edit mode of lib/editor.js, through serve.mjs).
// The change goes where the element is styled: its rule in the component's stylesheet, the page's page.css or base.css,
// so every use of the class gets it. Only top-level rules are edited (a rule inside @media is left to an agent).
import { readFile, writeFile } from 'node:fs/promises';
import { CONTENT, UI } from './paths.mjs';
import { join, normalize } from 'node:path';
import { checkDeclaration, editRule } from './core/styles.mjs';
import { legacy } from './legacy-error.mjs';

export { editRule };

const ROOT = UI; // the UI design's own files
const CONFIG = join(CONTENT, 'design.json');

export async function setDeclaration(request) {
  const { file, selector, property, value: clean } = legacy(() => checkDeclaration(request));
  const path = normalize(ROOT + file); // FILE allows only names under (a space's) pages/, components/ and styles/ (no ..)
  const text = await readFile(path, 'utf8').catch(() => '');
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  await writeFile(path, editRule(text, selector, property, clean, newline), 'utf8');
  return { file, selector, property, value: clean };
}
