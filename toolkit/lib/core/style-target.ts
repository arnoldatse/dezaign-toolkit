// The rules of the Edit mode (lib/details/screens/modes/edit-mode.ts): which stylesheet a change of a class goes to, the
// properties the inspector lists, what each of them offers, and whether a text is shared beyond the page.
// The server writes only the stylesheets EDITABLE matches (tools/core/styles), and `check` reports the colors isRawColor
// finds (tools/core/check-styles): a change of either changes what they do.
// The `!`: split gives at least one part, and the first rule is read once the list is not empty.
import { dirOf } from './spaces.js';

// a stylesheet of the shared space or of a space (client/web/pages/home/page.css): localPath() is its path in its space
export const EDITABLE = /^((?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*)(pages\/[\w-]+\/page\.css|components\/[\w-]+\/[\w-]+\.css|styles\/[\w-]+\.css)$/;
export const localPath = (file: string): string => file.match(EDITABLE)?.[2] ?? file;

/** A component's stylesheet, in the shared space or in a space. */
export const isComponentSheet = (file: string): boolean => localPath(file).startsWith('components/');
/** A shared stylesheet (styles/), in the shared space or in a space. */
export const isSharedSheet = (file: string): boolean => localPath(file).startsWith('styles/');

/** Whether a change of this stylesheet spreads beyond the page: a component's or a shared one. */
export const spreads = (file: string): boolean => isComponentSheet(file) || isSharedSheet(file);

/** The block of a class: 'toggle' for .toggle__face and .toggle--on. */
export const blockOf = (cls: string): string => cls.split('__')[0]!.split('--')[0]!;

/** The class of an element a change goes to first: its own (block__element) before a block. */
export const ownClass = (classes: readonly string[]): string | undefined => [...classes].sort((a, b) => Number(b.includes('__')) - Number(a.includes('__')))[0];

/** The stylesheet of a component, in its space. */
export const componentFile = (id: string, spaces: ReadonlyMap<string, string>): string => `${dirOf(spaces.get(id) ?? '')}components/${id}/${id}.css`;

export interface TargetInput {
  cls: string;
  /** the path of the page */
  page: string;
  /** the space of the page */
  space: string;
  componentIds: ReadonlySet<string>;
  /** component id -> its space */
  componentSpaces: ReadonlyMap<string, string>;
  /** the stylesheets of the page that already style the class, in their order */
  rules: readonly { file: string }[];
  /** the component that rendered the element */
  owner: string | null;
}

// Where a change goes: an element that belongs to a component is changed in the component, never in the page
// 1. a class of a component (its block is a component id: .toggle__face) -> components/<id>/<id>.css
// 2. a class already styled in a component's stylesheet -> that stylesheet
// 3. a class of the page (its block is the page id: .dashboard__card) -> pages/<id>/page.css
// 4. a class styled elsewhere (a shared utility of styles/base.css) -> that file, with a warning
// 5. an unknown class inside a component (not the page's shell) -> that component; else the page
export function targetFile({ cls, page, space, componentIds, componentSpaces, rules, owner }: TargetInput): string {
  const block = blockOf(cls);
  const pageId = page.match(/\/pages\/([\w-]+)\//)?.[1];
  const demoId = page.match(/\/components\/([\w-]+)\//)?.[1];
  if (componentIds.has(block)) return componentFile(block, componentSpaces);
  const styled = rules.find((rule) => isComponentSheet(rule.file));
  if (styled) return styled.file;
  if (block === pageId) return `${dirOf(space)}pages/${pageId}/page.css`;
  if (rules.length) return rules[0]!.file;
  if (owner) return componentFile(owner, componentSpaces);
  if (pageId) return `${dirOf(space)}pages/${pageId}/page.css`;
  if (demoId) return componentFile(demoId, componentSpaces);
  return 'styles/base.css';
}

/** The stylesheets of a page that also style the class, so may override the one changed. */
export const overridesOf = (file: string, rules: readonly { file: string }[]): string[] =>
  rules.filter((rule) => rule.file !== file && localPath(rule.file).startsWith('pages/')).map((rule) => rule.file);

/** What a property takes: the tokens of a kind of KIND, or the gradient helper, which has no tokens of its own. */
export type PropertyKind = keyof typeof KIND | 'gradient';
/** A property of the inspector, with its kind. */
export type Property = readonly [property: string, kind?: PropertyKind];

const list = <Item>(...items: Item[]): readonly Item[] => Object.freeze(items);
const property = (name: string, kind?: PropertyKind): Property => Object.freeze(kind === undefined ? ([name] as const) : ([name, kind] as const));
const group = (name: string, ...properties: Property[]) => Object.freeze([name, Object.freeze(properties)] as const);

/** The values a property offers besides the tokens. */
export const KEYWORDS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'border-style': list('none', 'solid', 'dashed', 'dotted'),
  'border-width': list('0', '1px', '2px'),
  display: list('block', 'flex', 'grid', 'inline-flex', 'inline-block', 'none'),
  'flex-direction': list('row', 'column', 'row-reverse', 'column-reverse'),
  'flex-wrap': list('nowrap', 'wrap'),
  'align-items': list('stretch', 'flex-start', 'center', 'flex-end', 'baseline'),
  'justify-content': list('flex-start', 'center', 'flex-end', 'space-between', 'space-around'),
  'text-align': list('left', 'center', 'right'),
  position: list('static', 'relative', 'absolute', 'sticky', 'fixed'),
  opacity: list('1', '0.9', '0.8', '0.7', '0.6', '0.5', '0.4', '0.3', '0.2', '0.1', '0'),
  width: list('auto', '100%', 'max-content', 'min-content'),
  'max-width': list('none', '100%'),
  'background-image': list('none'),
  'backdrop-filter': list('none'),
  'box-shadow': list('none'),
  margin: list('0', 'auto'),
  'margin-inline': list('0', 'auto'),
});

/** The groups of the inspector and their properties, in the order shown. */
export const GROUPS: readonly (readonly [group: string, properties: readonly Property[]])[] = Object.freeze([
  group('layout', property('display'), property('flex-direction'), property('flex-wrap'), property('align-items'), property('justify-content'), property('gap', 'spacing')),
  group('spacing', property('padding', 'spacing'), property('padding-block', 'spacing'), property('padding-inline', 'spacing'), property('margin', 'spacing'), property('margin-block', 'spacing'), property('margin-inline', 'spacing')),
  group('fill', property('background-color', 'color'), property('background-image', 'gradient'), property('border-width'), property('border-style'), property('border-color', 'color'), property('border-radius', 'radius')),
  group('text', property('color', 'color'), property('font-size', 'font'), property('font-weight', 'weight'), property('text-align')),
  group('size', property('width', 'size'), property('max-width', 'size'), property('min-height', 'size')),
  group('effects', property('opacity'), property('box-shadow', 'shadow'), property('backdrop-filter', 'blur')),
  group('position', property('position'), property('top', 'spacing'), property('right', 'spacing'), property('bottom', 'spacing'), property('left', 'spacing'), property('z-index', 'z')),
]);

/** Which token names a kind of property takes. */
export const KIND = Object.freeze({
  spacing: /^--(spacing|space|layout)-/,
  size: /^--(spacing|space|layout|size)-/,
  color: /^--color-/,
  radius: /^--radius-/,
  shadow: /shadow/,
  blur: /blur/,
  font: /^--font-size-/,
  weight: /^--font-weight-/,
  z: /^--z-/,
});

/** The values the inspector lists for a property: its keywords, then the tokens of its kind. */
export function valueOptions(name: string, kind: PropertyKind | undefined, tokens: readonly string[]): string[] {
  // no kind and 'gradient' have no entry
  const names = (KIND as Readonly<Partial<Record<string, RegExp>>>)[kind ?? ''];
  return [...(KEYWORDS[name] ?? []), ...(names ? tokens.filter((token) => names.test(token)).map((token) => `var(${token})`) : [])];
}

const RAW_SIZE = /(?<![\w-])\d+(\.\d+)?(px|rem|em)\b/;
const RAW_COLOR = /#[0-9a-f]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/i;

export const isRawColor = (value: string): boolean => RAW_COLOR.test(value);

/** Whether a declared value is written by hand where a token is expected (1px, 2px and 0 alone are not). */
export const isRawValue = (value: string): boolean => (RAW_SIZE.test(value) && !/^(1px|2px|0)$/.test(value)) || isRawColor(value);

/** A declared value as shown: a token by its name. */
export const shownDeclaration = (value: string): string => value.replace(/^var\((--[\w-]+)\)$/, '$1');

/**
 * The folder of a page or of a component's demo, as the server names the files of the design; '' when the path is not one.
 * A page of a space has none either, so none of its texts is said shared (DT-167).
 */
export const ownFolderOf = (path: string): string => path.match(/^\/(pages|components)\/[\w-]+\//)?.[0].slice(1) ?? '';

/** Whether a text key used by these files is used beyond the folder of the page. */
export const isSharedText = (uses: readonly string[], ownFolder: string): boolean => uses.some((file) => !file.startsWith(ownFolder));
