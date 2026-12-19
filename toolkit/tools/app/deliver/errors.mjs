// The errors of the delivery (ADR-0001 D5): one factory per code; the message is the text of 0.1.x, which the command printed after
// `deliver: ` before it stopped with exit code 1. The errors of the request (no "delivery" in design.json, an unknown part, ...) are
// the ones of core/delivery.mjs.
import { DesignError } from '../../core/errors.mjs';
import { noLocalPart, withoutCredentials } from '../../core/delivery.mjs';

/** @param {string} part @param {boolean} pulling */
export const noLocalPartError = (part, pulling) => new DesignError('delivery-no-local-part', noLocalPart(part, pulling), { part, pulling });
/** @param {'pull' | 'deliver'} action */
export const nothingToDoError = (action) => new DesignError('delivery-nothing-to-do', `nothing to ${action}.`, { action });
/** @param {string[]} errors the lines of the check that start with `error` */
export const checkFailedError = (errors) => new DesignError('delivery-check-failed', `npm run check fails: fix the design first.\n${errors.join('\n')}`, { errors });
/** The owner said no to the open changes or comments. */
export const stoppedOpenError = () => new DesignError('delivery-stopped-open', 'stopped: nothing was sent.');
/** The owner said no to a pull that replaces files here. */
export const stoppedPullError = () => new DesignError('delivery-stopped-pull', 'stopped: nothing changed here.');
/** The owner said no to replacing a copy this repository never delivered nor pulled. */
export const stoppedReplaceError = () => new DesignError('delivery-stopped-replace', 'stopped: nothing was sent (npm run deliver -- pull <part> brings their version here).');
/** @param {string} question a question that nobody can answer (no terminal, no --yes) */
export const needsYesError = (question) => new DesignError('delivery-needs-yes', `${question}\nRun again with --yes to go on (an agent asks the owner first).`, { question });
/** @param {string} reason why git did not start */
export const gitMissingError = (reason) => new DesignError('delivery-git-missing', `git is needed (${reason})`, { reason });
/** @param {string[]} command the arguments given to git @param {string} output what git said (the user name and token of a repository URL are left out of both) */
export const gitFailedError = (command, output) => new DesignError('delivery-git-failed', `git ${command.map(withoutCredentials).join(' ')} failed:\n${withoutCredentials(output)}`, { command: command.map(withoutCredentials), output: withoutCredentials(output) });
/** @param {string} part @param {string[]} touched the targets that changed in the developers' copy */
export const copyChangedError = (part, touched) => new DesignError('delivery-copy-changed', `${part}: the developers' copy changed since the last delivery or pull (${touched.length} file(s)):\n${touched.slice(0, 30).map((target) => `  ${target}`).join('\n')}\nBring it here first: npm run deliver -- pull ${part}`, { part, touched });

/**
 * The refusals that leave the temporary clone where it is, as in 0.1.x (it ended the process with these inside the `try` that removed
 * the clone). Every other error removes it. Frozen (CR-09).
 */
export const KEEPS_CLONE = Object.freeze(['delivery-copy-changed', 'delivery-needs-yes', 'delivery-stopped-pull', 'delivery-stopped-replace', 'delivery-git-missing', 'delivery-git-failed']);
