// The use cases of the wireframes of the design (ui/wireframes/<id>.json and the image made from it, <id>.svg; an id holds its
// folders: mobile/onboarding; behavior of wireframes-store.mjs of 0.1.x): list, read, save, delete, make the image again, move.
// The rules are in lib/core/wireframe.js and core/canvases.mjs; the date comes from the Clock port.
import { normalize, renderSvg } from '../../../lib/core/wireframe.js';
import { checkWireframeId, idOfFile, wireframeRow } from '../../core/canvases.mjs';
import { AREAS } from '../../core/folders.mjs';
import { filesUnder, jsonText, parentOf, readExisting, unreadable } from '../shared/files.mjs';
import { fillFolder, keepFolder } from '../shared/folders.mjs';
import { wireframeExistsError } from './errors.mjs';

/** @typedef {import('../ports.mjs').DesignFiles} DesignFiles */
/** @typedef {import('../ports.mjs').Clock} Clock */
/** @typedef {ReturnType<typeof normalize>} Wireframe */
/** @typedef {import('../documents/use-cases.mjs').RelinkEmbedsUseCase} RelinkEmbedsUseCase (type only: the use case is injected) */

const FOLDER = AREAS.wireframes.dir;
const pathOf = (id, extension) => `${FOLDER}/${checkWireframeId(id)}.${extension}`;

async function readWireframe(files, clock, id) {
  return normalize(JSON.parse(await readExisting(files, pathOf(id, 'json'))), clock.today());
}

async function saveWireframe(files, clock, input) {
  const wireframe = normalize({ ...input, updated: clock.today() }, clock.today());
  await files.makeFolder(parentOf(pathOf(wireframe.id, 'json')));
  await fillFolder(files, parentOf(pathOf(wireframe.id, 'json')));
  await files.write(pathOf(wireframe.id, 'json'), jsonText(wireframe));
  await files.write(pathOf(wireframe.id, 'svg'), renderSvg(wireframe));
  return wireframe;
}

export class ListWireframesUseCase {
  /** @param {{ files: DesignFiles, clock: Clock }} ports */
  constructor({ files, clock }) {
    this.files = files;
    this.clock = clock;
  }

  /** @returns {Promise<ReturnType<typeof wireframeRow>[]>} the ones that can be read, by id */
  async execute() {
    const ids = (await filesUnder(this.files, FOLDER)).filter((path) => path.endsWith('.json')).map((path) => path.slice(FOLDER.length + 1)).sort().map(idOfFile);
    const all = await Promise.all(ids.map((id) => readWireframe(this.files, this.clock, id).catch(unreadable)));
    return all.filter(Boolean).map(wireframeRow);
  }
}

export class ReadWireframeUseCase {
  /** @param {{ files: DesignFiles, clock: Clock }} ports */
  constructor({ files, clock }) {
    this.files = files;
    this.clock = clock;
  }

  /** @param {{ id: string }} input @returns {Promise<Wireframe>} */
  execute({ id }) {
    return readWireframe(this.files, this.clock, id);
  }
}

export class SaveWireframeUseCase {
  /** @param {{ files: DesignFiles, clock: Clock }} ports */
  constructor({ files, clock }) {
    this.files = files;
    this.clock = clock;
  }

  /** @param {object} input the wireframe from the editor @returns {Promise<Wireframe>} as written: its JSON and its image */
  execute(input) {
    return saveWireframe(this.files, this.clock, input);
  }
}

export class DeleteWireframeUseCase {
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

/** Makes <id>.svg again from <id>.json (after a hand or agent edit of the JSON). */
export class WriteWireframeSvgUseCase {
  /** @param {{ files: DesignFiles, clock: Clock }} ports */
  constructor({ files, clock }) {
    this.files = files;
    this.clock = clock;
  }

  /** @param {{ id: string }} input @returns {Promise<Wireframe>} */
  async execute({ id }) {
    const wireframe = await readWireframe(this.files, this.clock, id);
    await this.files.write(pathOf(id, 'svg'), renderSvg(wireframe));
    return wireframe;
  }
}

/** Moves or renames one (its JSON and its image) into another folder or name; refuses to overwrite; the documents follow. */
export class MoveWireframeUseCase {
  /**
   * @param {{ files: DesignFiles, clock: Clock, relinkEmbeds: RelinkEmbedsUseCase }} ports
   */
  constructor({ files, clock, relinkEmbeds }) {
    this.files = files;
    this.clock = clock;
    this.relinkEmbeds = relinkEmbeds;
  }

  /** @param {{ from: string, to: string }} input @returns {Promise<Wireframe>} the wireframe under its new id */
  async execute({ from, to }) {
    const target = pathOf(to, 'json');
    if (await this.files.kind(target)) throw wireframeExistsError(to);
    const item = await readWireframe(this.files, this.clock, from);
    await this.files.makeFolder(parentOf(target));
    await this.files.move(pathOf(from, 'json'), target);
    await this.files.removeFile(pathOf(from, 'svg'));
    await keepFolder(this.files, parentOf(pathOf(from, 'json')), FOLDER);
    const moved = await saveWireframe(this.files, this.clock, { ...item, id: to });
    await this.relinkEmbeds.execute({ kind: 'wireframe', from, to });
    return moved;
  }
}

/** Makes the image of every wireframe again. */
export class RedrawWireframesUseCase {
  /** @param {{ listWireframes: ListWireframesUseCase, writeWireframeSvg: WriteWireframeSvgUseCase }} useCases */
  constructor({ listWireframes, writeWireframeSvg }) {
    this.listWireframes = listWireframes;
    this.writeWireframeSvg = writeWireframeSvg;
  }

  /** @returns {Promise<number>} how many images were made */
  async execute() {
    const all = await this.listWireframes.execute();
    for (const { id } of all) await this.writeWireframeSvg.execute({ id });
    return all.length;
  }
}
