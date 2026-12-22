// Pure rules of `npm run check`, the canvases and the documents: the wireframes (ui/wireframes/<id>.json) and the architecture
// diagrams (architecture/diagrams/<id>.json) are well formed, named after their id and have their image (<id>.svg); the
// documents only show canvases that exist. A file is given as what was read (its text or the reason it could not be read) and
// its modification times. No I/O.
import { normalize as normalizeDiagram } from '../../lib/core/diagram.js';
import { normalize as normalizeWireframe } from '../../lib/core/wireframe.js';
import { EMBED_FILES } from '../../lib/core/markdown.js';
import type { RawDiagram } from '../../lib/core/diagram.js';
import type { Embed } from '../../lib/core/markdown.js';
import { LAYOUT, UI_LAYOUT } from './layout.mjs';
import type { Problems } from './check-design.mjs';

/** What reading a file gave: its text, or the message of the failure. */
export type Read = { text: string } | { error: string };
/** The modification times (ms) of a JSON file and of its image (null: no image; json undefined: the file went away). */
export interface Times {
  json: number | undefined;
  svg: number | null;
}
/** `files`: every file of the folder, relative to it, with `/`; `reads` and `times`: for each .json file. */
export interface CanvasData {
  files: string[];
  reads: ReadonlyMap<string, Read>;
  times: ReadonlyMap<string, Times>;
  today: string;
}
/** A canvas as `checkFiles` needs it, and the warnings its reading gives. */
interface Parsed {
  canvas: { id: string };
  warnings: string[];
}

/** One kind of canvas to check. */
export interface CanvasFilesInput extends Omit<CanvasData, 'today'> {
  /** the folder the messages show, with its / */
  prefix: string;
  /** the npm script that makes the images again */
  command: string;
  parse: (text: string) => Parsed;
  /** the warnings only this kind has */
  extra?: (files: string[], warnings: string[]) => void;
}

/** A canvas file read as what it is: the canvas and the warnings its reading gives, or the message of what is wrong with it. */
function parsedCanvas(read: Read, parse: (text: string) => Parsed): Parsed | { error: string } {
  if ('error' in read) return { error: read.error };
  try {
    return parse(read.text);
  } catch (error) {
    // `as`: JSON.parse and normalize throw Errors. On one line: the parser quotes the lines of the file
    return { error: (error as Error).message.replace(/\s+/g, ' ') };
  }
}

/** Each .json file of the folder: well formed, named after its id, with its image newer than it (a warning when not). */
function checkFiles({ prefix, command, files, reads, times, parse, extra }: CanvasFilesInput): Problems {
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const file of files.filter((name) => name.endsWith('.json'))) {
    const id = file.slice(0, -5);
    // `!`: `reads` and `times` have every .json file
    const parsed = parsedCanvas(reads.get(file)!, parse);
    if ('error' in parsed) {
      errors.push(`${prefix}${file}: ${parsed.error}`);
      continue;
    }
    const { canvas } = parsed;
    warnings.push(...parsed.warnings.map((warning) => `${prefix}${file}: ${warning}`));
    if (canvas.id !== id) errors.push(`${prefix}${file}: its id is ${canvas.id}, the file must be named ${canvas.id}.json`);
    // `!` on `json` below: with no time the comparison is false, so the image is never older
    const { json, svg } = times.get(file)!;
    if (svg === null) warnings.push(`${prefix}${id}.svg: missing (npm run ${command} -- svg makes it)`);
    else if (svg + 1000 < json!) warnings.push(`${prefix}${id}.svg: older than its JSON (npm run ${command} -- svg makes it again)`);
  }
  extra?.(files, warnings);
  return { errors, warnings };
}

/** The owner's wireframes: each one well formed, named after its id, with its image; an image without its JSON is a warning. */
export function wireframeProblems({ files, reads, times, today }: CanvasData) {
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
 */
export function diagramProblems({ files, reads, times, today, shapeIds }: CanvasData & { shapeIds: ReadonlySet<string> }) {
  return checkFiles({
    prefix: `${LAYOUT.diagrams}/`,
    command: 'diagrams',
    files,
    reads,
    times,
    parse: (text) => {
      const raw: RawDiagram = JSON.parse(text);
      const diagram = normalizeDiagram(raw, shapeIds, today);
      const lost = (raw.links ?? []).length - diagram.links.length;
      return { canvas: diagram, warnings: lost ? [`${lost} link(s) to an element that does not exist (dropped at the next save)`] : [] };
    },
  });
}

/** The file (relative to the design folder) of the canvas a document shows. */
export const embedTarget = (embed: Pick<Embed, 'kind' | 'id'>) => (embed.kind === 'diagram' ? `${LAYOUT.diagrams}/${embed.id}.json` : embed.kind === 'wireframe' ? `${LAYOUT.wireframes}/${embed.id}.json` : EMBED_FILES.page(embed.id));

/**
 * Every canvas a document shows exists. Returns warnings.
 * @param existing the targets (`embedTarget`) that exist
 */
export function embedWarnings(documents: { path: string; embeds: Pick<Embed, 'kind' | 'id'>[] }[], existing: ReadonlySet<string>) {
  const warnings: string[] = [];
  for (const { path, embeds } of documents) {
    for (const embed of embeds) {
      if (!existing.has(embedTarget(embed))) warnings.push(`${path}: shows ${embed.kind} ${embed.id}, which does not exist (renamed, moved or deleted?)`);
    }
  }
  return warnings;
}
