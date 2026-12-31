// The themes of the design, and what the themes screen asks of the outside.

export interface TokenValue {
  theme: string;
  name: string;
  /** '' removes the own value of a space; refused in the shared one */
  value: string;
  /** '' for the shared one */
  space: string;
}

export interface NewTheme {
  id: string;
  title: string;
  /** the theme its values are copied from */
  from: string;
}

/**
 * The three writes reject with RefusedError or UnreachableError, and read no answer. Refused among others: a write on a
 * theme that does not exist, and a new theme whose id is taken.
 */
export interface ThemeRepository {
  /**
   * The text of the stylesheet of a theme other than the base one in a space, read again each time; '' when it is not there
   * or the server cannot be reached.
   */
  readSheet(space: string, theme: string): Promise<string>;
  setToken(token: TokenValue): Promise<void>;
  create(theme: NewTheme): Promise<void>;
  /** Makes it the theme of the application. */
  setApplication(id: string): Promise<void>;
}

/** The questions of the themes screen; false or null when the person cancels. */
export interface ThemeQuestions {
  confirmOfficial(title: string): Promise<boolean>;
  /** the name of a copy of the theme `title` */
  askName(title: string): Promise<string | null>;
}

/** What the screen shows, which the ViewModel drives: the fields of the tokens and the preview. */
export interface ThemePage {
  /** whether the field of the token holds this value now */
  shows(name: string, value: string): boolean;
  /** Writes the value in the field of the token, and in its color field when it is a color. */
  setField(name: string, value: string): void;
  /** Gives the value to the token in the page previewed, when there is one. */
  preview(name: string, value: string): void;
  /** Computes again the resolved values and the swatches. */
  resolve(): void;
  /** Marks the token as one of the space's own. */
  markOwn(name: string): void;
  /** Says on its button whether the theme is previewed everywhere. */
  showPreviewing(on: boolean): void;
}

/** The address of the screen. */
export interface ThemeAddress {
  /** Loads the page again. */
  reload(): void;
  /** Goes to this query of the screen ("?theme=…"). */
  open(query: string): void;
}
