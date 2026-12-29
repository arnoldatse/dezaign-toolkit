// The floating toolbar: the mode of the page, its keys, what its menu keeps in this browser, and its place once moved.
import { entryOfPath, spaceOfPath } from '../../core/spaces.js';
import type { DesignConfig } from '../../core/design-config.js';
import { openCount } from '../../core/review-comment.js';
import { askedMode, isMode, keyAction } from '../../core/toolbar-mode.js';
import type { KeyAction, Mode } from '../../core/toolbar-mode.js';
import { MOVE_DISTANCE } from '../../core/toolbar-place.js';
import type { Place } from '../../core/toolbar-place.js';
import type { ListCommentsUseCase } from '../comments/use-cases.js';
import type { Preferences, TabMemory, ToolbarPlace } from '../preferences/ports.js';
import { Signal } from '../shared/signal.js';
import type { ModeTools } from './ports.js';

export interface ToolbarContext {
  /** the path of the page */
  path: string;
  /** the page is not inside a frame: its tab keeps the mode */
  topWindow: boolean;
  /** a dialog opened over a page: its address is left as it is */
  embedded: boolean;
  /** the address asks for a collapsed toolbar */
  collapsedAsked: boolean;
}

export interface ToolbarDependencies {
  preferences: Pick<Preferences, 'toolbarPosition' | 'toolbarCollapsed' | 'toolbarKeys' | 'toolbarIntroSeen' | 'markToolbarIntroSeen' | 'toolbarPlace' | 'setToolbarPlace'
    | 'clearToolbarPlace' | 'setDesignLanguage' | 'setPreviewTheme' | 'setToolkitLanguage'>;
  tab: Pick<TabMemory, 'mode' | 'setMode'>;
  comments: Pick<ListCommentsUseCase, 'execute'>;
  tools: ModeTools;
}

interface Drag {
  pointer: number;
  x: number;
  y: number;
  /** where in the toolbar it is held */
  dx: number;
  dy: number;
  moving: boolean;
}

export class ToolbarViewModel {
  /** the mode is another one: the page says it to the dialogs opened over it; its tool is not started yet */
  readonly chosen = new Signal<void>();
  /** the tool of the mode is started: buttons, address and, with `share`, the dialogs follow */
  readonly changed = new Signal<{ share: boolean }>();
  /** the toolbar was collapsed or opened */
  readonly collapsedChanged = new Signal<void>();

  readonly #context: ToolbarContext;
  readonly #dependencies: ToolbarDependencies;
  #mode: Mode = 'preview';
  #collapsed: boolean | null = null;
  #wanted: ToolbarPlace | null = null;
  #drag: Drag | null = null;
  #dragged = false;

  constructor(context: ToolbarContext, dependencies: ToolbarDependencies) {
    this.#context = context;
    this.#dependencies = dependencies;
  }

  get mode(): Mode {
    return this.#mode;
  }

