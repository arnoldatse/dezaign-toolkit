// The use case of `npm run shoot` (behavior of shoot.mjs of 0.1.x): the screenshots of every scenario of screens.json, in every
// language and viewport, and the pictures of the wireframes and the diagrams. The rules (the options, the targets, the jobs, the file
// names, the steps) are in core/shots.mts; the browser, the server and the pictures are ports; the design is read through DesignFiles.
// 0.1.x defects kept: the ids of design.json are not checked before they make a path (the port's confinement refuses the ones that
// leave the design), and `--lang` as the last word reads no language (everything is shot).
import { renderSvg as renderDiagram } from '../../../lib/core/diagram.js';
import { renderSvg as renderWireframe } from '../../../lib/core/wireframe.js';
import { ARCHITECTURE_LAYOUT, UI_LAYOUT, cleanSegments, uiPath } from '../../core/layout.mjs';
import {
  DEMO_PAGE, allTargets, cannotFocusError, chooseTargets, imageFile, imageSize, isComponentTarget, isFullRun, overflowLine, parseShootArguments,
  pictureNames, shotFileName, shotFolder, shotJobs, shotTarget, shotUrl, stepOf, summaryLine, warningLine,
} from '../../core/shots.mjs';
import { withCleanup } from '../shared/cleanup.mjs';
import { parentOf, pathIn, readDesign, readExisting } from '../shared/files.mjs';
import { withPreview } from '../shared/preview.mjs';

import type { ImageKind, Scenario, ShootOptions, Step } from '../../core/shots.mjs';
import type { DesignConfig } from '../../../lib/core/design-config.js';
import type { DesignFiles, Output, PreviewServer } from '../ports.mjs';
import type { Screenshots, ShotBrowser, ShotPage, ShotSession } from './ports.mjs';
import type { ListWireframesUseCase, ReadWireframeUseCase } from '../wireframes/use-cases.mjs';
import type { ListDiagramsUseCase, ListShapesUseCase, ReadDiagramUseCase } from '../diagrams/use-cases.mjs';

export interface ShootPorts {
  files: DesignFiles;
  server: PreviewServer;
  browser: ShotBrowser;
  pictures: Screenshots;
  output: Output;
  listWireframes: ListWireframesUseCase;
  readWireframe: ReadWireframeUseCase;
  listDiagrams: ListDiagramsUseCase;
  readDiagram: ReadDiagramUseCase;
  listShapes: ListShapesUseCase;
}

export interface ShootInput {
  /** the words after `shoot` on the command line */
  args: string[];
  /** the name of the design folder (the summary says it) */
  designDir: string;
}

export interface ShootResult {
  count: number;
}

/** One run of the command: what it shoots, in which browser, and how many pictures it has taken. */
interface Run {
  config: DesignConfig;
  options: ShootOptions;
  url: string;
  session: ShotSession;
  count: number;
}

// App policies of the shoot (decided with the command of 0.1.x, kept here since unit 2b-app; the browser's own settings are the adapter's)
const MAX_TABS = 50; // the most Tab presses made to reach an element with the keyboard
const IMAGE_SCALE = 2; // the pixel ratio of the picture of a wireframe or a diagram (twice its size)
const WIREFRAMES = UI_LAYOUT.wireframes;
const DIAGRAMS = ARCHITECTURE_LAYOUT.diagrams;
const fullPageOf = (scenario: Scenario) => scenario.fullPage ?? true; // the whole page (the default) or only the window

export class ShootUseCase {
  readonly files: DesignFiles;
  readonly server: PreviewServer;
  readonly browser: ShotBrowser;
  readonly pictures: Screenshots;
  readonly output: Output;
  readonly listWireframes: ListWireframesUseCase;
  readonly readWireframe: ReadWireframeUseCase;
  readonly listDiagrams: ListDiagramsUseCase;
  readonly readDiagram: ReadDiagramUseCase;
  readonly listShapes: ListShapesUseCase;

  constructor({ files, server, browser, pictures, output, listWireframes, readWireframe, listDiagrams, readDiagram, listShapes }: ShootPorts) {
    this.files = files;
    this.server = server;
    this.browser = browser;
    this.pictures = pictures;
    this.output = output;
    this.listWireframes = listWireframes;
    this.readWireframe = readWireframe;
    this.listDiagrams = listDiagrams;
    this.readDiagram = readDiagram;
    this.listShapes = listShapes;
  }

