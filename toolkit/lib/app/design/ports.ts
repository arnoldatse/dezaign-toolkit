// What the toolkit's screens read of a design, and where they can be sent.
import type { DesignConfig, Space } from '../../core/design-config.js';
import type { DesignItem, SpecItem } from '../../core/design-items.js';
import type { ReviewComment } from '../../core/review-comment.js';

/** The files a space has on disk. */
export interface SpaceFiles {
  tokens: boolean;
  themes: string[];
  styles: string[];
  i18n: string[];
  components: boolean;
  spec: boolean;
}

/** A space and the files it has; the shared one is ''. */
export interface DescribedSpace {
  id: string;
  files: SpaceFiles;
}

/** A space of the tree; the files of a space that is not described are missing. */
export type ShellSpace = Space & { files: Partial<SpaceFiles> };

/** An answer that is accepted but cannot be read (not JSON) rejects with the error of the reading, for every read of JSON. */
export interface DesignSource {
  /** design.json, parsed and not checked, whatever the status of the answer; rejects with UnreachableError when the server cannot be reached */
  readConfig(): Promise<DesignConfig>;
  /** the review comments; [] when the server refuses or cannot be reached */
  readComments(): Promise<ReviewComment[]>;
  /** the spaces and their files; [] when the server refuses or cannot be reached */
  readSpaces(): Promise<DescribedSpace[]>;
  /** the text of the tokens stylesheet of a space ('' for the shared one), read again each time; '' when it is not there or the server cannot be reached */
  readTokenSheet(space: string): Promise<string>;
}

export interface Navigation {
  /** Goes to the address in place of the current page. */
  replace(href: string): void;
}

/** What every screen of the toolkit starts from. */
export interface DesignSession {
  config: DesignConfig;
  comments: ReviewComment[];
  /** the shared space first */
  spaces: ShellSpace[];
  /** the pages, then the components */
  items: DesignItem[];
  specs: SpecItem[];
}
