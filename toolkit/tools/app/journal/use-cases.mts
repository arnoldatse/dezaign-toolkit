// The use cases of the design journal (ui/changes/DC-*.md and ui/DECISIONS.md), read by `check` and `status`; behavior of
// journal.mjs of 0.1.x. The rules are in core/journal.mts.
// A file the journal needs and that is not there is a `file-missing` error (0.1.x let the file system error escape; a missing
// changes folder is an empty one, as there).
import { changeFileNames, changeOf, parseDecisions } from '../../core/journal.mjs';
import { UI_LAYOUT, uiPath } from '../../core/layout.mjs';
import { filesAmong, pathIn, readExisting } from '../shared/files.mjs';

import type { Change, Decision } from '../../core/journal.mjs';
import type { DesignFiles, FilesPorts } from '../ports.mjs';

export class ReadChangesUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  /**
   * Gives the changes (changes/DC-*.md) by file name, each with its front matter (the fields, or `invalid` when the file has
   * none). A link that is not a file is left out; a real folder named like a change stops the read.
   */
  async execute(): Promise<Change[]> {
    const folder = uiPath(UI_LAYOUT.changes);
    const entries = await this.files.list(folder);
    const listedAsFiles = entries.filter((entry) => !entry.folder).map((entry) => pathIn(folder, entry.name));
    const read = new Set(await filesAmong(this.files, listedAsFiles));
    const names = changeFileNames(entries.filter((entry) => entry.folder || read.has(pathIn(folder, entry.name))).map((entry) => entry.name));
    return Promise.all(names.map(async (name) => changeOf(name, await readExisting(this.files, pathIn(folder, name)))));
  }
}

export class ReadDecisionsUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  /** Gives the decisions of DECISIONS.md, in order (file-missing when there is none). */
  async execute(): Promise<Decision[]> {
    return parseDecisions(await readExisting(this.files, uiPath(UI_LAYOUT.decisionsFile)));
  }
}
