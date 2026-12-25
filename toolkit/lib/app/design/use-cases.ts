// What the screens read of the design before they draw.
import { itemsOf, specsOf } from '../../core/design-items.js';
import { homeRedirect } from '../../core/design-parts.js';
import { chainOf, spacesOf } from '../../core/spaces.js';
import { mergeTokenLevels } from '../../core/token-levels.js';
import type { ReadTokenGroup } from '../../core/token-levels.js';
import { parseTokens } from '../../core/tokens.js';
import type { DesignConfig } from '../../core/design-config.js';
import type { Preferences } from '../preferences/ports.js';
import type { DesignSession, DesignSource, Navigation, ShellSpace } from './ports.js';

export interface LoadDesignSessionInput {
  /** the path of the current page */
  path: string;
  /** the title of the shared space, and the one of the spec of each space, in the toolkit's language */
  sharedTitle: string;
  specTitle: (space: ShellSpace) => string;
}

export class LoadDesignSessionUseCase {
  readonly #source: DesignSource;
  readonly #preferences: Pick<Preferences, 'hiddenParts'>;
  readonly #navigation: Navigation;

  constructor(source: DesignSource, preferences: Pick<Preferences, 'hiddenParts'>, navigation: Navigation) {
    this.#source = source;
    this.#preferences = preferences;
    this.#navigation = navigation;
  }

  /** Reads the design, then the comments, then the spaces; on the home page it may also send the person to another screen. */
  async execute({ path, sharedTitle, specTitle }: LoadDesignSessionInput): Promise<DesignSession> {
    const config = await this.#source.readConfig();
    // asked at each question, and only for the home page, under this name: kept hidden parts that are no list fail there with
    // the same text as before, `hiddenParts(...).includes is not a function` (DT-132)
    const hiddenParts = () => this.#preferences.hiddenParts();
    const hidden = { includes: (part: string) => hiddenParts().includes(part) };
    const home = homeRedirect(config, hidden, path);
    // the reads go on: the page is only left once the browser gets there
    if (home !== null) this.#navigation.replace(home);
    const comments = await this.#source.readComments();
    const described = await this.#source.readSpaces();
    const spaces: ShellSpace[] = spacesOf(config, sharedTitle).map((space) => ({ ...space, files: described.find((item) => item.id === space.id)?.files ?? {} }));
    return { config, comments, spaces, items: itemsOf(config), specs: specsOf(spaces, specTitle) };
  }
}

/** design.json as it is served, for a page that reads it without a session. */
export class ReadDesignConfigUseCase {
  readonly #source: DesignSource;

  constructor(source: DesignSource) {
    this.#source = source;
  }

  execute(): Promise<DesignConfig> {
    return this.#source.readConfig();
  }
}

export class ReadTokensUseCase {
  readonly #source: DesignSource;

  constructor(source: DesignSource) {
    this.#source = source;
  }

  /** The tokens a space sees ('' for the shared one): those of every level of its chain that has some. */
  async execute(space: string): Promise<ReadTokenGroup[]> {
    const levels = [{ space: '', groups: parseTokens(await this.#source.readTokenSheet('')) }];
    if (!space) return mergeTokenLevels(levels);
    const described = await this.#source.readSpaces();
    for (const level of chainOf(space).slice(1)) {
      if (!described.find((item) => item.id === level)?.files.tokens) continue;
      levels.push({ space: level, groups: parseTokens(await this.#source.readTokenSheet(level)) });
    }
    return mergeTokenLevels(levels);
  }
}
