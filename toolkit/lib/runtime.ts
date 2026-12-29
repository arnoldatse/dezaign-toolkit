// Design runtime: languages, states, links between pages, and the toolkit's floating toolbar (lib/details/screens/toolbar/).
// Loaded by every page and component demo. No dependency. Not part of any application:
// a development session reads the markup, the CSS and the page spec, never this file.
// Its parts are in lib/details/screens/runtime/; this entry point keeps their order.

import { BASE_THEME, pickDesignLanguage } from './core/page-state.js';
import { chainOf, dirOf, spaceOfPath } from './core/spaces.js';
import { loadDictionary, textFrom } from './details/screens/runtime/dictionary.js';
import { applyStates, keepOnlyDialogs, setPageState } from './details/screens/runtime/states.js';
import { linkStyles } from './details/screens/runtime/styles.js';
import { keepLanguageInLinks, translate } from './details/screens/runtime/translate.js';
import type { DesignConfig } from './core/design-config.js';
import type { DescribedSpace } from '../tools/app/spaces/use-cases.mjs';

const params = new URLSearchParams(location.search);
// parsed, not checked: design.json is served as written (npm run check says what is wrong in it)
const config: DesignConfig = await fetch('/design.json').then((response) => response.json());
// The space of the page (lib/spaces.js): its tokens, styles, texts and components come from every level of its chain, the
// shared one (linked by the page itself) then each space under it, down to its own
const described: DescribedSpace[] = await fetch('/__spaces').then((response) => (response.ok ? response.json() : []), () => []);
const levels = chainOf(spaceOfPath(location.pathname) ?? '').slice(1).map((id) => described.find((space) => space.id === id)).filter(Boolean) as DescribedSpace[];

// the key is that of details/storage/browser-preferences.ts, written here too: this module loads on every page of a design,
// screenshots included, and adds no module to them (ADR-0001, amendment DT-19b)
const language = pickDesignLanguage(config, params.get('lang') ?? localStorage.getItem('design.lang'));
const dictionary = await loadDictionary(language, levels);
const fallback = language === config.defaultLanguage ? dictionary : await loadDictionary(config.defaultLanguage, levels);
const pluralRules = new Intl.PluralRules(language);

document.documentElement.lang = language;
const loading = linkStyles(levels, config.themes ?? []);
const { states, chosenTheme } = setPageState(config, params);

// args: any object, one typed by an interface included (a design's .ts calls this)
export function t(key: string, args: object = {}) {
  return textFrom(dictionary, fallback, key, args);
}

function refresh(root: ParentNode) {
  translate(root, t, pluralRules);
  applyStates(root);
  keepLanguageInLinks(root, language);
}

new MutationObserver((mutations) => {
  mutations.forEach((mutation) => mutation.addedNodes.forEach((node) => node.nodeType === 1 && refresh(node.parentElement ?? (node as Element))));
}).observe(document.body, { childList: true, subtree: true });

await import('/components/index.js'); // defining an element renders the ones already in the page
for (const level of levels) if (level.files.components) await import(`/${dirOf(level.id)}components/index.js`);
await Promise.all(loading);
refresh(document);
await import('./details/dom/interact.js');
keepOnlyDialogs();
// The toolkit: the toolbar and its modes on every page (never in a screenshot, ?shot=1); in a dialog opened over a page
// (an overlay, ?embed=1) only the modes, following the page under it; ?toolbar=none: none (the themes page's preview).
if (!document.body.dataset.shot && params.get('toolbar') !== 'none') {
  document.head.insertAdjacentHTML('beforeend', '<link rel="icon" href="/lib/favicon.svg">');
  const toolbar = await import('./details/screens/toolbar/toolbar-screen.js');
  if (document.documentElement.dataset.embed) await toolbar.startEmbedded();
  else {
    const themes = [{ id: BASE_THEME, title: 'Base' }, ...(config.themes ?? [])];
    await toolbar.startToolbar({ config, language, states, state: document.body.dataset.state, themes, shownTheme: chosenTheme });
  }
}
// The measure mode can be driven by the screenshots: a scenario with "measure": true and a { "measure": selector } step
if (params.get('measure') === '1' && document.body.dataset.shot) {
  (await import('./details/screens/modes/measure-mode.js')).setMeasuring(true);
  await (await import('./details/dom/ui-host.js')).stylesReady;
}
await Promise.all(window.designPending ?? []); // a page script that renders late pushes a promise here
document.documentElement.dataset.ready = 'true';
