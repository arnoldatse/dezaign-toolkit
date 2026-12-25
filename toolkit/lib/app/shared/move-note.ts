// What is said after a page or a component moved to another space.

export interface MovedTexts {
  texts?: number | undefined;
  kept?: readonly string[] | undefined;
}

/** The texts left where they were are said first; else those that followed (undefined when the space did not change). */
export function moveNote({ texts, kept }: MovedTexts): { key: 'spaces.kept' | 'spaces.moved'; n: number | undefined } {
  return { key: kept?.length ? 'spaces.kept' : 'spaces.moved', n: kept?.length || texts };
}
