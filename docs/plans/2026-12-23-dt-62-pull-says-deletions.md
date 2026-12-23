# DT-62: `deliver pull` says which files it deletes

Draft plan. One question (Q1) for `decision-proxy`; the guide assumes its recommended answer. I changed nothing (`git status` is clean) and ran no build or test.

# 1. Plan

- **Goal**: before a pull removes files here, it says how many and which ones. This shows in the list, the question, the refusal without a terminal, the dry run and under `--yes`.
- **Plan file**: `docs/plans/2026-12-23-dt-62-pull-says-deletions.md`
- **Branch / base**: `fix/DT-62-pull-says-deletions`, from `release/0.2.0` (bcfdd11)
- **Side**: back-end only, one part. About 30 changed code lines plus tests and docs (estimate).

| Unit | Files | Status |
|---|---|---|
| 1 core | `toolkit/tools/core/delivery.mts`, `tests/core/delivery.test.mjs` | done |
| 2 app | `toolkit/tools/app/deliver/use-cases.mts`, `tests/app/deliver.test.mjs`, `tests/e2e/deliver.test.mjs`, docs, removal of `PULL_QUESTION` from core and its core test | done |

There is no details unit: `details/cli/deliver.mts` only prints what it receives.

## Today, read in the code
- `#pull` (`use-cases.mts`, line 500) writes `differLines(part, changed)`, then stops on a dry run, else asks `PULL_QUESTION`. Files to add, replace and delete are in one list with no distinction.
- `#replace` (line 526) deletes a differing file that the developers do not have **and** that is in a folder the part owns.
- Some listed files are only here and are **kept**: `design.json` and `comments.json` (ui part), and the root files of the package (toolkit part). The message must not count them as deleted.
- `--yes` returns before any question, but the list is still printed. So what `--yes` needs to say belongs in the list, not only in the question.
- Without a terminal and without `--yes`, the question is inside the `delivery-needs-yes` refusal. An agent will therefore see the deletions there.
- A folder absent on the developers' side gives an empty state, so every file of the part here is deleted. DT-39 kept this on purpose (`docs/ARCHITECTURE.md`, "is still an empty part"; one app test pins it). A folder that is listed but cannot be reached is already refused.

## Exact messages
Without a deletion, every text stays **identical to today**.

**The list, with deletions**
```
ui: 4 file(s) differ from the developers' version, 1 of them to be deleted here:
  design/content/ui/new/deep/x.md
  design/content/ui/screenshots/home.png
  design/content/ui/tokens/tokens.css
  design/content/ui/pages/home/page.md (to be deleted)
```

**One more line, when the developers have no file in the part's folders and something is deleted**
```
ui: the developers' repository has no file in design/content/ui: the pull empties this part here. If that is not expected, check "delivery" in design.json.
```

**The question, with deletions**
```
Replace them here with the developers' version, and delete 1 file(s) here? [y/N] 
```

- **Dry run**: the same list (and extra line), then today's last line, unchanged.
- **`--yes`**: the same list (and extra line), then `ui: pulled. …`. No question.
- **No terminal, no `--yes`**: the list, then on stderr `deliver: Replace them here with the developers' version, and delete 1 file(s) here?` and `Run again with --yes to go on (an agent asks the owner first).`, exit 1.

## Decisions
- **D1. The list carries the information**, because it is the only text shown in all four cases. Set aside: changing only the question, which leaves `--yes` and the dry run silent.
- **D2. A mark in the existing list**, not a second list. An emptied part would otherwise print every file twice.
- **D3. What is announced is what is deleted**: `#replace` removes exactly the list that was announced, computed once.
- **D4. Paths stay the developers' ones**, as in the rest of the list.
- **D5. All wording is in core** (CR-22). The new line names no npm script (CR-77).
- **D6. An absent folder still empties the part**, now announced (Q1).

## Answer (decision-proxy, 2026-12-23)
- **Q1: (a)**: announce, then go on. The sentence added to the design-toolkit skill also says to commit the design before a pull: a deleted file that was never committed is lost. The pull request notes that with `--yes` and a wrong "delivery" setting, uncommitted work can still be lost. DT-39 did not decide this behaviour: it listed it as a 0.1.x behaviour left for a ticket.

