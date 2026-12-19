// Pure rules of the themes of the design (tokens/tokens.css, tokens/themes/<id>.css): which names, ids and values are
// acceptable, how the declarations of a stylesheet are read, how a token is set or removed in the text of a stylesheet, how a
// new theme's stylesheet is written. No I/O (themes-store.mjs reads and writes the files).
import { DesignError } from './errors.mjs';
import { CSS_VALUE } from './css.mjs';
import { unknownSpaceError } from './spaces-config.mjs';
import { newlineOf } from './tree.mjs';

const ID = /^[a-z][a-z0-9-]{0,40}$/;
const NAME = /^--[\w-]+$/;

/** Every "--name: value;" of a stylesheet, in order (the base: only the :root block). */
export function declarations(text) {
  return [...text.matchAll(/^\s*(--[\w-]+)\s*:\s*([^;]+);/gm)].map((match) => ({ name: match[1], value: match[2].trim() }));
}

/** An error unless the token name is `--name`. */
export function checkName(name) {
  if (!NAME.test(name ?? '')) throw new DesignError('token-name', `Not a token name: ${name}`, { name });
}

/** The value trimmed, or an error. An empty value is allowed when `allowEmpty` (it removes a space's own value). */
export function checkValue(value, allowEmpty = false) {
  const clean = String(value ?? '').trim();
  if (allowEmpty && !clean) return clean;
  if (!CSS_VALUE.test(clean)) throw new DesignError('token-value', `Not an acceptable value: ${value}`, { value });
  return clean;
}

export function checkThemeId(id) {
  if (!ID.test(id ?? '')) throw new DesignError('theme-id', 'A theme id is lowercase letters, digits and dashes');
}

/** An error unless the theme is the base or one listed in the config. */
export function knownTheme(config, theme) {
  if (theme !== 'base' && !(config.themes ?? []).some((item) => item.id === theme)) throw new DesignError('theme-unknown', `No theme ${theme}`, { theme });
}

/** An error when a new theme id is the base or already listed. */
export function checkNewTheme(config, id) {
  if (id === 'base' || (config.themes ?? []).some((item) => item.id === id)) throw new DesignError('theme-exists', `The theme ${id} exists`, { id });
}

/** An error unless the space is listed in the config. */
export function checkListedSpace(config, space) {
  if (!(config.spaces ?? []).some((item) => item.id === space)) throw unknownSpaceError(space);
}

/**
 * The stylesheet text with the token set in the shared space (the base needs the token to exist already).
 * @param {unknown} value the value as asked: 0.1.x trimmed it where it wrote it, so a non-string is a TypeError exactly there
 */
export function setSharedToken(text, theme, name, value) {
  const newline = newlineOf(text);
  const line = new RegExp(`^(\\s*${name}\\s*:\\s*)[^;]+;`, 'm');
  if (line.test(text)) return text.replace(line, `$1${value.trim()};`);
  if (theme === 'base') throw new DesignError('token-missing', `No token ${name} in tokens.css: add it there first`, { name });
  return text.replace(/\}\s*$/, `  ${name}: ${value.trim()};${newline}}${newline}`);
}

/** An error unless a token of the chain (the shared tokens or a space above) has the name. */
export function checkTokenInChain(texts, name, space) {
  if (!texts.some((text) => declarations(text).some((token) => token.name === name))) {
    throw new DesignError('token-not-in-chain', `No token ${name} in the tokens of ${space}: add it in a tokens.css first`, { name, space });
  }
}

/** The stylesheet a space starts with, before its first value. */
export function newSpaceSheet(space, theme) {
  const selector = theme === 'base' ? ':root' : `:root[data-theme='${theme}']`;
  return `/* The values of the space ${space}${theme === 'base' ? '' : ` in the theme ${theme}`}: they replace the inherited ones. Edited on the themes page. */\n${selector} {\n}\n`;
}

/** The text of a space's stylesheet with its own value of a token set, or removed when the value is empty. */
export function setSpaceToken(text, name, value) {
  const newline = '\n';
  const line = new RegExp(`^\\s*${name}\\s*:\\s*[^;]+;\\r?\\n?`, 'm');
  if (!value) return text.replace(line, '');
  if (line.test(text)) return text.replace(new RegExp(`^(\\s*${name}\\s*:\\s*)[^;]+;`, 'm'), `$1${value};`);
  return text.replace(/\}\s*$/, `  ${name}: ${value};${newline}}${newline}`);
}

/**
 * Lists a new theme in the config (its title cut to 60 characters) and returns it as the request gave it: the returned title
 * is not cut (0.1.x answered `title || id` as asked).
 * @returns {{ id: string, title: string }}
 */
export function addTheme(config, id, title) {
  config.themes = [...(config.themes ?? []), { id, title: String(title || id).slice(0, 60) }];
  return { id, title: title || id };
}

/** The stylesheet of a new theme: a copy of every token value of the base, with the values of `from` when it is another theme. */
export function newThemeSheet(id, title, from, baseText, sourceText) {
  const base = declarations(baseText);
  const source = from === 'base' ? [] : declarations(sourceText);
  const values = new Map([...base, ...source].map((token) => [token.name, token.value]));
  const body = [...values].map(([name, value]) => `  ${name}: ${value};`).join('\n');
  return `/* Theme "${String(title || id).replace(/\*\//g, '')}", copied from ${from}. Edited on the themes page (/themes/). */\n:root[data-theme='${id}'] {\n${body}\n}\n`;
}
