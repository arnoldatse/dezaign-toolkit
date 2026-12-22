// The DesignChecker port (app/deliver/ports.mts): the check run as a child process of its own, as 0.1.x did (its exit code
// and what it printed).
import type { CheckOutcome, DesignChecker } from '../../app/deliver/ports.mjs';
import type { ProcessRunner } from '../../app/ports.mjs';

/** `script`: the absolute check command; `runner` runs node with the environment that names the design folder. */
export interface DesignCheckerOptions {
  runner: ProcessRunner;
  script: string;
}

export class ProcessDesignChecker implements DesignChecker {
  readonly runner: ProcessRunner;
  readonly script: string;

  constructor({ runner, script }: DesignCheckerOptions) {
    this.runner = runner;
    this.script = script;
  }

  async run(): Promise<CheckOutcome> {
    const result = await this.runner.run(process.execPath, [this.script]);
    return { passed: result.status === 0, output: result.stdout };
  }
}
