// The review comments: the use cases and the contract of their repository, on its fake.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AddCommentUseCase, DeleteCommentUseCase, EditCommentTextUseCase, ListCommentsUseCase, SetCommentStatusUseCase } from '../../dist/toolkit/lib/app/comments/use-cases.js';
import { commentRepositoryContract, DRAFT } from './helpers/comment-repository-contract.mts';
import { FakeCommentRepository } from './helpers/front-fakes.mts';

const commentsOf = (server: 'up' | 'refusing' | 'down' | 'unreadable') => Object.assign(new FakeCommentRepository(), { server });
commentRepositoryContract('the fake comments', async () => {
  // the refusing one holds a comment already: a refused write keeps nothing
  const refused = commentsOf('up');
  await refused.add(DRAFT);
  refused.server = 'refusing';
  const kept = async () => {
    refused.server = 'up';
    const comments = await refused.list();
    refused.server = 'refusing';
    return comments.length;
  };
  return { repository: commentsOf('up'), refused, unreachable: commentsOf('down'), unreadable: commentsOf('unreadable'), kept };
});

test('each use case does its one operation and gives what the repository gives', async () => {
  const comments = new FakeCommentRepository();
  const list = new ListCommentsUseCase(comments);
  const { id } = await new AddCommentUseCase(comments).execute(DRAFT);
  assert.equal((await new EditCommentTextUseCase(comments).execute(id, 'Smaller')).body, 'Smaller');
  const resolved = await new SetCommentStatusUseCase(comments).execute(id, 'resolved', 'see');
  assert.deepEqual([resolved.status, resolved.history], ['resolved', [{ on: '2026-12-23', by: 'owner', status: 'resolved', note: 'see' }]]);
  assert.deepEqual((await list.execute()).map((comment) => [comment.id, comment.body]), [[id, 'Smaller']]);
  await new DeleteCommentUseCase(comments).execute(id);
  assert.deepEqual(await list.execute(), []);
});

test('a use case passes the refusal of the repository on', async () => {
  const comments = new FakeCommentRepository();
  comments.server = 'refusing';
  await assert.rejects(new AddCommentUseCase(comments).execute(DRAFT), { message: 'No.' });
});
