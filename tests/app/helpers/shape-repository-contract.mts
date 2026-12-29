// What every ShapeRepository promises (toolkit/lib/app/architecture/ports.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import type { ShapeRepository } from '../../../dist/toolkit/lib/app/architecture/ports.js';
import { unreachable, unreadable } from './request-failures.mts';

export interface ShapeRepositoryWorld {
  /** holds the shape `rect` */
  repository: ShapeRepository;
  /** answers with a refusal whose body is the list of `rect` */
  refusing: ShapeRepository;
  unreachable: ShapeRepository;
  unreadable: ShapeRepository;
}

export function shapeRepositoryContract(name: string, world: () => Promise<ShapeRepositoryWorld>): void {
  const ids = async (repository: ShapeRepository) => (await repository.list()).map((shape) => shape.id);

  test(`${name}: the shapes are listed, whatever the status of the answer`, async () => {
    const { repository, refusing } = await world();
    assert.deepEqual([await ids(repository), await ids(refusing)], [['rect'], ['rect']]);
  });

  test(`${name}: an unreachable server and an answer that cannot be read reject`, async () => {
    const { unreachable: down, unreadable: damaged } = await world();
    await assert.rejects(down.list(), unreachable);
    await assert.rejects(damaged.list(), unreadable);
  });
}
