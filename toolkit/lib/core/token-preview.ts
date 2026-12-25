// How the spec page shows a token: the value written under it, and its sample.

/** A sample: the class `spec__<kind>`, styled by `property`. The view writes what is inside. */
export interface TokenPreview {
  kind: 'swatch' | 'bar' | 'sample' | 'shape';
  property: 'background' | 'width' | 'font-size' | 'font-weight' | 'font-family' | 'border-radius' | 'box-shadow';
}

/** A length that resolves to another text shows both, except in a group of colors. */
export function shownValue(value: string, kind: string, resolved: string, preview: string | undefined): string {
  return preview !== 'color' && kind === 'length' && resolved !== value ? `${value} = ${resolved}` : value;
}

/** The sample of a token in a group of this preview (`data-preview`); null when there is none. */
export function previewOf(name: string, preview: string | undefined): TokenPreview | null {
  if (preview === 'color') return { kind: 'swatch', property: 'background' };
  if (preview === 'space') return { kind: 'bar', property: 'width' };
  if (preview === 'type' && name.startsWith('--font-size')) return { kind: 'sample', property: 'font-size' };
  if (preview === 'type' && name.startsWith('--font-weight')) return { kind: 'sample', property: 'font-weight' };
  if (preview === 'type' && name.startsWith('--font-family')) return { kind: 'sample', property: 'font-family' };
  if (preview === 'shape' && name.startsWith('--radius')) return { kind: 'shape', property: 'border-radius' };
  if (preview === 'shape' && name.startsWith('--shadow')) return { kind: 'shape', property: 'box-shadow' };
  return null;
}