## Added after the core review (2026-12-23)
- **Unit 2 deletes before it writes** (`#replace`): reliability reproduced on Windows that write then delete loses a file renamed only by letter case (`page.md` / `Page.md`). Loop on `deleted` first, never skip a deletion for a case-only match. Tests: app order test, e2e with `page.md` here and `Page.md` there. This replaces "keeps today's order" and the discovery ticket.
- Unit 2: the `deleted` parameter of `differLines` becomes required (drop the two-argument assertion); rename `deletedByPull` to a neutral name (e.g. `ownedAndAbsent(targets, other, owned)`) and use it for the delivery's inline rule too.
- Conformity rule to add: an operation that deletes and writes in the same folder deletes first.

# 2. Implementation guide

## Unit 1, core: `toolkit/tools/core/delivery.mts`
```ts
/** The files a pull deletes here: the ones that differ, that the developers do not have, in a folder the part owns (`changed`: from `differing`). */
export const deletedByPull = (changed: string[], remote: Hashes, owned: string[]): string[]
//   changed.filter((target) => remote[target] === undefined && isOwned(owned, target))

/** Whether a pull leaves nothing of the part's folders here: it deletes files and the developers have none in those folders. */
export const isEmptiedByPull = (remote: Hashes, owned: string[], deleted: string[]): boolean
//   deleted.length > 0 && !Object.keys(remote).some((target) => isOwned(owned, target))

export const differLines = (part: string, changed: string[], deleted: string[] = []): string
export const emptiedLine = (part: string, owned: string[]): string   // folders joined with ', '
export const pullQuestion = (deleted: number): string                // 0: today's text
```
- Put the first two next to `differing`, the texts in the "what the command says and asks" section.
- `differLines` keeps the order of `changed` and marks the targets found in `deleted` (use a `Set`).
- Keep `PULL_QUESTION` exported in this unit, or the app no longer compiles. Unit 2 removes it.

**Tests** (`npm run test:core`)
- `deletedByPull`: one case with an added, a replaced, a deleted and a kept (`design.json`) file; only the deleted one is returned. Add a neighbour folder (`design/content/ui2/a` with `design/content/ui` owned): not returned.
- `isEmptiedByPull`:
  - no remote file: true;
  - only `design.json` on their side: true;
  - one owned remote file: false;
  - nothing deleted: false;
  - two owned folders with a file in the second only: false.
- Texts as literals (CR-03): `differLines` with no, one and all files deleted; `emptiedLine` with one and two folders; `pullQuestion(0)`, `(1)`, `(3)`.

## Unit 2, app: `toolkit/tools/app/deliver/use-cases.mts`
In `#pull`, after `changed`:
```ts
const deleted = deletedByPull(changed, remote, owned);
output.write(differLines(part, changed, deleted));
if (isEmptiedByPull(remote, owned, deleted)) output.write(emptiedLine(part, owned));
// dry run: unchanged
if (!(await this.work.confirm(run, pullQuestion(deleted.length)))) throw stoppedPullError();
```
- `Difference`: replace `owned` with `deleted: string[]`.
- `#replace`: loop on `changed` and write the targets that are in `remote`; then loop on `deleted` and call `removeFile` (CR-15). This keeps today's order, since `differing` lists the remote files first.
- Imports: drop `PULL_QUESTION`, add the new functions; keep `isOwned` (still used by the delivery).
- Then delete `PULL_QUESTION` from core and its assertion from the core test (`pullQuestion(0)` holds the same literal).

**App tests** (`npm run test:app`)
- **Update** "pull lists what differs, replaces it after a yes…" (line 449): new list and new question. It is the only existing test I found whose expected text changes.
- **Extend** "a folder of the part that the developers do not have is an empty part": exact lines under `--yes`, with the three ui files marked, `design.json` and `comments.json` listed without a mark, and the emptied line.
- **Add**, on one design where a file would really be deleted (CR-26):
  - dry run: exact lines, no write, the file still there;
  - answer `n`: `delivery-stopped-pull`, the file still there;
  - no terminal: `delivery-needs-yes` with the full question in the message and in `params.question`, the file still there;
  - `--yes`: the list comes before the change, no question asked.
- **Add** one toolkit pull that deletes `design/toolkit/tools/a.mjs` and keeps `design/LICENSE`: only the first is marked and removed.
- Leave unchanged the tests on kept files (lines 547 and 565) and on pulls without deletion: they prove those texts did not move.

**e2e** (`npm run test:e2e`): add one test **at the end** of the first `describe('deliver')`. That repository has no `design/content/documents` and the design has one document, `features/home.md`, so no setup is needed. Run in order:
1. `pull documents --dry-run`: status 0, exact output, file there.
2. `pull documents`: status 1, exact stdout and stderr, file there.
3. `pull documents --yes`: status 0, exact output, file gone.

