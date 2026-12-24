// What /__folders answers to the two actions that give something: the folder made, the new id of the item moved.
import type { FolderResult, MovedItem } from '../../../tools/app/folders/use-cases.mjs';

export const toMadeFolder = ({ folder }: FolderResult): string => folder;

export const toMovedId = ({ id }: MovedItem): string => id;
