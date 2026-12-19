// Wireframes: the owner's sketch of a screen, for an agent to build the real design from (content/wireframes/<id>.json).
// One module for the browser (the wireframe editor, /wireframes/) and Node (the store, the check, the shoot): no DOM here.
//   normalize(input)            a clean wireframe (or throws with the reason): what is saved
//   renderSvg(wireframe)        the wireframe as an SVG image, its notes numbered and listed under it (content/wireframes/<id>.svg)
//   readingOrder(elements)      the elements top to bottom, then left to right (the order an agent reads them)
//
// A wireframe: { id, title, page, width, height, note, elements: [{ id, type, x, y, w, h, text, note }], updated }
//   type sketch: a freehand stroke; its points ([x, y], 0 to 1000 across its box) follow the box when it is resized
//   page: the id of the design page it is for (an existing page or one to create), or null
//   note: what the owner says about the whole screen; an element's note: what they say about that element ("this is the
//   page X", "put the filters here"); text: what the element shows (a button's label, a list's rows, one per line)

export const TYPES = Object.freeze(['box', 'heading', 'text', 'button', 'input', 'image', 'list', 'icon', 'line', 'note', 'sketch']);
export const SIZES = Object.freeze({ phone: Object.freeze([375, 812]), tablet: Object.freeze([768, 1024]), desktop: Object.freeze([1440, 900]) });
export const DEFAULT_SIZE = Object.freeze({ box: Object.freeze([240, 160]), heading: Object.freeze([240, 40]), text: Object.freeze([280, 64]), button: Object.freeze([120, 40]), input: Object.freeze([240, 40]), image: Object.freeze([240, 160]), list: Object.freeze([280, 160]), icon: Object.freeze([32, 32]), line: Object.freeze([240, 8]), note: Object.freeze([200, 96]), sketch: Object.freeze([120, 80]) });
const ID = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/; // folders allowed: mobile/onboarding
const MAX_ELEMENTS = 400;

const clamp = (value, min, max) => Math.min(max, Math.max(min, Math.round(Number(value) || 0)));
const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, max);

// `today` (YYYY-MM-DD) is the date given to a wireframe whose own `updated` is missing or not a date: the caller knows the clock, this
// module does not (ADR-0001 D6).
export function normalize(input, today) {
  if (!input || typeof input !== 'object') throw new Error('A wireframe is a JSON object');
  const id = String(input.id ?? '');
  if (!ID.test(id)) throw new Error(`The id must be kebab-case (letters, digits, dashes), with folders if wanted (mobile/onboarding): ${id}`);
  const width = clamp(input.width, 240, 3840);
  const height = clamp(input.height, 240, 4000);
  const elements = Array.isArray(input.elements) ? input.elements : [];
  if (elements.length > MAX_ELEMENTS) throw new Error(`At most ${MAX_ELEMENTS} elements`);
  const ids = new Set();
  return {
    id,
    title: clean(input.title, 120) || id,
    page: input.page && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(input.page)) ? String(input.page) : null,
    width,
    height,
    note: clean(input.note, 4000),
    elements: elements.map((element, index) => {
      if (!TYPES.includes(element?.type)) throw new Error(`Unknown element type: ${element?.type} (one of ${TYPES.join(', ')})`);
      let elementId = String(element.id ?? '');
      if (!/^e\d+$/.test(elementId) || ids.has(elementId)) elementId = `e${index + 1}`;
      while (ids.has(elementId)) elementId = `e${Number(elementId.slice(1)) + 1}`;
      ids.add(elementId);
      const w = clamp(element.w, 4, width);
      const h = clamp(element.h, 4, height);
      const normalized = {
        id: elementId,
        type: element.type,
        x: clamp(element.x, 0, width - w),
        y: clamp(element.y, 0, height - h),
        w,
        h,
        text: clean(element.text, 2000),
        note: clean(element.note, 2000),
      };
      if (element.type === 'sketch') {
        const points = (Array.isArray(element.points) ? element.points : []).slice(0, 2000).map((point) => [clamp(point?.[0], 0, 1000), clamp(point?.[1], 0, 1000)]);
        if (points.length < 2) throw new Error(`A sketch needs at least two points (${elementId})`);
        normalized.points = points;
      }
      return normalized;
    }),
    updated: /^\d{4}-\d{2}-\d{2}$/.test(input.updated ?? '') ? input.updated : today,
  };
}

