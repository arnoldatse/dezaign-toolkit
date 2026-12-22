// Markdown to HTML for the documents of the design (features, plans, architecture), with no dependency. Raw HTML in the
// Markdown is shown as text (never run). The common syntax: headings, paragraphs, **bold**, *italic*, `code`, ~~struck~~,
// [links](url), ![images](url), lists (- and 1.), task lists (- [ ] / - [x]), > quotes, ``` code blocks ```, tables,
// --- rules.
//
// Embeds: a Markdown image (or link, for a page) whose title starts with "dezaign:" names a canvas of the design. Any
// Markdown reader shows the image (the SVG next to the JSON) and a reader, human or model, sees what it is and where;
// the toolkit shows the canvas itself (zoom, pan, open in its editor):
//   ![Diagram: Overview](../architecture/diagrams/overview.svg "dezaign:diagram/overview")
//   ![Wireframe: Home](../ui/wireframes/home.svg "dezaign:wireframe/home")
//   [Page: Home, empty](../ui/pages/home/index.html "dezaign:page/home?state=empty")
//   a page of a space names its space first: "dezaign:page/client/web/home" (../ui/client/web/pages/home/index.html)
//   renderMarkdown(text)       { html, headings: [{ level, text, id }], embeds: [{ kind, id, query, alt }] }
//   embedSyntax(kind, id, title, fromFolder, query)   the Markdown line that embeds a canvas, its path relative to the document

