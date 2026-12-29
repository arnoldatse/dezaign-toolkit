// The markup of the Measure mode (measure-mode.ts): the panel with nothing pinned, the panel of the pinned element, and the
// full description of the label in a screenshot.
// The element measured is typed as an Element: an SVG element is measured too.
import { colorTokenOf, FONT_SIZES, hexOf, isTransparent, RADII, SPACING, tokenOf, toTenth, type TokenIndex } from '../../../core/measure.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { button, closeModeButton, esc, icon } from '../../dom/ui.js';

export type Side = 'Top' | 'Right' | 'Bottom' | 'Left';
/** What `read` gives of the four sides, from the top, clockwise. */
export const sidesOf = <Value>(read: (side: Side) => Value) => (['Top', 'Right', 'Bottom', 'Left'] as const).map((side) => read(side)) as [top: Value, right: Value, bottom: Value, left: Value];
export const edges = (style: CSSStyleDeclaration, prefix: 'margin' | 'padding') => sidesOf((side) => parseFloat(style[`${prefix}${side}`]) || 0);

/** The value, followed by its token when it has one. */
export const withToken = (value: string | number, token: string | undefined, separator = ' ') => (token ? `${value}${separator}${token}` : `${value}`);

const hasGap = (style: CSSStyleDeclaration) => /flex|grid/.test(style.display) && style.gap !== 'normal';

export function selectorOf(element: Element) {
  const classes = [...element.classList].slice(0, 2).map((name) => `.${name}`).join('');
  return `${element.tagName.toLowerCase()}${classes}`;
}

export const tokenChip = (name: string | undefined) => (name ? `<span class="tk-measure-mode__token tk-mono">${esc(name)}</span>` : '');

// Nothing pinned: the panel says how to measure
export function emptyPanelHtml() {
  return `<section class="tk-panel" aria-label="${esc(tt('measure.heading'))}">
    <header class="tk-panel__header"><div class="tk-panel__titles"><h2 class="tk-panel__heading">${esc(tt('measure.heading'))}</h2></div><div class="tk-panel__actions"><div>${closeModeButton()}</div></div></header>
    <div class="tk-panel__body"><div class="tk-empty-state"><span class="tk-empty-state__icon">${icon('measure', 'lg')}</span><h3>${esc(tt('measure.nothing.title'))}</h3><p class="tk-text-secondary">${esc(tt('measure.nothing.hint'))}</p></div></div>
  </section>`;
}

