// Measure mode (toolbar: Measure, key M): hover an element to see its box (margin amber, padding green, content blue) and
// a short label; a click pins it and the right panel shows its values, each with the token it matches (spacing to --space-*,
// font size to --font-size-*, radius to --radius-*, colors to color tokens); with an element pinned, hovering another one
// shows the distance between them. Escape unpins. Design: design/pages/measure-mode (DC-001).
// The shoot can capture it: a scenario with "measure": true and a { "measure": selector } step (pins that element).
// The element measured is typed as an HTML element: what is read of it, an SVG element has too.
// The `!`: an element or a data-* attribute read is one of the markup written here; a box has its four sides.
import { tt } from '/lib/toolkit-i18n.js';
import { button, closeModeButton, esc, icon, toast } from '/lib/ui.js';
import { closePanel, isTool, openPanel, ui } from '/lib/ui-host.js';
import { tokenIndex } from '/lib/tokens.js';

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

const SPACING = ['--space', '--layout', '--size'];
type Box = [top: number, right: number, bottom: number, left: number];
const edges = (style: CSSStyleDeclaration, prefix: 'margin' | 'padding') => (['Top', 'Right', 'Bottom', 'Left'] as const).map((side) => parseFloat(style[`${prefix}${side}`]) || 0) as Box;

