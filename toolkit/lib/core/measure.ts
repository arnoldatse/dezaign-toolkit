// The rules of the Measure mode (lib/details/screens/modes/measure-mode.ts): the token a computed value matches, the gap
// between two boxes, and the declarations of Copy as CSS.

/** computed value -> token names */
export interface TokenIndex {
  lengths: ReadonlyMap<string, readonly string[]>;
  colors: ReadonlyMap<string, readonly string[]>;
}

/** The prefixes of the tokens a gap or a box side can match. */
export const SPACING: readonly string[] = Object.freeze(['--space', '--layout', '--size']);
export const FONT_SIZES: readonly string[] = Object.freeze(['--font-size']);
export const RADII: readonly string[] = Object.freeze(['--radius']);

/** A length as shown, to a tenth. */
export const toTenth = (value: number): number => Math.round(value * 10) / 10;

/** The token of one of these kinds that gives this length; '' when there is none, or for no length. */
export function tokenOf(lengths: TokenIndex['lengths'], value: string, prefixes: readonly string[]): string {
  if (!value || value === '0px') return '';
  return (lengths.get(value) ?? []).find((name) => prefixes.some((prefix) => name.startsWith(prefix))) ?? '';
}

export const colorTokenOf = (colors: TokenIndex['colors'], value: string): string | undefined => (colors.get(value) ?? [])[0];

/** Whether a computed color shows nothing. */
export const isTransparent = (color: string): boolean => color === 'rgba(0, 0, 0, 0)';

/** rgb(1, 2, 3) as #010203 (the alpha is left out); a text without numbers as it is. */
export function hexOf(color: string): string {
  const parts = color.match(/[\d.]+/g)?.slice(0, 3);
  return parts ? `#${parts.map((part) => Math.round(Number(part)).toString(16).padStart(2, '0')).join('')}` : color;
}

/** The edges of an element's box in the window. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/** The distance between two boxes, and where its line starts (in the window): down for 'y', to the right for 'x'. */
export interface Gap {
  axis: 'x' | 'y';
  gap: number;
  x: number;
  y: number;
}

/** The vertical gap when one box is above the other, else the horizontal one (0 when they overlap). */
export function gapBetween(a: Box, b: Box): Gap {
  if (a.bottom <= b.top || b.bottom <= a.top) {
    const [upper, lower] = a.top <= b.top ? [a, b] : [b, a];
    return { axis: 'y', gap: Math.round(lower.top - upper.bottom), x: Math.max(a.left, b.left) + Math.min(a.width, b.width) / 2, y: upper.bottom };
  }
  const [first, second] = a.left <= b.left ? [a, b] : [b, a];
  return { axis: 'x', gap: Math.max(0, Math.round(second.left - first.right)), x: first.right, y: Math.max(a.top, b.top) + Math.min(a.height, b.height) / 2 };
}

/** The declarations of an element, with their tokens where they match; `read` gives a computed property. */
export function cssLines(read: (property: string) => string, index: TokenIndex): string[] {
  const length = (property: string, prefixes: readonly string[]) => {
    const value = read(property);
    const token = tokenOf(index.lengths, value, prefixes);
    return value && value !== '0px' ? `  ${property}: ${token ? `var(${token})` : value};` : null;
  };
  const color = (property: string) => {
    const value = read(property);
    const token = colorTokenOf(index.colors, value);
    return value && !isTransparent(value) ? `  ${property}: ${token ? `var(${token})` : hexOf(value)};` : null;
  };
  return [
    ...['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-bottom', 'gap'].map((property) => length(property, SPACING)),
    length('font-size', FONT_SIZES),
    color('color'),
    color('background-color'),
    length('border-top-left-radius', RADII)?.replace('border-top-left-radius', 'border-radius'),
  ].filter(Boolean) as string[];
}
