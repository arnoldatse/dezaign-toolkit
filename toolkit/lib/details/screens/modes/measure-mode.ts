// Measure mode (toolbar: Measure, key M): hover an element to see its box (margin amber, padding green, content blue) and
// a short label; a click pins it and the right panel shows its values, each with the token it matches (spacing to --space-*,
// font size to --font-size-*, radius to --radius-*, colors to color tokens); with an element pinned, hovering another one
// shows the distance between them. Escape unpins. Design: design/pages/measure-mode (DC-001).
// The shoot can capture it: a scenario with "measure": true and a { "measure": selector } step (pins that element).
// The tokens are read before the module is loaded for whoever asked: setMeasuring and window.designMeasure are ready then.
// The element measured is typed as an HTML element: what is read of it, an SVG element has too.
// The `!`: an element or a data-* attribute read is one of the markup written here or by measure-html.ts.
import { cssLines, gapBetween, SPACING, tokenOf, toTenth } from '../../../core/measure.js';
import { tokenIndex } from '../../dom/tokens.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { esc, icon, toast } from '../../dom/ui.js';
import { closePanel, isTool, openPanel, ui } from '../../dom/ui-host.js';
import { describeHtml, edges, emptyPanelHtml, panelHtml, selectorOf, sidesOf, tokenChip, withToken } from './measure-html.js';

const index = await tokenIndex();
const layer = document.createElement('div');
layer.className = 'tk-measure';
layer.innerHTML = `
  <div class="tk-overlay-box tk-measure-box tk-measure-box--margin"></div>
  <div class="tk-overlay-box tk-measure-box tk-measure-box--padding"></div>
  <div class="tk-overlay-box tk-measure-box tk-measure-box--content"></div>
  <div class="tk-measure-mode__distance" hidden><span class="tk-measure-mode__distance-label"></span></div>
  <div class="tk-measure__label" role="status"></div>
  <p class="tk-measure__hint"></p>`;
// the six elements of the markup above
const [marginBox, paddingBox, contentBox, line, label, hint] = layer.children as unknown as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement];
let active = false;
let pinned: HTMLElement | null = null;

export function setMeasuring(on: boolean) {
  active = on;
  if (on) {
    ui.layer.append(layer);
    hint.innerHTML = `${icon('info', 'sm')}<span>${esc(tt('measure.hint'))}</span>`;
    if (!document.body.dataset.shot && !pinned) openPanel('right', emptyPanel());
    hint.hidden = Boolean(document.body.dataset.shot || pinned);
  } else {
    layer.remove();
    pinned = null;
    closePanel('right');
  }
}

document.addEventListener('mouseover', (event) => {
  if (!active || isTool(event.target) || !(event.target instanceof HTMLElement)) return;
  if (!pinned) return show(event.target);
  if (event.target !== pinned && !pinned.contains(event.target)) distance(pinned, event.target);
});
document.addEventListener('click', (event) => {
  if (!active || isTool(event.target)) return;
  event.preventDefault();
  event.stopPropagation();
  pin(event.target as HTMLElement);
}, true);
document.addEventListener('keydown', (event) => {
  if (!active || event.key !== 'Escape' || !pinned) return;
  event.stopPropagation(); // Escape unpins; a second Escape leaves the mode
  unpin();
});
addEventListener('scroll', () => active && pinned && show(pinned), true);
window.designMeasure = (selector) => {
  const element = document.querySelector<HTMLElement>(selector);
  if (element) pin(element);
  return Boolean(element);
};

