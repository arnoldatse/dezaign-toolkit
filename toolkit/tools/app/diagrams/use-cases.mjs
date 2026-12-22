// The use cases of the architecture diagrams (architecture/diagrams/<id>.json and the image made from it, <id>.svg; an id holds
// its folders: backend/payments) and of the shapes they use (shapes/*.svg of the toolkit, the base ones, and architecture/shapes/
// *.svg of the design, the project's own: a project shape with the id of a base one replaces it). Behavior of diagrams-store.mjs
// of 0.1.x. The rules are in lib/core/diagram.js and core/canvases.mjs; the date comes from the Clock port.
import { normalize, parseShape, renderSvg } from '../../../lib/core/diagram.js';
import { checkDiagramId, diagramRow, idOfFile, isShapeId, shapeNameError, shapeReadError } from '../../core/canvases.mjs';
import { AREAS } from '../../core/folders.mjs';
import { LAYOUT } from '../../core/layout.mjs';
import { filesUnder, jsonText, parentOf, readExisting, unreadable } from '../shared/files.mjs';
import { fillFolder, keepFolder } from '../shared/folders.mjs';
import { diagramExistsError } from './errors.mjs';

/** @typedef {import('../ports.mjs').DesignFiles} DesignFiles */
/** @typedef {import('../ports.mjs').ToolkitFiles} ToolkitFiles */
/** @typedef {import('../ports.mjs').Clock} Clock */
/** @typedef {ReturnType<typeof normalize>} Diagram */
/** @typedef {ReturnType<typeof parseShape> & { source: 'toolkit' | 'project' }} Shape */
/** @typedef {import('../documents/use-cases.mjs').RelinkEmbedsUseCase} RelinkEmbedsUseCase (type only: the use case is injected) */

const FOLDER = AREAS.diagrams.dir;
/** Where the base shapes are in the toolkit, and the project's own in the design. */
const BASE_SHAPES = LAYOUT.baseShapes;
const PROJECT_SHAPES = LAYOUT.shapes;
const pathOf = (id, extension) => `${FOLDER}/${checkDiagramId(id)}.${extension}`;

/**
 * Every shape by id, and the problems of the shapes that cannot be read (the check lists them; not fatal).
 * @returns {Promise<{ shapes: Map<string, Shape>, errors: string[] }>}
 */
async function readShapes(files, toolkit) {
  const shapes = new Map();
  const errors = [];
  for (const [source, folder, from] of [['toolkit', BASE_SHAPES, toolkit], ['project', PROJECT_SHAPES, files]]) {
    for (const name of (await from.list(folder)).map((entry) => entry.name).filter((item) => item.endsWith('.svg')).sort()) {
      const id = name.slice(0, -4);
      if (!isShapeId(id)) {
        errors.push(shapeNameError(source, name));
        continue;
      }
      try {
        shapes.set(id, { ...parseShape(id, await readExisting(from, `${folder}/${name}`)), source });
      } catch (error) {
        errors.push(shapeReadError(source, error.message));
      }
    }
  }
  return { shapes, errors };
}

const listShapes = async (files, toolkit) => (await readShapes(files, toolkit)).shapes;

async function readDiagram(files, clock, id) {
  return normalize(JSON.parse(await readExisting(files, pathOf(id, 'json'))), null, clock.today());
}

async function saveDiagram({ files, toolkit, clock }, input) {
  const shapes = await listShapes(files, toolkit);
  const diagram = normalize({ ...input, updated: clock.today() }, new Set(shapes.keys()), clock.today());
  await files.makeFolder(parentOf(pathOf(diagram.id, 'json')));
  await fillFolder(files, parentOf(pathOf(diagram.id, 'json')));
  await files.write(pathOf(diagram.id, 'json'), jsonText(diagram));
  await files.write(pathOf(diagram.id, 'svg'), renderSvg(diagram, shapes));
  return diagram;
}

export class ListShapesUseCase {
  /** @param {{ files: DesignFiles, toolkit: ToolkitFiles }} ports */
  constructor({ files, toolkit }) {
    this.files = files;
    this.toolkit = toolkit;
  }

