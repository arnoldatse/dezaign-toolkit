// What /__spaces answers to a move: how many texts followed and those left, both absent when the space did not change.
import type { MovedEntry as MovedEntryAnswer } from '../../../tools/app/spaces/use-cases.mjs';
import type { MovedEntry } from '../../app/spaces/ports.js';

export const toMovedEntry = ({ texts, kept }: MovedEntryAnswer): MovedEntry => ({ texts, kept });
