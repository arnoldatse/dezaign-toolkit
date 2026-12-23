// The in-memory fakes of the browser ports (toolkit/tools/app/ports.mts, shoot/ports.mts, anchors/ports.mts) for the tests
// of the app layer. Every fake writes what it is asked, in call order, to one shared list (`events`), so that a test proves the order
// of the starts, the opens and the closes (CR-17). A fake promises no more than its port: a page answers only for the address it was
// opened on, a closed page or session is refused, a picture is made of what the page shows.
import { confined } from './confined.mts';
import type { DesignFiles, Output, PreviewServer, StartedServer } from '../../../dist/toolkit/tools/app/ports.mjs';
import type { Screenshots, ShotBrowser, ShotSession } from '../../../dist/toolkit/tools/app/shoot/ports.mjs';
import type { AnchorBrowser, AnchorSession, FoundElement } from '../../../dist/toolkit/tools/app/anchors/ports.mjs';
import type { Anchor } from '../../../dist/toolkit/tools/core/comments.mjs';

/** What an address shows to the browser of the shoot. */
export type ShownPage = {
  warnings?: string[];
  overflow?: number;
  focusAfter?: number;
  openError?: Error;
  stepError?: { kind: string; error: Error };
  shotError?: Error;
};
/** What a page of the anchors check holds. */
export type AnchoredPage = {
  openError?: Error;
  evaluateError?: Error;
  elements?: Record<string, FoundElement>;
  anchors?: Record<string, Anchor>;
};

const encode = (text: string) => new TextEncoder().encode(text);
/** The text of a picture the fakes made. */
export const decode = (picture: Uint8Array) => new TextDecoder().decode(picture);

/** The fake of the PreviewServer port: its url is fixed, `events` gets "server start" and "server stop". */
export class FakePreviewServer implements PreviewServer {
  events: string[];
  url: string;
  running: boolean;

  constructor(events: string[], url: string = 'http://localhost:4100') {
    this.events = events;
    this.url = url;
    this.running = false;
  }

  async start(): Promise<StartedServer> {
    this.events.push('server start');
    this.running = true;
    return {
      url: this.url,
      stop: async () => {
        this.events.push('server stop');
        this.running = false;
      },
    };
  }
}

/**
 * The fake of the Browser port of the shoot. `pages` describes what each address shows (its warnings, its overflow, the number of
 * Tabs that reach the focus, an error on opening or on a step); an address that is not described shows a plain page.
 */
export class FakeShotBrowser implements ShotBrowser {
  events: string[];
  pages: Record<string, ShownPage>;
  launchError: Error | null;

  constructor(events: string[], { pages = {}, launchError = null }: { pages?: Record<string, ShownPage>; launchError?: Error | null } = {}) {
    this.events = events;
    this.pages = pages;
    this.launchError = launchError;
  }

  async launch(): Promise<ShotSession> {
    this.events.push('browser launch');
    if (this.launchError) throw this.launchError;
    let closed = false;
    return {
      close: async () => {
        this.events.push('browser close');
        closed = true;
      },
      openPage: async ({ url, viewport, language, onWarning }) => {
        if (closed) throw new Error('the browser is closed');
        const shows: ShownPage = this.pages[url] ?? {};
        this.events.push(`open ${url} ${JSON.stringify(viewport)} ${language}`);
        if (shows.openError) throw shows.openError;
        for (const warning of shows.warnings ?? []) onWarning(warning);
        let tabs = 0;
        let open = true;
        const used = () => {
          if (!open) throw new Error('the page is closed');
        };
        return {
          perform: async (kind, value) => {
            used();
            this.events.push(`perform ${kind} ${JSON.stringify(value)}`);
            if (kind === 'press' && value === 'Tab') tabs += 1;
            if (shows.stepError && shows.stepError.kind === kind) throw shows.stepError.error;
          },
          hasFocus: async (selector) => {
            used();
            this.events.push(`hasFocus ${selector} after ${tabs}`);
            return tabs >= (shows.focusAfter ?? Infinity);
          },
          overflow: async () => {
            used();
            this.events.push('overflow');
            return shows.overflow ?? 0;
          },
          screenshot: async ({ fullPage }) => {
            used();
            this.events.push(`screenshot fullPage=${fullPage}`);
            if (shows.shotError) throw shows.shotError;
            return encode(`png ${url} fullPage=${fullPage}`);
          },
          close: async () => {
            this.events.push(`page close ${url}`);
            open = false;
          },
        };
      },
      renderSvg: async ({ svg, width, height, scale }) => {
        if (closed) throw new Error('the browser is closed');
        this.events.push(`renderSvg ${width}x${height} x${scale}`);
        return encode(`png of ${svg}`);
      },
    };
  }
}

