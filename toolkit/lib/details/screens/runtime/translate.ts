// The texts and the links of a page of a design, written in its language (lib/runtime.ts).
// The `!`: a data-* attribute or an href read is the one of the selector just matched.
import { attributePairs, pluralKey } from '../../../core/page-state.js';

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
