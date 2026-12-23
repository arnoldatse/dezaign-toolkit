// Pure rules of the themes of the design (tokens/tokens.css, tokens/themes/<id>.css): which names, ids and values are
// acceptable, how the declarations of a stylesheet are read, how a token is set or removed in the text of a stylesheet, how a
// new theme's stylesheet is written. No I/O (app/themes reads and writes the files).
import { DesignError } from './errors.mjs';
import { isCssValue } from './css.mjs';
import { checkEnded, declarationsOf, preludeOf, rulesIn, rulesWithin, selectorsOf } from './css-reader.mjs';
import { appendRule, removeDeclarations, setDeclaration } from './css-writer.mjs';
import { unknownSpaceError } from './spaces-config.mjs';
import type { CssRule, CssSheet } from './css-reader.mjs';
import type { DesignConfig } from '../../lib/core/design-config.js';

const ID = /^[a-z][a-z0-9-]{0,40}$/;
const NAME = /^--[\w-]+$/;

/** The theme of tokens/tokens.css; the others have their own file. */
export const BASE_THEME = 'base';

/** A stylesheet of tokens, with the theme it is for ('base' or an id). */
export interface ThemeSheet extends CssSheet {
  theme: string;
}

// `:root`, `html`, or `[data-theme=…]` alone or after one of them, the id quoted or not
const THEME_SELECTOR = /^(?::root|html)?\[[ \t\r\n\f]*data-theme[ \t\r\n\f]*=[ \t\r\n\f]*(?:'([^']*)'|"([^"]*)"|([\w-]+))[ \t\r\n\f]*\]$/;

const selectorOf = (theme: string) => (theme === BASE_THEME ? ':root' : `:root[data-theme='${theme}']`);

// whether a selector is the one of the theme's own values; the id is compared as a text, never made into a pattern
function isThemeSelector(selector: string, theme: string) {
  if (theme === BASE_THEME) return selector === ':root' || selector === 'html';
  const match = THEME_SELECTOR.exec(selector);
  return match !== null && (match[1] ?? match[2] ?? match[3]) === theme;
}

const isStyleRule = (sheet: ThemeSheet, rule: CssRule) => !preludeOf(sheet, rule).startsWith('@');

const isLayer = (sheet: ThemeSheet, rule: CssRule) => /^@layer(?![\w-])/i.test(preludeOf(sheet, rule));

// the top-level rules that are not at-rules
function topRules(sheet: ThemeSheet) {
  return rulesIn(sheet).filter((rule) => isStyleRule(sheet, rule));
}

