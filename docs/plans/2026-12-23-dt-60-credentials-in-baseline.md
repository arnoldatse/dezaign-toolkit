# DT-60: no credential of the repository address stays in `.delivery/<part>.json`

Implemented. The text below is the plan as written before the work; the answers to its two questions are under each one, and the changes made after the reviews are under D4.

**Raise first:** `deliver ui` also copies `design.json` as is into the developers' repository. A token in `delivery.repository` is therefore pushed there. That leak is bigger than this ticket's (see Q1).

# 1. Plan

- **Goal**: what a delivery keeps never holds the user name, password or token of the repository address. Files already written are cleaned.
- **Branch / base**: `fix/DT-60-credentials-in-baseline`, from `release/0.2.0`
- **Plan file**: `docs/plans/2026-12-23-dt-60-credentials-in-baseline.md`
- **Ticket**: DT-60 (P2, S)
- **Side**: back-end only, one part. There is no contract for the front-end: no route or screen uses the field.
- **Size (estimate)**: about 20 source lines, plus tests and one documentation line.

| Unit | Files | Status |
|---|---|---|
| 1 core | `toolkit/tools/core/delivery.mts`, `tests/core/delivery.test.mjs` | done |
| 2 app | `toolkit/tools/app/deliver/use-cases.mts`, `tests/app/deliver.test.mjs` | done |
| End of side | `tests/e2e/deliver.test.mjs`, `docs/ARCHITECTURE.md` | done |

`details` does not change. Each unit has its own review loop and commit, and nothing is committed before its guardians are CLEAN.

## Every place the address goes

| Place | Today | Action |
|---|---|---|
| `.delivery/<part>.json`, field `repository` (`baselineText`) | **kept as written**; the skill says the file is committed, and the local server can serve it | fix |
| Files already written | rewritten only by a real delivery or a completed pull. "Waiting for its merge", "Nothing to deliver" and dry runs leave them | fix |
| `readingLine`, `sentNoPullRequestLine`, `branchSentLine`, `gitFailedError` (message and params) | go through `withoutCredentials` | benefit from the next fix |
| `withoutCredentials` with an unencoded `@` in the password | **partial leak**: `https://u:p@ss@h/x` gives `https://ss@h/x`. Git's own error message has the same flaw (seen with real git) | fix |
| `pullRequestOpenedLine` | prints what `gh` or `glab` answered; the toolkit does not pass them the address | none |
| Commit and pull request title and body | never hold the address | none |
| `.git/config` of the temporary clone | holds the address; removed at the end of a run, may stay after Ctrl-C (known limit in `docs/ARCHITECTURE.md`) | out of scope |
| `design.json` | the user's own setting, but **pushed with the `ui` part** | Q1 |

No code reads `repository` back from the baseline: the `Baseline` type does not have it. Cleaning it cannot change what is delivered or pulled. The three local files in `design/.delivery/` hold no credential.

## Decisions

- **D1. Clean inside `baselineText`**, not in the use case, so no caller can forget it. The field stays, because it tells a person where the part went. Removing it would change the file format for no gain.
- **D2. `withoutCredentials` cuts up to the last `@` before the first `/`.** This covers an unencoded `@` in a password.
- **D3. Old files are cleaned by the next real `deliver` or `deliver pull`**, for all four parts, asked for or not.
  - It happens after the request is validated, and before the check and the clone. It therefore works even when the delivery then stops or has nothing to send.
  - A dry run writes nothing.
- **D4. Only the value of `"repository"` is replaced in the text.** The file is not parsed and rebuilt. Line endings, dates and fingerprints stay, and `deliver` stops on a damaged JSON file with `delivery-baseline-damaged`, which quotes nothing of it (changed by the review of unit 2: 0.1.x showed the line, password included).
- **Added by the review of unit 2**: a record of a part not asked that the system refuses is said and does not stop the run; the `user:password@` of the address is also removed from what git says without a scheme (ssh); the address of a pull request is said without credentials.
- **D5. One line is said per cleaned file**, because git's history still holds the secret and only the person can revoke it.

# 2. Implementation guide

## Unit 1: core, `toolkit/tools/core/delivery.mts`

