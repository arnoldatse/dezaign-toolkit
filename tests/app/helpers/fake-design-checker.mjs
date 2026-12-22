// The fake of the DesignChecker port (app/deliver/ports.mjs): the verdict is given, `events` gets "check" for each run.
export class FakeDesignChecker {
  constructor(result = { passed: true, output: '' }, events = []) {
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
