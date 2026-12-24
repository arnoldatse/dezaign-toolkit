// Edit mode (toolbar: Edit, key E): select an element (in the page or in the layers at the left), change its style with the
// design's tokens in the inspector at the right, see the result at once; the toolbar counts the unsaved changes and holds
// Discard and Save (Ctrl S). Each change is written into the stylesheet where the element's class is styled (its component,
// the page's page.css or styles/base.css), so every use of the class gets it; a change that spreads beyond the page (a
// component's or a shared stylesheet) asks first; every save ends with a toast naming the files, with Undo.
// Texts: the inspector's Texts group shows the text keys of the selected element (and of what it holds) in every language
// of the design; a change shows at once in the page (in the language shown) and is saved in that language's file of i18n/
// (<lang>.ts, or <lang>.json). A key is the one source of its text: a key used beyond this page (a component's, common.*)
// asks first, like a shared stylesheet.
// Needs `npm run serve` (PATCH /__styles, tools/app/styles/; GET and PATCH /__texts, tools/app/texts/).
// Design: design/pages/edit-mode (DC-001).
// The element selected, pointed at or listed is typed as an HTML element: what is read of it, an SVG element has too.
// The `!`: an element or a data-* attribute read is one of the markup written here, or of the selector just matched; the
// tokens are read before anything is drawn (setEditing), and a row, a group or a change is drawn only with a selected element
// and its target; a split gives at least one part; a list read at an index was just tested.
import { readTokens } from '/lib/tokens.js';
import { toolkitLanguage, tt } from '/lib/toolkit-i18n.js';
import { badge, button, closeModeButton, confirmDialog, esc, icon, toast } from '/lib/ui.js';
import { closePanel, isTool, openPanel, ui } from '/lib/ui-host.js';
import { dirOf, spaceOf, spaceOfPath } from '/lib/spaces.js';
import type { DesignConfig } from '/lib/core/design-config.js';
import type { Declaration } from '../tools/core/styles.mjs';
import type { DeclarationRequest } from '../tools/app/styles/use-cases.mjs';
import type { SetTextInput, TextReading } from '../tools/app/texts/use-cases.mjs';

/** Where a change of a class goes; no rule when the stylesheet is not on the page. */
interface Target {
  cls: string;
  file: string;
  rule: CSSStyleRule | null;
  created?: boolean;
  overrides: string[];
}

/** A change of a style not saved yet: what PATCH /__styles takes, plus what undoes it. */
type StyleChange = Declaration & { before: string; rule: CSSStyleRule };

interface TextChange {
  lang: string;
  key: string;
  value: string;
  before: string | null;
  shared: boolean;
  uses: string[];
}

/** What GET /__texts answered about a key, or why it did not. */
type TextEntry = (TextReading & { error?: undefined }) | { error: string };

interface TextKey {
  key: string;
  /** 'text', or the attribute it fills */
  where: string;
}

type Property = [property: string, kind?: string];

