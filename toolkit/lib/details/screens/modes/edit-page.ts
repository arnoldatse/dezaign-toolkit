// What the Edit mode (edit-mode.ts) reads and writes in the page it edits: the stylesheets that style a class, the rule a
// change goes to, the text keys of an element and the texts shown.
// The element is typed as an HTML element: what is read of it, an SVG element has too.
// The `!`: a list with a class has an own class; an import rule kept by the filter has its stylesheet; a data-* attribute
// read is the one of the selector just matched; a split gives at least one part.
import { attributePairs, pluralKey } from '../../../core/page-state.js';
import { EDITABLE, ownClass } from '../../../core/style-target.js';
import type { EditViewModel } from '../../../app/edit/view-model.js';

/** Where a change of a class goes; no rule when the stylesheet is not on the page. */
export interface Target {
  cls: string;
  file: string;
  rule: CSSStyleRule | null;
  created?: boolean;
  overrides: string[];
}

export interface TextKey {
  key: string;
  /** 'text', or the attribute it fills */
  where: string;
}

export const nameOf = (element: Element) => `${element.tagName.toLowerCase()}${element.classList[0] ? `.${element.classList[0]}` : ''}`;

/** The target of the element's own class (block__element, then a block), a shared utility last; none without a class. */
export function ownTarget(model: EditViewModel, element: HTMLElement): Target | null {
  const classes = [...element.classList];
  return classes.length ? targetFor(model, ownClass(classes)!, element) : null;
}

// -- where a change goes (lib/core/style-target.ts): the stylesheet, and the rule of the class in it, written when missing
export function targetFor(model: EditViewModel, cls: string, element: Element | null): Target {
  const selector = `.${cls}`;
  const rules = editableRules(selector);
  const { file, overrides } = model.targetOf(cls, rules, ownerComponent(model, element));
  const found = rules.find((rule) => rule.file === file);
  if (found) return { cls, file, rule: found.rule, overrides };
  const sheet = allSheets().find((item) => fileOf(item) === file);
  let rule: CSSStyleRule | null = null;
  if (sheet) rule = sheet.cssRules[sheet.insertRule(`${selector} {}`, sheet.cssRules.length)] as CSSStyleRule;
  return { cls, file, rule, created: true, overrides };
}

// The component that rendered the element: the nearest rendered ds- element, except a layout that holds the page (the shell)
function ownerComponent(model: EditViewModel, element: Element | null) {
  for (let node = element?.closest('[data-rendered]'); node; node = node.parentElement?.closest('[data-rendered]')) {
    if (node.querySelector('main')) return null;
    const id = node.tagName.toLowerCase().replace(/^ds-/, '');
    if (model.isComponent(id)) return id;
  }
  return null;
}

// Every stylesheet of the page, the ones imported by @import included (components/components.css imports each component)
function allSheets() {
  const out: CSSStyleSheet[] = [];
  const visit = (sheet: CSSStyleSheet) => {
    out.push(sheet);
    let rules: CSSRule[] = [];
    try {
      rules = [...sheet.cssRules];
    } catch {
      return;
    }
    rules.filter((rule) => rule instanceof CSSImportRule && rule.styleSheet).forEach((rule) => visit((rule as CSSImportRule).styleSheet!));
  };
  [...document.styleSheets].forEach(visit);
  return out;
}

function editableRules(selector: string) {
  const found: { file: string; rule: CSSStyleRule }[] = [];
  for (const sheet of allSheets()) {
    const file = fileOf(sheet);
    if (!file || !EDITABLE.test(file)) continue;
    let rules: CSSRule[] = [];
    try {
      rules = [...sheet.cssRules];
    } catch {
      continue;
    }
    const rule = rules.find((item) => item instanceof CSSStyleRule && item.selectorText === selector) as CSSStyleRule | undefined;
    if (rule) found.push({ file, rule });
  }
  return found;
}

function fileOf(sheet: CSSStyleSheet) {
  if (!sheet.href) return null;
  const url = new URL(sheet.href);
  return url.origin === location.origin ? url.pathname.replace(/^\//, '') : null;
}

// -- texts: the keys of the selected element and of what it holds (data-i18n, data-i18n-attr), the one clicked first
export function textKeysOf(element: HTMLElement) {
  const keys: TextKey[] = [];
  const add = (key: string | undefined, where: string) => key && !keys.some((item) => item.key === key) && keys.push({ key, where });
  for (const node of [element, ...element.querySelectorAll<HTMLElement>('[data-i18n], [data-i18n-attr]')]) {
    if (node.dataset.i18n) add(node.dataset.i18n, 'text');
    attributePairs(node.dataset.i18nAttr ?? '').forEach(([attribute, key]) => add(key, attribute!));
    if (keys.length >= 8) break;
  }
  return keys;
}

// Puts a text in every element of the page that shows that key (and that plural form), in the language shown only
export function previewText(shownLanguage: string, lang: string, key: string, value: string | null) {
  if (lang !== shownLanguage || value === null) return;
  const rules = new Intl.PluralRules(lang);
  const fill = (args: Record<string, unknown>) => String(value).replace(/\{(\w+)\}/g, (match, name: string) => (name in args ? String(args[name]) : match));
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((element) => {
    const args: Record<string, unknown> = JSON.parse(element.dataset.i18nArgs ?? '{}'); // parsed, not checked
    const shown = pluralKey(element.dataset.i18n!, args, rules);
    if (shown === key) element.textContent = fill(args);
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-attr]').forEach((element) => {
    attributePairs(element.dataset.i18nAttr!).forEach(([attribute, name]) => {
      if (name === key) element.setAttribute(attribute!, fill({}));
    });
  });
}
