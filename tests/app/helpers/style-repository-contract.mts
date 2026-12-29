// The promises of the StyleRepository port (toolkit/lib/app/edit/ports.ts), run on every implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { StyleDeclaration, StyleRepository } from '../../../dist/toolkit/lib/app/edit/ports.js';
import { refused, unreachable } from './request-failures.mts';

export interface StyleWorld {
  repository: StyleRepository;
  unreachable: StyleRepository;
  /** its server writes and gives an answer that cannot be read */
  unreadable: StyleRepository;
  /** a declaration of a stylesheet of the design, with a value */
  declaration: StyleDeclaration;
  /** what the design declares there, null when nothing */
  declared(declaration: StyleDeclaration): Promise<string | null>;
}

export function styleRepositoryContract(name: string, setup: () => Promise<StyleWorld>): void {
  test(`${name}: a declaration is written, and an empty value removes it`, async () => {
    const { repository, declaration, declared } = await setup();
    await repository.write(declaration);
    assert.equal(await declared(declaration), declaration.value);
    await repository.write({ ...declaration, value: '' });
    assert.equal(await declared(declaration), null);
  });

  test(`${name}: a file that is no stylesheet of the design is refused`, async () => {
    const { repository, declaration } = await setup();
    await assert.rejects(repository.write({ ...declaration, file: 'design.json' }), refused);
  });

  test(`${name}: the answer of a write is not read`, async () => {
    const { unreadable: repository, declaration } = await setup();
    await repository.write(declaration);
  });

  test(`${name}: out of reach, a write is rejected as unreachable`, async () => {
    const { unreachable: repository, declaration } = await setup();
    await assert.rejects(repository.write(declaration), unreachable);
  });
}
