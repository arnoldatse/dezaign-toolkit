// The use cases of the architecture diagrams (architecture/diagrams/<id>.json and the image made from it, <id>.svg; an id holds
// its folders: backend/payments) and of the shapes they use (shapes/*.svg of the toolkit, the base ones, and architecture/shapes/
// *.svg of the design, the project's own: a project shape with the id of a base one replaces it). Behavior of diagrams-store.mjs
// of 0.1.x. The rules are in lib/core/diagram.ts and core/canvases.mts; the date comes from the Clock port.
import { normalize, parseShape, renderSvg } from '../../../lib/core/diagram.js';
import { checkDiagramId, diagramRow, idOfFile, isShapeId, shapeNameError, shapeReadError } from '../../core/canvases.mjs';
import type { DiagramRow } from '../../core/canvases.mjs';
import { AREAS } from '../../core/folders.mjs';
import { LAYOUT } from '../../core/layout.mjs';
import { filesUnder, jsonText, parentOf, readExisting, unreadable } from '../shared/files.mjs';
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

async function saveDiagram({ files, toolkit, clock }: DiagramPorts, input: RawDiagram) {
  const shapes = await listShapes(files, toolkit);
  const diagram = normalize({ ...input, updated: clock.today() }, new Set(shapes.keys()), clock.today());
  await files.makeFolder(parentOf(pathOf(diagram.id, 'json')));
  await fillFolder(files, parentOf(pathOf(diagram.id, 'json')));
  await files.write(pathOf(diagram.id, 'json'), jsonText(diagram));
  await files.write(pathOf(diagram.id, 'svg'), renderSvg(diagram, shapes));
  return diagram;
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
  execute(input: RawDiagram): Promise<Diagram> {
    return saveDiagram(this, input);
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

/** Makes <id>.svg again from <id>.json (after a hand or agent edit of the JSON, or a new shape). */
export class WriteDiagramSvgUseCase {
  readonly files: DesignFiles;
  readonly toolkit: ToolkitFiles;
  readonly clock: Clock;

  constructor({ files, toolkit, clock }: DiagramPorts) {
    this.files = files;
    this.toolkit = toolkit;
    this.clock = clock;
  }

  async execute({ id }: DiagramId): Promise<Diagram> {
    const diagram = await readDiagram(this.files, this.clock, id);
    await this.files.write(pathOf(id, 'svg'), renderSvg(diagram, await listShapes(this.files, this.toolkit)));
    return diagram;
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

  /** Gives the diagram under its new id. */
  async execute({ from, to }: MoveDiagramInput): Promise<Diagram> {
    const target = pathOf(to, 'json');
    if (await this.files.kind(target)) throw diagramExistsError(to);
    const item = await readDiagram(this.files, this.clock, from);
    await this.files.makeFolder(parentOf(target));
    await this.files.move(pathOf(from, 'json'), target);
    await this.files.removeFile(pathOf(from, 'svg'));
    await keepFolder(this.files, parentOf(pathOf(from, 'json')), FOLDER);
    const moved = await saveDiagram(this, { ...item, id: to });
    await this.relinkEmbeds.execute({ kind: 'diagram', from, to });
    return moved;
  }
}

/** Makes the image of every diagram again. */
export class RedrawDiagramsUseCase {
  readonly listDiagrams: ListDiagramsUseCase;
  readonly writeDiagramSvg: WriteDiagramSvgUseCase;

  constructor({ listDiagrams, writeDiagramSvg }: { listDiagrams: ListDiagramsUseCase; writeDiagramSvg: WriteDiagramSvgUseCase }) {
    this.listDiagrams = listDiagrams;
    this.writeDiagramSvg = writeDiagramSvg;
  }

  /** Gives how many images were made. */
  async execute(): Promise<number> {
    const all = await this.listDiagrams.execute();
    for (const { id } of all) await this.writeDiagramSvg.execute({ id });
    return all.length;
  }
}
