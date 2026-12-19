// Pure rules of `npm run check`, the canvases and the documents: the wireframes (ui/wireframes/<id>.json) and the architecture
// diagrams (architecture/diagrams/<id>.json) are well formed, named after their id and have their image (<id>.svg); the
// documents only show canvases that exist. A file is given as what was read (its text or the reason it could not be read) and
// its modification times. No I/O.
import { normalize as normalizeDiagram } from '../../lib/core/diagram.js';
import { normalize as normalizeWireframe } from '../../lib/core/wireframe.js';
import { EMBED_FILES } from '../../lib/core/markdown.js';
import { LAYOUT, UI_LAYOUT } from './layout.mjs';

/**
 * @typedef {{ text: string } | { error: string }} Read what reading a file gave: its text, or the message of the failure
 * @typedef {{ json: number, svg: number | null }} Times the modification times (ms) of a JSON file and of its image (null: none)
 * @typedef {{ files: string[], reads: Map<string, Read>, times: Map<string, Times>, today: string }} CanvasData
 * `files`: every file of the folder, relative to it, with `/`; `reads` and `times`: for each .json file.
 */

/**
 * A canvas file read as what it is: the canvas and the warnings its reading gives, or the message of what is wrong with it.
 * @returns {{ canvas: { id: string }, warnings: string[] } | { error: string }}
 */
function parsedCanvas(read, parse) {
  if ('error' in read) return { error: read.error };
  try {
    return parse(read.text);
  } catch (error) {
    return { error: error.message };
  }
}

/** Each .json file of the folder: well formed, named after its id, with its image newer than it (a warning when not). */
function checkFiles({ prefix, command, files, reads, times, parse, extra }) {
  const errors = [];
  const warnings = [];
  for (const file of files.filter((name) => name.endsWith('.json'))) {
    const id = file.slice(0, -5);
    const parsed = parsedCanvas(reads.get(file), parse);
    if ('error' in parsed) {
      errors.push(`${prefix}${file}: ${parsed.error}`);
      continue;
    }
    const { canvas } = parsed;
    warnings.push(...parsed.warnings.map((warning) => `${prefix}${file}: ${warning}`));
    if (canvas.id !== id) errors.push(`${prefix}${file}: its id is ${canvas.id}, the file must be named ${canvas.id}.json`);
    const { json, svg } = times.get(file);
    if (svg === null) warnings.push(`${prefix}${id}.svg: missing (npm run ${command} -- svg makes it)`);
    else if (svg + 1000 < json) warnings.push(`${prefix}${id}.svg: older than its JSON (npm run ${command} -- svg makes it again)`);
  }
  extra?.(files, warnings);
  return { errors, warnings };
}

/**
 * The owner's wireframes: each one well formed, named after its id, with its image; an image without its JSON is a warning.
 * @param {CanvasData} data
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function wireframeProblems({ files, reads, times, today }) {
  return checkFiles({
    prefix: `${UI_LAYOUT.wireframes}/`,
    command: 'wireframes',
    files,
    reads,
    times,
    parse: (text) => ({ canvas: normalizeWireframe(JSON.parse(text), today), warnings: [] }),
    extra: (all, warnings) => {
      for (const file of all.filter((name) => name.endsWith('.svg'))) {
        if (!all.includes(file.replace(/\.svg$/, '.json'))) warnings.push(`${UI_LAYOUT.wireframes}/${file}: no ${file.replace(/\.svg$/, '.json')} (the JSON is the source)`);
      }
    },
  });
}

/**
 * The architecture diagrams: each one well formed, its shapes known, named after its id, with its image; a link to an element
 * that does not exist is a warning (dropped at the next save).
 * @param {CanvasData & { shapeIds: Set<string> }} data
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function diagramProblems({ files, reads, times, today, shapeIds }) {
  return checkFiles({
    prefix: `${LAYOUT.diagrams}/`,
    command: 'diagrams',
    files,
    reads,
    times,
    parse: (text) => {
      const raw = JSON.parse(text);
      const diagram = normalizeDiagram(raw, shapeIds, today);
      const lost = (raw.links ?? []).length - diagram.links.length;
      return { canvas: diagram, warnings: lost ? [`${lost} link(s) to an element that does not exist (dropped at the next save)`] : [] };
    },
  });
}

/** The file (relative to the design folder) of the canvas a document shows. @param {{ kind: string, id: string }} embed */
export const embedTarget = (embed) => (embed.kind === 'diagram' ? `${LAYOUT.diagrams}/${embed.id}.json` : embed.kind === 'wireframe' ? `${LAYOUT.wireframes}/${embed.id}.json` : EMBED_FILES.page(embed.id));

/**
 * Every canvas a document shows exists.
 * @param {{ path: string, embeds: { kind: string, id: string }[] }[]} documents
 * @param {Set<string>} existing the targets (`embedTarget`) that exist
 * @returns {string[]} warnings
 */
export function embedWarnings(documents, existing) {
  const warnings = [];
  for (const { path, embeds } of documents) {
    for (const embed of embeds) {
      if (!existing.has(embedTarget(embed))) warnings.push(`${path}: shows ${embed.kind} ${embed.id}, which does not exist (renamed, moved or deleted?)`);
    }
  }
  return warnings;
}
