// The use cases of the review comments (comments.json, committed with the design): list, add, change the status, move the anchor,
// edit, delete, delete the old done ones. The rules are in core/comments.mjs; the file is reached through the DesignFiles port.
// The owner's name in the history is given by the constructor: 0.1.x read design.json "owner" once at start, so the composition
// root reads it once (core/comments.mjs ownerOf) and gives it to the use cases that write it.
import * as core from '../../core/comments.mjs';
import { LAYOUT } from '../../core/layout.mjs';
import { jsonText } from '../shared/files.mjs';

const FILE = LAYOUT.commentsFile;

/** The comments of the design, [] when there is no comments.json. */
async function readComments(files) {
  return JSON.parse((await files.read(FILE)) ?? '{"comments":[]}').comments ?? [];
}

const save = (files, comments) => files.write(FILE, jsonText({ comments }));

/** @typedef {import('../../core/comments.mjs').Comment} Comment */
/** @typedef {import('../anchors/use-cases.mjs').CheckAnchorsUseCase} CheckAnchorsUseCase (type only: the use case is injected) */
/** @typedef {import('../anchors/use-cases.mjs').ComputeAnchorUseCase} ComputeAnchorUseCase (type only: the use case is injected) */

export class ListCommentsUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @returns {Promise<Comment[]>} */
  execute() {
    return readComments(this.files);
  }
}

export class AddCommentUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles, clock: import('../ports.mjs').Clock, owner: string }} ports */
  constructor({ files, clock, owner }) {
    this.files = files;
    this.clock = clock;
    this.owner = owner;
  }

  /** @param {object} input the body, the page, the state, the language and the anchor of the new comment @returns {Promise<Comment>} */
  async execute(input) {
    core.checkCommentText(input.body);
    core.checkCommentPage(input.page);
    const comments = await readComments(this.files);
    const comment = core.newComment(comments, input, { today: this.clock.today(), owner: this.owner });
    comments.push(comment);
    await save(this.files, comments);
    return comment;
  }
}

export class SetCommentStatusUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles, clock: import('../ports.mjs').Clock, owner: string }} ports */
  constructor({ files, clock, owner }) {
    this.files = files;
    this.clock = clock;
    this.owner = owner;
  }

  /** @param {{ id: string, status: string, by?: string, note?: string }} input by: the owner when not given (undefined only, as 0.1.x) @returns {Promise<Comment>} */
  async execute({ id, status, by, note = '' }) {
    core.checkStatus(status);
    const comments = await readComments(this.files);
    const comment = core.applyStatus(comments, id, status, { by: by === undefined ? this.owner : by, note }, this.clock.today());
    await save(this.files, comments);
    return comment;
  }
}

/** An agent moves a comment onto the element that now stands for its original one. */
export class MoveCommentAnchorUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles, clock: import('../ports.mjs').Clock }} ports */
  constructor({ files, clock }) {
    this.files = files;
    this.clock = clock;
  }

  /** @param {{ id: string, anchor: object, note?: string }} input @returns {Promise<Comment>} */
  async execute({ id, anchor, note = '' }) {
    const comments = await readComments(this.files);
    const comment = core.applyAnchor(comments, id, anchor, note, this.clock.today());
    await save(this.files, comments);
    return comment;
  }
}

/** The owner changes the text of a comment while it is open. */
export class EditCommentUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles, clock: import('../ports.mjs').Clock, owner: string }} ports */
  constructor({ files, clock, owner }) {
    this.files = files;
    this.clock = clock;
    this.owner = owner;
  }

  /** @param {{ id: string, body: string }} input @returns {Promise<Comment>} */
  async execute({ id, body }) {
    core.checkCommentText(body);
    const comments = await readComments(this.files);
    const comment = core.applyEdit(comments, id, body, { today: this.clock.today(), owner: this.owner });
    await save(this.files, comments);
    return comment;
  }
}

/** The owner deletes a comment. */
export class DeleteCommentUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ id: string }} input @returns {Promise<Comment>} the comment removed */
  async execute({ id }) {
    const comments = await readComments(this.files);
    const removed = core.removeComment(comments, id);
    await save(this.files, comments);
    return removed;
  }
}

/** Deletes the comments done more than `days` days ago (after the owner's OK). */
export class DeleteOldDoneCommentsUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles, clock: import('../ports.mjs').Clock }} ports */
  constructor({ files, clock }) {
    this.files = files;
    this.clock = clock;
  }

  /** @param {{ days?: number }} [input] @returns {Promise<Comment[]>} the comments removed */
  async execute({ days = core.CLEAN_AFTER_DAYS } = {}) {
    const comments = await readComments(this.files);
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
  /** @param {{ files: import('../ports.mjs').DesignFiles, clock: import('../ports.mjs').Clock }} ports */
  constructor({ files, clock }) {
    this.files = files;
    this.clock = clock;
  }

  /** @param {{ which: string }} input `all`, or a status @returns {AsyncGenerator<{ comments?: Comment[], advice?: string }>} */
  async *execute({ which }) {
    const all = await readComments(this.files);
    yield { comments: core.commentsShown(all, which) };
    yield { advice: core.cleaningAdvice(all, this.clock.now()) };
  }
}

/** What `DeleteOldDoneCommentsUseCase` would delete (nothing is changed). */
export class PreviewOldDoneCommentsUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles, clock: import('../ports.mjs').Clock }} ports */
  constructor({ files, clock }) {
    this.files = files;
    this.clock = clock;
  }

  /** @param {{ days?: number }} [input] @returns {Promise<Comment[]>} */
  async execute({ days = core.CLEAN_AFTER_DAYS } = {}) {
    return core.oldDone(await readComments(this.files), days, this.clock.now());
  }
}

/** The comments not done whose element is lost or changed. */
export class CheckCommentAnchorsUseCase {
  /** @param {{ listComments: ListCommentsUseCase, checkAnchors: CheckAnchorsUseCase }} useCases */
  constructor({ listComments, checkAnchors }) {
    this.listComments = listComments;
    this.checkAnchors = checkAnchors;
  }

  async execute() {
    return this.checkAnchors.execute({ comments: await this.listComments.execute() });
  }
}

/** Moves a comment onto the element the selector finds on its page. A comment that is not there is refused before any page is opened. */
export class ReanchorCommentUseCase {
  /** @param {{ listComments: ListCommentsUseCase, computeAnchor: ComputeAnchorUseCase, moveCommentAnchor: MoveCommentAnchorUseCase }} useCases */
  constructor({ listComments, computeAnchor, moveCommentAnchor }) {
    this.listComments = listComments;
    this.computeAnchor = computeAnchor;
    this.moveCommentAnchor = moveCommentAnchor;
  }

  /** @param {{ id: string, selector: string, note?: string }} input @returns {Promise<Comment>} */
  async execute({ id, selector, note = '' }) {
    const comment = (await this.listComments.execute()).find((item) => item.id === id);
    if (!comment) throw core.commentMissingError(id);
    return this.moveCommentAnchor.execute({ id, anchor: await this.computeAnchor.execute({ comment, selector }), note });
  }
}
