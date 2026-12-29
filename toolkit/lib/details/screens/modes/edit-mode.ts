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
// Its state and its rules are in app/edit/view-model.ts; here are the page's events, the panels and the live rules.
// The element selected or pointed at is typed as an HTML element: what is read of it, an SVG element has too.
// The `!`: an element or a data-* attribute read is one of the markup written here or by edit-html.ts, or of the selector just
// matched; a change of a style comes from apply, which kept the rule of its id; a text is typed through changeText, which
// kept its field; the filter is typed in the inspector, which is then the right panel.
import { ReadDesignConfigUseCase, ReadTokensUseCase } from '../../../app/design/use-cases.js';
import { ReadTextUseCase, SetStyleUseCase, SetTextUseCase } from '../../../app/edit/use-cases.js';
import { EditViewModel } from '../../../app/edit/view-model.js';
import { HttpClient } from '../../http/http-client.js';
import { HttpDesignSource } from '../../http/http-design-source.js';
import { HttpStyleRepository } from '../../http/http-styles.js';
import { HttpTextRepository } from '../../http/http-texts.js';
import { BrowserTabMemory } from '../../storage/tab-memory.js';
import { notifier } from '../../dom/notifier.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { confirmDialog } from '../../dom/ui.js';
import { closePanel, isTool, openPanel, panelOf, ui } from '../../dom/ui-host.js';
import { emptyInspectorHtml, inspectorHtml, layersHtml, spreadHtml, treeHtml } from './edit-html.js';
import { placeBox } from './place-box.js';
import { nameOf, ownTarget, previewText, targetFor, textKeysOf, type Target } from './edit-page.js';

const http = new HttpClient((url, init) => fetch(url, init));
const source = new HttpDesignSource(http);
const texts = new HttpTextRepository(http);
const shownLanguage = document.documentElement.lang;
const model = new EditViewModel(
  { path: location.pathname, language: shownLanguage },
  {
    readTokens: new ReadTokensUseCase(source),
    readConfig: new ReadDesignConfigUseCase(source),
    setStyle: new SetStyleUseCase(new HttpStyleRepository(http)),
    readText: new ReadTextUseCase(texts),
    setText: new SetTextUseCase(texts),
    tab: new BrowserTabMemory(sessionStorage),
    questions: {
      confirmSpread: (styles, shared) => confirmDialog({ heading: tt('edit.shared.heading'), body: spreadHtml(styles, shared), action: tt('edit.shared.confirm'), tone: 'warning' }),
    },
    notifier,
  },
);
let selected: HTMLElement | null = null;
let target: Target | null = null;
let typedField: HTMLTextAreaElement | null = null; // the field typed in, for the signal the model sends at once
const rules = new Map<string, CSSStyleRule>(); // the live rules changed, by "file|selector|property"

const outline = document.createElement('div');
outline.className = 'tk-overlay-box tk-overlay-box--hover';
outline.hidden = true;
const selection = document.createElement('div');
selection.className = 'tk-overlay-box tk-overlay-box--selected';
selection.hidden = true;
selection.innerHTML = '<span class="tk-overlay-box__label"></span>';

export const setEditing = (on: boolean) => model.setEditing(on);

export function selectElement(element: HTMLElement | null | undefined) {
  if (!model.editing || !element) return;
  selected = element;
  target = ownTarget(model, element);
  render();
  loadTexts(element);
}

const loadTexts = (element: HTMLElement) => model.loadTexts(textKeysOf(element).map((item) => item.key));

model.shown.on(() => {
  outline.hidden = true;
  if (model.editing) {
    ui.layer.append(outline, selection);
    render();
  } else {
    outline.remove();
    selection.remove();
    closePanel('left');
    closePanel('right');
  }
});
model.changed.on(render);
model.styled.on(({ id, property, value }) => {
  const rule = rules.get(id)!;
  if (value) rule.style.setProperty(property, value);
  else rule.style.removeProperty(property);
});
// a text typed marks its field, shows at once, is counted, and may move the selected element
model.typed.on(({ id, lang, key, value }) => {
  typedField!.closest('.tk-edit-mode__text-field')!.classList.toggle('tk-edit-mode__text-field--changed', model.hasTextChange(id));
  previewText(shownLanguage, lang, key, value);
  countUnsaved();
  if (selected) place(selection, selected, true);
});
model.texted.on(({ lang, key, value }) => previewText(shownLanguage, lang, key, value));
model.reread.on(() => {
  if (selected) loadTexts(selected);
});
model.filtered.on(() => filterRows(panelOf('right')!));

