// The markup of the Edit mode (edit-mode.ts): the layers, the inspector with its texts and properties, and the body of the
// question before a change that spreads beyond the page.
// The element listed or selected is typed as an HTML element: what is read of it, an SVG element has too.
// The `!`: a text node has a textContent.
import type { TextChange, TextReading, StyleChange } from '../../../app/edit/ports.js';
import type { EditViewModel, TextEntry } from '../../../app/edit/view-model.js';
import { GROUPS, isComponentSheet, isRawColor, isRawValue, isSharedSheet, KIND, shownDeclaration, valueOptions, type Property } from '../../../core/style-target.js';
import { toolkitLanguage, tt } from '../../dom/toolkit-i18n.js';
import { badge, button, closeModeButton, esc, icon } from '../../dom/ui.js';
import { isTool } from '../../dom/ui-host.js';
import { nameOf, textKeysOf, type Target, type TextKey } from './edit-page.js';

export function layersHtml(tree: string) {
  return `<section class="tk-panel" aria-label="${esc(tt('edit.layers'))}">
    <header class="tk-panel__header tk-edit-mode__layers-head"><h2 class="tk-eyebrow">${esc(tt('edit.layers'))}</h2><span class="tk-text-muted tk-mono">main</span></header>
    <div class="tk-panel__body"><ul class="tk-edit-mode__tree">${tree}</ul></div>
  </section>`;
}

/** The elements under `root` that are shown; `nodes` is filled with the element of each `data-node`. */
export function treeHtml(root: Element, depth: number, nodes: Map<string, HTMLElement>, selected: HTMLElement | null): string {
  if (depth > 14) return '';
  return [...root.children as HTMLCollectionOf<HTMLElement>]
    .filter((element) => !isTool(element) && !['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE'].includes(element.tagName) && element.getClientRects().length)
    .map((element) => {
      const id = String(nodes.size + 1);
      nodes.set(id, element);
      const cls = element.classList[0];
      const text = element.children.length ? '' : element.textContent.trim().slice(0, 24);
      const children = element.children.length && (depth < 3 || element.contains(selected)) ? treeHtml(element, depth + 1, nodes, selected) : '';
      return `<li><button type="button" class="tk-edit-mode__layer tk-edit-mode__layer--d${Math.min(depth, 3)}" data-node="${id}" aria-current="${element === selected}"><span class="tk-edit-mode__tag tk-mono">${esc(element.tagName.toLowerCase())}</span>${cls ? `<span class="tk-edit-mode__class tk-mono">.${esc(cls)}</span>` : ''}${text ? `<span class="tk-edit-mode__layer-text">${esc(text)}</span>` : ''}</button></li>${children}`;
    })
    .join('');
}

export function emptyInspectorHtml() {
  return `<section class="tk-panel" aria-label="${esc(tt('edit.inspector'))}"><header class="tk-panel__header"><div class="tk-panel__titles"><h2 class="tk-panel__heading">${esc(tt('edit.inspector'))}</h2></div><div class="tk-panel__actions"><div>${closeModeButton()}</div></div></header>
      <div class="tk-panel__body"><div class="tk-empty-state"><span class="tk-empty-state__icon">${icon('cursor', 'lg')}</span><h3>${esc(tt('edit.nothing.title'))}</h3><p class="tk-text-secondary">${esc(tt('edit.nothing.hint'))}</p></div></div></section>`;
}

