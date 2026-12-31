// Markdown to HTML for the documents of the design (features, plans, architecture), with no dependency. Raw HTML in the
// Markdown is shown as text (never run). A link or an image whose address is not web, mail, phone or relative stays as its
// Markdown text. The common syntax: headings, paragraphs, **bold**, *italic*, `code`, ~~struck~~,
// [links](url), ![images](url), lists (- and 1.), task lists (- [ ] / - [x]), > quotes, ``` code blocks ```, tables,
// --- rules. Quotes and lists are read 100 levels deep, counted together: what is deeper is shown as its Markdown text, in
// one paragraph.
//
// Embeds: a Markdown image (or link, for a page) whose title starts with "dezaign:" names a canvas of the design. Any
// Markdown reader shows the image (the SVG next to the JSON) and a reader, human or model, sees what it is and where;
// the toolkit shows the canvas itself (zoom, pan, open in its editor):
//   ![Diagram: Overview](../architecture/diagrams/overview.svg "dezaign:diagram/overview")
//   ![Wireframe: Home](../ui/wireframes/home.svg "dezaign:wireframe/home")
//   [Page: Home, empty](../ui/pages/home/index.html "dezaign:page/home?state=empty")
//   a page of a space names its space first: "dezaign:page/client/web/home" (../ui/client/web/pages/home/index.html)
//   renderMarkdown(text)       a RenderedMarkdown: the HTML, its headings and the canvases it embeds
//   embedOf(value)  embedLine(embed, src)   an embed of the HTML read back, and its Markdown line
//   embedSyntax(kind, id, title, fromFolder, query)   the Markdown line that embeds a canvas, its path relative to the document

export type EmbedKind = 'diagram' | 'wireframe' | 'page';

/** A canvas a document shows. */
export interface Embed {
  kind: EmbedKind;
  id: string;
  /** '' or what follows the id (?state=empty) */
  query: string;
  alt: string;
}

export interface Heading {
  /** 1 to 6 */
  level: number;
  text: string;
  id: string;
}

export interface RenderedMarkdown {
  html: string;
  headings: Heading[];
  embeds: Embed[];
}

// What the query of an embed is made of (the inside of a character class of a `u` pattern): nothing that could end an attribute
// of the page, nor the mark of a placeholder of `inline`.
export const EMBED_QUERY_CHARACTERS = "\\p{L}\\p{N}_.~%=+,:;@/?#!$'()*-";
// an id may hold folders: mobile/onboarding
export const EMBED = new RegExp(`^dezaign:(diagram|wireframe|page)/([a-z0-9]+(?:-[a-z0-9]+)*(?:/[a-z0-9]+(?:-[a-z0-9]+)*)*)(\\?[${EMBED_QUERY_CHARACTERS}]*)?$`, 'u');

const esc = (text: unknown) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const URL_SCHEMES: readonly string[] = Object.freeze(['http', 'https', 'mailto', 'tel']);
/** Whether an address may become a link or an image: relative, or of an allowed scheme. */
function isAllowedUrl(url: string) {
  const scheme = url.match(/^([a-z][a-z0-9+.-]*):/i)?.[1];
  return scheme === undefined || URL_SCHEMES.includes(scheme.toLowerCase());
}
// they hide a scheme from isAllowedUrl (a browser drops them) and \u0000 is what marks a placeholder of `inline`
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g;
export const slugOf = (text: string): string => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'section';

/** The text of a heading without the `#` that close it, nor the spaces around them. */
// by hand: the pattern `\s*#*\s*$` is cubic on a long run of spaces
export function withoutClosingHashes(text: string) {
  const trimmed = text.trimEnd();
  let end = trimmed.length;
  while (trimmed[end - 1] === '#') end -= 1;
  return trimmed.slice(0, end).trimEnd();
}