/** The fake of the Screenshots port: it keeps what is written, and asks for the folder of a file to exist as the port does. */
export class MemoryScreenshots implements Screenshots {
  files: Pick<DesignFiles, 'kind'>;
  events: string[];
  pictures: Map<string, Uint8Array>;

  /** `files`: the design the pictures are written in */
  constructor(files: Pick<DesignFiles, 'kind'>, events: string[] = []) {
    this.files = files;
    this.events = events;
    this.pictures = new Map();
  }

  async write(path: string, picture: Uint8Array) {
    confined(path);
    const parent = path.split('/').slice(0, -1).join('/');
    if ((await this.files.kind(parent)) !== 'folder') throw new Error(`ENOENT: no such file or directory, open '${path}'`);
    this.events.push(`picture ${path}`);
    this.pictures.set(path, picture);
  }

  /** The text of the pictures, by path. */
  texts() {
    return Object.fromEntries([...this.pictures].map(([path, picture]) => [path, decode(picture)]));
  }
}

/** The fake of the Output port: the lines, in order (and in `events` when given, to prove the order against the others). */
export class MemoryOutput implements Output {
  events: string[] | null;
  lines: string[];

  constructor(events: string[] | null = null) {
    this.events = events;
    this.lines = [];
  }

  write(line: string) {
    this.lines.push(line);
    this.events?.push(`say ${line}`);
  }
}

/**
 * The fake of the Browser port of the anchors check. `pages` maps an address to what that page holds: `elements` (the text of the
 * element each anchor finds, by the anchor's `id`, for `elementAt`) and `anchors` (the anchor of each selector, for `anchorOf`).
 */
export class FakeAnchorBrowser implements AnchorBrowser {
  events: string[];
  pages: Record<string, AnchoredPage>;
  launchError: Error | null;

  constructor(events: string[], { pages = {}, launchError = null }: { pages?: Record<string, AnchoredPage>; launchError?: Error | null } = {}) {
    this.events = events;
    this.pages = pages;
    this.launchError = launchError;
  }

  async launch(): Promise<AnchorSession> {
    this.events.push('browser launch');
    if (this.launchError) throw this.launchError;
    let closed = false;
    return {
      close: async () => {
        this.events.push('browser close');
        closed = true;
      },
      openPage: async (url: string) => {
        if (closed) throw new Error('the browser is closed');
        const holds: AnchoredPage = this.pages[url] ?? {};
        this.events.push(`open ${url}`);
        if (holds.openError) throw holds.openError;
        let open = true;
        const used = () => {
          if (!open) throw new Error('the page is closed');
        };
        return {
          elementAt: async (anchor) => {
            used();
            // the anchors of the tests also carry an `id`, which names the element
            this.events.push(`elementAt ${(anchor as Anchor & { id: string }).id}`);
            if (holds.evaluateError) throw holds.evaluateError;
            return holds.elements?.[(anchor as Anchor & { id: string }).id] ?? null;
          },
          anchorOf: async (selector) => {
            used();
            this.events.push(`anchorOf ${selector}`);
            return holds.anchors?.[selector] ?? null;
          },
          close: async () => {
            this.events.push(`page close ${url}`);
            open = false;
          },
        };
      },
    };
  }
}
