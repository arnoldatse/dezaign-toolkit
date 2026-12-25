// Reads tokens/tokens.css: the groups and their tokens (lib/core/tokens),
// and resolves each token to the value the browser computes (px for sizes, rgb() for colors),
// so the spec page and the measure mode can show which token a computed value comes from.
// In a space (lib/core/spaces.ts), the tokens of every level of its chain: a lower level gives a token another value (the
// token says from which space, "from") or adds tokens (in a group of the same name, or its own).
import { parseTokens } from '../../core/tokens.js';
import { mergeTokenLevels } from '../../core/token-levels.js';
import type { ReadTokenGroup } from '../../core/token-levels.js';
import { chainOf, dirOf, spaceOfPath } from '../../core/spaces.js';
import type { DescribedSpace } from '../../app/design/ports.js';

export type { ReadToken, ReadTokenGroup } from '../../core/token-levels.js';

export type TokenKind = 'color' | 'length' | 'other';

// the text of a stylesheet, empty when it is not there or the server cannot be reached
export const readSheet = (url: string) => fetch(url, { cache: 'no-store' }).then((response) => (response.ok ? response.text() : ''), () => '');

export async function readTokens(space = spaceOfPath(location.pathname) ?? ''): Promise<ReadTokenGroup[]> {
  const levels = [{ space: '', groups: parseTokens(await readSheet('/tokens/tokens.css')) }];
  if (!space) return mergeTokenLevels(levels);
  const described: DescribedSpace[] = await fetch('/__spaces').then((response) => (response.ok ? response.json() : []), () => []);
  for (const level of chainOf(space).slice(1)) {
    if (!described.find((item) => item.id === level)?.files.tokens) continue;
    levels.push({ space: level, groups: parseTokens(await readSheet(`/${dirOf(level)}tokens/tokens.css`)) });
  }
  return mergeTokenLevels(levels);
}

// One probe element resolves a token as a length, a color or a shadow.
export function resolveToken(name: string) {
  const probe = document.createElement('div');
  probe.style.cssText = `position:absolute;visibility:hidden;width:var(${name});color:var(${name});box-shadow:var(${name});font-size:var(${name});`;
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const resolved = { width: style.width, color: style.color, shadow: style.boxShadow, fontSize: style.fontSize };
  probe.remove();
  return resolved;
}

// computed value -> token names, for lengths and colors (primitives excluded: a design uses semantic tokens).
// Several tokens can share a value (8px: --space-sm and --radius-sm): the caller filters by kind.
export async function tokenIndex() {
  const groups = (await readTokens()).filter((group) => group.name !== 'Primitives');
  const lengths = new Map<string, string[]>();
  const colors = new Map<string, string[]>();
  for (const { name } of groups.flatMap((group) => group.tokens)) {
    const kind = tokenKind(name);
    const resolved = resolveToken(name);
    if (kind === 'length') add(lengths, resolved.width, name);
    if (kind === 'color') add(colors, resolved.color, name);
  }
  return { lengths, colors };
}

// 'color', 'length' or 'other', from the token's value once its var() references are substituted.
export function tokenKind(name: string): TokenKind {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (CSS.supports('color', value)) return 'color';
  if (CSS.supports('width', value)) return 'length';
  return 'other';
}

function add(map: Map<string, string[]>, key: string, name: string) {
  if (!key || key === 'auto' || key === '0px') return;
  map.set(key, [...(map.get(key) ?? []), name]);
}
