// Design runtime: languages, states, links between pages, and the toolkit's floating toolbar (lib/toolbar.ts).
// Loaded by every page and component demo. No dependency. Not part of any application:
// a development session reads the markup, the CSS and the page spec, never this file.
// The `!`: a data-* attribute or an href read is the one of the selector just matched; includes() answers false for a value
// that is not there, so a language it accepts is one; body data-state is set above (a page that declares no state has none,
// which no list holds).

import { chainOf, dirOf, spaceOfPath } from './core/spaces.js';
import type { DesignConfig } from '/lib/core/design-config.js';
import type { Dictionary } from '../tools/core/tree.mjs';
import type { DescribedSpace } from '../tools/app/spaces/use-cases.mjs';

const params = new URLSearchParams(location.search);
// parsed, not checked: design.json is served as written (npm run check says what is wrong in it)
const config: DesignConfig = await fetch('/design.json').then((response) => response.json());
// The space of the page (lib/spaces.js): its tokens, styles, texts and components come from every level of its chain, the
// shared one (linked by the page itself) then each space under it, down to its own
const described: DescribedSpace[] = await fetch('/__spaces').then((response) => (response.ok ? response.json() : []), () => []);
const levels = chainOf(spaceOfPath(location.pathname) ?? '').slice(1).map((id) => described.find((space) => space.id === id)).filter(Boolean) as DescribedSpace[];

const language = pickLanguage();
const dictionary = await loadDictionary(language);
const fallback = language === config.defaultLanguage ? dictionary : await loadDictionary(config.defaultLanguage);
const pluralRules = new Intl.PluralRules(language);