export function inspectorHtml(model: EditViewModel, selected: HTMLElement, target: Target | null) {
  const classes = [...selected.classList];
  const uses = target ? document.querySelectorAll(`.${CSS.escape(target.cls)}`).length : 0;
  const notes = target ? [
    isComponentSheet(target.file) && badge(tt('edit.component'), 'accent', true),
    isSharedSheet(target.file) && badge(tt('edit.shared'), 'warning', true),
    target.created && badge(tt('edit.new-rule'), 'neutral'),
    target.overrides?.length && `<span class="tk-text-muted">${esc(tt('edit.override', { files: target.overrides.join(', ') }))}</span>`,
  ].filter(Boolean).join('') : '';
  return `<section class="tk-panel" aria-label="${esc(tt('edit.inspector'))}">
    <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('edit.inspector'))}</p><h2 class="tk-panel__heading tk-mono">${esc(nameOf(selected))}</h2></div><div class="tk-panel__actions"><div>${closeModeButton()}</div></div></header>
    <div class="tk-panel__body">
      ${textsHtml(model, selected)}
      ${target ? `<div class="tk-edit-mode__target">
        <p class="tk-eyebrow">${esc(tt('edit.target.class'))}</p>
        <div class="tk-chips" role="group" aria-label="${esc(tt('edit.target.class'))}">${classes.map((cls) => `<button type="button" class="tk-chip tk-mono" data-class="${esc(cls)}" aria-pressed="${cls === target.cls}">.${esc(cls)}</button>`).join('')}</div>
        <p class="tk-edit-mode__file">${icon(isComponentSheet(target.file) ? 'component' : 'page', 'sm')}<span class="tk-mono">${esc(target.file)}</span></p>
        <p class="tk-edit-mode__uses">${notes}<span class="tk-text-secondary">${esc(tt(uses === 1 ? 'edit.uses.one' : 'edit.uses.other', { n: uses }))}</span></p>
      </div>
      <div class="tk-edit-mode__filter"><div class="tk-search"><span class="tk-search__icon">${icon('search', 'sm')}</span><input class="tk-input tk-input--sm" type="search" data-filter value="${esc(model.query)}" placeholder="${esc(tt('edit.filter'))}" aria-label="${esc(tt('edit.filter'))}"></div></div>
      ${GROUPS.map(([group, properties]) => groupHtml(model, selected, target, group, properties)).join('')}`
      : `<div class="tk-empty-state"><span class="tk-empty-state__icon">${icon('info', 'lg')}</span><p class="tk-text-secondary">${esc(tt('edit.no-class'))}</p></div>`}
    </div>
  </section>`;
}

function groupHtml(model: EditViewModel, selected: HTMLElement, target: Target, group: string, properties: readonly Property[]) {
  const changed = properties.some(([property]) => model.isChanged(target, property));
  return `<details class="tk-group" data-group="${group}"${model.isGroupOpen(group) ? ' open' : ''}>
    <summary class="tk-group__title">${icon('chevron-right', 'sm').replace('tk-icon ', 'tk-icon tk-group__chevron ')}<span>${esc(tt(`edit.group.${group}`))}</span>${changed ? '<span class="tk-edit-mode__dot"></span>' : ''}</summary>
    <div class="tk-group__body">${properties.map(([property, kind]) => rowHtml(model, selected, target, property, kind)).join('')}</div>
  </details>`;
}

