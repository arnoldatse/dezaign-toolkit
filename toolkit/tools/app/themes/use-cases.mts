// The use cases of the themes of the design (the themes page /themes/, through serve.mts).
// The base theme is tokens/tokens.css. Another theme is tokens/themes/<id>.css: ":root[data-theme='<id>'] { --token: value; … }",
// a copy of the token values it was made from, edited freely. design.json lists the themes ("themes": [{ id, title }]) and
// names the theme of the application ("theme": "<id>", "base" when absent): the one a development session implements.
// A space (lib/core/spaces.ts) gives its own values to tokens of the chain above it, and adds tokens: its tokens/tokens.css
// (":root { … }") and tokens/themes/<id>.css (":root[data-theme='<id>'] { … }"), made at its first value.
// The rules are in core/themes.mts; the files are reached through the DesignFiles port.
import * as core from '../../core/themes.mjs';
import { chainOf } from '../../../lib/core/spaces.js';
import { checkedSpaceId } from '../../core/spaces-config.mjs';
import { LAYOUT, UI_LAYOUT, uiPath } from '../../core/layout.mjs';
import { exists, parentOf, readDesign, readDesignToEdit, readExistingToEdit, writeJson } from '../shared/files.mjs';

import type { CreatedTheme } from '../../core/themes.mjs';
import type { DesignFiles, FilesPorts } from '../ports.mjs';

/** A token asked, in a theme and, when given, in a space. */
export interface SetTokenInput {
  theme?: string;
  name: string;
  value: unknown;
  space?: string;
}

export interface SetTokenResult {
  theme: string;
  name: string;
  value: string;
  space?: string;
}

export interface CreateThemeInput {
  id: string;
  title?: unknown;
  from?: string;
}

export type { CreatedTheme };

export interface SetApplicationThemeInput {
  id: string;
}

export interface ApplicationTheme {
  theme: string;
}

const CONFIG = LAYOUT.designFile;

const fileOf = (theme: string, space = '') => uiPath(space, theme === core.BASE_THEME ? UI_LAYOUT.tokensFile : `${UI_LAYOUT.themes}/${theme}.css`);

/** Sets a token of a theme; in a space, an empty value removes the space's own value (the inherited one shows again). */
export class SetThemeTokenUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ theme = core.BASE_THEME, name, value, space = '' }: SetTokenInput): Promise<SetTokenResult> {
    core.checkName(name);
    if (space) return this.#setSpaceToken({ theme, name, value, space: checkedSpaceId(space) });
    const clean = core.checkValue(value);
    const config = await readDesign(this.files);
    core.knownTheme(config, theme);
    const file = fileOf(theme);
    const text = await readExistingToEdit(this.files, file);
    await this.files.write(file, core.setSharedToken({ path: file, theme, text }, name, value));
    return { theme, name, value: clean };
  }

  async #setSpaceToken({ theme, name, value, space }: Required<SetTokenInput>) {
    const config = await readDesign(this.files);
    core.knownTheme(config, theme);
    core.checkListedSpace(config, space);
    const clean = core.checkValue(value, true);
    // a token of the chain (the shared tokens or a space above): a space gives it its own value
    const chain = await Promise.all(
      chainOf(space).map(async (level) => {
        const path = fileOf(core.BASE_THEME, level);
        return { path, theme: core.BASE_THEME, text: (await this.files.read(path)) ?? '' };
      }),
    );
    core.checkTokenInChain(chain, name, space);
    const file = fileOf(theme, space);
    const existing = await this.files.readToEdit(file);
    // removing from a stylesheet that is not there: no folder nor file to make
    if (existing === null && !clean) return { theme, name, value: clean, space };
    const text = existing ?? core.newSpaceSheet(space, theme);
    await this.files.makeFolder(parentOf(file));
    await this.files.write(file, core.setSpaceToken({ path: file, theme, text }, name, clean));
    return { theme, name, value: clean, space };
  }
}

/** A new theme: a copy of every token value of the base, with the values of `from` when it is another theme. */
export class CreateThemeUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ id, title, from = core.BASE_THEME }: CreateThemeInput): Promise<CreatedTheme> {
    core.checkThemeId(id);
    const config = await readDesignToEdit(this.files);
    core.checkNewTheme(config, id);
    core.knownTheme(config, from);
    const file = fileOf(id);
    if (await exists(this.files, file)) throw core.themeFileExistsError(id, file);
    const base = await this.#sheet(core.BASE_THEME);
    const source = from === core.BASE_THEME ? base : await this.#sheet(from);
    // made before the folder: a stylesheet that is refused leaves nothing behind
    const sheet = core.newThemeSheet(id, title, base, source);
    await this.files.makeFolder(uiPath(UI_LAYOUT.themes));
    try {
      await this.files.write(file, sheet);
      const theme = core.addTheme(config, id, title);
      await writeJson(this.files, CONFIG, config);
      return theme;
    } catch (error) {
      await this.#discard(file);
      throw error;
    }
  }

  // Removes the stylesheet of a theme that could not be listed, so that the next try is not refused. Only what is there now (a
  // broken link of the user's, which the write refused, is nothing there and stays). A failure here must not hide the error of
  // the write, which the caller throws: the next try then says what to do (theme-file-exists).
  async #discard(file: string) {
    try {
      if (await exists(this.files, file)) await this.files.removeFile(file);
    } catch {
      // nothing more to do: see above
    }
  }

  async #sheet(theme: string) {
    const path = fileOf(theme);
    return { path, theme, text: await readExistingToEdit(this.files, path) };
  }
}

/** The theme of the application: the one a development session implements. */
export class SetApplicationThemeUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ id }: SetApplicationThemeInput): Promise<ApplicationTheme> {
    const config = await readDesignToEdit(this.files);
    core.knownTheme(config, id);
    config.theme = id;
    await writeJson(this.files, CONFIG, config);
    return { theme: id };
  }
}
