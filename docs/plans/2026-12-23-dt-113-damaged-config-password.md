# DT-113: a damaged `design.json` never shows its text

## 1. Plan

- **Goal**: when `design.json` or another config the toolkit parses is not valid JSON, no console line and no HTTP answer quotes it.
- **Branch / base**: `fix/DT-113-damaged-config-password`, from `release/0.2.0`.
- **Plan file**: `docs/plans/2026-12-23-dt-113-damaged-config-password.md`.
- **Ticket**: DT-113 (P2, S). Back-end only, one part. There is no contract for the front-end.
- **Size**: about 20 source lines, plus tests and docs.

| Unit | Source | Tests | Status |
|---|---|---|---|
| 1 core | `toolkit/tools/core/errors.mts`, `core/tree.mts`, `core/comments.mts` | `tests/core/{errors,tree,comments}.test.mjs`, and the expectations this unit breaks in `tests/details/{cli,http}.test.mjs` and `tests/e2e/cli.test.mjs` | done |
| 2 app | `toolkit/tools/app/shared/files.mts`, `app/setup/use-cases.mts` | `tests/app/{shared,check,deliver,setup}.test.mjs` | done |
| 3 details (entry point) and end of side | `toolkit/tools/serve.mts` | `tests/e2e/{cli,http-api,setup}.test.mjs`; docs | implemented; review and end of side to do |

Each unit goes L1, tests, guardians on `git diff HEAD`, then one commit once all are CLEAN. No commit comes before that.

### Reproduced (scratch copy of HEAD, fresh build, Node 26.15.1, `ana` / `s3cr3t`)

I tried four kinds of damage: a file cut inside the address, a stray quote, a missing comma, and a byte order mark on a one-line file.

| Path | Today |
|---|---|
| `check`, `comments`, `comments check`, `status`, `shoot`, `deliver ui`, `deliver pull ui` | **leak**, all four damages. Node prints the source line of the uncaught `SyntaxError`, thrown by `ownerOf` in `composeDesign` |
| `serve` at start | **leak**, same cause; it does not go through `runCommand` |
| Reads of `design.json` inside use cases (`readDesign`, `readDesignToEdit`) | the same error type. The commands reach `ownerOf` first; the running server reaches these |
| Server running, `design.json` damaged afterwards | **partial leak**. `POST /__spaces` answers 400 with `Unexpected token 's', ..."ository": s3cr3t@git"... is not valid JSON` |
| `init` with a damaged `package.json` (its `repository` may hold a token) | prints the parser's message, which can quote about 10 characters on each side. No leak in the four damages tried |
| `.delivery/<part>.json` | already safe (DT-60) |
| `migrate`, `wireframes`, `diagrams`, `documents`, `adopt` | no leak |
| `design.json` that is not UTF-8 | by reading the code: safe, the message names the path only |

### Decisions

- **D1. Convert at the parse, not in `runCommand`.** This covers the console, `dezaign init` and the HTTP answers at once. A fix in `failureOf` would miss `serve`, `init` and HTTP. (CR-104)
- **D2. One new factory and one parser in core.** `baselineDamagedError` keeps its own code and message. (CR-07)
- **D3. Exact message**: `<path> is not valid JSON: correct it, or restore it from git. Its text is not shown: it may hold private data, such as a password or a token.`
- **D4. `serve.mts` must wrap its composition in `runCommand`.** Without it, Node prints the uncaught `DesignError` with its `[cause]`, whose message quotes the secret. I proved this: it leaks without the wrap and not with it. (CR-89)
- **D5. The way the commands stop does not change**: exit code 1 and the crash text `Error: design.json is not valid JSON: …`, as for a missing file. `deliver` also ends that way, not on a `deliver:` line, because `composeDelivery` runs outside its `try`.

I prototyped all of this in the scratch copy. Every case above stops leaking and the layer check passes. In `npm test`, exactly 7 tests fail, all of them pinning the old `SyntaxError` (listed below).

## 2. Implementation guide

### Unit 1: core

1. `core/errors.mts`, after `fileNotUtf8Error`:
   `export const fileNotJsonError = (path: string, cause: SyntaxError) => new DesignError('file-not-json', <D3 message>, { path }, { cause })`.
   Its comment says that neither the text nor the parser's message is ever shown.
2. `core/tree.mts`, next to `jsonText`: `export function parsedJson(path: string, text: string)`.
   - It returns `JSON.parse(text)`, untyped: each caller gives the type (CR-39, CR-50).
   - It catches `SyntaxError` only, rethrows anything else (CR-06), and throws `fileNotJsonError(path, error)`.
   - Import `fileNotJsonError` from `./errors.mjs` (no cycle) and update the header comment of the file.
3. `core/comments.mts`, `ownerOf`: use `parsedJson(LAYOUT.designFile, configText)`. Its comment now says "not JSON (`file-not-json`)". `null` still gives a `TypeError`.

Tests:
- `errors.test.mjs`: code, message, params, and the cause kept outside the params.
- `tree.test.mjs`: a valid value is returned; for a text cut inside the address and for an unquoted `s3cr3t@…`, assert the exact error and that `message` and `params` do not hold `s3cr3t`.
- `comments.test.mjs`, "ownerOf: a design.json that is not JSON…": expect `file-not-json`; `null` stays a `TypeError`.
- `details/http.test.mjs`, "design.json "owner"…": both `SyntaxError` expectations become `file-not-json`.
- `details/cli.test.mjs`, "the wireframes, diagrams and documents do not need design.json…": `{ bad` gives `file-not-json`.
- `e2e/cli.test.mjs`, "wireframes, diagrams and documents work on…": the `{ bad` pattern becomes the line `Error: design.json is not valid JSON: …`.

