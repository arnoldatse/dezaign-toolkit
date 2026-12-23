# DT-112: `deliver` never sends a `design.json` that holds a credential

**Arnold's answer (Q1 = B, 2026-12-23):** no credential at all belongs in `design.json`. `deliver` refuses the `ui` part for a password, a token or a user name that may be one (`https://name@host/…`). An ssh address with a user name (`git@h:x`, `ssh://git@`) stays accepted.

# 1. Plan

- **Goal**: `deliver` refuses the `ui` part when an address in "delivery" holds a password, a token or a user name that may be one, and `check` warns.
- **Branch**: `fix/DT-112-token-in-delivery` (exists), based on `release/0.2.0`
- **Plan file**: `docs/plans/2026-12-23-dt-112-password-in-delivery.md`
- **Side**: back-end only, one part. No contract for the front-end.
- **Size (estimate)**: about 40 source lines, plus tests and docs.

| Unit | Files | Status |
|---|---|---|
| 1 core | `toolkit/tools/core/delivery.mts`, `toolkit/tools/core/check-design.mts`, `tests/core/delivery.test.mjs`, `tests/core/check-design.test.mjs` | done (0a36367) |
| 2 app | `toolkit/tools/app/deliver/errors.mts`, `toolkit/tools/app/deliver/use-cases.mts`, `tests/app/deliver.test.mjs`, `tests/app/check.test.mjs` | in review (round 1 applied) |
| End of side | `tests/e2e/deliver.test.mjs`, `docs/ARCHITECTURE.md`, `.agents/skills/design-toolkit/SKILL.md` | written, e2e green; end-of-side review to do |

`details` does not change: `runDeliver` already prints any `DesignError` as `deliver: <message>` and exits 1. Each unit has its own review loop on `git diff HEAD`. Nothing is committed before its guardians are CLEAN.

## Decided after round 1 of unit 2 (decision proxy, 2026-12-23)

