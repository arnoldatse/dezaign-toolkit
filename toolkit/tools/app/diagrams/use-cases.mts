// The use cases of the architecture diagrams (architecture/diagrams/<id>.json and the image made from it, <id>.svg; an id holds
// its folders: backend/payments) and of the shapes they use (shapes/*.svg of the toolkit, the base ones, and architecture/shapes/
// *.svg of the design, the project's own: a project shape with the id of a base one replaces it). Behavior of diagrams-store.mjs
// of 0.1.x. The rules are in lib/core/diagram.ts and core/canvases.mts; the date comes from the Clock port.
import { normalize, parseShape, renderSvg } from '../../../lib/core/diagram.js';
import { checkNotDamaged } from '../../core/damaged.mjs';
import { checkDiagramId, diagramRow, idOfFile, isShapeId, shapeNameError, shapeReadError } from '../../core/canvases.mjs';
import type { DiagramRow } from '../../core/canvases.mjs';
import { AREAS } from '../../core/folders.mjs';
import { LAYOUT } from '../../core/layout.mjs';
import { checkUtf8, filesUnder, jsonText, parentOf, readExisting, readExistingToEdit, unreadable } from '../shared/files.mjs';
import { fillFolder, keepFolder } from '../shared/folders.mjs';
import { diagramExistsError } from './errors.mjs';

import type { Diagram, RawDiagram, Shape } from '../../../lib/core/diagram.js';
import type { Clock, ClockPorts, DesignFiles, FilesPorts, ToolkitFiles } from '../ports.mjs';
import type { RelinkEmbedsUseCase } from '../documents/use-cases.mjs';

export type ShapeSource = 'toolkit' | 'project';
export type ListedShape = Shape & { source: ShapeSource };

/** Every shape by id, and the problems of the shapes that cannot be read. */
export interface ShapeCatalog {
  shapes: Map<string, ListedShape>;
  errors: string[];
}

export interface DiagramPorts extends ClockPorts {
  toolkit: ToolkitFiles;
}

/** A diagram by its id: what a use case is asked, and what one that removes or writes answers. */
export interface DiagramId {
  id: string;
}

export interface MoveDiagramInput {
  from: string;
  to: string;
}

export type { DiagramRow };

const FOLDER = AREAS.diagrams.dir;
/** Where the base shapes are in the toolkit, and the project's own in the design. */
const BASE_SHAPES = LAYOUT.baseShapes;
const PROJECT_SHAPES = LAYOUT.shapes;
const pathOf = (id: string, extension: string) => `${FOLDER}/${checkDiagramId(id)}.${extension}`;

/** Every shape by id, and the problems of the shapes that cannot be read (the check lists them; not fatal). */
async function readShapes(files: DesignFiles, toolkit: ToolkitFiles): Promise<ShapeCatalog> {
  const shapes = new Map<string, ListedShape>();
  const errors: string[] = [];
  for (const [source, folder, from] of [['toolkit', BASE_SHAPES, toolkit], ['project', PROJECT_SHAPES, files]] satisfies [ShapeSource, string, ToolkitFiles][]) {
    for (const name of (await from.list(folder)).map((entry) => entry.name).filter((item) => item.endsWith('.svg')).sort()) {
      const id = name.slice(0, -4);
      if (!isShapeId(id)) {
        errors.push(shapeNameError(source, name));
        continue;
      }
      try {
        shapes.set(id, { ...parseShape(id, await readExisting(from, `${folder}/${name}`)), source });
      } catch (error) {
        // `as`: readExisting and parseShape throw Errors
        errors.push(shapeReadError(source, (error as Error).message));
      }
    }
  }
  return { shapes, errors };
}

const listShapes = async (files: DesignFiles, toolkit: ToolkitFiles) => (await readShapes(files, toolkit)).shapes;

async function readDiagram(files: DesignFiles, clock: Clock, id: string) {
  return normalize(JSON.parse(await readExisting(files, pathOf(id, 'json'))), null, clock.today());
}

