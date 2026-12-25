// What is said after a page or a component moved to another space.
import type { TabMemory } from '../preferences/ports.js';
import type { SpaceWording } from '../spaces/ports.js';

export interface MovedTexts {
  texts?: number | undefined;
  kept?: readonly string[] | undefined;
}

/** The texts left where they were are said first; else those that followed (undefined when the space did not change). */
export function moveNote({ texts, kept }: MovedTexts): { key: 'spaces.kept' | 'spaces.moved'; n: number | undefined } {
  return { key: kept?.length ? 'spaces.kept' : 'spaces.moved', n: kept?.length || texts };
}

/** Keeps the sentence of a move to `space`, to be shown once the screen is drawn again. */
export function keepMoveNote(moved: MovedTexts, space: string, tab: Pick<TabMemory, 'setSpaceNote'>, wording: SpaceWording): void {
  const { key, n } = moveNote(moved);
  tab.setSpaceNote(wording.movedNote(key, space, n));
}
