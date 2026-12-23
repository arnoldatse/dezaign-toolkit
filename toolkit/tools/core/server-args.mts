// Pure rules of the local server's command line: the port asked. No I/O.
import { readArguments, unknownArgumentError } from './command-line.mjs';
import type { AcceptedArguments } from './command-line.mjs';

const HINT = 'options: --port <number>, -p <number>, or the number alone';
const SERVER_ARGUMENTS: AcceptedArguments = { values: { '--port': '4400', '-p': '4400' }, hint: HINT };
const JOINED_PORT = '--port=';

// `--port=4400` is read as `--port 4400`, the one option that may be written so
const splitJoinedPort = (arg: string) => (arg.startsWith(JOINED_PORT) ? ['--port', arg.slice(JOINED_PORT.length)] : [arg]);

/**
 * The port asked on the command line (--port 4400, --port=4400, -p 4400, or a bare 4400; the last one wins), else in PORT
 * when not empty, else 4300. Null when the value is not a whole number from 1 to 65535. Any other argument, and an option
 * without its value, is refused.
 * @param environment the PORT variable
 */
export function portAsked(args: string[], environment: string | undefined): number | null {
  let value: string | undefined;
  for (const argument of readArguments(args.flatMap(splitJoinedPort), SERVER_ARGUMENTS)) {
    if ('option' in argument) value = argument.value;
    else if (/^\d+$/.test(argument.word)) value = argument.word;
    else throw unknownArgumentError(argument.word, HINT);
  }
  value ??= environment || '4300';
  const port = Number(value);
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : null;
}
