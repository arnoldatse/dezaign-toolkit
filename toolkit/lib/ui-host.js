// The toolkit's interface on a page of the design (toolbar, side panels, pins, measure boxes, dialogs, toasts) lives in
// one shadow root, so the design's styles never reach it and its styles never reach the design.
//   ui.root          the shadow root's container (.tk-ui); ui.layer: the layer in page coordinates (pins, outlines, boxes)
//   openPanel(side, element)   'left' or 'right': a docked panel; the page makes room for it (like a narrower window)
//   closePanel(side)
import { applyAppearance, setUiRoot } from '/lib/ui.js';

const host = document.createElement('div');
host.className = 'tk-host';
host.setAttribute('data-tk-host', '');
const shadow = host.attachShadow({ mode: 'open' });
shadow.innerHTML = `<link rel="stylesheet" href="/lib/toolkit.css"><link rel="stylesheet" href="/lib/runtime.css"><div class="tk-ui"><div class="tk-layer"></div></div>`;
document.body.append(host);
applyAppearance(host);

export const ui = { host, shadow, root: shadow.querySelector('.tk-ui'), layer: shadow.querySelector('.tk-layer') };
// The toolkit's stylesheets in the shadow root are loaded (the screenshots wait for them before measuring)
export const stylesReady = Promise.all([...shadow.querySelectorAll('link')].map((link) => new Promise((done) => (link.sheet ? done() : link.addEventListener('load', done, { once: true }) || link.addEventListener('error', done, { once: true })))));
setUiRoot(ui.root);

// The page gives room to a docked panel: html gets a padding on that side (in the document, outside the shadow root)
document.head.insertAdjacentHTML('beforeend', `<style data-tk-dock>
  html.tk-dock-left { padding-left: 264px !important; }
  html.tk-dock-right { padding-right: 320px !important; }
  html.tk-dock-left, html.tk-dock-right { box-sizing: border-box; }
  @media (max-width: 1023px) { html.tk-dock-left { padding-left: 0 !important; } html.tk-dock-right { padding-right: 0 !important; padding-bottom: 45vh !important; } }
</style>`);

const panels = {};
export function openPanel(side, element) {
  closePanel(side);
  element.classList.add('tk-dock', `tk-dock--${side}`);
  ui.root.append(element);
  panels[side] = element;
  document.documentElement.classList.add(`tk-dock-${side}`);
  host.classList.add(`tk-host--${side}`);
  dispatchEvent(new Event('resize'));
  return element;
}

export function closePanel(side) {
  panels[side]?.remove();
  delete panels[side];
  document.documentElement.classList.remove(`tk-dock-${side}`);
  host.classList.remove(`tk-host--${side}`);
  dispatchEvent(new Event('resize'));
}

export const panelOf = (side) => panels[side] ?? null;

// An element of the toolkit (the event comes from inside the shadow root: its target is the host)
export const isTool = (target) => target === host || Boolean(target?.closest?.('[data-tk-host], .design-overlay'));
