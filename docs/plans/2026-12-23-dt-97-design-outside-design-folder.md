# 1. Plan: DT-97, root scripts of a design outside `design/`

- **Goal**: a root script always works on the project's own design. An installed toolkit that finds no design refuses instead of using the package's example.
- **Branch**: `fix/DT-97-design-outside-design-folder`, from `release/0.2.0`.
- **Plan file**: `docs/plans/2026-12-23-dt-97-design-outside-design-folder.md`
- **Ticket**: DT-97. The decision says it absorbs DT-93. I did not read DT-93, so check that it is covered before closing it.
- **Side**: back-end only, one part. Estimate: about 60 source lines, 200 test lines, 12 documentation lines.

| Unit | Content | Status |
|---|---|---|
| 1 core | the script text, the allowed names, "is it installed", the two errors | done (56abd05) |
| 2 app | `init` and `adopt` pass the folder, and refuse an unsafe name before writing | done (56abd05) |
| 3 details and entry points | the refusal, `setup.mts` without `paths.mts`, e2e tests, docs | done |

Units 1 and 2 are one commit (56abd05): both tiny, core and app were read together.

Each unit follows AGENTS.md section 3: L1, layer tests, guardians on the uncommitted `git diff HEAD`, then its commit.

## Decisions (project rules or the ticket already settle them)

- **D1. Condition**: `--content` is written when the scripts go to the root and the normalised path (`designDirPath`) is not `design`. So `./design` gets no option, and `apps/web/design` does.
- **D2. Text**: `dezaign --content "apps/web/design" check`, built from `path` (always `/`), never from the raw `dir`. All 11 scripts get it, `design:skills` included: `bin` strips the option, so it is harmless there and one rule is enough.
- **D3. Characters allowed in the path when it goes into a root script**: `/^[\p{L}\p{M}\p{N} ._\-+@(),&'/]+$/u`, that is letters (accents included), digits, space and `. _ - + @ ( ) , & ' /`.
  - It is an allow-list (CR-54).
  - Refused, among others: `"`, `$`, backtick, `%`, `!`, line breaks.
  - I ran a real npm `.cmd` shim through `cmd` on this machine. `"R&D (été) l'app, v+1@x"` arrives intact, but `%OS%` is replaced even inside quotes. In `sh`, `$`, backtick and `"` are the dangerous ones.
- **D4. An unsafe name is refused, not escaped**: no escape works in both `cmd` and `sh`. The refusal comes before anything is written, and only for root scripts. `--inside` still accepts the name.
- **D5. "Installed"** means that a segment of the package folder is exactly `node_modules`. This covers npm, pnpm, the npx cache and global installs. A toolkit linked with `npm link` or `file:` resolves to its real folder, so it keeps the cloned fallback.
- **D6. Only the final fallback is refused.** `DEZAIGN_CONTENT`, `--content` and the upward search do not change. `--content` on a missing folder already gives errors and exit 1 (checked).
- **D7. The refusal is one line on stderr**, `dezaign: <message>`, exit 1, with no Node stack.
- **D8. Existing scripts are never rewritten.** A project's old `design:check: "dezaign check"` is kept, and D7 then tells the person what to do.

# 2. Implementation guide

## Unit 1: core

**`toolkit/tools/core/design-location.mts`**
- `export const PACKAGED_DESIGN_DIR = 'design'`, used by `designFolderIn` here and by `designDirOption` in `setup.mts` (CR-18).
- `export const isInstalledPackage = (packagePath: string): boolean`: takes a path with `/` and looks for an exact `node_modules` segment.
- `export const designNotFoundError = () => new DesignError('design-not-found', …)`, with this message:
  `no design found in this folder nor in the ones above: name its folder with dezaign --content <folder> <command> (in the scripts of package.json too), or create a design with dezaign init`

**`toolkit/tools/core/setup.mts`**
- `dezaignCommand(inside: boolean, path: string): string` gives `dezaign`, or `dezaign --content "<path>"` (D1).
- `wantedScripts(inside, path = PACKAGED_DESIGN_DIR)` builds every script from `dezaignCommand`.
- `keptScriptsLine(kept, command = 'dezaign')` gives `… (${command} <command> does the same).` Without this, the line gives wrong advice for `dz`.
- `scriptDirError(dir)`, code `setup-script-dir`, params `{ dir }`:
  `--dir ${dir}: the scripts of the repository's package.json cannot name this folder (only letters, digits, spaces and . _ - + @ ( ) , & ' /): choose another name, or --inside`
