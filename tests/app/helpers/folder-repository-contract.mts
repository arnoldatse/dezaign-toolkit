// The promises of the FolderRepository port (toolkit/lib/app/folders/ports.ts), run on every implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { FolderRepository } from '../../../dist/toolkit/lib/app/folders/ports.js';
import { refused, unreachable, unreadable } from './request-failures.mts';

export interface FolderWorld {
  /** of a part with no folder and one item, at the root */
  repository: FolderRepository;
  refused: FolderRepository;
  unreachable: FolderRepository;
  unreadable: FolderRepository;
  area: string;
  item: string;
  /** the folders held behind `refused`, read without the refusal */
  kept(): Promise<string[]>;
}

export function folderRepositoryContract(name: string, setup: () => Promise<FolderWorld>): void {
  const listed = async ({ repository, area }: FolderWorld) => [...await repository.list(area, '')].sort();

  test(`${name}: a folder is made with its parents, once`, async () => {
    const world = await setup();
    const { repository, area } = world;
    assert.deepEqual(await listed(world), []);
    assert.equal(await repository.create(area, '', 'mobile/onboarding'), 'mobile/onboarding');
    assert.deepEqual(await listed(world), ['mobile', 'mobile/onboarding']);
    await assert.rejects(repository.create(area, '', 'mobile'), refused);
  });

  test(`${name}: a folder is renamed with what it holds, and only one that is there onto a free path`, async () => {
    const world = await setup();
    const { repository, area } = world;
    await repository.create(area, '', 'a/b');
    await repository.create(area, '', 'taken');
    await repository.rename(area, '', 'a', 'c');
    assert.deepEqual(await listed(world), ['c', 'c/b', 'taken']);
    await assert.rejects(repository.rename(area, '', 'a', 'd'), refused);
    await assert.rejects(repository.rename(area, '', 'c', 'taken'), refused);
  });

  test(`${name}: what a renamed folder holds follows it, and a folder does not go into itself`, async () => {
    const world = await setup();
    const { repository, area, item } = world;
    await repository.create(area, '', 'a');
    await repository.moveItem(area, '', item, 'a');
    await assert.rejects(repository.rename(area, '', 'a', 'a/b'), refused);
    await repository.rename(area, '', 'a', 'c');
    assert.equal(await repository.moveItem(area, '', `c/${item}`, ''), item);
  });

  test(`${name}: an item moves into a folder and back, and a folder that holds it is not removed`, async () => {
    const world = await setup();
    const { repository, area, item } = world;
    await repository.create(area, '', 'mobile');
    assert.equal(await repository.moveItem(area, '', item, 'mobile'), `mobile/${item}`);
    await assert.rejects(repository.remove(area, '', 'mobile'), refused);
    assert.equal(await repository.moveItem(area, '', `mobile/${item}`, ''), item);
    await repository.remove(area, '', 'mobile');
    assert.deepEqual(await listed(world), []);
    await assert.rejects(repository.remove(area, '', 'mobile'), refused);
    await assert.rejects(repository.moveItem(area, '', 'absent', 'mobile'), refused);
  });

  test(`${name}: a folder renamed to itself and an absent item asked where its id says change nothing`, async () => {
    const world = await setup();
    const { repository, area } = world;
    await repository.rename(area, '', 'absent', 'absent');
    assert.equal(await repository.moveItem(area, '', 'absent', ''), 'absent');
    assert.deepEqual(await listed(world), []);
  });

  test(`${name}: a refusal lists no folder, even when there is one`, async () => {
    const world = await setup();
    await assert.rejects(world.refused.create(world.area, '', 'a'), refused);
    assert.deepEqual(await world.kept(), ['a']);
    assert.deepEqual(await world.refused.list(world.area, ''), []);
  });

  test(`${name}: out of reach, no folder is listed and every write is rejected as unreachable`, async () => {
    const { unreachable: repository, area, item } = await setup();
    assert.deepEqual(await repository.list(area, ''), []);
    await assert.rejects(repository.create(area, '', 'a'), unreachable);
    await assert.rejects(repository.rename(area, '', 'a', 'b'), unreachable);
    await assert.rejects(repository.remove(area, '', 'a'), unreachable);
    await assert.rejects(repository.moveItem(area, '', item, 'a'), unreachable);
  });

  test(`${name}: an answer that cannot be read rejects the list and every write`, async () => {
    const { unreadable: repository, area, item } = await setup();
    await assert.rejects(repository.list(area, ''), unreadable);
    await assert.rejects(repository.create(area, '', 'a'), unreadable);
    await assert.rejects(repository.rename(area, '', 'a', 'b'), unreadable);
    await assert.rejects(repository.remove(area, '', 'a'), unreadable);
    await assert.rejects(repository.moveItem(area, '', item, 'a'), unreadable);
  });
}

export interface EntryFolderWorld {
  /** of a design with no folder and one shared entry of the part */
  repository: FolderRepository;
  area: 'pages' | 'components';
  item: string;
}

/** What is proper to the folders of the pages and the components, whose ids do not hold their folder. */
export function entryFolderRepositoryContract(name: string, setup: () => Promise<EntryFolderWorld>): void {
  const listed = async ({ repository, area }: EntryFolderWorld) => [...await repository.list(area, '')].sort();

  test(`${name}: an absent folder is removed without a refusal`, async () => {
    const world = await setup();
    await world.repository.remove(world.area, '', 'absent');
    assert.deepEqual(await listed(world), []);
  });

  test(`${name}: a moved entry keeps its id and makes the folder, which is removed only once it is empty`, async () => {
    const world = await setup();
    const { repository, area, item } = world;
    assert.equal(await repository.moveItem(area, '', item, 'mobile'), item);
    assert.deepEqual(await listed(world), ['mobile']);
    await assert.rejects(repository.remove(area, '', 'mobile'), refused);
    assert.equal(await repository.moveItem(area, '', item, ''), item);
    await repository.remove(area, '', 'mobile');
    assert.deepEqual(await listed(world), []);
  });

  test(`${name}: an entry that is not there is refused, even asked to the root`, async () => {
    const { repository, area } = await setup();
    await assert.rejects(repository.moveItem(area, '', 'absent', ''), refused);
    await assert.rejects(repository.moveItem(area, '', 'absent', 'mobile'), refused);
  });

  test(`${name}: an entry follows its renamed folder`, async () => {
    const world = await setup();
    const { repository, area, item } = world;
    await repository.moveItem(area, '', item, 'mobile');
    await repository.rename(area, '', 'mobile', 'phone');
    assert.deepEqual(await listed(world), ['phone']);
    await assert.rejects(repository.remove(area, '', 'phone'), refused);
  });
}
