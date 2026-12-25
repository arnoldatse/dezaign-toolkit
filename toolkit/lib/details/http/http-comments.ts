// The review comments, through /__comments.
import type { Comment, EditCommentInput, SetStatusInput } from '../../../tools/app/comments/use-cases.mjs';
import type { CommentInput } from '../../../tools/core/comments.mjs';
import type { CommentDraft, CommentRepository } from '../../app/comments/ports.js';
import type { CommentStatus, ReviewComment } from '../../core/review-comment.js';
import { toReviewComment } from './comment-mapper.js';
import type { HttpClient, WriteMethod } from './http-client.js';

const COMMENTS_URL = '/__comments';

/** The body of a write, as the contract names its fields: the id is in the address, the author is the server's. */
type CommentRequest = CommentInput | Omit<EditCommentInput, 'id'> | Omit<SetStatusInput, 'id' | 'by'> | Record<string, never>;

/** Every comment, [] when the server refuses or cannot be reached: the one reading of them, for this repository and the design. */
export async function listComments(http: HttpClient): Promise<ReviewComment[]> {
  const comments = (await http.readOr(COMMENTS_URL, [])) as Comment[];
  return comments.map(toReviewComment);
}

export class HttpCommentRepository implements CommentRepository {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  list(): Promise<ReviewComment[]> {
    return listComments(this.#http);
  }

  add({ page, state, lang, anchor, body }: CommentDraft): Promise<ReviewComment> {
    return this.#write('POST', COMMENTS_URL, { page, state, lang, anchor, body } satisfies CommentInput);
  }

  editText(id: string, text: string): Promise<ReviewComment> {
    return this.#write('PATCH', `${COMMENTS_URL}/${id}`, { body: text } satisfies Omit<EditCommentInput, 'id'>);
  }

  setStatus(id: string, status: CommentStatus, note: string): Promise<ReviewComment> {
    return this.#write('PATCH', `${COMMENTS_URL}/${id}`, { status, note } satisfies Omit<SetStatusInput, 'id' | 'by'>);
  }

  // the comment removed is read all the same: an accepted answer that cannot be read rejects
  async remove(id: string): Promise<void> {
    await this.#write('DELETE', `${COMMENTS_URL}/${id}`, {});
  }

  async #write(method: WriteMethod, url: string, body: CommentRequest): Promise<ReviewComment> {
    return toReviewComment((await this.#http.write(method, url, body)) as Comment);
  }
}
