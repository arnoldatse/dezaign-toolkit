// The promises of the DocumentRepository port (toolkit/lib/app/documents/ports.ts), run on every implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { DocumentRepository } from '../../../dist/toolkit/lib/app/documents/ports.js';
import { refused, unreachable, unreadable } from './request-failures.mts';

export interface DocumentWorld {
  /** holds no document under documents/contract/ nor architecture/docs/contract/ */
  repository: DocumentRepository;
  refused: DocumentRepository;
  unreachable: DocumentRepository;
  unreadable: DocumentRepository;
}

const ONE = 'documents/contract/one.md';
const TWO = 'documents/contract/two.md';
const DOCS = 'architecture/docs/contract/one.md';

export function documentRepositoryContract(name: string, setup: () => Promise<DocumentWorld>): void {
  const paths = async (repository: DocumentRepository) => (await repository.list('documents')).map((row) => row.path).filter((path) => path.startsWith('documents/contract/'));

  test(`${name}: a document is created, read, saved, listed, moved and removed`, async () => {
    const { repository } = await setup();
    await repository.create(ONE, '# One\n');
    assert.equal(await repository.read(ONE), '# One\n');
    await repository.save(ONE, '# Changed\n');
    assert.equal(await repository.read(ONE), '# Changed\n');
    assert.deepEqual(await paths(repository), [ONE]);
    await repository.move(ONE, TWO);
    assert.deepEqual(await paths(repository), [TWO]);
    assert.equal(await repository.read(TWO), '# Changed\n');
    await assert.rejects(repository.read(ONE), refused);
    await repository.remove(TWO);
    assert.deepEqual(await paths(repository), []);
  });

  test(`${name}: a list holds the documents under its root only, each with its title, its folder and its day`, async () => {
    const { repository } = await setup();
    // a title that is the name of the file, so that it does not matter where it is read from
    await repository.create(ONE, '# one\n');
    await repository.create(DOCS, '# one\n');
    for (const [root, path] of [['documents', ONE], ['architecture/docs', DOCS]] as const) {
      const rows = (await repository.list(root)).filter((row) => row.path.includes('contract/'));
      assert.deepEqual(rows.map((row) => [row.path, row.title, row.folder]), [[path, 'one', 'contract']]);
      assert.match(rows[0]!.updated, /^\d{4}-\d{2}-\d{2}$/);
    }
  });

  test(`${name}: a document not there is refused, and so are a path already taken and a move onto one`, async () => {
    const { repository } = await setup();
    await assert.rejects(repository.read(ONE), refused);
    await assert.rejects(repository.move(ONE, TWO), refused);
    await repository.create(ONE, '# One\n');
    await repository.create(TWO, '# Two\n');
    await assert.rejects(repository.create(ONE, '# Again\n'), refused);
    await assert.rejects(repository.move(ONE, TWO), refused);
    assert.equal(await repository.read(ONE), '# One\n');
  });

  test(`${name}: refused, the list is empty, the reads and writes are rejected, and a removal resolves`, async () => {
    const { refused: repository } = await setup();
    assert.deepEqual(await repository.list('documents'), []);
    await assert.rejects(repository.read(ONE), refused);
    await assert.rejects(repository.save(ONE, 'x\n'), refused);
    await assert.rejects(repository.create(ONE, 'x\n'), refused);
    await assert.rejects(repository.move(ONE, TWO), refused);
    await repository.remove(ONE);
  });

  test(`${name}: out of reach, the list is empty and everything else is rejected as unreachable`, async () => {
    const { unreachable: repository } = await setup();
    assert.deepEqual(await repository.list('documents'), []);
    await assert.rejects(repository.read(ONE), unreachable);
    await assert.rejects(repository.save(ONE, 'x\n'), unreachable);
    await assert.rejects(repository.create(ONE, 'x\n'), unreachable);
    await assert.rejects(repository.move(ONE, TWO), unreachable);
    await assert.rejects(repository.remove(ONE), unreachable);
  });

  test(`${name}: an answer that cannot be read rejects the list and the read, and no write reads one`, async () => {
    const { unreadable: repository } = await setup();
    await assert.rejects(repository.list('documents'), unreadable);
    await assert.rejects(repository.read(ONE), unreadable);
    await repository.save(ONE, 'x\n');
    await repository.create(TWO, 'x\n');
    await repository.move(ONE, 'documents/contract/three.md');
    await repository.remove(TWO);
  });
}