  /** The previous mode stops, the new one starts. Two changes asked at once are not put in a row (DT-163). */
  async setMode(next: string, { share = true }: { share?: boolean } = {}): Promise<void> {
    if (next === this.#mode || !isMode(next)) return;
    const previous = this.#dependencies.tools.load(this.#mode);
    if (previous) (await previous)(false);
    this.#mode = next;
    this.chosen.emit();
    if (this.#context.topWindow) this.#dependencies.tab.setMode(this.#mode);
    const started = this.#dependencies.tools.load(this.#mode);
    if (started) (await started)(true);
    this.changed.emit({ share });
  }

  /** Starts in the mode the address asks for, else the one the tab kept. */
  start(params: { get(name: string): string | null }): Promise<void> {
    return this.setMode(askedMode(params, this.#dependencies.tab.mode()));
  }

  /** The address that says the mode; null when the address is left as it is. */
  addressOf(href: string): string | null {
    if (this.#context.embedded) return null;
    const url = new URL(href);
    ['edit', 'measure', 'comment-mode'].forEach((name) => url.searchParams.delete(name));
    if (this.#mode === 'preview') url.searchParams.delete('mode');
    else url.searchParams.set('mode', this.#mode);
    return url.href;
  }

  /** What a key does; null when it does nothing, or when the single-key shortcuts are off. */
  actionOf(key: string): KeyAction | null {
    return this.#dependencies.preferences.toolbarKeys() ? keyAction(key, this.#mode) : null;
  }

  /** How many comments of this page are open. */
  async openComments(): Promise<number> {
    return openCount(await this.#dependencies.comments.execute(), this.#context.path);
  }

  /**
   * What the toolbar calls the page, and its icon: the page or component of the design, else a spec (`nameKey`, the view
   * writes the text), else the path.
   */
  describePage(config: Pick<DesignConfig, 'pages' | 'components'>): { kind: 'component' | 'page'; name: string | undefined; nameKey: 'board.spec-card' | null } {
    const { path } = this.#context;
    const shown = entryOfPath(config, path);
    if (shown) return { kind: shown.kind, name: shown.kind === 'page' ? shown.entry.title : shown.entry.id, nameKey: null };
    if (spaceOfPath(path) !== null && /\/spec\//.test(path)) return { kind: 'page', name: undefined, nameKey: 'board.spec-card' };
    return { kind: 'page', name: path, nameKey: null };
  }

  /** The toolbar is at the top of the window (preferences). */
  atTop(): boolean {
    return this.#dependencies.preferences.toolbarPosition() === 'top';
  }

  get collapsed(): boolean {
    this.#collapsed ??= this.#context.collapsedAsked || this.#dependencies.preferences.toolbarCollapsed();
    return this.#collapsed;
  }

  /** For this page only: the preference stays. */
  toggleCollapsed(): void {
    this.#collapsed = !this.collapsed;
    this.collapsedChanged.emit();
  }

  /** The card that introduces the toolbar is to be shown. */
  showsIntro(): boolean {
    return !this.collapsed && this.#context.topWindow && !this.#dependencies.preferences.toolbarIntroSeen();
  }

  dismissIntro(): void {
    this.#dependencies.preferences.markToolbarIntroSeen();
  }

  /** The address of the page in another state. */
  chooseState(href: string, state: string): string {
    const url = new URL(href);
    url.searchParams.set('state', state);
    return url.href;
  }

  /** Keeps the language of the design and gives the address to load. */
  chooseDesignLanguage(href: string, language: string): string {
    const url = new URL(href);
    this.#dependencies.preferences.setDesignLanguage(language);
    url.searchParams.set('lang', language);
    return url.href;
  }

  /** Keeps the theme previewed in this browser and gives the address to load. */
  chooseTheme(href: string, theme: string): string {
    const url = new URL(href);
    this.#dependencies.preferences.setPreviewTheme(theme);
    url.searchParams.delete('theme');
    return url.href;
  }

  /** Keeps the language of the toolkit and gives the address to load. */
  chooseToolkitLanguage(href: string, language: string): string {
    this.#dependencies.preferences.setToolkitLanguage(language);
    return new URL(href).href;
  }

  /** Takes back the place this browser kept; false when it kept none. Throws when what is kept cannot be read. */
  restorePlace(): boolean {
    const saved = this.#dependencies.preferences.toolbarPlace();
    if (!saved || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)) return false;
    this.#wanted = saved;
    return true;
  }

  /** Where the person put the toolbar; null when it was not moved. A narrower window pushes it inside, a wider one gives it back. */
  get wantedPlace(): ToolbarPlace | null {
    return this.#wanted;
  }

  keepPlace({ left, top }: Pick<Place, 'left' | 'top'>): void {
    this.#wanted = { x: left, y: top };
    this.#dependencies.preferences.setToolbarPlace(this.#wanted);
  }

  resetPlace(): void {
    this.#wanted = null;
    this.#dependencies.preferences.clearToolbarPlace();
  }

  /** A pointer holds the toolbar whose top left corner is at (left, top). */
  startDrag({ pointer, x, y, left, top }: { pointer: number; x: number; y: number; left: number; top: number }): void {
    this.#drag = { pointer, x, y, dx: x - left, dy: y - top, moving: false };
    this.#dragged = false;
  }

  /** Where the pointer takes the corner, once it went far enough not to be a click; `started` the first time. */
  dragTo(pointer: number, x: number, y: number): { x: number; y: number; started: boolean } | null {
    const drag = this.#drag;
    if (!drag || pointer !== drag.pointer) return null;
    const started = !drag.moving;
    if (started) {
      if (Math.hypot(x - drag.x, y - drag.y) < MOVE_DISTANCE) return null;
      drag.moving = true;
    }
    return { x: x - drag.dx, y: y - drag.dy, started };
  }

  /** The pointer is released; null when it is not the one that holds the toolbar. */
  endDrag(pointer: number): { moved: boolean } | null {
    if (!this.#drag || pointer !== this.#drag.pointer) return null;
    const { moving } = this.#drag;
    if (moving) this.#dragged = true;
    this.#drag = null;
    return { moved: moving };
  }

  /** True once after a drag that moved: the click that follows it does not open the toolbar. */
  takeDragClick(): boolean {
    const dragged = this.#dragged;
    this.#dragged = false;
    return dragged;
  }

  /** No click followed the drag. */
  forgetDrag(): void {
    this.#dragged = false;
  }
}
