// The parts of lib/runtime.ts: the texts of a page of a design, its theme and state, its stylesheets, and its links. They are one
// module so that each page, board previews included, asks the server for one file (plan DT-19b, load rule).
// Loaded by every page, screenshots included: it imports nothing a page does not already load.
// The `!`: body data-state is set by setPageState (a page that declares no state has none, which no list holds); a data-*
// attribute or an href read is the one of the selector just matched.
import { attributePairs, declaredStates, fillText, isAppliedTheme, levelStyles, pluralKey, showInState, shownState, shownTheme } from '../../../core/page-state.js';
import { dirOf } from '../../../core/spaces.js';
import type { LevelSheets } from '../../../core/page-state.js';
import type { DesignConfig } from '../../../core/design-config.js';

// -- the texts

export type Texts = Record<string, string>;

/** A space of the page's chain, as far as its texts go. */
export interface LevelTexts {
  id: string;
  files: { i18n: readonly string[] };
}

// the shared texts, then each space's: a key of a lower space wins
export async function loadDictionary(code: string, levels: readonly LevelTexts[]): Promise<Texts> {
  const own = (url: string): Promise<Texts> => fetch(url).then((response) => (response.ok ? response.json() : {}), () => ({}));
  const dictionaries = await Promise.all([own(`/i18n/${code}.json`), ...levels.filter((level) => level.files.i18n.includes(code)).map((level) => own(`/${dirOf(level.id)}i18n/${code}.json`))]);
  return Object.assign({}, ...dictionaries);
}

// a key every object has ("constructor") is not a text of a dictionary that does not give it
const textOf = (texts: Texts, key: string) => (Object.hasOwn(texts, key) ? texts[key] : undefined);

/** The text of a key in the language, else in the default one, else the key between ⟦ ⟧. */
export function textFrom(dictionary: Texts, fallback: Texts, key: string, args: object) {
  const text = textOf(dictionary, key) ?? textOf(fallback, key);
  if (text === undefined) {
    console.warn(`[design] missing text key: ${key}`);
    return `⟦${key}⟧`;
  }
  return fillText(text, args);
}

// -- the theme and the state

/**
 * Sets the theme, the state and the screenshot and embed marks of the page. The theme shown is the one previewed in this
 * browser, else the theme of the application (design.json "theme"). The screenshots always use the theme of the application.
 */
export function setPageState(config: Pick<DesignConfig, 'theme' | 'themes'>, params: URLSearchParams) {
  // the key is that of details/storage/browser-preferences.ts, written here too: this module loads on every page of a design,
  // screenshots included, and adds no module to them (ADR-0001, amendment DT-19b)
  const chosenTheme = shownTheme(params.get('shot') === '1' ? null : params.get('theme') ?? localStorage.getItem('design.theme'), config.theme);
  if (isAppliedTheme(chosenTheme, config.themes ?? [])) document.documentElement.dataset.theme = chosenTheme;
  // The state asked, else "default", else the page's first state (a dialog page may have no "default")
  const states = declaredStates(document.body.dataset.states);
  document.body.dataset.state = shownState(params.get('state'), states);
  if (params.get('shot') === '1') document.body.dataset.shot = 'true';
  if (params.get('embed') === '1') document.documentElement.dataset.embed = 'true';
  return { states, chosenTheme };
}

// data-show-in="empty error": shown only in those states (see the page spec for the states).
export function applyStates(root: ParentNode) {
  showInState(root.querySelectorAll?.<HTMLElement>('[data-show-in]') ?? [], document.body.dataset.state!);
}

// Embed mode (an overlay over another page): only the dialog that the state shows stays in the page.
export function keepOnlyDialogs() {
  if (!document.documentElement.dataset.embed) return;
  // Every dialog of the page stays (a click can lead to another state); the state decides which one shows.
  const hosts = new Set([...document.querySelectorAll('.dialog-backdrop')].map((element) => element.closest('[data-show-in]') ?? element));
  document.body.replaceChildren(...hosts);
}

// -- the stylesheets: the shared themes, then those of each space of the chain

/** Links them; gives one promise per stylesheet of a space, kept once it is loaded or has failed. */
export function linkStyles(levels: readonly LevelSheets[], themes: readonly { id: string }[]): Promise<unknown>[] {
  // Themes (/themes/): every theme stylesheet is loaded
  for (const theme of themes) document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="/tokens/themes/${theme.id}.css">`);
  const loading: Promise<unknown>[] = [];
  const linkStyle = (href: string, after?: Element | null) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    loading.push(new Promise((done) => {
      link.addEventListener('load', done, { once: true });
      link.addEventListener('error', done, { once: true });
    }));
    if (after) after.after(link);
    else document.head.append(link);
    return link;
  };
  // each space's tokens, components' styles and styles go right after the shared ones, before the page's own stylesheet;
  // its themes after the shared themes
  let anchor = document.querySelector('link[href="/styles/base.css"]') ?? document.querySelector('link[href="/tokens/tokens.css"]');
  for (const level of levels) {
    const sheets = levelStyles(level, themes);
    for (const href of sheets.styles) anchor = linkStyle(href, anchor);
    for (const href of sheets.themes) linkStyle(href);
  }
  return loading;
}

// -- the texts and the links, written in the language of the page

// data-i18n="key", data-i18n-args='{"count":3}' (a "count" picks key.one / key.other),
// data-i18n-attr="aria-label:key; placeholder:other.key"
export function translate(root: ParentNode, t: (key: string, args?: object) => string, pluralRules: Intl.PluralRules) {
  root.querySelectorAll?.<HTMLElement>('[data-i18n]').forEach((element) => {
    const args: Record<string, unknown> = JSON.parse(element.dataset.i18nArgs ?? '{}'); // parsed, not checked
    element.textContent = t(pluralKey(element.dataset.i18n!, args, pluralRules), args);
  });
  root.querySelectorAll?.<HTMLElement>('[data-i18n-attr]').forEach((element) => {
    attributePairs(element.dataset.i18nAttr!).forEach(([attribute, key]) => {
      if (attribute && key) element.setAttribute(attribute, t(key));
    });
  });
}

// Internal links keep the chosen language; the state goes back to default on another page.
export function keepLanguageInLinks(root: ParentNode, language: string) {
  root.querySelectorAll?.('a[href^="/"]').forEach((link) => {
    const url = new URL(link.getAttribute('href')!, location.origin);
    url.searchParams.set('lang', language);
    link.setAttribute('href', url.pathname + url.search + url.hash);
  });
}