// One property: its declared value (a token or a raw value) or the computed one (muted), the resolved value, a picker
function rowHtml(model: EditViewModel, selected: HTMLElement, target: Target, property: string, kind: Property[1]) {
  const declared = target.rule?.style.getPropertyValue(property).trim() ?? '';
  const computed = getComputedStyle(selected).getPropertyValue(property).trim();
  const raw = isRawValue(declared);
  const state = raw ? ' tk-token-field--raw' : model.isChanged(target, property) ? ' tk-token-field--changed' : '';
  const options = valueOptions(property, kind, model.tokens);
  const isColor = kind === 'color';
  const lead = isColor ? `<span class="tk-token-field__swatch" data-swatch="${esc(computed)}"></span>` : `<span class="tk-token-field__glyph">${icon(kind === 'spacing' || kind === 'size' || kind === 'radius' ? 'measure' : 'layers', 'sm')}</span>`;
  const shown = shownDeclaration(declared || computed);
  return `<div class="tk-token-field-host" data-prop-row="${property}"><div class="tk-token-field${state}">
    <span class="tk-token-field__label tk-mono">${property}</span>
    <div class="tk-token-field__control">
      <button type="button" class="tk-token-field__value" aria-haspopup="listbox" aria-expanded="false" data-picker="${property}">${lead}<span class="tk-token-field__token${declared ? '' : ' tk-text-muted'}">${esc(shown.slice(0, 40))}</span><span class="tk-token-field__resolved">${declared.startsWith('var(') ? esc(computed.slice(0, 18)) : ''}</span>${icon('chevron-down', 'sm')}</button>
      <ul class="tk-token-field__list" role="listbox" hidden data-list="${property}">
        <li class="tk-token-field__free"><input class="tk-input tk-input--sm tk-token-field__input tk-mono" data-free="${property}" value="${esc(declared)}" placeholder="${esc(tt('edit.free'))}" aria-label="${esc(tt('edit.value', { property }))}"></li>
        ${kind === 'gradient' ? gradientHtml(model.tokens, property) : ''}
        ${declared ? `<li role="option" class="tk-token-field__option" data-value="" aria-selected="false"><span class="tk-token-field__token">${esc(tt('edit.remove'))}</span></li>` : ''}
        ${options.map((value) => `<li role="option" class="tk-token-field__option" data-value="${esc(value)}" aria-selected="${value === declared}">${isColor ? `<span class="tk-token-field__swatch" data-swatch="${esc(value)}"></span>` : ''}<span class="tk-token-field__token">${esc(value)}</span></li>`).join('')}
      </ul>
    </div>
    ${raw ? `<p class="tk-token-field__hint">${icon('warning', 'sm')}<span>${esc(tt(isRawColor(declared) ? 'edit.raw-color' : 'edit.raw-size'))}</span></p>` : ''}
  </div></div>`;
}

// The gradient helper (background-image): two color tokens and an angle
function gradientHtml(tokens: readonly string[], property: string) {
  const colors = tokens.filter((tokenName) => KIND.color.test(tokenName));
  const select = (field: string) => `<select class="tk-input tk-input--sm" data-gradient-${field}>${colors.map((tokenName) => `<option>var(${tokenName})</option>`).join('')}</select>`;
  return `<li class="tk-token-field__free tk-edit-mode__gradient"><span class="tk-eyebrow">${esc(tt('edit.gradient'))}</span>${select('from')}${select('to')}<select class="tk-input tk-input--sm" data-gradient-angle><option>180deg</option><option>135deg</option><option>90deg</option><option>45deg</option></select>${button({ label: tt('edit.apply'), size: 'sm', attrs: `data-gradient="${property}"` })}</li>`;
}

const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames([toolkitLanguage], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
};

