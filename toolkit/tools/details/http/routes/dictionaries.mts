// GET /[<space>/]i18n/<lang>.json of a space with typed texts: the dictionary read from its <lang>.ts, in the shape of the
// JSON file a page expects. What is not one is left to the files (routes.mts).
import { DesignError } from '../../../core/errors.mjs';
import { json, send } from '../wire.mjs';
import type { ServerResponse } from 'node:http';
import type { ReadDictionaryInput } from '../../../app/texts/use-cases.mjs';
import type { UseCases } from '../../composition.mjs';

const DICTIONARY = /^\/(?:(.*)\/)?i18n\/([^/]+)\.json$/;

/** The space and the language a URL asks the dictionary of, null for another URL. */
export function dictionaryAsked(pathname: string): ReadDictionaryInput | null {
  const found = DICTIONARY.exec(pathname);
  // `!`: the language is not optional in the pattern
  return found && { space: found[1] ?? '', lang: found[2]! };
}

/** @returns answers for a typed space; false, nothing answered, for another one */
export function dictionaryAnswer(useCases: UseCases) {
  return async (response: ServerResponse, asked: ReadDictionaryInput): Promise<boolean> => {
    try {
      const reading = await useCases.readDictionary.execute(asked);
      if (!reading.typed) return false;
      // no file for the language: never the .json left beside keys.ts
      if (reading.dictionary === null) send(response, 404, 'Not found');
      else json(response, 200, reading.dictionary);
    } catch (error) {
      // anything else is a 500, as for a file that cannot be read
      if (!(error instanceof DesignError)) throw error;
      json(response, 404, { error: error.message });
    }
    return true;
  };
}