document.addEventListener('mouseover', (event) => {
  if (!model.editing || isTool(event.target) || !(event.target instanceof HTMLElement)) return;
  place(outline, event.target);
});
document.addEventListener('click', (event) => {
  if (!model.editing || isTool(event.target)) return;
  event.preventDefault();
  event.stopPropagation();
  // a text inside an element without a class (a label's span) selects the nearest element that has one
  let element = event.target as HTMLElement;
  while (!element.classList.length && element.parentElement && element.parentElement !== document.body) element = element.parentElement;
  selectElement(element.classList.length ? element : event.target as HTMLElement);
}, true);
addEventListener('resize', () => model.editing && selected && place(selection, selected, true));
addEventListener('scroll', () => model.editing && selected && place(selection, selected, true), true);
addEventListener('tk-save', () => model.editing && model.save());
addEventListener('tk-discard', () => model.editing && model.discard());
addEventListener('keydown', (event) => {
  if (!model.editing || !(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  if (key === 's') {
    event.preventDefault();
    if (model.unsaved) model.save();
  }
  // Ctrl Z: the last unsaved change is taken back (not while typing in a field: the field's own undo)
  if (key === 'z' && model.hasStyleChanges && !event.composedPath().some((node) => node instanceof HTMLElement && node.matches('input, textarea'))) {
    event.preventDefault();
    model.undoLast();
  }
});
addEventListener('beforeunload', (event) => model.unsaved && event.preventDefault());

function place(box: HTMLElement, element: Element, withLabel = false) {
  const rect = placeBox(box, element);
  if (!withLabel) return;
  box.classList.toggle('tk-overlay-box--label-below', rect.top < 32);
  box.classList.toggle('tk-overlay-box--label-end', rect.left + 280 > innerWidth - (document.documentElement.classList.contains('tk-dock-right') ? 320 : 0));
  box.querySelector('.tk-overlay-box__label')!.textContent = `${nameOf(element)} · ${Math.round(rect.width)} × ${Math.round(rect.height)}`;
}

const countUnsaved = () => dispatchEvent(new CustomEvent('tk-unsaved', { detail: { count: model.unsaved } }));

// -- the panels: the layers at the left, the inspector at the right
function render() {
  if (!model.editing) return;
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
  countUnsaved();
}

function renderLayers() {
  const nodes = new Map<string, HTMLElement>();
  const panel = document.createElement('div');
  panel.innerHTML = layersHtml(treeHtml(document.querySelector('main') ?? document.body, 0, nodes, selected));
  panel.addEventListener('click', (event) => {
    const layer = (event.target as Element).closest<HTMLElement>('[data-node]');
    if (layer) selectElement(nodes.get(layer.dataset.node!));
  });
  openPanel('left', panel);
  panel.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'center' });
}

function renderInspector() {
  const panel = document.createElement('div');
  if (!selected) {
    panel.innerHTML = emptyInspectorHtml();
    return void openPanel('right', panel);
  }
  panel.innerHTML = inspectorHtml(model, selected, target);
  panel.addEventListener('click', onInspectorClick);
  panel.addEventListener('keydown', onInspectorKey);
  panel.addEventListener('input', (event) => {
    if ((event.target as Element).matches('[data-text]')) return changeText(event.target as HTMLTextAreaElement);
    if ((event.target as Element).matches('[data-filter]')) model.filter((event.target as HTMLInputElement).value);
  });
  panel.addEventListener('toggle', (event) => {
    const group = (event.target as Element).closest?.<HTMLDetailsElement>('details[data-group]');
    if (group) model.setGroupOpen(group.dataset.group!, group.open);
  }, true);
  openPanel('right', panel);
  filterRows(panel);
  panel.querySelectorAll<HTMLElement>('[data-swatch]').forEach((swatch) => swatch.style.setProperty('--tk-token-field-swatch', swatch.dataset.swatch!));
}

function filterRows(panel: HTMLElement) {
  panel.querySelectorAll<HTMLElement>('[data-prop-row]').forEach((row) => (row.hidden = model.hides(row.dataset.propRow!)));
  panel.querySelectorAll<HTMLDetailsElement>('details[data-group]:not([data-group="texts"])').forEach((group) => {
    group.hidden = !group.querySelector('[data-prop-row]:not([hidden])');
    if (model.query && !group.hidden) group.open = true;
  });
}

function onInspectorClick(event: Event) {
  const chip = (event.target as Element).closest<HTMLElement>('[data-class]');
  if (chip) {
    target = targetFor(model, chip.dataset.class!, selected);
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
  if (!target?.rule) return model.refuseMissingSheet(target?.file);
  rules.set(`${target.file}|.${target.cls}|${property}`, target.rule);
  model.applyStyle(target, property, value, target.rule.style.getPropertyValue(property).trim());
}

// Typing in a field: the change waits for Save, and shows at once in the page when it is the language shown
function changeText(field: HTMLTextAreaElement) {
  const [lang, form] = field.dataset.text!.split('|') as [string, string]; // "lang|key"
  typedField = field;
  model.typeText(field.closest<HTMLElement>('[data-text-key]')!.dataset.textKey!, lang, form, field.value);
}
