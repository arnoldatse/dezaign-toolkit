// A secret leaves a delivery through the environment of git and the private file only: not in an error (message, params, cause),
// a line said, a question asked, the arguments of a program, what a commit held, nor another file of the design.
import assert from 'node:assert/strict';
import type { DeliverWorld } from './deliver-world.mts';

// the user names the tests send a secret with: the header of a request holds `name:secret` in base64
const USER_NAMES = ['x-access-token', 'ana'];

/** `secrets`: the secrets typed or saved in the test; `error`: the one the run ended with. */
export function assertNoSecret(w: DeliverWorld, secrets: readonly string[], error: (Error & { params?: unknown }) | null = null): void {
  const sent = w.commits.flatMap((commit) => [...commit.files.values()].map((bytes) => new TextDecoder().decode(bytes)));
  const kept = [...w.design.files].filter(([path]) => path !== '.dezaign-credentials').map(([, bytes]) => new TextDecoder().decode(bytes));
  const shown = JSON.stringify([
    error && [String(error.message), error.params, String(error.cause), String(error.stack)],
    w.output.lines,
    w.prompt.questions,
    w.runner.calls.map((call) => [call.command, call.args, call.cwd]),
    sent,
    kept,
  ]);
  for (const secret of secrets) {
    const forms = [secret, encodeURIComponent(secret), ...USER_NAMES.map((name) => Buffer.from(`${name}:${secret}`).toString('base64'))];
    assert.deepEqual(forms.filter((form) => shown.includes(form)), [], 'a secret is shown');
  }
}