/** `readDiagram` for a use case that writes from it: the file must be UTF-8. */
async function readDiagramToEdit(files: DesignFiles, clock: Clock, id: string) {
  return normalize(JSON.parse(await readExistingToEdit(files, pathOf(id, 'json'))), null, clock.today());
}

// the text of a project shape is copied into the image: each one the diagram uses must be UTF-8
async function checkShapes(files: DesignFiles, diagram: Diagram, shapes: ReadonlyMap<string, ListedShape>) {
  for (const id of new Set(diagram.nodes.map((node) => node.shape))) {
    if (shapes.get(id)?.source === 'project') await checkUtf8(files, `${PROJECT_SHAPES}/${id}.svg`);
  }
}

// a diagram as it is written (checked, dated today) and its image: one that cannot be drawn is refused here; nothing is written
async function prepareDiagram({ files, toolkit, clock }: DiagramPorts, input: RawDiagram) {
  const shapes = await listShapes(files, toolkit);
  const diagram = normalize({ ...input, updated: clock.today() }, new Set(shapes.keys()), clock.today());
  await checkShapes(files, diagram, shapes);
  return { diagram, image: renderSvg(diagram, shapes) };
}

async function writeDiagram(files: DesignFiles, { diagram, image }: Awaited<ReturnType<typeof prepareDiagram>>) {
  await files.makeFolder(parentOf(pathOf(diagram.id, 'json')));
  await fillFolder(files, parentOf(pathOf(diagram.id, 'json')));
  await files.write(pathOf(diagram.id, 'json'), jsonText(diagram));
  await files.write(pathOf(diagram.id, 'svg'), image);
  return diagram;
}

/** The image of a diagram, made from its JSON; nothing is written. */
async function drawDiagram({ files, toolkit, clock }: DiagramPorts, id: string) {
  const diagram = await readDiagramToEdit(files, clock, id);
  const shapes = await listShapes(files, toolkit);
  await checkShapes(files, diagram, shapes);
  return renderSvg(diagram, shapes);
}

export class ListShapesUseCase {
  readonly files: DesignFiles;
  readonly toolkit: ToolkitFiles;

  constructor({ files, toolkit }: FilesPorts & { toolkit: ToolkitFiles }) {
    this.files = files;
    this.toolkit = toolkit;
  }

  execute(): Promise<ShapeCatalog> {
    return readShapes(this.files, this.toolkit);
  }
}

export class ListDiagramsUseCase {
  readonly files: DesignFiles;
  readonly toolkit: ToolkitFiles;
  readonly clock: Clock;

  constructor({ files, toolkit, clock }: DiagramPorts) {
    this.files = files;
    this.toolkit = toolkit;
    this.clock = clock;
  }

  /** Gives the ones that can be read, by id. */
  async execute(): Promise<DiagramRow[]> {
    const shapes = await listShapes(this.files, this.toolkit);
    const ids = (await filesUnder(this.files, FOLDER)).filter((path) => path.endsWith('.json')).map((path) => path.slice(FOLDER.length + 1)).sort().map(idOfFile);
    const all = await Promise.all(ids.map((id) => readDiagram(this.files, this.clock, id).catch(unreadable)));
    // `as`: filter(Boolean) leaves out the diagrams that could not be read (null)
    return (all.filter(Boolean) as Diagram[]).map((diagram) => diagramRow(diagram, shapes));
  }
}

export class ReadDiagramUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;

  constructor({ files, clock }: ClockPorts) {
    this.files = files;
    this.clock = clock;
  }

  execute({ id }: DiagramId): Promise<Diagram> {
    return readDiagram(this.files, this.clock, id);
  }
}

export class SaveDiagramUseCase {
  readonly files: DesignFiles;
  readonly toolkit: ToolkitFiles;
  readonly clock: Clock;

  constructor({ files, toolkit, clock }: DiagramPorts) {
    this.files = files;
    this.toolkit = toolkit;
    this.clock = clock;
  }

