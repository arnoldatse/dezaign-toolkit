// Themes of the design (the themes page /themes/, through serve.mjs).
// The base theme is tokens/tokens.css. Another theme is tokens/themes/<id>.css: ":root[data-theme='<id>'] { --token: value; … }",
// a copy of the token values it was made from, edited freely. design.json lists the themes ("themes": [{ id, title }]) and
// names the theme of the application ("theme": "<id>", "base" when absent): the one a development session implements.
// A space (lib/core/spaces.js) gives its own values to tokens of the chain above it, and adds tokens: its tokens/tokens.css
// (":root { … }") and tokens/themes/<id>.css (":root[data-theme='<id>'] { … }"), made at its first value.
//   setToken({ theme, name, value, space })   an empty value in a space removes its own value (the inherited one shows again)
// The rules are in core/themes.mjs.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { CONTENT, UI } from './paths.mjs';
import { dirname, join } from 'node:path';
import { chainOf, checkSpaceId, dirOf } from '../lib/core/spaces.js';
import * as core from './core/themes.mjs';
import { legacy } from './legacy-error.mjs';

export { declarations } from './core/themes.mjs';

const ROOT = UI; // the UI design's own files
const CONFIG = join(CONTENT, 'design.json');

const fileOf = (theme, space = '') => (theme === 'base' ? `${ROOT}${dirOf(space)}tokens/tokens.css` : `${ROOT}${dirOf(space)}tokens/themes/${theme}.css`);
const readConfig = async () => JSON.parse(await readFile(CONFIG, 'utf8'));
async function writeConfig(config) {
  const text = await readFile(CONFIG, 'utf8');
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  await writeFile(CONFIG, `${JSON.stringify(config, null, 2).replace(/\n/g, newline)}${newline}`, 'utf8');
}

export async function setToken({ theme = 'base', name, value, space = '' }) {
  legacy(() => core.checkName(name));
  if (space) return setSpaceToken({ theme, name, value, space: checkSpaceId(space) });
  const clean = legacy(() => core.checkValue(value));
  const config = await readConfig();
  legacy(() => core.knownTheme(config, theme));
  const file = fileOf(theme);
  const text = await readFile(file, 'utf8');
  await writeFile(file, legacy(() => core.setSharedToken(text, theme, name, value)), 'utf8');
  return { theme, name, value: clean };
}

async function setSpaceToken({ theme, name, value, space }) {
  const config = await readConfig();
  legacy(() => core.knownTheme(config, theme));
  legacy(() => core.checkListedSpace(config, space));
  const clean = legacy(() => core.checkValue(value, true));
  // a token of the chain (the shared tokens or a space above): a space gives it its own value
  const chain = await Promise.all(chainOf(space).map((level) => readFile(fileOf('base', level), 'utf8').catch(() => '')));
  legacy(() => core.checkTokenInChain(chain, name, space));
  const file = fileOf(theme, space);
  const text = await readFile(file, 'utf8').catch(() => core.newSpaceSheet(space, theme));
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, core.setSpaceToken(text, name, clean), 'utf8');
  return { theme, name, value: clean, space };
}

// A new theme: a copy of every token value of the base, with the values of `from` when it is another theme
export async function createTheme({ id, title, from = 'base' }) {
  legacy(() => core.checkThemeId(id));
  const config = await readConfig();
  legacy(() => core.checkNewTheme(config, id));
  legacy(() => core.knownTheme(config, from));
  const baseText = await readFile(fileOf('base'), 'utf8');
  const sourceText = from === 'base' ? '' : await readFile(fileOf(from), 'utf8');
  await mkdir(`${ROOT}tokens/themes`, { recursive: true });
  await writeFile(fileOf(id), core.newThemeSheet(id, title, from, baseText, sourceText), 'utf8');
  config.themes = [...(config.themes ?? []), { id, title: String(title || id).slice(0, 60) }];
  await writeConfig(config);
  return { id, title: title || id };
}

// The theme of the application: the one a development session implements
export async function setApplicationTheme({ id }) {
  const config = await readConfig();
  legacy(() => core.knownTheme(config, id));
  config.theme = id;
  await writeConfig(config);
  return { theme: id };
}
