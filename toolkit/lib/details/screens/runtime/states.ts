// The theme and the state of a page of a design (lib/runtime.ts), and what shows in them.
// The `!`: body data-state is set by setPageState (a page that declares no state has none, which no list holds).
import { declaredStates, isAppliedTheme, showInState, shownState, shownTheme } from '../../../core/page-state.js';
import type { DesignConfig } from '../../../core/design-config.js';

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