### Unit 2: app

**Added by the decision proxy**: unit 2 also covers `comments.json` (`app/comments/use-cases.mts`, `app/spaces/use-cases.mts` and their pinned tests), read with `parsedJson`; add `comments.json` to CR-104. This settles Q1 (B) and removes `comments.json` from "Out of scope".

1. `app/shared/files.mts`: `readDesign` and `readDesignToEdit` use `parsedJson(DESIGN, …)`. Fix the comment that says "its SyntaxError … as in 0.1.x". `unreadable` needs no change: it already accepts a `DesignError`.
2. `app/setup/use-cases.mts`: `readJson` uses `parsedJson(path, …)`. This covers `package.json` and `design.json`.

Tests:
- Update `check.test.mjs` "check: what still stops the check…" and two in `deliver.test.mjs`: "a design with no design.json is a missing file…" and "a damaged design.json is reported before the refusal…". The order of the checks stays proven.
- `shared.test.mjs`: both readers, with the secret in the text.
- `setup.test.mjs`: `init` on a damaged `package.json` gives the exact error with path `package.json`.

### Unit 3: entry point, end of side

1. `serve.mts`: `const { openAnswer } = await runCommand(CONTENT, () => composeServer({ content: CONTENT, toolkit: TOOLKIT }));`, importing `runCommand` from `./details/cli/failure.mjs`. Update the comment above it.
2. e2e tests, asserting status 1, no `s3cr3t` or `ana:` in stdout + stderr, and the D3 line present:
   - `cli.test.mjs`: `check`, `comments`, `status`, `shoot`, `deliver ui --dry-run`, `deliver pull ui`, each with the cut file and the one-line file with a byte order mark.
   - `http-api.test.mjs`: `runServe` with an **unquoted** `"repository": s3cr3t@git.example.test`. Only a damage that the parser's message quotes proves D4; the cut file would pass even with the cause printed.
   - `http-api.test.mjs`: damage the file the same way after the start, then `POST /__spaces` gives 400 with exactly the D3 message.
   - `setup.test.mjs`: `init` with a damaged `package.json` gives `dezaign: package.json is not valid JSON: …`.
3. Docs:
   - `docs/ARCHITECTURE.md`: replace the known limit "A damaged `design.json` is quoted by the `SyntaxError`" with the new behavior. Also say the change from 0.1.x made by unit 2: `init` and `adopt` refuse a `package.json` that is not JSON (`file-not-json`) before their first write or move, where 0.1.x stopped after `design/` was created or `content/` moved, and the next run was refused.
   - `docs/CONFORMITY-RULES.md`: in CR-104, remove "`design.json` is not converted yet" and name `parsedJson`.

### Attention points for the guardians

- No `JSON.parse` of `design.json`, `package.json` (setup) or `.delivery/*.json` lets a `SyntaxError` out. `migration.mts` keeps its own safe `not valid JSON` line.
- The cause is never printed. Every other entry point that composes a design already goes through `runCommand`; `bin/dezaign.mts` prints only `error.message`.
- HTTP statuses: the 400 is kept in the case I ran; only the text changes.

### Out of scope

- DT-112 (`design.json` delivered with its token).
- A valid `design.json` whose address is shown in a form DT-60 does not clean (already a known limit).
- Texts, canvases and `screens.json` (`comments.json` came in with Q1: B).

### Done

L1 is green, all three units are CLEAN, the end-of-side review is done, and the reproduction commands show no secret.

## 3. Questions for Arnold (decision proxy first)

**Q1. Should a damaged `comments.json` be hidden too?** `comments` reads the file of review comments. When that file is damaged, Node prints the faulty line, so the text of a comment appears in the console (reproduced). The toolkit never writes the repository address there, so a secret is present only if someone typed one in a comment.
- **A. Leave it (recommended).** The fix stays on the files CR-104 names, and the 0.1.x behavior pinned by the tests stays. Drawback: a comment's text can still be shown.
- **B. Convert it now.** Two more lines (`app/comments/use-cases.mts` line 17, `app/spaces/use-cases.mts` line 81) plus their pinned tests. Drawback: the message about a password fits that file badly.

If A, record it as a Debt ticket.

## 4. Read

- **Method**: `planner.md`; the `plan-guide` skill (its opening only, the rest was cut in my output); the titles of `CONFORMITY-RULES.md`, and the text of CR-104 and CR-105.
- **Context**: the DT-113 ticket, the start of the DT-60 plan, the known limits in `ARCHITECTURE.md`.
- **Code**: `core/{errors,tree,comments,delivery,migration}`, `app/shared/files`, `app/{deliver,setup,check,texts}`, `details/{composition,composition-commands,error-text}`, `details/cli/*`, `details/http/{route,server}`, `serve`, `paths`, `bin/dezaign`, and the tests named above.

The repository is unchanged: `git status` is clean, still on 56eff61. Its own `dist/` is older than the sources, so run `npm run build` before reproducing there.