- `checkScriptDir(dir, path, inside): void` throws it when `!inside` and the path does not match D3.

The defaults keep the app compiling and L1 green until unit 2. The existing core tests must pass unchanged, which proves that `design` did not move.

**Tests** (`tests/core/design-location.test.mjs`, `tests/core/setup.test.mjs`)
- `isInstalledPackage`:
  - true: `/a/node_modules/dezaign-toolkit`, `/a/node_modules/.pnpm/x/node_modules/dezaign-toolkit`
  - false: `/a/dezaign-toolkit`, `/a/my_node_modules/x`, `/a/node_modules2/x`
- `wantedScripts(false, 'apps/web/design')`: the whole object. `wantedScripts(true, 'dz')`: plain commands.
- `keptScriptsLine` with a command. Both error texts, code and params.
- `checkScriptDir`: every accepted character, including `é` in composed and decomposed form. One name per refused character (`a"b`, `a$b`, a backtick, `a%b`, `a!b`, `a;b`, `a\nb`), each with that single fault (CR-19, CR-56). The same names pass with `inside`.

## Unit 2: app

**`toolkit/tools/app/setup/use-cases.mts`**
- `placeOf(folder: Folder, flags)` works out `inside` as today, calls `checkScriptDir(folder.dir, folder.path, inside)`, then returns `inside`. `init` calls it before `copyTemplate`, and `adopt` before `#move`, so one place protects both.
- `addScripts` uses `wantedScripts(inside, path)` and `keptScriptsLine(kept, dezaignCommand(inside, path))`.

**Tests** (`tests/app/setup.test.mjs`)
- `init --root --dir dz`, `init --root --dir '.\\ui//./design/'` (script holds `"ui/design"`) and `adopt --root --dir mock`: exact scripts.
- `--root --dir ./design`: plain scripts. `--inside --dir dz`: plain scripts.
- `init` and `adopt` with `--root --dir 'a$b'`: `setup-script-dir`, and `project.writes`, moves and runner calls are empty (`adopt` has already printed its summary). For `adopt`, the cloned design must exist in the world (CR-26).
- A project script kept with `--dir dz`: the exact line.
- The existing `a$&b` test must stay green unchanged, since it uses `--inside` by default.

**Also update here**, or L1 is red: `tests/e2e/setup.test.mjs`, test "with a package.json it adds prefixed scripts…" (`--dir dz`). Its ten generated scripts and its "Kept…" line change.

## Unit 3: details, entry points, docs

- **`toolkit/tools/details/config/design.mts`**: when the search finds nothing, throw `designNotFoundError()` if `isInstalledPackage(packageFolder.split(sep).join('/'))`, else return `ownContent` as today.
- **`toolkit/tools/paths.mts`**: wrap `discoverDesign`. On a `DesignError`, `console.error('dezaign: ' + message)` and `process.exit(1)`; rethrow anything else (CR-06). Update the header comment: the new refusal, and `setup.mts` no longer reads this file.
- **`toolkit/tools/setup.mts`**: drop the import of `paths.mjs`; use `const PACKAGE = resolve(fileURLToPath(new URL('../..', import.meta.url)))`.
- **`bin/dezaign.mts`**: no change.

**Tests, `tests/details/design.test.mjs`**
- An installed toolkit (`<base>/app2/node_modules/dezaign-toolkit/toolkit`) with no design: `design-not-found`.
- The same toolkit with a `design/` above, and with `DEZAIGN_CONTENT`: found.
- The existing cloned fallback test stays unchanged.

**Tests, new `tests/e2e/installed-layout.test.mjs`**

Setup:
- Copy `bin`, `toolkit`, `package.json` and `.agents` from `DIST` into `<temp>/app/node_modules/dezaign-toolkit`, and `EXAMPLE` as its `content/`. The JavaScript example needs no `typescript` package.
- Write the shim `node_modules/.bin/dezaign`: a `.cmd` calling `process.execPath` with `%*` on Windows; elsewhere a `sh` file with `"$@"` and mode 755.

