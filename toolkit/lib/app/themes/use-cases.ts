// What the person does with the themes.
import { BASE_THEME } from '../../core/page-state.js';
import { chainOf } from '../../core/spaces.js';
import { parseTokens } from '../../core/tokens.js';
import type { NewTheme, ThemeRepository, TokenValue } from './ports.js';

/** The values a theme's file gives at one level of a chain of spaces. */
export interface ThemeLevel {
  space: string;
  values: Map<string, string>;
}

/** The theme's files down the chain of a space, the shared one first; none for the base theme, which reads nothing. */
export class ReadThemeLevelsUseCase {
  readonly #themes: ThemeRepository;

  constructor(themes: ThemeRepository) {
    this.#themes = themes;
  }

  async execute(space: string, theme: string): Promise<ThemeLevel[]> {
    const levels: ThemeLevel[] = [];
    if (theme === BASE_THEME) return levels;
    for (const level of chainOf(space)) {
      const tokens = parseTokens(await this.#themes.readSheet(level, theme)).flatMap((group) => group.tokens);
      levels.push({ space: level, values: new Map(tokens.map((token) => [token.name, token.value])) });
    }
    return levels;
  }
}

export class SetThemeTokenUseCase {
  readonly #themes: ThemeRepository;

  constructor(themes: ThemeRepository) {
    this.#themes = themes;
  }

  execute(token: TokenValue): Promise<void> {
    return this.#themes.setToken(token);
  }
}

export class CreateThemeUseCase {
  readonly #themes: ThemeRepository;

  constructor(themes: ThemeRepository) {
    this.#themes = themes;
  }

  execute(theme: NewTheme): Promise<void> {
    return this.#themes.create(theme);
  }
}

export class SetApplicationThemeUseCase {
  readonly #themes: ThemeRepository;

  constructor(themes: ThemeRepository) {
    this.#themes = themes;
  }

  execute(id: string): Promise<void> {
    return this.#themes.setApplication(id);
  }
}
