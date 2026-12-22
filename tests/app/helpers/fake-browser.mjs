// The in-memory fakes of the browser ports (toolkit/tools/app/ports.mts, shoot/ports.mts, anchors/ports.mts) for the tests
// of the app layer. Every fake writes what it is asked, in call order, to one shared list (`events`), so that a test proves the order
// of the starts, the opens and the closes (CR-17). A fake promises no more than its port: a page answers only for the address it was
// opened on, a closed page or session is refused, a picture is made of what the page shows.
import { confined } from './confined.mjs';

const encode = (text) => new TextEncoder().encode(text);
/** The text of a picture the fakes made. */
export const decode = (picture) => new TextDecoder().decode(picture);

/** The fake of the PreviewServer port: its url is fixed, `events` gets "server start" and "server stop". */
export class FakePreviewServer {
  constructor(events, url = 'http://localhost:4100') {
    this.events = events;
    this.url = url;
    this.running = false;
  }

  async start() {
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
export class FakeShotBrowser {
  constructor(events, { pages = {}, launchError = null } = {}) {
    this.events = events;
    this.pages = pages;
    this.launchError = launchError;
  }

  async launch() {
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
        const shows = this.pages[url] ?? {};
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
export class MemoryScreenshots {
  /** @param {{ kind: (path: string) => Promise<string | null> }} files the design the pictures are written in */
  constructor(files, events = []) {
    this.files = files;
    this.events = events;
    this.pictures = new Map();
  }

  async write(path, picture) {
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
export class MemoryOutput {
  constructor(events = null) {
    this.events = events;
    this.lines = [];
  }

  write(line) {
    this.lines.push(line);
    this.events?.push(`say ${line}`);
  }
}

/**
 * The fake of the Browser port of the anchors check. `pages` maps an address to what that page holds: `elements` (the text of the
 * element each anchor finds, by the anchor's `id`, for `elementAt`) and `anchors` (the anchor of each selector, for `anchorOf`).
 */
export class FakeAnchorBrowser {
  constructor(events, { pages = {}, launchError = null } = {}) {
    this.events = events;
    this.pages = pages;
    this.launchError = launchError;
  }

  async launch() {
    this.events.push('browser launch');
    if (this.launchError) throw this.launchError;
    let closed = false;
    return {
      close: async () => {
        this.events.push('browser close');
        closed = true;
      },
      openPage: async (url) => {
        if (closed) throw new Error('the browser is closed');
        const holds = this.pages[url] ?? {};
        this.events.push(`open ${url}`);
        if (holds.openError) throw holds.openError;
        let open = true;
        const used = () => {
          if (!open) throw new Error('the page is closed');
        };
        return {
          elementAt: async (anchor) => {
            used();
            this.events.push(`elementAt ${anchor.id}`);
            if (holds.evaluateError) throw holds.evaluateError;
            return holds.elements?.[anchor.id] ?? null;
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
