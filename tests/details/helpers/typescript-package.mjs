// The real typescript package, watched: what the tests of the two adapters of details/typescript/ look at its programs with.

/** The real package, with every API it makes and its program kept in `made`; `override`: methods put on those APIs. */
export async function watched(made, override = {}) {
  const typescript = await import('typescript/async');
  class Watched extends typescript.API {
    constructor(options) {
      super(options);
      const api = Object.assign(this, override);
      made.push({ api, options, get program() { return this.seen; } });
      const connect = api.client.connect.bind(api.client);
      api.client.connect = async () => {
        await connect();
        made.at(-1).seen ??= api.client.process;
      };
    }
  }
  return { ...typescript, API: Watched };
}

/** Whether a child process has not ended. */
export const alive = (program) => program.exitCode === null && program.signalCode === null;

/** How many child processes keep Node alive. */
export const running = () => process.getActiveResourcesInfo().filter((name) => name === 'ProcessWrap').length;
