// The texts of a space on disk, for the use cases of every feature: the only place of the app that knows both formats (JSON,
// and typed: i18n/keys.ts and one <lang>.ts per language). A space is typed when its keys.ts
// is there. A typed file is read with `readToEdit`, and so is a JSON file that is written back;
// a JSON file only shown or checked is read as in 0.1.x. A change is planned (everything read, nothing written) and then applied, so that a use
// case refuses before its first write or move.
import { UI_LAYOUT, cleanSegments, textFile, uiPath } from '../../core/layout.mjs';
import { dictionaryOf, languageOf, readKeysFile, readTextsFile, textChangedError, textFileTakenError, textFileUnreadableError, textsFile, withText } from '../../core/text-files.mjs';
import { textMovePlan } from '../../core/text-move.mjs';
import { isConverted } from '../../core/migration.mjs';
import { serializeDictionary } from '../../core/texts.mjs';
import { fileNotUtf8Error } from '../../core/errors.mjs';
import { newlineOf } from '../../core/tree.mjs';
import { filesUnder, isNotUtf8, namesIn, parentOf, readExistingToEdit } from './files.mjs';

import type { Dictionary } from '../../core/tree.mjs';
import type { TextFormat } from '../../core/layout.mjs';
import type { TextEntry } from '../../core/text-files.mjs';
import type { TextConversion } from '../../core/migration.mjs';
import type { SourceFile, SpaceTextFiles, TextMovePlan, TextWrite } from '../../core/text-move.mjs';
import type { SpaceTexts } from '../../core/check-texts.mjs';
import type { DesignFiles } from '../ports.mjs';

/** Where a file is now, from its path (a migration plans before its moves). */
type Place = (path: string) => string;

const asIs: Place = (path) => path;
const textPath = (space: string, name: string) => uiPath(space, UI_LAYOUT.i18n, name);
const textFolder = (space: string) => uiPath(space, UI_LAYOUT.i18n);

/** The format of the texts of a space: typed when it has its keys.ts. */
export async function formatOf(files: Pick<DesignFiles, 'kind'>, space: string, at: Place = asIs): Promise<TextFormat> {
  return (await files.kind(at(textPath(space, UI_LAYOUT.textKeys)))) === 'file' ? 'typed' : 'json';
}

/** The languages a space has a text file for. */
export async function textLanguages(files: Pick<DesignFiles, 'kind' | 'list'>, space: string) {
  const format = await formatOf(files, space);
  return (await namesIn(files, textFolder(space))).flatMap((name) => {
    // JSON: every .json file, as in 0.1.x
    if (format === 'json') return name.endsWith('.json') ? [name.slice(0, -'.json'.length)] : [];
    return languageOf(name, 'typed') ?? [];
  });
}

/** The texts of one language of a space (that level only), null when it has no file for it. */
export async function readDictionary(files: DesignFiles, space: string, lang: string): Promise<Dictionary | null> {
  const format = await formatOf(files, space);
  const path = textPath(space, textFile(lang, format));
  if (format === 'json') {
    const text = await files.read(path);
    return text === null ? null : JSON.parse(text);
  }
  const text = await files.readToEdit(path);
  return text === null ? null : dictionaryOf(readTextsFile(path, text));
}

// the typed files of a space, decoded as the server decodes them: one that is not UTF-8 is named, its text empty
async function readTypedTexts(files: Pick<DesignFiles, 'readToEdit'>, space: string, names: readonly string[]) {
  const texts: (string | null)[] = [];
  const notUtf8: string[] = [];
  for (const name of names) {
    try {
      texts.push(await files.readToEdit(textPath(space, name)));
    } catch (error) {
      if (!isNotUtf8(error)) throw error;
      texts.push('');
      notUtf8.push(name);
    }
  }
  return { texts, notUtf8 };
}

// the typed files of a space the check reads: keys.ts, then one per language
const typedTextNames = (languages: readonly string[]) => [UI_LAYOUT.textKeys, ...languages.map((code) => textFile(code, 'typed'))];

/** The paths of the files `readSpaceTexts` reads decoded as the server does: none for a space whose texts are JSON. */
export async function typedTextPaths(files: Pick<DesignFiles, 'kind'>, space: string, languages: readonly string[]) {
  if ((await formatOf(files, space)) === 'json') return [];
  return typedTextNames(languages).map((name) => cleanSegments(textPath(space, name)));
}

/** The texts of a space as the check looks at them: the text of each file, not parsed. */
export async function readSpaceTexts(files: Pick<DesignFiles, 'kind' | 'read' | 'readToEdit' | 'list'>, space: string, languages: readonly string[]): Promise<SpaceTexts> {
  const format = await formatOf(files, space);
  const own = new Map<string, string | null>();
  if (format === 'json') {
    for (const code of languages) own.set(code, await files.read(textPath(space, textFile(code, format))));
    return { format, keys: null, files: own };
  }
  const { texts, notUtf8 } = await readTypedTexts(files, space, typedTextNames(languages));
  // `!`: one text per name, in their order
  languages.forEach((code, at) => own.set(code, texts[at + 1]!));
  const leftover = await namesIn(files, textFolder(space), (name) => name.endsWith('.json'));
  return { format, keys: texts[0] ?? '', files: own, leftover, ...(notUtf8.length ? { notUtf8 } : {}) };
}

