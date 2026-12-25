// The parts of the toolkit and the navigation of its screens. design.json "features" turns a part off for the whole
// project ({ "architecture": false }); each person hides more for their role (`hidden`).
import type { DesignConfig } from './design-config.js';

export type Part = keyof NonNullable<DesignConfig['features']>;

export interface NavEntry {
  id: string;
  href: string;
  icon: string;
  /** the key of its text */
  label: string;
  /** a part not shown leaves the navigation (its screens still open from a link) */
  part: Part;
}

/** The parts a person hides: only asked whether one is among them. */
export type HiddenParts = Pick<readonly string[], 'includes'>;

export const PARTS: readonly Part[] = Object.freeze(['ui', 'wireframes', 'architecture', 'documents'] as const);

// the UI design first (board, frame, themes, spec), then the other drawings and writings, then the comments
export const NAV: readonly Readonly<NavEntry>[] = Object.freeze([
  Object.freeze({ id: 'board', href: '/', icon: 'board', label: 'nav.board', part: 'ui' } as const),
  Object.freeze({ id: 'frame', href: '/frame/', icon: 'frame', label: 'nav.frame', part: 'ui' } as const),
  Object.freeze({ id: 'themes', href: '/themes/', icon: 'themes', label: 'nav.themes', part: 'ui' } as const),
  Object.freeze({ id: 'spec', href: '/spec/', icon: 'spec', label: 'nav.spec', part: 'ui' } as const),
  Object.freeze({ id: 'wireframes', href: '/wireframes/', icon: 'wireframe', label: 'nav.wireframes', part: 'wireframes' } as const),
  Object.freeze({ id: 'architecture', href: '/architecture/', icon: 'diagram', label: 'nav.architecture', part: 'architecture' } as const),
  Object.freeze({ id: 'documents', href: '/documents/', icon: 'document', label: 'nav.documents', part: 'documents' } as const),
  Object.freeze({ id: 'comments', href: '/comments/', icon: 'comment', label: 'nav.comments', part: 'ui' } as const),
] satisfies readonly NavEntry[]);

export const enabledParts = (config: Pick<DesignConfig, 'features'>): Part[] => PARTS.filter((part) => config.features?.[part] !== false);

/** The enabled parts that are not hidden; all the enabled ones when that leaves none. */
export function shownParts(config: Pick<DesignConfig, 'features'>, hidden: HiddenParts): Part[] {
  const enabled = enabledParts(config);
  const shown = enabled.filter((part) => !hidden.includes(part));
  return shown.length ? shown : enabled;
}

export function visibleNav(config: Pick<DesignConfig, 'features'>, hidden: HiddenParts): Readonly<NavEntry>[] {
  const shown = shownParts(config, hidden);
  return NAV.filter((entry) => shown.includes(entry.part));
}

/** The board is the home of the UI design: without it, the address of the first screen shown, for `/` only; else null. */
export function homeRedirect(config: Pick<DesignConfig, 'features'>, hidden: HiddenParts, path: string): string | null {
  if (path !== '/' || shownParts(config, hidden).includes('ui')) return null;
  return visibleNav(config, hidden)[0]?.href ?? null;
}
