// The modes of the floating toolbar (lib/details/screens/toolbar/): which one is asked for, and what a key does.

export const MODES = Object.freeze([
  Object.freeze({ id: 'preview', label: 'mode.preview', icon: 'cursor', key: 'P' } as const),
  Object.freeze({ id: 'edit', label: 'mode.edit', icon: 'edit', key: 'E' } as const),
  Object.freeze({ id: 'measure', label: 'mode.measure', icon: 'measure', key: 'M' } as const),
  Object.freeze({ id: 'comment', label: 'mode.comment', icon: 'comment', key: 'C' } as const),
] as const);

export type Mode = (typeof MODES)[number]['id'];

// a mode of the toolbar: the URL, the tab's storage and a message can name anything
export const isMode = (value: string | null): value is Mode => MODES.some((mode) => mode.id === value);

/** The mode a page starts in: the one its address asks for, else the one kept for the tab, which may be no mode. */
export function askedMode(params: { get(name: string): string | null }, saved: string | null): string {
  const named = params.get('mode');
  if (isMode(named)) return named;
  if (params.get('edit') === '1') return 'edit';
  if (params.get('measure') === '1') return 'measure';
  if (params.get('comment-mode') === '1' || params.get('comment')) return 'comment';
  // In the frame the page starts in Preview (its toolbar collapsed), whatever mode the tab was in
  if (params.get('toolbar') === 'collapsed') return 'preview';
  return saved ?? 'preview';
}

export type KeyAction =
  | { kind: 'mode'; mode: Mode }
  | { kind: 'collapse' }
  | { kind: 'shortcuts' }
  /** the next state (1) or the previous one (-1) */
  | { kind: 'state'; step: 1 | -1 };

// the letter of each mode, and Escape back to Preview
const MODE_KEYS: Readonly<Record<string, Mode>> = Object.freeze({ ...Object.fromEntries(MODES.map((mode) => [mode.key.toLowerCase(), mode.id])), escape: 'preview' });

/** What a key of the toolbar does in this mode; null when it does nothing (Escape in Preview included). */
export function keyAction(pressed: string, mode: string): KeyAction | null {
  const key = pressed.toLowerCase();
  const target = Object.hasOwn(MODE_KEYS, key) ? MODE_KEYS[key] : undefined;
  if (target && !(key === 'escape' && mode === 'preview')) return { kind: 'mode', mode: target };
  if (key === '.') return { kind: 'collapse' };
  if (key === '?') return { kind: 'shortcuts' };
  if (key === '[' || key === ']') return { kind: 'state', step: key === ']' ? 1 : -1 };
  return null;
}

/** The index one step from this one, going round a list of `count`. */
export const steppedIndex = (index: number, step: 1 | -1, count: number): number => (index + (step > 0 ? 1 : count - 1)) % count;
