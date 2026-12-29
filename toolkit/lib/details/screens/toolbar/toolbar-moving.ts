// Moving the floating toolbar: by its grip (or the round button when it is collapsed) with a pointer or the keys, kept
// inside the window; the place itself is the view model's.
import { stylesReady } from '../../dom/ui-host.js';
import { arrowMove, menuShift, placeInside } from '../../../core/toolbar-place.js';
import type { ToolbarViewModel } from '../../../app/toolbar/view-model.js';

export interface ToolbarMoving {
  /** puts the toolbar back inside the window, where it was wanted */
  keepInside(): void;
  /** a menu of a moved toolbar stays inside the window (on a phone it would leave it by the left) */
  fitInWindow(menu: HTMLElement): void;
}

/** @param onDragStart what a drag that starts to move the toolbar closes */
export function startMoving(toolbar: HTMLElement, model: ToolbarViewModel, onDragStart: () => void): ToolbarMoving {
  // Puts the toolbar's top left corner at (x, y), inside the window; the menu opens below it in the upper half
  const place: Place = (x, y, persist) => {
    toolbar.classList.add('tk-floating-toolbar--placed');
    // measured at the window's left edge, at its natural width (near the right edge it would be squeezed and wrap)
    Object.assign(toolbar.style, { left: '0px', top: '0px', right: 'auto', bottom: 'auto', transform: 'none' }); // above every docked or narrow layout rule
    const box = toolbar.getBoundingClientRect();
    const { left, top, upper } = placeInside(x, y, box, { width: innerWidth, height: innerHeight });
    toolbar.style.left = `${left}px`;
    toolbar.style.top = `${top}px`;
    toolbar.classList.toggle('tk-floating-toolbar--upper', upper);
    if (persist) model.keepPlace({ left: parseFloat(toolbar.style.left), top: parseFloat(toolbar.style.top) });
  };
  const keepInside = () => {
    const wanted = model.wantedPlace;
    if (wanted) place(wanted.x, wanted.y, false);
  };
  const resetPlace = () => {
    model.resetPlace();
    toolbar.classList.remove('tk-floating-toolbar--placed', 'tk-floating-toolbar--upper');
    (['left', 'top', 'right', 'bottom', 'transform'] as const).forEach((property) => (toolbar.style[property] = ''));
  };

  if (model.restorePlace()) {
    // measured once its stylesheet is loaded (unstyled, its size is wrong); hidden until then so it does not jump
    toolbar.style.visibility = 'hidden';
    stylesReady.then(() => {
      keepInside();
      toolbar.style.visibility = '';
    });
  }
  listenToDrag(toolbar, model, place, onDragStart);
  listenToPlaceKeys(toolbar, place, resetPlace);
  addEventListener('resize', keepInside);

  return {
    keepInside,
    fitInWindow(menu) {
      menu.style.translate = '';
      if (!toolbar.classList.contains('tk-floating-toolbar--placed')) return;
      const box = menu.getBoundingClientRect();
      const shift = menuShift(box, innerWidth);
      if (shift) menu.style.translate = `${Math.round(shift)}px 0`;
    },
  };
}

type Place = (x: number, y: number, persist: boolean) => void;

function listenToDrag(toolbar: HTMLElement, model: ToolbarViewModel, place: Place, onDragStart: () => void) {
  // The pointer leaves the toolbar at once while dragging: its moves are followed on the window until it is released
  toolbar.addEventListener('pointerdown', (event) => {
    const handle = (event.target as Element).closest('[data-toolbar-grip], .tk-floating-toolbar__restore');
    if (!handle || event.button !== 0) return;
    const box = toolbar.getBoundingClientRect();
    model.startDrag({ pointer: event.pointerId, x: event.clientX, y: event.clientY, left: box.left, top: box.top });
    event.preventDefault(); // no text selection while dragging
    addEventListener('pointermove', follow, true);
    addEventListener('pointerup', stop, true);
    addEventListener('pointercancel', stop, true);
  });
  const follow = (event: PointerEvent) => {
    const to = model.dragTo(event.pointerId, event.clientX, event.clientY);
    if (!to) return;
    if (to.started) {
      toolbar.classList.add('tk-floating-toolbar--moving');
      onDragStart();
    }
    event.preventDefault();
    place(to.x, to.y, true);
  };
  const stop = (event: PointerEvent) => {
    const ended = model.endDrag(event.pointerId);
    if (!ended) return;
    if (ended.moved) {
      // the click that follows a drag of the round button does not open the toolbar
      setTimeout(() => model.forgetDrag(), 0);
      toolbar.classList.remove('tk-floating-toolbar--moving');
    }
    removeEventListener('pointermove', follow, true);
    removeEventListener('pointerup', stop, true);
    removeEventListener('pointercancel', stop, true);
  };
}

// a double click or Home on the grip puts the toolbar back, the arrows move it
function listenToPlaceKeys(toolbar: HTMLElement, place: Place, resetPlace: () => void) {
  toolbar.addEventListener('dblclick', (event) => (event.target as Element).closest('[data-toolbar-grip]') && resetPlace());
  toolbar.addEventListener('keydown', (event) => {
    if (!(event.target as Element).closest('[data-toolbar-grip], .tk-floating-toolbar__restore')) return;
    if (event.key === 'Home') {
      event.preventDefault();
      return resetPlace();
    }
    const move = arrowMove(event.key, event.shiftKey);
    if (!move) return;
    event.preventDefault();
    event.stopPropagation();
    const box = toolbar.getBoundingClientRect();
    place(box.left + move[0], box.top + move[1], true);
  });
}
