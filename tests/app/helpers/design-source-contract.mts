// The promises of the DesignSource port (toolkit/lib/app/design/ports.ts), run on every implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { DescribedSpace, DesignSource } from '../../../dist/toolkit/lib/app/design/ports.js';
import type { DesignConfig } from '../../../dist/toolkit/lib/core/design-config.js';
import type { ReviewComment } from '../../../dist/toolkit/lib/core/review-comment.js';
import { unreachable, unreadable } from './request-failures.mts';

export interface DesignSourceWorld {
  source: DesignSource;
  /** the same design behind a server that answers an error, one that cannot be reached, and one that answers what is not JSON */
  refused: DesignSource;
  unreachable: DesignSource;
  unreadable: DesignSource;
  /** what the design holds */
  config: DesignConfig;
  comments: ReviewComment[];
  spaces: DescribedSpace[];
  /** the tokens of a space, and how to change the stylesheet behind the server */
  sheet: { space: string; text: string; rewrite(text: string): Promise<void> };
}

export function designSourceContract(name: string, setup: () => Promise<DesignSourceWorld>): void {
  test(`${name}: gives design.json, the comments, the spaces and a stylesheet as they are`, async () => {
    const world = await setup();
    assert.deepEqual(await world.source.readConfig(), world.config);
    assert.deepEqual(await world.source.readComments(), world.comments);
    assert.deepEqual(await world.source.readSpaces(), world.spaces);
    assert.equal(await world.source.readTokenSheet(world.sheet.space), world.sheet.text);
    assert.equal(await world.source.readTokenSheet('absent'), '');
  });

  test(`${name}: a stylesheet is read again each time`, async () => {
    const world = await setup();
    assert.equal(await world.source.readTokenSheet(world.sheet.space), world.sheet.text);
    await world.sheet.rewrite(':root{--b:blue}');
    assert.equal(await world.source.readTokenSheet(world.sheet.space), ':root{--b:blue}');
  });

  test(`${name}: a refusal gives design.json as answered, no comment, no space and no text`, async () => {
    const world = await setup();
    assert.deepEqual(await world.refused.readConfig(), world.config);
    assert.deepEqual(await world.refused.readComments(), []);
    assert.deepEqual(await world.refused.readSpaces(), []);
    assert.equal(await world.refused.readTokenSheet(world.sheet.space), '');
  });

  test(`${name}: out of reach, design.json is rejected and the rest is empty`, async () => {
    const world = await setup();
    await assert.rejects(world.unreachable.readConfig(), unreachable);
    assert.deepEqual(await world.unreachable.readComments(), []);
    assert.deepEqual(await world.unreachable.readSpaces(), []);
    assert.equal(await world.unreachable.readTokenSheet(world.sheet.space), '');
  });

  test(`${name}: an answer that cannot be read rejects every read of JSON`, async () => {
    const world = await setup();
    await assert.rejects(world.unreadable.readConfig(), unreadable);
    await assert.rejects(world.unreadable.readComments(), unreadable);
    await assert.rejects(world.unreadable.readSpaces(), unreadable);
  });
}
