// The preferences of the person, kept in this browser.
import { PARTS, enabledParts } from '../../core/design-parts.js';
import type { Part } from '../../core/design-parts.js';
import type { DesignConfig } from '../../core/design-config.js';
import type { Notifier } from '../shared/ports.js';
import { Signal } from '../shared/signal.js';
import type { Preferences } from './ports.js';

export interface PreferencesDependencies {
  preferences: Pick<Preferences, 'setToolkitLanguage' | 'setToolkitAppearance' | 'toolbarPosition' | 'setToolbarPosition' | 'clearToolbarPlace'
    | 'toolbarCollapsed' | 'setToolbarCollapsed' | 'toolbarKeys' | 'setToolbarKeys' | 'hiddenParts' | 'setHiddenParts'>;
  notifier: Notifier;
}

export class PreferencesViewModel {
  /** the language or the parts changed: the screen is to be loaded again */
  readonly reload = new Signal<void>();
  /** the appearance changed: it is to be applied */
  readonly appearanceChanged = new Signal<void>();

  readonly #config: Pick<DesignConfig, 'features'>;
  readonly #dependencies: PreferencesDependencies;

  constructor(config: Pick<DesignConfig, 'features'>, dependencies: PreferencesDependencies) {
    this.#config = config;
    this.#dependencies = dependencies;
  }

  /** The parts of the project a person can hide, each shown or not. */
  parts(): { part: Part; shown: boolean }[] {
    // under this name: kept hidden parts that are no list fail with the same text as before (DT-132)
    const hiddenParts = () => this.#dependencies.preferences.hiddenParts();
    return enabledParts(this.#config).map((part) => ({ part, shown: !hiddenParts().includes(part) }));
  }

  /** The parts the project turns off. */
  offParts(): Part[] {
    const enabled = enabledParts(this.#config);
    return PARTS.filter((part) => !enabled.includes(part));
  }

  toolbarPosition(): string {
    return this.#dependencies.preferences.toolbarPosition() ?? 'bottom';
  }

  toolbarCollapsed(): boolean {
    return this.#dependencies.preferences.toolbarCollapsed();
  }

  toolbarKeys(): boolean {
    return this.#dependencies.preferences.toolbarKeys();
  }

  chooseLanguage(language: string): void {
    this.#dependencies.preferences.setToolkitLanguage(language);
    this.reload.emit();
  }

  chooseAppearance(appearance: string): void {
    this.#dependencies.preferences.setToolkitAppearance(appearance);
    this.appearanceChanged.emit();
    this.#saved();
  }

  /** The toolbar goes back to its place at the new position. */
  choosePosition(position: string): void {
    this.#dependencies.preferences.setToolbarPosition(position);
    this.#dependencies.preferences.clearToolbarPlace();
    this.#saved();
  }

  setCollapsed(collapsed: boolean): void {
    this.#dependencies.preferences.setToolbarCollapsed(collapsed);
    this.#saved();
  }

  setKeys(on: boolean): void {
    this.#dependencies.preferences.setToolbarKeys(on);
    this.#saved();
  }

  /** Shows or hides a part. False when it is not done: at least one part stays shown. */
  setPartShown(part: Part, shown: boolean): boolean {
    const hidden = new Set(this.#dependencies.preferences.hiddenParts());
    if (shown) hidden.delete(part);
    else hidden.add(part);
    if (enabledParts(this.#config).every((name) => hidden.has(name))) {
      this.#dependencies.notifier.say({ key: 'preferences.parts.last', tone: 'info' });
      return false;
    }
    this.#dependencies.preferences.setHiddenParts([...hidden]);
    this.reload.emit();
    return true;
  }

  #saved() {
    this.#dependencies.notifier.say({ key: 'preferences.saved', tone: 'info' });
  }
}
