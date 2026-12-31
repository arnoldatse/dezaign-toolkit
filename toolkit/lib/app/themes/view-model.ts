// The themes screen: the theme and the space shown, the values of its tokens, and its writes, one at a time, since the
// server rewrites the whole file. The fields, the preview frame and the markup are the view's.
import type { DesignConfig } from '../../core/design-config.js';
import { BASE_THEME, themeSheetPath } from '../../core/page-state.js';
import { slug } from '../../core/slug.js';
import { chainOf, pagePath, spaceOf, specPath } from '../../core/spaces.js';
import { ownTokens, shownValue, themeFile } from '../../core/theme-values.js';
import type { ReadToken, ReadTokenGroup } from '../../core/token-levels.js';
import type { ReadTokensUseCase } from '../design/use-cases.js';
import type { Preferences } from '../preferences/ports.js';
import type { Notifier } from '../shared/ports.js';
import type { ThemeAddress, ThemePage, ThemeQuestions } from './ports.js';
import type { CreateThemeUseCase, ReadThemeLevelsUseCase, SetApplicationThemeUseCase, SetThemeTokenUseCase } from './use-cases.js';

export interface ThemeItem {
  id: string;
  title: string;
}

export interface ThemeSpace {
  /** '' for the shared one, which is listed first */
  id: string;
  title: string;
  files: { spec?: boolean | undefined };
}

export interface ThemesContext {
  config: Pick<DesignConfig, 'themes' | 'theme' | 'pages'>;
  spaces: readonly ThemeSpace[];
  /** the title of the base theme, in the toolkit's language */
  baseTitle: string;
  /** what the address asks for */
  askedTheme: string | null;
  askedSpace: string | null;
  designLanguage: () => string;
}

export interface ThemesDependencies {
  tokens: Pick<ReadTokensUseCase, 'execute'>;
  levels: Pick<ReadThemeLevelsUseCase, 'execute'>;
  setToken: Pick<SetThemeTokenUseCase, 'execute'>;
  create: Pick<CreateThemeUseCase, 'execute'>;
  setApplication: Pick<SetApplicationThemeUseCase, 'execute'>;
  preferences: Pick<Preferences, 'previewTheme' | 'setPreviewTheme' | 'clearPreviewTheme'>;
  page: ThemePage;
  address: ThemeAddress;
  questions: ThemeQuestions;
  notifier: Notifier;
}

/** The file a new theme of this name gets, shown while it is typed. */
export const newThemeFile = (typed: string): string => themeSheetPath('', slug(typed) || '…');

export class ThemesViewModel {
  readonly themes: readonly ThemeItem[];
  /** the theme of the application */
  readonly official: string;
  /** the theme shown, one of `themes` */
  readonly current: string;
  /** the space shown, '' for the shared one */
  readonly space: string;

  readonly #context: ThemesContext;
  readonly #dependencies: ThemesDependencies;
  #groups: ReadTokenGroup[] = [];
  #own = new Map<string, string>();
  #mine = new Set<string>();
  /**
   * The value the file holds, as far as the screen knows, by token. It holds every token read: load() has finished before
   * any change, and the name changed is one of them (the `!` of #save).
   */
  #saved = new Map<string, string>();
  #writes: Promise<unknown> = Promise.resolve();

  constructor(context: ThemesContext, dependencies: ThemesDependencies) {
    this.#context = context;
    this.#dependencies = dependencies;
    this.themes = [{ id: BASE_THEME, title: context.baseTitle }, ...(context.config.themes ?? [])];
    this.official = context.config.theme ?? BASE_THEME;
    const asked = context.askedTheme ?? dependencies.preferences.previewTheme() ?? this.official;
    this.current = this.themes.some((theme) => theme.id === asked) ? asked : BASE_THEME;
    const space = context.askedSpace ?? '';
    this.space = context.spaces.some((item) => item.id === space) ? space : '';
  }

  get title(): string {
    // `!`: the theme shown is one of the list
    return this.themes.find((theme) => theme.id === this.current)!.title;
  }

  /** the file that a change writes */
  get file(): string {
    return themeFile(this.space, this.current);
  }

  /** what follows the theme in an address of the screen */
  get spaceQuery(): string {
    return this.space ? `&space=${encodeURIComponent(this.space)}` : '';
  }

  get groups(): readonly ReadTokenGroup[] {
    return this.#groups;
  }

  /** the values the theme's files give over the base ones */
  get own(): ReadonlyMap<string, string> {
    return this.#own;
  }

  /** the tokens this space gives its own value */
  get mine(): ReadonlySet<string> {
    return this.#mine;
  }

  /** Whether the theme shown is previewed everywhere in this browser. */
  get previewing(): boolean {
    return this.#dependencies.preferences.previewTheme() === this.current;
  }

