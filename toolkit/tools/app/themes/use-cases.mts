// The use cases of the themes of the design (the themes page /themes/, through serve.mts).
// The base theme is tokens/tokens.css. Another theme is tokens/themes/<id>.css: ":root[data-theme='<id>'] { --token: value; … }",
// a copy of the token values it was made from, edited freely. design.json lists the themes ("themes": [{ id, title }]) and
// names the theme of the application ("theme": "<id>", "base" when absent): the one a development session implements.
// A space (lib/core/spaces.ts) gives its own values to tokens of the chain above it, and adds tokens: its tokens/tokens.css
// (":root { … }") and tokens/themes/<id>.css (":root[data-theme='<id>'] { … }"), made at its first value.
// The rules are in core/themes.mts; the files are reached through the DesignFiles port.
//
// Behavior of 0.1.x kept as it is (known bug, pinned by tests/e2e/http-api.test.mjs): a stylesheet's path is 'ui' + the space's
// folder + 'tokens/…' with no separator ("uitokens/tokens.css", "uiclient/tokens/…").
import * as core from '../../core/themes.mjs';
import { chainOf, dirOf } from '../../../lib/core/spaces.js';
import { checkedSpaceId } from '../../core/spaces-config.mjs';
import { LAYOUT } from '../../core/layout.mjs';
import { parentOf, readDesign, readExisting, writeJson } from '../shared/files.mjs';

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

const UI = LAYOUT.ui; // the UI design's own files
const CONFIG = LAYOUT.designFile;

const fileOf = (theme: string, space = '') => (theme === 'base' ? `${UI}${dirOf(space)}tokens/tokens.css` : `${UI}${dirOf(space)}tokens/themes/${theme}.css`);

/** Sets a token of a theme; in a space, an empty value removes the space's own value (the inherited one shows again). */
export class SetThemeTokenUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ theme = 'base', name, value, space = '' }: SetTokenInput): Promise<SetTokenResult> {
    core.checkName(name);
    if (space) return this.#setSpaceToken({ theme, name, value, space: checkedSpaceId(space) });
    const clean = core.checkValue(value);
    const config = await readDesign(this.files);
    core.knownTheme(config, theme);
    const file = fileOf(theme);
    const text = await readExisting(this.files, file);
    await this.files.write(file, core.setSharedToken(text, theme, name, value));
    return { theme, name, value: clean };
  }

  async #setSpaceToken({ theme, name, value, space }: Required<SetTokenInput>) {
    const config = await readDesign(this.files);
    core.knownTheme(config, theme);
    core.checkListedSpace(config, space);
    const clean = core.checkValue(value, true);
    // a token of the chain (the shared tokens or a space above): a space gives it its own value
    const chain = await Promise.all(chainOf(space).map(async (level) => (await this.files.read(fileOf('base', level))) ?? ''));
    core.checkTokenInChain(chain, name, space);
    const file = fileOf(theme, space);
    const text = (await this.files.read(file)) ?? core.newSpaceSheet(space, theme);
    await this.files.makeFolder(parentOf(file));
    await this.files.write(file, core.setSpaceToken(text, name, clean));
    return { theme, name, value: clean, space };
  }
}

/** A new theme: a copy of every token value of the base, with the values of `from` when it is another theme. */
export class CreateThemeUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ id, title, from = 'base' }: CreateThemeInput): Promise<CreatedTheme> {
    core.checkThemeId(id);
    const config = await readDesign(this.files);
    core.checkNewTheme(config, id);
    core.knownTheme(config, from);
    const baseText = await readExisting(this.files, fileOf('base'));
    const sourceText = from === 'base' ? '' : await readExisting(this.files, fileOf(from));
    await this.files.makeFolder(`${UI}tokens/themes`);
    await this.files.write(fileOf(id), core.newThemeSheet(id, title, from, baseText, sourceText));
    const theme = core.addTheme(config, id, title);
    await writeJson(this.files, CONFIG, config);
    return theme;
  }
}

/** The theme of the application: the one a development session implements. */
export class SetApplicationThemeUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ id }: SetApplicationThemeInput): Promise<ApplicationTheme> {
    const config = await readDesign(this.files);
    core.knownTheme(config, id);
    config.theme = id;
    await writeJson(this.files, CONFIG, config);
    return { theme: id };
  }
}
