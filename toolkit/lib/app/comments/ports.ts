// The review comments, for the Comment mode and the comments screen.
import type { Anchor, CommentStatus, ReviewComment } from '../../core/review-comment.js';

export interface CommentDraft {
  page: string;
  state: string;
  lang: string;
  anchor: Anchor;
  body: string;
}

/** An answer that is accepted but cannot be read (not JSON) rejects with the error of the reading, for every method. */
export interface CommentRepository {
  /** every comment; [] when the server refuses or cannot be reached */
  list(): Promise<ReviewComment[]>;
  /** Gives the new comment, open. This and the three below reject with RefusedError or UnreachableError; those three refuse an unknown id. */
  add(draft: CommentDraft): Promise<ReviewComment>;
  /** Refused too when the comment is not open. */
  editText(id: string, text: string): Promise<ReviewComment>;
  /** Writes the change in the history of the comment, with the note. */
  setStatus(id: string, status: CommentStatus, note: string): Promise<ReviewComment>;
  remove(id: string): Promise<void>;
}

/** The question of the comments screen and of the Comment mode. */
export interface CommentQuestions {
  /** false when the person cancels */
  confirmDelete(id: string): Promise<boolean>;
}