1. Change `withoutCredentials`, and add to its comment that what a delivery keeps goes through it too:
```ts
text.replace(/((?<!\bfile):\/\/\/?|:\/\/)[^\t-\r /]+@/gi, '$1')
```
2. `baselineText`: write `repository: withoutCredentials(repository)`. Key order and format do not change. `withoutCredentials` is a `const` declared further down; that is safe because it is only used when the function is called.
3. Add, after `withoutCredentials`:
```ts
/** The text of a baseline file without the credentials an earlier version kept in its repository address (the rest as it is). */
export const cleanedBaseline = (text: string) =>
  text.replace(/("repository"\s*:\s*)("(?:[^"\\]|\\.)*")/g, (_, key: string, value: string) => `${key}${withoutCredentials(value)}`);

/** The line said when the credentials an earlier version kept are removed. */
export const credentialsRemovedLine = (part: string) =>
  `${part}: the user name, password or token of the repository address was removed from .delivery/${part}.json. If a password or token was there and the file was ever committed, revoke it: git's history still holds it.`;
```

**Tests** (`npm run test:core`, exact literals)
- `withoutCredentials`: `https://u:p@ss@h.test/x.git` gives `https://h.test/x.git`. Keep the existing cases, including `https://h.test/a@b` and `git@github.com:a/b.git` unchanged.
- `baselineText`: an address with credentials gives the clean address in the full text. The `../dev` case stays.
- `cleanedBaseline`:
  - an address with a user and a token, and one with a token only
  - a password holding an escaped quote (`\"`)
  - CRLF line endings kept
  - a file name holding `@` in `before` unchanged
  - `{"repository":"https://h.test","x":"a@b"}` unchanged
  - a clean file, `../dev`, `git@h:a.git` and `''` returned identical
  - a damaged file (conflict markers) cleaned, the rest identical
- `credentialsRemovedLine`: word for word.

## Unit 2: app, `toolkit/tools/app/deliver/use-cases.mts`

1. Import `PARTS`, `cleanedBaseline` and `credentialsRemovedLine` from core, and `checkUtf8` from `../shared/files.mjs`.
2. Add to `DeliveryWork`, next to `writeBaseline`:
```ts
// the baselines an earlier version wrote with the credentials of the repository address: cleaned whatever part is asked, even when
// nothing is sent then. Every file is read before the first write (CR-72)
async cleanBaselines(run: Run) {
  if (run.flags.has('--dry-run')) return;
  const cleaned: { part: string; text: string }[] = [];
  for (const part of PARTS) {
    const kept = await this.design.read(this.baselineFile(part));
    if (kept === null) continue;
    const text = cleanedBaseline(kept);
    if (text === kept) continue;
    await checkUtf8(this.design, this.baselineFile(part));
    cleaned.push({ part, text });
  }
  for (const { part, text } of cleaned) {
    await this.design.write(this.baselineFile(part), text);
    this.output.write(credentialsRemovedLine(part));
  }
}
```
3. Call `await this.work.cleanBaselines(run);` right after `const groups = this.work.groupsOf(run, parts);` in **both** `execute` methods.

**Tests** (`npm run test:from-app`)
- Extend the test at line 722: after a real delivery, and after a pull, `.delivery/ui.json` holds the clean address, and its whole text does not contain `s3cr3t` or `ana`. Git still receives the full address (`clone` arguments).
- Old file and "waiting for its merge": the file is cleaned, `updated`, `branch`, `before` and `delivered` are identical, the line is said first, and no second branch is sent.
- Old file and "Nothing to deliver": cleaned.
- Old file of `documents` while `ui` is asked: cleaned.
- Two old files: exactly two writes and two lines, in the order of `PARTS`.
- Old file and a failing check: cleaned, then the `delivery-check-failed` error.
- Dry run of `deliver` and of `pull`, by the flag and by npm's option: `writes` is `[]`, and the line is not said.
- Clean old file: no additional write and no line.
- Old file with credentials that is not UTF-8: `file-not-utf8`. Nothing is written, even for another old file, and nothing is cloned.
- A refused request (unknown part, no `delivery`) reads and writes no baseline. The assertions at lines 44 and 45 must stay unchanged.

## End of side

- **e2e, with real git and no network**: in the test's `GIT_CONFIG_GLOBAL`, map `url.<folder of the bare repository>/.insteadOf` to `https://ana:s3cr3t@git.example.test/`. I checked that `git clone` works this way. Deliver with `--no-pr --yes`, then assert that the output and `.delivery/ui.json` hold neither `ana` nor `s3cr3t`. Use a separate design copy and bare repository so the sequence of existing tests is not disturbed.
- **`docs/ARCHITECTURE.md`**, next to the delivery deviations: the baseline keeps the address without its credentials (0.1.x kept them), a real run cleans the old ones, git's history is not cleaned, and `design.json` is not touched.

## Anticipated problems

