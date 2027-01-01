// What the two canvases listen to alike: the redraws of their view model, the clicks on the shell's parts, the keys, the
// texts typed in the inspector, the folders of the list, the area of the board and the leaving of the page.
// The `!`: an element asked for is in the markup of index.html or in what was just drawn; a data-* attribute read is the one
// of the selector just matched.
import type { Order } from '../../../core/canvas-geometry.js';
import { ALL_PARTS } from '../../../app/shared/canvas/view-model.js';
import type { CanvasViewModel, Part } from '../../../app/shared/canvas/view-model.js';
import { startFolders } from '../../dom/folders.js';
import type { CreateFoldersViewModel } from '../../dom/folders.js';
import { redrawKeepingCaret } from './keep-caret.js';

// the members read here, whatever the drawing and the selection are
type Members = 'redraw' | 'written' | 'drawn' | 'drawing' | 'selection' | 'dirty' | 'unsaved' | 'current' | 'open' | 'create' | 'save' | 'undo' | 'redo' | 'remove' | 'move'
  | 'pickTool' | 'escape' | 'zoomBy' | 'deleteSelected' | 'duplicate' | 'takesDuplicateKey' | 'takesArrowKey' | 'nudge' | 'type' | 'beforeMove' | 'foldersChanged' | 'areaChanged';
export type CanvasModel<Tool extends string> = Pick<CanvasViewModel<{ id: string; width: number; height: number }, unknown, { id: string }, unknown, Tool>, Members>;

export const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;

/** The area of the board, which "Fit" fills. */
export const boardArea = () => find('.tk-tool-shell__main').getBoundingClientRect();

export interface CanvasView {
  /** draws one part */
  parts: Record<Part, () => void>;
  /** gives the page its title, when the four parts are drawn */
  title: () => void;
  /** the inspector, its attribute of the drawing's fields, and the field focused after a drawing */
  inspector: string;
  own: string;
  textField: string;
}

export function drawOn<Tool extends string>(model: CanvasModel<Tool>, { parts, title, inspector, own, textField }: CanvasView): void {
  const drawAll = () => {
    ALL_PARTS.forEach((part) => parts[part]());
    title();
  };
  model.redraw.on((asked) => (asked === ALL_PARTS ? drawAll() : asked.forEach((part) => parts[part]())));
  model.written.on(() => redrawKeepingCaret(inspector, own, drawAll));
  model.drawn.on(() => {
    drawAll();
    document.querySelector<HTMLElement>(`${inspector} ${textField}`)?.focus();
  });
}

export interface ClickExtras {
  /** a button of one canvas only, taken before the tools */
  other?: { selector: string; act: () => unknown };
  /** a click while something is selected */
  element: (target: Element) => void;
}

// the buttons of the drawing: the list, New, Save, Undo, Redo, Delete, Move
function drawingAction<Tool extends string>(model: CanvasModel<Tool>, event: Event): { done: unknown } | null {
  const target = event.target as Element;
  const opener = target.closest<HTMLElement>('[data-open]');
  if (opener) {
    event.preventDefault();
    return { done: model.open(opener.dataset.open!) };
  }
  if (target.closest('[data-new]')) return { done: model.create() };
  if (target.closest('[data-save]')) return { done: model.save() };
  if (target.closest('[data-undo]')) return { done: model.undo() };
  if (target.closest('[data-redo]')) return { done: model.redo() };
  if (target.closest('[data-delete]')) return { done: model.remove() };
  if (target.closest('[data-move]')) return { done: model.move((find('[data-place]') as HTMLInputElement).value) };
  return null;
}

export function listenToClicks<Tool extends string>(model: CanvasModel<Tool>, { other, element }: ClickExtras): void {
  document.addEventListener('click', async (event) => {
    const target = event.target as Element;
    const action = drawingAction(model, event);
    if (action) return action.done;
    if (other && target.closest(other.selector)) return other.act();
    const pick = target.closest<HTMLElement>('[data-tool]');
    // `as`: the data-tool of a button names a tool of the canvas
    if (pick && pick.matches('button')) return model.pickTool(pick.dataset.tool! as Tool | 'select');
    const zoom = target.closest<HTMLElement>('[data-zoom]');
    if (zoom) return model.zoomBy(Number(zoom.dataset.zoom), boardArea());
    if (model.current()) element(target);
    return undefined;
  });
}

/** The order asked by a click, of a button to the front or to the back. */
export const orderOf = (target: Element) => target.closest<HTMLElement>('[data-order]')?.dataset.order as Order | undefined;

