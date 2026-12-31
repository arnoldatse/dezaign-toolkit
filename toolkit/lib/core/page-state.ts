// What a page of a design shows (lib/runtime.ts): its language, theme and state, its texts, and the stylesheets of a space.
// Loaded by every page, so it imports nothing a page does not already load.
import type { DesignConfig } from './design-config.js';
import { dirOf } from './spaces.js';

/** The language asked when the design has it, else its default one. */
export function pickDesignLanguage(config: Pick<DesignConfig, 'languages' | 'defaultLanguage'>, asked: string | null): string {
  // `as`: null is not in the list, includes answers false; `!`: a value in the list is not null
  return config.languages.includes(asked as string) ? asked! : config.defaultLanguage;
}

/** The theme of tokens/tokens.css; the others have their own file. */
export const BASE_THEME = 'base';

/** The theme shown: the one asked, else that of the application, else the base tokens. */
export const shownTheme = (asked: string | null, themeOfApp: string | undefined): string => asked ?? themeOfApp ?? BASE_THEME;

/** Whether the theme shown is one the page sets: not the base tokens, and a theme of the design. */
export const isAppliedTheme = (theme: string, themes: readonly { id: string }[]): boolean => theme !== BASE_THEME && themes.some((item) => item.id === theme);

/** The states a page declares (data-states), "default" when it declares none. */
export const declaredStates = (attribute: string | undefined): string[] => (attribute ?? 'default').split(/\s+/).filter(Boolean);

/** The state asked, else "default", else the page's first state; none when the page declares an empty list. */
export const shownState = (asked: string | null, declared: readonly string[]): string | undefined => asked ?? (declared.includes('default') ? 'default' : declared[0]);

/** Whether an element shown only in some states (data-show-in="empty error") shows in this one. */
export const showsIn = (showIn: string, state: string): boolean => showIn.split(/\s+/).includes(state);

/** Shows each element in its states only (data-show-in). */
export function showInState(elements: Iterable<{ hidden: boolean | string; dataset: { showIn?: string | undefined } }>, state: string): void {
  // `!`: the elements are those that have data-show-in
  for (const element of elements) element.hidden = !showsIn(element.dataset.showIn!, state);
}

/** The key of a text: a "count" picks its plural form (key.one, key.other). */
export const pluralKey = (key: string, args: object, rules: { select(count: number): string }): string =>
  'count' in args ? `${key}.${rules.select(Number(args.count))}` : key;

/** A text with its {placeholders}; one that has no value is left as written. */
export const fillText = (text: string, args: object): string =>
  text.replace(/\{(\w+)\}/g, (match, name: string) => (Object.hasOwn(args, name) ? String((args as Record<string, unknown>)[name]) : match));

/** The files a level of a chain of spaces has, as far as its stylesheets go. */
export interface LevelSheets {
  id: string;
  files: { tokens: boolean; components: boolean; styles: readonly string[]; themes: readonly string[] };
}

/** The stylesheet of a theme other than the base one, under `dir` ('' or a folder ending with a slash). */
export const themeSheetPath = (dir: string, theme: string): string => `${dir}tokens/themes/${theme}.css`;

/**
 * The stylesheets of one space: `styles` (tokens, components, styles, in that order) go after the shared ones, `themes`
 * (those of the design's themes it has, in the design's order) after the shared themes.
 */
export function levelStyles(level: LevelSheets, themes: readonly { id: string }[]): { styles: string[]; themes: string[] } {
  const dir = `/${dirOf(level.id)}`;
  return {
    styles: [level.files.tokens && `${dir}tokens/tokens.css`, level.files.components && `${dir}components/components.css`, ...level.files.styles.map((name) => `${dir}styles/${name}`)].filter(Boolean) as string[],
    themes: themes.filter((theme) => level.files.themes.includes(theme.id)).map((theme) => themeSheetPath(dir, theme.id)),
  };
}

/** The pairs of a data-i18n-attr value ("attribute:key; …"), trimmed, none left out: each caller says which it takes. */
export const attributePairs = (value: string): string[][] => value.split(';').map((pair) => pair.split(':').map((part) => part.trim()));
