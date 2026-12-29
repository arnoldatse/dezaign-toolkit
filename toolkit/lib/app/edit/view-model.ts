// The Edit mode: the changes of styles and texts not saved yet, their save and undo, and what the inspector shows of them.
// It holds texts only: the live rules of the stylesheets stay in the view, which follows the `styled` signal.
// The `!`: a text is changed only in a field drawn for a key that was read, with its forms.
import { spaceOf, spaceOfPath } from '../../core/spaces.js';
import { isSharedText, overridesOf, ownFolderOf, spreads, targetFile } from '../../core/style-target.js';
import type { ReadDesignConfigUseCase, ReadTokensUseCase } from '../design/use-cases.js';
import type { TabMemory } from '../preferences/ports.js';
import { RefusedError, UnreachableError } from '../shared/errors.js';
import type { Notifier } from '../shared/ports.js';
import { Signal } from '../shared/signal.js';
import type { EditQuestions, StyleChange, TextChange, TextReading } from './ports.js';
import type { ReadTextUseCase, SetStyleUseCase, SetTextUseCase } from './use-cases.js';

/** The groups of the inspector open when the tab keeps none. */
const FIRST_GROUPS = ['texts', 'layout', 'spacing', 'fill'];

export interface EditContext {
  /** the path of the page */
  path: string;
  /** the language the page shows */
  language: string;
}

export interface EditDependencies {
  readTokens: Pick<ReadTokensUseCase, 'execute'>;
  readConfig: Pick<ReadDesignConfigUseCase, 'execute'>;
  setStyle: Pick<SetStyleUseCase, 'execute'>;
  readText: Pick<ReadTextUseCase, 'execute'>;
  setText: Pick<SetTextUseCase, 'execute'>;
  tab: Pick<TabMemory, 'editGroups' | 'setEditGroups'>;
  questions: EditQuestions;
  notifier: Notifier;
}

/** The class changed and the stylesheet its changes go to. */
export interface StyleTarget {
  file: string;
  cls: string;
}

/** What a rule is to declare from now on; '' removes the declaration. */
export interface StyledProperty {
  /** `file|selector|property`, which names the rule in the view */
  id: string;
  property: string;
  value: string;
}

/** What the page is to show of a text; null leaves what it shows. */
export interface ShownText {
  lang: string;
  key: string;
  value: string | null;
}

/** What was read of a key, or why it was not. */
export type TextEntry = TextReading | { error: string } | { unreachable: true };

const styleId = (file: string, selector: string, property: string) => `${file}|${selector}|${property}`;
const idOf = ({ file, selector, property }: StyleChange) => styleId(file, selector, property);

export class EditViewModel {
  /** the mode was entered or left (`editing` says which) */
  readonly shown = new Signal<void>();
  /** the changes or what was read changed: the panels and the count are to be drawn again */
  readonly changed = new Signal<void>();
  /** a rule is to declare a value */
  readonly styled = new Signal<StyledProperty>();
  /** a text was typed in the field `id` ("lang|key"): its mark, its preview and the count follow */
  readonly typed = new Signal<ShownText & { id: string }>();
  /** a text is to be shown in the page again, after Discard or Undo */
  readonly texted = new Signal<ShownText>();
  /** what was read was dropped: the texts of the selected element are to be asked again */
  readonly reread = new Signal<void>();
  /** the filter of the properties changed */
  readonly filtered = new Signal<void>();

  readonly #context: EditContext;
  readonly #dependencies: EditDependencies;
  readonly #space: string;
  readonly #ownFolder: string;
  readonly #openGroups: Set<string>;
  readonly #styles = new Map<string, StyleChange>(); // by "file|selector|property"
  readonly #texts = new Map<string, TextChange>(); // by "lang|key"
  readonly #read = new Map<string, TextEntry>(); // by base key
  #tokens: string[] | null = null;
  #componentIds = new Set<string>();
  #componentSpaces = new Map<string, string>(); // component id -> its space
  #editing = false;
  #wanted = false;
  #query = '';

  constructor(context: EditContext, dependencies: EditDependencies) {
    this.#context = context;
    this.#dependencies = dependencies;
    this.#space = spaceOfPath(context.path) ?? '';
    // the files of this page (or of this component's demo): a key used elsewhere is shared
    this.#ownFolder = ownFolderOf(context.path);
    this.#openGroups = dependencies.tab.editGroups() ?? new Set(FIRST_GROUPS);
  }

  /** The language the page showed when the mode was loaded. */
  get language(): string {
    return this.#context.language;
  }

  get editing(): boolean {
    return this.#editing;
  }

  /** The names of the tokens the page sees, [] before the mode was entered. */
  get tokens(): readonly string[] {
    return this.#tokens ?? [];
  }

