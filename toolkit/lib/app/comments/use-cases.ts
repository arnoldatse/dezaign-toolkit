// What the person does with the review comments.
import type { CommentStatus, ReviewComment } from '../../core/review-comment.js';
import type { CommentDraft, CommentRepository } from './ports.js';

export class ListCommentsUseCase {
  readonly #comments: CommentRepository;

  constructor(comments: CommentRepository) {
    this.#comments = comments;
  }

  execute(): Promise<ReviewComment[]> {
    return this.#comments.list();
  }
}

export class AddCommentUseCase {
  readonly #comments: CommentRepository;

  constructor(comments: CommentRepository) {
    this.#comments = comments;
  }

  execute(draft: CommentDraft): Promise<ReviewComment> {
    return this.#comments.add(draft);
  }
}

export class EditCommentTextUseCase {
  readonly #comments: CommentRepository;

  constructor(comments: CommentRepository) {
    this.#comments = comments;
  }

  execute(id: string, text: string): Promise<ReviewComment> {
    return this.#comments.editText(id, text);
  }
}

export class SetCommentStatusUseCase {
  readonly #comments: CommentRepository;

  constructor(comments: CommentRepository) {
    this.#comments = comments;
  }

  execute(id: string, status: CommentStatus, note: string): Promise<ReviewComment> {
    return this.#comments.setStatus(id, status, note);
  }
}

export class DeleteCommentUseCase {
  readonly #comments: CommentRepository;

  constructor(comments: CommentRepository) {
    this.#comments = comments;
  }

  execute(id: string): Promise<void> {
    return this.#comments.remove(id);
  }
}