export interface KeyRules<Tool extends string> {
  /** the keys are left alone: the board is not the drawing's */
  blocked?: () => boolean;
  /** the tool of a key, if it has one */
  toolOf: (key: string) => Tool | 'select' | undefined;
  /** something is selected: Delete and the arrows act */
  holds: () => boolean;
}

// another key gives none
const ARROWS: Record<string, [number, number] | undefined> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };

// Ctrl (⌘) with Z, Y or D; false for another key
function command<Tool extends string>(model: CanvasModel<Tool>, event: KeyboardEvent, key: string): boolean {
  let act: () => void;
  if (key === 'z') act = () => (event.shiftKey ? model.redo() : model.undo());
  else if (key === 'y') act = () => model.redo();
  else if (key === 'd' && model.takesDuplicateKey()) act = () => model.duplicate();
  else return false;
  event.preventDefault();
  act();
  return true;
}

// Delete and the arrows, on what is selected
function onSelected<Tool extends string>(model: CanvasModel<Tool>, event: KeyboardEvent, key: string): void {
  if (key === 'delete' || key === 'backspace') {
    event.preventDefault();
    return model.deleteSelected();
  }
  const move = ARROWS[key];
  if (move && model.takesArrowKey()) {
    event.preventDefault();
    model.nudge(move, event.shiftKey);
  }
}

// tools, nudge, delete, duplicate, undo, redo, save (never while typing in a field, except Ctrl S)
export function listenToKeys<Tool extends string>(model: CanvasModel<Tool>, { blocked, toolOf, holds }: KeyRules<Tool>): void {
  addEventListener('keydown', (event) => {
    if (!model.drawing || blocked?.() || document.querySelector('.tk-dialog-backdrop')) return undefined;
    const key = event.key.toLowerCase();
    const withCommand = event.ctrlKey || event.metaKey;
    if (withCommand && key === 's') {
      event.preventDefault();
      // its rejection is left unhandled: a page error, as ever
      return model.dirty && model.save();
    }
    if ((event.target as Element).closest?.('input, textarea, select')) return undefined;
    if (withCommand && command(model, event, key)) return undefined;
    if (withCommand || event.altKey) return undefined;
    const tool = toolOf(key);
    if (tool) return model.pickTool(tool);
    if (key === 'escape') return model.escape();
    if (holds()) onSelected(model, event, key);
    return undefined;
  });
}

export type InspectorField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

export interface FieldRules {
  inspector: string;
  /** the fields whose text changes the drawing as it is typed */
  typed: string;
  /** the attribute naming a field of the drawing, data-field naming one of the selection */
  own: string;
  /** a field was set */
  set: (field: InspectorField) => void;
}

/** A text changes as it is typed, anything else when it is set. */
export function listenToFields<Tool extends string>(model: CanvasModel<Tool>, { inspector, typed, own, set }: FieldRules): void {
  find(inspector).addEventListener('input', (event) => {
    const field = event.target as HTMLInputElement | HTMLTextAreaElement;
    if (!field.matches(typed)) return;
    const owner = field.dataset.field ? 'selection' : 'drawing';
    if (!(owner === 'selection' ? model.current() : model.drawing)) return;
    // marked before the view model draws: the first key of the field is one step of Undo
    const first = !field.dataset.typing;
    if (first) field.dataset.typing = '1';
    model.type(owner, (field.dataset.field ?? field.dataset[own])!, field.value, first);
  });
  find(inspector).addEventListener('change', (event) => {
    const field = event.target as InspectorField;
    delete field.dataset.typing;
    set(field);
  });
}

/** New folder, rename, delete, drag a drawing or a folder onto a folder (lib/details/dom/folders.ts). */
export function listenToFolders<Tool extends string>(model: CanvasModel<Tool>, container: HTMLElement, area: string, createModel: CreateFoldersViewModel): void {
  startFolders(container, {
    area,
    createModel,
    onNew: (folder) => model.create(folder),
    beforeMove: (id) => model.beforeMove(id),
    onChanged: (change) => model.foldersChanged(change),
  });
}

/** Asked before leaving changes not saved; "Fit" follows the board's area (the window, the inspector going under it). */
export function listenToPage<Tool extends string>(model: CanvasModel<Tool>): void {
  addEventListener('beforeunload', (event) => model.unsaved && event.preventDefault());
  let lastArea = '';
  new ResizeObserver(([entry]) => {
    // an observer of one element is told of one entry
    const area = `${Math.round(entry!.contentRect.width)}x${Math.round(entry!.contentRect.height)}`;
    if (area === lastArea) return;
    lastArea = area;
    model.areaChanged();
  }).observe(find('.tk-tool-shell__main'));
}
