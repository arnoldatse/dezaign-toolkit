// The promises of the CommentRepository port (toolkit/lib/app/comments/ports.ts), run on every implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { CommentDraft, CommentRepository } from '../../../dist/toolkit/lib/app/comments/ports.js';
import { refused, unreachable, unreadable } from './request-failures.mts';

export interface CommentWorld {
  /** with no comment */
  repository: CommentRepository;
  refused: CommentRepository;
  unreachable: CommentRepository;
  unreadable: CommentRepository;
  /** how many comments are held behind `refused`, read without the refusal */
  kept(): Promise<number>;
}

export const DRAFT: CommentDraft = { page: '/pages/home/', state: 'default', lang: 'en', anchor: { selector: '#a', marker: '', component: '', i18n: '', text: 'Buy', tag: 'button' }, body: 'Bigger' };

export function commentRepositoryContract(name: string, setup: () => Promise<CommentWorld>): void {
  test(`${name}: a comment is added open, edited, moved through its statuses with a note, and removed`, async () => {
    const { repository } = await setup();
    assert.deepEqual(await repository.list(), []);
    const { id, status, page, state, lang, anchor, body } = await repository.add(DRAFT);
    assert.deepEqual({ status, page, state, lang, anchor, body }, { status: 'open', ...DRAFT });
    assert.deepEqual((await repository.list()).map((comment) => comment.id), [id]);
    assert.equal((await repository.editText(id, 'Smaller')).body, 'Smaller');
    const done = await repository.setStatus(id, 'done', 'ok');
    assert.deepEqual([done.status, done.body, done.history.at(-1)?.status, done.history.at(-1)?.note], ['done', 'Smaller', 'done', 'ok']);
    await assert.rejects(repository.editText(id, 'Again'), refused);
    await repository.remove(id);
    assert.deepEqual(await repository.list(), []);
  });

  test(`${name}: a comment that is not there is refused`, async () => {
    const { repository } = await setup();
    await assert.rejects(repository.editText('C-999', 'x'), refused);
    await assert.rejects(repository.setStatus('C-999', 'done', ''), refused);
    await assert.rejects(repository.remove('C-999'), refused);
  });

  test(`${name}: a refusal lists no comment, even when there is one`, async () => {
    const world = await setup();
    await assert.rejects(world.refused.add(DRAFT), refused);
    assert.equal(await world.kept(), 1);
    assert.deepEqual(await world.refused.list(), []);
  });

  test(`${name}: out of reach, no comment is listed and every write is rejected as unreachable`, async () => {
    const { unreachable: repository } = await setup();
    assert.deepEqual(await repository.list(), []);
    await assert.rejects(repository.add(DRAFT), unreachable);
    await assert.rejects(repository.editText('C-001', 'x'), unreachable);
    await assert.rejects(repository.setStatus('C-001', 'done', ''), unreachable);
    await assert.rejects(repository.remove('C-001'), unreachable);
  });

  test(`${name}: an answer that cannot be read rejects the list and every write`, async () => {
    const { unreadable: repository } = await setup();
    await assert.rejects(repository.list(), unreadable);
    await assert.rejects(repository.add(DRAFT), unreadable);
    await assert.rejects(repository.editText('C-001', 'x'), unreadable);
    await assert.rejects(repository.setStatus('C-001', 'done', ''), unreadable);
    await assert.rejects(repository.remove('C-001'), unreadable);
  });
}
