// The themes of the design: their stylesheets as they are served, and their writes through /__themes.
import type { CreateThemeInput, SetApplicationThemeInput, SetTokenInput } from '../../../tools/app/themes/use-cases.mjs';
import type { NewTheme, ThemeRepository, TokenValue } from '../../app/themes/ports.js';
import { themeSheetPath } from '../../core/page-state.js';
import { dirOf } from '../../core/spaces.js';
import type { HttpClient } from './http-client.js';

const THEMES_URL = '/__themes';

export class HttpThemeRepository implements ThemeRepository {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  readSheet(space: string, theme: string): Promise<string> {
    return this.#http.readTextOr(`/${themeSheetPath(dirOf(space), theme)}`, '');
  }

  // the body holds the fields of the contract only, whatever else the object given has
  setToken({ theme, name, value, space }: TokenValue): Promise<void> {
    return this.#http.send('PATCH', THEMES_URL, { theme, name, value, space } satisfies SetTokenInput);
  }

  create({ id, title, from }: NewTheme): Promise<void> {
    return this.#http.send('POST', THEMES_URL, { id, title, from } satisfies CreateThemeInput);
  }

  setApplication(id: string): Promise<void> {
    return this.#http.send('PUT', THEMES_URL, { id } satisfies SetApplicationThemeInput);
  }
}
