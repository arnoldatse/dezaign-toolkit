// What the floating toolbar asks the page to do for its modes.
import type { Mode } from '../../core/toolbar-mode.js';

export interface ModeTools {
  /** The switch of a mode, loaded when it is first asked; null for a mode that has nothing to switch (Preview). */
  load(mode: Mode): Promise<(on: boolean) => unknown> | null;
}
