// The real typescript package, watched: what the tests of the two adapters of details/typescript/ look at its programs with.

import type { ChildProcess } from 'node:child_process';

// the internals of the package's API the watch reads: its client, which starts the program
type Internals = { client: { connect: () => Promise<void>; process: ChildProcess } };
/** One API made, and its program once it has connected. */
export type Made = { api: Internals; options: unknown; seen?: ChildProcess; readonly program: ChildProcess };

/** The real package, with every API it makes and its program kept in `made`; `override`: methods put on those APIs. */
export async function watched(made: Made[], override: Record<string, unknown> = {}) {
  const typescript = await import('typescript/async');
  class Watched extends typescript.API {
    constructor(options?: ConstructorParameters<typeof typescript.API>[0]) {
      super(options);
      // the client of the API is private to the package
      const api = Object.assign(this, override) as unknown as Internals;
      // a program is read only once it has connected
      made.push({ api, options, get program() { return this.seen; } });
      const connect = api.client.connect.bind(api.client);
      api.client.connect = async () => {
        await connect();
        // `!`: this API was pushed before it could connect
        made.at(-1)!.seen ??= api.client.process;
      };
    }
  }
  return { ...typescript, API: Watched };
}

/** Whether a child process has not ended. */
export const alive = (program: Pick<ChildProcess, 'exitCode' | 'signalCode'>) => program.exitCode === null && program.signalCode === null;

/** How many child processes keep Node alive. */
export const running = () => process.getActiveResourcesInfo().filter((name) => name === 'ProcessWrap').length;