  /** Takes the diagram from the editor and gives it as written: its JSON and its image. */
  async execute(input: RawDiagram): Promise<Diagram> {
    const prepared = await prepareDiagram(this, input);
    // the editor was given a damaged text when the file it saves over is not UTF-8, or was not when it was opened
    const path = pathOf(prepared.diagram.id, 'json');
    checkNotDamaged(path, jsonText(prepared.diagram), await this.files.readToEdit(path));
    return writeDiagram(this.files, prepared);
  }
}

export class DeleteDiagramUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ id }: DiagramId): Promise<DiagramId> {
    await this.files.removeFile(pathOf(id, 'json'));
    await this.files.removeFile(pathOf(id, 'svg'));
    await keepFolder(this.files, parentOf(pathOf(id, 'json')), FOLDER);
    return { id };
  }
}

/** Moves or renames one (its JSON and its image) into another folder or name; refuses to overwrite; the documents follow. */
export class MoveDiagramUseCase {
  readonly files: DesignFiles;
  readonly toolkit: ToolkitFiles;
  readonly clock: Clock;
  readonly relinkEmbeds: RelinkEmbedsUseCase;

  constructor({ files, toolkit, clock, relinkEmbeds }: DiagramPorts & { relinkEmbeds: RelinkEmbedsUseCase }) {
    this.files = files;
    this.toolkit = toolkit;
    this.clock = clock;
    this.relinkEmbeds = relinkEmbeds;
  }

  /**
   * Refuses a taken id and an item that cannot be moved; nothing is written. The documents that show it are not checked here: the
   * caller plans their links with `relinkEmbeds.plan`.
   */
  async check(input: MoveDiagramInput): Promise<void> {
    await this.#prepare(input);
  }

  /** Gives the diagram under its new id. */
  async execute({ from, to }: MoveDiagramInput): Promise<Diagram> {
    // refused before the documents are read
    await this.#prepare({ from, to });
    const writes = await this.relinkEmbeds.plan({ kind: 'diagram', moves: [{ from, to }] });
    // read last, just before the move: what was saved while the documents were read is kept
    const prepared = await this.#prepare({ from, to });
    const target = pathOf(to, 'json');
    await this.files.makeFolder(parentOf(target));
    await this.files.move(pathOf(from, 'json'), target);
    await this.files.removeFile(pathOf(from, 'svg'));
    await keepFolder(this.files, parentOf(pathOf(from, 'json')), FOLDER);
    const moved = await writeDiagram(this.files, prepared);
    await this.relinkEmbeds.execute({ writes });
    return moved;
  }

  async #prepare({ from, to }: MoveDiagramInput) {
    const target = pathOf(to, 'json');
    if (await this.files.kind(target)) throw diagramExistsError(to);
    const item = await readDiagramToEdit(this.files, this.clock, from);
    return prepareDiagram(this, { ...item, id: to });
  }
}

/** Makes the image of every diagram again. */
export class RedrawDiagramsUseCase {
  readonly files: DesignFiles;
  readonly toolkit: ToolkitFiles;
  readonly clock: Clock;
  readonly listDiagrams: ListDiagramsUseCase;

  constructor({ files, toolkit, clock, listDiagrams }: DiagramPorts & { listDiagrams: ListDiagramsUseCase }) {
    this.files = files;
    this.toolkit = toolkit;
    this.clock = clock;
    this.listDiagrams = listDiagrams;
  }

  /** Gives how many images were made. */
  async execute(): Promise<number> {
    const all = await this.listDiagrams.execute();
    // every one is checked before the first write (one that is refused leaves every image as it was), then each image is drawn
    // just before it is written, from what its JSON holds then
    for (const { id } of all) await drawDiagram(this, id);
    for (const { id } of all) await this.files.write(pathOf(id, 'svg'), await drawDiagram(this, id));
    return all.length;
  }
}
