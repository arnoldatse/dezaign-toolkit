// The promises of the CanvasCatalog port (toolkit/lib/app/documents/ports.ts), run on every implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { CanvasCatalog, EmbedChoice } from '../../../dist/toolkit/lib/app/documents/ports.js';
import { unreachable, unreadable } from './request-failures.mts';

export interface CanvasCatalogWorld {
  catalog: CanvasCatalog;
  /** what the design of `catalog` holds: its diagrams, then its wireframes */
  choices: EmbedChoice[];
  refused: CanvasCatalog;
  /** the server refuses the list of the wireframes of the design of `catalog`, not that of its diagrams */
  partlyRefused: CanvasCatalog;
  unreachable: CanvasCatalog;
  unreadable: CanvasCatalog;
}

export function canvasCatalogContract(name: string, setup: () => Promise<CanvasCatalogWorld>): void {
  test(`${name}: the diagrams, then the wireframes, each with its title as name`, async () => {
    const { catalog, choices } = await setup();
    assert.deepEqual(await catalog.list(), choices);
  });

  test(`${name}: the canvases of the list that is not refused stay`, async () => {
    const { partlyRefused, choices } = await setup();
    assert.deepEqual(await partlyRefused.list(), choices.filter((choice) => choice.kind === 'diagram'));
  });

  test(`${name}: refused, no canvas; out of reach or unreadable, rejected`, async () => {
    const world = await setup();
    assert.deepEqual(await world.refused.list(), []);
    await assert.rejects(world.unreachable.list(), unreachable);
    await assert.rejects(world.unreadable.list(), unreadable);
  });
}