function show(element: HTMLElement) {
  const style = getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  const [mt, mr, mb, ml] = edges(style, 'margin');
  const [pt, pr, pb, pl] = edges(style, 'padding');
  const [bt, br, bb, bl] = sidesOf((side) => parseFloat(style[`border${side}Width`]) || 0);
  const x = rect.left + scrollX;
  const y = rect.top + scrollY;
  place(marginBox, x - ml, y - mt, rect.width + ml + mr, rect.height + mt + mb);
  place(paddingBox, x + bl, y + bt, rect.width - bl - br, rect.height - bt - bb);
  place(contentBox, x + bl + pl, y + bt + pt, rect.width - bl - br - pl - pr, rect.height - bt - bb - pt - pb);
  if (!element.isConnected) return;
  // In a screenshot (no panel) the label carries every value with its token, for the development session
  label.innerHTML = document.body.dataset.shot && element === pinned ? describeHtml(element, style, rect, index) : `<strong>${esc(selectorOf(element))}</strong> · ${toTenth(rect.width)} × ${toTenth(rect.height)}`;
  label.classList.toggle('tk-measure__label--full', Boolean(document.body.dataset.shot && element === pinned));
  const below = rect.bottom + mb + 8 + label.offsetHeight < innerHeight;
  label.style.left = `${Math.max(scrollX + 8, Math.min(x, scrollX + innerWidth - label.offsetWidth - 8 - (document.documentElement.classList.contains('tk-dock-right') ? 320 : 0)))}px`;
  label.style.top = `${Math.max(scrollY + 8, below ? y + rect.height + mb + 8 : y - mt - 8 - label.offsetHeight)}px`;
  line.hidden = true;
}

function pin(element: HTMLElement) {
  if (!active) return;
  pinned = element;
  hint.hidden = true;
  if (!document.body.dataset.shot) openPanel('right', panelFor(element));
  // the panel narrows the page: the boxes are drawn once the page has its new width
  requestAnimationFrame(() => pinned === element && show(element));
}

function unpin() {
  pinned = null;
  line.hidden = true;
  [marginBox, paddingBox, contentBox].forEach((box) => place(box, 0, 0, 0, 0));
  label.textContent = '';
  hint.hidden = false;
  openPanel('right', emptyPanel());
}

function emptyPanel() {
  const panel = document.createElement('div');
  panel.innerHTML = emptyPanelHtml();
  return panel;
}

// The distance between two boxes: the vertical gap when one is above the other, else the horizontal gap
function distance(from: Element, to: Element) {
  const { axis, gap, x, y } = gapBetween(from.getBoundingClientRect(), to.getBoundingClientRect());
  place(line, x + scrollX, y + scrollY, axis === 'x' ? gap : 0, axis === 'y' ? gap : 0);
  line.dataset.axis = axis;
  line.querySelector('span')!.textContent = withToken(gap, tokenOf(index.lengths, `${gap}px`, SPACING), ' · ');
  line.hidden = false;
  const value = ui.root.querySelector('[data-measure-distance]');
  if (value) value.innerHTML = `<span class="tk-mono">${gap}</span>${tokenChip(tokenOf(index.lengths, `${gap}px`, SPACING))}<span class="tk-text-muted">${esc(tt('measure.distance.to', { element: selectorOf(to) }))}</span>`;
}

// the panel of the pinned element and its buttons
function panelFor(element: HTMLElement) {
  const style = getComputedStyle(element);
  const panel = document.createElement('div');
  panel.innerHTML = panelHtml(element, style, index);
  panel.addEventListener('click', async (event) => {
    if ((event.target as Element).closest('[data-unpin]')) return unpin();
    if ((event.target as Element).closest('[data-copy-css]')) {
      await navigator.clipboard?.writeText(cssOf(element, style));
      return toast(tt('measure.copied'));
    }
    if ((event.target as Element).closest('[data-edit-element]')) {
      const target = element;
      await (await import('../toolbar/toolbar-screen.js')).setMode('edit');
      (await import('./edit-mode.js')).selectElement(target);
    }
  });
  return panel;
}

// The declarations of the element, with their tokens where they match (Copy as CSS)
function cssOf(element: Element, style: CSSStyleDeclaration) {
  return `${selectorOf(element)} {\n${cssLines((property) => style.getPropertyValue(property), index).join('\n')}\n}`;
}

function place(element: HTMLElement, left: number, top: number, width: number, height: number) {
  Object.assign(element.style, { left: `${left}px`, top: `${top}px`, width: `${Math.max(0, width)}px`, height: `${Math.max(0, height)}px` });
}

// The swatches take their color once in the panel (a style set by script, never written in markup)
new MutationObserver(() => ui.root.querySelectorAll<HTMLElement>('[data-color]').forEach((swatch) => swatch.style.setProperty('--tk-measure-swatch', swatch.dataset.color!))).observe(ui.root, { childList: true, subtree: true });
