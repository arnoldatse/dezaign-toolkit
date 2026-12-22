// The use case of the style edits (the Edit mode of lib/editor.js, through serve.mts): one CSS declaration written where the
// element is styled (its rule in the component's stylesheet, the page's page.css or base.css), so every use of the class gets it.
// Only top-level rules are edited. The rules are in core/styles.mts; the file is reached through the DesignFiles port.
import { checkDeclaration, editRule } from '../../core/styles.mjs';
import { newlineOf } from '../../core/tree.mjs';
import { uiPath } from '../../core/layout.mjs';
import type { Declaration } from '../../core/styles.mjs';
import type { DesignFiles, FilesPorts } from '../ports.mjs';

export type { Declaration };

/** A declaration asked, not checked. */
export interface DeclarationRequest {
  file?: unknown;
  selector?: unknown;
  property?: unknown;
  value?: unknown;
}

export class SetStyleDeclarationUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  /** Sets (or removes, when the value is empty) one declaration of a top-level rule; adds the rule when it is missing. */
  async execute(request: DeclarationRequest): Promise<Declaration> {
    const { file, selector, property, value } = checkDeclaration(request);
    const path = uiPath(file); // FILE allows only names under (a space's) pages/, components/ and styles/ (no ..)
    const existing = await this.files.read(path);
    // removing from a stylesheet that is not there: no file to make
    if (existing === null && !value) return { file, selector, property, value };
    const text = existing ?? '';
    await this.files.write(path, editRule(text, selector, property, value, newlineOf(text)));
    return { file, selector, property, value };
  }
}
