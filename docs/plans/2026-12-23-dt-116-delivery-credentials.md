# DT-116: `deliver` asks for the credentials when they are needed, or reads them in a local file that is never published

## 1. Plan

- **Goal**: `design.json` keeps only the address. When git cannot sign in by itself, `deliver` and `deliver pull` ask for a token, or a user name and a password, and use them for that run only. The person can save them in `.dezaign-credentials`, which is git-ignored and never delivered, packaged or served.
- **Branch**: `feat/DT-116-delivery-credentials`.
- **Plan file**: `docs/plans/2026-12-23-dt-116-delivery-credentials.md`
- **Side**: back-end only, no front-end contract. About 350 source lines plus tests (estimate).

| Unit | Source files | Status |
|---|---|---|
| 1 core | `core/credentials.mts` (new), `core/layout.mts`, `core/delivery.mts`, `core/setup.mts` | done, committed (`40423cd`) |
| 2 app | `app/ports.mts`, `app/deliver/{ports,errors,sign-in(new),use-cases}.mts` | done, committed (`f78cde9`) |
| 3 details | `details/system/{prompt,process-runner}.mts`, `details/fs/project-files.mts`, `details/http/static.mts`, `details/composition-commands.mts` | coded, tests green, review to do |
| End of side | root `.gitignore`, `package.json` `files`, `scripts/dev/lib/rules.mts` and its tests, e2e, docs, shipped skill | coded, tests green; squash, end-of-side review and manual test to do |

All paths are under `toolkit/tools/` unless they start elsewhere. The review of each unit reads the uncommitted diff (`git diff HEAD`, `git add -N .`). One commit per unit, only once its guardians are clean.

### What I verified
Local HTTP server, invented secrets, isolated git configuration. Windows with git 2.56, except where Linux is named.

| Checked | Result |
|---|---|
| No credential, `GIT_TERMINAL_PROMPT=0` | exit 128, `could not read Username for '<origin>': terminal prompts disabled` (same on Linux, git 2.43) |
| Wrong credential | `Authentication failed for '…'` |
| Forbidden | `The requested URL returned error: 403` |
| Helper given by `-c`, secret read from the environment | clone and push work, with `%`, `/`, `@` and `é` in the secret. On Linux the server received the right credential (sign-in only, no full clone there) |
| Where the secret appears | not in `GIT_TRACE` (it prints the helper text with the variable names), the clone's `.git/config`, or the `GIT_TRACE_CURL` file (checked for the base64 form) |
| `-c credential.helper=` first | the person's own helpers, general or per address, are not called: nothing is stored or erased in their manager |
| Helper scoped to one origin | a request to another origin did not receive the secret |
| Public repository | the clone needs nothing and **only the push fails**: the push needs the same handling as the clone |
| Clone refused, then run again in the same folder | works; git leaves the folder empty |
| `readline` with a silent output, `terminal: true` | typed text is not echoed, backspace works (simulated input, not a real terminal) |

**Existing exposure this ticket must close**: from the code (`http/static.mts`, not run), the local server serves any file of the design folder, so `GET /.dezaign-credentials` would return the secrets.

**Not verified**: the window of Git Credential Manager, macOS, a real GitHub or GitLab account.

## 2. Decisions

| # | Decision | Reason, and what was set aside |
|---|---|---|
| D1 | **Order**: saved entry for this address; else git's own sign-in; else ask | A saved entry is an explicit choice. Git first keeps today's working setups unchanged, with its encrypted manager. |
| D2 | **Needed** = git's error matches one of the three messages above. The network commands run with `LC_ALL=C` so the text is stable | A 404 is not a match: git cannot tell a private repository from a wrong address. |
| D3 | **Which addresses**: `https://`, and `http://` on `localhost`, `127.0.0.1`, `[::1]` only | A secret never travels in clear. ssh, local paths, other `http://` and an address that already holds a password behave as today. |
| D4 | **Passing it**: an inline helper with `-c`, the secret in two environment variables, only on `clone` and `push` | Askpass needs an executable file on Windows. `GIT_CONFIG_COUNT` would overwrite the person's own. A URL would be stored in the clone. |
| D5 | **File**: `<design folder>/.dezaign-credentials` (next to `design.json`), JSON keyed by origin | If a pull or a colleague changes the address in `design.json`, the secret does not follow to another host. |
| D6 | **Reserved pattern `.dezaign-*`** for every private local file, now and later | Arnold's simple rule, without excluding `.agents/`, `.gitkeep` or `.delivery/`. Nothing uses this prefix today. |
| D7 | **Token user name** = `x-access-token` | From general knowledge, GitHub, GitLab and Azure accept any name with a personal token. Where a host requires a given name (some Bitbucket or deploy tokens), choose "user name and password" and give the token as the password. |
| D8 | **No terminal, or `--yes`**: never asks. File or git's sign-in, else stop | `--yes` already means "goes on without asking". |
| D9 | **A refused saved entry never falls back in silence** to another identity | With a terminal it is said, then asked. Otherwise the run stops. |
| D10 | **One question per repository**; a refused answer stops the run | Nothing was sent; the person runs it again. |
| D11 | **Saving is offered at the end of a successful run**, only for credentials git accepted, never in a dry run | A question between the push and the delivery record could lose the record. |
| D12 | **Ignore**: `init` and `adopt` add `<dir>/.dezaign-*` to the repository's `.gitignore`. When saving, `git check-ignore` is asked; if the file is not ignored, the rule goes in `<design folder>/.gitignore`, then it is checked again | Covers projects installed before this version. If it is still not ignored, nothing is saved. |
| D13 | **A credentials file tracked by git stops the run** | It is already in the history: remove it and revoke. |

