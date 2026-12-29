// What the Edit mode writes and reads in the design: the declarations of its stylesheets and its texts.

/** One declaration of the rule of a selector in a stylesheet of the design. */
export interface StyleDeclaration {
  file: string;
  selector: string;
  property: string;
  /** '' removes the declaration */
  value: string;
}

export interface StyleRepository {
  /** Writes the declaration; rejects with RefusedError or UnreachableError. The answer is not read. */
  write(declaration: StyleDeclaration): Promise<void>;
}

/** What the design holds of a text key, as a page of a space sees it. */
export interface TextReading {
  /** the key, or its plural forms */
  forms: string[];
  /** the languages of the design */
  languages: string[];
  /** form -> language -> text, null when the language does not have it */
  values: Record<string, Record<string, string | null>>;
  /** the files of the design that use the key */
  uses: string[];
}

export interface TextWrite {
  lang: string;
  key: string;
  value: string;
  space: string;
}

export interface TextRepository {
  /**
   * A key the design has, or has plural forms of; another one is refused. Rejects with RefusedError, UnreachableError, or
   * the error of the reading when the answer is not JSON.
   */
  read(key: string, space: string): Promise<TextReading>;
  /** Writes one text of a key and a language the design has, else refused; rejects with RefusedError or UnreachableError. The answer is not read. */
  write(text: TextWrite): Promise<void>;
}

/** A change of a style not saved yet. */
export interface StyleChange extends StyleDeclaration {
  /** what the rule declared before the first change, '' when nothing */
  before: string;
}

/** A change of a text not saved yet. */
export interface TextChange {
  lang: string;
  key: string;
  value: string;
  /** null when the language did not have the text */
  before: string | null;
  /** the key is used beyond this page */
  shared: boolean;
  uses: string[];
}

export interface EditQuestions {
  /** whether to save changes that spread beyond the page: these styles and these texts do */
  confirmSpread(styles: readonly StyleChange[], texts: readonly TextChange[]): Promise<boolean>;
}