// -- one text written by the Edit mode

export interface TextChange {
  level: string;
  lang: string;
  key: string;
  text: string;
}

/** The file to write for one text of a level, and what the key held there. */
export async function planTextWrite(files: DesignFiles, { level, lang, key, text }: TextChange) {
  const format = await formatOf(files, level);
  const path = textPath(level, textFile(lang, format));
  if (format === 'json') {
    const raw = (await files.readToEdit(path)) ?? '{}\n';
    const own: Dictionary = JSON.parse(raw);
    return { path, before: own[key] ?? null, text: serializeDictionary(own, key, text, newlineOf(raw)) };
  }
  const keysPath = textPath(level, UI_LAYOUT.textKeys);
  const keys = await readExistingToEdit(files, keysPath);
  const order = readKeysFile(keysPath, keys).map((entry) => entry.key);
  const source = await files.readToEdit(path);
  if (source === null) return { path, before: null, text: textsFile(lang, { [key]: text }, [key], newlineOf(keys)) };
  const entries = readTextsFile(path, source);
  return { path, before: dictionaryOf(entries)[key] ?? null, text: withText(source, entries, key, text, order) };
}

// -- writing several files

// whether the folder of a path lists its name, in any case (Windows opens it under any): a file, a folder or a link
async function isListed(files: Pick<DesignFiles, 'list'>, path: string) {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  return (await files.list(parentOf(path))).some((entry) => entry.name.toLowerCase() === name);
}

/**
 * Makes the writes in order, then `check`, then `lastly`. When one of them fails, the files that were not listed before their
 * write are removed, the last first; a removal that fails does not hide the error. What was there already stays.
 */
export async function writeTexts(files: DesignFiles, writes: readonly TextWrite[], { check = async () => {}, lastly = [] }: { check?: () => Promise<void>; lastly?: readonly TextWrite[] } = {}) {
  const created: string[] = [];
  const write = async ({ path, text }: TextWrite) => {
    await files.makeFolder(parentOf(path));
    if (!(await isListed(files, path))) created.unshift(path);
    await files.write(path, text);
  };
  try {
    for (const item of writes) await write(item);
    await check();
    for (const item of lastly) await write(item);
  } catch (error) {
    for (const path of created) await files.removeFile(path).catch(() => {});
    throw error;
  }
}

// what stands in the way of a file: its folder when that name is there and is not a folder (a file, a link that cannot be
// followed: it lists as empty), else the file itself when it is listed and reads as nothing
async function obstacleTo(files: Pick<DesignFiles, 'read' | 'kind' | 'list'>, path: string) {
  const folder = parentOf(path);
  if ((await files.kind(folder)) !== 'folder') return (await isListed(files, folder)) ? folder : null;
  return (await files.read(path)) === null && (await isListed(files, path)) ? path : null;
}

/** What is there and cannot be read where those files are or would be: nothing for a file or a folder that is just not there. */
export async function blockedTexts(files: Pick<DesignFiles, 'read' | 'kind' | 'list'>, paths: readonly string[]) {
  const found = await Promise.all(paths.map((path) => obstacleTo(files, path)));
  return found.filter((path) => path !== null);
}

/**
 * The paths where something is there that is not the text to write: another text, a folder or a link. In a space without keys.ts
 * it is not one of the toolkit's to write over (the same text is what an interrupted run left).
 */
export async function takenTexts(files: Pick<DesignFiles, 'read' | 'list'>, writes: readonly TextWrite[], at: Place = asIs) {
  const found = await Promise.all(writes.map(async ({ path, text }) => {
    const there = await files.read(at(path));
    if (there === null) return (await isListed(files, at(path))) ? path : null;
    return there === text ? null : path;
  }));
  return found.filter((path) => path !== null);
}

// -- the texts that go with a moved page or component

async function jsonFile(files: DesignFiles, path: string): Promise<SourceFile> {
  const source = await files.readToEdit(path);
  return { path, source, dictionary: JSON.parse(source ?? '{}'), entries: [] };
}

async function typedFile(files: DesignFiles, path: string): Promise<SourceFile> {
  const source = await files.readToEdit(path);
  const entries = source === null ? [] : readTextsFile(path, source);
  return { path, source, dictionary: dictionaryOf(entries), entries };
}

async function keysOf(files: DesignFiles, path: string) {
  const source = await readExistingToEdit(files, path);
  const entries = readKeysFile(path, source);
  return { path, source, dictionary: dictionaryOf(entries), entries };
}

