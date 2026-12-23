// Pure rules of `npm run shoot`: reading the options, choosing the targets, which pictures a target makes (scenario, language,
// viewport), their file names and addresses, the steps of a scenario. No I/O, no browser (app/shoot drives them).
import { readArguments, valueOf, wordsOf } from './command-line.mjs';
import type { AcceptedArguments } from './command-line.mjs';
import { DesignError } from './errors.mjs';
import { pageUrl } from './page-url.mjs';
import { dirOf, spaceOf } from '../../lib/core/spaces.js';
import { ARCHITECTURE_LAYOUT, SHOT_FOLDERS, UI_LAYOUT, uiPath } from './layout.mjs';
import type { DesignConfig } from '../../lib/core/design-config.js';

/** The options of `shoot`; null when not given. */
export interface ShootOptions {
  only: string | null;
  lang: string | null;
  viewport: string | null;
}

/** A scenario of a screens.json, none of it checked. */
export interface Scenario {
  name: string;
  url?: string;
  state?: string;
  /** the whole page (the default) or only the window */
  fullPage?: boolean;
  viewports?: string[];
  /** read as true or false */
  measure?: unknown;
  steps?: Step[];
}

/** A step of a scenario: one of the kinds of STEP_KINDS, with its value. */
export type Step = Partial<Record<StepKind, unknown>>;

const { pages: PAGES, components: COMPONENTS, spec: SPEC, wireframes: WIREFRAMES } = UI_LAYOUT;
const { diagrams: DIAGRAMS } = ARCHITECTURE_LAYOUT;
/** The kinds of target made of one image per canvas (the words below which a target holds one id). */
const IMAGE_KINDS = Object.freeze([WIREFRAMES, DIAGRAMS] as const);
export type ImageKind = (typeof IMAGE_KINDS)[number];
/** The page a component is shot in unless the scenario names another file. */
export const DEMO_PAGE = 'demo.html';

const SHOOT_ARGUMENTS: AcceptedArguments = { values: { '--lang': 'fr', '--viewport': 'mobile' }, hint: 'options: --lang <code>, --viewport <name>' };

/** The options of the command: --lang <code>, --viewport <name>, and the target (the last word; a trailing slash is dropped). */
export function parseShootArguments(args: string[]): ShootOptions {
  const read = readArguments(args, SHOOT_ARGUMENTS);
  return {
    only: wordsOf(read).at(-1)?.replace(/\/$/, '') ?? null,
    lang: valueOf(read, '--lang') ?? null,
    viewport: valueOf(read, '--viewport') ?? null,
  };
}

/** The error of a target that is not in the design. */
export const unknownTargetError = (only: string | null) => new DesignError('shoot-unknown-target', `Unknown target ${only}: use [<space>/]pages/<id>, [<space>/]components/<id>, [<space>/]spec, a space, wireframes, wireframes/<id>, diagrams or diagrams/<id>`, { target: only });

/**
 * Every target of a design, in the order they are shot: the pages, the components, the spec, the spec of each space that has one,
 * the wireframes, the diagrams.
 * @param config design.json
 * @param specSpaces the ids of the spaces that have their own spec/screens.json
 */
export function allTargets(config: Pick<DesignConfig, 'pages' | 'components'>, specSpaces: string[], wireframeIds: string[], diagramIds: string[]) {
  return [
    ...config.pages.map((page) => `${dirOf(spaceOf(page))}${PAGES}/${page.id}`),
    ...config.components.map((component) => `${dirOf(spaceOf(component))}${COMPONENTS}/${component.id}`),
    SPEC,
    ...specSpaces.map((id) => `${id}/${SPEC}`),
    ...wireframeIds.map((id) => `${WIREFRAMES}/${id}`),
    ...diagramIds.map((id) => `${DIAGRAMS}/${id}`),
  ];
}

/**
 * The targets asked: all of them without a target, the one named, or every one below `wireframes`, `diagrams` or a space.
 * @param spaceIds the spaces of design.json
 */
export function chooseTargets(all: string[], only: string | null, spaceIds: string[]) {
  // `as`: widened to ask about no target too
  const spaceAsked = (spaceIds as (string | null)[]).includes(only);
  const chosen = all.filter((path) => !only || only === path || (((IMAGE_KINDS as readonly string[]).includes(only) || spaceAsked) && path.startsWith(`${only}/`)));
  if (!chosen.length) throw unknownTargetError(only);
  return chosen;
}

/**
 * What a target is: the picture of a canvas (`kind` wireframes or diagrams, `id` the id below it) or the scenarios of a page, a
 * component or a spec (`kind` 'screens', `id` the target itself).
 */