/** The level and the text of a line that is a heading, else null. */
function headingOf(line: string) {
  // `!`: the group of the pattern is always there
  const level = line.match(/^(#{1,6})\s/)?.[1]!.length;
  if (!level) return null;
  const text = withoutClosingHashes(line.slice(level).trimStart());
  // a line separator of Unicode inside it: not a heading, as in 0.1.x
  return /[\u2028\u2029]/.test(text) ? null : { level, text };
}

/** A part kept aside from the later replacements: what the page shows, and its Markdown (escaped), the text of an attribute. */
interface KeptPart {
  html: string;
  source: string;
}

// The parts kept aside of a line, a placeholder in the place of each; a part may hold earlier placeholders.
function createKeptParts() {
  const parts: KeptPart[] = [];
  // `!`: each placeholder is one written by `keep`
  const restore = (text: string, form: keyof KeptPart): string => text.replace(/\u0000(\d+)\u0000/g, (_match: string, index: string) => restore(parts[Number(index)]![form], form));
  return {
    keep: (html: string, source: string) => `\u0000${parts.push({ html, source }) - 1}\u0000`,
    htmlOf: (text: string) => restore(text, 'html'),
    /** The value of an attribute, or what is checked: escaped text only, no tag, so no quote that would end the value. */
    sourceOf: (text: string) => restore(text, 'source'),
  };
}
type KeptParts = ReturnType<typeof createKeptParts>;

const IMAGE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g;
const LINK = /\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g;

function keepEmbed(kept: KeptParts, embeds: Embed[], embed: RegExpMatchArray, [match, alt, src]: [string, string, string]) {
  // the pattern EMBED gives the kind and the id
  embeds.push({ kind: embed[1] as EmbedKind, id: embed[2]!, query: embed[3] ?? '', alt: kept.sourceOf(alt) });
  return kept.keep(`<span class="tk-md-embed" data-embed="${embed[1]}/${embed[2]}${embed[3] ?? ''}" data-alt="${kept.sourceOf(alt)}" data-src="${kept.sourceOf(src)}"></span>`, match);
}

// ![alt](url "title"). A refused address leaves the Markdown text as written.
function keepImages(text: string, kept: KeptParts, embeds: Embed[]) {
  return text.replace(IMAGE, (match: string, alt: string, src: string, title: string = '') => {
    const embed = kept.sourceOf(title).match(EMBED);
    if (embed) return keepEmbed(kept, embeds, embed, [match, alt, src]);
    // kept whole: the `]` of its alt would end the label of a link around it
    if (!isAllowedUrl(kept.sourceOf(src))) return kept.keep(match, match);
    const titled = title ? ` title="${kept.sourceOf(title)}"` : '';
    return kept.keep(`<img src="${kept.sourceOf(src)}" alt="${kept.sourceOf(alt)}"${titled}>`, match);
  });
}

// [label](url "title"), after the images. A refused address leaves the Markdown text as written.
function keepLinks(text: string, kept: KeptParts, embeds: Embed[]) {
  return text.replace(LINK, (match: string, label: string, href: string, title: string = '') => {
    const embed = kept.sourceOf(title).match(EMBED);
    if (embed) return keepEmbed(kept, embeds, embed, [match, label, href]);
    const address = kept.sourceOf(href);
    const rest = match.slice(label.length + 2);
    if (!isAllowedUrl(address)) return `[${label}]${kept.keep(rest, rest)}`;
    const external = /^https?:/i.test(address) ? ' target="_blank" rel="noopener"' : '';
    const titled = title ? ` title="${kept.sourceOf(title)}"` : '';
    // the tag is kept aside, so that the formatting does not change what was checked; its label is formatted
    return `${kept.keep(`<a href="${address}"${external}${titled}>`, '')}${label}</a>`;
  });
}

// two spaces or more at the end of a line break it (by hand: the pattern ` {2,}$` is quadratic on spaces inside a line)
function lineBreak(text: string) {
  if (!text.endsWith('  ')) return text;
  let end = text.length;
  while (text[end - 1] === ' ') end -= 1;
  return `${text.slice(0, end)}<br>`;
}

function inline(text: string, embeds: Embed[]) {
  const kept = createKeptParts();
  const coded = esc(text).replace(/`([^`]+)`/g, (match: string, code: string) => kept.keep(`<code>${code}</code>`, match));
  const formatted = keepLinks(keepImages(coded, kept, embeds), kept, embeds)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/(^|[^_\w])_([^_\s][^_]*?)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>');
  return kept.htmlOf(lineBreak(formatted));
}

// the levels of quotes and lists inside each other: each one calls the renderer again, so deeper content stays as its
// Markdown text rather than overflow the stack or the memory
const MAX_DEPTH = 100;

const isBlank = (line: string) => !line.trim();

export function renderMarkdown(text: string | null | undefined): RenderedMarkdown {
  return renderBlocks(String(text ?? '').replace(CONTROL_CHARACTERS, '').replace(/\r\n?/g, '\n').split('\n'), 0);
}

// the lines that are too deep to be read as blocks: their text, escaped, and the canvases it embeds
function renderAsText(lines: string[]): RenderedMarkdown {
  const embeds: Embed[] = [];
  const content = lines.filter((line) => !isBlank(line)).map((line) => inline(line, embeds)).join(' ');
  return { html: content ? `<p>${content}</p>` : '', headings: [], embeds };
}

// `depth`: how many quotes and lists hold these lines
function renderBlocks(lines: string[], depth: number): RenderedMarkdown {
  if (depth >= MAX_DEPTH) return renderAsText(lines);
  const html: string[] = [];
  const headings: Heading[] = [];
  const embeds: Embed[] = [];
  const used = new Map<string, number>();
  let index = 0;
  const tableRow = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
  // `lines[…]!`: every line is read after its index is compared with lines.length; a group with `!` is one its pattern always gives
  while (index < lines.length) {
    const line = lines[index]!;
    if (isBlank(line)) {
      index += 1;
      continue;
    }
    const fence = line.match(/^\s*(```|~~~)\s*([\w-]*)\s*$/);
    if (fence) {
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index]!.trim().startsWith(fence[1]!)) body.push(lines[index++]!);
      index += 1;
      html.push(`<pre><code${fence[2] ? ` class="language-${esc(fence[2])}"` : ''}>${esc(body.join('\n'))}</code></pre>`);
      continue;
    }
    const heading = headingOf(line);
    if (heading) {
      const { level, text } = heading;
      const base = slugOf(text);
      const count = used.get(base) ?? 0;
      used.set(base, count + 1);
      const id = count ? `${base}-${count}` : base;
      headings.push({ level, text, id });
      html.push(`<h${level} id="${id}">${inline(text, embeds)}</h${level}>`);
      index += 1;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      html.push('<hr>');
      index += 1;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body: string[] = [];
      while (index < lines.length && /^\s*>/.test(lines[index]!)) body.push(lines[index++]!.replace(/^\s*>\s?/, ''));
      const inner = renderBlocks(body, depth + 1);
      // one at a time, here and in a list: a spread gives each canvas as an argument, and very many overflow the stack
      for (const embed of inner.embeds) embeds.push(embed);
      html.push(`<blockquote>${inner.html}</blockquote>`);
      continue;
    }
    if (line.includes('|') && index + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[index + 1]!)) {
      const head = tableRow(line);
      const align = tableRow(lines[index + 1]!).map((cell) => (cell.startsWith(':') && cell.endsWith(':') ? 'center' : cell.endsWith(':') ? 'right' : ''));
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index]!.includes('|') && !isBlank(lines[index]!)) rows.push(tableRow(lines[index++]!));
      const cell = (tag: 'th' | 'td', text: string, column: number) => `<${tag}${align[column] ? ` style="text-align:${align[column]}"` : ''}>${inline(text, embeds)}</${tag}>`;
      html.push(`<div class="tk-md-table"><table><thead><tr>${head.map((text, column) => cell('th', text, column)).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${head.map((_, column) => cell('td', row[column] ?? '', column)).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    const item = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (item) {
      const ordered = /\d/.test(item[2]!);
      // each item: its first line, then the indented lines under it
      const items: [string, ...string[]][] = [];
      while (index < lines.length) {
        const current = lines[index]!.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (current && current[1]!.length <= item[1]!.length + 1) {
          items.push([current[3]!]);
          index += 1;
        } else if (!isBlank(lines[index]!) && /^\s{2,}/.test(lines[index]!) && items.length) {
          // `items.at(-1)!`: the condition checks that there is an item
          items.at(-1)!.push(lines[index]!.replace(/^\s{2,4}/, ''));
          index += 1;
        } else break;
      }
      html.push(`<${ordered ? 'ol' : 'ul'}${items.some(([first]) => /^\[[ xX]\]\s/.test(first)) ? ' class="tk-md-tasks"' : ''}>${items.map(([first, ...rest]) => {
        const task = first.match(/^\[([ xX])\]\s+(.*)$/);
        const nested = rest.length ? renderBlocks(rest, depth + 1) : null;
        if (nested) for (const embed of nested.embeds) embeds.push(embed);
        const body = task ? `<input type="checkbox" disabled${task[1] !== ' ' ? ' checked' : ''}> ${inline(task[2]!, embeds)}` : inline(first, embeds);
        return `<li>${body}${nested ? nested.html : ''}</li>`;
      }).join('')}</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }
    const paragraph: string[] = [];
    while (index < lines.length && !isBlank(lines[index]!) && !/^(#{1,6}\s|\s*```|\s*~~~|\s*>|\s*([-*+]|\d+[.)])\s)/.test(lines[index]!)) paragraph.push(lines[index++]!);
    if (!paragraph.length) paragraph.push(lines[index++]!);
    const content = paragraph.map((part) => inline(part, embeds)).join(' ');
    html.push(/^<span class="tk-md-embed"[^>]*><\/span>$/.test(content) ? content : `<p>${content}</p>`);
  }
  return { html: html.join('\n'), headings, embeds };
}