**Docs, same unit**
- `docs/ARCHITECTURE.md`, "A folder of a part that cannot be reached…": extend the last sentence. A folder they do not have is still an empty part: the pull deletes the part's files here, and says so first (DT-62), under `--yes` and in a dry run too.
- `.agents/skills/design-toolkit/SKILL.md`, "Getting the design from a repository": a file the developers do not have is deleted here; the list marks it "(to be deleted)", also with `--yes`; run `--dry-run` first and tell the owner what is deleted before using `--yes`. Shipped file: change only this sentence.
- No README change.

## Anticipated problems
- **Counting kept files as deleted**: "absent from `remote`" is not enough; `isOwned` is needed.
- **A part whose only difference is a kept file**: no mark, no emptied line, today's question.
- **`all` or several parts**: each part prints its own list and asks its own question, as today.
- **Line endings in e2e**: compare the output as the neighbouring tests do.

## Attention points for the guardians
- **Clean architecture**: no wording or deletion rule left in the use case (CR-22).
- **Reliability**: the announced list is the deleted list (D3); everything is printed before the first write.
- **Tests**: literals (CR-03), and refusals on a file that would really be deleted (CR-26).

## Out of scope: proposed discovery tickets
- **Misleading stop message**: `pull ui documents`, yes then no, ends with "stopped: nothing changed here." although `ui` was already replaced. Seen in the code (`execute` handles the parts one after the other).
- **File renamed only by letter case (P2, to verify)**: the pull writes `Page.md`, then removes `page.md`. On Windows or macOS that is probably the same file, so it would be lost. Deduced from the code, not run. The new text would at least mark it "(to be deleted)".
- An undo or backup of deleted files.

## Breaking changes (pull request)
None in behaviour. The printed text and the question change when a pull deletes files.

## Done
- Per unit: L1 (`npm run check:dev`), the layer's tests, the four guardians on the uncommitted diff (`git add -N .`, then `git diff HEAD`) until no Blocking or To fix is open, then `npm run test:from-core` (unit 1) or `npm run test:from-app` (unit 2), then the unit's commit.
- End of side: squash, `npm run test:e2e`, end-of-side review, pull request into `release/0.2.0`.
- Manual check, on a copy of a design whose `delivery` is a local repository without `documents`: `npx dezaign deliver pull documents --dry-run`, then without `--yes` (answer no), then with `--yes`.

# 3. Questions

**Q1. When the developers' repository has no file at all for a part, should `pull --yes` still empty the part here?**

`deliver pull` makes a part here identical to the developers' copy. If their folder is absent, every file of the part here is deleted. That can be intended (they removed the part) or come from a wrong `folder`, `paths` or `base` in `design.json`. The code cannot tell the two apart. `--yes` skips the question, and files that were never committed cannot be recovered with git.

- **(a) Announce it and go on**: the marked list plus the line that names the empty folder and points to `design.json`. Smallest change, and it keeps the behaviour DT-39 confirmed. Drawback: with `--yes`, the warning is printed but nothing stops the deletion.
- **(b) Refuse, even with `--yes`**: a new error, `delivery-part-absent`. Safest against a wrong setting. Drawbacks: a behaviour change that reverses the DT-39 choice and its test, and a real removal by the developers could no longer be pulled.
- **(c) Ask even with `--yes`**: drawback: `--yes` no longer means yes, and a run without a terminal could never go on.

**Recommended: (a).** The ticket is about what is announced, and the question, the refusal without a terminal and the dry run all say it before anything is lost. If (b) is preferred, make it a separate ticket.

# 4. Read
- **Method**: `planner.md`, the `plan-guide` skill, ticket DT-62, the start of the DT-77 plan. `docs/CONFORMITY-RULES.md`: all titles, the rule text of the later ones, and CR-03, 14, 17, 22 and 26 (not every rule in full). `docs/JURISPRUDENCE.md` and `docs/FEATURES.md` do not exist.
- **Code**: `core/delivery.mts`, `app/deliver/use-cases.mts`, `details/cli/deliver.mts` in full; the start of `app/deliver/errors.mts`; `removeFile` in `details/fs/design-files.mts`.
- **Tests and docs**: the pull parts of the core, app and e2e delivery tests, `deliver-world.mjs`, `scripted-prompt.mjs`, and the delivery parts of `docs/ARCHITECTURE.md` and the `design-toolkit` skill.