export const readingOrder = (elements) => [...elements].sort((a, b) => (Math.abs(a.y - b.y) < 8 ? a.x - b.x : a.y - b.y));

// The notes, numbered in reading order: the elements with a note, then the free notes (type note)
export function numbered(wireframe) {
  return readingOrder(wireframe.elements).filter((element) => element.note || (element.type === 'note' && element.text)).map((element, index) => ({ number: index + 1, element }));
}

const xml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const INK = '#2b2f36';
const LINE = '#8a8f98';
const SOFT = '#eef0f3';
const MUTED = '#6b7280';
const ACCENT = '#6d4aff';
const FONT = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';

// Words wrapped to a width (an estimate of the glyph width: no layout engine in Node)
function wrap(text, width, size) {
  const perLine = Math.max(4, Math.floor(width / (size * 0.5)));
  const lines = [];
  for (const paragraph of String(text).split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (next.length > perLine && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

function textBlock(text, x, y, width, size, color, { weight = 400, maxLines = 99, anchor = 'start' } = {}) {
  const lines = wrap(text, width, size).slice(0, maxLines);
  const lineHeight = Math.round(size * 1.35);
  return `<text x="${x}" y="${y + size}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${lines.map((line, index) => `<tspan x="${x}" dy="${index ? lineHeight : 0}">${xml(line)}</tspan>`).join('')}</text>`;
}

const placeholderLines = (x, y, w, h) => {
  const rows = Math.max(1, Math.min(6, Math.floor(h / 16)));
  return Array.from({ length: rows }, (_, index) => `<rect x="${x}" y="${y + 4 + index * 16}" width="${index === rows - 1 && rows > 1 ? w * 0.6 : w}" height="8" rx="4" fill="${SOFT}"/>`).join('');
};

export function renderElement(element) {
  const { x, y, w, h, text } = element;
  switch (element.type) {
    case 'box':
      return `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="8" fill="none" stroke="${LINE}" stroke-width="1.5"/>${text ? textBlock(text, x + 10, y + 6, w - 20, 12, MUTED, { maxLines: 2 }) : ''}`;
    case 'heading': {
      const size = Math.max(12, Math.min(32, Math.round(h * 0.6)));
      return text ? textBlock(text, x, y + (h - size * 1.2) / 2, w, size, INK, { weight: 700, maxLines: Math.max(1, Math.floor(h / (size * 1.35))) }) : `<rect x="${x}" y="${y + h * 0.25}" width="${w * 0.7}" height="${h * 0.5}" rx="4" fill="${LINE}"/>`;
    }
    case 'text':
      return text ? textBlock(text, x, y, w, 14, MUTED, { maxLines: Math.max(1, Math.floor(h / 19)) }) : placeholderLines(x, y, w, h);
    case 'button':
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${INK}"/>${textBlock(text || 'Button', x + w / 2, y + (h - 14 * 1.2) / 2, w - 12, 14, '#ffffff', { weight: 600, maxLines: 1, anchor: 'middle' })}`;
    case 'input':
      return `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="6" fill="#ffffff" stroke="${LINE}" stroke-width="1.5"/>${textBlock(text || '…', x + 12, y + (h - 14 * 1.2) / 2, w - 24, 14, MUTED, { maxLines: 1 })}`;
    case 'image':
      return `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="6" fill="${SOFT}" stroke="${LINE}"/><path d="M${x} ${y}L${x + w} ${y + h}M${x + w} ${y}L${x} ${y + h}" stroke="${LINE}"/>${text ? textBlock(text, x + w / 2, y + h / 2 - 9, w - 16, 12, MUTED, { maxLines: 1, anchor: 'middle' }) : ''}`;
    case 'list': {
      const rows = text ? text.split('\n').filter(Boolean) : [];
      const count = Math.max(1, rows.length || Math.floor(h / 40));
      const rowHeight = h / count;
      return Array.from({ length: count }, (_, index) => {
        const top = y + index * rowHeight;
        return `${index ? `<line x1="${x}" y1="${top}" x2="${x + w}" y2="${top}" stroke="${SOFT}" stroke-width="1.5"/>` : ''}<circle cx="${x + 12}" cy="${top + rowHeight / 2}" r="5" fill="${LINE}"/>${rows[index] ? textBlock(rows[index], x + 26, top + rowHeight / 2 - 9, w - 30, 14, INK, { maxLines: 1 }) : `<rect x="${x + 26}" y="${top + rowHeight / 2 - 4}" width="${(w - 30) * 0.7}" height="8" rx="4" fill="${SOFT}"/>`}`;
      }).join('');
    }
    case 'icon':
      return `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${Math.min(w, h) / 2 - 1}" fill="none" stroke="${LINE}" stroke-width="1.5"/>${text ? textBlock(text.slice(0, 2), x + w / 2, y + h / 2 - 7, w, 11, MUTED, { maxLines: 1, anchor: 'middle' }) : ''}`;
    case 'line':
      return w >= h ? `<line x1="${x}" y1="${y + h / 2}" x2="${x + w}" y2="${y + h / 2}" stroke="${LINE}" stroke-width="1.5"/>` : `<line x1="${x + w / 2}" y1="${y}" x2="${x + w / 2}" y2="${y + h}" stroke="${LINE}" stroke-width="1.5"/>`;
    case 'sketch':
      return `<path d="${element.points.map(([px, py], index) => `${index ? 'L' : 'M'}${(x + (px * w) / 1000).toFixed(1)} ${(y + (py * h) / 1000).toFixed(1)}`).join('')}" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'note':
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#fff4bf" stroke="#e0c25a"/>${textBlock(text || 'Note', x + 10, y + 8, w - 20, 13, '#5c4a00', { maxLines: Math.max(1, Math.floor((h - 12) / 17.5)) })}`;
    default:
      return '';
  }
}

const marker = (number, cx, cy) => `<circle cx="${cx}" cy="${cy}" r="10" fill="${ACCENT}"/><text x="${cx}" y="${cy + 4}" font-family="${FONT}" font-size="11" font-weight="700" fill="#ffffff" text-anchor="middle">${number}</text>`;

// The whole image: the artboard, the numbered markers, then the legend (the title, the page, the general note, each note)
export function renderSvg(wireframe) {
  const { width, height } = wireframe;
  const notes = numbered(wireframe);
  const legendWidth = Math.max(width, 360);
  const pad = 24;
  const entries = [
    { text: `${wireframe.title}${wireframe.page ? ` · page: ${wireframe.page}` : ''} · ${width} × ${height}`, size: 15, weight: 700, color: INK },
    ...(wireframe.note ? [{ text: wireframe.note, size: 13, color: INK }] : []),
    ...notes.map(({ number, element }) => ({ text: `${number}. [${element.type}${element.text && element.type !== 'note' ? ` “${element.text.split('\n')[0].slice(0, 40)}”` : ''}] ${element.type === 'note' ? element.text : element.note}`, size: 13, color: INK })),
  ];
  let cursor = height + pad;
  const legend = entries.map((entry) => {
    const block = textBlock(entry.text, pad, cursor, legendWidth - pad * 2, entry.size, entry.color, { weight: entry.weight ?? 400 });
    cursor += wrap(entry.text, legendWidth - pad * 2, entry.size).length * Math.round(entry.size * 1.35) + 10;
    return block;
  }).join('');
  const total = Math.ceil(cursor + pad);
  const body = wireframe.elements.map((element) => `<g data-id="${element.id}" data-type="${element.type}">${renderElement(element)}</g>`).join('');
  const markers = notes.filter(({ element }) => element.type !== 'note').map(({ number, element }) => marker(number, Math.min(width - 10, element.x + element.w), Math.max(10, element.y))).join('')
    + notes.filter(({ element }) => element.type === 'note').map(({ number, element }) => marker(number, element.x, element.y)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${legendWidth}" height="${total}" viewBox="0 0 ${legendWidth} ${total}">
<title>${xml(`Wireframe: ${wireframe.title}`)}</title>
<rect width="${legendWidth}" height="${total}" fill="#f6f7f9"/>
<rect width="${width}" height="${height}" fill="#ffffff" stroke="#d5d8de"/>
${body}
${markers}
<line x1="0" y1="${height + 8}" x2="${legendWidth}" y2="${height + 8}" stroke="#d5d8de"/>
${legend}
</svg>
`;
}

// A freehand stroke ([[x, y], …] on the board) as an element: a recognised shape when asked (a rectangle: box, a straight
// stroke: line, a round one: icon), else a sketch that keeps the stroke. Recognition is a guess: the owner changes the type
// in the inspector when it guessed wrong.
export function strokeToElement(points, { recognise = false, grid = 8 } = {}) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [left, top, right, bottom] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const [w, h] = [Math.max(1, right - left), Math.max(1, bottom - top)];
  const snapTo = (value) => Math.round(value / grid) * grid;
  if (recognise) {
    const length = points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point[0] - points[index][0], point[1] - points[index][1]), 0);
    const ends = Math.hypot(points.at(-1)[0] - points[0][0], points.at(-1)[1] - points[0][1]);
    const size = Math.max(w, h);
    if (length > 0 && ends / length > 0.9 && Math.min(w, h) < size * 0.2) {
      return w >= h
        ? { type: 'line', x: snapTo(left), y: snapTo((top + bottom) / 2) - grid / 2, w: Math.max(grid * 2, snapTo(w)), h: grid }
        : { type: 'line', x: snapTo((left + right) / 2) - grid / 2, y: snapTo(top), w: grid, h: Math.max(grid * 2, snapTo(h)) };
    }
    if (ends < size * 0.25 && size > grid * 2) {
      const margin = Math.min(w, h) * 0.18 + 4;
      const nearEdge = points.filter(([x, y]) => Math.min(x - left, right - x, y - top, bottom - y) < margin).length / points.length;
      const [cx, cy] = [(left + right) / 2, (top + bottom) / 2];
      const radii = points.map(([x, y]) => Math.hypot((x - cx) / (w / 2), (y - cy) / (h / 2)));
      const mean = radii.reduce((sum, radius) => sum + radius, 0) / radii.length;
      const spread = Math.sqrt(radii.reduce((sum, radius) => sum + (radius - mean) ** 2, 0) / radii.length);
      const box = { x: snapTo(left), y: snapTo(top), w: Math.max(grid, snapTo(w)), h: Math.max(grid, snapTo(h)) };
      // a rectangle's corners are far from the inscribed ellipse; a round stroke stays close to it
      const corners = points.filter(([x, y]) => Math.hypot((x - cx) / (w / 2), (y - cy) / (h / 2)) > 1.15).length / points.length;
      if (nearEdge > 0.8 && corners > 0.08) return { type: 'box', ...box };
      if (spread < 0.12) {
        const side = Math.max(grid * 2, snapTo((w + h) / 2));
        return { type: 'icon', x: snapTo(cx - side / 2), y: snapTo(cy - side / 2), w: side, h: side };
      }
      if (nearEdge > 0.8) return { type: 'box', ...box };
    }
  }
  const pad = 2;
  const [boxLeft, boxTop] = [Math.max(0, Math.floor(left - pad)), Math.max(0, Math.floor(top - pad))];
  const [boxW, boxH] = [Math.ceil(w + pad * 2), Math.ceil(h + pad * 2)];
  return {
    type: 'sketch',
    x: boxLeft,
    y: boxTop,
    w: boxW,
    h: boxH,
    points: points.map(([x, y]) => [Math.round(((x - boxLeft) / boxW) * 1000), Math.round(((y - boxTop) / boxH) * 1000)]),
  };
}