// an id may hold folders: mobile/onboarding
export const EMBED = /^dezaign:(diagram|wireframe|page)\/([a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)(\?[^\s"]*)?$/;

const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safeUrl = (url) => (/^\s*(javascript|data|vbscript):/i.test(url) ? '#' : url);
export const slugOf = (text) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'section';

function inline(text, embeds) {
  const codes = [];
  let out = esc(text).replace(/`([^`]+)`/g, (match, code) => `\u0000${codes.push(`<code>${code}</code>`) - 1}\u0000`);
  // images (and embeds), then links: [text](url "title")
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (match, alt, src, title = '') => {
    const embed = title.match(EMBED);
    if (embed) {
      embeds.push({ kind: embed[1], id: embed[2], query: embed[3] ?? '', alt });
      return `<span class="tk-md-embed" data-embed="${embed[1]}/${embed[2]}${esc(embed[3] ?? '')}" data-alt="${alt}" data-src="${src}"></span>`;
    }
    return `<img src="${safeUrl(src)}" alt="${alt}"${title ? ` title="${title}"` : ''}>`;
  });
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (match, label, href, title = '') => {
    const embed = title.match(EMBED);
    if (embed) {
      embeds.push({ kind: embed[1], id: embed[2], query: embed[3] ?? '', alt: label });
      return `<span class="tk-md-embed" data-embed="${embed[1]}/${embed[2]}${esc(embed[3] ?? '')}" data-alt="${label}" data-src="${href}"></span>`;
    }
    const external = /^https?:/i.test(href);
    return `<a href="${safeUrl(href)}"${external ? ' target="_blank" rel="noopener"' : ''}${title ? ` title="${title}"` : ''}>${label}</a>`;
  });
  out = out
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/(^|[^_\w])_([^_\s][^_]*?)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/ {2,}$/g, '<br>');
  return out.replace(/\u0000(\d+)\u0000/g, (match, index) => codes[Number(index)]);
}

export function renderMarkdown(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  const headings = [];
  const embeds = [];
  const used = new Map();
  let index = 0;
  const isBlank = (line) => !line.trim();
  const tableRow = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
  while (index < lines.length) {
    const line = lines[index];
    if (isBlank(line)) {
      index += 1;
      continue;
    }
    const fence = line.match(/^\s*(```|~~~)\s*([\w-]*)\s*$/);
    if (fence) {
      const body = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith(fence[1])) body.push(lines[index++]);
      index += 1;
      html.push(`<pre><code${fence[2] ? ` class="language-${esc(fence[2])}"` : ''}>${esc(body.join('\n'))}</code></pre>`);
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) {
      const level = heading[1].length;
      const base = slugOf(heading[2]);
      const count = used.get(base) ?? 0;
      used.set(base, count + 1);
      const id = count ? `${base}-${count}` : base;
      headings.push({ level, text: heading[2], id });
      html.push(`<h${level} id="${id}">${inline(heading[2], embeds)}</h${level}>`);
      index += 1;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      html.push('<hr>');
      index += 1;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) body.push(lines[index++].replace(/^\s*>\s?/, ''));
      const inner = renderMarkdown(body.join('\n'));
      embeds.push(...inner.embeds);
      html.push(`<blockquote>${inner.html}</blockquote>`);
      continue;
    }
    if (line.includes('|') && index + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[index + 1])) {
      const head = tableRow(line);
      const align = tableRow(lines[index + 1]).map((cell) => (cell.startsWith(':') && cell.endsWith(':') ? 'center' : cell.endsWith(':') ? 'right' : ''));
      index += 2;
      const rows = [];
      while (index < lines.length && lines[index].includes('|') && !isBlank(lines[index])) rows.push(tableRow(lines[index++]));
      const cell = (tag, text, column) => `<${tag}${align[column] ? ` style="text-align:${align[column]}"` : ''}>${inline(text, embeds)}</${tag}>`;
      html.push(`<div class="tk-md-table"><table><thead><tr>${head.map((text, column) => cell('th', text, column)).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${head.map((x, column) => cell('td', row[column] ?? '', column)).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    const item = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (item) {
      const ordered = /\d/.test(item[2]);
      const items = [];
      while (index < lines.length) {
        const current = lines[index].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (current && current[1].length <= item[1].length + 1) {
          items.push([current[3]]);
          index += 1;
        } else if (!isBlank(lines[index]) && /^\s{2,}/.test(lines[index]) && items.length) {
          items.at(-1).push(lines[index].replace(/^\s{2,4}/, ''));
          index += 1;
        } else break;
      }
      html.push(`<${ordered ? 'ol' : 'ul'}${items.some(([first]) => /^\[[ xX]\]\s/.test(first)) ? ' class="tk-md-tasks"' : ''}>${items.map(([first, ...rest]) => {
        const task = first.match(/^\[([ xX])\]\s+(.*)$/);
        const nested = rest.length ? renderMarkdown(rest.join('\n')) : null;
        if (nested) embeds.push(...nested.embeds);
        const body = task ? `<input type="checkbox" disabled${task[1] !== ' ' ? ' checked' : ''}> ${inline(task[2], embeds)}` : inline(first, embeds);
        return `<li>${body}${nested ? nested.html : ''}</li>`;
      }).join('')}</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }
    const paragraph = [];
    while (index < lines.length && !isBlank(lines[index]) && !/^(#{1,6}\s|\s*```|\s*~~~|\s*>|\s*([-*+]|\d+[.)])\s)/.test(lines[index])) paragraph.push(lines[index++]);
    if (!paragraph.length) paragraph.push(lines[index++]);
    const content = paragraph.map((part) => inline(part, embeds)).join(' ');
    html.push(/^<span class="tk-md-embed"[^>]*><\/span>$/.test(content) ? content : `<p>${content}</p>`);
  }
  return { html: html.join('\n'), headings, embeds };
}

// The relative path from a document's folder (under content/) to a file of the design (under content/)
export function relativePath(fromFolder, to) {
  const from = fromFolder.split('/').filter(Boolean);
  const target = to.split('/').filter(Boolean);
  while (from.length && target.length && from[0] === target[0]) {
    from.shift();
    target.shift();
  }
  return [...from.map(() => '..'), ...target].join('/') || '.';
}

export const EMBED_FILES = Object.freeze({
  diagram: (id) => `architecture/diagrams/${id}.svg`,
  wireframe: (id) => `ui/wireframes/${id}.svg`,
  // a page's reference holds its space: client/web/home is ui/client/web/pages/home/
  page: (ref) => `ui/${ref.split('/').slice(0, -1).map((part) => `${part}/`).join('')}pages/${ref.split('/').pop()}/index.html`,
});

export function embedSyntax(kind, id, title, fromFolder, query = '') {
  const path = relativePath(fromFolder, EMBED_FILES[kind](id));
  const label = `${{ diagram: 'Diagram', wireframe: 'Wireframe', page: 'Page' }[kind]}: ${title}`.replace(/[[\]]/g, '');
  return kind === 'page' ? `[${label}](${path} "dezaign:page/${id}${query}")` : `![${label}](${path} "dezaign:${kind}/${id}")`;
}
