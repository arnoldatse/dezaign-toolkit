// The use case of `npm run status` (behavior of status.mjs of 0.1.x): what is left to carry from the design into the project's
// backlog and its shared memory. The rules (what is reported, the lines) are in core/status.mjs; the journal and the comments are
// read through the use cases of their features, given by the constructor. The lines are written to the Output port as they are
// made, so that the lines before a failure are written all the same (the journal is read, its changes are written, then the comments).
import { cleaningAdvice } from '../../core/comments.mjs';
import { changeSectionLines, reviewSectionLines } from '../../core/status.mjs';

/** @typedef {import('../journal/use-cases.mjs').ReadChangesUseCase} ReadChangesUseCase (type only: the use case is injected) */
/** @typedef {import('../journal/use-cases.mjs').ReadDecisionsUseCase} ReadDecisionsUseCase (type only: the use case is injected) */
/** @typedef {import('../comments/use-cases.mjs').ListCommentsUseCase} ListCommentsUseCase (type only: the use case is injected) */

export class ReportStatusUseCase {
  /** @param {{ readChanges: ReadChangesUseCase, readDecisions: ReadDecisionsUseCase, listComments: ListCommentsUseCase, clock: import('../ports.mjs').Clock, output: import('../ports.mjs').Output }} ports */
  constructor({ readChanges, readDecisions, listComments, clock, output }) {
    this.readChanges = readChanges;
    this.readDecisions = readDecisions;
    this.listComments = listComments;
    this.clock = clock;
    this.output = output;
  }

  /** @returns {Promise<void>} the lines are written to `output`, in order (a line may start with a newline) */
  async execute() {
    const changes = await this.readChanges.execute();
    const decisions = await this.readDecisions.execute();
    for (const line of changeSectionLines(changes)) this.output.write(line);
    const comments = await this.listComments.execute();
    for (const line of reviewSectionLines({ decisions, comments, advice: cleaningAdvice(comments, this.clock.now()) })) this.output.write(line);
  }
}