  /** Gives how many pictures were taken; the lines of the command went to `output`. */
  async execute({ args, designDir }: ShootInput): Promise<ShootResult> {
    const config = await readDesign(this.files);
    const options = parseShootArguments(args);
    return withPreview({ server: this.server, browser: this.browser }, async ({ url, session }) => {
      const run = { config, options, url, session, count: 0 };
      for (const target of await this.#targets(config, options)) await this.#shootOne(run, target);
      this.output.write(summaryLine(run.count, designDir));
      return { count: run.count };
    });
  }

  // one target: the picture of a wireframe or a diagram, or the scenarios of a page, a component or a spec
  async #shootOne(run: Run, target: string) {
    const { kind, id } = shotTarget(target);
    if (kind === WIREFRAMES) return this.#shootImage(run, kind, id, renderWireframe(await this.readWireframe.execute({ id })));
    if (kind === DIAGRAMS) return this.#shootImage(run, kind, id, renderDiagram(await this.readDiagram.execute({ id }), (await this.listShapes.execute()).shapes));
    return this.#shootTarget(run, target);
  }

  async #targets(config: DesignConfig, options: ShootOptions) {
    const wireframes = (await this.listWireframes.execute()).map(({ id }) => id);
    const diagrams = (await this.listDiagrams.execute()).map(({ id }) => id);
    // a space's own spec is shot when it has one
    const specs: string[] = [];
    for (const space of config.spaces ?? []) if ((await this.files.read(cleanSegments(uiPath(space.id, UI_LAYOUT.spec, UI_LAYOUT.screensFile)))) !== null) specs.push(space.id);
    return chooseTargets(allTargets(config, specs, wireframes, diagrams), options.only, (config.spaces ?? []).map((space) => space.id));
  }

  // A wireframe or a diagram: its image (the same SVG as the one next to its JSON) as a PNG, for an agent that reads images;
  // one shot, whatever the languages and viewports
  async #shootImage(run: Run, kind: ImageKind, id: string, svg: string) {
    if (!isFullRun(run.options)) return;
    const [width, height] = imageSize(svg);
    const file = imageFile(kind, id);
    await this.files.makeFolder(parentOf(file));
    const picture = await run.session.renderSvg({ svg, width, height, scale: IMAGE_SCALE });
    await this.pictures.write(file, picture);
    run.count += 1;
  }

  async #shootTarget(run: Run, path: string) {
    // the `.` and empty segments of an id are dropped where a path is made, as the join of 0.1.x did (`..` stays refused)
    const folder = cleanSegments(shotFolder(path));
    const scenarios: Scenario[] = JSON.parse(await readExisting(this.files, cleanSegments(uiPath(path, UI_LAYOUT.screensFile))));
    // A component is shot in its demo page unless the scenario names another file
    if (isComponentTarget(path)) scenarios.forEach((scenario) => (scenario.url ??= DEMO_PAGE));
    await this.files.makeFolder(folder);
    if (isFullRun(run.options)) await this.#removeOldShots(folder);
    for (const { scenario, lang, viewport } of shotJobs(scenarios, run.config, run.options)) await this.#shoot(run, path, scenario, lang, viewport, folder);
  }

  async #removeOldShots(folder: string) {
    const names = pictureNames((await this.files.list(folder)).map((entry) => entry.name));
    await Promise.all(names.map((name) => this.files.removeFile(pathIn(folder, name))));
  }

  async #shoot(run: Run, path: string, scenario: Scenario, lang: string, viewport: string, folder: string) {
    const page = await run.session.openPage({
      url: shotUrl(run.url, path, scenario, lang),
      viewport: run.config.viewports[viewport],
      language: lang,
      onWarning: (text) => this.output.write(warningLine(path, text)),
    });
    await withCleanup(async () => {
      for (const step of scenario.steps ?? []) await this.#runStep(page, step);
      // A page wider than its viewport scrolls sideways on a phone: say so (the PNG would hide it by growing)
      const overflow = await page.overflow();
      if (overflow > 0) this.output.write(overflowLine(path, scenario, lang, viewport, overflow));
      const file = cleanSegments(pathIn(folder, shotFileName(scenario, lang, viewport)));
      const picture = await page.screenshot({ fullPage: fullPageOf(scenario) });
      // a scenario name with a `/` makes a folder of its own (0.1.x: the browser made it)
      if (parentOf(file) !== folder) await this.files.makeFolder(parentOf(file));
      await this.pictures.write(file, picture);
      run.count += 1;
    }, [() => page.close()]);
  }

  // A step: { click }, { hover }, { focus } (keyboard focus ring), { measure } (pins the measure overlay, needs "measure": true), { fill: [selector, text] }, { press: key }, { scroll: selector }, { wait: ms }
  async #runStep(page: ShotPage, step: Step) {
    const { kind, value } = stepOf(step);
    // `as`: the selector of a focus step, not checked
    if (kind === 'focus') return this.#focusWithKeyboard(page, value as string);
    return page.perform(kind, value);
  }

  // Tabs until the element has the focus, so :focus-visible shows the ring as a keyboard user sees it.
  async #focusWithKeyboard(page: ShotPage, selector: string) {
    for (let tab = 0; tab < MAX_TABS; tab += 1) {
      await page.perform('press', 'Tab');
      if (await page.hasFocus(selector)) return;
    }
    throw cannotFocusError(selector);
  }
}
