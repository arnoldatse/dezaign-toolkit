// What every CanvasRepository promises (toolkit/lib/app/shared/canvas/ports.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import type { CanvasRepository } from '../../../dist/toolkit/lib/app/shared/canvas/ports.js';
import { refused, unreachable, unreadable } from './request-failures.mts';

type Drawing = { id: string; title: string };

export interface CanvasRepositoryWorld<Doc extends Drawing, New extends Drawing> {
  /** holds the drawing `kept` */
  repository: CanvasRepository<Doc, { id: string }, New>;
  kept: Doc;
  /** what makes the drawing 'made' */
  made: New;
  refusing: CanvasRepository<Doc, { id: string }, New>;
  unreachable: CanvasRepository<Doc, { id: string }, New>;
  unreadable: CanvasRepository<Doc, { id: string }, New>;
}

export function canvasRepositoryContract<Doc extends Drawing, New extends Drawing>(name: string, world: () => Promise<CanvasRepositoryWorld<Doc, New>>): void {
  const ids = async (repository: CanvasRepository<Doc, { id: string }, New>) => (await repository.list()).map((row) => row.id).sort();

  test(`${name}: what is made, saved, moved and removed is read and listed`, async () => {
    const { repository, kept, made } = await world();
    assert.deepEqual((await repository.listAtStart()).map((row) => row.id), [kept.id]);
    await repository.create(made);
    assert.deepEqual(await ids(repository), [kept.id, made.id].sort());
    // a drawing with no title is written with its id for title: what is given back is what was saved
    const saved = await repository.save({ ...kept, title: '' });
    assert.equal(saved.title, kept.id);
    assert.equal((await repository.read(kept.id))?.title, kept.id);
    assert.equal(await repository.read('unknown'), null);
    await repository.move(made.id, 'moved');
    assert.deepEqual(await ids(repository), [kept.id, 'moved'].sort());
    await repository.remove('moved');
    assert.deepEqual(await ids(repository), [kept.id]);
  });

  test(`${name}: a refusal gives an empty first list, no drawing, a rejected write; a removal is not heard`, async () => {
    const { refusing, kept, made } = await world();
    assert.deepEqual(await refusing.listAtStart(), []);
    assert.equal(await refusing.read(kept.id), null);
    // the body of a refusal is read as an answer
    assert.deepEqual((await refusing.list()).map((row) => row.id), [kept.id]);
    await assert.rejects(refusing.save(kept), refused);
    await assert.rejects(refusing.create(made), refused);
    await assert.rejects(refusing.move(kept.id, 'moved'), refused);
    await refusing.remove(kept.id);
  });

  test(`${name}: an unreachable server gives an empty first list and rejects the rest`, async () => {
    const { unreachable: down, kept, made } = await world();
    assert.deepEqual(await down.listAtStart(), []);
    for (const asked of [() => down.list(), () => down.read(kept.id), () => down.save(kept), () => down.create(made), () => down.move(kept.id, 'moved'), () => down.remove(kept.id)]) await assert.rejects(asked(), unreachable);
  });

  test(`${name}: an answer that cannot be read rejects the lists, the drawing and the save; a write that reads none resolves`, async () => {
    const { unreadable: damaged, kept, made } = await world();
    await damaged.create(made);
    await damaged.move(made.id, 'moved');
    await damaged.remove('moved');
    for (const asked of [() => damaged.listAtStart(), () => damaged.list(), () => damaged.read(kept.id), () => damaged.save(kept)]) await assert.rejects(asked(), unreadable);
  });
}
