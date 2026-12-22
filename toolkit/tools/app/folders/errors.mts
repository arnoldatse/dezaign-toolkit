// The errors of the folders of the design (ADR-0001 D5): one factory per code; the code, the message and the params are those
// of 0.1.x (folders-store.mjs threw the message).
import { DesignError } from '../../core/errors.mjs';

export const folderExistsError = (folder: string) => new DesignError('folder-exists', `The folder ${folder} already exists`, { folder });
export const folderMissingError = (folder: string) => new DesignError('folder-missing', `No folder ${folder}`, { folder });
export const folderIntoItselfError = (source: string, target: string) => new DesignError('folder-into-itself', `A folder cannot go into itself: ${source} → ${target}`, { from: source, to: target });
export const folderInUseError = (folder: string, items: string[]) => new DesignError('folder-in-use', `The folder ${folder} is not empty: ${items.join(', ')}`, { folder, items });
export const folderNotAFolderError = (path: string) => new DesignError('folder-not-a-folder', `Not a folder: ${path}`, { path });
export const folderNotEmptyError = (folder: string, count: number) => new DesignError('folder-not-empty', `The folder ${folder} is not empty (${count} file(s)): move or delete what it holds first`, { folder, count });
/** `kind`: 'page' or 'component'. */
export const folderItemMissingError = (kind: string, id: string) => new DesignError('folder-item-missing', `No ${kind} ${id} in design.json`, { kind, id });
