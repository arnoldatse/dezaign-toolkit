// The use cases of the themes of the design (the themes page /themes/, through serve.mjs).
// The base theme is tokens/tokens.css. Another theme is tokens/themes/<id>.css: ":root[data-theme='<id>'] { --token: value; … }",
// a copy of the token values it was made from, edited freely. design.json lists the themes ("themes": [{ id, title }]) and
// names the theme of the application ("theme": "<id>", "base" when absent): the one a development session implements.
// A space (lib/core/spaces.js) gives its own values to tokens of the chain above it, and adds tokens: its tokens/tokens.css
// (":root { … }") and tokens/themes/<id>.css (":root[data-theme='<id>'] { … }"), made at its first value.
// The rules are in core/themes.mjs; the files are reached through the DesignFiles port.
//
// Behavior of 0.1.x kept as it is (known bug, pinned by tests/e2e/http-api.test.mjs): a stylesheet's path is 'ui' + the space's
// folder + 'tokens/…' with no separator ("uitokens/tokens.css", "uiclient/tokens/…").
import * as core from '../../core/themes.mjs';
import { chainOf, dirOf } from '../../../lib/core/spaces.js';
import { checkedSpaceId } from '../../core/spaces-config.mjs';
import { readExisting } from '../shared/files.mjs';

const UI = 'ui'; // the UI design's own files
const CONFIG = 'design.json';

const fileOf = (theme, space = '') => (theme === 'base' ? `${UI}${dirOf(space)}tokens/tokens.css` : `${UI}${dirOf(space)}tokens/themes/${theme}.css`);
const folderOf = (path) => path.slice(0, path.lastIndexOf('/'));
const readConfig = async (files) => JSON.parse(await readExisting(files, CONFIG));

/** Writes design.json, keeping its line endings. */
async function writeConfig(files, config) {
  const text = await readExisting(files, CONFIG);
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  await files.write(CONFIG, `${JSON.stringify(config, null, 2).replace(/\n/g, newline)}${newline}`);
}

/** Sets a token of a theme; in a space, an empty value removes the space's own value (the inherited one shows again). */
export class SetThemeTokenUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /**
   * @param {{ theme?: string, name: string, value: unknown, space?: string }} input
   * @returns {Promise<{ theme: string, name: string, value: string, space?: string }>}
   */
  async execute({ theme = 'base', name, value, space = '' }) {
    core.checkName(name);
    if (space) return this.#setSpaceToken({ theme, name, value, space: checkedSpaceId(space) });
    const clean = core.checkValue(value);
    const config = await readConfig(this.files);
    core.knownTheme(config, theme);
    const file = fileOf(theme);
    const text = await readExisting(this.files, file);
    await this.files.write(file, core.setSharedToken(text, theme, name, value));
    return { theme, name, value: clean };
  }

  async #setSpaceToken({ theme, name, value, space }) {
    const config = await readConfig(this.files);
    core.knownTheme(config, theme);
    core.checkListedSpace(config, space);
    const clean = core.checkValue(value, true);
    // a token of the chain (the shared tokens or a space above): a space gives it its own value
    const chain = await Promise.all(chainOf(space).map(async (level) => (await this.files.read(fileOf('base', level))) ?? ''));
    core.checkTokenInChain(chain, name, space);
    const file = fileOf(theme, space);
    const text = (await this.files.read(file)) ?? core.newSpaceSheet(space, theme);
    await this.files.makeFolder(folderOf(file));
    await this.files.write(file, core.setSpaceToken(text, name, clean));
    return { theme, name, value: clean, space };
  }
}

/** A new theme: a copy of every token value of the base, with the values of `from` when it is another theme. */
export class CreateThemeUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ id: string, title?: string, from?: string }} input @returns {Promise<{ id: string, title: string }>} */
  async execute({ id, title, from = 'base' }) {
    core.checkThemeId(id);
    const config = await readConfig(this.files);
    core.checkNewTheme(config, id);
    core.knownTheme(config, from);
    const baseText = await readExisting(this.files, fileOf('base'));
    const sourceText = from === 'base' ? '' : await readExisting(this.files, fileOf(from));
    await this.files.makeFolder(`${UI}tokens/themes`);
    await this.files.write(fileOf(id), core.newThemeSheet(id, title, from, baseText, sourceText));
    config.themes = [...(config.themes ?? []), { id, title: String(title || id).slice(0, 60) }];
    await writeConfig(this.files, config);
    return { id, title: title || id };
  }
}

/** The theme of the application: the one a development session implements. */
export class SetApplicationThemeUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ id: string }} input @returns {Promise<{ theme: string }>} */
  async execute({ id }) {
    const config = await readConfig(this.files);
    core.knownTheme(config, id);
    config.theme = id;
    await writeConfig(this.files, config);
    return { theme: id };
  }
}
