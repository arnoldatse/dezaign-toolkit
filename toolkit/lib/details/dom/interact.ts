// Design interactions: what a click does in the design, so the screens can be tried.
// Loaded by the runtime. Not part of any application.
//   [data-toggle-panel]  toggles the .dropdown-panel that follows it (closes on a click outside or Escape)
//   [data-overlay="/pages/x/?state=y"]  opens that page state as a modal over the current page (an iframe in embed mode)
//   [data-lang-select]   a <select> that switches the language
//   [data-lang="fr"]     switches the language
//   [data-goto="state"]  shows that state of the page (what a click leads to); [data-close] closes the overlay
// In an embedded page (?embed=1) the close button, Cancel and Escape tell the parent to close the overlay.
// The `!`: a trigger has a parent that holds its panel (what the design writes, not checked), a data-* attribute read is the one
// matched or tested just before, and a frame that has loaded has a window.

import { showInState } from '../../core/page-state.js';

// the key is that of details/storage/browser-preferences.ts, written here too: this module loads on every page of a design,
// screenshots included, and adds no module to them (ADR-0001, amendment DT-19b)
function switchLanguage(code: string) {
  localStorage.setItem('design.lang', code);
  const url = new URL(location.href);
  url.searchParams.set('lang', code);
  location.href = url.href;
}

const closePanels = (except: Element | null | undefined) =>
  document.querySelectorAll<HTMLElement>('[data-toggle-panel][aria-expanded="true"]').forEach((trigger) => {
    if (trigger === except) return;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.parentElement!.querySelector<HTMLElement>('.dropdown-panel, [data-panel]')!.hidden = true;
  });

document.addEventListener('click', (event) => {
  const trigger = (event.target as Element).closest?.<HTMLElement>('[data-toggle-panel]');
  if (!trigger && !(event.target as Element).closest?.('.dropdown-panel, [data-panel]')) closePanels(null);
  if (trigger) {
    closePanels(trigger);
    const open = trigger.getAttribute('aria-expanded') !== 'true';
    trigger.setAttribute('aria-expanded', String(open));
    const panel = trigger.parentElement!.querySelector<HTMLElement>('.dropdown-panel, [data-panel]')!;
    panel.hidden = !open;
    if (open) placeUnder(trigger, panel);
    return;
  }
  if ((event.target as Element).closest?.('[data-close-panel]')) {
    closePanels(null);
    return;
  }
  const go = (event.target as Element).closest?.<HTMLElement>('[data-goto]');
  if (go?.dataset.goto) {
    document.body.dataset.state = go.dataset.goto;
    showInState(document.querySelectorAll<HTMLElement>('[data-show-in]'), go.dataset.goto);
    return;
  }
  if ((event.target as Element).closest?.('[data-close]') && document.documentElement.dataset.embed) {
    parent.postMessage({ designOverlay: 'close' }, location.origin);
    return;
  }
  const lang = (event.target as Element).closest?.<HTMLElement>('[data-lang]');
  if (lang) {
    switchLanguage(lang.dataset.lang!);
    return;
  }
  const overlay = (event.target as Element).closest?.<HTMLElement>('[data-overlay]');
  if (overlay) {
    event.preventDefault();
    closePanels(null);
    openOverlay(overlay.dataset.overlay!);
    return;
  }
  if (document.documentElement.dataset.embed && isClosing(event.target as Element)) parent.postMessage({ designOverlay: 'close' }, location.origin);
});

// A fixed panel (the notifications) opens under its button: its right edge on the button's right edge, kept inside the window.
function placeUnder(trigger: Element, panel: HTMLElement) {
  if (getComputedStyle(panel).position !== 'fixed') return;
  panel.style.left = '';
  panel.style.right = '';
  const margin = 8;
  const anchor = trigger.getBoundingClientRect();
  const width = panel.offsetWidth;
  const left = Math.max(margin, Math.min(anchor.right - width, window.innerWidth - margin - width));
  panel.style.left = `${left}px`;
  panel.style.right = 'auto';
  if (panel.classList.contains('dropdown-panel')) {
    // a menu opens under its button, or above it when the window has no room below
    const below = anchor.bottom + margin / 2;
    panel.style.top = `${below + panel.offsetHeight > window.innerHeight ? Math.max(margin, anchor.top - margin / 2 - panel.offsetHeight) : below}px`;
  }
  // An ancestor with a backdrop filter becomes the reference of a fixed box: shift by what the browser actually did.
  const wanted = { left, top: parseFloat(panel.style.top || getComputedStyle(panel).top) };
  const placed = panel.getBoundingClientRect();
  panel.style.left = `${left - (placed.left - wanted.left)}px`;
  if (!Number.isNaN(wanted.top)) panel.style.top = `${wanted.top - (placed.top - wanted.top)}px`;
}

function isClosing(target: Element) {
  const button = target.closest('button, a');
  if (target.classList?.contains('dialog-backdrop')) return true;
  if (!button) return false;
  return Boolean(button.closest('.dialog__header')) || button.querySelector('[data-i18n="common.cancel"], [data-i18n="common.close"]') !== null;
}

function openOverlay(path: string) {
  if (document.querySelector('.design-overlay')) return;
  const url = new URL(path, location.origin);
  url.searchParams.set('embed', '1');
  url.searchParams.set('lang', document.documentElement.lang);
  const frame = document.createElement('iframe');
  frame.className = 'design-overlay';
  frame.src = url.href;
  frame.title = 'Overlay';
  document.body.append(frame);
  frame.addEventListener('load', () => frame.contentWindow!.focus());
}

const closeOverlay = () => document.querySelector('.design-overlay')?.remove();
window.addEventListener('message', (event: MessageEvent<{ designOverlay?: unknown } | null>) => event.origin === location.origin && event.data?.designOverlay === 'close' && closeOverlay());

document.addEventListener('change', (event) => {
  const select = (event.target as Element).closest?.<HTMLSelectElement>('[data-lang-select]');
  if (!select) return;
  switchLanguage(select.value);
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  closePanels(null);
  if (document.documentElement.dataset.embed) parent.postMessage({ designOverlay: 'close' }, location.origin);
  else closeOverlay();
});

// A fixed panel would drift away from its button when a list scrolls
document.addEventListener('scroll', (event) => !(event.target as Element).closest?.('.dropdown-panel, [data-panel]') && closePanels(null), true);
