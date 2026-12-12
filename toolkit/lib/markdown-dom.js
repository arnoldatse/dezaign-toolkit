// The rendered document back to Markdown: what is typed in the visual editor of a document (lib/documents-panel.js) is
// written to its Markdown file. Covers what lib/markdown.js renders: headings, paragraphs, **bold**, *italic*, ~~struck~~,
// `code`, links, images, lists (bullets, numbers, tasks, nested), quotes, code blocks, tables, rules, and the canvases
// (an element with data-md gives its own Markdown line). Browser only (it reads the DOM).
//   htmlToMarkdown(element)   the Markdown of the element's content, ending with a new line

const BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'PRE', 'BLOCKQUOTE', 'HR', 'TABLE', 'FIGURE', 'SECTION', 'ARTICLE']);
const isBlock = (node) => node.nodeType === 1 && (BLOCKS.has(node.tagName) || Boolean(node.dataset?.md));

export function htmlToMarkdown(element) {
  const text = blocksOf(element).join('\n\n');
  return text ? `${text}\n` : '';
}

// the blocks of an element; the inline nodes between two blocks (text typed straight in it) make a paragraph
function blocksOf(element) {
  const out = [];
  let run = [];
  const flush = () => {
    const text = run.map(inline).join('').replace(/^\s+|\s+$/g, '');
    if (text) out.push(text);
    run = [];
  };
  for (const node of element.childNodes) {
    if (isBlock(node)) {
      flush();
      const text = block(node);
      if (text !== null && text.trim() !== '') out.push(text);
    } else run.push(node);
  }
  flush();
  return out;
}

function block(node) {
  if (node.dataset?.md) return node.dataset.md;
  const tag = node.tagName;
  if (/^H[1-6]$/.test(tag)) return `${'#'.repeat(Number(tag[1]))} ${inlineOf(node).replace(/\s*\n\s*/g, ' ')}`;
  if (tag === 'HR') return '---';
  if (tag === 'PRE') {
    const language = node.querySelector('code')?.className.match(/language-([\w-]+)/)?.[1] ?? '';
    return `\`\`\`${language}\n${node.textContent.replace(/\n$/, '')}\n\`\`\``;
  }
  if (tag === 'BLOCKQUOTE') return blocksOf(node).join('\n\n').split('\n').map((line) => (line ? `> ${line}` : '>')).join('\n');
  if (tag === 'UL' || tag === 'OL') return list(node, '');
  if (tag === 'TABLE') return table(node);
  if (tag === 'DIV' && node.querySelector(':scope > table')) return table(node.querySelector(':scope > table'));
  if ([...node.childNodes].some(isBlock)) return blocksOf(node).join('\n\n');
  return inlineOf(node);
}

function list(node, indent) {
  const ordered = node.tagName === 'OL';
  return [...node.children].filter((item) => item.tagName === 'LI').map((item, index) => {
    const box = item.querySelector(':scope > input[type="checkbox"]');
    const mark = `${ordered ? `${index + 1}.` : '-'} ${box ? `[${box.checked ? 'x' : ' '}] ` : ''}`;
    const own = [...item.childNodes].filter((child) => !(child.nodeType === 1 && ['UL', 'OL'].includes(child.tagName)) && child !== box);
    const nested = [...item.children].filter((child) => ['UL', 'OL'].includes(child.tagName));
    const text = own.map((child) => (isBlock(child) ? inlineOf(child) : inline(child))).join('').replace(/\s*\n\s*/g, ' ').trim();
    return [`${indent}${mark}${text}`, ...nested.map((sub) => list(sub, `${indent}  `))].join('\n');
  }).join('\n');
}

function table(node) {
  const rows = [...node.querySelectorAll('tr')].map((row) => [...row.children].map((cell) => inlineOf(cell).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '/')));
  if (!rows.length) return '';
  const width = Math.max(...rows.map((row) => row.length));
  const line = (cells) => `| ${Array.from({ length: width }, (x, index) => cells[index] ?? '').join(' | ')} |`;
  return [line(rows[0]), line(Array(width).fill('---')), ...rows.slice(1).map(line)].join('\n');
}

const inlineOf = (node) => [...node.childNodes].map(inline).join('').replace(/^\s+|\s+$/g, '');

// a mark around a text keeps its spaces outside (** bold ** is not Markdown)
function wrap(mark, text) {
  const [, before, inner, after] = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
  return inner ? `${before}${mark}${inner}${mark}${after}` : text;
}

function inline(node) {
  if (node.nodeType === 3) return node.textContent.replace(/ /g, ' ').replace(/[ \t]*\n[ \t]*/g, ' ');
  if (node.nodeType !== 1) return '';
  if (node.dataset?.md) return node.dataset.md;
  const inner = () => [...node.childNodes].map(inline).join('');
  const weight = node.style?.fontWeight;
  switch (node.tagName) {
    case 'STRONG':
    case 'B':
      return weight === 'normal' ? inner() : wrap('**', inner());
    case 'EM':
    case 'I':
      return wrap('*', inner());
    case 'DEL':
    case 'S':
    case 'STRIKE':
      return wrap('~~', inner());
    case 'CODE':
      return node.textContent ? `\`${node.textContent}\`` : '';
    case 'A':
      return `[${inner().trim() || node.getAttribute('href')}](${node.getAttribute('href') ?? ''}${node.title ? ` "${node.title}"` : ''})`;
    case 'IMG':
      return `![${node.alt ?? ''}](${node.getAttribute('src') ?? ''})`;
    case 'BR':
      return node.nextSibling ? '  \n' : '';
    case 'INPUT':
    case 'BUTTON':
    case 'SCRIPT':
    case 'STYLE':
      return '';
    default:
      return inner();
  }
}
