# DT-67: `dezaign migrate --dry-run`, unknown options refused

# 1. Plan

- **Goal**: `migrate --dry-run` says what would change and changes nothing. Any other argument is refused before anything is read or moved. The real run keeps its current output, byte for byte.
- **Plan file**: `docs/plans/2026-12-22-dt-67-migrate-dry-run.md`
- **Branch / base**: `feat/DT-67-migrate-dry-run`, from `release/0.2.0` at 1466b7c
- **Side**: back-end only, one part. About 100 changed lines plus tests (estimate).

**State today**
- `toolkit/tools/migrate.mts` never passes `process.argv`, so `--dry-run`, `--help` or `--content=x` all start a real migration.
- `npm run migrate --dry-run` (without `--`) is worse: npm takes the option for itself and the script gets no argument. I checked with the installed npm: `argv` is empty and `npm_config_dry_run` is `true`. See Q1.

| Unit | Content | Lines | Status |
|---|---|---|---|
| 1 core | read the arguments, text of the dry run | ~40 | done |
| 2 app | `execute({ dryRun, fromNpm })` | ~20 | done |
| 3 details | wiring, exit code, help, docs | ~40 | done |

## Decisions
- **D1. Only `--dry-run` is accepted** (repeating it is harmless). Everything else is refused: `--dryrun`, `--dry-run=true`, `-n`, `--help`, a bare word.
- **D2. A refusal is one line on stderr and exit code 1**: `migrate: unknown argument "--dryrun" (the only option is --dry-run)`. This is the form `deliver` uses, not a Node stack trace.
- **D3. `runMigrate` returns `0 | 1`.** DT-42c-1 needs that code for a refused conversion.
- **D4. The real run's report is untouched.** The dry run has its own function, which takes an object, so DT-42c-1 adds a field to it.
- **D5. The dry run also announces the removal of the old `screenshots/` folder**, which the real run does silently.
- **D6. `MigrationResult` keeps its shape** (`moved`, `skipped`, `lines`). In a dry run, `moved` is what would move. Existing app tests stay unchanged, which proves the real run did not change.

