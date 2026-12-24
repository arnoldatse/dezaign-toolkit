// The promises of the SpaceRepository port (toolkit/lib/app/spaces/ports.ts), run on every implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { SpaceRepository } from '../../../dist/toolkit/lib/app/spaces/ports.js';
import { refused, unreachable, unreadable } from './request-failures.mts';

export interface SpaceWorld {
  /** of a design with no space and one shared page */
  repository: SpaceRepository;
  unreachable: SpaceRepository;
  unreadable: SpaceRepository;
  page: string;
  /** the spaces as the design holds them */
  spaces(): Promise<{ id: string; title: string; spec: boolean }[]>;
}

export function spaceRepositoryContract(name: string, setup: () => Promise<SpaceWorld>): void {
  test(`${name}: a space is made once, renamed, titled, given a spec and removed`, async () => {
    const { repository, spaces } = await setup();
    await repository.create('client', 'Client');
    assert.deepEqual(await spaces(), [{ id: 'client', title: 'Client', spec: false }]);
    await assert.rejects(repository.create('client', 'Again'), refused);
    await repository.setTitle('client', 'Customers');
    await repository.rename('client', 'customer');
    await repository.createSpec('customer');
    assert.deepEqual(await spaces(), [{ id: 'customer', title: 'Customers', spec: true }]);
    await assert.rejects(repository.setTitle('client', 'Gone'), refused);
    await assert.rejects(repository.rename('client', 'x'), refused);
  });

  test(`${name}: the spaces inside follow a rename, keep their parent from being removed, and nothing goes into itself`, async () => {
    const { repository, spaces } = await setup();
    await repository.create('client', 'Client');
    await repository.create('client/web', 'Web');
    await assert.rejects(repository.remove('client'), refused);
    await assert.rejects(repository.rename('client', 'client/old'), refused);
    await repository.create('taken', 'Taken');
    await assert.rejects(repository.rename('client', 'taken'), refused);
    await repository.rename('client', 'customer');
    assert.deepEqual((await spaces()).map((space) => space.id).sort(), ['customer', 'customer/web', 'taken']);
  });

  test(`${name}: a spec is made once, only of a space that is there, and its space is then not empty`, async () => {
    const { repository } = await setup();
    await repository.create('client', 'Client');
    await repository.createSpec('client');
    await assert.rejects(repository.createSpec('client'), refused);
    await assert.rejects(repository.createSpec('absent'), refused);
    await assert.rejects(repository.remove('client'), refused);
  });

  test(`${name}: an empty space is removed, and only one that is there`, async () => {
    const { repository, spaces } = await setup();
    await repository.create('client', 'Client');
    await repository.rename('client', 'client');
    await repository.rename('absent', 'absent');
    await repository.remove('client');
    assert.deepEqual(await spaces(), []);
    await assert.rejects(repository.remove('client'), refused);
  });

  test(`${name}: a page moves to another space, which is then not empty`, async () => {
    const { repository, page } = await setup();
    await repository.create('client', 'Client');
    const moved = await repository.moveEntry({ kind: 'pages', id: page, from: '', to: 'client' });
    assert.deepEqual({ texts: moved.texts, kept: moved.kept }, { texts: 0, kept: [] });
    await assert.rejects(repository.remove('client'), refused);
    await assert.rejects(repository.moveEntry({ kind: 'pages', id: 'absent', from: '', to: 'client' }), refused);
    await assert.rejects(repository.moveEntry({ kind: 'pages', id: page, from: 'client', to: 'absent' }), refused);
  });

  test(`${name}: a page moved to its own space says nothing of its texts and stays there`, async () => {
    const { repository, page } = await setup();
    const same = await repository.moveEntry({ kind: 'pages', id: page, from: '', to: '' });
    assert.deepEqual({ texts: same.texts, kept: same.kept }, { texts: undefined, kept: undefined });
    await repository.create('client', 'Client');
    await repository.moveEntry({ kind: 'pages', id: page, from: '', to: 'client' });
  });

  test(`${name}: out of reach, every write is rejected as unreachable`, async () => {
    const { unreachable: repository, page } = await setup();
    await assert.rejects(repository.create('a', 'A'), unreachable);
    await assert.rejects(repository.setTitle('a', 'A'), unreachable);
    await assert.rejects(repository.rename('a', 'b'), unreachable);
    await assert.rejects(repository.remove('a'), unreachable);
    await assert.rejects(repository.createSpec('a'), unreachable);
    await assert.rejects(repository.moveEntry({ kind: 'pages', id: page, from: '', to: 'a' }), unreachable);
  });

  test(`${name}: an answer that cannot be read rejects every write`, async () => {
    const { unreadable: repository, page } = await setup();
    await assert.rejects(repository.create('a', 'A'), unreadable);
    await assert.rejects(repository.setTitle('a', 'A'), unreadable);
    await assert.rejects(repository.rename('a', 'b'), unreadable);
    await assert.rejects(repository.remove('a'), unreadable);
    await assert.rejects(repository.createSpec('a'), unreadable);
    await assert.rejects(repository.moveEntry({ kind: 'pages', id: page, from: '', to: 'a' }), unreadable);
  });
}
