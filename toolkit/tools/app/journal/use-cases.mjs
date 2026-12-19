// The use cases of the design journal (ui/changes/DC-*.md and ui/DECISIONS.md), read by `check` and `status`; behavior of
// journal.mjs of 0.1.x. The rules are in core/journal.mjs. A file the journal needs and that is not there is a `file-missing`
// error (0.1.x let the file system error escape; a missing changes folder is an empty one, as there).
import { changeFileNames, changeOf, parseDecisions } from '../../core/journal.mjs';
import { UI_LAYOUT, uiPath } from '../../core/layout.mjs';
import { readExisting } from '../shared/files.mjs';

/** @typedef {import('../ports.mjs').DesignFiles} DesignFiles */

export class ReadChangesUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /**
   * @returns {Promise<ReturnType<typeof changeOf>[]>} the changes (changes/DC-*.md) by file name, each with its front matter
   * (the fields, or `invalid` when the file has none)
   */
  async execute() {
    const names = changeFileNames((await this.files.list(uiPath(UI_LAYOUT.changes))).map((entry) => entry.name));
    return Promise.all(names.map(async (name) => changeOf(name, await readExisting(this.files, uiPath(UI_LAYOUT.changes, name)))));
  }
}

export class ReadDecisionsUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @returns {Promise<ReturnType<typeof parseDecisions>>} the decisions of DECISIONS.md, in order (file-missing when there is none) */
  async execute() {
    return parseDecisions(await readExisting(this.files, uiPath(UI_LAYOUT.decisionsFile)));
  }
}