function textsHtml(model: EditViewModel, selected: HTMLElement) {
  const keys = textKeysOf(selected);
  if (!keys.length) {
    const own = [...selected.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
    return own ? `<div class="tk-edit-mode__texts-note"><p class="tk-text-secondary">${icon('info', 'sm')} ${esc(tt('edit.texts.data'))}</p></div>` : '';
  }
  const changed = keys.some((item) => model.isKeyChanged(item.key));
  return `<details class="tk-group" data-group="texts"${model.isGroupOpen('texts') ? ' open' : ''}>
    <summary class="tk-group__title">${icon('chevron-right', 'sm').replace('tk-icon ', 'tk-icon tk-group__chevron ')}<span>${esc(tt('edit.group.texts'))}</span>${changed ? '<span class="tk-edit-mode__dot"></span>' : ''}</summary>
    <div class="tk-group__body tk-edit-mode__texts">${keys.map((key) => textKeyHtml(model, key)).join('')}</div>
  </details>`;
}

// why a key has no field: not read yet, or what the reading answered
function textNote(entry: TextEntry | undefined): string | null {
  if (!entry) return tt('edit.texts.loading');
  if ('unreachable' in entry) return tt('edit.texts.no-server');
  // a refusal that says nothing is drawn as a key that was read, which fails
  return 'error' in entry && entry.error ? entry.error : null;
}

function textKeyHtml(model: EditViewModel, { key, where }: TextKey) {
  const entry = model.textEntry(key);
  const head = `<p class="tk-edit-mode__text-key"><span class="tk-mono">${esc(key)}</span>${where !== 'text' ? `<span class="tk-text-muted">${esc(tt('edit.texts.attribute', { name: where }))}</span>` : ''}</p>`;
  const note = textNote(entry);
  if (note !== null) return `<div class="tk-edit-mode__text">${head}<p class="tk-text-muted">${esc(note)}</p></div>`;
  const info = entry as TextReading; // an entry without a note was read
  const shared = model.isShared(info.uses);
  const uses = `<p class="tk-edit-mode__uses">${shared ? badge(tt('edit.texts.shared'), 'warning', true) : ''}<span class="tk-text-secondary" title="${esc(info.uses.join(', '))}">${esc(tt(info.uses.length === 1 ? 'edit.texts.uses.one' : 'edit.texts.uses.other', { n: info.uses.length }))}</span></p>`;
  const languages = model.languagesOf(info);
  const fields = info.forms.map((form) => languages.map((lang) => {
    const id = `${lang}|${form}`;
    const value = model.textValue(info, form, lang);
    const suffix = form === key ? '' : ` · ${form.slice(key.length + 1)}`;
    const missing = model.isMissing(info, form, lang);
    return `<label class="tk-edit-mode__text-field${model.hasTextChange(id) ? ' tk-edit-mode__text-field--changed' : ''}">
      <span class="tk-edit-mode__text-lang">${esc(languageName(lang))}<span class="tk-mono tk-text-muted">${esc(lang + suffix)}</span>${lang === model.language ? badge(tt('edit.texts.shown'), 'neutral') : ''}</span>
      <textarea class="tk-input tk-input--sm tk-edit-mode__text-input" rows="${Math.min(4, Math.max(1, Math.ceil(value.length / 34)))}" data-text="${esc(id)}"${missing ? ` placeholder="${esc(tt('edit.texts.missing'))}"` : ''}>${esc(value)}</textarea>
    </label>`;
  }).join('')).join('');
  return `<div class="tk-edit-mode__text" data-text-key="${esc(key)}">${head}${uses}${fields}${shared ? `<p class="tk-edit-mode__hint tk-text-muted">${esc(tt('edit.texts.shared.hint'))}</p>` : ''}</div>`;
}

/** The body of the question before a save whose styles or texts spread beyond the page. */
export function spreadHtml(spreading: readonly StyleChange[], sharedTexts: readonly TextChange[]) {
  const files = [...new Set(spreading.map((change) => change.file))];
  const styles = spreading.length ? `<p class="tk-edit-mode__file">${icon('component', 'sm')}<span class="tk-mono">${esc(files.join(', '))}</span></p><ul class="tk-edit-mode__diff tk-mono">${spreading.map((change) => `<li><span class="tk-text-muted">${esc(change.selector)} ${esc(change.property)}</span> ${esc(change.before || '—')} → <strong>${esc(change.value || '—')}</strong></li>`).join('')}</ul>` : '';
  const words = sharedTexts.length ? `<p>${esc(tt('edit.texts.shared.body'))}</p><ul class="tk-edit-mode__diff">${sharedTexts.map((change) => `<li><span class="tk-text-muted tk-mono">${esc(change.key)} · ${esc(change.lang)}</span> ${esc(change.before ?? '—')} → <strong>${esc(change.value)}</strong><br><span class="tk-text-muted">${esc(tt('edit.texts.used-in', { files: change.uses.join(', ') }))}</span></li>`).join('')}</ul>` : '';
  return `${spreading.length ? `<p>${esc(tt('edit.shared.body'))}</p>${styles}` : ''}${words}`;
}