document.documentElement.lang = language;
// Themes (/themes/): every theme stylesheet is loaded; the theme shown is the one previewed in this browser, else the
// theme of the application (design.json "theme"). The screenshots always use the theme of the application.
for (const theme of config.themes ?? []) document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="/tokens/themes/${theme.id}.css">`);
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
  const dir = `/${dirOf(level.id)}`;
  const files = [level.files.tokens && `${dir}tokens/tokens.css`, level.files.components && `${dir}components/components.css`, ...level.files.styles.map((name) => `${dir}styles/${name}`)].filter(Boolean) as string[];
  for (const href of files) anchor = linkStyle(href, anchor);
  for (const theme of config.themes ?? []) if (level.files.themes.includes(theme.id)) linkStyle(`${dir}tokens/themes/${theme.id}.css`);
}
const shownTheme = (params.get('shot') === '1' ? null : params.get('theme') ?? localStorage.getItem('design.theme')) ?? config.theme ?? 'base';
if (shownTheme !== 'base' && (config.themes ?? []).some((theme) => theme.id === shownTheme)) document.documentElement.dataset.theme = shownTheme;
// The state asked, else "default", else the page's first state (a dialog page may have no "default")
const declaredStates = (document.body.dataset.states ?? 'default').split(/\s+/).filter(Boolean);
document.body.dataset.state = params.get('state') ?? (declaredStates.includes('default') ? 'default' : declaredStates[0]);
if (params.get('shot') === '1') document.body.dataset.shot = 'true';
if (params.get('embed') === '1') document.documentElement.dataset.embed = 'true';

// a key every object has ("constructor") is not a text of a dictionary that does not give it
const textOf = (texts: Dictionary, key: string) => (Object.hasOwn(texts, key) ? texts[key] : undefined);

// args: any object, one typed by an interface included (a design's .ts calls this)
export function t(key: string, args: object = {}) {
  const text = textOf(dictionary, key) ?? textOf(fallback, key);
  if (text === undefined) {
    console.warn(`[design] missing text key: ${key}`);
    return `⟦${key}⟧`;
  }
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (Object.hasOwn(args, name) ? String((args as Record<string, unknown>)[name]) : match));
}

function pickLanguage() {
  const asked = params.get('lang') ?? localStorage.getItem('design.lang');
  return config.languages.includes(asked!) ? asked! : config.defaultLanguage;
}

// the shared texts, then each space's: a key of a lower space wins
async function loadDictionary(code: string): Promise<Dictionary> {
  const own = (url: string): Promise<Dictionary> => fetch(url).then((response) => (response.ok ? response.json() : {}), () => ({}));
  const dictionaries = await Promise.all([own(`/i18n/${code}.json`), ...levels.filter((level) => level.files.i18n.includes(code)).map((level) => own(`/${dirOf(level.id)}i18n/${code}.json`))]);
  return Object.assign({}, ...dictionaries);
}

// data-i18n="key", data-i18n-args='{"count":3}' (a "count" picks key.one / key.other),
// data-i18n-attr="aria-label:key; placeholder:other.key"
function translate(root: ParentNode) {
  root.querySelectorAll?.<HTMLElement>('[data-i18n]').forEach((element) => {
    const args: Record<string, unknown> = JSON.parse(element.dataset.i18nArgs ?? '{}'); // parsed, not checked
    element.textContent = t(pluralKey(element.dataset.i18n!, args), args);
  });
  root.querySelectorAll?.<HTMLElement>('[data-i18n-attr]').forEach((element) => {
    element.dataset.i18nAttr!.split(';').forEach((pair) => {
      const [attribute, key] = pair.split(':').map((part) => part.trim());
      if (attribute && key) element.setAttribute(attribute, t(key));
    });
  });
}

function pluralKey(key: string, args: Record<string, unknown>) {
  if (!('count' in args)) return key;
  return `${key}.${pluralRules.select(Number(args.count))}`;
}

// data-show-in="empty error": shown only in those states (see the page spec for the states).
function applyStates(root: ParentNode) {
  const state = document.body.dataset.state;
  root.querySelectorAll?.<HTMLElement>('[data-show-in]').forEach((element) => {
    element.hidden = !element.dataset.showIn!.split(/\s+/).includes(state!);
  });
}

// Internal links keep the chosen language; the state goes back to default on another page.
function keepLanguageInLinks(root: ParentNode) {
  root.querySelectorAll?.('a[href^="/"]').forEach((link) => {
    const url = new URL(link.getAttribute('href')!, location.origin);
    url.searchParams.set('lang', language);
    link.setAttribute('href', url.pathname + url.search + url.hash);
  });
}

function refresh(root: ParentNode) {
  translate(root);
  applyStates(root);
  keepLanguageInLinks(root);
}

// Embed mode (an overlay over another page): only the dialog that the state shows stays in the page.
function keepOnlyDialogs() {
  if (!document.documentElement.dataset.embed) return;
  // Every dialog of the page stays (a click can lead to another state); the state decides which one shows.
  const hosts = new Set([...document.querySelectorAll('.dialog-backdrop')].map((element) => element.closest('[data-show-in]') ?? element));
  document.body.replaceChildren(...hosts);
}

new MutationObserver((mutations) => {
  mutations.forEach((mutation) => mutation.addedNodes.forEach((node) => node.nodeType === 1 && refresh(node.parentElement ?? (node as Element))));
}).observe(document.body, { childList: true, subtree: true });

await import('/components/index.js'); // defining an element renders the ones already in the page
for (const level of levels) if (level.files.components) await import(`/${dirOf(level.id)}components/index.js`);
await Promise.all(loading);
refresh(document);
await import('/lib/interact.js');
keepOnlyDialogs();
// The toolkit: the toolbar and its modes on every page (never in a screenshot, ?shot=1); in a dialog opened over a page
// (an overlay, ?embed=1) only the modes, following the page under it; ?toolbar=none: none (the themes page's preview).
if (!document.body.dataset.shot && params.get('toolbar') !== 'none') {
  document.head.insertAdjacentHTML('beforeend', '<link rel="icon" href="/lib/favicon.svg">');
  const toolbar = await import('/lib/toolbar.js');
  if (document.documentElement.dataset.embed) await toolbar.startEmbedded();
  else {
    const themes = [{ id: 'base', title: 'Base' }, ...(config.themes ?? [])];
    await toolbar.startToolbar({ config, language, states: declaredStates, state: document.body.dataset.state, themes, shownTheme });
  }
}
// The measure mode can be driven by the screenshots: a scenario with "measure": true and a { "measure": selector } step
if (params.get('measure') === '1' && document.body.dataset.shot) {
  (await import('/lib/measure.js')).setMeasuring(true);
  await (await import('/lib/ui-host.js')).stylesReady;
}
await Promise.all(window.designPending ?? []); // a page script that renders late pushes a promise here
document.documentElement.dataset.ready = 'true';