// The relative path from a document's folder (under content/) to a file of the design (under content/)
export function relativePath(fromFolder: string, to: string): string {
  const from = fromFolder.split('/').filter(Boolean);
  const target = to.split('/').filter(Boolean);
  while (from.length && target.length && from[0] === target[0]) {
    from.shift();
    target.shift();
  }
  return [...from.map(() => '..'), ...target].join('/') || '.';
}

export const EMBED_FILES: Readonly<Record<EmbedKind, (id: string) => string>> = Object.freeze({
  diagram: (id) => `architecture/diagrams/${id}.svg`,
  wireframe: (id) => `ui/wireframes/${id}.svg`,
  // a page's reference holds its space: client/web/home is ui/client/web/pages/home/
  page: (ref) => `ui/${ref.split('/').slice(0, -1).map((part) => `${part}/`).join('')}pages/${ref.split('/').pop()}/index.html`,
});

export function embedSyntax(kind: EmbedKind, id: string, title: string, fromFolder: string, query = ''): string {
  const path = relativePath(fromFolder, EMBED_FILES[kind](id));
  const label = `${{ diagram: 'Diagram', wireframe: 'Wireframe', page: 'Page' }[kind]}: ${title}`.replace(/[[\]]/g, '');
  return kind === 'page' ? `[${label}](${path} "dezaign:page/${id}${query}")` : `![${label}](${path} "dezaign:${kind}/${id}")`;
}

/** The canvas an embed of the rendered HTML names (data-embed, "<kind>/<id>?<query>"); what follows a second '?' is lost. */
export function embedOf(value: string): Pick<Embed, 'kind' | 'id' | 'query'> {
  // `as`: renderMarkdown writes the attribute
  const [kind, ...rest] = value.split('/') as [EmbedKind, ...string[]];
  const [id, query = ''] = rest.join('/').split('?') as [string, string?];
  return { kind, id, query: query ? `?${query}` : '' };
}

/** The Markdown line a canvas or a page shown in a document is kept as, `src` as written; only a page keeps its query. */
export const embedLine = ({ kind, id, query, alt }: Embed, src: string): string =>
  kind === 'page' ? `[${alt}](${src} "dezaign:page/${id}${query}")` : `![${alt}](${src} "dezaign:${kind}/${id}")`;
