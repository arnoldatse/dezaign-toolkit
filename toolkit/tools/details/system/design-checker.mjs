// The DesignChecker port (app/deliver/ports.mjs): the check run as a child process of its own, as 0.1.x did (its exit code
// and what it printed).

/** @implements {import('../../app/deliver/ports.mjs').DesignChecker} */
export class ProcessDesignChecker {
  /**
   * @param {{ runner: import('../../app/ports.mjs').ProcessRunner, script: string }} options `script`: the absolute check
   *   command; `runner` runs node with the environment that names the design folder
   */
  constructor({ runner, script }) {
    this.runner = runner;
    this.script = script;
  }

  async run() {
    const result = await this.runner.run(process.execPath, [this.script]);
    return { passed: result.status === 0, output: result.stdout };
  }
}