Cases:
1. For `dz`, `apps/web/design` and `été (R&D)`: run `init --root --yes --no-install --dir <name>` with the installed bin. Read `design:check` from `package.json` and run that text with `spawnSync(text, { shell: true, cwd: app })`. Healthy design: exit 0. Then delete its `ui/tokens/tokens.css`: exit 1, and the output names `tokens.css`.
2. An 0.1.x install (script `dezaign check`, design in `dz`): exit 1, empty stdout, exact stderr line.
3. No design at all: `serve`, `check`, `status`, `comments`, `wireframes`, `diagrams`, `documents`, `deliver`, `migrate` each give exit 1, empty stdout and the exact line. Leave `shoot` out, with the reason in a comment: it loads `playwright-core`, absent there.
4. No design at all: `help`, `--version` and `skills` give exit 0. `init` is covered by case 1. Add one `adopt --yes --no-install` of a cloned `design/`.

**Docs, same unit**
- `docs/ARCHITECTURE.md`: "The design folder" (the fallback is for a cloned toolkit only; an installed one refuses) and one line in the list of deviations from 0.1.x.
- `.agents/skills/design-toolkit/SKILL.md`: install step 1 (`--dir`, the scripts carry `--content`, D3) and "Paths and commands" (the refusal).
- `README.md` and its translations in `docs/readme/` (de, es, fr, ja, ko, pt, zh): one sentence at "Everyday commands". For a design in another folder, use the scripts or `npx dezaign --content <folder> <command>`.
- Pull request, "Breaking changes": "An installed toolkit that finds no design now stops with exit 1 instead of using the package's example. If your design is not in `design/`, add `--content "<folder>"` to the `design:*` scripts of your `package.json`: they are not rewritten."

## Traps

| Trap | What to do |
|---|---|
| `setup.mts` imports `paths.mts`, which searches when it is loaded: `npx dezaign-toolkit init` would refuse in every new project | Remove that import in the same unit as the refusal. E2E cases 1 and 4 prove it |
| The error is thrown while modules load, before `runCommand`: Node would print a stack | Catch it in `paths.mts` (D7) |
| `serve` without a design must stop, not hang | Give the `spawnSync` of case 3 a timeout |
| A broken design "fails" for another reason, such as TypeScript not installed | Use the JavaScript example, check exit 0 first, then assert the error line |
| The cloned layout and this repository's `dist/` | They are not under `node_modules`. `tests/e2e/cloned-layout.test.mjs` must pass unchanged |
| On Windows the variable is `Path`, not `PATH` | In the e2e test, find the key whatever its case before adding `.bin`. Start from `childEnvironment()` (CR-36) |
| `--content` is relative | npm runs a script from the folder of its `package.json`, which is the root here. No absolute path in a script |
| `deliver` starts its own `check` | It already passes `DEZAIGN_CONTENT`: nothing to do |

## Attention points for the guardians

- **Conformity**: CR-07, CR-18, CR-22 (no wording in the use case), CR-54, CR-77 (messages name `dezaign …`, never `npm run …`).
- **Reliability**: the refusal comes before any write; the name is checked in the form that is written (CR-55).
- **Test**: CR-03, CR-19, CR-26, CR-56.

## Out of scope

- Rewriting existing installs, DT-1, and the refusal of unknown options by the other commands.
- **Discoveries, for a Debt ticket**:
  - `runCommand` prints `cd <dir>` without quotes when the name has a space.

## Done

- The three units are clean and committed, then squashed.
- `npm run test:e2e` is green, then the end-of-side review.
- Manual test for Arnold: in a throw-away project, `init --root --dir dz`, break the design, `npm run design:check` must fail.

# 3. Questions for Arnold

None.

# 4. Read

- **Notion**: DT-97 and the decision DT-42d-2.
- **Method**: `planner.md`, `plan-guide`, `AGENTS.md`. In `docs/CONFORMITY-RULES.md`, all the titles, and the full text of CR-54 to CR-56 and CR-77 only.
- **Code**: `bin/dezaign.mts`; every entry point of `toolkit/tools/`; `core/setup.mts`, `core/design-location.mts`, `core/errors.mts`, the start of `core/layout.mts`; `app/setup/use-cases.mts`; `details/config/design.mts`, `details/composition-commands.mts`, `details/error-text.mts`, `details/cli/setup.mts`, `details/cli/failure.mts`.
- **Tests**: the design-location, design, entry-points and cloned-layout tests and the e2e helper in full; parts of the three setup test files.
- **Docs**: the parts of `docs/ARCHITECTURE.md`, `README.md` and the `design-toolkit` skill about installing and finding the design.
- **Not run**: the test suite. The scripts of D2 were not run through npm itself; only the quoting was tried, on Windows. `git status` is clean before and after.
