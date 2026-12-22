// Reads the design journal: the decisions of DECISIONS.md and the changes of changes/DC-*.md (content/ui/). The rules are in
// core/journal.mjs, the reading in app/journal/use-cases.mjs.
import { CONTENT, TOOLKIT } from './paths.mjs';
import { composeDesign } from './details/composition.mjs';
import { runCommand } from './details/cli/failure.mjs';

export { CHANGE_FIELDS, journalErrors } from './core/journal.mjs';

export const readChanges = () => runCommand(CONTENT, async () => (await composeDesign({ content: CONTENT, toolkit: TOOLKIT })).readChanges.execute());

export const readDecisions = () => runCommand(CONTENT, async () => (await composeDesign({ content: CONTENT, toolkit: TOOLKIT })).readDecisions.execute());
