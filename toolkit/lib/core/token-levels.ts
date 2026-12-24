// The tokens a space gets from the levels of its chain: a lower level gives a token another value, or adds tokens (in a
// group of the same name, or its own).
import type { Token, TokenGroup } from './tokens.js';

/** A token as read in a space: `from` is the space that gives it, when it is not the shared one. */
export type ReadToken = Token & { from?: string };

export interface ReadTokenGroup {
  name: string;
  tokens: ReadToken[];
}

/** @param levels the shared level first, then the spaces down to the one read; the groups given are not changed */
export function mergeTokenLevels(levels: readonly { space: string; groups: readonly TokenGroup[] }[]): ReadTokenGroup[] {
  const [shared, ...below] = levels;
  const groups: ReadTokenGroup[] = (shared?.groups ?? []).filter((group) => group.tokens.length).map((group) => ({ name: group.name, tokens: group.tokens.map((token) => ({ ...token })) }));
  for (const level of below) {
    for (const own of level.groups) {
      for (const token of own.tokens) {
        const known = groups.flatMap((group) => group.tokens).find((item) => item.name === token.name);
        if (known) Object.assign(known, { value: token.value, from: level.space });
        else {
          let group = groups.find((item) => item.name === own.name);
          if (!group) groups.push((group = { name: own.name, tokens: [] }));
          group.tokens.push({ ...token, from: level.space });
        }
      }
    }
  }
  return groups;
}
