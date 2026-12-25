// A comment of /__comments as the front-end reads it: the same fields, so it is given as it is (parsed, not checked).
import type { Comment } from '../../../tools/app/comments/use-cases.mjs';
import type { ReviewComment } from '../../core/review-comment.js';

export const toReviewComment = (comment: Comment): ReviewComment => comment;
