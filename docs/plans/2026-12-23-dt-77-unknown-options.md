# DT-77: unknown command-line options refused (absorbs DT-68)

Draft for approval. One question (Q1) for `decision-proxy`; the guide assumes its recommended answer. I changed nothing in the repository (`git status` is clean) and ran no build or test. The npm checks ran in the scratchpad.

# 1. Plan

- **Goal**: `deliver`, `init`, `adopt`, `skills`, `shoot`, `serve` and `migrate` read their arguments with one shared rule. An unknown option is refused before any effect.
- **Plan file**: `docs/plans/2026-12-23-dt-77-unknown-options.md`
- **Branch / base**: `fix/DT-77-unknown-options`, from `release/0.2.0`
- **Tickets**: DT-77 and DT-68 (same branch and pull request, closed together)
- **Mode / side**: vibe coding, back-end only, one part. About 200 changed lines plus tests (estimate).

| Unit | Content | Lines | Status |
|---|---|---|---|
| 1 core | `command-line.mts`, the parsers built on it, npm's options | ~110 | to do |
| 2 app | npm options passed in, `--agents` checked first, shoot reads its arguments first | ~40 | to do |
| 3 details | refusals as one line and exit 1, wiring, `bin`, docs | ~50 | to do |

**State today** (read in the code)
- `deliver ui --dryrun` delivers for real: `parseArguments` keeps any `--x` as a flag nobody reads.
- `init`, `adopt` and `skills` ignore unknown `--x`, so `init --dry-run` installs. An unknown `--agents` value is refused only in `finish`, after the design is written (`init`) or moved (`adopt`).
- `shoot --foo` takes `--foo` as its target. `serve` ignores it.

**What npm does without `--`** (npm 11.21.3, Windows)

| Typed | Script receives | Variable |
|---|---|---|
| `deliver ui --dry-run` | `ui` | `npm_config_dry_run=true` |
| `deliver ui --no-pr` | `ui` | `npm_config_pr` = empty string |
| `deliver ui --yes` | `ui` | `npm_config_yes=true` |
| `deliver ui --message hello` | `ui` | `npm_config_message=hello` |
| `deliver ui --dryrun` | `ui` | `npm_config_dryrun=true` |
| `shoot pages/home --lang fr` | `pages/home fr` | no `npm_config_lang` (npm set `npm_config_yes` to empty) |
| `serve --port 4400` | `4400` | works, as a bare port |

## Decisions
- **D1. One reader in core**, `readArguments`. Each command declares its flags, its options with a value, and whether it takes words.
- **D2. One code for each refusal**: `unknown-argument` and `missing-value` (CR-07). They replace `migrate-argument` and `setup-argument`; those printed texts do not change.
- **D3. Refusal form**: `<command>: <message>` on stderr and exit 1, as in DT-67 (D2). `init`, `adopt` and `skills` keep `dezaign: <message>`, printed by `bin`.
- **D4. `--option=value` stays refused**, as in DT-67 (D1), except `--port=4400`, which exists today.
- **D5. A leading `--` is skipped.** From my knowledge of pnpm, not tested: `pnpm run deliver -- ui` passes the `--` on to the script. A `--` elsewhere is refused.
- **D6. npm's `--dry-run` is honoured by `deliver`, `deliver pull` and `adopt`** (`npm exec` takes options too), with DT-67's rule: off only when unset, empty, `false`, `0` or `null`. The last line then says it came from npm and how to run for real. `init` and `skills` have no dry run: they are refused while it is on, `--no-install` too (decision-proxy, review round 1 of unit 1): code `setup-no-dry-run`, after the arguments are checked.
- **Limit on values** (decision-proxy, same round): a value cannot start with `--` or a dash followed by a letter (`--message -y` is refused); `-`, `- text`, `-5` and an empty value stay values.
- **D7. npm's `--no-pr` is honoured by `deliver`**: `npm_config_pr` is set and is one of the off values.
- **D8. npm's `--yes` and `--message` are never read.** `npx --yes` is common and would skip the confirmations. `message` is a real npm setting used by `npm version`, so it could title a delivery wrongly.
- **D9. Accepted options per setup command**:
  - `init`: `--root --inside --yes --empty --no-install --agents --dir`
  - `adopt`: `--dry-run --yes --root --inside --no-install --agents --dir`
  - `skills`: `--agents`