**Decision proxy (2026-12-23)**: recommendation A confirmed for the three questions of section 7, with two additions, their wording in `core/credentials.mts`:
- when a token is refused, `delivery-sign-in-refused` also says that some hosts need a given user name: run again, choose "user name and password", and give the token as the password (`signInRefusedMessage(origin, credential, fromFile, gitSaid)`; unit 2 uses it in `app/deliver/errors.mts`);
- when saving adds the ignore rule to `<design folder>/.gitignore`, one output line names the file changed (`ignoreRuleAddedLine(path)`; unit 2 says it).

File format:
```json
{
  "https://github.com": { "token": "…" },
  "https://git.example.com": { "username": "…", "password": "…" }
}
```

## 3. Implementation guide

### Unit 1, core

**`layout.mts`**
- `LAYOUT.credentials = '.dezaign-credentials'`
- `PRIVATE_FILES = '.dezaign-*'`
- `isPrivateName(name)`: lower-cased name, the HFS+ ignored characters left out, starts with `.dezaign-` (a Windows short name is left to `realpath` in unit 3)

**`credentials.mts`** (pure)
```ts
export interface Credential { username: string; password: string }
export type CredentialKind = 'token' | 'password'
export const TOKEN_USER = 'x-access-token'
export function signInOrigin(address: string): string | null      // D3; drops a user name alone, null if it holds a password or if the host is not written as it is read (non-ASCII)
export function kindAnswer(answer: string): CredentialKind | null // t/token, p/password, else null
export function credentialOf(kind, username, secret): Credential | null // null if empty or holding \0, \r, \n; pasted secret trimmed
export function savedCredential(text: string, origin: string): Credential | null
export function withSavedCredential(text: string | null, origin: string, credential: Credential): string
export const NETWORK_ENVIRONMENT  // frozen: GIT_TERMINAL_PROMPT '0', LC_ALL 'C'
export function helperArguments(origin: string): string[]
export function helperEnvironment(credential: Credential): Record<string, string>
export function needsSignIn(gitSaid: string, origin: string): boolean // a "could not read ... for '<address>'" counts for the same origin only
export function withoutSecret(text: string, credential: Credential | null): string
export function withPrivateRule(ignoreText: string): string
```
- `helperArguments` gives exactly:
  `['-c', 'credential.helper=', '-c', 'credential.<origin>.helper=!f() { test "$1" = get && printf \'username=%s\\npassword=%s\\n\' "$DEZAIGN_GIT_USERNAME" "$DEZAIGN_GIT_PASSWORD"; }; f']`
  (`\n` stays a backslash and an `n`: `printf` reads it).
  For an `http:` origin (this machine only) it adds `'-c', 'http.<origin>.proxy='` (CR-113).
- `savedCredential`: drop a leading byte order mark, parse, accept only a plain object, read the origin with `Object.hasOwn`. An entry is `{token}` or `{username, password}`, non-empty texts. Any other shape is the damaged-file error.
- `withSavedCredential` keeps the other entries and ends with a newline. It writes `{token}` when the user name is `TOKEN_USER`.

**`delivery.mts`**: `isDeliverable` also refuses a path with a private segment. It is used on both sides, so `deliver`, `pull` and `toolkit` never send, read or overwrite such a file.