// a stylesheet of the shared space or of a space (client/web/pages/home/page.css): local() is its path in its space
const EDITABLE = /^((?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*)(pages\/[\w-]+\/page\.css|components\/[\w-]+\/[\w-]+\.css|styles\/[\w-]+\.css)$/;
const local = (file: string) => file.match(EDITABLE)?.[2] ?? file;
const pageSpace = spaceOfPath(location.pathname) ?? '';
const KEYWORDS: Record<string, string[]> = {
  'border-style': ['none', 'solid', 'dashed', 'dotted'],
  'border-width': ['0', '1px', '2px'],
  display: ['block', 'flex', 'grid', 'inline-flex', 'inline-block', 'none'],
  'flex-direction': ['row', 'column', 'row-reverse', 'column-reverse'],
  'flex-wrap': ['nowrap', 'wrap'],
  'align-items': ['stretch', 'flex-start', 'center', 'flex-end', 'baseline'],
  'justify-content': ['flex-start', 'center', 'flex-end', 'space-between', 'space-around'],
  'text-align': ['left', 'center', 'right'],
  position: ['static', 'relative', 'absolute', 'sticky', 'fixed'],
  opacity: ['1', '0.9', '0.8', '0.7', '0.6', '0.5', '0.4', '0.3', '0.2', '0.1', '0'],
  width: ['auto', '100%', 'max-content', 'min-content'],
  'max-width': ['none', '100%'],
  'background-image': ['none'],
  'backdrop-filter': ['none'],
  'box-shadow': ['none'],
  margin: ['0', 'auto'],
  'margin-inline': ['0', 'auto'],
};
const GROUPS: [group: string, properties: Property[]][] = [
  ['layout', [['display'], ['flex-direction'], ['flex-wrap'], ['align-items'], ['justify-content'], ['gap', 'spacing']]],
  ['spacing', [['padding', 'spacing'], ['padding-block', 'spacing'], ['padding-inline', 'spacing'], ['margin', 'spacing'], ['margin-block', 'spacing'], ['margin-inline', 'spacing']]],
  ['fill', [['background-color', 'color'], ['background-image', 'gradient'], ['border-width'], ['border-style'], ['border-color', 'color'], ['border-radius', 'radius']]],
  ['text', [['color', 'color'], ['font-size', 'font'], ['font-weight', 'weight'], ['text-align']]],
  ['size', [['width', 'size'], ['max-width', 'size'], ['min-height', 'size']]],
  ['effects', [['opacity'], ['box-shadow', 'shadow'], ['backdrop-filter', 'blur']]],
  ['position', [['position'], ['top', 'spacing'], ['right', 'spacing'], ['bottom', 'spacing'], ['left', 'spacing'], ['z-index', 'z']]],
];
// parsed, not checked: what this tab kept
const OPEN_GROUPS: Set<string> = new Set(JSON.parse(sessionStorage.getItem('design.edit-groups') ?? '["texts","layout","spacing","fill"]'));
const KIND = {
  spacing: /^--(spacing|space|layout)-/,
  size: /^--(spacing|space|layout|size)-/,
  color: /^--color-/,
  radius: /^--radius-/,
  shadow: /shadow/,
  blur: /blur/,
  font: /^--font-size-/,
  weight: /^--font-weight-/,
  z: /^--z-/,
};
const RAW_SIZE = /(?<![\w-])\d+(\.\d+)?(px|rem|em)\b/;
const RAW_COLOR = /#[0-9a-f]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/i;

const page = location.pathname;
let tokens: string[] | null = null;
let componentIds = new Set<string>();
let componentSpaces = new Map<string, string>(); // component id -> its space
let editing = false;
let selected: HTMLElement | null = null;
let target: Target | null = null; // { cls, file, rule, created, overrides }
let query = '';
const pending = new Map<string, StyleChange>(); // "file|selector|property" -> { file, selector, property, value, before, rule }
const textChanges = new Map<string, TextChange>(); // "lang|key" -> { lang, key, value, before, shared, uses }
const textInfo = new Map<string, TextEntry>(); // base key -> what GET /__texts returned (or { error })
const shownLanguage = document.documentElement.lang;
const unsaved = () => pending.size + textChanges.size;

const outline = document.createElement('div');
outline.className = 'tk-overlay-box tk-overlay-box--hover';
outline.hidden = true;
const selection = document.createElement('div');
selection.className = 'tk-overlay-box tk-overlay-box--selected';
selection.hidden = true;
selection.innerHTML = '<span class="tk-overlay-box__label"></span>';

let editingWanted = false;
export async function setEditing(on: boolean) {
  editingWanted = on;
  if (on && !tokens) {
    tokens = (await readTokens()).flatMap((group) => group.tokens.map((token) => token.name));
    const config: DesignConfig = await fetch('/design.json').then((response) => response.json());
    componentIds = new Set(config.components.map((component) => component.id));
    componentSpaces = new Map(config.components.map((component) => [component.id, spaceOf(component)]));
  }
  if (editingWanted !== on) return; // another mode was picked while the tokens loaded
  editing = on;
  outline.hidden = true;
  if (on) {
    ui.layer.append(outline, selection);
    render();
  } else {
    outline.remove();
    selection.remove();
    closePanel('left');
    closePanel('right');
  }
}

export function selectElement(element: HTMLElement | null | undefined) {
  if (!editing || !element) return;
  selected = element;
  const classes = [...element.classList];
  // the element's own class first (block__element, then a block), a shared utility last
  const own = [...classes].sort((a, b) => Number(b.includes('__')) - Number(a.includes('__')));
  target = own.length ? targetFor(own[0]!) : null;
  render();
  loadTexts(textKeysOf(element));
}

document.addEventListener('mouseover', (event) => {
  if (!editing || isTool(event.target) || !(event.target instanceof HTMLElement)) return;
  place(outline, event.target);
});
document.addEventListener('click', (event) => {
  if (!editing || isTool(event.target)) return;
  event.preventDefault();
  event.stopPropagation();
  // a text inside an element without a class (a label's span) selects the nearest element that has one
  let element = event.target as HTMLElement;
  while (!element.classList.length && element.parentElement && element.parentElement !== document.body) element = element.parentElement;
  selectElement(element.classList.length ? element : event.target as HTMLElement);
}, true);
addEventListener('resize', () => editing && selected && place(selection, selected, true));
addEventListener('scroll', () => editing && selected && place(selection, selected, true), true);
addEventListener('tk-save', () => editing && save());
addEventListener('tk-discard', () => editing && discard());
addEventListener('keydown', (event) => {
  if (!editing || !(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  if (key === 's') {
    event.preventDefault();
    if (unsaved()) save();
  }
  // Ctrl Z: the last unsaved change is taken back (not while typing in a field: the field's own undo)
  if (key === 'z' && pending.size && !event.composedPath().some((node) => node instanceof HTMLElement && node.matches('input, textarea'))) {
    event.preventDefault();
    const [last, change] = [...pending].at(-1)!;
    if (change.before) change.rule.style.setProperty(change.property, change.before);
    else change.rule.style.removeProperty(change.property);
    pending.delete(last);
    render();
  }
});
addEventListener('beforeunload', (event) => unsaved() && event.preventDefault());

function place(box: HTMLElement, element: Element, withLabel = false) {
  const rect = element.getBoundingClientRect();
  Object.assign(box.style, { left: `${rect.left + scrollX}px`, top: `${rect.top + scrollY}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  box.hidden = false;
  if (!withLabel) return;
  box.classList.toggle('tk-overlay-box--label-below', rect.top < 32);
  box.classList.toggle('tk-overlay-box--label-end', rect.left + 280 > innerWidth - (document.documentElement.classList.contains('tk-dock-right') ? 320 : 0));
  box.querySelector('.tk-overlay-box__label')!.textContent = `${name(element)} · ${Math.round(rect.width)} × ${Math.round(rect.height)}`;
}

const name = (element: Element) => `${element.tagName.toLowerCase()}${element.classList[0] ? `.${element.classList[0]}` : ''}`;

// -- where a change goes: an element that belongs to a component is changed in the component, never in the page
// 1. a class of a component (its block is a component id: .toggle__face) -> components/<id>/<id>.css
// 2. a class already styled in a component's stylesheet -> that stylesheet
// 3. a class of the page (its block is the page id: .dashboard__card) -> pages/<id>/page.css
// 4. a class styled elsewhere (a shared utility of styles/base.css) -> that file, with a warning
// 5. an unknown class inside a component (not the page's shell) -> that component; else the page
function targetFor(cls: string, element = selected): Target {
  const selector = `.${cls}`;
  const block = cls.split('__')[0]!.split('--')[0]!;
  const rules = editableRules(selector);
  const pageId = page.match(/\/pages\/([\w-]+)\//)?.[1];
  const demoId = page.match(/\/components\/([\w-]+)\//)?.[1];
  const owner = ownerComponent(element);
  let file: string;
  if (componentIds.has(block)) file = componentFile(block);
  else if (rules.some((rule) => local(rule.file).startsWith('components/'))) file = rules.find((rule) => local(rule.file).startsWith('components/'))!.file;
  else if (block === pageId) file = `${dirOf(pageSpace)}pages/${pageId}/page.css`;
  else if (rules.length) file = rules[0]!.file;
  else if (owner) file = componentFile(owner);
  else if (pageId) file = `${dirOf(pageSpace)}pages/${pageId}/page.css`;
  else if (demoId) file = componentFile(demoId);
  else file = 'styles/base.css';
  const overrides = rules.filter((rule) => rule.file !== file && local(rule.file).startsWith('pages/')).map((rule) => rule.file);
  const found = rules.find((rule) => rule.file === file);
  if (found) return { cls, file, rule: found.rule, overrides };
  const sheet = allSheets().find((item) => fileOf(item) === file);
  let rule: CSSStyleRule | null = null;
  if (sheet) rule = sheet.cssRules[sheet.insertRule(`${selector} {}`, sheet.cssRules.length)] as CSSStyleRule;
  return { cls, file, rule, created: true, overrides };
}

// The component that rendered the element: the nearest rendered ds- element, except a layout that holds the page (the shell)
function ownerComponent(element: Element | null) {
  for (let node = element?.closest('[data-rendered]'); node; node = node.parentElement?.closest('[data-rendered]')) {
    if (node.querySelector('main')) return null;
    const id = node.tagName.toLowerCase().replace(/^ds-/, '');
    if (componentIds.has(id)) return id;
  }
  return null;
}

const componentFile = (id: string) => `${dirOf(componentSpaces.get(id) ?? '')}components/${id}/${id}.css`;
const spreads = (file: string) => local(file).startsWith('components/') || local(file).startsWith('styles/');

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

// -- the panels: the layers at the left, the inspector at the right
function render() {
  if (!editing) return;
  // the inspector keeps its scroll and the field that had the focus
  const body = ui.root.querySelector('.tk-dock--right .tk-panel__body');
  const scroll = body?.scrollTop ?? 0;
  // a field or a button of the inspector: only a text field has data-text
  const focused = ui.shadow.activeElement as HTMLTextAreaElement | null;
  const refocus = focused?.dataset.free ? `[data-free="${focused.dataset.free}"]` : focused?.dataset.picker ? `[data-picker="${focused.dataset.picker}"]` : focused?.dataset.text ? `[data-text="${focused.dataset.text}"]` : focused?.matches?.('[data-filter]') ? '[data-filter]' : null;
  const caret: [number, number] | null = focused?.dataset.text ? [focused.selectionStart, focused.selectionEnd] : null;
  renderLayers();
  renderInspector();
  const fresh = ui.root.querySelector('.tk-dock--right .tk-panel__body');
  if (fresh) fresh.scrollTop = scroll;
  if (refocus) {
    const field = ui.root.querySelector<HTMLTextAreaElement>(`.tk-dock--right ${refocus}`);
    field?.focus();
    if (field && caret) field.setSelectionRange(...caret);
  }
  if (selected) place(selection, selected, true);
  else selection.hidden = true;
  dispatchEvent(new CustomEvent('tk-unsaved', { detail: { count: unsaved() } }));
}

const nodes = new Map<string, HTMLElement>();
function renderLayers() {
  nodes.clear();
  const panel = document.createElement('div');
  panel.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('edit.layers'))}">
    <header class="tk-panel__header tk-edit-mode__layers-head"><h2 class="tk-eyebrow">${esc(tt('edit.layers'))}</h2><span class="tk-text-muted tk-mono">main</span></header>
    <div class="tk-panel__body"><ul class="tk-edit-mode__tree">${treeHtml(document.querySelector('main') ?? document.body, 0)}</ul></div>
  </section>`;
  panel.addEventListener('click', (event) => {
    const layer = (event.target as Element).closest<HTMLElement>('[data-node]');
    if (layer) selectElement(nodes.get(layer.dataset.node!));
  });
  openPanel('left', panel);
  panel.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'center' });
}

function treeHtml(root: Element, depth: number): string {
  if (depth > 14) return '';
  return [...root.children as HTMLCollectionOf<HTMLElement>]
    .filter((element) => !isTool(element) && !['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE'].includes(element.tagName) && element.getClientRects().length)
    .map((element) => {
      const id = String(nodes.size + 1);
      nodes.set(id, element);
      const cls = element.classList[0];
      const text = element.children.length ? '' : element.textContent.trim().slice(0, 24);
      const children = element.children.length && (depth < 3 || element.contains(selected)) ? treeHtml(element, depth + 1) : '';
      return `<li><button type="button" class="tk-edit-mode__layer tk-edit-mode__layer--d${Math.min(depth, 3)}" data-node="${id}" aria-current="${element === selected}"><span class="tk-edit-mode__tag tk-mono">${esc(element.tagName.toLowerCase())}</span>${cls ? `<span class="tk-edit-mode__class tk-mono">.${esc(cls)}</span>` : ''}${text ? `<span class="tk-edit-mode__layer-text">${esc(text)}</span>` : ''}</button></li>${children}`;
    })
    .join('');
}

function renderInspector() {
  const panel = document.createElement('div');
  if (!selected) {
    panel.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('edit.inspector'))}"><header class="tk-panel__header"><div class="tk-panel__titles"><h2 class="tk-panel__heading">${esc(tt('edit.inspector'))}</h2></div><div class="tk-panel__actions"><div>${closeModeButton()}</div></div></header>
      <div class="tk-panel__body"><div class="tk-empty-state"><span class="tk-empty-state__icon">${icon('cursor', 'lg')}</span><h3>${esc(tt('edit.nothing.title'))}</h3><p class="tk-text-secondary">${esc(tt('edit.nothing.hint'))}</p></div></div></section>`;
    return void openPanel('right', panel);
  }
  const classes = [...selected.classList];
  const uses = target ? document.querySelectorAll(`.${CSS.escape(target.cls)}`).length : 0;
  const notes = target ? [
    local(target.file).startsWith('components/') && badge(tt('edit.component'), 'accent', true),
    local(target.file).startsWith('styles/') && badge(tt('edit.shared'), 'warning', true),
    target.created && badge(tt('edit.new-rule'), 'neutral'),
    target.overrides?.length && `<span class="tk-text-muted">${esc(tt('edit.override', { files: target.overrides.join(', ') }))}</span>`,
  ].filter(Boolean).join('') : '';
  panel.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('edit.inspector'))}">
    <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('edit.inspector'))}</p><h2 class="tk-panel__heading tk-mono">${esc(name(selected))}</h2></div><div class="tk-panel__actions"><div>${closeModeButton()}</div></div></header>
    <div class="tk-panel__body">
      ${textsHtml()}
      ${target ? `<div class="tk-edit-mode__target">
        <p class="tk-eyebrow">${esc(tt('edit.target.class'))}</p>
        <div class="tk-chips" role="group" aria-label="${esc(tt('edit.target.class'))}">${classes.map((cls) => `<button type="button" class="tk-chip tk-mono" data-class="${esc(cls)}" aria-pressed="${cls === target!.cls}">.${esc(cls)}</button>`).join('')}</div>
        <p class="tk-edit-mode__file">${icon(local(target.file).startsWith('components/') ? 'component' : 'page', 'sm')}<span class="tk-mono">${esc(target.file)}</span></p>
        <p class="tk-edit-mode__uses">${notes}<span class="tk-text-secondary">${esc(tt(uses === 1 ? 'edit.uses.one' : 'edit.uses.other', { n: uses }))}</span></p>
      </div>
      <div class="tk-edit-mode__filter"><div class="tk-search"><span class="tk-search__icon">${icon('search', 'sm')}</span><input class="tk-input tk-input--sm" type="search" data-filter value="${esc(query)}" placeholder="${esc(tt('edit.filter'))}" aria-label="${esc(tt('edit.filter'))}"></div></div>
      ${GROUPS.map(([group, properties]) => groupHtml(group, properties)).join('')}`
      : `<div class="tk-empty-state"><span class="tk-empty-state__icon">${icon('info', 'lg')}</span><p class="tk-text-secondary">${esc(tt('edit.no-class'))}</p></div>`}
    </div>
  </section>`;
  panel.addEventListener('click', onInspectorClick);
  panel.addEventListener('keydown', onInspectorKey);
  panel.addEventListener('input', (event) => {
    if ((event.target as Element).matches('[data-text]')) return changeText(event.target as HTMLTextAreaElement);
    if (!(event.target as Element).matches('[data-filter]')) return;
    query = (event.target as HTMLInputElement).value.trim().toLowerCase();
    filterRows(panel);
  });
  panel.addEventListener('toggle', (event) => {
    const group = (event.target as Element).closest?.<HTMLDetailsElement>('details[data-group]');
    if (!group) return;
    if (group.open) OPEN_GROUPS.add(group.dataset.group!);
    else OPEN_GROUPS.delete(group.dataset.group!);
    sessionStorage.setItem('design.edit-groups', JSON.stringify([...OPEN_GROUPS]));
  }, true);
  openPanel('right', panel);
  filterRows(panel);
  panel.querySelectorAll<HTMLElement>('[data-swatch]').forEach((swatch) => swatch.style.setProperty('--tk-token-field-swatch', swatch.dataset.swatch!));
}

function filterRows(panel: HTMLElement) {
  panel.querySelectorAll<HTMLElement>('[data-prop-row]').forEach((row) => (row.hidden = (query && !row.dataset.propRow!.includes(query)) as boolean));
  panel.querySelectorAll<HTMLDetailsElement>('details[data-group]:not([data-group="texts"])').forEach((group) => {
    group.hidden = !group.querySelector('[data-prop-row]:not([hidden])');
    if (query && !group.hidden) group.open = true;
  });
}

function groupHtml(group: string, properties: Property[]) {
  const changed = properties.some(([property]) => pending.has(`${target!.file}|.${target!.cls}|${property}`));
  return `<details class="tk-group" data-group="${group}"${OPEN_GROUPS.has(group) ? ' open' : ''}>
    <summary class="tk-group__title">${icon('chevron-right', 'sm').replace('tk-icon ', 'tk-icon tk-group__chevron ')}<span>${esc(tt(`edit.group.${group}`))}</span>${changed ? '<span class="tk-edit-mode__dot"></span>' : ''}</summary>
    <div class="tk-group__body">${properties.map(([property, kind]) => rowHtml(property, kind)).join('')}</div>
  </details>`;
}

// One property: its declared value (a token or a raw value) or the computed one (muted), the resolved value, a picker
function rowHtml(property: string, kind: string | undefined) {
  const declared = target!.rule?.style.getPropertyValue(property).trim() ?? '';
  const computed = getComputedStyle(selected!).getPropertyValue(property).trim();
  const key = `${target!.file}|.${target!.cls}|${property}`;
  const raw = declared && (RAW_SIZE.test(declared) && !/^(1px|2px|0)$/.test(declared) || RAW_COLOR.test(declared));
  const state = raw ? ' tk-token-field--raw' : pending.has(key) ? ' tk-token-field--changed' : '';
  const options = [...(KEYWORDS[property] ?? []), ...(KIND[kind as keyof typeof KIND] ? tokens!.filter((tokenName) => KIND[kind as keyof typeof KIND].test(tokenName)).map((tokenName) => `var(${tokenName})`) : [])];
  const isColor = kind === 'color';
  const lead = isColor ? `<span class="tk-token-field__swatch" data-swatch="${esc(computed)}"></span>` : `<span class="tk-token-field__glyph">${icon(kind === 'spacing' || kind === 'size' || kind === 'radius' ? 'measure' : 'layers', 'sm')}</span>`;
  const shown = (declared || computed).replace(/^var\((--[\w-]+)\)$/, '$1'); // a token by its name
  return `<div class="tk-token-field-host" data-prop-row="${property}"><div class="tk-token-field${state}">
    <span class="tk-token-field__label tk-mono">${property}</span>
    <div class="tk-token-field__control">
      <button type="button" class="tk-token-field__value" aria-haspopup="listbox" aria-expanded="false" data-picker="${property}">${lead}<span class="tk-token-field__token${declared ? '' : ' tk-text-muted'}">${esc(shown.slice(0, 40))}</span><span class="tk-token-field__resolved">${declared.startsWith('var(') ? esc(computed.slice(0, 18)) : ''}</span>${icon('chevron-down', 'sm')}</button>
      <ul class="tk-token-field__list" role="listbox" hidden data-list="${property}">
        <li class="tk-token-field__free"><input class="tk-input tk-input--sm tk-token-field__input tk-mono" data-free="${property}" value="${esc(declared)}" placeholder="${esc(tt('edit.free'))}" aria-label="${esc(tt('edit.value', { property }))}"></li>
        ${kind === 'gradient' ? gradientHtml(property) : ''}
        ${declared ? `<li role="option" class="tk-token-field__option" data-value="" aria-selected="false"><span class="tk-token-field__token">${esc(tt('edit.remove'))}</span></li>` : ''}
        ${options.map((value) => `<li role="option" class="tk-token-field__option" data-value="${esc(value)}" aria-selected="${value === declared}">${isColor ? `<span class="tk-token-field__swatch" data-swatch="${esc(value)}"></span>` : ''}<span class="tk-token-field__token">${esc(value)}</span></li>`).join('')}
      </ul>
    </div>
    ${raw ? `<p class="tk-token-field__hint">${icon('warning', 'sm')}<span>${esc(tt(RAW_COLOR.test(declared) ? 'edit.raw-color' : 'edit.raw-size'))}</span></p>` : ''}
  </div></div>`;
}

// The gradient helper (background-image): two color tokens and an angle
function gradientHtml(property: string) {
  const colors = tokens!.filter((tokenName) => KIND.color.test(tokenName));
  const select = (field: string) => `<select class="tk-input tk-input--sm" data-gradient-${field}>${colors.map((tokenName) => `<option>var(${tokenName})</option>`).join('')}</select>`;
  return `<li class="tk-token-field__free tk-edit-mode__gradient"><span class="tk-eyebrow">${esc(tt('edit.gradient'))}</span>${select('from')}${select('to')}<select class="tk-input tk-input--sm" data-gradient-angle><option>180deg</option><option>135deg</option><option>90deg</option><option>45deg</option></select>${button({ label: tt('edit.apply'), size: 'sm', attrs: `data-gradient="${property}"` })}</li>`;
}

function onInspectorClick(event: Event) {
  const chip = (event.target as Element).closest<HTMLElement>('[data-class]');
  if (chip) {
    target = targetFor(chip.dataset.class!, selected);
    return render();
  }
  const picker = (event.target as Element).closest<HTMLElement>('[data-picker]');
  const lists = [...(event.currentTarget as Element).querySelectorAll<HTMLElement>('[data-list]')];
  if (picker) {
    lists.forEach((list) => {
      const open = list.dataset.list === picker.dataset.picker && list.hidden;
      list.hidden = !open;
      list.previousElementSibling!.setAttribute('aria-expanded', String(open));
      if (open) list.querySelector<HTMLElement>('[data-free]')?.focus();
    });
    return;
  }
  const option = (event.target as Element).closest<HTMLElement>('.tk-token-field__option');
  if (option) return apply(option.closest<HTMLElement>('[data-list]')!.dataset.list!, option.dataset.value!);
  const gradient = (event.target as Element).closest<HTMLElement>('[data-gradient]');
  if (gradient) {
    const item = gradient.closest('.tk-edit-mode__gradient')!;
    const value = (field: string) => item.querySelector<HTMLSelectElement>(`[data-gradient-${field}]`)!.value;
    return apply(gradient.dataset.gradient!, `linear-gradient(${value('angle')}, ${value('from')}, ${value('to')})`);
  }
  if (!(event.target as Element).closest('[data-list]')) lists.forEach((list) => (list.hidden = true));
}

function onInspectorKey(event: KeyboardEvent) {
  if (event.key === 'Enter' && (event.target as Element).matches('[data-free]')) apply((event.target as HTMLInputElement).dataset.free!, (event.target as HTMLInputElement).value.trim());
  if (event.key === 'Escape' && (event.target as Element).closest('[data-list]')) {
    event.stopPropagation();
    (event.target as Element).closest<HTMLElement>('[data-list]')!.hidden = true;
  }
}

// A change applies at once to the class (every element with it, everywhere on the page), and waits for Save
function apply(property: string, value: string) {
  if (!target?.rule) return toast(tt('edit.no-sheet', { file: target?.file ?? '?' }), { tone: 'danger' });
  const key = `${target.file}|.${target.cls}|${property}`;
  const before = pending.get(key)?.before ?? target.rule.style.getPropertyValue(property).trim();
  if (value) target.rule.style.setProperty(property, value);
  else target.rule.style.removeProperty(property);
  if (value === before) pending.delete(key);
  else pending.set(key, { file: target.file, selector: `.${target.cls}`, property, value, before, rule: target.rule });
  render();
}

function discard() {
  for (const change of pending.values()) {
    if (change.before) change.rule.style.setProperty(change.property, change.before);
    else change.rule.style.removeProperty(change.property);
  }
  pending.clear();
  textChanges.forEach((change) => previewText(change.lang, change.key, change.before));
  textChanges.clear();
  render();
}

async function write(changes: StyleChange[], field: 'value' | 'before') {
  for (const change of changes) {
    const response = await fetch('/__styles', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ file: change.file, selector: change.selector, property: change.property, value: change[field] } satisfies DeclarationRequest) });
    if (!response.ok) throw new Error(await response.text());
  }
}

