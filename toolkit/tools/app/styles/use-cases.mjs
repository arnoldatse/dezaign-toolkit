// The use case of the style edits (the Edit mode of lib/editor.js, through serve.mjs): one CSS declaration written where the
// element is styled (its rule in the component's stylesheet, the page's page.css or base.css), so every use of the class gets it.
// Only top-level rules are edited. The rules are in core/styles.mjs; the file is reached through the DesignFiles port.
//
// Behavior of 0.1.x kept as it is (known bug, pinned by tests/e2e/http-api.test.mjs): the path is 'ui' + file with no separator
// ("uicomponents/button/button.css"), so the write fails on a missing folder.
import { checkDeclaration, editRule } from '../../core/styles.mjs';
import { newlineOf } from '../../core/tree.mjs';
import { LAYOUT } from '../../core/layout.mjs';

const UI = LAYOUT.ui; // the UI design's own files

export class SetStyleDeclarationUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /**
   * Sets (or removes, when the value is empty) one declaration of a top-level rule; adds the rule when it is missing.
   * @param {{ file?: string, selector?: string, property?: string, value?: unknown }} request
   * @returns {Promise<{ file: string, selector: string, property: string, value: string }>}
   */
  async execute(request) {
    const { file, selector, property, value } = checkDeclaration(request);
    const path = UI + file; // FILE allows only names under (a space's) pages/, components/ and styles/ (no ..)
    const text = (await this.files.read(path)) ?? '';
    await this.files.write(path, editRule(text, selector, property, value, newlineOf(text)));
    return { file, selector, property, value };
  }
}