## Decisions of the proxy
- **Q1: (a)**, `npm_config_dry_run=true` is a dry run, with an addition. When it is the only source (no `--dry-run` argument), the preview says so: `Dry run (npm's dry-run option is on): nothing changed. To migrate: run it again with npm's --no-dry-run option (before the command name with npx)`. With the argument the last line stays `Dry run: nothing changed.`. So `migrateOptions` returns `{ dryRun, fromNpm }` and `MigrationPreview` has `fromNpm`; unit 2 passes it through `execute({ dryRun, fromNpm })` and unit 3 wires it.
- **Core review, round 1**: no message created by DT-67 names an npm script (it is `design:migrate` in an install at the root of a project, and `npx` takes npm's options before the command name): the npm line above and the refusal of D2. The older `npm run …` messages go to one P3 debt ticket. `npm_config_dry_run` is off only when unset, empty, `false`, `0` or `null`: any other value is a dry run.
- **Units 2 and 3 review, round 1**: `migrate` no longer reads `design.json`, so a damaged one does not stop it (CR-30; a change from 0.1.x, to say in the pull request).
- **Q2: (a)**, a separate ticket for the other commands. Unit 3 notes in the limits of `docs/ARCHITECTURE.md` that `npm run deliver ui --dry-run` without `--` really delivers.

# 2. Implementation guide

## Unit 1, core: `toolkit/tools/core/migration.mts`
```ts
export const unknownMigrateArgumentError = (arg: string) => new DesignError(
'migrate-argument', `unknown argument "${arg}" (the only option is --dry-run)`, { arg });

/** npmDryRun: npm_config_dry_run, set when `--dry-run` was given to npm itself */
export function migrateOptions(args: string[], npmDryRun: string | undefined): { dryRun: boolean; fromNpm: boolean }
// first argument that is not '--dry-run' → throw; asked = args.includes('--dry-run')
// fromNpm = !asked && npmDryRun not in [undefined, '', 'false', '0', 'null']; dryRun = asked || fromNpm

export interface MigrationPreview { moved: string[]; skipped: string[]; emptied: boolean; fromNpm: boolean }
export function migrationPreview(preview: MigrationPreview): string[]

export const isEmptiedBy: (moves: Move[], names: string[]) => boolean
// forecast of the dry run only (names read before the moves): isOnlyGitkeep(names without those a move takes)
```
`migrationPreview` gives these lines, in this order:
1. `Would move: a, b` (if any)
2. `Would stay in place (already in their new place, merge them by hand): …` (if any)
3. `Nothing to move: the design is already in the current layout.` (if neither; share the text with `migrationReport` through one constant)
4. `Would remove: screenshots (nothing left in it)` (if `emptied`)
5. `Dry run: nothing changed.`, or with `fromNpm`: `Dry run (npm's dry-run option is on): nothing changed. To migrate: run it again with npm's --no-dry-run option (before the command name with npx)` (always one of the two)

**Tests** (`tests/core/migration.test.mjs`, `npm run test:core`)
- Accepted: `[]`, `['--dry-run']`, the same twice.
- Refused with `refused()` (code, message, params): each form of D1, and `['--dry-run', 'x']`.
- `npmDryRun`: `undefined`, `''`, `'false'`, `'0'` and `'null'` give no dry run; `'true'`, `'1'`, `'yes'`, `'TRUE'` give one with `fromNpm`; with `--dry-run`, `fromNpm` is false; an unknown argument is still refused with `'true'`.
- `migrationPreview`: each line present and absent.
- `isEmptiedBy`: all moved; one kind left; another file left; only `.gitkeep`; empty.

## Unit 2, app: `toolkit/tools/app/migrate/use-cases.mts`
```ts
async execute({ dryRun = false, fromNpm = false }: { dryRun?: boolean; fromNpm?: boolean } = {}): Promise<MigrationResult>
// 1. probe and planMigration (reads only, as today)
// 2. dryRun → names = await this.#oldShots(); emptied = names !== null && isEmptiedBy(moves, names)
//    return { moved, skipped, lines: migrationPreview({ moved, skipped, emptied, fromNpm }) }
// 3. otherwise the moves, then names = await this.#oldShots() (read again); if (names !== null && isOnlyGitkeep(names))
//    removeFolder(old), then migrationReport, as today
```
`#oldShots()` only reads: the names in the old folder when its `kind` is `'folder'`, else `null`. The two decisions stay apart. `isEmptiedBy` is the forecast of the dry run; the real run decides with `isOnlyGitkeep` on the list read **after** the moves, as today. `removeFolder` is recursive, so the forecast would delete a `screenshots/pages` made again meanwhile.

**Tests** (`tests/app/migrate.test.mjs`, `npm run test:app`)
- Dry run on the full old layout: exact result, `calls` and `writes` empty, same paths and contents. A real run on the same design then gives the same `moved` and `skipped`.
- Dry run with: a place already taken; a current layout; only `.gitkeep` in `screenshots`; a skipped kind, where the folder is not announced as removed.
- A fake whose move makes `screenshots/pages/x.png` again: after the real run the file is still there and `removeFolder` is not called (CR-75).
- Existing tests unchanged.

## Unit 3, details
- `details/composition.mts`: `composeMigration(wiring: MigrationWiring)` (`DesignWiring` and `errors`) returns `{ migrateDesign: new MigrateDesignUseCase(designPorts({ content, toolkit })), output, errors }`. `design.json` is not read (CR-30), and `migrateDesign` leaves `composeDesign`.
- `details/cli/migrate.mts`: `runMigrate({ args, npmDryRun, ...wiring }): Promise<0 | 1>`.
- Call `migrateOptions` first and give `{ dryRun, fromNpm }` to `execute`. On a `DesignError`, write `migrate: <message>` to `errors` and return 1; rethrow anything else (CR-06).
- Keep the `try` around `migrateOptions` only: a failure of the migration itself still ends as it does today.
- `toolkit/tools/migrate.mts`: pass `process.argv.slice(2)` and `process.env.npm_config_dry_run`, then `if (code) process.exit(code)` as in `deliver.mts`. Update the header comment.
- `bin/dezaign.mts` HELP, a line under `migrate`, aligned with the options above it: `--dry-run   only says what would change`.
- Docs:
- the `migrate` row of `.agents/skills/design-toolkit/SKILL.md`;
- an entry in `docs/ARCHITECTURE.md` with the refusal, the npm case and the limits below.
- READMEs unchanged.
- `tests/e2e/helpers/design-fixture.mjs`: `childEnvironment` also drops `npm_config_dry_run`, otherwise `npm test --dry-run` would break the migrate tests.

**Tests**
- `tests/details/cli.test.mjs`, on the `old-layout` fixture:
- a dry run returns 0 and moves nothing;
- `--dryrun` returns 1 with the exact error line, no output and nothing moved;
- a failure of the migration itself (a file named `ui`) is not turned into a refusal;
- e2e: with a `design.json` that is `{ bad`, then `null`, the dry run says its lines, the real run moves, exit 0, empty stderr, `design.json` unchanged.
- The existing call gets `args: []`.
- `tests/e2e/cli.test.mjs`:
- dry run: exact stdout, same list of files;
- refusal: exact status, stdout and stderr, same list of files;
- `env: { npm_config_dry_run: 'true' }` moves nothing;
- `migrate --dry-run --content <dir>` works.
- The only existing literal that changes is `HELP`; say so in the pull request.

## Fit with DT-42c-1 (to add to its plan)
- `migrate` is composed with the file ports only. If the conversion needs `design.json`, its use case reads it and refuses clearly.
Its plan converts the texts after the moves, but in a dry run the files are still at their old place. So:
- Plan the conversion **before the first move**, for both modes, reading each file where it is now: `ui/i18n/…` is read from `i18n/…` when that move is planned. A small core function `placeNow(moves, path)` belongs to that ticket, not this one.
- The real run then applies the moves, then the conversion. If the conversion is refused, the moves still happen, as decided in its Q2.
- It adds `converted` and the refusal reasons to `MigrationPreview` and `MigrationResult`, plus `failed`. `runMigrate` returns 1 when `failed`, in a dry run too.

## Attention points for the guardians
- **Clean architecture**: all wording is in core (CR-22); the command makes no output adapter itself (CR-29).
- **Reliability**: the removal is still decided after the moves, by `isOnlyGitkeep` on the folder read again, never by `isEmptiedBy` (CR-75); no write method is reached in a dry run.
- **Tests**: refusals run on a design that would really move (CR-26); exact literals (CR-03).

## Limits to document
- npm also swallows a misspelled option given without `--` (`npm run migrate --dryrun`). It only prints a warning, and the migration runs.
- The dry run does not predict system failures (access rights, a locked file, a file named `ui`, a `ui` or `architecture` folder that is a link leading outside the design).

## Out of scope
Text conversion (DT-42c-1) and the options of the other commands (Q2).

## Done
- Per layer: L1, the layer's tests, the four guardians until no Blocking or To fix is open, `npm run test:from-core` or `test:from-app`, then the commit. No commit before that; guardians read `git diff HEAD` after `git add -N .`.
- End of side: squash, `npm run test:e2e`, end-of-side review, pull request into `release/0.2.0`.
- Manual check on a copy of `tests/fixtures/designs/old-layout`: `--dry-run`, then `--dryrun`, then the real run.

# 3. Questions

**Q1. What should `npm run migrate --dry-run`, without the `--`, do?** npm keeps the option, so today the user believes it is a trial and the design is moved. npm does leave a trace, the variable `npm_config_dry_run=true`.
- (a) Treat it as a dry run: does what was asked. Drawback: someone with `dry-run=true` in their npm settings always gets a dry run, though the last line says so.
- (b) Refuse and show the right command: stricter, but an extra step for a clear request.
- (c) Only document it: no code, but the ticket's problem remains for npm users.
- **Recommended: (a)**; the guide is written for it.

**Q2. Should the other commands also refuse unknown options?** From the code:
- `deliver` ignores unknown `--x`, so `deliver ui --dryrun` is a real delivery that can push a branch.
- `init`, `adopt` and `skills` ignore unknown `--x` too, so `init --dry-run` really installs.
- `shoot` takes an unknown option as its target; `serve` ignores it.

Options:
- (a) A separate ticket, P2, `deliver` first: keeps this one small and DT-42c-1 unblocked.
- (b) Do it here: one consistent rule at once, but five more commands and their pinned tests.
- **Recommended: (a).**

# 4. Read
- **Method**: `planner.md`, the `plan-guide` skill, ticket DT-67, `docs/CONFORMITY-RULES.md` (rules and scopes), and the parts of the DT-42c plan about migration.
- **Code**: `bin/dezaign.mts`; the `migrate`, `deliver`, `serve`, `shoot`, `comments`, `setup` and `check` entry points; core `migration`, `setup`, `delivery`, `server-args`, `shots`, `errors`; app `migrate`, `ports`, `shared/files`; details `composition*`, `cli/*`, `system/output`.
- **Tests**: the migrate tests of the four levels, the deliver command tests, `design-fixture.mjs`, `memory-design-files.mjs`.
- **Docs**: matching parts of `docs/ARCHITECTURE.md`, the READMEs and the `design-toolkit` skill.

I changed nothing in the repository (`git status` is clean) and ran no build or tests. The npm check ran in the scratchpad.