// the style rules inside `@layer` blocks, nested ones too, in the order of the file (a loop: no recursion on a file)
function layeredRules(sheet: ThemeSheet) {
  const layers = rulesIn(sheet).filter((rule) => isLayer(sheet, rule));
  const found: CssRule[] = [];
  // the list grows while it is walked: a nested layer is read in its turn
  for (const layer of layers) {
    for (const rule of rulesWithin(sheet, layer)) {
      if (isLayer(sheet, rule)) layers.push(rule);
      else if (isStyleRule(sheet, rule)) found.push(rule);
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

// whether the selector list of a rule holds the selector of the theme
const isOwn = (sheet: ThemeSheet) => (rule: CssRule) => selectorsOf(preludeOf(sheet, rule)).some((selector) => isThemeSelector(selector, sheet.theme));

// Where the existing tokens of a theme are: its own rules, those in `@layer` first so that an unlayered one wins, as in the
// browser; or every top-level style rule when it has none (as 0.1.x found them).
function tokenRules(sheet: ThemeSheet) {
  const own = [...layeredRules(sheet), ...topRules(sheet)].filter(isOwn(sheet));
  return own.length ? own : topRules(sheet);
}

// the last rule that declares the token
function ruleHolding(sheet: ThemeSheet, name: string) {
  const holds = (rule: CssRule) => declarationsOf(sheet, rule).some((declaration) => declaration.name === name);
  return tokenRules(sheet).findLast(holds);
}

// a token no rule holds goes into the theme's own top-level rule, never into another one
function addToken(sheet: ThemeSheet, name: string, value: string) {
  const rule = topRules(sheet).filter(isOwn(sheet)).at(-1);
  return rule ? setDeclaration(sheet, rule, name, value) : appendRule(sheet, selectorOf(sheet.theme), name, value);
}

// the declarations of the tokens of a stylesheet (where `tokenRules` looks for them)
function tokensIn(sheet: ThemeSheet) {
  return tokenRules(sheet)
    .flatMap((rule) => declarationsOf(sheet, rule))
    .filter((declaration) => NAME.test(declaration.name));
}

/** Every token of a stylesheet: those of the theme's own rules (`@layer` first), or of every style rule when it has none. */
export function declarations(sheet: ThemeSheet) {
  // no trim: the positions leave the spaces out, and an escaped space is part of the value
  return tokensIn(sheet).map(({ name, item }) => ({ name, value: sheet.text.slice(item.valueStart, item.end) }));
}

// the tokens whose values are about to be written elsewhere
function copiedTokens(sheet: ThemeSheet) {
  for (const { item } of tokensIn(sheet)) checkEnded(sheet, item);
  return declarations(sheet);
}

/** An error unless the token name is `--name`. */
export function checkName(name: unknown) {
  // the type first: the pattern reads an array of one text as this text, and the names are then compared as texts
  if (typeof name !== 'string' || !NAME.test(name)) throw new DesignError('token-name', `Not a token name: ${name}`, { name });
}

/** The value trimmed, or an error. An empty value is allowed when `allowEmpty` (it removes a space's own value). */
export function checkValue(value: unknown, allowEmpty = false) {
  const clean = String(value ?? '').trim();
  if (allowEmpty && !clean) return clean;
  if (!isCssValue(clean)) throw new DesignError('token-value', `Not an acceptable value: ${value}`, { value });
  return clean;
}

export function checkThemeId(id: unknown) {
  // `as`: the pattern reads the value as a text, it does not prove it is one (an array of one text passes, as in 0.1.x)
  if (!ID.test((id as string | undefined) ?? '')) throw new DesignError('theme-id', 'A theme id is lowercase letters, digits and dashes');
}

/** An error unless the theme is the base or one listed in the config. */
export function knownTheme(config: Pick<DesignConfig, 'themes'>, theme: unknown) {
  if (theme !== BASE_THEME && !(config.themes ?? []).some((item) => item.id === theme)) throw new DesignError('theme-unknown', `No theme ${theme}`, { theme });
}

/** An error when a new theme id is the base or already listed. */
export function checkNewTheme(config: Pick<DesignConfig, 'themes'>, id: unknown) {
  if (id === BASE_THEME || (config.themes ?? []).some((item) => item.id === id)) throw new DesignError('theme-exists', `The theme ${id} exists`, { id });
}

/** The error of a new theme whose stylesheet is there though design.json does not list it: it is never written over. */
export const themeFileExistsError = (id: string, path: string) =>
  new DesignError('theme-file-exists', `The file ${path} exists and design.json does not list its theme: list it there, rename the file or delete it`, { id, path });

/** An error unless the space is listed in the config. */
export function checkListedSpace(config: Pick<DesignConfig, 'spaces'>, space: string) {
  if (!(config.spaces ?? []).some((item) => item.id === space)) throw unknownSpaceError(space);
}

/**
 * The stylesheet text with the token set in the shared space (the base needs the token to exist already).
 * @param value the value as asked: 0.1.x trimmed it where it wrote it, so a non-string is a TypeError exactly there
 */
export function setSharedToken(sheet: ThemeSheet, name: string, value: unknown) {
  const rule = ruleHolding(sheet, name);
  // `as`: see `value` above
  if (rule) return setDeclaration(sheet, rule, name, (value as string).trim());
  if (sheet.theme === BASE_THEME) throw new DesignError('token-missing', `No token ${name} in the :root rule of tokens.css: add it or move it there first`, { name });
  return addToken(sheet, name, (value as string).trim());
}

/** An error unless a token of the chain (the shared tokens or a space above) has the name; every sheet is read. */
export function checkTokenInChain(sheets: ThemeSheet[], name: string, space: string) {
  if (!sheets.flatMap(declarations).some((token) => token.name === name)) {
    throw new DesignError('token-not-in-chain', `No token ${name} in the :root rules of the tokens of ${space}: add it or move it to the :root rule of a tokens.css first`, { name, space });
  }
}

/** The stylesheet a space starts with, before its first value. */
export function newSpaceSheet(space: string, theme: string) {
  return `/* The values of the space ${space}${theme === BASE_THEME ? '' : ` in the theme ${theme}`}: they replace the inherited ones. Edited on the themes page. */\n${selectorOf(theme)} {\n}\n`;
}

/** The text of a space's stylesheet with its own value of a token set, or removed when the value is empty. */
export function setSpaceToken(sheet: ThemeSheet, name: string, value: string) {
  if (!value) return removeDeclarations(sheet, tokenRules(sheet), name);
  const rule = ruleHolding(sheet, name);
  return rule ? setDeclaration(sheet, rule, name, value) : addToken(sheet, name, value);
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

/** The stylesheet of a new theme: a copy of every token value of the base, with the values of `source` when it is another theme. */
export function newThemeSheet(id: string, title: unknown, base: ThemeSheet, source: ThemeSheet = base) {
  const tokens = [...copiedTokens(base), ...(source === base ? [] : copiedTokens(source))];
  const values = new Map(tokens.map((token) => [token.name, token.value]));
  // the new file is LF
  const body = [...values].map(([name, value]) => `  ${name}: ${value.replace(/\r\n/g, '\n')};`).join('\n');
  // whole runs of `*/`: removing one cannot make another
  const heading = String(title || id).replace(/\*+\/+/g, '');
  return `/* Theme "${heading}", copied from ${source.theme}. Edited on the themes page (/themes/). */\n${selectorOf(id)} {\n${body}\n}\n`;
}
