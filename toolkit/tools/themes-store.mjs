// Themes of the design (the themes page /themes/, through serve.mjs).
// The base theme is tokens/tokens.css. Another theme is tokens/themes/<id>.css: ":root[data-theme='<id>'] { --token: value; … }",
// a copy of the token values it was made from, edited freely. design.json lists the themes ("themes": [{ id, title }]) and
// names the theme of the application ("theme": "<id>", "base" when absent): the one a development session implements.
// A space (lib/spaces.js) gives its own values to tokens of the chain above it, and adds tokens: its tokens/tokens.css
// (":root { … }") and tokens/themes/<id>.css (":root[data-theme='<id>'] { … }"), made at its first value.
//   setToken({ theme, name, value, space })   an empty value in a space removes its own value (the inherited one shows again)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { CONTENT, UI } from './paths.mjs';
import { dirname, join } from 'node:path';
import { chainOf, checkSpaceId, dirOf } from '../lib/spaces.js';

const ROOT = UI; // the UI design's own files
const CONFIG = join(CONTENT, 'design.json');
const ID = /^[a-z][a-z0-9-]{0,40}$/;
const NAME = /^--[\w-]+$/;
const VALUE = /^[^;{}<>\\]{1,300}$/;

const fileOf = (theme, space = '') => (theme === 'base' ? `${ROOT}${dirOf(space)}tokens/tokens.css` : `${ROOT}${dirOf(space)}tokens/themes/${theme}.css`);
const readConfig = async () => JSON.parse(await readFile(CONFIG, 'utf8'));
async function writeConfig(config) {
  const text = await readFile(CONFIG, 'utf8');
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  await writeFile(CONFIG, `${JSON.stringify(config, null, 2).replace(/\n/g, newline)}${newline}`, 'utf8');
}

// Every "--name: value;" of a stylesheet, in order (the base: only the :root block)
export function declarations(text) {
  return [...text.matchAll(/^\s*(--[\w-]+)\s*:\s*([^;]+);/gm)].map((match) => ({ name: match[1], value: match[2].trim() }));
}

function knownTheme(config, theme) {
  if (theme !== 'base' && !(config.themes ?? []).some((item) => item.id === theme)) throw new Error(`No theme ${theme}`);
}

export async function setToken({ theme = 'base', name, value, space = '' }) {
  if (!NAME.test(name ?? '')) throw new Error(`Not a token name: ${name}`);
  if (space) return setSpaceToken({ theme, name, value, space: checkSpaceId(space) });
  if (!VALUE.test(String(value ?? '').trim())) throw new Error(`Not an acceptable value: ${value}`);
  knownTheme(await readConfig(), theme);
  const file = fileOf(theme);
  const text = await readFile(file, 'utf8');
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const line = new RegExp(`^(\\s*${name}\\s*:\\s*)[^;]+;`, 'm');
  let next;
  if (line.test(text)) next = text.replace(line, `$1${value.trim()};`);
  else if (theme === 'base') throw new Error(`No token ${name} in tokens.css: add it there first`);
  else next = text.replace(/\}\s*$/, `  ${name}: ${value.trim()};${newline}}${newline}`);
  await writeFile(file, next, 'utf8');
  return { theme, name, value: value.trim() };
}

async function setSpaceToken({ theme, name, value, space }) {
  const config = await readConfig();
  knownTheme(config, theme);
  if (!(config.spaces ?? []).some((item) => item.id === space)) throw new Error(`No space ${space}`);
  const clean = String(value ?? '').trim();
  if (clean && !VALUE.test(clean)) throw new Error(`Not an acceptable value: ${value}`);
  // a token of the chain (the shared tokens or a space above): a space gives it its own value
  const chain = await Promise.all(chainOf(space).map((level) => readFile(fileOf('base', level), 'utf8').catch(() => '')));
  if (!chain.some((text) => declarations(text).some((token) => token.name === name))) throw new Error(`No token ${name} in the tokens of ${space}: add it in a tokens.css first`);
  const file = fileOf(theme, space);
  const selector = theme === 'base' ? ':root' : `:root[data-theme='${theme}']`;
  const newline = '\n';
  let text = await readFile(file, 'utf8').catch(() => `/* The values of the space ${space}${theme === 'base' ? '' : ` in the theme ${theme}`}: they replace the inherited ones. Edited on the themes page. */${newline}${selector} {${newline}}${newline}`);
  const line = new RegExp(`^\\s*${name}\\s*:\\s*[^;]+;\\r?\\n?`, 'm');
  if (!clean) text = text.replace(line, '');
  else if (line.test(text)) text = text.replace(new RegExp(`^(\\s*${name}\\s*:\\s*)[^;]+;`, 'm'), `$1${clean};`);
  else text = text.replace(/\}\s*$/, `  ${name}: ${clean};${newline}}${newline}`);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text, 'utf8');
  return { theme, name, value: clean, space };
}

// A new theme: a copy of every token value of the base, with the values of `from` when it is another theme
export async function createTheme({ id, title, from = 'base' }) {
  if (!ID.test(id ?? '')) throw new Error('A theme id is lowercase letters, digits and dashes');
  const config = await readConfig();
  if (id === 'base' || (config.themes ?? []).some((item) => item.id === id)) throw new Error(`The theme ${id} exists`);
  knownTheme(config, from);
  const base = declarations(await readFile(fileOf('base'), 'utf8'));
  const source = from === 'base' ? [] : declarations(await readFile(fileOf(from), 'utf8'));
  const values = new Map([...base, ...source].map((token) => [token.name, token.value]));
  const body = [...values].map(([name, value]) => `  ${name}: ${value};`).join('\n');
  await mkdir(`${ROOT}tokens/themes`, { recursive: true });
  await writeFile(fileOf(id), `/* Theme "${String(title || id).replace(/\*\//g, '')}", copied from ${from}. Edited on the themes page (/themes/). */\n:root[data-theme='${id}'] {\n${body}\n}\n`, 'utf8');
  config.themes = [...(config.themes ?? []), { id, title: String(title || id).slice(0, 60) }];
  await writeConfig(config);
  return { id, title: title || id };
}

// The theme of the application: the one a development session implements
export async function setApplicationTheme({ id }) {
  const config = await readConfig();
  knownTheme(config, id);
  config.theme = id;
  await writeConfig(config);
  return { theme: id };
}