- **D8. The whole of design.json is looked at** ([decision](https://app.notion.com/p/43f81c63584b8177af23d3d307bf7812)): passwords and tokens anywhere in the file, in `deliver ui` (refusal) and `check` (warning, exit 0, also with no "delivery"); a user name alone under "delivery" only. The text of the file is read too: a password, a token or a lone name that only the text holds (a key written twice) is refused, without its value. This widens the goal, D1, D2 and D6 above, and unit 1 (`core`).
- **D9. `folder`, path and `base`** ([decision](https://app.notion.com/p/43f81c63584b816ab194c291db3d7f0c)): `targetOf` refuses one that holds a password, a token or a lone name, on the text as written, for every part, `deliver` and `pull`, naming only the key.
- Conformity rule CR-112 added.

## What sends `design.json` (read in the code)

| Command | Sends it? | Action |
|---|---|---|
| `deliver ui`, or any list or `all` that includes `ui` | **yes**: `partFiles` adds `design.json` and `comments.json` for `ui` only | refuse |
| the same with `--yes` or `--no-pr` | **yes** | refuse; `--yes` does not bypass it |
| `deliver ui --dry-run` (flag or npm's option) | no, it only reads the clone | refuse too, so the dry run tells the truth |
| `deliver architecture`, `documents` | no | unchanged, even with a password in the address |
| `deliver all` when `ui` is off in "features" or absent here | no, `ui` is not selected | unchanged |
| `deliver toolkit` | no: `toolkit/`, `.agents/` and the root files only | unchanged |
| `deliver pull …` | no. `pull ui` writes their `design.json` here | never refused; the next `check` warns |
| `init`, `adopt`, `migrate` | no, local work only | none |

The whole file travels, so **every** address in it counts: `delivery.repository` and each `delivery.parts.<name>.repository`, including parts that are not asked for.

## Decisions

- **D1. Password or token** = the text before `@` contains `:` or `%3A` (any case), found with DT-60's pattern (`https://tok:@h` counts); or an http(s) address whose port is neither empty nor a number and that has an `@` later (IPv6 hosts and `https://github.com:org/repo` stay accepted); or an http(s) address with a non-empty query parameter whose name contains `token`, `password`, `passwd`, `secret` or `api_key`, any case. `git@h:x.git`, `ssh://git@h/x`, `https://h/a@b` and local paths do not count.
- **D2. A user name alone counts as a credential** (Q1 = B), whatever the protocol, unless the scheme just before `://` is `ssh`, `git+ssh` or `ssh+git` (`gcrypt::ssh://` too): `check` warns and `deliver` refuses the `ui` part. The rule names what is allowed (CR-111).
- **D3. The refusal comes after `cleanBaselines`, and before the check, the questions and the clone.** Old records are still cleaned when `ui` is refused, as DT-60 promises.
- **D4. When `ui` is asked with other parts, the whole run stops before anything is sent** (Q2).
- **D5. `check` gives a warning, never an error**, so its exit code stays 0 and the other parts can be delivered.
- **D6. No message shows the address**, only the key that holds it.
- **D7. Several parts asked** (decision proxy, Q2): the whole run stops before anything is sent.

# 2. Implementation guide

## Unit 1: core

**`core/delivery.mts`**

1. Name DT-60's pattern once and use it in `withoutCredentials`, with no change of behavior:
```ts
const USER_INFO = /((?<!\bfile):\/\/\/?|:\/\/)([^\t-\r /]+)@/gi;
export const withoutCredentials = (text: string) => text.replace(USER_INFO, '$1');
```
`cleanedBaseline` and `withoutSecretsOf` stay as they are.

2. Add after it:
```ts
export interface HeldCredentials { passwords: string[]; names: string[] }
export const SIGN_IN_ADVICE = 'Write the address without it and let git sign in (its credential manager, or an ssh key)';
export function heldCredentials(delivery: Delivery | undefined): HeldCredentials
```
- Every text under `delivery` is looked at, at any depth and under any key (stack, not recursion). The keys are key paths (`delivery.parts.ui.repository`, `[n]` in a list).
- Order: `delivery.repository`, then the file order.
- Key names are looked at by the same rule. A name that holds a credential is reported and written `<key with a credential>` in the paths (`shownName`, also used by the "unknown part" warning of `delivery.paths`), so messages and `params` are safe.
- A text goes to `passwords` by D1, otherwise to `names` if a user info is not behind an ssh scheme. Every step is linear (CR-103): only the few characters before `://` are read back, and the query is split.

**`core/check-design.mts`**, `deliveryProblems`: after the existing rules, push the password warnings, then the name warnings, one per key. Each key is shown through `printable(key)`; the sign-in sentence is `SIGN_IN_ADVICE` (also in unit 2's refusal). Import from `./delivery.mjs` (no cycle: `delivery.mts` does not import `check-design`). Exact texts:

- Password: `design.json: "<key>" holds a password or token: the deliver command refuses the ui part, which sends this file. Write the address without it and let git sign in (its credential manager, or an ssh key). If this file was ever committed or delivered with it, revoke it: git's history still holds it.`
- Name only: `design.json: "<key>" holds a user name that may be a password or token: the deliver command refuses the ui part, which sends this file. Write the address without it and let git sign in (its credential manager, or an ssh key). If it is a password or token and this file was ever committed or delivered with it, revoke it: git's history still holds it.`

**Tests** (`npm run test:core`, exact literals)
- `heldCredentials`, passwords: `https://ana:s3cr3t@h.test/x.git`, `https://ana:s3@cr3t@h.test/x`, `https:///ana:s3cr3t@h.test/x`, `HTTPS://…`, `https://s3cr3t:@h.test/x`, `ssh://ana:s3cr3t@h.test/x`, a password with `\u00A0`.
- Names: `http(s)`, `ftp`, `ftps`, `gcrypt::https`, `hg::https`, `persistent-https`, `xssh`.
- Neither: `git@h.test:a.git`, `ssh://git@h.test/x`, `git+ssh`, `ssh+git`, `gcrypt::ssh`, `ssh://git@h.test/https:x`, `https://h.test/a@b`, `file:///C:/a@b`, `C:/a@b`, `../dev`, `''`.
- `%3A` and `%3a` in ssh; `https://ana@h.test/?u=https://ana:s3cr3t@h.test/x` is a password.
- A port that is no number with an `@` later, and each secret query name, held; `https://h:80/a@b`, `https://h:/x`, IPv6, `https://github.com:org/repo` and `?ref=main` not held.
- Unexpected shapes and keys (a part as a text, a list, `host`, `url`, great depth); key names with a credential or a control character in the warnings.
- A clean top level with a password in the second of two `parts`; both levels at once (whole list, in order).
- Holding nothing: `undefined`, `null`, `parts: null`, `parts: { ui: null }`, `repository: 1`.
- `deliveryProblems`: both warnings word for word, `errors` empty, and no `s3cr3t` or `ana` in the result. The existing assertions stay unchanged.

## Unit 2: app

**`app/deliver/errors.mts`** (`keys`: those of `passwords`, then those of `names`, each through `printable(key)`, in the message and in `params`; the message ends its advice with `SIGN_IN_ADVICE`)
```ts
export const credentialInDesignError = (keys: string[]) => new DesignError('delivery-credential-in-design', …, { keys });
```
Exact message, keys quoted and joined by `, `:

`ui: this part sends design.json, where "delivery.repository" holds a password, a token or a user name that may be one: nothing was sent. Write the address without it and let git sign in (its credential manager, or an ssh key), then deliver again. The other parts can be delivered without ui. If design.json was ever committed or delivered with it, revoke it: git's history still holds it.`

**`app/deliver/use-cases.mts`**, in `DeliverDesignUseCase` only:
```ts
await this.work.cleanBaselines(run, parts);
this.#refuseCredential(run, parts);      // new
await this.#ensureCheckPasses(parts);

// the ui part sends design.json as it is: no credential of an address goes with it, whatever the options
#refuseCredential(run: Run, parts: string[]) {
  if (!parts.includes('ui')) return;
  const { passwords, names } = heldCredentials(run.delivery);
  const keys = [...passwords, ...names];
  if (keys.length) throw credentialInDesignError(keys);
}
```

**Existing tests that will break, and how to change them.** They deliver `ui` with a password in `design.json` (a test that delivers `ui` with `https://name@` breaks too, and changes the same way):
- Around line 722 (the address left out of messages) and the last ssh test: ask `documents` instead of `ui` in the deliveries and adapt the literals. Keep `pull ui` as it is.
- The old-record tests (from line 1192): make `oldWorld` and the direct uses of `SECRET_DELIVERY` use the clean default delivery and `REMOTE`. The old records keep `SECRET`, and cleaning does not depend on `design.json`.
- Do not weaken any assertion on `s3cr3t`.

**New tests** (`npm run test:from-app`)
- Refused for `ui`, `ui documents`, `all`, `ui --yes`, `ui --no-pr`, `ui --dry-run` and npm's dry run: exact code, message and keys. No check, question, clone, git call or write.
- `https://s3cr3t@…` (name only) with `ui`: refused, same code and message; `http://` too.
- Password only in `parts.documents.repository` while `ui` goes to a clean address: refused.
- `documents` alone, `toolkit` alone, and `all` with `features.ui: false`: delivered, and git receives the whole address.
- `pull ui` with a password: works.
- `ssh://git@…` and `git@h:x.git` with `ui`: delivered.
- A part name that holds a credential: neither the message nor `params` shows it.
- Order (CR-17): an old record of `ui` is cleaned and said, then the refusal comes although the check would fail. On a dry run nothing is written.
- `check` use case: a password and a name alone each give their warning and `exitCode` 0.

## End of side

- **e2e, real git, no network**:
  - Switch the existing credentials test (line 299) from `ui` to `documents`, including the damaged-record steps and the `.delivery/` file name.
  - Add `deliver ui --yes --no-pr` and `deliver ui --dry-run`: status 1, exact stderr, no `ana` or `s3cr3t` in the output, and no `design/*ui*` branch in the bare repository.
  - Add the `check` command on that copy: status 0, the warning shown, no secret.
- **`docs/ARCHITECTURE.md`**: replace the "Open leak" bullet (line 202) with the new behavior (a password, a token or a user name that may be one; ssh user names accepted), and this limit: still not detected: a password that starts with digits before a `/`, a space or a tab; a raw password in a non-http(s) address; an address with no scheme or a single slash; a query parameter of another name.
- **`SKILL.md`**, "Delivering the design", end of "Set up once": `Never write a password, a token or a user name that may be one in an address: the ui part sends design.json, so it is refused, and the check warns. An ssh address such as git@host:app.git is fine.`

## Anticipated problems

| Problem | Solution |
|---|---|
| `USER_INFO` is global, so `.test()` or `.exec()` would keep `lastIndex` | use only `replace` and `matchAll` |
| A guard on `run.asked` misses `all` | use the selected `parts` |
| Cleaning the delivered copy instead of refusing | no: the two copies would always differ, and a pull would remove the address's credentials here |
| `design.json` edited while a question waits | known limit, same as for the check: the config is read once at the start |

## Attention points for the guardians

- **Security**: every address is looked at; no message or `params` holds the address; CR-103 (linear pattern, no `\s` limit).
- **Conformity**: CR-07 (one factory), CR-22 (wording outside the use case), CR-77 (no `npm run` in the new messages).
- **Tests**: each guard (`ui` only, all addresses, name only in http(s), `ssh` accepted, dry run, after the cleaning) has a test that fails without it.

## Out of scope

- Still not detected: a password that starts with digits before a `/`, a space or a tab; a raw password in a non-http(s) address; an address with no scheme or a single slash; a query parameter of another name. DT-60's cleaning of the messages is unchanged.
- Cleaning git's history, or a secret already in the developers' copy (the messages say to revoke it).

## Done

- Per unit: L1, the layer's tests, the guardians until no Blocking or To fix is open, the dependent layers' tests, then the commit.
- Then the squash, the e2e tests, the end-of-side review and the pull request `fix(tools): a delivery never sends a credential written in design.json (DT-112)`.
- **Manual check**: put `https://ana:s3cr3t@…` in "delivery" of a throw-away design. `check` warns, `deliver ui --dry-run` refuses, and `deliver documents` goes on to the clone. Same with `https://s3cr3t@…`.
- **Pull request, "Breaking changes"**: whoever delivers `ui` with a password, a token or a user name in an http(s) address must remove it, move to git's own sign-in, and revoke a password or token already delivered.

# 3. Jurisprudence file

Not part of this ticket: DT-8 creates it.

# 4. Questions for Arnold (`decision-proxy` first)

**Answered:** Q1 = **B** (Arnold, 2026-12-23): no credential at all belongs in `design.json`. Q2 = **A** (D7). The text below is kept as asked.

**Q1. What should `deliver ui` do when the address holds only a name, `https://something@host/…`?**
It may be a harmless user name (some git hosts put one in the address they give) or a token (GitHub accepts this form). The toolkit cannot tell them apart. Option E as recorded only warns in `check`, but the ticket's title and Arnold's decision, as passed to me, speak of a token.
- **A. Strictly E**: `check` warns, `deliver` sends. Nobody with a plain user name is blocked, but a token alone still leaves, with no word from `deliver`.
- **B. (chosen) `deliver ui` refuses this form in http(s) too.** It closes the leak. People with a plain user name must delete `name@` once.
- **C. A, plus one line said by `deliver` before the clone.** It blocks nobody, but with `--yes` the token leaves anyway.

*Recommendation: B.* A pushed token cannot be taken back, while removing a name is one edit. Trade-off: it goes further than the recorded text of E, so it was not in the first guide. Change for B, now in the guide: the refusal also counts `names`, the refusal message says "a password, a token or a user name that may be one", the name-only warning says that `deliver` refuses, and the name-only delivery test is reversed.

**Q2. `deliver ui documents` or `deliver all` with a password: stop everything, or send the other parts?**
- **A. Stop before anything is sent (the guide)**: the message says the other parts can be delivered without `ui`. This is how the other refusals before the clone work, and no run is half done.
- **B. Skip `ui`, send the rest, and end with exit code 1.** It is the most literal reading of "refuses only the part", but it adds code (branch name, commit text, exit code) and a partial result that is easy to miss.

*Recommendation: A.* Trade-off: the person runs a second command.

# 5. Read

- **Method**: `planner.md`, `plan-guide`, `AGENTS.md`; in `docs/CONFORMITY-RULES.md`, most rule titles and the start of about 20 rules, not the whole file.
- **Notion**: DT-112, DT-60 Q1b (the text of option E), Jurisprudence.
- **Code**: `core/delivery.mts`, `core/check-design.mts`, `app/deliver/*`, `app/check/use-cases.mts`, `details/cli/deliver.mts`, `details/system/design-checker.mts`, `lib/core/design-config.ts`; for `init` and `adopt`, only searches in the setup files. For `migrate` I relied on its description (it moves the local layout) and did not open its code.
- **Tests**: `deliver-world.mjs` and the credential parts of the core, app and e2e delivery tests. I ran no test. I tried DT-60's pattern on 15 addresses, and it separates them as D1 says.
- **Docs**: the DT-60 plan, the delivery lines of `docs/ARCHITECTURE.md` and of the `design-toolkit` skill.

I changed no file; `git status` was clean before and after.
