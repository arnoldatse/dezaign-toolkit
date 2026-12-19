// Pure rules of the local server's command line: the port asked. No I/O.

/**
 * The port asked on the command line (--port 4400, --port=4400, -p 4400, or a bare 4400; the last one wins), else in PORT
 * when not empty, else 4300.
 * @param {string[]} args
 * @param {string | undefined} environment the PORT variable
 * @returns {number | null} null when the value is not a whole number from 1 to 65535
 */
export function portAsked(args, environment) {
  let value;
  args.forEach((arg, index) => {
    if (arg === '--port' || arg === '-p') value = args[index + 1];
    else if (arg.startsWith('--port=')) value = arg.slice('--port='.length);
    else if (/^\d+$/.test(arg) && args[index - 1] !== '--port' && args[index - 1] !== '-p') value = arg;
  });
  value ??= environment || '4300';
  const port = Number(value);
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : null;
}