  isComponent(id: string): boolean {
    return this.#componentIds.has(id);
  }

  /**
   * Enters or leaves the mode; the first entry reads the tokens and the design. An entry made while the design is still
   * read sees the tokens and is made without the components (DT-168).
   */
  async setEditing(on: boolean): Promise<void> {
    this.#wanted = on;
    if (on && !this.#tokens) {
      this.#tokens = (await this.#dependencies.readTokens.execute(this.#space)).flatMap((group) => group.tokens.map((token) => token.name));
      const config = await this.#dependencies.readConfig.execute();
      this.#componentIds = new Set(config.components.map((component) => component.id));
      this.#componentSpaces = new Map(config.components.map((component) => [component.id, spaceOf(component)]));
    }
    if (this.#wanted !== on) return; // another mode was picked while the tokens loaded
    this.#editing = on;
    this.shown.emit();
  }

  /** Where a change of a class goes, and the stylesheets of the page that may override it. */
  targetOf(cls: string, rules: readonly { file: string }[], owner: string | null): { file: string; overrides: string[] } {
    const file = targetFile({ cls, page: this.#context.path, space: this.#space, componentIds: this.#componentIds, componentSpaces: this.#componentSpaces, rules, owner });
    return { file, overrides: overridesOf(file, rules) };
  }

  get unsaved(): number {
    return this.#styles.size + this.#texts.size;
  }

  get hasStyleChanges(): boolean {
    return this.#styles.size > 0;
  }

  /** A property of the class has a change not saved. */
  isChanged({ file, cls }: StyleTarget, property: string): boolean {
    return this.#styles.has(styleId(file, `.${cls}`, property));
  }

  /** A change waiting for Save; `declared` is what the rule declares now. */
  applyStyle({ file, cls }: StyleTarget, property: string, value: string, declared: string): void {
    const selector = `.${cls}`;
    const id = styleId(file, selector, property);
    const before = this.#styles.get(id)?.before ?? declared;
    if (value === before) this.#styles.delete(id);
    else this.#styles.set(id, { file, selector, property, value, before });
    this.styled.emit({ id, property, value });
    this.changed.emit();
  }

  /** The stylesheet of the class is not on the page: its change cannot be shown. */
  refuseMissingSheet(file: string | undefined): void {
    this.#dependencies.notifier.say({ key: 'edit.no-sheet', params: { file: file ?? '?' }, tone: 'danger' });
  }

  /** Takes back the change of the property changed last for the first time. */
  undoLast(): void {
    const last = [...this.#styles].at(-1);
    if (!last) return;
    const [id, change] = last;
    this.styled.emit({ id, property: change.property, value: change.before });
    this.#styles.delete(id);
    this.changed.emit();
  }

  discard(): void {
    for (const change of this.#styles.values()) this.styled.emit({ id: idOf(change), property: change.property, value: change.before });
    this.#styles.clear();
    this.#texts.forEach((change) => this.texted.emit({ lang: change.lang, key: change.key, value: change.before }));
    this.#texts.clear();
    this.changed.emit();
  }

  /**
   * Writes the styles then the texts, asking first when a change spreads beyond the page; the notice gives Retry or Undo.
   * A change made while the writes are on their way is dropped with them, not written (DT-166).
   */
  async save(): Promise<void> {
    const styles = [...this.#styles.values()];
    const texts = [...this.#texts.values()];
    if (!styles.length && !texts.length) return;
    const spreading = styles.filter((change) => spreads(change.file));
    const shared = texts.filter((change) => change.shared);
    if ((spreading.length || shared.length) && !(await this.#dependencies.questions.confirmSpread(spreading, shared))) return;
    try {
      await this.#writeStyles(styles, 'value');
      await this.#writeTexts(texts, 'value');
    } catch (error) {
      return this.#notSaved(error, { key: 'common.retry', run: () => this.save() });
    }
    this.#styles.clear();
    this.#texts.clear();
    this.#drawAgain();
    const files = [...new Set([...styles.map((change) => change.file), ...texts.map((change) => `i18n/${change.lang}`)])].join(', ');
    const count = styles.length + texts.length;
    this.#dependencies.notifier.say({
      key: count === 1 ? 'edit.saved.one' : 'edit.saved.other',
      params: { n: count, files },
      action: { key: 'common.undo', run: () => this.#undoSave(styles, texts, files) },
    });
  }

  /** Reads the keys not read yet. A key whose answer cannot be read rejects, and nothing is drawn again. */
  async loadTexts(keys: readonly string[]): Promise<void> {
    const missing = keys.filter((key) => !this.#read.has(key));
    if (!missing.length) return;
    await Promise.all(missing.map(async (key) => {
      this.#read.set(key, await this.#readEntry(key));
    }));
    this.changed.emit();
  }

  textEntry(key: string): TextEntry | undefined {
    return this.#read.get(key);
  }

  isShared(uses: readonly string[]): boolean {
    return isSharedText(uses, this.#ownFolder);
  }

  /** The languages a text is edited in, the one the page shows first. */
  languagesOf({ languages }: Pick<TextReading, 'languages'>): string[] {
    const shown = this.#context.language;
    return [shown, ...languages.filter((lang) => lang !== shown)].filter((lang) => languages.includes(lang));
  }

  hasTextChange(id: string): boolean {
    return this.#texts.has(id);
  }

  /** A change waits for this key or one of its plural forms. */
  isKeyChanged(key: string): boolean {
    return [...this.#texts.values()].some((change) => change.key === key || change.key.startsWith(`${key}.`));
  }

  /** What the field "lang|form" holds. */
  textValue(info: TextReading, form: string, lang: string): string {
    return this.#texts.get(`${lang}|${form}`)?.value ?? info.values[form]![lang] ?? '';
  }

  isMissing(info: TextReading, form: string, lang: string): boolean {
    return info.values[form]![lang] === null && !this.#texts.has(`${lang}|${form}`);
  }

  /** What was typed for a form of the key `base`: the change waits for Save. */
  typeText(base: string, lang: string, form: string, value: string): void {
    const info = this.#read.get(base) as TextReading; // a field is drawn only for a key that was read
    const before = info.values[form]![lang] as string | null;
    const id = `${lang}|${form}`;
    if (value === (before ?? '')) this.#texts.delete(id);
    else this.#texts.set(id, { lang, key: form, value, before, shared: this.isShared(info.uses), uses: info.uses });
    this.typed.emit({ id, lang, key: form, value: value || before || '' });
  }

  isGroupOpen(group: string): boolean {
    return this.#openGroups.has(group);
  }

  /** The groups left open are kept for the tab. */
  setGroupOpen(group: string, open: boolean): void {
    if (open) this.#openGroups.add(group);
    else this.#openGroups.delete(group);
    this.#dependencies.tab.setEditGroups(this.#openGroups);
  }

  get query(): string {
    return this.#query;
  }

  filter(typed: string): void {
    this.#query = typed.trim().toLowerCase();
    this.filtered.emit();
  }

  /** The filter leaves this property out. */
  hides(property: string): boolean {
    return this.#query !== '' && !property.includes(this.#query);
  }

  async #readEntry(key: string): Promise<TextEntry> {
    try {
      return await this.#dependencies.readText.execute(key, this.#space);
    } catch (error) {
      if (error instanceof RefusedError) return { error: error.message };
      if (error instanceof UnreachableError) return { unreachable: true };
      throw error;
    }
  }

  async #writeStyles(changes: readonly StyleChange[], field: 'value' | 'before') {
    for (const change of changes) {
      await this.#dependencies.setStyle.execute({ file: change.file, selector: change.selector, property: change.property, value: change[field] });
    }
  }

  async #writeTexts(changes: readonly TextChange[], field: 'value' | 'before') {
    for (const change of changes) {
      try {
        // `as`: Undo leaves out the texts that had no value before
        await this.#dependencies.setText.execute({ lang: change.lang, key: change.key, value: change[field] as string, space: this.#space });
      } catch (error) {
        // a refusal names the text; a server out of reach does not
        if (error instanceof RefusedError) throw new RefusedError(`${change.key} (${change.lang}): ${error.message}`, { cause: error });
        throw error;
      }
    }
  }

  async #undoSave(styles: readonly StyleChange[], texts: readonly TextChange[], files: string) {
    try {
      await this.#writeStyles(styles, 'before');
      await this.#writeTexts(texts.filter((change) => change.before !== null), 'before');
    } catch (error) {
      return this.#notSaved(error);
    }
    styles.forEach((change) => this.styled.emit({ id: idOf(change), property: change.property, value: change.before }));
    texts.forEach((change) => this.texted.emit({ lang: change.lang, key: change.key, value: change.before }));
    this.#drawAgain();
    this.#dependencies.notifier.say({ key: 'edit.undone', params: { files }, tone: 'info' });
  }

  // the files hold other texts now: what was read is dropped, the panels drawn, then the texts asked again
  #drawAgain() {
    this.#read.clear();
    this.changed.emit();
    this.reread.emit();
  }

  #notSaved(error: unknown, action?: { key: string; run: () => unknown }) {
    this.#dependencies.notifier.say({ key: 'edit.not-saved', params: { error: (error as Error).message }, tone: 'danger', action });
  }
}