- **D10. `--content` stays handled by `bin`**, which removes it before the command sees it. `bin` now refuses it for `init` and `adopt`, where it is silently ignored today. `skills` must keep accepting it: the scripts `init` writes are `dezaign --content "x" skills`.

## Breaking changes (for the pull request)
- Unknown options are refused by `deliver`, `init`, `adopt`, `skills`, `shoot` and `serve`. This includes known options on the wrong command (`adopt --empty`, `skills --yes`).
- `serve` refuses a word that is not a number.
- An option without its value is refused (Q1).
- An unknown `--agents` is refused before anything is written.
- `npm run deliver ui --dry-run` and `--no-pr` now do what they say. `dry-run=true` in someone's npm settings makes every delivery a dry run.
- `init --content` and `adopt --content` are refused.
- `init` and `skills` are refused while npm's dry-run option is on (also from npm's settings).
- A value can no longer start with a dash followed by a letter (nor with `--`).

## Answer (decision-proxy, 2026-12-23)
- **Q1: (a)**, refused in every command that reads these options (`adopt` and `skills` too, `-p` like `--port`). Missing means last, or followed by another option. `serve --port` with no value is refused even when `PORT` is set. The refusal names the option and shows an example, before any effect, exit 1. Four tests pin the old behaviour (http-api `--port`+`PORT`, shots, setup, server-args): change only those expectations and list them. A `deliver` message can no longer start with `--` (document it). Explicitly empty values (`--dir ""`, `--agents ""`): keep today's behaviour and state it.

# 2. Implementation guide

## Unit 1, core

