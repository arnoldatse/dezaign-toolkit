// The use cases of the review comments (comments.json, committed with the design): list, add, change the status, move the anchor,
// edit, delete, delete the old done ones. The rules are in core/comments.mts; the file is reached through the DesignFiles port.
// The owner's name in the history is given by the constructor: 0.1.x read design.json "owner" once at start, so the composition
// root reads it once (core/comments.mts ownerOf) and gives it to the use cases that write it.
import * as core from '../../core/comments.mjs';
import { LAYOUT } from '../../core/layout.mjs';
import { parsedJson } from '../../core/tree.mjs';
import { jsonText } from '../shared/files.mjs';
import type { AnchorProblem, Comment, CommentInput, CommentsFile } from '../../core/comments.mjs';
import type { Clock, ClockPorts, DesignFiles, FilesPorts } from '../ports.mjs';
import type { CheckAnchorsUseCase, ComputeAnchorUseCase } from '../anchors/use-cases.mjs';

export type { Comment };

const FILE = LAYOUT.commentsFile;

// what the file holds is not checked
const commentsIn = (text: string | null): Comment[] => {
  const file: CommentsFile = parsedJson(FILE, text ?? '{"comments":[]}');
  return file.comments ?? [];
};

/** The comments of the design, [] when there is no comments.json. */
const readComments = async (files: DesignFiles) => commentsIn(await files.read(FILE));

/** `readComments` for a use case that saves them: the file must be UTF-8 (`readToEdit`). */
const readCommentsToEdit = async (files: DesignFiles) => commentsIn(await files.readToEdit(FILE));

const save = (files: DesignFiles, comments: Comment[]) => files.write(FILE, jsonText({ comments }));

export interface OwnerPorts extends ClockPorts {
  /** the design owner, written in the history of the comments */
  owner: string;
}

export interface SetStatusInput {
  id: string;
  status: string;
  /** the owner when not given (undefined only, as 0.1.x) */
  by?: string | undefined;
  note?: unknown;
}

export interface MoveAnchorInput {
  id: string;
  anchor: CommentInput['anchor'];
  note?: string;
}

export interface EditCommentInput {
  id: string;
  body: unknown;
}

export interface CommentIdInput {
  id: string;
}

export interface OldDoneInput {
  days?: number;
}

export interface ReviewInput {
  /** `all`, or a status */
  which: string;
}

/** One step of a review: the comments, or the advice. */
export type ReviewStep = { comments: Comment[]; advice?: undefined } | { comments?: undefined; advice: string };

export interface ReanchorInput {
  id: string;
  selector: string;
  note?: string;
}

/** What the re-anchoring needs: the use cases it chains. */
export interface ReanchorUseCases {
  listComments: ListCommentsUseCase;
  computeAnchor: ComputeAnchorUseCase;
  moveCommentAnchor: MoveCommentAnchorUseCase;
}

export class ListCommentsUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  execute(): Promise<Comment[]> {
    return readComments(this.files);
  }
}

export class AddCommentUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;
  readonly owner: string;

  constructor({ files, clock, owner }: OwnerPorts) {
    this.files = files;
    this.clock = clock;
    this.owner = owner;
  }

  /** Takes the body, the page, the state, the language and the anchor of the new comment, and gives the comment. */
  async execute(input: CommentInput): Promise<Comment> {
    core.checkCommentText(input.body);
    core.checkCommentPage(input.page);
    const comments = await readCommentsToEdit(this.files);
    const comment = core.newComment(comments, input, { today: this.clock.today(), owner: this.owner });
    comments.push(comment);
    await save(this.files, comments);
    return comment;
  }
}

export class SetCommentStatusUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;
  readonly owner: string;

  constructor({ files, clock, owner }: OwnerPorts) {
    this.files = files;
    this.clock = clock;
    this.owner = owner;
  }

  async execute({ id, status, by, note = '' }: SetStatusInput): Promise<Comment> {
    core.checkStatus(status);
    const comments = await readCommentsToEdit(this.files);
    const comment = core.applyStatus(comments, id, status, { by: by === undefined ? this.owner : by, note }, this.clock.today());
    await save(this.files, comments);
    return comment;
  }
}

/** An agent moves a comment onto the element that now stands for its original one. */
export class MoveCommentAnchorUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;

  constructor({ files, clock }: ClockPorts) {
    this.files = files;
    this.clock = clock;
  }

  async execute({ id, anchor, note = '' }: MoveAnchorInput): Promise<Comment> {
    const comments = await readCommentsToEdit(this.files);
    const comment = core.applyAnchor(comments, id, anchor, note, this.clock.today());
    await save(this.files, comments);
    return comment;
  }
}