function show(element: HTMLElement) {
  const style = getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  const [mt, mr, mb, ml] = edges(style, 'margin');
  const [pt, pr, pb, pl] = edges(style, 'padding');
  const [bt, br, bb, bl] = (['Top', 'Right', 'Bottom', 'Left'] as const).map((side) => parseFloat(style[`border${side}Width`]) || 0) as Box;
  const x = rect.left + scrollX;
  const y = rect.top + scrollY;
  place(marginBox, x - ml, y - mt, rect.width + ml + mr, rect.height + mt + mb);
  place(paddingBox, x + bl, y + bt, rect.width - bl - br, rect.height - bt - bb);
  place(contentBox, x + bl + pl, y + bt + pt, rect.width - bl - br - pl - pr, rect.height - bt - bb - pt - pb);
  if (!element.isConnected) return;
  // In a screenshot (no panel) the label carries every value with its token, for the development session
  label.innerHTML = document.body.dataset.shot && element === pinned ? describe(element, style, rect) : `<strong>${esc(selector(element))}</strong> · ${round(rect.width)} × ${round(rect.height)}`;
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

// Nothing pinned: the panel says how to measure
function emptyPanel() {
  const panel = document.createElement('div');
  panel.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('measure.heading'))}">
    <header class="tk-panel__header"><div class="tk-panel__titles"><h2 class="tk-panel__heading">${esc(tt('measure.heading'))}</h2></div><div class="tk-panel__actions"><div>${closeModeButton()}</div></div></header>
    <div class="tk-panel__body"><div class="tk-empty-state"><span class="tk-empty-state__icon">${icon('measure', 'lg')}</span><h3>${esc(tt('measure.nothing.title'))}</h3><p class="tk-text-secondary">${esc(tt('measure.nothing.hint'))}</p></div></div>
  </section>`;
  return panel;
}

// The distance between two boxes: the vertical gap when one is above the other, else the horizontal gap
function distance(from: Element, to: Element) {
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  let gap;
  if (a.bottom <= b.top || b.bottom <= a.top) {
    const [upper, lower] = a.top <= b.top ? [a, b] : [b, a];
    gap = Math.round(lower.top - upper.bottom);
    place(line, Math.max(a.left, b.left) + Math.min(a.width, b.width) / 2 + scrollX, upper.bottom + scrollY, 0, gap);
    line.dataset.axis = 'y';
  } else {
    const [first, second] = a.left <= b.left ? [a, b] : [b, a];
    gap = Math.max(0, Math.round(second.left - first.right));
    place(line, first.right + scrollX, Math.max(a.top, b.top) + Math.min(a.height, b.height) / 2 + scrollY, gap, 0);
    line.dataset.axis = 'x';
  }
  line.querySelector('span')!.textContent = `${gap}${tokenOf(`${gap}px`, SPACING) ? ` · ${tokenOf(`${gap}px`, SPACING)}` : ''}`;
  line.hidden = false;
  const value = ui.root.querySelector('[data-measure-distance]');
  if (value) value.innerHTML = `<span class="tk-mono">${gap}</span>${tokenChip(tokenOf(`${gap}px`, SPACING))}<span class="tk-text-muted">${esc(tt('measure.distance.to', { element: selector(to) }))}</span>`;
}

// -- the panel of the pinned element: box model, size, type, colors, radius, distance; Copy as CSS, Edit this element
function panelFor(element: HTMLElement) {
  const style = getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  const [pt, pr, pb, pl] = edges(style, 'padding');
  const [mt, , , ml] = edges(style, 'margin');
  const background = style.backgroundColor === 'rgba(0, 0, 0, 0)' ? null : style.backgroundColor;
  const rows = [
    ['measure.size', `<span class="tk-mono">${round(rect.width)} × ${round(rect.height)}</span>`],
    ['measure.font', `<span class="tk-mono">${round(parseFloat(style.fontSize))} / ${esc(style.fontWeight)}</span>${tokenChip(tokenOf(style.fontSize, ['--font-size']))}`],
    ['measure.text-color', colorRow(style.color)],
    background && ['measure.background', colorRow(background)],
    parseFloat(style.borderTopLeftRadius) && ['measure.radius', `<span class="tk-mono">${round(parseFloat(style.borderTopLeftRadius))}</span>${tokenChip(tokenOf(style.borderTopLeftRadius, ['--radius']))}`],
    /flex|grid/.test(style.display) && style.gap !== 'normal' && ['measure.gap', `<span class="tk-mono">${esc(style.gap)}</span>${tokenChip(tokenOf(style.rowGap, SPACING))}`],
    ['measure.distance', `<span class="tk-text-muted">${esc(tt('measure.distance.hint'))}</span>`, 'data-measure-distance'],
  ].filter(Boolean) as [key: string, value: string, attribute?: string][];
  const pad = (value: number) => `${round(value)}${tokenOf(`${value}px`, SPACING) ? ` · ${tokenOf(`${value}px`, SPACING)}` : ''}`;
  const panel = document.createElement('div');
  panel.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('measure.heading'))}">
    <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('measure.pinned'))}</p><h2 class="tk-panel__heading tk-mono">${esc(selector(element))}</h2></div>
      <div class="tk-panel__actions"><div>${button({ label: tt('measure.unpin'), icon: 'pin', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-unpin' })}${closeModeButton()}</div></div></header>
    <div class="tk-panel__body">
      <div class="tk-measure-mode__section">
        <div class="tk-measure-mode__model" role="img" aria-label="${esc(tt('measure.box-model'))}">
          <span class="tk-measure-mode__layer tk-measure-mode__layer--margin"><span class="tk-measure-mode__tag">${esc(tt('measure.margin'))}</span><span class="tk-mono">${pad(mt)}${ml !== mt ? ` / ${pad(ml)}` : ''}</span>
            <span class="tk-measure-mode__layer tk-measure-mode__layer--border"><span class="tk-measure-mode__tag">${esc(tt('measure.border'))}</span><span class="tk-mono">${round(parseFloat(style.borderTopWidth) || 0)}</span>
              <span class="tk-measure-mode__layer tk-measure-mode__layer--padding"><span class="tk-measure-mode__tag">${esc(tt('measure.padding'))}</span>
                <span class="tk-mono tk-measure-mode__pad">${pad(pt)}</span>
                <span class="tk-measure-mode__core tk-mono">${round(rect.width - pl - pr)} × ${round(rect.height - pt - pb)}</span>
                <span class="tk-mono tk-measure-mode__pad">${pad(pl)}${pr !== pl ? ` / ${pad(pr)}` : ''}</span>
              </span>
            </span>
          </span>
        </div>
      </div>
      <dl class="tk-measure-mode__values">${rows.map(([key, value, attribute]) => `<dt>${esc(tt(key))}</dt><dd${attribute ? ` ${attribute}` : ''}>${value}</dd>`).join('')}</dl>
    </div>
    <footer class="tk-panel__footer"><div>${button({ label: tt('measure.copy-css'), icon: 'copy', variant: 'quiet', size: 'sm', attrs: 'data-copy-css' })}${button({ label: tt('measure.edit'), icon: 'edit', size: 'sm', attrs: 'data-edit-element' })}</div></footer>
  </section>`;
  panel.addEventListener('click', async (event) => {
    if ((event.target as Element).closest('[data-unpin]')) return unpin();
    if ((event.target as Element).closest('[data-copy-css]')) {
      await navigator.clipboard?.writeText(cssOf(element, style));
      return toast(tt('measure.copied'));
    }
    if ((event.target as Element).closest('[data-edit-element]')) {
      const target = element;
      await (await import('/lib/toolbar.js')).setMode('edit');
      (await import('/lib/editor.js')).selectElement(target);
    }
  });
  return panel;
}

