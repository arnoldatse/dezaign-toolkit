// The fake of the DesignChecker port (app/deliver/ports.mts): the verdict is given, `events` gets "check" for each run.
import type { CheckOutcome, DesignChecker } from '../../../dist/toolkit/tools/app/deliver/ports.mjs';

export class FakeDesignChecker implements DesignChecker {
  result: CheckOutcome;
  events: string[];
  calls: number;

  constructor(result: CheckOutcome = { passed: true, output: '' }, events: string[] = []) {
    this.result = result;
    this.events = events;
    this.calls = 0;
  }

  async run() {
    this.events.push('check');
    this.calls += 1;
    return this.result;
  }
}
