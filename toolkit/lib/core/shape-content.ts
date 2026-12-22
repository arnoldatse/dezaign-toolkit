// What the inside of a shape file may hold. A shape comes with the design and its inside is inserted into the page as it is,
// so anything not listed here is refused. Pure, one pass over the text.

/** The elements a shape may draw with, in lower case. */
export const SHAPE_ELEMENTS: readonly string[] = Object.freeze([
  'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'title', 'desc', 'defs',
  'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'pattern', 'symbol', 'use',
]);
/** The attributes of these elements, in lower case (the fill, stroke and font families, data-name and aria-* go apart). */
export const SHAPE_ATTRIBUTES: readonly string[] = Object.freeze([
  // general
  'id', 'class', 'style', 'transform', 'role', 'xml:space', 'href', 'xlink:href',
  // geometry
  'x', 'y', 'x1', 'y1', 'x2', 'y2', 'dx', 'dy', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'd', 'points', 'width', 'height',
  'viewbox', 'preserveaspectratio', 'pathlength', 'offset', 'rotate', 'textlength', 'lengthadjust',
  // paint
  'opacity', 'color', 'display', 'visibility', 'vector-effect', 'paint-order', 'stop-color', 'stop-opacity', 'clip-path', 'clip-rule', 'mask',
  // text
  'text-anchor', 'dominant-baseline', 'alignment-baseline', 'baseline-shift', 'letter-spacing', 'word-spacing', 'text-decoration',
  // units
  'gradientunits', 'gradienttransform', 'spreadmethod', 'patternunits', 'patterncontentunits', 'patterntransform', 'clippathunits', 'maskunits', 'maskcontentunits',
]);
const ATTRIBUTE_FAMILY = /^(fill|stroke|font)(-[a-z]+)*$/;
// Nothing loads or runs from these: any value. No other data-*: the screens act on the clicks on some of them.
const FREE_ATTRIBUTE = /^(data-name|aria-[a-z]+)$/;
// only url(#…), a part of the shape itself, is let through
const LOADS_ELSEWHERE = /(src|image|image-set|cross-fade)\(|url\((?!\s*["']?#)/i;
// their content is read as HTML, where a <title> swallows what follows as text: text only inside them
const TEXT_ONLY = /^(desc|title)$/;

// One sticky pattern per token, so that a long damaged file is read in one pass (no nested repetition).
// Names are made of the characters listed: the HTML parser separates words on others than these patterns would.
// `<` is refused in a quoted value, as in XML.
const TEXT = /[^<]+/y;
const END_TAG = /<\/([A-Za-z][A-Za-z0-9_:.-]*)[ \t\r\n]*>/y;
const START_TAG = /<([A-Za-z][A-Za-z0-9_:.-]*)/y;
const ATTRIBUTE = /[ \t\r\n]+([A-Za-z_][A-Za-z0-9_:.-]*)[ \t\r\n]*=[ \t\r\n]*(?:"([^"<]*)"|'([^'<]*)')/y;
const TAG_END = /[ \t\r\n]*(\/?)>/y;

const scriptInShapeError = (id: string) => new Error(`${id}.svg: no script in a shape`);
const notAllowedInShapeError = (id: string, what: string) => new Error(`${id}.svg: not allowed in a shape: ${what}`);

/** What an element is in, itself counted: what a reference made there would multiply. */
interface Context {
  /** it has an id, or is below one: a <use> can repeat it */
  repeatable: boolean;
  /** in a <mask> or a <clipPath> */
  masked: boolean;
  /** in a <pattern> */
  tiled: boolean;
}
/** An element that is open, its name in lower case. */
interface OpenElement extends Context {
  name: string;
}
const OUTSIDE: Context = Object.freeze({ repeatable: false, masked: false, tiled: false });

function checkElementName(id: string, name: string) {
  const lower = name.toLowerCase();
  if (lower === 'script') throw scriptInShapeError(id);
  if (!SHAPE_ELEMENTS.includes(lower)) throw notAllowedInShapeError(id, `<${name}>`);
  return lower;
}

function checkAttribute(id: string, name: string, value: string, { masked, tiled }: Context) {
  const lower = name.toLowerCase();
  if (lower.startsWith('on')) throw scriptInShapeError(id);
  if (FREE_ATTRIBUTE.test(lower)) return;
  if (!SHAPE_ATTRIBUTES.includes(lower) && !ATTRIBUTE_FAMILY.test(lower)) throw notAllowedInShapeError(id, name);
  if (/javascript:/i.test(value)) throw scriptInShapeError(id);
  const leaves = (lower === 'href' || lower === 'xlink:href') && !value.startsWith('#');
  // a mask, a clip or a pattern that uses another one, level after level, multiplies what is drawn (a gradient does not:
  // fill="url(#…)" stays possible in a mask)
  const refers = /url\(/i.test(value);
  const chains = (tiled && refers) || (masked && (lower === 'mask' || lower === 'clip-path' || (lower === 'style' && refers)));
  // `&` and `\` would hide a url( from the patterns
  if (leaves || chains || /[&\\]/.test(value) || LOADS_ELSEWHERE.test(value)) throw notAllowedInShapeError(id, `${name}="${value.slice(0, 40)}"`);
}

/** The element of a start tag, refused where it is: inside a text only element, or a <use> that another <use> could repeat. */
function checkStartTag(id: string, name: string, around: OpenElement | undefined) {
  const element = checkElementName(id, name);
  if (around && TEXT_ONLY.test(around.name)) throw notAllowedInShapeError(id, `<${name}> in <${around.name}>`);
  // a <use> of a group of <use>, level after level, doubles what is drawn each time
  if (element === 'use' && around?.repeatable) throw notAllowedInShapeError(id, '<use> in an element with an id');
  return element;
}

/** What the element is in, from what is around it and its own name. */
const contextOf = (name: string, around: Context): Context => ({
  repeatable: around.repeatable,
  masked: around.masked || name === 'mask' || name === 'clippath',
  tiled: around.tiled || name === 'pattern',
});

/**
 * Throws unless the inside of a shape is text and properly nested tags of the allowed elements, with allowed attributes.
 * @param id the shape, named in the error
 */
export function checkShapeContent(id: string, content: string) {
  let at = 0;
  const open: OpenElement[] = [];
  const read = (pattern: RegExp) => {
    pattern.lastIndex = at;
    const found = pattern.exec(content);
    if (found) at = pattern.lastIndex;
    return found;
  };
  const refusedRest = () => notAllowedInShapeError(id, content.slice(at, at + 40));
  // `!`: the groups read from a match are always there (one of the two quoted values of an attribute)
  while (at < content.length) {
    if (read(TEXT)) continue;
    const end = read(END_TAG);
    if (end) {
      if (open.pop()?.name !== checkElementName(id, end[1]!)) throw notAllowedInShapeError(id, `</${end[1]}>`);
      continue;
    }
    const start = read(START_TAG);
    if (!start) throw refusedRest();
    const around = open.at(-1);
    const name = checkStartTag(id, start[1]!, around);
    const context = contextOf(name, around ?? OUTSIDE);
    for (let found = read(ATTRIBUTE); found; found = read(ATTRIBUTE)) {
      checkAttribute(id, found[1]!, found[2] ?? found[3]!, context);
      context.repeatable ||= found[1]!.toLowerCase() === 'id';
    }
    const close = read(TAG_END);
    if (!close) throw refusedRest();
    if (!close[1]) open.push({ name, ...context });
  }
  // the commonest way to make the saved .svg of a diagram unreadable
  const left = open.at(-1);
  if (left) throw notAllowedInShapeError(id, `<${left.name}> without its end tag`);
}

/** The text without its XML comments, in one pass. */
export function withoutComments(text: string) {
  let kept = '';
  let from = 0;
  for (;;) {
    const open = text.indexOf('<!--', from);
    const close = open < 0 ? -1 : text.indexOf('-->', open + 4);
    if (close < 0) return kept + text.slice(from);
    kept += text.slice(from, open);
    from = close + 3;
  }
}