export function shotTarget(target: string): { kind: ImageKind | 'screens'; id: string } {
  const kind = IMAGE_KINDS.find((name) => target.startsWith(`${name}/`));
  return kind ? { kind, id: target.slice(kind.length + 1) } : { kind: 'screens', id: target };
}

/** The values of a list, or the one asked when it is in the list. */
export const pick = <T,>(values: T[], only: T | null | undefined) => (only ? values.filter((value) => value === only) : values);

/** Whether the run covers every language and viewport (then the old pictures of a target are removed first). */
export const isFullRun = (options: Pick<ShootOptions, 'lang' | 'viewport'>) => !options.lang && !options.viewport;

/** Whether a target is a component (shot in its demo page unless a scenario names another file). */
export const isComponentTarget = (path: string) => new RegExp(`(^|/)${COMPONENTS}/`).test(path);

/**
 * The pictures of a target, in the order they are made: each scenario, in each language, in each viewport. A generator, as the
 * loops of 0.1.x were: a scenario is read when its turn comes (the pictures of the ones before it are made when it is malformed).
 */
export function* shotJobs(scenarios: Iterable<Scenario>, config: Pick<DesignConfig, 'languages' | 'viewports'>, options: ShootOptions) {
  for (const scenario of scenarios) {
    for (const lang of pick(config.languages, options.lang)) {
      for (const viewport of pick(scenario.viewports ?? Object.keys(config.viewports), options.viewport)) yield { scenario, lang, viewport };
    }
  }
}

/** The folder of the pictures of a target, from the design folder. */
export const shotFolder = (path: string) => uiPath(UI_LAYOUT.screenshots, path);
/** The file name of the picture of a scenario. */
export const shotFileName = (scenario: Pick<Scenario, 'name'>, lang: string, viewport: string) => `${scenario.name}.${lang}.${viewport}.png`;
/** The file of the picture of a wireframe or a diagram, from the design folder. */
export const imageFile = (kind: ImageKind, id: string) => `${SHOT_FOLDERS[kind]}/${kind}/${id}.png`;
/** The names of the pictures in a folder. */
export const pictureNames = (names: string[]) => names.filter((name) => name.endsWith('.png'));

/** The address of a scenario on the local server (`origin` is its http://localhost:<port>). */
export function shotUrl(origin: string, path: string, scenario: Pick<Scenario, 'url' | 'state' | 'measure'>, lang: string) {
  const url = pageUrl(origin, `/${path}/${scenario.url ?? ''}`);
  url.searchParams.set('lang', lang);
  url.searchParams.set('state', scenario.state ?? 'default');
  url.searchParams.set('shot', '1');
  if (scenario.measure) url.searchParams.set('measure', '1');
  return url.href;
}

/** The size of an SVG image, from its width and height attributes. */
// `!`: the image of a canvas has both (renderSvg writes them); any other stops here with a TypeError, as in 0.1.x
export const imageSize = (svg: string): [number, number] => [Number(svg.match(/width="(\d+)"/)![1]), Number(svg.match(/height="(\d+)"/)![1])];

/** The error of a step that is none of the known ones. */
export const unknownStepError = (step: unknown) => new DesignError('shoot-unknown-step', `Unknown step ${JSON.stringify(step)}`, { step });

/** The error of an element the keyboard cannot reach. */
export const cannotFocusError = (selector: string) => new DesignError('shoot-cannot-focus', `Could not reach ${selector} with Tab`, { selector });

const STEP_KINDS = Object.freeze(['click', 'hover', 'focus', 'measure', 'fill', 'press', 'scroll', 'wait'] as const);
export type StepKind = (typeof STEP_KINDS)[number];

/** A step of a scenario as its kind and its value (the first kind set, in the order of the list). */
export function stepOf(step: Step) {
  const kind = STEP_KINDS.find((name) => step[name]);
  if (!kind) throw unknownStepError(step);
  return { kind, value: step[kind] };
}

/** The line printed for a browser warning. */
export const warningLine = (path: string, text: string) => `  ${path}: ${text}`;
/** The line printed for a page wider than its viewport. */
export const overflowLine = (path: string, scenario: Pick<Scenario, 'name'>, lang: string, viewport: string, pixels: number) => `  OVERFLOW ${path} ${scenario.name} ${lang} ${viewport}: ${pixels}px wider than the viewport`;
/** The last line of the command. */
export const summaryLine = (count: number, designDir: string) => `${count} screenshot(s) in ${designDir}/${SHOT_FOLDERS[PAGES]}/ and ${designDir}/${SHOT_FOLDERS[DIAGRAMS]}/`;