**`setup.mts`**
- `isTemplateFile` refuses private names.
- `missingIgnoreLines(text, dir, inside, path)` adds `${path}/${PRIVATE_FILES}` (the normalised path: git applies no `./design/...`); the two older lines keep `dir` (Debt ticket).
- The `withIgnoreBlock` comment becomes: `# Dezaign Toolkit: the screenshots made by dezaign shoot and the private files (.dezaign-*) are never committed`

### Exact messages (built in `core/credentials.mts`, errors in `app/deliver/errors.mts`)

| Case | Text |
|---|---|
| Question | `git could not sign in to <origin>. Give a token (t), or a user name and a password (p)? Used for this run only. Anything else stops. [t/p] ` |
| Fields | `Token (not shown): ` · `User name: ` · `Password (not shown): ` |
| Saved entry refused, said before the question | `<origin> refused what .dezaign-credentials holds for it.` |
| Offer | `Save it for <origin> in <absolute path>? Plain text, readable by who can read your files; ignored by git and never delivered. [y/N] ` |
| Saved | `Saved in .dezaign-credentials (ignored by git). Remove the file to forget it.` |
| Not ignored | `Not saved: git does not ignore .dezaign-credentials here. Add .dezaign-* to .gitignore, then try again.` |
| Write failed | `Not saved: .dezaign-credentials could not be written (<code>).` |
| `delivery-sign-in-needed` | `git could not sign in to <origin>, and nobody can be asked here (no terminal, or --yes). Sign in with git, run npx dezaign deliver in a terminal without --yes, or write .dezaign-credentials next to design.json: { "<origin>": { "token": "…" } } or { "<origin>": { "username": "…", "password": "…" } }. Keep it out of git (.dezaign-* in .gitignore).` |
| `delivery-sign-in-refused` | `<origin> refused <the token \| the user name and password \| what .dezaign-credentials holds for it>:\n<what git said>` |
| `delivery-sign-in-stopped` | `stopped: no credentials were given.` |
| `delivery-credentials-damaged` | `.dezaign-credentials is not valid: { "https://host": { "token": "…" } } or { "https://host": { "username": "…", "password": "…" } } is expected. Its content is not shown.` |
| `delivery-credentials-tracked` | `.dezaign-credentials is tracked by git: run git rm --cached on it, ignore it (.dezaign-*), and revoke what it holds if it was ever committed.` |

For a damaged file, keep no cause: the parser's error quotes the file (exception noted in CR-89). No message, `params` or cause holds a secret. `signInRefusedMessage` passes git's text through `withoutSecret`, then `withoutCredentials` (a user name or token in the address).

### Unit 2, app

**`app/ports.mts`**
- `RunOptions.env?: Record<string, string>`: added to the environment of that run only.
- `Prompt.askSecret(question): Promise<string>`: like `ask`, nothing typed is shown.

**`app/deliver/ports.mts`**: `PrivateFiles { writePrivate(path, text): Promise<void> }`: a file only its owner can read, where the system allows it.

**`app/deliver/sign-in.mts`**: class `GitSignIn({ design, privateFiles, runner, prompt, output })`, made once per run (the use case object must keep no credential between two runs).
```ts
run(clone: { cwd: string; url: string }, command: string[], mayAsk: boolean): Promise<ProcessResult>
offerToSave(): Promise<void>
```
`run` in pseudo-code:
```
origin = signInOrigin(url);  null -> runner.run('git', command, { cwd }) as today
known = accepted in this run for the origin, else the saved entry (tracked check first)
result = known ? with helper : with NETWORK_ENVIRONMENT only
not needsSignIn(result, origin) -> return it (success or another failure)
!mayAsk -> known came from the file ? refused : needed
known came from the file -> say it was refused
ask -> null: stopped
result = with helper;  still needsSignIn -> refused
success -> remember for the origin, and as "to offer"
```
- The file is read only when an address needs it, at most once per run.
- Tracked check: `git ls-files -- .dezaign-credentials` in the design folder. Any output means tracked; a non-zero status means no repository, go on.
- `offerToSave`: ask; `git check-ignore --quiet --no-index -- .dezaign-credentials`; if not 0, read `<design>/.gitignore` with `readToEdit`, write it with the rule, check again. Status 128 (no repository) after the rule is written: save. Then `writePrivate`. A system error (it has a `code`) is only said.

