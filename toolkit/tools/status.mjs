// What is left to carry from the design into the project's backlog and its shared memory (when it keeps one).   npm run status
// Read it at the start of every design session, and before ending one. What is reported is decided in core/status.mjs.
import { CONTENT, TOOLKIT } from './paths.mjs';
import { runCommand } from './details/cli/failure.mjs';
import { runStatus } from './details/cli/status.mjs';

await runCommand(CONTENT, () => runStatus({ content: CONTENT, toolkit: TOOLKIT }));