async function writeTexts(changes: TextChange[], field: 'value' | 'before') {
  for (const change of changes) {
    const response = await fetch('/__texts', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang: change.lang, key: change.key, value: change[field], space: pageSpace } satisfies SetTextInput) });
    if (!response.ok) throw new Error(`${change.key} (${change.lang}): ${await response.text()}`);
  }
}

async function save() {
  const changes = [...pending.values()];
  const texts = [...textChanges.values()];
  if (!changes.length && !texts.length) return;
  const spreading = changes.filter((change) => spreads(change.file));
  const sharedTexts = texts.filter((change) => change.shared);
  if (spreading.length || sharedTexts.length) {
    const files = [...new Set(spreading.map((change) => change.file))];
    const styles = spreading.length ? `<p class="tk-edit-mode__file">${icon('component', 'sm')}<span class="tk-mono">${esc(files.join(', '))}</span></p><ul class="tk-edit-mode__diff tk-mono">${spreading.map((change) => `<li><span class="tk-text-muted">${esc(change.selector)} ${esc(change.property)}</span> ${esc(change.before || '—')} → <strong>${esc(change.value || '—')}</strong></li>`).join('')}</ul>` : '';
    const words = sharedTexts.length ? `<p>${esc(tt('edit.texts.shared.body'))}</p><ul class="tk-edit-mode__diff">${sharedTexts.map((change) => `<li><span class="tk-text-muted tk-mono">${esc(change.key)} · ${esc(change.lang)}</span> ${esc(change.before ?? '—')} → <strong>${esc(change.value)}</strong><br><span class="tk-text-muted">${esc(tt('edit.texts.used-in', { files: change.uses.join(', ') }))}</span></li>`).join('')}</ul>` : '';
    const sure = await confirmDialog({ heading: tt('edit.shared.heading'), body: `${spreading.length ? `<p>${esc(tt('edit.shared.body'))}</p>${styles}` : ''}${words}`, action: tt('edit.shared.confirm'), tone: 'warning' });
    if (!sure) return;
  }
  try {
    await write(changes, 'value');
    await writeTexts(texts, 'value');
  } catch (error) {
    return toast(tt('edit.not-saved', { error: (error as Error).message }), { tone: 'danger', action: { label: tt('common.retry'), run: save } });
  }
  pending.clear();
  textChanges.clear();
  textInfo.clear(); // read again: the files now hold the new texts
  render();
  if (selected) loadTexts(textKeysOf(selected));
  const files = [...new Set([...changes.map((change) => change.file), ...texts.map((change) => `i18n/${change.lang}`)])].join(', ');
  const count = changes.length + texts.length;
  toast(tt(count === 1 ? 'edit.saved.one' : 'edit.saved.other', { n: count, files }), {
    action: {
      label: tt('common.undo'),
      run: async () => {
        try {
          await write(changes, 'before');
          await writeTexts(texts.filter((change) => change.before !== null), 'before');
        } catch (error) {
          return toast(tt('edit.not-saved', { error: (error as Error).message }), { tone: 'danger' });
        }
        changes.forEach((change) => (change.before ? change.rule.style.setProperty(change.property, change.before) : change.rule.style.removeProperty(change.property)));
        texts.forEach((change) => previewText(change.lang, change.key, change.before));
        textInfo.clear();
        render();
        if (selected) loadTexts(textKeysOf(selected));
        toast(tt('edit.undone', { files }), { tone: 'info' });
      },
    },
  });
}