**`use-cases.mts`**
- `clone` and `push` go through `GitSignIn`. All other git commands stay on `gitOk`, without the secret.
- `mayAsk = prompt.interactive && !flags.has('--yes')`
- `offerToSave` runs after the last group of `inClones`, only when the work succeeded, it is not a dry run, and `mayAsk`.
- `gitFailedError` gets the command **without** the `-c` arguments, and git's text through `withoutSecret`.
- `app/setup/use-cases.mts`: the comments of the template copy and of `ignoreFiles` also name the private files.
- `SIGN_IN_ADVICE` (`core/delivery.mts`): say that `deliver` asks, or reads `.dezaign-credentials`, with the tests that pin the text.

**Changed by the review of unit 2, round 1** (these replace the texts and the two bullets above):

| Case | Text |
|---|---|
| Git's reason, said before the question, after the refused saved entry | `git said:\n<what git said>` |
| `delivery-sign-in-needed` | the text of the table, then a new line and git's reason |
| Offer, when the file already holds the origin | `Save it for <origin> in <absolute path>? It replaces what the file holds for it. Plain text, …` |
| Write failed | `Not saved: <file> could not be read or written (<code \| path not allowed>).` |
| A refusal of the toolkit while saving | `Not saved: <its message>` |
| Git cannot check | `Not saved: git could not check .dezaign-credentials here:\n<what git said>` |

- The tracked check is `git ls-files -- :(icase).dezaign-credentials`. It and `check-ignore` run with `LC_ALL=C`. Only 128 with `not a git repository (or any` means no repository. Anything else is unknown: when saving, nothing is written and it is said; when reading, the run goes on.
- After a delivery, saving never fails the run for an expected error (a `DesignError`, a system error, `Path not allowed`): one line, then the next origin. A defect is thrown.

### Unit 3, details
- **`prompt.mts`**: `askSecret` writes the question itself, then uses `readline` with an output that drops everything, `terminal: true`, `historySize: 0`, and writes a newline at the end. Same Ctrl-C and Ctrl-D handling as `ask`.
- **`process-runner.mts`**: `env: { ...this.env, ...env }` for the child. The program lookup keeps `this.env`.
- **`project-files.mts`**: `writePrivate` goes through `writablePath`, opens with mode `0o600`, applies `chmod 0o600` before writing. Do not use `replaceFile`: a killed write would leave the secret in a temporary file whose name `.dezaign-*` does not match.
- **`static.mts`**: a file whose real name (`realpath.native`) is private is not found. The real name matters: a link, or a Windows short name (`DEZAIG~1`), would pass a check on the URL.
- **`composition-commands.mts`**: the same `FsProjectFiles(content)` is `design` and `privateFiles` (already so since unit 2).
- **Added by the end-of-side review, round 1**: the file adapters reach a private file only by a path that names it (`links.mts`), so a link of another name is never delivered or served; no script is compiled from a private source and the documents list leaves private files out; the exclusions cover any depth (`!**/.dezaign-*`, `<design>/**/.dezaign-*`, `.dezaign-*` in any case in `rules.mts`).
- **Added while coding unit 3**: `writePrivate` also refuses a target that is a symbolic link, even one that stays inside the design folder (`Path not allowed`). Otherwise an untracked `.dezaign-credentials` linked to a delivered file would put the secret there. The port comment says it.
- **`static.mts`** checks every segment of the real path below a served root, so a file in a `.dezaign-*` folder is not served either.

### End of side
- `.dev-agents/skills/dezaign-toolkit-conventions/SKILL.md`: "it never writes credentials anywhere" (section 3) becomes: it writes a credential only in `.dezaign-credentials`, if the person accepts, never in design.json, the clone, a delivery or a message; add `credentials` to its list of core modules, and to the "back-end core" line of `docs/ARCHITECTURE.md`.
- `.agents/skills/design-toolkit/SKILL.md`, "the toolkit stores none": same correction.
- Root `.gitignore`: add `.dezaign-*` (it is delivered with `toolkit`, so cloned layouts get the rule).
- `package.json` `files`: add `!content/.dezaign-*`. `NEVER_SHIPPED` in `scripts/dev/lib/rules.mts`: refuse it too, tested in `tests/tooling/rules.test.mts`.
- Docs: `docs/ARCHITECTURE.md` (ports table, delivery section), shipped skill `design-toolkit` ("Delivering the design", folder tree), header of `toolkit/tools/deliver.mts`. In the skill: an agent never asks for a secret in the chat and never opens this file.

## 4. Likely mistakes

