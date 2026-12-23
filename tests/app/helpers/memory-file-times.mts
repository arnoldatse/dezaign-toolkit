// The in-memory fake of the FileTimes port (toolkit/tools/app/ports.mts): the time of each file is given by the test, and a file it does
// not know has none. It is NOT tied to the design: a time can be given for a file the design lacks, and a file of the design can have none
// (a test of "a file that went away" gives the design the file and these times no time for it). It refuses a path the port does not
// allow, as the fakes of the design do (helpers/confined.mts).
import { confined } from './confined.mts';
import type { FileTimes } from '../../../dist/toolkit/tools/app/ports.mjs';

export class MemoryFileTimes implements FileTimes {
  times: Map<string, number>;

  /** `times`: milliseconds since 1970, by path */
  constructor(times: Record<string, number> = {}) {
    this.times = new Map(Object.entries(times));
  }

  async modifiedAt(path: string) {
    confined(path);
    return this.times.get(path) ?? null;
  }
}
