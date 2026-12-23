// The errors of the delivery (ADR-0001 D5): one factory per code; the message is the text of 0.1.x, which the command printed after
// `deliver: ` before it stopped with exit code 1. The errors of the request (no "delivery" in design.json, an unknown part, ...) are
// the ones of core/delivery.mts.
import { DesignError } from '../../core/errors.mjs';
import { printable } from '../../core/check-design.mjs';
import { SIGN_IN_ADVICE, noLocalPart, withoutCredentials, withoutSecretsOf } from '../../core/delivery.mjs';
import { LAYOUT } from '../../core/layout.mjs';
import { SIGN_IN_STOPPED_MESSAGE, TRACKED_MESSAGE, signInNeededMessage, signInRefusedMessage } from '../../core/credentials.mjs';
import type { Credential } from '../../core/credentials.mjs';

export const noLocalPartError = (part: string, pulling: boolean) => new DesignError('delivery-no-local-part', noLocalPart(part, pulling), { part, pulling });
export const nothingToDoError = (action: 'pull' | 'deliver') => new DesignError('delivery-nothing-to-do', `nothing to ${action}.`, { action });
/** `errors`: the lines of the check that start with `error`. */
export const checkFailedError = (errors: string[]) => new DesignError('delivery-check-failed', `npm run check fails: fix the design first.\n${errors.join('\n')}`, { errors });
/** The owner said no to the open changes or comments. */
export const stoppedOpenError = () => new DesignError('delivery-stopped-open', 'stopped: nothing was sent.');
/** The owner said no to a pull that replaces files here. */
export const stoppedPullError = () => new DesignError('delivery-stopped-pull', 'stopped: nothing changed here.');
/** `kept`: what the folder here holds that the pull does not delete, so that it cannot take their file's place. */
export const folderInTheWayError = (part: string, target: string, kept: string[]) => new DesignError('delivery-folder-in-the-way', `${part}: ${target} is a file in the developers' repository and a folder here that holds what the pull does not delete (${kept.join(', ')}): move it away, then pull again.`, { part, target, kept });
/** The owner said no to replacing a copy this repository never delivered nor pulled. */
export const stoppedReplaceError = () => new DesignError('delivery-stopped-replace', 'stopped: nothing was sent (npm run deliver -- pull <part> brings their version here).');
/** `question`: one that nobody can answer (no terminal, no --yes). */
export const needsYesError = (question: string) => new DesignError('delivery-needs-yes', `${question}\nRun again with --yes to go on (an agent asks the owner first).`, { question });
/** `reason`: why git did not start. */
export const gitMissingError = (reason: string) => new DesignError('delivery-git-missing', `git is needed (${reason})`, { reason });
/**
 * The arguments given to git and what git said (the user name and token of a repository URL are left out of both; `address`: the one
 * of the repository, whose password a program may repeat without its scheme).
 */
export const gitFailedError = (command: string[], output: string, address: string) => {
  const args = command.map(withoutCredentials);
  const said = withoutSecretsOf(output, address);
  return new DesignError('delivery-git-failed', `git ${args.join(' ')} failed:\n${said}`, { command: args, output: said });
};
/** git cannot sign in to `origin` and nobody can be asked. */
export const signInNeededError = (origin: string, gitSaid: string) => new DesignError('delivery-sign-in-needed', signInNeededMessage(origin, gitSaid), { origin });
/** `fromFile`: the credential is the one the file keeps. Neither the message nor the params hold a secret. */
export const signInRefusedError = (origin: string, credential: Credential, fromFile: boolean, gitSaid: string) =>
  new DesignError('delivery-sign-in-refused', signInRefusedMessage(origin, credential, fromFile, gitSaid.trimEnd()), { origin, fromFile });
export const signInStoppedError = () => new DesignError('delivery-sign-in-stopped', SIGN_IN_STOPPED_MESSAGE);
export const credentialsTrackedError = () => new DesignError('delivery-credentials-tracked', TRACKED_MESSAGE);
/** `keys`: where design.json holds a credential, as key paths. Only the keys are said, never what they hold. */
export const credentialInDesignError = (keys: string[]) => {
  const shown = keys.map(printable);
  return new DesignError('delivery-credential-in-design', `ui: this part sends design.json, where ${shown.map((key) => `"${key}"`).join(', ')} holds a password, a token or a user name that may be one: nothing was sent. ${SIGN_IN_ADVICE}, then deliver again. The other parts can be delivered without ui. If design.json was ever committed or delivered with it, revoke it: git's history still holds it.`, { keys: shown });
};
/** design.json writes a credential under a key that a later one replaces. Nothing of it is said. */
export const hiddenCredentialInDesignError = () => new DesignError('delivery-hidden-credential', `ui: this part sends design.json, where a key is written twice and a value that is not read holds a password, a token or a user name that may be one: nothing was sent. Write each key once. ${SIGN_IN_ADVICE}, then deliver again. The other parts can be delivered without ui. If design.json was ever committed or delivered with it, revoke it: git's history still holds it.`);
/** The record of a part is not JSON. Neither its text nor the parser's message, which quotes it, is said: it may hold a password. */
export const baselineDamagedError = (part: string, cause: SyntaxError) => new DesignError('delivery-baseline-damaged', `${LAYOUT.delivery}/${part}.json is not valid JSON: restore it from git, or remove it. It may hold a user name, password or token of the repository address.`, { part }, { cause });
/** `touched`: the targets that changed in the developers' copy. */
export const copyChangedError = (part: string, touched: string[]) => new DesignError('delivery-copy-changed', `${part}: the developers' copy changed since the last delivery or pull (${touched.length} file(s)):\n${touched.slice(0, 30).map((target) => `  ${target}`).join('\n')}\nBring it here first: npm run deliver -- pull ${part}`, { part, touched });
/**
 * `path`: a folder of a part, in the developers' repository, that is listed there and is not one that can be reached (a link that
 * leads outside it or nowhere, or a file). What a link leads to is never named.
 */
export const partUnreachableError = (part: string, path: string) => new DesignError('delivery-part-unreachable', `${part}: ${path} in the developers' repository is not a folder that can be reached (a link that leads outside it or nowhere, or a file): put a folder there, or remove it`, { part, path });