| Problem | Do this |
|---|---|
| Handling only the clone | The push of a public repository is the first command refused; test it apart |
| Secret in a thrown error | Check message, `params`, cause and all output lines for the secret in one test helper |
| `git add` or `commit` given the environment | Only `clone` and `push`: the person's hooks run on the others. Clone and push hooks can still see it, as any program of the person: write this limit in `ARCHITECTURE.md` |
| The fake runner reads `args[0]` as the verb | Skip the leading `-c <value>` pairs in `deliver-world.mjs` |
| `adopt` with a `.gitignore` in both `design/` and `design/content/` | Existing refusal `setup-adopt-clash`, clear enough: leave it, document it |
| Windows has no 0600 mode | The file inherits the folder's rights: say it in the docs, skip the mode test there with a reason (CR-66) |

## 5. Tests

- **Core** (`npm run test:core`): every accepted and refused origin; both kinds plus a refused answer; damaged shapes, `__proto__` as an origin, byte order mark; exact helper arguments; the three git messages plus a 404 and an ssh refusal; `isDeliverable` on `ui/.dezaign-x`, `.agents/x`, `.gitkeep`; ignore lines; layout entry read.
- **App** (`npm run test:app`): file used first; git first with no file; asked at the clone; asked at the push only; token, then password; refused twice; refused file with and without a terminal; `--yes`; stopped; two repositories on one host (asked once) and on two hosts (never crossed); dry run never offers to save; save with the rule present, missing, overridden; write failure; tracked file; `pull`; ssh and local paths unchanged.
- **Details** (`npm run test:details`): `askSecret` shows nothing; `env` reaches the child and is gone at the next run; `writePrivate` in the path, link and git-folder suites (CR-27, CR-91), mode 0600 also over a 0644 file; the server gives 404 on an existing private file, by name, upper case and link.
- **E2E** (`npm run test:e2e`): a node HTTP server in front of `git http-backend` on 127.0.0.1 with an invented token. Saved file then a real delivery; no file and no terminal; wrong file. Assert the server log, both outputs, the pushed tree and the temporary folder hold no secret elsewhere.

## 6. For the guardians
- **Security**: no secret in arguments, stored addresses, messages, delivered files, package, server answers; scoped to one origin.
- **Clean architecture**: all wording in core (CR-22), no `process.env` in app, new port methods documented (CR-90).
- **Tests**: exact texts (CR-03); each refusal has a target that exists (CR-26).

**Out of scope**: giving the token to `gh` or `glab` for the pull request (they keep their own sign-in; without it the existing "branch sent, open it" line appears); a command to manage the file; encryption; refusing a password in the address for parts other than `ui` (DT-112's choice).

**Done**: the layer loop for each unit, squash, e2e, end-of-side review, then Arnold's manual test: a private GitHub repository with git signed out, once with a token, once saved, once with `--yes`.

## 7. Questions (for `decision-proxy` first)

My view: Arnold already settled the substance, so none needs to stop the work.

1. **When git can already sign in by itself, should `deliver` still ask?**
   - A (recommended): no, ask only when git fails. Nothing changes for people already set up. Drawback: git's own window may open first; closing it leads to our question.
   - B: always ask unless the file exists. Predictable, but a question at every delivery for people who need none.
2. **Name of the file and of the reserved family?**
   - A (recommended): `.dezaign-credentials`, family `.dezaign-*`. One simple rule, no clash with other tools.
   - B: `.dezaignrc`, closer to `.npmrc`, but it reads as ordinary settings, which people commit, and gives no family rule.
3. **An internal server on plain `http://`?**
   - A (recommended): the toolkit neither asks nor sends the saved credentials there; git's own sign-in still works.
   - B: allow it with a warning. More convenient on a company network, but the password is readable on that network.

## 8. Read
- **Ticket and method**: DT-116, `AGENTS.md`, `planner.md`, `plan-guide`, `docs/CONFORMITY-RULES.md` (CR-01 to CR-22 and CR-55 to CR-61 in full, titles or partial text for the rest), the delivery parts of `ARCHITECTURE.md`, the start of the DT-112 plan.
- **Code**: `app/deliver/*`, `app/setup/use-cases.mts`, `app/ports.mts`, `core/delivery.mts`, parts of `core/setup.mts` and `core/layout.mts`, `details/` (cli deliver, prompt, process runner, project files, replace-file, temp folders, static, routes, composition), `scripts/dev/lib/rules.mts`, `package.json`, `.gitignore`.
- **Tests**: `deliver-world`, the fake runner and prompt, the start of `tests/e2e/deliver.test.mjs`.
- `docs/JURISPRUDENCE.md` and `docs/FEATURES.md` do not exist in the repository.

The repository is unchanged (`git status` clean before and after). My test files were in the scratchpad and are removed.