**New: `toolkit/tools/core/command-line.mts`**
```ts
export interface AcceptedArguments {
  flags?: readonly string[];    // '--yes'
  values?: readonly string[];   // '--message': takes the next argument
  words?: boolean;              // default true; false refuses every bare word
  hint: string;                 // shown in brackets after the refusal
}
export type ReadArgument = { word: string } | { option: string; value?: string };

export const unknownArgumentError = (arg: string, hint: string) => // 'unknown-argument', `unknown argument "${arg}" (${hint})`, { arg }
export const missingValueError = (option: string) =>               // 'missing-value', `${option} needs a value`, { option }
export const isArgumentRefusal = (error: unknown): error is DesignError
export function readArguments(args: string[], accepted: AcceptedArguments): ReadArgument[]
export const isNpmOptionOn = (value: string | undefined): boolean   // NPM_OFF_VALUES moves here from migration.mts
export const isNpmOptionOff = (value: string | undefined): boolean  // set, and one of the off values
export const npmDryRunLine = (nothing: string, action: string) =>
  `Dry run (npm's dry-run option is on): ${nothing}. To ${action}: run it again with npm's --no-dry-run option (before the command name with npx)`;
```
`readArguments`, in order:
1. Skip `args[0]` if it is `--`.
2. An option of `values` takes the next argument. If there is none, or it starts with `--`, throw `missingValueError`.
3. An option of `flags` is kept.
4. Anything else starting with `-` (except `-` alone), or any word when `words` is false, throws `unknownArgumentError`.
5. The rest is a word. The order of the arguments is kept (`serve` needs it).

**Changed parsers**
- `core/delivery.mts`:
  - `parseArguments(args, npm: { dryRun?: string; pr?: string } = {})` returns today's fields plus `dryRunFromNpm`. The npm options add `--dry-run` and `--no-pr` to `flags`.
  - Hint: `options: --dry-run, --yes, --no-pr, --message <text>`.
  - Add `deliverDryRunLine(fromNpm)` and `pullDryRunLine(fromNpm)`. Without npm they give today's texts. With npm: `npmDryRunLine('nothing was sent', 'deliver')` and `npmDryRunLine('nothing changed here', 'pull')`.
- `core/shots.mts`: `parseShootArguments(args)` keeps its result. Hint: `options: --lang <code>, --viewport <name>`.
- `core/server-args.mts`: `portAsked` keeps its signature.
  - Split `--port=x` into `--port`, `x` before reading.
  - A word that is not all digits throws `unknownArgumentError`.
  - Hint: `options: --port <number>, -p <number>, or the number alone`.
- `core/migration.mts`: `migrateOptions` uses the reader (`words: false`), and `migrationPreview` uses `npmDryRunLine`. The printed text stays identical. Remove `unknownMigrateArgumentError`.
- `core/setup.mts`: add `setupOptions(command: 'init' | 'adopt' | 'skills', args: string[], npmDryRun?: string)`.
  - It returns `{ flags, values, agents, dryRunFromNpm }`, with `flags` still without dashes and `agents: AgentTool[] | null` from `namedAgentTools`.
  - `null` means "detect the tools". `[]` (from `--agents " , "`) means none, as today. An empty `--agents ""` still detects.
  - npm's dry run applies to `adopt` only. Hint: `dezaign help`.
  - Add `adoptDryRunLine(fromNpm)`. **Keep the old `options` until unit 2**, or the app no longer compiles.

**Tests** (`npm run test:core`; new `tests/core/command-line.test.mjs`; add the file to `tests/coverage-scope.json`)
- Reader: every accepted option of each command and one refused (CR-19); first unknown one named; `--` leading, elsewhere, and alone; value missing, value starting with `--`, value starting with `-`, empty value.
- `deliver`: `ui --dryrun`, `ui --dry-run=true`, `-y`. `ui --message --dry-run` must be refused, never read as a title.
- npm values: the five off values and `true`, `1`, `yes`, for both `dryRun` and `pr`. An unset `pr` leaves the pull request on.
- Setup: each option on each of the three commands. `--agents vim` is refused with today's text.
- Update the pinned cases: `['--other', '4407']`, `['--port']` and `['abc']` in `server-args`; `['--lang']` in `shots`; `['--agents']` in `setup`; the two old codes.

L1 runs every test, so pinned app and e2e tests that this unit changes are updated **in this unit**:
- `tests/app/shoot.test.mjs`, "--lang as the last word";
- `tests/e2e/http-api.test.mjs`, the case `[--port=X, '--port']` with `PORT`;
- `tests/app/migrate.test.mjs` should need no change.

## Unit 2, app
- `app/deliver/use-cases.mts`: `DeliveryInput` gets `npm?: { dryRun?: string; pr?: string }`. `open()` passes it to `parseArguments`, and `Run` gets `dryRunFromNpm` for the two dry-run lines.
- `app/setup/use-cases.mts`:
  - `SetupInput` gets `npmDryRun?: string`, passed to `setupOptions` by all three use cases (`init`, `adopt`, `skills`).
  - Each use case calls `setupOptions` as its first line.
  - `AgentInstall.tools(agents)` and `install(agents, report)` take the checked list.
  - Delete `options` from core, and the "0.1.x defects kept" sentence about `--agents` in the header.
- `app/shoot/use-cases.mts`: call `parseShootArguments` before `readDesign` (CR-08). Correct the header about `--lang`.

**Tests** (`npm run test:app`)
- `deliver` and `pull` with an unknown option: refused with a damaged `design.json` too, which proves the order (CR-17). No check, no clone, no write.
- `deliver` with npm's dry run: no commit or push, exact last line. With `pr: ''`: branch pushed, no `gh`.
- `init` and `adopt` with `--agents claude,vim`: `writes`, moves and runner calls are empty, on a design that would really be installed or moved (CR-26). This replaces the "0.1.x defect, kept" test.
- `adopt` with npm's dry run: nothing moved, exact line.
- `init` (with and without `--no-install`) and `skills` with npm's dry run: refused, nothing written and no runner call.
- The dry-run constants (`DELIVER_DRY_RUN_LINE`, `PULL_DRY_RUN_LINE`, `ADOPT_DRY_RUN_LINE`): once the app uses the `*DryRunLine` functions, stop exporting them; their tests assert the same literals through `*DryRunLine(false)`.
- `shoot --foo` with a damaged `design.json`: the refusal comes first.

## Unit 3, details
- `details/cli/deliver.mts`: **move `parseArguments(args).pulling` inside the `try`**. It is outside today, so a refusal would end in a stack trace. Pass `npm` on.
- `toolkit/tools/deliver.mts`: `npm: { dryRun: process.env.npm_config_dry_run, pr: process.env.npm_config_pr }`.
- `details/composition-browser.mts`: `composeShoot` takes `errors?` and returns `{ shoot, errors }`, as `composeDelivery` does. Its only caller is `runShoot`.
- `details/cli/shoot.mts`: returns `0 | 1`. Only when `isArgumentRefusal(error)`, write `shoot: <message>`; rethrow everything else (an unknown target keeps today's output). `shoot.mts` sets `process.exitCode` (CR-35).
- `toolkit/tools/serve.mts`: around `portAsked`, print `serve: <message>` and exit 1 on `isArgumentRefusal`. The code stays in the main block: importing `startServer` must not read arguments.
- `details/cli/setup.mts`: pass `npmDryRun: (wiring.environment ?? process.env).npm_config_dry_run`.
- `bin/dezaign.mts`:
  - Refuse a `--content` value starting with `--` (existing message `--content needs a folder`).
  - For `init` and `adopt`: `--content is not an option of init: use --dir <name>` (or `adopt`).
  - HELP: list the options of `adopt` and `deliver`, since refusals point to `dezaign help`.
- `tests/e2e/helpers/design-fixture.mjs`: `childEnvironment` also drops `NPM_CONFIG_PR`.
- Docs:
  - `docs/ARCHITECTURE.md`, "Binding and port": "a trailing `--port` with no value counts as none" becomes: an option without its value, a word that is not a number and any other option are refused (`serve: <message>`, exit 1). Add `command-line` to the core modules listed there and in `dezaign-toolkit-conventions` section 2.
  - `docs/ARCHITECTURE.md`: replace the limit "The other commands do not refuse unknown options" with the rule and the limits below; mention the two new codes.
  - `.agents/skills/design-toolkit/SKILL.md`: the `deliver` row and the serve, shoot and deliver option notes. No README change.

**From the review of unit 2 (round 1)**
- `details/cli/setup.mts` imports `SetupCommand` from core instead of declaring it again. The `npm` passed to the delivery uses `NpmDeliveryOptions` (`core/delivery.mts`).
- `docs/ARCHITECTURE.md`, the line on an unknown `--agents` (about line 186): "An unknown `--agents` of `init`, `adopt` or `skills` is refused before anything is read (DT-72, DT-77)", keeping the sentence on 0.1.x.
- `docs/ARCHITECTURE.md` and the pull request: a dry run of `deliver pull` on a part already the same writes no baseline any more (0.1.x wrote it), and says the dry run line.

**Tests**
- `tests/details/cli.test.mjs`: `runDeliver` and `runShoot` give 1, the exact line and no output. No browser is started for `shoot --foo`. An ordinary failure is still thrown.
- `tests/e2e`:
  - `deliver ui --dryrun --yes`: exact stderr, and the bare repository has no new branch.
  - `npm_config_dry_run=true` and `npm_config_pr=''`, each on a real delivery setup.
  - `serve --foo`, `shoot --foo`, `init --dry-run`, `skills --yes`.
  - `init --agents x --dir other`: `other/` does not exist (the current test expects it to).
  - `dezaign --content <dir> skills` still works; `init --content x` is refused.
  - `HELP` literal.

## Anticipated problems
- **Losing a dry run**: a value option must never swallow the next option (`--message --dry-run`). The missing-value rule prevents it.
- **`--content` written after the command**, or inside a message (`--message --content`), is still removed by `bin` first. Known, unchanged.
- **Tests run through npm** inherit `npm_config_*`: always use `childEnvironment` or an explicit `environment`.
- **Empty versus unset**: `npm_config_pr` is an empty string for `--no-pr`. Test `undefined`, never truthiness.

## Limits to document
- npm swallows a misspelled option given without `--`: `npm run deliver ui --dryrun` still delivers. npm only warns.
- `--message` without `--` is lost and the default title is used. `--port=4400` without `--` is lost and `serve` uses 4300.
- `init` and `skills` have no dry run: `npm exec dezaign init --dry-run` is refused (D6), and so is every `init` or `skills` of someone whose npm settings hold `dry-run=true`.

## Attention points for the guardians
- **Clean architecture**: all wording in core (CR-22); outputs come from the composition (CR-29).
- **Reliability**: every refusal comes before the check, the clone, the browser and the first write. npm's `--yes` is never read.
- **Tests**: exact literals (CR-03); refusals on a target that would really be delivered, installed or moved (CR-26).

## Out of scope
- `comments`, `wireframes`, `diagrams`, `check`, `status` and `documents`, which the ticket does not name. **Discovery ticket (P3)**: apply `readArguments` to them. `npm run check -- --content x` silently checks the default design.
- Two targets given to `shoot` (the last one wins), and an unknown language or viewport (no picture).
- `process.exit` in `deliver.mts` (existing CR-35 debt).

## Done
- Per unit: L1, the layer's tests, the four guardians on the uncommitted diff (`git add -N .`, then `git diff HEAD`) until no Blocking or To fix is open, `npm run test:from-core` or `test:from-app`, then the unit's commit.
- End of side: squash, `npm run test:e2e`, end-of-side review, pull request into `release/0.2.0` with the breaking changes above.
- Manual check, on a copy of a design whose `delivery` is a local repository: `deliver ui --dryrun`, `npm run deliver ui --dry-run`, `npm run deliver ui --no-pr`, then `init --agents zed` in an empty folder.

# 3. Questions

**Q1. Should an option given without its value be refused in every command?** This concerns `deliver --message`, `shoot --lang` or `--viewport`, `serve --port`, and `init --agents` or `--dir`. Today the option is dropped silently: `shoot pages/home --lang` retakes every language, and a trailing `serve --port` falls back to `PORT`. Two tests pin these as 0.1.x behavior, and the ticket speaks only of unknown options.
- **(a) Refuse everywhere**: one rule, and nobody gets something other than what they typed. Drawback: two more small breaking changes.
- **(b) Refuse only in `deliver`**, where it could turn a dry run into a real delivery, and keep the rest. Drawback: the shared rule gets an exception per command.
- **Recommended: (a).** With (b), add an `optionalValue` list to `AcceptedArguments` and leave the two pinned tests alone.

# 4. Read
- **Method and Notion**: `planner.md`, the `plan-guide` skill, tickets DT-77 and DT-68, the proxy's decision, the DT-67 plan. `docs/CONFORMITY-RULES.md`: CR-01 to CR-34 in full, the later ones by rule and scope only. `docs/JURISPRUDENCE.md` does not exist.
- **Code**: `bin/dezaign.mts`; the entry points of the affected commands; core `delivery`, `migration`, `server-args`, `setup`, `shots`, `errors`; app `deliver`, `setup`, `shoot`; details `cli/*`, `composition*`.
- **Tests and docs**: the argument tests of the four levels, `design-fixture.mjs`, and the matching parts of `docs/ARCHITECTURE.md` and the `design-toolkit` skill.
- **npm check**: my first batch also showed `npm_config_dry_run=true` on runs that did not ask for it. Two later batches did not reproduce it, and I did not find the cause. The table above comes from the later batches, except the `--message` row (first batch; the later one confirmed `--message=hello`).