// -- the panel of the pinned element: box model, size, type, colors, radius, distance; Copy as CSS, Edit this element
export function panelHtml(element: Element, style: CSSStyleDeclaration, index: TokenIndex) {
  const rect = element.getBoundingClientRect();
  const [pt, pr, pb, pl] = edges(style, 'padding');
  const [mt, , , ml] = edges(style, 'margin');
  const background = isTransparent(style.backgroundColor) ? null : style.backgroundColor;
  const rows = [
    ['measure.size', `<span class="tk-mono">${toTenth(rect.width)} × ${toTenth(rect.height)}</span>`],
    ['measure.font', `<span class="tk-mono">${toTenth(parseFloat(style.fontSize))} / ${esc(style.fontWeight)}</span>${tokenChip(tokenOf(index.lengths, style.fontSize, FONT_SIZES))}`],
    ['measure.text-color', colorRow(style.color, index)],
    background && ['measure.background', colorRow(background, index)],
    parseFloat(style.borderTopLeftRadius) && ['measure.radius', `<span class="tk-mono">${toTenth(parseFloat(style.borderTopLeftRadius))}</span>${tokenChip(tokenOf(index.lengths, style.borderTopLeftRadius, RADII))}`],
    hasGap(style) && ['measure.gap', `<span class="tk-mono">${esc(style.gap)}</span>${tokenChip(tokenOf(index.lengths, style.rowGap, SPACING))}`],
    ['measure.distance', `<span class="tk-text-muted">${esc(tt('measure.distance.hint'))}</span>`, 'data-measure-distance'],
  ].filter(Boolean) as [key: string, value: string, attribute?: string][];
  const pad = (value: number) => withToken(toTenth(value), tokenOf(index.lengths, `${value}px`, SPACING), ' · ');
  return `<section class="tk-panel" aria-label="${esc(tt('measure.heading'))}">
    <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('measure.pinned'))}</p><h2 class="tk-panel__heading tk-mono">${esc(selectorOf(element))}</h2></div>
      <div class="tk-panel__actions"><div>${button({ label: tt('measure.unpin'), icon: 'pin', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-unpin' })}${closeModeButton()}</div></div></header>
    <div class="tk-panel__body">
      <div class="tk-measure-mode__section">
        <div class="tk-measure-mode__model" role="img" aria-label="${esc(tt('measure.box-model'))}">
          <span class="tk-measure-mode__layer tk-measure-mode__layer--margin"><span class="tk-measure-mode__tag">${esc(tt('measure.margin'))}</span><span class="tk-mono">${pad(mt)}${ml !== mt ? ` / ${pad(ml)}` : ''}</span>
            <span class="tk-measure-mode__layer tk-measure-mode__layer--border"><span class="tk-measure-mode__tag">${esc(tt('measure.border'))}</span><span class="tk-mono">${toTenth(parseFloat(style.borderTopWidth) || 0)}</span>
              <span class="tk-measure-mode__layer tk-measure-mode__layer--padding"><span class="tk-measure-mode__tag">${esc(tt('measure.padding'))}</span>
                <span class="tk-mono tk-measure-mode__pad">${pad(pt)}</span>
                <span class="tk-measure-mode__core tk-mono">${toTenth(rect.width - pl - pr)} × ${toTenth(rect.height - pt - pb)}</span>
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
}

// The full description of the label in a screenshot: size, margin, padding, gap, font, colors, border, radius, with tokens
export function describeHtml(element: Element, style: CSSStyleDeclaration, rect: DOMRect, index: TokenIndex) {
  const box = (prefix: 'margin' | 'padding') => {
    const values = sidesOf((side) => style[`${prefix}${side}`]);
    if (values.every((value) => value === '0px')) return null;
    const one = (value: string) => withToken(value, tokenOf(index.lengths, value, SPACING));
    return values.every((value) => value === values[0]) ? one(values[0]) : values.map(one).join(' ');
  };
  const color = (value: string) => withToken(hexOf(value), colorTokenOf(index.colors, value));
  const rows = [
    ['size', `${toTenth(rect.width)} × ${toTenth(rect.height)}`],
    ['margin', box('margin')],
    ['padding', box('padding')],
    ['gap', hasGap(style) ? withToken(style.gap, tokenOf(index.lengths, style.rowGap, SPACING)) : null],
    ['font', `${withToken(style.fontSize, tokenOf(index.lengths, style.fontSize, FONT_SIZES))} / ${style.lineHeight} · ${style.fontWeight}`],
    ['color', color(style.color)],
    ['background', isTransparent(style.backgroundColor) ? null : color(style.backgroundColor)],
    ['border', parseFloat(style.borderTopWidth) ? `${style.borderTopWidth} ${color(style.borderTopColor)}` : null],
    ['radius', parseFloat(style.borderTopLeftRadius) ? withToken(style.borderTopLeftRadius, tokenOf(index.lengths, style.borderTopLeftRadius, RADII)) : null],
  ].filter(([, value]) => value);
  return `<strong>${esc(selectorOf(element))}</strong>${rows.map(([name, value]) => `<span>${name}</span><span>${esc(value)}</span>`).join('')}`;
}

function colorRow(value: string, index: TokenIndex) {
  return `<span class="tk-measure-mode__swatch" data-color="${esc(value)}"></span><span class="tk-mono">${esc(hexOf(value))}</span>${tokenChip(colorTokenOf(index.colors, value))}`;
}
