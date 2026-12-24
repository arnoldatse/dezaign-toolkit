// The fake design with symbolic links, as the port shows them: a link is listed by its folder as a file, never as a folder. A link
// that cannot be reached (broken, or leading outside the design) is nothing there for `read` and `kind`, and refused to write, as
// everything below it; a link to a folder of the design is a folder for `kind` and nothing for `read`; a removal or a rename acts
// on a link itself. What goes through a link to a folder is not faked: it is refused (CR-16: nothing more than the port promises).
import { MemoryDesignFiles } from './memory-design-files.mts';
import { confined, pathNotAllowed } from './confined.mts';
import type { ListedEntry, PathKind } from '../../../dist/toolkit/tools/app/ports.mjs';

const parentOf = (path: string) => path.split('/').slice(0, -1).join('/');
const isOrIsIn = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

export class LinkedDesignFiles extends MemoryDesignFiles {
  broken: Set<string>;
  toFolders: Set<string>;

  /** `broken`: the links that reach nothing; `toFolders`: the links to a folder */
  constructor(files: Record<string, string | Uint8Array>, broken: readonly string[] = [], toFolders: readonly string[] = []) {
    super(files);
    this.broken = new Set(broken);
    this.toFolders = new Set(toFolders);
  }

  get links() {
    return [...this.broken, ...this.toFolders];
  }

  // refused when `checked` is a link that cannot be reached, or goes through any link
  #refuseThroughLink(path: string, checked: string) {
    confined(path);
    if ([...this.broken].some((link) => isOrIsIn(checked, link)) || [...this.toFolders].some((link) => checked.startsWith(`${link}/`))) throw pathNotAllowed(path);
  }

  override async list(path: string): Promise<ListedEntry[]> {
    // a link is seen in the listing of its folder; the fake makes no folder for it (split() leaves a last part, hence the `!`)
    const links = this.links.filter((link) => parentOf(link) === path);
    return [...await super.list(path), ...links.map((link) => ({ name: link.split('/').pop()!, folder: false }))];
  }

  override async read(path: string) {
    const text = await super.read(path);
    return this.links.includes(path) ? null : text;
  }

  override async readToEdit(path: string) {
    const text = await super.readToEdit(path);
    return this.links.includes(path) ? null : text;
  }

  override async kind(path: string): Promise<PathKind> {
    const kind = await super.kind(path);
    if (this.broken.has(path)) return null;
    return this.toFolders.has(path) ? 'folder' : kind;
  }

  override async write(path: string, text: string) {
    this.#refuseThroughLink(path, path);
    if (this.toFolders.has(path)) throw new Error(`EISDIR: illegal operation on a directory, open '${path}'`);
    await super.write(path, text);
  }

  override async makeFolder(path: string) {
    this.#refuseThroughLink(path, path);
    if (!this.toFolders.has(path)) await super.makeFolder(path);
  }

  override async removeFile(path: string) {
    this.#refuseThroughLink(path, parentOf(path));
    if (!this.broken.delete(path) && !this.toFolders.delete(path)) await super.removeFile(path);
  }

  override async removeFolder(path: string) {
    this.#refuseThroughLink(path, parentOf(path));
    for (const set of [this.broken, this.toFolders]) for (const link of [...set]) if (isOrIsIn(link, path)) set.delete(link);
    await super.removeFolder(path);
  }

  override async move(from: string, to: string) {
    this.#refuseThroughLink(from, parentOf(from));
    this.#refuseThroughLink(to, parentOf(to));
    const moved = (link: string) => `${to}${link.slice(from.length)}`;
    for (const set of [this.broken, this.toFolders]) {
      for (const link of [...set]) {
        if (!isOrIsIn(link, from)) continue;
        set.delete(link);
        set.add(moved(link));
      }
    }
    // a link itself is no file of the fake: nothing else to rename
    if (!this.links.includes(to)) await super.move(from, to);
  }
}