// -- texts: the keys of the selected element and of what it holds (data-i18n, data-i18n-attr), the one clicked first
function textKeysOf(element: HTMLElement) {
  const keys: TextKey[] = [];
  const add = (key: string | undefined, where: string) => key && !keys.some((item) => item.key === key) && keys.push({ key, where });
  for (const node of [element, ...element.querySelectorAll<HTMLElement>('[data-i18n], [data-i18n-attr]')]) {
    if (node.dataset.i18n) add(node.dataset.i18n, 'text');
    (node.dataset.i18nAttr ?? '').split(';').forEach((pair) => {
      const [attribute, key] = pair.split(':').map((part) => part.trim());
      add(key, attribute!);
    });
    if (keys.length >= 8) break;
  }
  return keys;
}

async function loadTexts(keys: TextKey[]) {
  const missing = keys.filter((item) => !textInfo.has(item.key));
  if (!missing.length) return;
  await Promise.all(missing.map(async (item) => {
    const response = await fetch(`/__texts?key=${encodeURIComponent(item.key)}&space=${encodeURIComponent(pageSpace)}`).catch(() => null);
    textInfo.set(item.key, response?.ok ? await response.json() as TextReading : { error: response ? await response.text() : tt('edit.texts.no-server') });
  }));
  render();
}

