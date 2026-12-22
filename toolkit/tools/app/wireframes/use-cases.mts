// The use cases of the wireframes of the design (ui/wireframes/<id>.json and the image made from it, <id>.svg; an id holds its
// folders: mobile/onboarding; behavior of wireframes-store.mjs of 0.1.x): list, read, save, delete, make the image again, move.
// The rules are in lib/core/wireframe.ts and core/canvases.mts; the date comes from the Clock port.
import { normalize, renderSvg } from '../../../lib/core/wireframe.js';
import { checkWireframeId, idOfFile, wireframeRow } from '../../core/canvases.mjs';
import type { WireframeRow } from '../../core/canvases.mjs';
import { AREAS } from '../../core/folders.mjs';
import { filesUnder, jsonText, parentOf, readExisting, unreadable } from '../shared/files.mjs';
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

async function saveWireframe(files: DesignFiles, clock: Clock, input: RawWireframe) {
  const wireframe = normalize({ ...input, updated: clock.today() }, clock.today());
  await files.makeFolder(parentOf(pathOf(wireframe.id, 'json')));
  await fillFolder(files, parentOf(pathOf(wireframe.id, 'json')));
  await files.write(pathOf(wireframe.id, 'json'), jsonText(wireframe));
  await files.write(pathOf(wireframe.id, 'svg'), renderSvg(wireframe));
  return wireframe;
}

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
  execute(input: RawWireframe): Promise<Wireframe> {
    return saveWireframe(this.files, this.clock, input);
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

/** Makes <id>.svg again from <id>.json (after a hand or agent edit of the JSON). */
export class WriteWireframeSvgUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;

  constructor({ files, clock }: ClockPorts) {
    this.files = files;
    this.clock = clock;
  }

  async execute({ id }: WireframeId): Promise<Wireframe> {
    const wireframe = await readWireframe(this.files, this.clock, id);
    await this.files.write(pathOf(id, 'svg'), renderSvg(wireframe));
    return wireframe;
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

  /** Gives the wireframe under its new id. */
  async execute({ from, to }: MoveWireframeInput): Promise<Wireframe> {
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
  readonly listWireframes: ListWireframesUseCase;
  readonly writeWireframeSvg: WriteWireframeSvgUseCase;

  constructor({ listWireframes, writeWireframeSvg }: { listWireframes: ListWireframesUseCase; writeWireframeSvg: WriteWireframeSvgUseCase }) {
    this.listWireframes = listWireframes;
    this.writeWireframeSvg = writeWireframeSvg;
  }

  /** Gives how many images were made. */
  async execute(): Promise<number> {
    const all = await this.listWireframes.execute();
    for (const { id } of all) await this.writeWireframeSvg.execute({ id });
    return all.length;
  }
}
