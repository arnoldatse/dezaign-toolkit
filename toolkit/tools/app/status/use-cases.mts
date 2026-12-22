// The use case of `npm run status` (behavior of status.mjs of 0.1.x): what is left to carry from the design into the project's
// backlog and its shared memory. The rules (what is reported, the lines) are in core/status.mts; the journal and the comments are
// read through the use cases of their features, given by the constructor. The lines are written to the Output port as they are
// made, so that the lines before a failure are written all the same (the journal is read, its changes are written, then the comments).
import { cleaningAdvice } from '../../core/comments.mjs';
import { changeSectionLines, reviewSectionLines } from '../../core/status.mjs';

import type { ReadChangesUseCase, ReadDecisionsUseCase } from '../journal/use-cases.mjs';
import type { ListCommentsUseCase } from '../comments/use-cases.mjs';
import type { Clock, Output } from '../ports.mjs';

export interface ReportStatusPorts {
  readChanges: ReadChangesUseCase;
  readDecisions: ReadDecisionsUseCase;
  listComments: ListCommentsUseCase;
  clock: Clock;
  output: Output;
}

export class ReportStatusUseCase {
  readonly readChanges: ReadChangesUseCase;
  readonly readDecisions: ReadDecisionsUseCase;
  readonly listComments: ListCommentsUseCase;
  readonly clock: Clock;
  readonly output: Output;

  constructor({ readChanges, readDecisions, listComments, clock, output }: ReportStatusPorts) {
    this.readChanges = readChanges;
    this.readDecisions = readDecisions;
    this.listComments = listComments;
    this.clock = clock;
    this.output = output;
  }

  /** The lines are written to `output`, in order (a line may start with a newline). */
  async execute(): Promise<void> {
    const changes = await this.readChanges.execute();
    const decisions = await this.readDecisions.execute();
    for (const line of changeSectionLines(changes)) this.output.write(line);
    const comments = await this.listComments.execute();
    for (const line of reviewSectionLines({ decisions, comments, advice: cleaningAdvice(comments, this.clock.now()) })) this.output.write(line);
  }
}