  valueOf(token: Pick<ReadToken, 'name' | 'value'>): string {
    return shownValue(this.#own, token);
  }

  /** Reads the tokens of the space, then, for another theme than the base one, its files down the chain of the space. */
  async load(): Promise<void> {
    this.#groups = await this.#dependencies.tokens.execute(this.space);
    const levels = await this.#dependencies.levels.execute(this.space, this.current);
    const tokens = this.#groups.flatMap((group) => group.tokens);
    ({ own: this.#own, mine: this.#mine } = ownTokens(this.current, this.space, tokens, levels));
    // as a text field holds it, without line breaks; a name written twice keeps its last value (DT-129)
    this.#saved = new Map(tokens.map((token) => [token.name, this.valueOf(token).replace(/[\r\n]/g, '')]));
  }

  /** A value typed or picked: shown at once, then saved. A typed one is taken without the spaces around it. */
  change(name: string, value: string, picked: boolean): Promise<void> {
    const clean = picked ? value : value.trim();
    this.#dependencies.page.setField(name, clean);
    return this.#save(name, clean, false);
  }

  /** Removes the own value of the space: the inherited one shows again. */
  reset(name: string): Promise<void> {
    return this.#inTurn(async () => {
      const refusal = await this.#refusalOf(() => this.#dependencies.setToken.execute({ theme: this.current, name, value: '', space: this.space }));
      if (refusal !== null) return this.#sayFailed('themes.not-saved', refusal);
      this.#dependencies.address.reload();
    });
  }

  /** Previews the theme everywhere in this browser, or stops. */
  togglePreview(): void {
    const { preferences, page, notifier } = this.#dependencies;
    const on = (preferences.previewTheme() ?? this.official) !== this.current;
    if (on) preferences.setPreviewTheme(this.current);
    else preferences.clearPreviewTheme();
    page.showPreviewing(on);
    notifier.say({ key: on ? 'themes.preview-done' : 'themes.preview-off', params: { id: this.title }, tone: 'info' });
  }

  /** Makes the theme shown the application's, after a question. */
  async makeOfficial(): Promise<void> {
    if (!(await this.#dependencies.questions.confirmOfficial(this.title))) return;
    const refusal = await this.#inTurn(() => this.#refusalOf(() => this.#dependencies.setApplication.execute(this.current)));
    if (refusal !== null) return this.#sayFailed('themes.not-changed', refusal);
    this.#dependencies.preferences.clearPreviewTheme();
    this.#dependencies.address.open(`?theme=${this.current}${this.spaceQuery}`);
  }

  /** Makes a copy of the theme shown under the name asked, and shows it. */
  async createTheme(): Promise<void> {
    const name = await this.#dependencies.questions.askName(this.title);
    if (!name) return;
    const refusal = await this.#inTurn(() => this.#refusalOf(() => this.#dependencies.create.execute({ id: slug(name), title: name, from: this.current })));
    if (refusal !== null) return this.#sayFailed('themes.not-created', refusal);
    this.#dependencies.address.open(`?theme=${slug(name)}${this.spaceQuery}`);
  }

  /** The address of the screen for another space, '' for the shared one. */
  spaceAddress(href: string, space: string): string {
    const url = new URL(href);
    if (space) url.searchParams.set('space', space);
    else url.searchParams.delete('space');
    return url.href;
  }

  /** The search by name: whether a token stays shown. */
  matcher(typed: string): (name: string) => boolean {
    const query = typed.trim().toLowerCase();
    return (name) => name.includes(query);
  }

  /**
   * The pages that get this space's values, its own and those of the spaces under it (every page for the shared one), then
   * the spec: the space's own when it has one, else the shared one.
   */
  previewPages(): { pages: { path: string; label: string }[]; spec: string } {
    const pages = this.#context.config.pages.filter((page) => chainOf(spaceOf(page)).includes(this.space));
    return {
      // `!`: a page of a valid design has a title (not checked here)
      pages: pages.map((page) => ({ path: pagePath(page), label: spaceOf(page) ? `${page.title} · ${spaceOf(page)}` : page.title! })),
      spec: specPath(this.#context.spaces.find((item) => item.id === this.space)?.files.spec ? this.space : ''),
    };
  }

  /** The address of a page in the theme shown, without the toolbar. */
  previewAddress(path: string, origin: string): string {
    const url = new URL(path, origin);
    url.searchParams.set('theme', this.current);
    url.searchParams.set('lang', this.#context.designLanguage());
    url.searchParams.set('toolbar', 'none');
    return url.pathname + url.search;
  }

  // one write at a time; a failed one does not hold up the next
  #inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
    const turn = this.#writes.then(work);
    this.#writes = turn.catch(() => {});
    return turn;
  }

  // null when the server accepted the write, else why not: its text, or why it could not be reached
  async #refusalOf(write: () => Promise<void>): Promise<string | null> {
    try {
      await write();
      return null;
    } catch (error) {
      return (error as Error).message;
    }
  }

  #sayFailed(key: string, error: string) {
    this.#dependencies.notifier.say({ key, params: { error }, tone: 'danger' });
  }

  // a change shows at once in the preview, and is saved into the theme's file; Undo puts the old value back
  #save(name: string, value: string, isUndo: boolean): Promise<void> {
    const { page } = this.#dependencies;
    page.preview(name, value);
    return this.#inTurn(async () => {
      const refusal = await this.#refusalOf(() => this.#dependencies.setToken.execute({ theme: this.current, name, value, space: this.space }));
      if (refusal !== null) {
        // a refused Undo: the field goes back to what the file holds
        if (isUndo && page.shows(name, value)) {
          page.setField(name, this.#saved.get(name)!);
          page.preview(name, this.#saved.get(name)!);
        }
        return this.#sayFailed('themes.not-saved', refusal);
      }
      // what Undo of this change puts back: the value saved until now, never one that was refused
      const before = this.#saved.get(name)!;
      this.#saved.set(name, value);
      // again: a page loaded meanwhile may have read the file as it was
      if (page.shows(name, value)) page.preview(name, value);
      page.resolve();
      if (this.space) page.markOwn(name);
      // the shared space takes no empty value: there is nothing Undo could write
      const canUndo = !isUndo && (before !== '' || this.space !== '');
      this.#dependencies.notifier.say({
        key: 'themes.saved',
        params: { name, file: this.file },
        action: canUndo ? { key: 'common.undo', run: () => {
          page.setField(name, before);
          return this.#save(name, before, true);
        } } : undefined,
      });
    });
  }
}
