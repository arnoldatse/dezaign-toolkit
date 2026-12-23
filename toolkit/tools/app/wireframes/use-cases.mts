// The use cases of the wireframes of the design (ui/wireframes/<id>.json and the image made from it, <id>.svg; an id holds its
// folders: mobile/onboarding; behavior of wireframes-store.mjs of 0.1.x): list, read, save, delete, make the image again, move.
// The rules are in lib/core/wireframe.ts and core/canvases.mts; the date comes from the Clock port.
import { normalize, renderSvg } from '../../../lib/core/wireframe.js';
import { checkNotDamaged } from '../../core/damaged.mjs';
import { checkWireframeId, idOfFile, wireframeRow } from '../../core/canvases.mjs';
import type { WireframeRow } from '../../core/canvases.mjs';
import { AREAS } from '../../core/folders.mjs';
import { filesUnder, jsonText, parentOf, readExisting, readExistingToEdit, unreadable } from '../shared/files.mjs';
import { fillFolder, keepFolder } from '../shared/folders.mjs';
import { wireframeExistsError } from './errors.mjs';

import type { RawWireframe, Wireframe } from '../../../lib/core/wireframe.js';
import type { Clock, ClockPorts, DesignFiles, FilesPorts } from '../ports.mjs';
import type { RelinkEmbedsUseCase } from '../documents/use-cases.mjs';

/** A wireframe by its id: what a use case is asked, and what one that removes or writes answers. */
export interface WireframeId {
  id: string;
}

export interface MoveWireframeInput {
  from: string;
  to: string;
}

export type { WireframeRow };

const FOLDER = AREAS.wireframes.dir;
const pathOf = (id: string, extension: string) => `${FOLDER}/${checkWireframeId(id)}.${extension}`;

async function readWireframe(files: DesignFiles, clock: Clock, id: string) {
  return normalize(JSON.parse(await readExisting(files, pathOf(id, 'json'))), clock.today());
}

/** `readWireframe` for a use case that writes from it: the file must be UTF-8. */
async function readWireframeToEdit(files: DesignFiles, clock: Clock, id: string) {
  return normalize(JSON.parse(await readExistingToEdit(files, pathOf(id, 'json'))), clock.today());
}

// a wireframe as it is written: checked, and dated today
const prepareWireframe = (clock: Clock, input: RawWireframe) => normalize({ ...input, updated: clock.today() }, clock.today());

async function writeWireframe(files: DesignFiles, wireframe: Wireframe) {
  await files.makeFolder(parentOf(pathOf(wireframe.id, 'json')));
  await fillFolder(files, parentOf(pathOf(wireframe.id, 'json')));
  await files.write(pathOf(wireframe.id, 'json'), jsonText(wireframe));
  await files.write(pathOf(wireframe.id, 'svg'), renderSvg(wireframe));
  return wireframe;
}

/** The image of a wireframe, made from its JSON; nothing is written. */
const drawWireframe = async (files: DesignFiles, clock: Clock, id: string) => renderSvg(await readWireframeToEdit(files, clock, id));

export class ListWireframesUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;

  constructor({ files, clock }: ClockPorts) {
    this.files = files;
    this.clock = clock;
  }

  /** Gives the ones that can be read, by id. */
  async execute(): Promise<WireframeRow[]> {
    const ids = (await filesUnder(this.files, FOLDER)).filter((path) => path.endsWith('.json')).map((path) => path.slice(FOLDER.length + 1)).sort().map(idOfFile);
    const all = await Promise.all(ids.map((id) => readWireframe(this.files, this.clock, id).catch(unreadable)));
    // `as`: filter(Boolean) leaves out the wireframes that could not be read (null)
    return (all.filter(Boolean) as Wireframe[]).map(wireframeRow);
  }
}

export class ReadWireframeUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;

  constructor({ files, clock }: ClockPorts) {
    this.files = files;
    this.clock = clock;
  }

  execute({ id }: WireframeId): Promise<Wireframe> {
    return readWireframe(this.files, this.clock, id);
  }
}

export class SaveWireframeUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;

  constructor({ files, clock }: ClockPorts) {
    this.files = files;
    this.clock = clock;
  }

  /** Takes the wireframe from the editor and gives it as written: its JSON and its image. */
  async execute(input: RawWireframe): Promise<Wireframe> {
    const wireframe = prepareWireframe(this.clock, input);
    // the editor was given a damaged text when the file it saves over is not UTF-8, or was not when it was opened
    const path = pathOf(wireframe.id, 'json');
    checkNotDamaged(path, jsonText(wireframe), await this.files.readToEdit(path));
    return writeWireframe(this.files, wireframe);
  }
}

export class DeleteWireframeUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ id }: WireframeId): Promise<WireframeId> {
    await this.files.removeFile(pathOf(id, 'json'));
    await this.files.removeFile(pathOf(id, 'svg'));
    await keepFolder(this.files, parentOf(pathOf(id, 'json')), FOLDER);
    return { id };
  }
}

/** Moves or renames one (its JSON and its image) into another folder or name; refuses to overwrite; the documents follow. */
export class MoveWireframeUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;
  readonly relinkEmbeds: RelinkEmbedsUseCase;

  constructor({ files, clock, relinkEmbeds }: ClockPorts & { relinkEmbeds: RelinkEmbedsUseCase }) {
    this.files = files;
    this.clock = clock;
    this.relinkEmbeds = relinkEmbeds;
  }

  /**
   * Refuses a taken id and an item that cannot be moved; nothing is written. The documents that show it are not checked here: the
   * caller plans their links with `relinkEmbeds.plan`.
   */
  async check(input: MoveWireframeInput): Promise<void> {
    await this.#prepare(input);
  }

  /** Gives the wireframe under its new id. */
  async execute({ from, to }: MoveWireframeInput): Promise<Wireframe> {
    // refused before the documents are read
    await this.#prepare({ from, to });
    const writes = await this.relinkEmbeds.plan({ kind: 'wireframe', moves: [{ from, to }] });
    // read last, just before the move: what was saved while the documents were read is kept
    const moved = await this.#prepare({ from, to });
    const target = pathOf(to, 'json');
    await this.files.makeFolder(parentOf(target));
    await this.files.move(pathOf(from, 'json'), target);
    await this.files.removeFile(pathOf(from, 'svg'));
    await keepFolder(this.files, parentOf(pathOf(from, 'json')), FOLDER);
    await writeWireframe(this.files, moved);
    await this.relinkEmbeds.execute({ writes });
    return moved;
  }

  async #prepare({ from, to }: MoveWireframeInput) {
    const target = pathOf(to, 'json');
    if (await this.files.kind(target)) throw wireframeExistsError(to);
    const item = await readWireframeToEdit(this.files, this.clock, from);
    return prepareWireframe(this.clock, { ...item, id: to });
  }
}

/** Makes the image of every wireframe again. */
export class RedrawWireframesUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;
  readonly listWireframes: ListWireframesUseCase;

  constructor({ files, clock, listWireframes }: ClockPorts & { listWireframes: ListWireframesUseCase }) {
    this.files = files;
    this.clock = clock;
    this.listWireframes = listWireframes;
  }

  /** Gives how many images were made. */
  async execute(): Promise<number> {
    const all = await this.listWireframes.execute();
    // every one is checked before the first write (one that is refused leaves every image as it was), then each image is drawn
    // just before it is written, from what its JSON holds then
    for (const { id } of all) await drawWireframe(this.files, this.clock, id);
    for (const { id } of all) await this.files.write(pathOf(id, 'svg'), await drawWireframe(this.files, this.clock, id));
    return all.length;
  }
}
