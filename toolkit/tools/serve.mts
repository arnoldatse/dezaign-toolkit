// Local server of the design folder, on the loopback only; typescript is loaded at the first .ts asked.
//   npm run serve [-- --port 4400]      (default 4300) then open http://localhost:4300/
//   The port: --port 4400, --port=4400, -p 4400 or a bare 4400; else the PORT environment variable; else 4300. Any other argument
//   is refused.
// The server and its routes are in details/http/, the use cases they call are wired by details/composition.mts.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isArgumentRefusal } from './core/command-line.mjs';
import { portAsked } from './core/server-args.mjs';
import { runCommand } from './details/cli/failure.mjs';
import { composeServer } from './details/composition.mjs';
import { listen } from './details/http/server.mjs';

import { ARCHITECTURE, CONTENT, DOCUMENTS, ROOT, TOOLKIT, UI } from './paths.mjs';
// The design lives in content/ (tools/paths.mts: design/ when the toolkit is installed as a package): design.json and
// comments.json at its root (the whole project), the UI design in content/ui/ (pages, components, tokens, texts, wireframes, journal), the architecture in content/architecture/
// (diagrams, shapes, documents), the documents in content/documents/ (features, plans…). The toolkit around it is in
// toolkit/. A URL is looked up in toolkit/, then in content/ui/, then in content/: /lib/runtime.js serves
// toolkit/lib/runtime.js, /pages/home/ serves content/ui/pages/home/, /documents/x.md serves content/documents/x.md.
// The spaces of the UI design are folders of content/ui/ (lib/spaces.js): /client/web/pages/home/ serves
// content/ui/client/web/pages/home/.
// Copying content/ into another toolkit moves the whole design; replacing toolkit/ updates the toolkit without touching it.
export { ARCHITECTURE, CONTENT, DOCUMENTS, ROOT, TOOLKIT, UI };

// wired when this module loads, as 0.1.x read design.json then: a design.json that is not JSON stops the program. runCommand
// keeps the error's cause out of the crash text: the parser's message quotes the file (DT-113)
const { openAnswer } = await runCommand(CONTENT, () => composeServer({ content: CONTENT, toolkit: TOOLKIT }));
// one session, never closed: the compiler ends with the process
const { answer } = openAnswer();

export const startServer = (port = 4300) => listen(answer, port);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let port: number | null;
  try {
    port = portAsked(process.argv.slice(2), process.env.PORT);
  } catch (error) {
    if (!isArgumentRefusal(error)) throw error;
    console.error(`serve: ${error.message}`);
    process.exit(1);
  }
  if (port === null) {
    console.error('The port must be a whole number from 1 to 65535: npm run serve -- --port 4400');
    process.exit(1);
  }
  await startServer(port).catch((error: NodeJS.ErrnoException) => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already used: choose another one (npm run serve -- --port ${port + 1})` : `Cannot serve on port ${port}: ${error.message}`);
    process.exit(1);
  });
  console.log(`Design served on http://localhost:${port}/ (the board; the comments are /comments/, the preferences /preferences/)`);
}