async function readSpaceFiles(files: DesignFiles, space: string, languages: readonly string[]): Promise<SpaceTextFiles> {
  const format = await formatOf(files, space);
  const found = new Map<string, SourceFile>();
  for (const lang of languages) {
    const path = textPath(space, textFile(lang, format));
    found.set(lang, await (format === 'json' ? jsonFile(files, path) : typedFile(files, path)));
  }
  const hasTexts = format === 'typed' || [...found.values()].some((file) => file.source !== null);
  const level = { space, hasTexts, languages: found };
  return format === 'json' ? { ...level, format } : { ...level, format, keys: await keysOf(files, textPath(space, UI_LAYOUT.textKeys)) };
}

// a text file that is there and cannot be read would read as no text: its texts would stay behind without a word, or a
// write would fail after the folder has moved
async function refuseBlocked(files: DesignFiles, level: SpaceTextFiles, refusal: (path: string) => Error) {
  const paths = [...level.languages.values()].map((file) => file.path);
  const [blocked] = await blockedTexts(files, [...paths, textPath(level.space, UI_LAYOUT.textKeys)]);
  if (blocked !== undefined) throw refusal(blocked);
}

/** The move of the texts of a page or a component, read and checked, nothing written (core/text-move.mts says what moves). */
export async function planTextsMove(files: DesignFiles, { id, from, to, languages }: { id: string; from: string; to: string; languages: string[] }): Promise<TextMovePlan> {
  const target = await readSpaceFiles(files, to, languages);
  const source = await readSpaceFiles(files, from, languages);
  await refuseBlocked(files, source, textFileUnreadableError);
  await refuseBlocked(files, target, textFileTakenError);
  const plan = textMovePlan({ id, source, target, languages });
  // a space that becomes typed replaces nothing that is there
  const [taken] = plan.becomesTyped ? await takenTexts(files, plan.target) : [];
  if (taken !== undefined) throw textFileTakenError(taken);
  return plan;
}

/** Applies a plan: the target first, so that a failure never loses a text. */
export async function moveTexts(files: DesignFiles, { target, source }: TextMovePlan) {
  await writeTexts(files, target);
  for (const { path, text } of source) await files.write(path, text);
}

// -- the JSON texts a migration converts

/**
 * The .json files of a space as the conversion reads them, where they are now: those it converts are read (`sources` keeps their
 * texts by the path they will have), the others are only named (`kept`). `unreadable` says which are not UTF-8.
 */
export async function readTextsToConvert(files: DesignFiles, id: string, languages: readonly string[], at: Place) {
  const typed = (await formatOf(files, id, at)) === 'typed';
  const texts = new Map<string, string | null>();
  const kept: string[] = [];
  const sources = new Map<string, string>();
  const unreadable: string[] = [];
  for (const name of await namesIn(files, at(textFolder(id)))) {
    const code = languageOf(name, 'json');
    if (code === null) continue;
    if (!isConverted(typed, code, languages)) {
      kept.push(code);
      continue;
    }
    const path = textPath(id, name);
    try {
      const text = await files.readToEdit(at(path));
      texts.set(code, text);
      if (text !== null) sources.set(path, text);
    } catch (error) {
      if (!isNotUtf8(error)) throw error;
      unreadable.push(fileNotUtf8Error(path).message);
    }
  }
  return { space: { id, typed, files: texts, kept }, sources, unreadable };
}

// the sources are read again just before they stop counting: one that changed stops the conversion. A change made after this,
// in the few writes and removals left, is lost: there is no lock (plan P11)
async function checkUnchanged(files: Pick<DesignFiles, 'read'>, sources: ReadonlyMap<string, string>) {
  for (const [path, text] of sources) {
    if ((await files.read(path)) !== text) throw textChangedError(path);
  }
}

/** Applies a conversion: the languages, then every keys.ts (the switch to typed), then the .json files go. */
export async function applyConversion(files: DesignFiles, { writes, removals }: Pick<TextConversion, 'writes' | 'removals'>, sources: ReadonlyMap<string, string>) {
  const isKeys = ({ path }: TextWrite) => path.endsWith(`/${UI_LAYOUT.textKeys}`);
  await writeTexts(files, writes.filter((write) => !isKeys(write)), { check: () => checkUnchanged(files, sources), lastly: writes.filter(isKeys) });
  for (const path of removals) await files.removeFile(path);
}

/** Whether a space that is not typed has a .json text file, found without design.json. */
export async function hasJsonTexts(files: DesignFiles, at: Place) {
  const isText = (name: string) => languageOf(name, 'json') !== null;
  const below = (await filesUnder(files, uiPath())).filter((path) => isText(path.slice(path.lastIndexOf('/') + 1))).map(parentOf);
  const folders = new Set([uiPath(UI_LAYOUT.i18n), ...below.filter((folder) => folder.endsWith(`/${UI_LAYOUT.i18n}`))]);
  for (const folder of folders) {
    if ((await files.kind(at(`${folder}/${UI_LAYOUT.textKeys}`))) === 'file') continue;
    if ((await namesIn(files, at(folder), isText)).length) return true;
  }
  return false;
}
