// Pure rules of the themes of the design (tokens/tokens.css, tokens/themes/<id>.css): which names, ids and values are
// acceptable, how the declarations of a stylesheet are read, how a token is set or removed in the text of a stylesheet, how a
// new theme's stylesheet is written. No I/O (app/themes reads and writes the files).
import { DesignError } from './errors.mjs';
import { CSS_VALUE } from './css.mjs';
import { unknownSpaceError } from './spaces-config.mjs';
import { newlineOf } from './tree.mjs';
import type { DesignConfig } from '../../lib/core/design-config.js';

const ID = /^[a-z][a-z0-9-]{0,40}$/;
const NAME = /^--[\w-]+$/;

// the "--name: value;" line of a token, its start (up to the value) captured
const tokenLine = (name: string) => new RegExp(`^(\\s*${name}\\s*:\\s*)[^;]+;`, 'm');

// A value comes from a request: it is inserted by a replacer function, so that a `$` in it is written as typed.
const changeToken = (text: string, name: string, value: string) => text.replace(tokenLine(name), (_line, start: string) => `${start}${value};`);

const appendToken = (text: string, name: string, value: string, newline: string) => text.replace(/\}\s*$/, () => `  ${name}: ${value};${newline}}${newline}`);

/** Every "--name: value;" of a stylesheet, in order (the base: only the :root block). */
export function declarations(text: string) {
  // `!`: the pattern has both groups
  return [...text.matchAll(/^\s*(--[\w-]+)\s*:\s*([^;]+);/gm)].map((match) => ({ name: match[1]!, value: match[2]!.trim() }));
}

/** An error unless the token name is `--name`. */
export function checkName(name: unknown) {
  // `as`: the pattern reads the value as a text, it does not prove it is one (an array of one text passes too, as in 0.1.x)
  if (!NAME.test((name as string | undefined) ?? '')) throw new DesignError('token-name', `Not a token name: ${name}`, { name });
}

/** The value trimmed, or an error. An empty value is allowed when `allowEmpty` (it removes a space's own value). */
export function checkValue(value: unknown, allowEmpty = false) {
  const clean = String(value ?? '').trim();
  if (allowEmpty && !clean) return clean;
  if (!CSS_VALUE.test(clean)) throw new DesignError('token-value', `Not an acceptable value: ${value}`, { value });
  return clean;
}

export function checkThemeId(id: unknown) {
  // `as`: as in checkName (an array of one text passes too)
  if (!ID.test((id as string | undefined) ?? '')) throw new DesignError('theme-id', 'A theme id is lowercase letters, digits and dashes');
}

/** An error unless the theme is the base or one listed in the config. */
export function knownTheme(config: Pick<DesignConfig, 'themes'>, theme: unknown) {
  if (theme !== 'base' && !(config.themes ?? []).some((item) => item.id === theme)) throw new DesignError('theme-unknown', `No theme ${theme}`, { theme });
}

/** An error when a new theme id is the base or already listed. */
export function checkNewTheme(config: Pick<DesignConfig, 'themes'>, id: unknown) {
  if (id === 'base' || (config.themes ?? []).some((item) => item.id === id)) throw new DesignError('theme-exists', `The theme ${id} exists`, { id });
}

/** An error unless the space is listed in the config. */
export function checkListedSpace(config: Pick<DesignConfig, 'spaces'>, space: string) {
  if (!(config.spaces ?? []).some((item) => item.id === space)) throw unknownSpaceError(space);
}

/**
 * The stylesheet text with the token set in the shared space (the base needs the token to exist already).
 * @param value the value as asked: 0.1.x trimmed it where it wrote it, so a non-string is a TypeError exactly there
 */
export function setSharedToken(text: string, theme: string, name: string, value: unknown) {
  const newline = newlineOf(text);
  // `as`: see `value` above
  if (tokenLine(name).test(text)) return changeToken(text, name, (value as string).trim());
  if (theme === 'base') throw new DesignError('token-missing', `No token ${name} in tokens.css: add it there first`, { name });
  return appendToken(text, name, (value as string).trim(), newline);
}

/** An error unless a token of the chain (the shared tokens or a space above) has the name. */
export function checkTokenInChain(texts: string[], name: string, space: string) {
  if (!texts.some((text) => declarations(text).some((token) => token.name === name))) {
    throw new DesignError('token-not-in-chain', `No token ${name} in the tokens of ${space}: add it in a tokens.css first`, { name, space });
  }
}

/** The stylesheet a space starts with, before its first value. */
export function newSpaceSheet(space: string, theme: string) {
  const selector = theme === 'base' ? ':root' : `:root[data-theme='${theme}']`;
  return `/* The values of the space ${space}${theme === 'base' ? '' : ` in the theme ${theme}`}: they replace the inherited ones. Edited on the themes page. */\n${selector} {\n}\n`;
}

/** The text of a space's stylesheet with its own value of a token set, or removed when the value is empty. */
export function setSpaceToken(text: string, name: string, value: string) {
  const newline = '\n';
  // a removed value takes its line break with it
  if (!value) return text.replace(new RegExp(`^\\s*${name}\\s*:\\s*[^;]+;\\r?\\n?`, 'm'), '');
  if (tokenLine(name).test(text)) return changeToken(text, name, value);
  return appendToken(text, name, value, newline);
}

/** A new theme as the request gave it: its title is neither checked nor cut. */
export interface CreatedTheme {
  id: string;
  title: unknown;
}

/**
 * Lists a new theme in the config (its title cut to 60 characters) and returns it as the request gave it: the returned title
 * is the request's, neither checked nor cut (0.1.x answered `title || id` as asked).
 */
export function addTheme(config: Pick<DesignConfig, 'themes'>, id: string, title: unknown): CreatedTheme {
  config.themes = [...(config.themes ?? []), { id, title: String(title || id).slice(0, 60) }];
  return { id, title: title || id };
}

/** The stylesheet of a new theme: a copy of every token value of the base, with the values of `from` when it is another theme. */
export function newThemeSheet(id: string, title: unknown, from: string, baseText: string, sourceText: string) {
  const base = declarations(baseText);
  const source = from === 'base' ? [] : declarations(sourceText);
  const values = new Map([...base, ...source].map((token) => [token.name, token.value]));
  const body = [...values].map(([name, value]) => `  ${name}: ${value};`).join('\n');
  return `/* Theme "${String(title || id).replace(/\*\//g, '')}", copied from ${from}. Edited on the themes page (/themes/). */\n:root[data-theme='${id}'] {\n${body}\n}\n`;
}
