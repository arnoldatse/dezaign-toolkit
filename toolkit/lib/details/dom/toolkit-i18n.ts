// The language of the toolkit itself (toolbar, board, frame, themes, comments, preferences, the modes) - not the design's
// languages. Every text of the toolkit is a key of lib/i18n/<lang>.ts, served as <lang>.json.
// The language is the one chosen in the preferences or the toolbar's View menu (kept in this browser), else the browser's
// language when the toolkit has it, else English.
//   tt('key', { n: 3 })                      a text, with its {placeholders}
//   <span data-tt="key"></span>               translated by translateTooling(root)
//   data-tt-attr="aria-label:key; title:key"  attributes
// The `!`: the key was just found with hasOwn, and a data-* attribute read is the one the selector matched.

export const TOOLKIT_LANGUAGES = { en: 'English', fr: 'Français', es: 'Español', pt: 'Português', de: 'Deutsch', zh: '中文', ja: '日本語', ko: '한국어' };

function pickLanguage(): string {
  // the key is that of details/storage/browser-preferences.ts, written here too: this module also loads on the pages of a
  // design (ADR-0001, amendment DT-19b)
  const saved = localStorage.getItem('design.toolkit-lang');
  if (saved !== null && Object.hasOwn(TOOLKIT_LANGUAGES, saved)) return saved;
  const browser = (navigator.language || 'en').slice(0, 2).toLowerCase();
  return Object.hasOwn(TOOLKIT_LANGUAGES, browser) ? browser : 'en';
}

export const toolkitLanguage = pickLanguage();
const load = (code: string): Promise<Record<string, string>> => fetch(`/lib/i18n/${code}.json`).then((response) => (response.ok ? response.json() : {}), () => ({}));
const english = await load('en');
const dictionary = toolkitLanguage === 'en' ? english : { ...english, ...(await load(toolkitLanguage)) };

export function tt(key: string, args: Record<string, unknown> = {}): string {
  const text = Object.hasOwn(dictionary, key) ? dictionary[key]! : key;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (Object.hasOwn(args, name) ? String(args[name]) : match));
}

export function translateTooling(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-tt]').forEach((element) => (element.textContent = tt(element.dataset.tt!)));
  root.querySelectorAll<HTMLElement>('[data-tt-attr]').forEach((element) => {
    element.dataset.ttAttr!.split(';').forEach((pair) => {
      const [attribute, key] = pair.split(':').map((part) => part.trim());
      if (attribute && key) element.setAttribute(attribute, tt(key));
    });
  });
}

document.documentElement.dataset.toolkitLang = toolkitLanguage;