// The full description of the label in a screenshot: size, margin, padding, gap, font, colors, border, radius, with tokens
function describe(element: Element, style: CSSStyleDeclaration, rect: DOMRect) {
  const box = (prefix: 'margin' | 'padding') => {
    const values = (['Top', 'Right', 'Bottom', 'Left'] as const).map((side) => style[`${prefix}${side}`]);
    if (values.every((value) => value === '0px')) return null;
    const one = (value: string) => `${value}${tokenOf(value, SPACING) ? ` ${tokenOf(value, SPACING)}` : ''}`;
    return values.every((value) => value === values[0]) ? one(values[0]!) : values.map(one).join(' ');
  };
  const color = (value: string) => `${hex(value)}${(index.colors.get(value) ?? [])[0] ? ` ${(index.colors.get(value) ?? [])[0]}` : ''}`;
  const rows = [
    ['size', `${round(rect.width)} × ${round(rect.height)}`],
    ['margin', box('margin')],
    ['padding', box('padding')],
    ['gap', /flex|grid/.test(style.display) && style.gap !== 'normal' ? `${style.gap}${tokenOf(style.rowGap, SPACING) ? ` ${tokenOf(style.rowGap, SPACING)}` : ''}` : null],
    ['font', `${style.fontSize}${tokenOf(style.fontSize, ['--font-size']) ? ` ${tokenOf(style.fontSize, ['--font-size'])}` : ''} / ${style.lineHeight} · ${style.fontWeight}`],
    ['color', color(style.color)],
    ['background', style.backgroundColor === 'rgba(0, 0, 0, 0)' ? null : color(style.backgroundColor)],
    ['border', parseFloat(style.borderTopWidth) ? `${style.borderTopWidth} ${color(style.borderTopColor)}` : null],
    ['radius', parseFloat(style.borderTopLeftRadius) ? `${style.borderTopLeftRadius}${tokenOf(style.borderTopLeftRadius, ['--radius']) ? ` ${tokenOf(style.borderTopLeftRadius, ['--radius'])}` : ''}` : null],
  ].filter(([, value]) => value);
  return `<strong>${esc(selector(element))}</strong>${rows.map(([name, value]) => `<span>${name}</span><span>${esc(value)}</span>`).join('')}`;
}

function colorRow(value: string) {
  return `<span class="tk-measure-mode__swatch" data-color="${esc(value)}"></span><span class="tk-mono">${esc(hex(value))}</span>${tokenChip((index.colors.get(value) ?? [])[0])}`;
}

const tokenChip = (name: string | undefined) => (name ? `<span class="tk-measure-mode__token tk-mono">${esc(name)}</span>` : '');

function tokenOf(value: string, prefixes: string[]) {
  if (!value || value === '0px') return '';
  return (index.lengths.get(value) ?? []).find((name) => prefixes.some((prefix) => name.startsWith(prefix))) ?? '';
}

// The declarations of the element, with their tokens where they match (Copy as CSS)
function cssOf(element: Element, style: CSSStyleDeclaration) {
  const length = (property: string, prefixes: string[]) => {
    const value = style.getPropertyValue(property);
    const token = tokenOf(value, prefixes);
    return value && value !== '0px' ? `  ${property}: ${token ? `var(${token})` : value};` : null;
  };
  const color = (property: string) => {
    const value = style.getPropertyValue(property);
    const token = (index.colors.get(value) ?? [])[0];
    return value && value !== 'rgba(0, 0, 0, 0)' ? `  ${property}: ${token ? `var(${token})` : hex(value)};` : null;
  };
  const lines = [
    ...['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-bottom', 'gap'].map((property) => length(property, SPACING)),
    length('font-size', ['--font-size']),
    color('color'),
    color('background-color'),
    length('border-top-left-radius', ['--radius'])?.replace('border-top-left-radius', 'border-radius'),
  ].filter(Boolean);
  return `${selector(element)} {\n${lines.join('\n')}\n}`;
}

function hex(color: string) {
  const parts = color.match(/[\d.]+/g)?.slice(0, 3);
  return parts ? `#${parts.map((part) => Math.round(Number(part)).toString(16).padStart(2, '0')).join('')}` : color;
}

function selector(element: Element) {
  const classes = [...element.classList].slice(0, 2).map((name) => `.${name}`).join('');
  return `${element.tagName.toLowerCase()}${classes}`;
}

function place(element: HTMLElement, left: number, top: number, width: number, height: number) {
  Object.assign(element.style, { left: `${left}px`, top: `${top}px`, width: `${Math.max(0, width)}px`, height: `${Math.max(0, height)}px` });
}

const round = (value: number) => Math.round(value * 10) / 10;

// The swatches take their color once in the panel (a style set by script, never written in markup)
new MutationObserver(() => ui.root.querySelectorAll<HTMLElement>('[data-color]').forEach((swatch) => swatch.style.setProperty('--tk-measure-swatch', swatch.dataset.color!))).observe(ui.root, { childList: true, subtree: true });
