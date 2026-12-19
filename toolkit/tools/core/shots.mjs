// Pure rules of `npm run shoot`: reading the options, choosing the targets, which pictures a target makes (scenario, language,
// viewport), their file names and addresses, the steps of a scenario. No I/O, no browser (shoot.mjs drives them).
import { DesignError } from './errors.mjs';
import { dirOf, spaceOf } from '../../lib/core/spaces.js';
import { ARCHITECTURE_LAYOUT, SHOT_FOLDERS, UI_LAYOUT, uiPath } from './layout.mjs';

const { pages: PAGES, components: COMPONENTS, spec: SPEC, wireframes: WIREFRAMES } = UI_LAYOUT;
const { diagrams: DIAGRAMS } = ARCHITECTURE_LAYOUT;
/** The kinds of target made of one image per canvas (the words below which a target holds one id). */
const IMAGE_KINDS = Object.freeze([WIREFRAMES, DIAGRAMS]);
/** The page a component is shot in unless the scenario names another file. */
export const DEMO_PAGE = 'demo.html';

/**
 * The options of the command: --lang <code>, --viewport <name>, and the target (the last word; a trailing slash is dropped).
 * @param {string[]} args
 * @returns {{ only: string | null, lang: string | undefined | null, viewport: string | undefined | null }}
 */
export function parseShootArguments(args) {
  const options = { only: null, lang: null, viewport: null };
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--lang') options.lang = args[++index];
    else if (args[index] === '--viewport') options.viewport = args[++index];
    else options.only = args[index].replace(/\/$/, '');
  }
  return options;
}

/** The error of a target that is not in the design. */
export const unknownTargetError = (only) => new DesignError('shoot-unknown-target', `Unknown target ${only}: use [<space>/]pages/<id>, [<space>/]components/<id>, [<space>/]spec, a space, wireframes, wireframes/<id>, diagrams or diagrams/<id>`, { target: only });

/**
 * Every target of a design, in the order they are shot: the pages, the components, the spec, the spec of each space that has one,
 * the wireframes, the diagrams.
 * @param {{ pages: { id: string, space?: string }[], components: { id: string, space?: string }[] }} config design.json
 * @param {string[]} specSpaces the ids of the spaces that have their own spec/screens.json
 * @param {string[]} wireframeIds
 * @param {string[]} diagramIds
 */
export function allTargets(config, specSpaces, wireframeIds, diagramIds) {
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
 * @param {string[]} all
 * @param {string | null} only
 * @param {string[]} spaceIds the spaces of design.json
 */
export function chooseTargets(all, only, spaceIds) {
  const spaceAsked = spaceIds.includes(only);
  const chosen = all.filter((path) => !only || only === path || ((IMAGE_KINDS.includes(only) || spaceAsked) && path.startsWith(`${only}/`)));
  if (!chosen.length) throw unknownTargetError(only);
  return chosen;
}

/**
 * What a target is: the picture of a canvas (`kind` wireframes or diagrams, `id` the id below it) or the scenarios of a page, a
 * component or a spec (`kind` 'screens', `id` the target itself).
 * @param {string} target
 * @returns {{ kind: string, id: string }}
 */
export function shotTarget(target) {
  const kind = IMAGE_KINDS.find((name) => target.startsWith(`${name}/`));
  return kind ? { kind, id: target.slice(kind.length + 1) } : { kind: 'screens', id: target };
}

/** The values of a list, or the one asked when it is in the list. */
export const pick = (values, only) => (only ? values.filter((value) => value === only) : values);

/** Whether the run covers every language and viewport (then the old pictures of a target are removed first). */
export const isFullRun = (options) => !options.lang && !options.viewport;

/** Whether a target is a component (shot in its demo page unless a scenario names another file). */
export const isComponentTarget = (path) => new RegExp(`(^|/)${COMPONENTS}/`).test(path);

/**
 * The pictures of a target, in the order they are made: each scenario, in each language, in each viewport. A generator, as the
 * loops of 0.1.x were: a scenario is read when its turn comes (the pictures of the ones before it are made when it is malformed).
 * @returns {Generator<{ scenario: any, lang: string, viewport: string }>}
 */
export function* shotJobs(scenarios, config, options) {
  for (const scenario of scenarios) {
    for (const lang of pick(config.languages, options.lang)) {
      for (const viewport of pick(scenario.viewports ?? Object.keys(config.viewports), options.viewport)) yield { scenario, lang, viewport };
    }
  }
}

/** The folder of the pictures of a target, from the design folder. */
export const shotFolder = (path) => uiPath(UI_LAYOUT.screenshots, path);
/** The file name of the picture of a scenario. */
export const shotFileName = (scenario, lang, viewport) => `${scenario.name}.${lang}.${viewport}.png`;
/** The file of the picture of a wireframe or a diagram, from the design folder. */
export const imageFile = (kind, id) => `${SHOT_FOLDERS[kind]}/${kind}/${id}.png`;
/** The names of the pictures in a folder. */
export const pictureNames = (names) => names.filter((name) => name.endsWith('.png'));

/** The address of a scenario on the local server (`origin` is its http://localhost:<port>). */
export function shotUrl(origin, path, scenario, lang) {
  const url = new URL(`/${path}/${scenario.url ?? ''}`, origin);
  url.searchParams.set('lang', lang);
  url.searchParams.set('state', scenario.state ?? 'default');
  url.searchParams.set('shot', '1');
  if (scenario.measure) url.searchParams.set('measure', '1');
  return url.href;
}

/** The size of an SVG image, from its width and height attributes. */
export const imageSize = (svg) => [Number(svg.match(/width="(\d+)"/)[1]), Number(svg.match(/height="(\d+)"/)[1])];

/** The error of a step that is none of the known ones. */
export const unknownStepError = (step) => new DesignError('shoot-unknown-step', `Unknown step ${JSON.stringify(step)}`, { step });

/** The error of an element the keyboard cannot reach. */
export const cannotFocusError = (selector) => new DesignError('shoot-cannot-focus', `Could not reach ${selector} with Tab`, { selector });

const STEP_KINDS = Object.freeze(['click', 'hover', 'focus', 'measure', 'fill', 'press', 'scroll', 'wait']);

/** A step of a scenario as its kind and its value (the first kind set, in the order of the list). */
export function stepOf(step) {
  const kind = STEP_KINDS.find((name) => step[name]);
  if (!kind) throw unknownStepError(step);
  return { kind, value: step[kind] };
}

/** The line printed for a browser warning. */
export const warningLine = (path, text) => `  ${path}: ${text}`;
/** The line printed for a page wider than its viewport. */
export const overflowLine = (path, scenario, lang, viewport, pixels) => `  OVERFLOW ${path} ${scenario.name} ${lang} ${viewport}: ${pixels}px wider than the viewport`;
/** The last line of the command. */
export const summaryLine = (count, designDir) => `${count} screenshot(s) in ${designDir}/${SHOT_FOLDERS[PAGES]}/ and ${designDir}/${SHOT_FOLDERS[DIAGRAMS]}/`;