/** The owner changes the text of a comment while it is open. */
export class EditCommentUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;
  readonly owner: string;

  constructor({ files, clock, owner }: OwnerPorts) {
    this.files = files;
    this.clock = clock;
    this.owner = owner;
  }

  async execute({ id, body }: EditCommentInput): Promise<Comment> {
    core.checkCommentText(body);
    const comments = await readCommentsToEdit(this.files);
    const comment = core.applyEdit(comments, id, body, { today: this.clock.today(), owner: this.owner });
    await save(this.files, comments);
    return comment;
  }
}

/** The owner deletes a comment. */
export class DeleteCommentUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  /** Gives the comment removed. */
  async execute({ id }: CommentIdInput): Promise<Comment> {
    const comments = await readCommentsToEdit(this.files);
    const removed = core.removeComment(comments, id);
    await save(this.files, comments);
    return removed;
  }
}

/** Deletes the comments done more than `days` days ago (after the owner's OK). */
export class DeleteOldDoneCommentsUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;

  constructor({ files, clock }: ClockPorts) {
    this.files = files;
    this.clock = clock;
  }

  /** Gives the comments removed. */
  async execute({ days = core.CLEAN_AFTER_DAYS }: OldDoneInput = {}): Promise<Comment[]> {
    const comments = await readCommentsToEdit(this.files);
    const removed = core.oldDone(comments, days, this.clock.now());
    await save(this.files, comments.filter((comment) => !removed.includes(comment)));
    return removed;
  }
}

/**
 * The comments listed by `npm run comments`, then the advice to clean the old done ones, from one read of comments.json: first
 * `{ comments }`, then `{ advice }`. The advice is computed only after the comments were taken: a damaged done comment
 * fails it, and the list is already said (0.1.x).
 */
export class ReviewCommentsUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;

  constructor({ files, clock }: ClockPorts) {
    this.files = files;
    this.clock = clock;
  }

  async *execute({ which }: ReviewInput): AsyncGenerator<ReviewStep> {
    const all = await readComments(this.files);
    yield { comments: core.commentsShown(all, which) };
    yield { advice: core.cleaningAdvice(all, this.clock.now()) };
  }
}

/** What `DeleteOldDoneCommentsUseCase` would delete (nothing is changed). */
export class PreviewOldDoneCommentsUseCase {
  readonly files: DesignFiles;
  readonly clock: Clock;

  constructor({ files, clock }: ClockPorts) {
    this.files = files;
    this.clock = clock;
  }

  async execute({ days = core.CLEAN_AFTER_DAYS }: OldDoneInput = {}): Promise<Comment[]> {
    return core.oldDone(await readComments(this.files), days, this.clock.now());
  }
}

/** The comments not done whose element is lost or changed. */
export class CheckCommentAnchorsUseCase {
  readonly listComments: ListCommentsUseCase;
  readonly checkAnchors: CheckAnchorsUseCase;

  constructor({ listComments, checkAnchors }: { listComments: ListCommentsUseCase; checkAnchors: CheckAnchorsUseCase }) {
    this.listComments = listComments;
    this.checkAnchors = checkAnchors;
  }

  async execute(): Promise<AnchorProblem[]> {
    return this.checkAnchors.execute({ comments: await this.listComments.execute() });
  }
}

/** Moves a comment onto the element the selector finds on its page. A comment that is not there is refused before any page is opened. */
export class ReanchorCommentUseCase {
  readonly listComments: ListCommentsUseCase;
  readonly computeAnchor: ComputeAnchorUseCase;
  readonly moveCommentAnchor: MoveCommentAnchorUseCase;

  constructor({ listComments, computeAnchor, moveCommentAnchor }: ReanchorUseCases) {
    this.listComments = listComments;
    this.computeAnchor = computeAnchor;
    this.moveCommentAnchor = moveCommentAnchor;
  }

  async execute({ id, selector, note = '' }: ReanchorInput): Promise<Comment> {
    const comment = (await this.listComments.execute()).find((item) => item.id === id);
    if (!comment) throw core.commentMissingError(id);
    return this.moveCommentAnchor.execute({ id, anchor: await this.computeAnchor.execute({ comment, selector }), note });
  }
}
