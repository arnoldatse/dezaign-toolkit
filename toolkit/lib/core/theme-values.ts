// The values of a theme as the themes screen reads them, in a space ('' for the shared one).
import { BASE_THEME, themeSheetPath } from './page-state.js';
import { dirOf } from './spaces.js';
import type { ReadToken, ReadTokenGroup } from './token-levels.js';

/** Whether a value is a color a color field takes: #rgb or #rrggbb. */
export const isColor = (value: string): boolean => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value);

/** #rgb as #rrggbb, which a color field wants; another value is left as it is. */
export const fullHex = (value: string): string => (value.length === 4 ? `#${[...value.slice(1)].map((c) => c + c).join('')}` : value);

/** The value a theme shows for a token: its own, else the one read. */
export const shownValue = (own: ReadonlyMap<string, string>, token: Pick<ReadToken, 'name' | 'value'>): string => own.get(token.name) ?? token.value;

/** The list of choices of a token's field: by its value when it is a color, else by its name. */
export const choiceList = (name: string, value: string): 'colors' | 'sizes' => (isColor(value) || /color|^--(gray|blue|red|green|white|black)/.test(name) ? 'colors' : 'sizes');

/** A choice of a list: a token that can be named in a value, and the value it shows. */
export interface Choice {
  name: string;
  value: string;
}

/**
 * The choices of the two lists. The primitives are the tokens of the first group whose name holds "primitive": colors and
 * sizes by their value (that of the first token of the name). The sizes go on with the spacing, radius and font size tokens
 * of every group, a primitive among them written again.
 */
export function pickerChoices(groups: readonly ReadTokenGroup[], own: ReadonlyMap<string, string>): { colors: Choice[]; sizes: Choice[] } {
  const primitives = groups.find((group) => /primitive/i.test(group.name))?.tokens ?? [];
  // `!`: the name is one of these tokens
  const named = primitives.map(({ name }) => ({ name, value: shownValue(own, primitives.find((token) => token.name === name)!) }));
  const sizes = groups.flatMap((group) => group.tokens).filter((token) => /^--(space|radius|font-size)/.test(token.name));
  return {
    colors: named.filter((choice) => isColor(choice.value)),
    sizes: [...named.filter((choice) => !isColor(choice.value)), ...sizes.map((token) => ({ name: token.name, value: shownValue(own, token) }))],
  };
}

/** The file of a space that holds the values of a theme, under content/ui/. */
export const themeFile = (space: string, theme: string): string => (theme === BASE_THEME ? `${dirOf(space)}tokens/tokens.css` : themeSheetPath(dirOf(space), theme));

/**
 * `own`: the values the theme's files give over the base ones; `mine`: the names this space gives its own value. For the base
 * theme, `mine` comes from the tokens read and no level is read; for another, `levels` are the theme's files of the space's
 * chain, the shared one first (a lower level wins).
 */
export function ownTokens(
  theme: string,
  space: string,
  tokens: readonly Pick<ReadToken, 'name' | 'from'>[],
  levels: readonly { space: string; values: ReadonlyMap<string, string> }[],
): { own: Map<string, string>; mine: Set<string> } {
  const own = new Map<string, string>();
  const mine = new Set<string>();
  if (theme === BASE_THEME) tokens.filter((token) => space && token.from === space).forEach((token) => mine.add(token.name));
  else {
    for (const level of levels) {
      level.values.forEach((value, name) => own.set(name, value));
      if (level.space && level.space === space) level.values.forEach((_, name) => mine.add(name));
    }
  }
  return { own, mine };
}