| Problem | Solution |
|---|---|
| Cleaning the address too early breaks git's sign-in | clean only in `baselineText`; never in `targetOf`, `groupParts` or `group.target.url` |
| `ssh://git@host/x` loses `git@` in the kept file | harmless, the field is never read; the line says "If a password or token was there" |
| "stopped: nothing changed here." after a refused pull, although a baseline was cleaned | accepted: the message is about the part's files, and the cleaning was said just before |
| A secret appears in a failing test's output | use only the invented `ana` / `s3cr3t` |

## Attention points for the guardians

- **Security**: no path writes the raw address; the last-`@` rule; git's output.
- **Conformity**: CR-72 (UTF-8 check and all reads before the first write), CR-77 (the new line names no `npm run`), CR-03, CR-60.
- **Reliability**: both patterns should stay linear on a large baseline; a dry run writes nothing.
- **Tests**: each guard (dry run, unchanged file, all parts) has a test that fails without it.

## Out of scope (propose as tickets)

- `design.json` pushed with its credentials (Q1).
- An address with an unencoded `/` or ordinary space in the password (`https://u:pa/ss@h/x`, `https://u:pa ss@h/x`) is still shown whole. Git refuses both (checked), so it is never kept, but `Reading …` and the git error print it. Cutting further would damage valid addresses such as `https://h.test/a@b`.
- A token in the query part of an address (`?token=…`).
- The clone left after Ctrl-C.

## Done

- For each unit: L1, the layer's tests, the guardians until no Blocking or To fix is open, the tests of the dependent layers, then the commit.
- Then the squash, the e2e tests, the end-of-side review and the pull request `fix(tools): a delivery keeps no credential of the repository address (DT-60)`.
- **Manual check**: put a fake `https://ana:s3cr3t@…` address in a `.delivery/ui.json`. A dry run leaves it. A real run cleans it and says the line, even if the clone then fails.
- **Pull request notes**: people whose `.delivery/` was committed with a token must revoke that token.

# 3. Questions for Arnold (`decision-proxy` first)

**Q1. What about the token in `design.json`, which `deliver ui` pushes to the developers' repository?**
The `ui` part includes `design.json` byte for byte. DT-60 cleans the baseline, but the same secret still leaves through this file. It is hard because the file is also compared by fingerprint, and a pull replaces it here.
- **A. Separate P1 ticket, where `check` warns** when an address in `delivery` or `delivery.parts` holds a password or token, and advises git's own credential storage. It is simple and breaks nobody, but it does not block the leak.
- **B. The same ticket, but `check` gives an error**, so `deliver` is blocked. This is the safest, but it stops people who work this way today.
- **C. Remove the credentials from the delivered copy.** The two copies would then always differ, and a pull would delete the address's credentials here. I advise against it.
- **D. Add A to DT-60.** It closes the subject sooner, but it widens a small ticket and adds a new behaviour to `check`.

*Recommendation: A, done right after DT-60.* Trade-off: until then, the bigger leak stays open and must be stated in the pull request.

**Answer**: ticket DT-112; Q1b waits for Arnold.

**Q2. How should files already written be cleaned?**
- **A. Automatically at the next real `deliver` or `pull`, for every part, with a line advising to revoke the token** (the guide).
- **B. Only when a delivery or a pull rewrites the file.** This needs no additional code, but a part that is waiting or up to date keeps its secret with no time limit.
- **C. `check` reports it and the person edits the file.** Nothing is written without being asked, but it relies on the person.

*Recommendation: A.* Trade-off: about 15 lines, and a run may modify the baseline of a part that was not asked for.

**Answer**: A (decision proxy).

# 4. Read

- **Method**: `planner.md`, `plan-guide`, `AGENTS.md`; in `docs/CONFORMITY-RULES.md`, the list of rules plus CR-06, CR-72, CR-77 and CR-102 in full.
- **Ticket**: DT-60 in Notion (it only refers to amendment A5), and the passages of the DT-39 plan on this credential.
- **Code**: `core/delivery.mts`, `app/deliver/*`, `details/cli/deliver.mts`, `details/cli/failure.mts`, `details/error-text.mts`, `details/http/static.mts`; parts of `app/shared/files.mts`, `app/ports.mts`, `core/check-design.mts` and `core/layout.mts`.
- **Tests**: `deliver-world.mjs`, and the relevant parts of the core, app and e2e delivery tests.
- **Docs**: the delivery section of the `design-toolkit` skill, and the delivery lines of `docs/ARCHITECTURE.md`.
