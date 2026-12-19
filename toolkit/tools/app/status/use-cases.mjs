// The use case of `npm run status` (behavior of status.mjs of 0.1.x): what is left to carry from the design into the project's
// backlog and its shared memory. The rules (what is reported, the lines) are in core/status.mjs; the journal and the comments are
// read through the use cases of their features, given by the constructor. The command prints the lines and exits.
import { cleaningAdvice } from '../../core/comments.mjs';
import { changeSectionLines, reviewSectionLines } from '../../core/status.mjs';

/** @typedef {import('../journal/use-cases.mjs').ReadChangesUseCase} ReadChangesUseCase (type only: the use case is injected) */
/** @typedef {import('../journal/use-cases.mjs').ReadDecisionsUseCase} ReadDecisionsUseCase (type only: the use case is injected) */
/** @typedef {import('../comments/use-cases.mjs').ListCommentsUseCase} ListCommentsUseCase (type only: the use case is injected) */

export class ReportStatusUseCase {
  /** @param {{ readChanges: ReadChangesUseCase, readDecisions: ReadDecisionsUseCase, listComments: ListCommentsUseCase, clock: import('../ports.mjs').Clock }} ports */
  constructor({ readChanges, readDecisions, listComments, clock }) {
    this.readChanges = readChanges;
    this.readDecisions = readDecisions;
    this.listComments = listComments;
    this.clock = clock;
  }

  /** @returns {Promise<{ lines: string[], exitCode: 0 }>} the lines to print, in order (a line may start with a newline) */
  async execute() {
    const changes = await this.readChanges.execute();
    const decisions = await this.readDecisions.execute();
    const lines = changeSectionLines(changes);
    const comments = await this.listComments.execute();
    lines.push(...reviewSectionLines({ decisions, comments, advice: cleaningAdvice(comments, this.clock.now()) }));
    return { lines, exitCode: 0 };
  }
}
