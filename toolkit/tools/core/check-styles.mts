// Pure rules of `npm run check`, styles and markup: only tokens in a stylesheet, no inline style, a page or a component sees only
// the components of its chain, a page uses the components instead of rewriting their markup. A file is given as its text and
// the name the check shows for it (`label`). No I/O.
import { chainOf, spaceOf } from '../../lib/core/spaces.js';
import { isRawColor } from '../../lib/core/style-target.js';
import { UI_LAYOUT, joinPath } from './layout.mjs';
import { withoutMarkupComments } from './tree.mjs';
import type { DesignConfig } from '../../lib/core/design-config.js';

/** A file of the design: the name the check shows for it, and its text. */
export interface Source {
  label: string;
  text: string;
}

/** A raw color or a raw size in a stylesheet, line by line (an error each). */
export function rawValueErrors({ label, text }: Source) {
  const errors: string[] = [];
  text.split('\n').forEach((line, index) => {
    const where = `${label}:${index + 1}`;
    if (isRawColor(line)) errors.push(`${where}: raw color, use a token`);
    // a breakpoint is written in its @media or @container line (custom properties cannot be used there)
    if (!/@(media|container)\b/.test(line) && /(?<![\w-])(?!1px|2px)\d+(\.\d+)?(px|rem|em)\b/.test(line)) errors.push(`${where}: raw size, use a token`);
  });
  return errors;
}

/** An inline style in the html of a page or a component (an error). */
export const inlineStyleErrors = ({ label, text }: Source) => (/\sstyle="/.test(text) ? [`${label}: inline style, use a class`] : []);

/**
 * A page or a component uses the components of its chain only (never those of a sibling space).
 * @param source `text` as it is in the file
 * @param spaceOfComponent the space of each component id
 */
export function componentChainErrors({ label, space, text }: Source & { space: string }, spaceOfComponent: ReadonlyMap<string, string>) {
  const errors: string[] = [];
  const markup = withoutMarkupComments(text);
  // `!`: the group of the pattern is always there, and `has` comes before `get`
  for (const id of new Set([...markup.matchAll(/<ds-([a-z0-9-]+)/g)].map((match) => match[1]!))) {
    if (spaceOfComponent.has(id) && !chainOf(space).includes(spaceOfComponent.get(id)!)) errors.push(`${label}: uses ds-${id}, a component of ${spaceOfComponent.get(id)}, not seen from ${space || 'the shared space'} (move it up to a space both see)`);
  }
  return errors;
}

/** The space of each component of design.json, by id. */
export const spaceOfComponents = (config: Pick<DesignConfig, 'components'>) => new Map(config.components.map((component) => [component.id, spaceOf(component)]));

/** The component documents the check reads: the .md of each component (relative to ui/). */
export const componentDocPath = (config: Pick<DesignConfig, 'components'>, id: string) => joinPath(spaceOf(config.components.find((component) => component.id === id)), UI_LAYOUT.components, id, `${id}.md`);

/**
 * The element classes (<id>__…) that a component's "## Usage" section names: a page may write those.
 * @param docs the text of the .md of each component id ('' when it is not there)
 */
export function pageClassesOf(docs: ReadonlyMap<string, string>) {
  const allowed = new Set<string>();
  for (const [id, doc] of docs) {
    const usage = doc.split(/^## /m).find((section) => section.startsWith('Usage')) ?? '';
    for (const match of usage.matchAll(new RegExp(`\\b${id}__[\\w-]+`, 'g'))) allowed.add(match[0]);
  }
  return allowed;
}

/**
 * A page uses the components, it does not rewrite their markup (a development session would copy the copy): a class equal to a
 * component id, or one of its elements (<id>__…), written in a page means the component's markup was written by hand. Pages are
 * source html, so every occurrence counts, except the element classes the component's "## Usage" section gives to pages.
 * Returns warnings.
 * @param ids the component ids
 * @param allowed from `pageClassesOf`
 */
export function handWrittenMarkupWarnings({ label, text }: Source, ids: string[], allowed: ReadonlySet<string>) {
  // `!`: the group of the pattern is always there
  const classes = [...text.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1]!.split(/\s+/));
  const found = classes.filter((name) => ids.some((id) => name === id || (name.startsWith(`${id}__`) && !allowed.has(name))));
  return found.length ? [`${label}: component markup written by hand (${[...new Set(found)].join(', ')}), use the ds- element`] : [];
}