// The files of this page (or of this component's demo): a key used elsewhere is shared
const ownFolder = page.match(/^\/(pages|components)\/[\w-]+\//)?.[0].slice(1) ?? '';
const isShared = (uses: string[]) => uses.some((file) => !file.startsWith(ownFolder));
const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames([toolkitLanguage], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
};

function textsHtml() {
  if (!selected) return '';
  const keys = textKeysOf(selected);
  if (!keys.length) {
    const own = [...selected.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
    return own ? `<div class="tk-edit-mode__texts-note"><p class="tk-text-secondary">${icon('info', 'sm')} ${esc(tt('edit.texts.data'))}</p></div>` : '';
  }
  const changed = keys.some((item) => [...textChanges.values()].some((change) => change.key === item.key || change.key.startsWith(`${item.key}.`)));
  return `<details class="tk-group" data-group="texts"${OPEN_GROUPS.has('texts') ? ' open' : ''}>
    <summary class="tk-group__title">${icon('chevron-right', 'sm').replace('tk-icon ', 'tk-icon tk-group__chevron ')}<span>${esc(tt('edit.group.texts'))}</span>${changed ? '<span class="tk-edit-mode__dot"></span>' : ''}</summary>
    <div class="tk-group__body tk-edit-mode__texts">${keys.map(textKeyHtml).join('')}</div>
  </details>`;
}

function textKeyHtml({ key, where }: TextKey) {
  // an entry with an error holds nothing else, and is left before anything else is read
  const info = textInfo.get(key) as (TextReading & { error?: string }) | undefined;
  const head = `<p class="tk-edit-mode__text-key"><span class="tk-mono">${esc(key)}</span>${where !== 'text' ? `<span class="tk-text-muted">${esc(tt('edit.texts.attribute', { name: where }))}</span>` : ''}</p>`;
  if (!info) return `<div class="tk-edit-mode__text">${head}<p class="tk-text-muted">${esc(tt('edit.texts.loading'))}</p></div>`;
  if (info.error) return `<div class="tk-edit-mode__text">${head}<p class="tk-text-muted">${esc(info.error)}</p></div>`;
  const shared = isShared(info.uses);
  const uses = `<p class="tk-edit-mode__uses">${shared ? badge(tt('edit.texts.shared'), 'warning', true) : ''}<span class="tk-text-secondary" title="${esc(info.uses.join(', '))}">${esc(tt(info.uses.length === 1 ? 'edit.texts.uses.one' : 'edit.texts.uses.other', { n: info.uses.length }))}</span></p>`;
  const languages = [shownLanguage, ...info.languages.filter((lang) => lang !== shownLanguage)].filter((lang) => info.languages.includes(lang));
  const fields = info.forms.map((form) => languages.map((lang) => {
    const id = `${lang}|${form}`;
    const value = textChanges.get(id)?.value ?? info.values[form]![lang] ?? '';
    const suffix = form === key ? '' : ` · ${form.slice(key.length + 1)}`;
    const missing = info.values[form]![lang] === null && !textChanges.has(id);
    return `<label class="tk-edit-mode__text-field${textChanges.has(id) ? ' tk-edit-mode__text-field--changed' : ''}">
      <span class="tk-edit-mode__text-lang">${esc(languageName(lang))}<span class="tk-mono tk-text-muted">${esc(lang + suffix)}</span>${lang === shownLanguage ? badge(tt('edit.texts.shown'), 'neutral') : ''}</span>
      <textarea class="tk-input tk-input--sm tk-edit-mode__text-input" rows="${Math.min(4, Math.max(1, Math.ceil(value.length / 34)))}" data-text="${esc(id)}"${missing ? ` placeholder="${esc(tt('edit.texts.missing'))}"` : ''}>${esc(value)}</textarea>
    </label>`;
  }).join('')).join('');
  return `<div class="tk-edit-mode__text" data-text-key="${esc(key)}">${head}${uses}${fields}${shared ? `<p class="tk-edit-mode__hint tk-text-muted">${esc(tt('edit.texts.shared.hint'))}</p>` : ''}</div>`;
}

// Typing in a field: the change waits for Save, and shows at once in the page when it is the language shown
function changeText(field: HTMLTextAreaElement) {
  const [lang, key] = field.dataset.text!.split('|') as [string, string]; // "lang|key"
  const base = field.closest<HTMLElement>('[data-text-key]')!.dataset.textKey!;
  const info = textInfo.get(base) as TextReading; // a field is drawn only for a key that was read
  const before = info.values[key]![lang] as string | null;
  const value = field.value;
  if (value === (before ?? '')) textChanges.delete(field.dataset.text!);
  else textChanges.set(field.dataset.text!, { lang, key, value, before, shared: isShared(info.uses), uses: info.uses });
  field.closest('.tk-edit-mode__text-field')!.classList.toggle('tk-edit-mode__text-field--changed', textChanges.has(field.dataset.text!));
  previewText(lang, key, value || before || '');
  dispatchEvent(new CustomEvent('tk-unsaved', { detail: { count: unsaved() } }));
  if (selected) place(selection, selected, true);
}

// Puts a text in every element of the page that shows that key (and that plural form), in the language shown only
function previewText(lang: string, key: string, value: string | null) {
  if (lang !== shownLanguage || value === null) return;
  const rules = new Intl.PluralRules(lang);
  const fill = (args: Record<string, unknown>) => String(value).replace(/\{(\w+)\}/g, (match, name: string) => (name in args ? String(args[name]) : match));
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((element) => {
    const args: Record<string, unknown> = JSON.parse(element.dataset.i18nArgs ?? '{}'); // parsed, not checked
    const shown = 'count' in args ? `${element.dataset.i18n}.${rules.select(Number(args.count))}` : element.dataset.i18n;
    if (shown === key) element.textContent = fill(args);
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-attr]').forEach((element) => {
    element.dataset.i18nAttr!.split(';').forEach((pair) => {
      const [attribute, name] = pair.split(':').map((part) => part.trim());
      if (name === key) element.setAttribute(attribute!, fill({}));
    });
  });
}