  /** @returns {Promise<{ shapes: Map<string, Shape>, errors: string[] }>} errors: the problems of the shapes that cannot be read */
  execute() {
    return readShapes(this.files, this.toolkit);
  }
}

export class ListDiagramsUseCase {
  /** @param {{ files: DesignFiles, toolkit: ToolkitFiles, clock: Clock }} ports */
  constructor({ files, toolkit, clock }) {
    this.files = files;
    this.toolkit = toolkit;
    this.clock = clock;
  }

  /** @returns {Promise<ReturnType<typeof diagramRow>[]>} the ones that can be read, by id */
  async execute() {
    const shapes = await listShapes(this.files, this.toolkit);
    const ids = (await filesUnder(this.files, FOLDER)).filter((path) => path.endsWith('.json')).map((path) => path.slice(FOLDER.length + 1)).sort().map(idOfFile);
    const all = await Promise.all(ids.map((id) => readDiagram(this.files, this.clock, id).catch(unreadable)));
    return all.filter(Boolean).map((diagram) => diagramRow(diagram, shapes));
  }
}

export class ReadDiagramUseCase {
  /** @param {{ files: DesignFiles, clock: Clock }} ports */
  constructor({ files, clock }) {
    this.files = files;
    this.clock = clock;
  }

  /** @param {{ id: string }} input @returns {Promise<Diagram>} */
  execute({ id }) {
    return readDiagram(this.files, this.clock, id);
  }
}

export class SaveDiagramUseCase {
  /** @param {{ files: DesignFiles, toolkit: ToolkitFiles, clock: Clock }} ports */
  constructor({ files, toolkit, clock }) {
    this.files = files;
    this.toolkit = toolkit;
    this.clock = clock;
  }

  /** @param {object} input the diagram from the editor @returns {Promise<Diagram>} as written: its JSON and its image */
  execute(input) {
    return saveDiagram(this, input);
  }
}

export class DeleteDiagramUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ id: string }} input @returns {Promise<{ id: string }>} */
  async execute({ id }) {
    await this.files.removeFile(pathOf(id, 'json'));
    await this.files.removeFile(pathOf(id, 'svg'));
    await keepFolder(this.files, parentOf(pathOf(id, 'json')), FOLDER);
    return { id };
  }
}

/** Makes <id>.svg again from <id>.json (after a hand or agent edit of the JSON, or a new shape). */
export class WriteDiagramSvgUseCase {
  /** @param {{ files: DesignFiles, toolkit: ToolkitFiles, clock: Clock }} ports */
  constructor({ files, toolkit, clock }) {
    this.files = files;
    this.toolkit = toolkit;
    this.clock = clock;
  }

  /** @param {{ id: string }} input @returns {Promise<Diagram>} */
  async execute({ id }) {
    const diagram = await readDiagram(this.files, this.clock, id);
    await this.files.write(pathOf(id, 'svg'), renderSvg(diagram, await listShapes(this.files, this.toolkit)));
    return diagram;
  }
}

/** Moves or renames one (its JSON and its image) into another folder or name; refuses to overwrite; the documents follow. */
export class MoveDiagramUseCase {
  /**
   * @param {{ files: DesignFiles, toolkit: ToolkitFiles, clock: Clock, relinkEmbeds: RelinkEmbedsUseCase }} ports
   */
  constructor({ files, toolkit, clock, relinkEmbeds }) {
    this.files = files;
    this.toolkit = toolkit;
    this.clock = clock;
    this.relinkEmbeds = relinkEmbeds;
  }

  /** @param {{ from: string, to: string }} input @returns {Promise<Diagram>} the diagram under its new id */
  async execute({ from, to }) {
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
  /** @param {{ listDiagrams: ListDiagramsUseCase, writeDiagramSvg: WriteDiagramSvgUseCase }} useCases */
  constructor({ listDiagrams, writeDiagramSvg }) {
    this.listDiagrams = listDiagrams;
    this.writeDiagramSvg = writeDiagramSvg;
  }

  /** @returns {Promise<number>} how many images were made */
  async execute() {
    const all = await this.listDiagrams.execute();
    for (const { id } of all) await this.writeDiagramSvg.execute({ id });
    return all.length;
  }
}
