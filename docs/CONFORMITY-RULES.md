# Conformity rules of the Dezaign Toolkit

The project rules found by the guardians over time (skill `guardian-protocol`, section 12). Read this file before writing code; every review checks it, citing the rule's ID (`CR-xx`) as its rule. A rule never weakens or contradicts the specification, an ADR, a skill or another rule. The repository is the source of truth; its French copy is the sub-page "Règles de conformité" of the project page in Agent Memory, refreshed when the work is closed.

One entry per rule: the rule in one sentence, the risk it prevents, its scope, how it is checked, and where it comes from.

## Rules

### CR-01 — The rules of a development tool are pure functions, tested in `tests/tooling/`

- **Rule**: what a script of `scripts/dev/` decides (which layer a file is in, what a layer may import, which package files are allowed, which format problems a file has) is a pure function in `scripts/dev/lib/` that takes text or paths and returns values; the script only reads the files, calls the function and prints. Each function has tests in `tests/tooling/` with exact literal expectations, and its file is in `tests/coverage-scope.json`.
- **Risk**: a check that is only a script cannot be tested without running the whole repository, so it silently stops checking (a wrong regular expression, a path that no longer matches) and L1 stays green.
- **Scope**: `scripts/dev/*.mts` and `scripts/dev/lib/*.mts`.
- **Check**: review; `npm run coverage` fails under 90 % on a listed file; a new rules file that is not in `tests/coverage-scope.json` is a finding.
- **Source**: the tooling review of DT-18 (2026-12-18), applied to `rules.mjs` and `layers.mjs`.

### CR-02 — A check of what is published is an allow-list

- **Rule**: a check on the content of the npm package, of `package.json` `files` or of `.gitignore` says what is allowed (the shipped paths) and flags everything else; it never lists what is forbidden. A new file is therefore refused until a ticket allows it.
- **Risk**: a deny-list lets a new development file (a skill, an agent, a note) reach the public package or repository the day nobody thought to add it to the list.
- **Scope**: `forbiddenPackagePaths` in `scripts/dev/lib/rules.mts`, the `files` list of `package.json`, the ignore rules of `.gitignore`.
- **Check**: `npm run check:dev` (package check on `npm pack --dry-run`); review of any change of these three places.
- **Source**: the tooling review of DT-18 (2026-12-18).

### CR-03 — Characterization tests assert exact literals

- **Rule**: a test that pins the behavior of 0.1.x (`tests/e2e/`, and the tests moved from the former `tests/legacy/`) compares with `assert.equal` or `assert.deepEqual` against a literal value written in the test (a status, a text, an object, a list), observed from the code before it changes. It never uses `assert.ok` on an object or an array, never computes the expected value with a production function, and never uses `.catch` to hide a failure (a failure that must be tested uses `assert.rejects` or `assert.throws` with the expected error). What varies by machine or day (an absolute path, today's date, a branch name with a time) is built in the test from node's own API, or matched with a pattern that fixes everything else.
- **Risk**: a test that checks only that something exists, or that recomputes its expectation with the code under test, still passes when the behavior changes, so the refactor loses the very safety net it was given.
- **Scope**: every test file of `tests/`.
- **Check**: review by the test guardian; a search for `assert.ok(`, `.catch(` and `assert.equal(…, true)` / `assert.equal(…, false)` in `tests/` finds the exceptions (a boolean is asserted only when it is the thing under test, and the test says why).
- **Source**: the tooling review of DT-18 (2026-12-18), applied to the characterization tests of DT-19a.

### CR-04 — Every `import()` in a layer is a lone string literal, or it is reported

- **Rule**: in a file of a layer (`scripts/dev/lib/layers.mts`), a dynamic `import(` takes one string literal (alone, or followed by import attributes) and is then checked like a static import; any other argument (a variable, a concatenation, a template with a hole, a condition, nothing) is reported as computed. A concatenation of literals counts as computed.
- **Risk**: a computed specifier cannot be resolved, so a file can reach a forbidden layer or a `node:` module without the layer check seeing it.
- **Scope**: every file of `toolkit/tools/{core,app,details}/` and `toolkit/lib/{core,app,details}/`.
- **Check**: `npm run check:dev` (`scripts/dev/check-layers.mts`); the cases are pinned in `tests/tooling/layers.test.mts`.
- **Source**: the guardians' round 1 on DT-19a unit 0 (2026-12-18).

### CR-05 — A core or an app never reads the clock or randomness

- **Rule**: a file of `toolkit/tools/{core,app}/` or `toolkit/lib/{core,app}/` never calls `new Date()` without an argument, `Date.now(` or `Math.random(`; the date, the time or the random value comes in as a parameter (the `Clock` port of ADR-0001 D6, a function argument in a core).
- **Risk**: a hidden clock makes a pure rule return a different result on each call, untestable with exact literals, and it bypasses the port.
- **Scope**: `toolkit/tools/core`, `toolkit/tools/app`, `toolkit/lib/core`, `toolkit/lib/app`.
- **Check**: `npm run check:dev` (`scripts/dev/check-layers.mts`); the cases are pinned in `tests/tooling/layers.test.mts`.
- **Source**: the guardians' round 1 on DT-19a unit 1 (2026-12-18): `normalize` of the wireframe and the diagram took today's date itself.

### CR-06 — A wrapper converts only the expected error

- **Rule**: code that calls a core rule and turns its error into a message for the user (a command, a route, a store wrapper) converts only `DesignError`; any other error is rethrown.
- **Risk**: a defect (a TypeError) disguised as a user message hides the bug and changes the crash behavior of 0.1.x.
- **Scope**: `toolkit/tools/details/cli` and `details/http` (the data errors of `lib/core` and of a text that is not JSON are caught in the app, `app/shared/files.mts` `unreadable`). Exception (decision proxy, DT-19a unit 3a, Q1): the two route shapes of `toolkit/tools/details/http/route.mts` answer every failure of the action with its text, as 0.1.x did, while the 0.1.x API is frozen (telling a `DesignError` from a defect there joins the 0.2.0 Debt on key-based responses); `details/cli` stays under the rule. Applies to the rules of `tools/core`, which throw `DesignError`.
- **Check**: review; a `catch (error)` near `fail(` or `send(` starts with `if (!(error instanceof DesignError)) throw error;`.
- **Source**: the guardians' round 1 on DT-19a unit 1.

### CR-07 — One `DesignError` code, one factory

- **Rule**: a `DesignError` code that is raised from more than one place is built by one factory function (for example `unknownSpaceError(space)`); the message and the params exist once. A factory is named after the error (`spaceTakenError`), never like a predicate.
- **Risk**: the same text copied at many sites drifts, and the 0.2.0 move to error keys has to find every copy.
- **Scope**: `toolkit/tools/core`, `toolkit/tools/app`.
- **Check**: review; `grep -c "DesignError('<code>'"` gives 1 per shared code.
- **Source**: the guardians' round 1 on DT-19a unit 1.

### CR-08 — A store or a use case checks the input before it reads the file

- **Rule**: a store or an app use case runs every check that needs only the request, in the order 0.1.x had them, before any file read; only the checks that need stored data come after the read, except where 0.1.x ran it after a read: in a behavior-unchanged refactor the 0.1.x order wins, and each exception is listed. The exceptions (DT-19a unit 2): `SetTextUseCase` (`checkKey` and `checkValue` after design.json is read and the language checked), `SetThemeTokenUseCase` for a space (`checkValue` after design.json is read), `CreateSpaceUseCase` (`checkPlatform` after design.json is read and the folder looked at), `MoveSpaceEntryUseCase` (`checkedSpaceId(to)` after design.json is read), `UpdateSpaceUseCase` (the platform check inside `changeSpace`, after design.json is read), `DeliverDesignUseCase` and `PullDesignUseCase` (`checkRequest`, which needs the request and the `delivery` section of design.json, runs after design.json is read, as the command of 0.1.x did).
- **Risk**: with a damaged file the user would see the read error instead of the input error, and an invalid request would cost a read.
- **Scope**: the use cases of `toolkit/tools/app/`.
- **Check**: review; a check that needs only the request and runs after a read is either in the list above or a finding.
- **Source**: the guardians' round 1 on DT-19a unit 1; scope and exceptions by the decision proxy on DT-19a unit 2 (Q1); the delivery by the conformity guardian's round 1 on DT-19a unit 2b (app) (T5).

### CR-09 — An allow-list exported by a core is frozen

- **Rule**: a list or a table exported from `toolkit/tools/core/` or `toolkit/lib/core/` that an importer could widen (a set of statuses, of platforms, of roots, of parts) is made with `Object.freeze`, nested objects too.
- **Risk**: any importer could widen a validation allow-list for the whole process.
- **Scope**: `toolkit/tools/core`, `toolkit/lib/core`.
- **Check**: review; `grep -rnE "^export const [A-Z_]+(: .+)? = [\[{]" toolkit/tools/core toolkit/lib/core` returns nothing without `Object.freeze` (except `COLORS`; `RESERVED`, a `Set` exported by `lib/core/spaces.ts`, is the other kept exception and is checked by review).
- **Source**: the guardians' round 1 on DT-19a unit 1 (the shared constants of `lib/core`, `COLORS` and `RESERVED`, are kept as they were: they are the public API of modules the browser loads).

### CR-10 — A layer's coverage comes from its own tests

- **Rule**: the 90 % threshold of the files of a layer is reached by the tests of that layer (`tests/<layer>/`), not by tests of other layers or of legacy code; every `DesignError` is asserted on its code, message and params together (`tests/core/helpers/refused.mts`).
- **Risk**: coverage borrowed from `tests/legacy` or `tests/e2e` disappears when those move, and hides untested rules meanwhile; the params are the future error keys.
- **Scope**: `tests/core`, `tests/app`, `tests/coverage-scope.json`.
- **Check**: `node --test --experimental-test-coverage --test-coverage-include="dist/toolkit/tools/core/**" --test-coverage-include="dist/toolkit/lib/core/**" tests/core/*.test.mts` (after `npm run build`) shows at least 90 % branches on each file.
- **Source**: the guardians' round 1 on DT-19a unit 1.

### CR-11 — Literals generated from the code are read once against their fixture

- **Rule**: when the expected literals of a characterization test were produced by running the code, they are read once against the fixture before the commit: every flag or branch the test name promises must show in the literal (for example `"zone":true`). A fixture table and its expectation table have the same keys, and the test asserts it.
- **Risk**: a broken fixture becomes a pinned truth (DT-19a unit 1: `data-zone` without a value, so no shape was a zone); an expectation without input never runs.
- **Scope**: `tests/**`.
- **Check**: review by the test guardian; `Object.keys(INPUTS)` equals `Object.keys(EXPECTED)` where both tables exist.
- **Source**: the test guardian's round 2 on DT-19a unit 1.

### CR-12 — A threshold is pinned on both sides

- **Rule**: a characterization test written or changed for a rule with a threshold, a clamp or geometry pins each threshold it targets on both sides (exactly on the limit, just past it), and uses at least one fixture away from the origin and the defaults. A 100 % branch coverage report is not proof that both sides of a condition run (V8 marks an `if` covered even when its false side never runs).
- **Risk**: a condition can be loosened or removed with every test still green (`nearEdge > 0.8` became `> 0.72` or `true` in DT-19a unit 1).
- **Scope**: `tests/core`, `tests/app`.
- **Check**: review by the `test-guardian`, by reading; mutation testing only in the audit phase (skill `test-guardian` section 1).
- **Source**: the test guardian's round 5 on DT-19a unit 1, narrowed by the decision proxy. Existing tests that do not meet it are the Debt tickets of that round (wireframe `strokeToElement` thresholds, `wrap`/`textBlock`/`renderElement`, `renderSvg`, `normalize`/`readingOrder`/`numbered`; `diagram.ts`; `markdown.ts`; `styles.mts`).

### CR-13 — An app helper used by several features lives in `app/shared/`

- **Rule**: a helper of `toolkit/tools/app/` or `toolkit/lib/app/` that more than one feature uses (a path helper, the walk of a folder, the read of design.json, the JSON written with its line endings, the `.gitkeep` of a folder) lives in the `app/shared/` of its side, once; a feature folder imports only its own files, `app/shared/`, the files at the top of `app/` (`ports.mts`), the cores; never another feature's folder at runtime. A use case of another feature is injected by the constructor.
- **Risk**: features that import each other become one block (a change in one breaks the other), and the copies of a helper drift (one keeps the CRLF of a file, another loses it).
- **Scope**: `toolkit/tools/app/` and `toolkit/lib/app/`.
- **Check**: `npm run check:dev` (`scripts/dev/check-layers.mts`: an app feature that imports another feature at runtime is reported; pinned in `tests/tooling/layers.test.mts`); review for the copies.
- **Source**: the guardians' round 1 on DT-19a unit 2 (clean architecture To fix 1, conformity T3).

### CR-14 — An injected use case is typed by its real class, and one test wires the real one

- **Rule**: a use case given to another by its constructor is typed by a type-only import of its real class (`import type` in TypeScript; in JavaScript a JSDoc `import('../documents/use-cases.mjs').RelinkEmbedsUseCase`), never by a structural type written again; and at least one test of the receiving use case wires the real class, not only a fake.
- **Risk**: a structural copy of the type and a fake that answers anything both keep passing when the real use case changes its input, so the two features drift apart unseen.
- **Scope**: `toolkit/tools/app/`, `tests/app/`.
- **Check**: review.
- **Source**: the guardians' round 1 on DT-19a unit 2.

### CR-15 — A single-file removal uses `removeFile`

- **Rule**: code that removes one file (a `.gitkeep`, a JSON, an image) calls `DesignFiles.removeFile`, which refuses a folder; `removeFolder`, which removes everything below it, is called only where a folder and its content must go.
- **Risk**: a recursive removal where one file was meant deletes a whole folder of the design the day the path is wrong.
- **Scope**: `toolkit/tools/app/`, the adapters of `toolkit/tools/details/`.
- **Check**: review; `grep -n "removeFolder(" toolkit/tools/app` lists the few places, each removing a folder on purpose.
- **Source**: the guardians' round 1 on DT-19a unit 2.

### CR-16 — An in-memory fake never gives more than its port promises

- **Rule**: a fake of a port (`tests/app/helpers/`) does exactly what the port's contract says and refuses the rest: no order where the port gives none, no folder made by a write, no move of a missing source, no path outside the grammar of the port (leading slash, empty segment, `.`, `..`, backslash: `Error('Path not allowed: <path>')`).
- **Risk**: a use case that relies on a kindness of the fake (a sorted list, a folder made for it) passes its tests and fails on the real adapter.
- **Scope**: `tests/app/helpers/` and the contract suites of the adapters (`tests/details/file-ports.test.mts`, `tests/details/browser.test.mts`).
- **Check**: review by the test guardian; the contract suite runs the same cases against the fake and the real adapter (unit 3a).
- **Source**: the guardians' round 1 on DT-19a unit 2.

### CR-17 — A test that promises an order of checks proves it

- **Rule**: a test whose name promises that one check runs before another (the input before the file, the source before the target folder) uses a fixture where the later step would fail differently, so that the error seen proves the order (for example a damaged design.json with an invalid request: the input error must come, not the SyntaxError; a missing source with a missing target folder: nothing is made).
- **Risk**: with a fixture where both orders give the same answer, the order can be swapped with every test green.
- **Scope**: `tests/core`, `tests/app`.
- **Check**: review by the test guardian.
- **Source**: the guardians' round 1 on DT-19a unit 2.

### CR-18 — The names of the design folder are written once, in the layout

- **Rule**: the names of the folders and files of the design folder (`ui`, `pages`, `components`, `tokens/themes`, `i18n`, `screenshots`, `architecture/diagrams`, `documents`, `DECISIONS.md`, `design.json`, `.delivery`, …) are written once, in `toolkit/tools/core/layout.mts` (`LAYOUT` for the root, `UI_LAYOUT` for the names inside `ui/`, `ARCHITECTURE_LAYOUT` for the ones inside `architecture/`, `SHOT_FOLDERS`), and read from there by the core, the app and the commands. Every entry of those objects is read somewhere. The names of the old layout that `migrate` moves are the exception: they stay literals, named `OLD_LAYOUT`. The words of a message that name `design.json` as the file the user edits are user-facing text, not layout.
- **Risk**: a name written in several places drifts when one is renamed, and a layout entry nobody reads hides a place that still has its own copy.
- **Scope**: `toolkit/tools/core`, `toolkit/tools/app`, the commands of `toolkit/tools` and `toolkit/tools/details/cli`.
- **Check**: `tests/core/layout.test.mts` (every entry read, and no line of a core, app or `details/cli` file with a quote followed by `ui/`, `architecture/` or `documents/`).
- **Source**: the guardians' round 1 on DT-19a unit 2b (core).

### CR-19 — A rule with a list of accepted values is tested with every accepted value and one refused value

- **Rule**: a rule that accepts a closed list (the platforms, the feature parts, the delivery parts, the plural forms, the attributes that take a text key, the kinds of step of a scenario) has a test that gives it every accepted value, in a table whose size is asserted, and at least one refused value; the list itself is imported from its one source, never copied into the test.
- **Risk**: a value dropped from the list, or a list copied twice that drifts, passes every test that only tries one value.
- **Scope**: `tests/core`, `tests/app`.
- **Check**: review by the test guardian; a hand mutant that drops a value of the list must fail a test.
- **Source**: the guardians' round 1 on DT-19a unit 2b (core).

### CR-20 — A moved rule keeps the timing and the manner of 0.1.x

- **Rule**: when a rule moves out of a command into the core, the command keeps what 0.1.x did when the change would write data, lose a result or change the output on valid data (the order of reads and writes, what is printed before a failure, the assignment that stops on a malformed value). A crash that becomes an error report is an accepted change when it is documented in `docs/ARCHITECTURE.md` and pinned by a test. HEAD and the working tree are compared side by side on malformed fixtures as well as on valid ones.
- **Risk**: a refactor that is neutral on valid data silently writes, loses or reorders on a malformed file (a `package.json` whose `scripts` is a text, a `screens.json` that is not a list).
- **Scope**: every unit of DT-19 that moves a rule out of a command.
- **Check**: the side-by-side run on malformed fixtures, then `tests/e2e` for each accepted difference.
- **Source**: the decision proxy on DT-19a unit 2b (core), Q1.

### CR-21 — A helper that two use-case files need is imported from `app/shared`, never written again

- **Rule**: a helper that two files of `toolkit/tools/app/` need (the test that something exists, the read of a file that must be there, the walk of a folder, the order of names, the read of design.json) is written once in `app/shared/` and imported; a feature never redefines `exists`, `walk`, a sort of names, `readExisting*` or `readDesign` under its own roof. Two helpers never share a name with a different behavior (a JSON writer that keeps the CRLF of the file and one that writes LF are two names: `writeJson`, `writeJsonLf`).
- **Risk**: the copies of a helper drift (a walk that sorts and one that does not, an `exists` that accepts less), and one name that means two things hides a behavior change.
- **Scope**: `toolkit/tools/app/`.
- **Check**: review; `grep -rn "const exists\|function exists\|function walk\|const walk\|function readExisting\|localeCompare" toolkit/tools/app` finds only `app/shared/` (and the documents list, whose 0.1.x sort is `localeCompare`).
- **Source**: the guardians' round 1 on DT-19a unit 2b (app): clean architecture To fix 1, conformity C2.

### CR-22 — A use case holds no wording, no parsing of an answer and no choice of program by data

- **Rule**: a use case of `toolkit/tools/app/` orders what the core gives it: every line it says or asks is built by a function of the core (`core/delivery.mts`, `core/setup.mts`, `core/shots.mts`, …) with its exact text, an answer typed by the user is read by a function of the core (`isYesAnswer`), and which program is run from what a file says is a rule of the core. The exception, decided on DT-19a unit 2b (app) Q1: `pullRequestCommand` (gh for GitHub, glab for GitLab) stays private in `app/deliver/use-cases.mts`, tested through the use case with the fake ProcessRunner.
- **Risk**: wording and choices written inside an orchestration are not tested as rules, are copied when a second command needs them, and change unnoticed.
- **Scope**: `toolkit/tools/app/`.
- **Check**: review; the core test of each function pins its text (CR-03).
- **Source**: the guardians' round 1 on DT-19a unit 2b (app): clean architecture To fix 2, conformity C3; Q1 of the decision proxy.

### CR-23 — A route or a command never computes again what a use case decided

- **Rule**: a route or a command does not compute again a path or a value a use case decided (a target path, a validation): what it needs to word an error comes in the `params` of the `DesignError`.
- **Risk**: two copies of one rule drift and the message names a path that was never used.
- **Scope**: `toolkit/tools/details/http`, `toolkit/tools/details/cli`.
- **Check**: review; `grep -rn "targetId\|checkFolder\|checkPath" toolkit/tools/details` finds nothing.
- **Source**: the clean architecture and conformity guardians's round 1 on DT-19a unit 3a (2026-12-22).

### CR-24 — An HTTP answer is started only when its content is ready

- **Rule**: a route reads or computes everything before `writeHead`, and the last-resort handler checks `headersSent` before it answers.
- **Risk**: a failure after the header makes the last-resort handler throw, and the server stops.
- **Scope**: `toolkit/tools/details/http`.
- **Check**: review; no `await` follows a `writeHead` (`grep -n -A2 writeHead`).
- **Source**: the reliability guardian's round 1 on DT-19a unit 3a (2026-12-22).

### CR-25 — Every external program is started through `NodeProcessRunner`

- **Rule**: an external program is run through the `ProcessRunner` adapter, which gives the system an absolute path on Windows. Outside it only `process.execPath` is spawned. A `.cmd` script run through cmd.exe gets `NoDefaultCurrentDirectoryInExePath`, so that what it calls by its bare name (`node`) is not looked for in the working folder (DT-122). One written exception (DT-42c, decision Q4): `toolkit/tools/details/typescript/` imports `typescript/async` and `typescript/fs`, whose API starts the package's own `tsc` by its absolute path; no user argument, never `tsserverPath`, `cwd` is the toolkit folder, a time limit and `close` are mandatory, and `close` ends the program by force when it does not end by itself (CR-85). No other shipped file imports `typescript`.
- **Risk**: on Windows a program named without a path is looked for in the working folder first, so a file of a cloned repository runs instead of the installed program.
- **Scope**: `toolkit/tools/details` and the entry points of `toolkit/tools`.
- **Check**: `grep -rn "node:child_process" toolkit/tools` finds only the runner (and calls of `process.execPath`); `grep -rnE "(from|import\()\s*['\"]typescript" toolkit bin` finds only `details/typescript/` (the layer check of L1 refuses another import).
- **Source**: the reliability guardian's round 1 on DT-19a unit 3a (2026-12-22).

### CR-26 — A refusal is tested with a target that exists

- **Rule**: a test that a path or a request is refused uses a target that exists and would be served or written if the guard were removed.
- **Risk**: a 404 for a file that is not there proves nothing about the guard.
- **Scope**: `tests/**`, every confinement or access test.
- **Check**: review; deleting the guard on a copy must fail the test.
- **Source**: the test guardian's round 1 on DT-19a unit 3a (2026-12-22).

### CR-27 — Every method of a file port that takes a path is in the refused-path table

- **Rule**: the contract suite of a file port gives the refused paths to every method that takes a path.
- **Risk**: a new method can skip the confinement unseen.
- **Scope**: `tests/details/file-ports.test.mts` and the adapters of `details/fs/`.
- **Check**: review; the table names every path method of the port.
- **Source**: the test guardian's round 1 on DT-19a unit 3a (2026-12-22).

### CR-28 — A test that expects the time or the day of a file sets it itself

- **Rule**: a test that expects the time or the day of a file sets it with `utimes`.
- **Risk**: a clone or a copy changes the times, so the test passes on one machine only.
- **Scope**: `tests/**`.
- **Check**: run the tests on a fresh clone.
- **Source**: the test guardian's round 1 on DT-19a unit 3a (2026-12-22).

### CR-29 — A command calls one use case per operation and takes no decision

- **Rule**: a module of `toolkit/tools/details/cli/` reads the words, calls a use case for the operation and prints; it never chains use cases nor decides between them (independent reads for one display are allowed): no rule, no clock, no lookup, no adapter made by it (the composition gives the outputs).
- **Risk**: a rule in a command is not tested as a rule and drifts from the use cases.
- **Scope**: `toolkit/tools/details/cli`.
- **Check**: review; `grep -rn "Date\.now\|oldDone(\|new ConsoleOutput" toolkit/tools/details/cli` finds nothing.
- **Source**: the clean architecture guardian's round 1 on DT-19a unit 3b (2026-12-22).

### CR-30 — A command is composed only with what it needs

- **Rule**: a composition never reads a file its command does not use (the wireframes, diagrams and documents do not read design.json: `composeCanvases`).
- **Risk**: a damaged file stops commands that do not use it.
- **Scope**: `toolkit/tools/details/composition*.mts`, `details/cli`.
- **Check**: the e2e test of the commands on a design.json that is not JSON.
- **Source**: the conformity guardian's round 1 on DT-19a unit 3b (2026-12-22).

### CR-31 — A path read from design.json is cleaned where it is made

- **Rule**: a folder or a path built from a value of design.json is cleaned (`cleanSegments`, `joinPath`) once, where it is made, for every port that receives it; a value that means the root of a repository is accepted or refused on purpose.
- **Risk**: the file ports refuse what `path.join` of 0.1.x accepted, so a valid setting stops a command.
- **Scope**: `toolkit/tools/core`, `toolkit/tools/app`.
- **Check**: review; a core or app test with `.`, `''`, `./x` and `x//y` for each such setting.
- **Source**: the conformity and reliability guardians' round 1 on DT-19a unit 3b (2026-12-22).

### CR-32 — A fake given to a command records what it receives

- **Rule**: a fake given to a command or a composition records what it receives, and the test asserts it.
- **Risk**: a fake that ignores its input hides a wrong argument.
- **Scope**: `tests/details`.
- **Check**: review.
- **Source**: the test guardian's round 1 on DT-19a unit 3b (2026-12-22).

### CR-33 — An option with a default is tested with a value that gives another result

- **Rule**: a test of an option that has a default uses a value that gives another result than the default.
- **Risk**: an ignored option passes when both values select the same data.
- **Scope**: `tests/**`.
- **Check**: review; replacing the option by its default on a copy must fail a test.
- **Source**: the test guardian's round 1 on DT-19a unit 3b (2026-12-22).

### CR-34 — A unit is closed only when its tests pass on a fresh export of the commit, or in the CI

- **Rule**: before a unit is closed, its tests pass on a fresh export of its content (`git archive` or a clone, plus the uncommitted files of the unit, ignored files left out) or in the CI, not only in the working tree.
- **Risk**: the times of the files, the untracked files and the ignored files of one machine hide a failure that every other checkout has.
- **Scope**: `tests/**`.
- **Check**: run `npm run check:dev` in the export; the CI of the pull request is green.
- **Source**: the test guardian's round 2 on DT-19a unit 0 (2026-12-22).

### CR-35 — A script that prints a report ends with `process.exitCode`

- **Rule**: a script of `scripts/dev/`, or a command of `toolkit/tools/`, that prints a report sets `process.exitCode` and ends by itself; it never calls `process.exit` right after writing. A remaining `process.exit` follows one short line at most, or passes on the status of a child process that wrote to the terminal itself.
- **Risk**: on a pipe the end of the report is lost, so the CI hides what failed.
- **Scope**: `scripts/dev/*.mts`, `toolkit/tools/*.mts`. Still to change, in a Debt ticket (check first that nothing is left open): `toolkit/tools/check.mts`, `toolkit/tools/deliver.mts`.
- **Check**: `grep -n "process.exit(" scripts/dev/*.mts toolkit/tools/*.mts`; `tests/tooling/layers.test.mts` and `tests/e2e/cli.test.mts` (`migrate`) pin a report over 64 KB.
- **Source**: the reliability and conformity guardians' round 2 on DT-19a unit 0 (2026-12-22).

### CR-36 — A test that starts a program removes the inherited `GIT_*` variables

- **Rule**: a test or a test helper that starts a program (the toolkit, git), or gives an environment to a command that starts one, removes the inherited variables whose name starts with `GIT_`, in any case, then adds the ones the test gives (`childEnvironment` of `tests/e2e/helpers/design-fixture.mts`).
- **Risk**: a test started by git (a hook, `rebase --exec`) has `GIT_DIR` set to the real repository, and its `git init`, `add` and `commit` work there instead of on the throw-away copy.
- **Scope**: `tests/**`.
- **Check**: review; `tests/e2e/deliver.test.mts` pins the helper.
- **Source**: the reliability guardian's round 2 on DT-19a unit 0 (2026-12-22).

### CR-37 — A command prints through the `Output` port, whose adapter ignores a closed reader

- **Rule**: what a command prints goes through the `Output` port; its adapter writes through a `Console`, which ignores the errors of the stream as `console.log` does.
- **Risk**: a raw `stream.write` turns `| head` into a crash.
- **Scope**: `toolkit/tools/details`.
- **Check**: `grep -rn "stdout.write\|stream.write" toolkit/tools/details` finds nothing; `tests/details/system.test.mts` pins a closed stream.
- **Source**: the conformity guardian's end-of-side review of DT-19a (2026-12-22).

### CR-38 — Typing never adds a runtime check

- **Rule**: a conversion to TypeScript adds no `?.`, `??`, guard or default: the type is corrected, not the code.
- **Risk**: malformed data of an existing design would give another error or none, a change of behavior nobody asked for.
- **Scope**: every converted file of `bin/`, `toolkit/`, `scripts/` and `tests/`, and every change that turns on a stricter compiler option.
- **Check**: review of the diff of a conversion (it changes types only); `npm run check:dev` with unchanged expectations.
- **Source**: the plan DT-42 (2026-12-22), section 2.8.

### CR-39 — JSON gets its type once, where it is parsed

- **Rule**: a parsed JSON value is typed at the `JSON.parse` or `parsedJson` call (`const design: DesignConfig = JSON.parse(text)`, `const file: CommentsFile = parsedJson(path, text)`), not cast again further on.
- **Risk**: casts spread through the code can disagree, and hide a wrong shape.
- **Scope**: the TypeScript of `bin/`, `toolkit/`, `scripts/` and `tests/`.
- **Check**: review.
- **Source**: the plan DT-42 (2026-12-22), section 2.8.

### CR-40 — Import specifiers use the output extension

- **Rule**: a TypeScript file imports `./x.mjs` or `./x.js`, the name of the compiled file. Exception: between the files of `scripts/` and `tests/`, which Node runs from their sources and nothing compiles, an import names the source (`./x.mts`); an import of `dist/` keeps `.mjs` or `.js`.
- **Risk**: a source extension in a specifier breaks the shipped file or changes a public URL.
- **Scope**: the TypeScript of `bin/`, `toolkit/`, `scripts/` and `tests/`.
- **Check**: the build (`npm run build`), the tests on `dist/` and the type check (`npm run check:types`); review.
- **Source**: the plan DT-42 (2026-12-22), section 2.8.

### CR-41 — Nothing compiled is written next to a source

- **Rule**: the compiler writes to a temporary folder and `dist/` only.
- **Risk**: a compiled file beside its source goes stale, and agents read the wrong one.
- **Scope**: `scripts/dev/`, the tsconfig files.
- **Check**: the build refuses a JavaScript and a TypeScript file with the same output; `tsconfig.build.json` has `noEmit`, so a run of `tsc` by hand writes nothing (`tests/tooling/build.test.mts`); `git status` after a build.
- **Source**: the plan DT-42 (2026-12-22), section 2.8.

### CR-42 — What the package ships is listed once

- **Rule**: what the npm package is made of is written in `scripts/dev/lib/rules.mts` and every tool reads it there.
- **Risk**: a path missing from one copy is silently not published.
- **Scope**: `scripts/dev/`, `package.json` `files`.
- **Check**: a tooling test compares the lists with the entries of `files` (`tests/tooling/rules.test.mts`).
- **Source**: the conformity guardian, 2026-12-22, DT-42a U0.

### CR-43 — A script that filters or gates is tested by running it

- **Rule**: a script of `scripts/dev/` that filters (which files it reads) or gates (whether it goes on after a failure) has a test that runs the script itself, with a fixture that each branch of the gate changes.
- **Risk**: a tested rule that the script does not call, or calls with an old filter, lets a check stop silently while L1 stays green.
- **Scope**: `scripts/dev/*.mts`.
- **Check**: review by the test guardian; `tests/tooling/`.
- **Source**: the test guardian, 2026-12-22, DT-42a U0.

### CR-44 — Every call on `dist/` is tried again while the file is busy

- **Rule**: every call of a development tool that reads or changes `dist/` goes through `whenFree` (`scripts/dev/lib/build.mts`).
- **Risk**: on Windows another build or a reader makes a call fail for a moment with `EPERM` or `EBUSY`.
- **Scope**: `scripts/dev/`.
- **Check**: review of the `*Sync` calls of `scripts/dev/build.mts`.
- **Source**: the reliability guardian, 2026-12-22, DT-42a U0.

### CR-45 — A public address kept by a façade has a test that aims at the façade

- **Rule**: a `/lib/<name>.js` address that re-exports a module of a layer (a façade) has a test that loads the façade itself and compares its exports with the module's, and one that asks the server for both addresses.
- **Risk**: the screens import these addresses in a way no build checks, so a lost or partial façade leaves every test green.
- **Scope**: every façade of `toolkit/lib/`.
- **Check**: `tests/core/lib-facades.test.mts` (those that load in Node), `tests/e2e/public-addresses.test.mts` (all, in the browser), `tests/e2e/http-api.test.mts` (the core ones); a new façade is added to them.
- **Source**: the test guardian, 2026-12-22, DT-42a U1.

### CR-46 — A `Raw*` type never gives an unchecked value the type of the checked one

- **Rule**: in the type of a value that is not checked yet, a field is `unknown`, or a wide type the code reads again, said to be unchecked; the assertion comes after the existing check.
- **Risk**: a type that says too much makes a reader think the check useless.
- **Scope**: the TypeScript of `bin/` and `toolkit/`.
- **Check**: review of the `Raw*` interfaces.
- **Exception**: `RawDesign` stays a top-level `Partial<DesignConfig>`: its comment says the content of its entries is unchecked. Decided in U2 (DT-42b): the `check-*` rules need no partial entries (their checks compile on the plain entry types, which would otherwise need casts or guards); what a rule reads without looking for it (pages, components, languages) is typed as there, and `core/check-design.mts` says that nothing is checked. `RequestBody` (`toolkit/tools/details/http/wire.mts`) gives a field the type its use case takes, never a more precise one; its comment says nothing is checked (DT-42b U4).
- **Source**: the conformity guardian, 2026-12-22, DT-42a U1.

### CR-47 — An outside value is looked up in a table with `Object.hasOwn`, never with `in`

- **Rule**: whether a value from a file or a request is a key of a table, or of a dictionary of texts, is asked with `Object.hasOwn`, after `typeof value === 'string'` when its type is not proven (`hasOwn` turns `['blue']` into `'blue'`). For a lookup without `in` (`table[value]`), a table with no prototype (`__proto__: null`) is accepted too.
- **Risk**: a name every object has (`constructor`, `toString`) passes the validation.
- **Scope**: `toolkit/`.
- **Check**: three searches and the review.
  - `grep -rnE " in [A-Z]" toolkit` finds no table lookup (comments, texts and types only).
  - `grep -rnE "[(!&|?] *[A-Za-z_]+ in [a-z][A-Za-z]*\b" toolkit --include=*.js --include=*.ts --include=*.mts --exclude-dir=i18n` (the `name in args` form) finds, besides comments and message texts, only `toolkit/lib/details/screens/modes/edit-page.ts` `previewText` (`name in args`, a Debt ticket) and `toolkit/tools/core/delivery.mts` `target in remote` / `target in local` (their keys are file paths: no inherited name can match).
  - `grep -nE "\bin (dictionaries|reference)" toolkit/tools/core/check-texts.mts` finds nothing.
  - A lookup without `in` is found by the review only.
- **Remaining** (one Debt ticket): `previewText` of `toolkit/lib/details/screens/modes/edit-page.ts` (`name in args`) and the `shoot` viewports (`config.viewports[viewport]`, `toolkit/tools/app/shoot/use-cases.mts`, a name read from `screens.json`).
- **Source**: the reliability guardian, 2026-12-22, DT-42a U1.

### CR-48 — A documented update command reaches the next version from the range `init` writes

- **Rule**: a documented command that updates the toolkit installs the next version from the range `init` and `adopt` write in the user's `package.json` (`npm install --save-dev dezaign-toolkit@latest`).
- **Risk**: a `^0.x` range does not cross a minor version, so the user stays on the old version with no message.
- **Scope**: the READMEs, the shipped skills and the messages of the commands.
- **Check**: `git grep -n "npm update dezaign"` on these files, then review.
- **Source**: the conformity guardian, 2026-12-22, DT-42a end of side (the command of `deliver`: DT-52).

### CR-49 — An `as` or a `!` is kept only when it is needed

- **Rule**: an `as` or a `!` is kept only if compilation fails without it, or if it replaces an `any` or makes a returned type precise. An object literal read by a `string` key needs no `as` on the key (TypeScript 7.1 gives `T | undefined`), and one would hide the case tested next.
- **Risk**: a useless assertion hides a future type error and makes a reader think there is a risk.
- **Scope**: the TypeScript of `bin/`, `toolkit/`, `scripts/` and `tests/`.
- **Check**: review; remove the assertion on a copy and run `tsc` again.
- **Source**: the conformity guardian, 2026-12-22, DT-42b U2.

### CR-50 — A type parameter is also used by the parameters, never by the return type alone

- **Rule**: a type parameter of a function appears in its parameters too, not only in what it returns.
- **Risk**: the caller names the type it wants and gets it unchecked: an assertion the searches of CR-49 do not see.
- **Scope**: the TypeScript of `bin/`, `toolkit/`, `scripts/` and `tests/`.
- **Check**: review.
- **Source**: the conformity guardian, 2026-12-22, DT-42b U3.

### CR-51 — The unit that renames a file updates what names it

- **Rule**: the unit that renames a file updates, in the same commit, the documents, rules, skills and comments that name it by its path.
- **Risk**: agents follow a path to a file that is not there, or read a rule about a form the code no longer has.
- **Scope**: the whole repository; not the import specifiers (CR-40), the mentions of the 0.1.x files, the paths given as test data, nor the past plans.
- **Check**: `git grep` of the old names after the rename; review.
- **Source**: the clean architecture and conformity guardians, 2026-12-22, DT-42b U3.

### CR-52 — An ambient module pattern keeps the whole public address, with its star at the end

- **Rule**: an ambient module declared by a pattern writes the whole public address and puts the star at the end (`'/lib/x.js*'`), never at the start.
- **Risk**: a wide pattern lets an import of a wrong path compile.
- **Scope**: `types/`.
- **Check**: `grep -rn "declare module '\*" types` finds nothing.
- **Source**: the conformity guardian, 2026-12-22, DT-42b U4.

### CR-53 — A use case's result type is exported by its app feature

- **Rule**: every named type in the result of an `execute` that a route calls is exported by the file of that use case, or comes from `toolkit/lib/core/`.
- **Risk**: the front-end does not find the contract in one place, and reaches into `tools/core` for a part of it.
- **Scope**: `toolkit/tools/app`.
- **Check**: review, with the table of the contract types in `docs/ARCHITECTURE.md`.
- **Source**: the conformity guardian, 2026-12-22, DT-42b end of side.

### CR-54 — A security parser names by the characters allowed

- **Rule**: a pattern that reads a name in a file from outside (an element, an attribute, a scheme, a query) lists the characters the name is made of, never the ones it excludes.
- **Risk**: the HTML parser separates words on other characters than the pattern does (a form feed), so what follows passes unchecked.
- **Scope**: `toolkit/lib/core`, `toolkit/tools/core`.
- **Check**: review of the `[^…]` patterns.
- **Source**: the reliability guardian, 2026-12-22, DT-39 U1.

### CR-55 — A value is checked in its final form

- **Rule**: a value is validated as it will be used, never while it still holds a placeholder replaced later, and no later replacement changes it.
- **Risk**: what is put back afterwards escapes the check.
- **Scope**: `toolkit/lib/core/markdown.ts` and every rendering that keeps parts aside; a path built from a checked one (`uiPath`, `joinPath` after `isReadablePath`) is checked again as built, since a prefix can pass the limit of the ports.
- **Check**: review; a test with a code span in each part of a link; a length tested on both sides of the limit with its prefix.
- **Source**: the reliability guardian, 2026-12-22, DT-39 U1; the test and reliability guardians' round 1 on DT-42c-2 unit 2.core.

### CR-56 — A refused case has one reason to be refused

- **Rule**: each case of a table of refusals, and each test example that proves something is refused or left out, would be accepted but for the one thing it tries.
- **Risk**: the guard it aims at can be removed with every test still green.
- **Scope**: the refusal tables of `tests/`.
- **Check**: review by the test guardian.
- **Source**: the test guardian, 2026-12-22, DT-39 U1; its round 1 on DT-73 unit front-end core (2026-12-23).

### CR-57 — Each value put in a built HTML attribute has a nested-quote case

- **Rule**: each value inserted in an attribute of HTML the toolkit builds has a test with nested content that carries quotes.
- **Risk**: a single attribute left unescaped reopens the injection.
- **Scope**: the tests of the HTML renderings of `toolkit/lib/core/`.
- **Check**: review by the test guardian.
- **Source**: the test guardian, 2026-12-22, DT-39 U1.

### CR-58 — Content kept as written follows every format it is written into

- **Rule**: content that is checked and kept as written is checked against the rules of each format it is written into (the HTML of the page and the XML of a saved file).
- **Risk**: a value valid in one breaks the other.
- **Scope**: `toolkit/lib/core`.
- **Check**: review, and a test that reads the produced file. The shape checker does not fully follow it yet (ticket "saved .svg unreadable", 2026-12-22).
- **Source**: the reliability guardian, 2026-12-22, DT-39 U1.

### CR-59 — A list of files to be read keeps only what is a file

- **Rule**: paths taken from a listing to be read are passed through `filesAmong` (`app/shared/files.mts`: `kind` is `'file'`, not merely not null); a use case that stops on the others on purpose says so in a comment.
- **Risk**: a symbolic link is listed as a file and may be a folder or nothing when it is read, so one link stops a whole command or screen.
- **Scope**: `toolkit/tools/app`.
- **Check**: review of the calls of `walk(`, `filesUnder(`, `walkFiles(` and `.list(` followed by `readExisting`; a test with a broken link and a link to a folder.
- **Source**: the conformity and reliability guardians, 2026-12-22, DT-39 U2.

### CR-60 — A test that says "one" or "each" compares the whole list

- **Rule**: a test whose name promises one element, or each element, compares the whole list it looks at, never its beginning or a filtered part.
- **Risk**: an element twice or one too many passes unnoticed.
- **Scope**: `tests/`.
- **Check**: review by the test guardian; `grep -rn "slice(0," tests`.
- **Source**: the test guardian, 2026-12-22, DT-39 U2.

### CR-61 — A folder removed after its content is moved refuses first what it would leave out

- **Rule**: an operation that removes a folder after moving its content refuses, before the first move, every file or folder it cannot read (`isReadablePath` on `filesUnder` of the whole source); the filter of CR-59 is for reads and never decides what is left to be removed.
- **Risk**: a file left out in silence is deleted with the folder.
- **Scope**: `toolkit/tools/app`.
- **Check**: review of every `removeFolder(` that follows a filtered list; a test with a name the ports refuse that compares the files before and after.
- **Source**: the reliability and test guardians, 2026-12-22, DT-39 U2.

### CR-62 — A file adapter is rooted at the unit of trust

- **Rule**: a file adapter is rooted at one unit of trust (one clone, one design), never at a folder that holds several.
- **Risk**: a link leads from one to the other (a repository address with its token read from the clone of another repository).
- **Scope**: `toolkit/tools/app`, `toolkit/tools/details`.
- **Check**: review; a test with two clones.
- **Source**: the reliability guardian, 2026-12-22, DT-39 U3.

### CR-63 — A path of a design or a clone is reached only through a file adapter

- **Rule**: a path that comes from a design or a clone is read, opened or looked at only through a file adapter, or after the same link check (`mayReach`, `leadsOutside`); a path a port refused is never read again with `node:fs`, not even to word an error. One exception: a `stat` before the check is admitted when the answer does not depend on it (`http/static.mts`, which looks for the file then checks its links: 404 either way, nothing read).
- **Risk**: the guard is bypassed: a read beside the adapter follows a link out of the design (and a pipe or a device stops the server).
- **Scope**: `toolkit/tools/details`.
- **Check**: `grep -rn "node:fs" toolkit/tools/details`, each file outside `details/fs/` justified; review.
- **Source**: the reliability, conformity and clean architecture guardians, 2026-12-22, DT-39 U3.

### CR-64 — Retries have a bounded total time

- **Rule**: an action tried again has a total time bounded by the code that tries it, never by a per-entry option of a recursive call; a test where the obstacle stays measures it.
- **Risk**: nested retries multiply: a command stays silent for hours.
- **Scope**: `toolkit/tools`, `scripts/dev`.
- **Check**: review and the test.
- **Source**: the reliability guardian, 2026-12-22, DT-39 U3.

### CR-65 — A security option of an adapter is tested through each composition

- **Rule**: an option that widens or narrows what an adapter allows is tested through every composition or factory that makes the adapter, not on the adapter alone.
- **Risk**: a permissive wiring cancels a protection that is well tested.
- **Scope**: `toolkit/tools/details/composition*.mts`, `toolkit/tools/details/fs/`.
- **Check**: review.
- **Source**: the test guardian, 2026-12-22, DT-39 U3.

### CR-66 — A rule of one system is proven on every system, or skipped with a reason

- **Rule**: a rule that depends on the system (Windows drives, POSIX rights) is a pure function tested with `path.win32` and `path.posix`, or a test skipped with a written reason, never a silent `return`.
- **Risk**: the CI runs Ubuntu only, so a case can look green and never run.
- **Scope**: `toolkit/tools/details/`, `tests/details/`.
- **Check**: review.
- **Source**: the test guardian, 2026-12-22, DT-39 U3.

### CR-67 — Nothing is removed because a source that cannot be reached looks empty

- **Rule**: before an operation removes because a source is empty, it checks that the source is absent or can be read; a source that is listed and cannot be reached stops it.
- **Risk**: files are lost: what cannot be reached reads as nothing there.
- **Scope**: `toolkit/tools/app`.
- **Check**: review; a test with a link that leads outside.
- **Source**: the reliability guardian, 2026-12-22, DT-39 U3 (C2).

### CR-68 — A text from outside is inserted by a replacer function

- **Rule**: a text that comes from a request, a file or an option is put into a string with `replace(pattern, () => …)`, never as a replacement string.
- **Risk**: `$&`, `$'`, `$1` or `$$` in the text is expanded and corrupts what is written, possibly after its check.
- **Scope**: `toolkit/`.
- **Check**: review of every `.replace(` whose second argument is not a literal or a function. Two known exceptions have tickets: `withAgentNote` in `toolkit/tools/core/setup.mts` and the draggable row of `toolkit/lib/details/dom/folders.ts`.
- **Source**: the plan of DT-30 (2026-12-22).

### CR-69 — CSS text is read, cut and edited only by the reader and the writer

- **Rule**: a stylesheet, a selector, a declaration name or a value read from a stylesheet is split, trimmed, freed of its comments and edited only through `toolkit/tools/core/css-reader.mts` and `css-writer.mts`; never with a local loop, a pattern on the whole text, `split` or `trim()`.
- **Risk**: a second reading forgets strings, escapes, comments or the CSS spaces (a no-break space is not one), and the wrong rule or too much text is written.
- **Scope**: `toolkit/tools/`. Known exceptions, ticketed: `tokensOf` in `core/check-design.mts` (check only) and the one reader of the browser, `toolkit/lib/core/tokens.ts`: tolerant, only shows tokens, never used to write, and held to read a valid sheet as `css-reader` does by `tests/core/lib-tokens.test.mts` (DT-73).
- **Check**: review of every pattern, `split` or `trim()` applied to CSS text outside the two files.
- **Source**: the plan of DT-66 (2026-12-22, section 2.9) and the reliability and conformity guardians' round 1 on its unit U1.

### CR-70 — A stylesheet that cannot be read safely is refused before any write

- **Rule**: when a quote, a comment, a brace or a bracket is not closed, or a declaration to change, remove or copy holds the next one, the request is refused with the path, the problem and the line, for every stylesheet the write depends on; nothing is written and no folder is made.
- **Risk**: a guess about where a rule ends is written into the user's file, and text nobody asked to change is lost.
- **Scope**: every write of a stylesheet (`toolkit/tools/`).
- **Check**: review; a test per use case with a damaged stylesheet that asserts the files and folders unchanged.
- **Source**: the plan of DT-66 (2026-12-22, section 2.9, decision Q1).

### CR-71 — A test of a parser guard gives another result when the guard is missing

- **Rule**: a test case that aims at a guard of a parser uses a text that is read differently without it; a text read the same way with or without the guard protects nothing.
- **Risk**: the guard can be removed with every test green.
- **Scope**: the tests of the readers in `tests/core`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's round 1 on DT-66 unit U1 (CR-56 says it for refusals only).

### CR-72 — A file rewritten or copied from its text is read with `readToEdit`, before the first write or move

- **Rule**: a use case that writes back the text of a file, or copies it into a file it writes, reads it with `readToEdit` (or `readExistingToEdit`), never with `read`; every file of one operation is read before its first write, folder or move. A file only checked or shown keeps `read`.
- **Risk**: `read` replaces the bytes that are not UTF-8, so the write destroys them; a refusal that comes after a move leaves half the work done.
- **Scope**: `toolkit/tools/app`, the files of `DesignFiles` and of `ProjectFiles`.
- **Check**: review of every `.write(` and `writeJson(` whose text was read; a test with a Latin-1 file per use case that asserts the files and folders unchanged.
- **Source**: the reliability, conformity and clean architecture guardians' round 1 on DT-66 units U2 and U3 (decision proxy D2).

### CR-73 — A use case that refuses a file already there removes the one it created when a later write fails

- **Rule**: when a use case refuses to write over a file and a write after the creation of that file fails, it removes the file if something is there now, then throws the error of the write; a failure of the removal does not hide it. What is there is seen in the listing of its folder, never on a `read` or a `kind` that gives null (a broken or leading-outside link and a folder read as nothing), and the clean-up removes only what that listing did not show before the write.
- **Risk**: the leftover makes every later try refused, for a file the person did not write.
- **Scope**: `toolkit/tools/app`.
- **Check**: review; a test with a port whose second write fails, then a second try; each roll-back test has a file that was created and a file that was already there; a link (`LinkedDesignFiles`) and a folder at a target.
- **Source**: the reliability guardian's round 1 on DT-66 unit U2 (decision proxy D3); the reliability and test guardians' round 1 on DT-42c unit 1.app.

### CR-74 — Every read method of a file port is in the link and git-folder suites

- **Rule**: each method of a file adapter that reads is tried on the links (outside, broken, loop, to git's folder) and on git's own folder, besides the refused paths of CR-27; and with `followLinks: true` (a link that leads outside, git's folder), where it must follow them.
- **Risk**: a new method can follow a link out of the design with every test green, or a linked file of the user's repository, read as missing, is written over without its content.
- **Scope**: `tests/details/links.test.mts`, `tests/details/file-ports.test.mts`, `toolkit/tools/details/fs/`.
- **Check**: review; each read method of the port appears in both suites.
- **Source**: the test guardian's round 1 on DT-66 unit U3 (completes CR-27); `followLinks` from its round 1 on DT-72 unit 3.

### CR-75 — A recursive removal is decided on the state read again, never on a forecast

- **Rule**: a removal of a folder is decided on what is read just before it, after the writes of the operation; a rule that forecasts a state (a dry run) never decides a real removal. A source file removed once it is converted is read again and compared with the text converted before the switch to the new files.
- **Risk**: what arrived meanwhile (a screenshot being taken) is deleted with the folder.
- **Scope**: `toolkit/tools/app`. Known exceptions, ticketed ([ticket](https://app.notion.com/p/43f81c63584b810fab0ce29ddaacb3b4)): `app/folders/use-cases.mts:181` and `app/setup/use-cases.mts:399`.
- **Check**: review of every `removeFolder(` and of every removal of a converted source; a test where a file appears, or the source changes, during the operation.
- **Source**: the conformity and reliability guardians' round 1 on DT-67 unit 1 (2026-12-22); the reliability guardian's round 1 on DT-42c unit 1.app.

### CR-76 — A comparison skipped because a file cannot be read is decided on the read error or on `null`, never on a falsy value

- **Rule**: a rule that skips a comparison because a file cannot be read decides it on the error of the read or on `null`, never on a value that is merely falsy.
- **Risk**: data missing for another reason (`undefined`) passes in silence.
- **Scope**: `toolkit/tools/core/check-*.mts`.
- **Check**: review, and a test per cause.
- **Source**: the conformity and clean architecture guardians' round 1 on DT-42c unit 1.core (2026-12-22).

### CR-77 — A new message names a command of the toolkit, never an npm script

- **Rule**: a message added to the toolkit names the command (`the migrate command`, `the check command`), never `npm run …`.
- **Risk**: in an install at the root of a project the script is `design:<command>`, so the command shown does not exist.
- **Scope**: `toolkit/tools`.
- **Check**: the diff of `toolkit/tools` adds no `npm run` outside comments. The messages of 0.1.x are kept (a P3 ticket).
- **Source**: the conformity guardian's round 1 on DT-42c unit 1.app (first decided on DT-67).

### CR-78 — A rule that chooses by the space is tested with two spaces that give different answers

- **Rule**: a test of a rule that reads or writes by space has two spaces whose answers differ (a format, texts, a problem in the second one only).
- **Risk**: with one space, always reading the shared one stays green.
- **Scope**: `tests/app`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's round 1 on DT-42c unit 1.app.

### CR-79 — A file example of a shipped skill is read by the toolkit's reader in a test

- **Rule**: an example of a file whose format the toolkit reads strictly, given by a shipped skill, is a whole file that a test takes from the skill and gives to the reader.
- **Risk**: an example the toolkit refuses makes agents write files that cannot be used.
- **Scope**: `.agents/skills/`.
- **Check**: a test that extracts the code block and reads it (`tests/core/text-files.test.mts` for the typed texts); review.
- **Source**: the conformity guardian's round 1 on DT-42c unit 1.details (2026-12-22).

### CR-80 — `check` decodes a file as the server does

- **Rule**: the check reads a file with the decoding of whoever serves or rewrites it: a file the server refuses as not UTF-8 is read with `readToEdit` and reported.
- **Risk**: a design said "OK" whose page does not show.
- **Scope**: `toolkit/tools/app/check`.
- **Check**: review and a test (`tests/app/check.test.mts`, typed texts). A file `check` only reads and the server shows despite wrong bytes (a JSON file, a Markdown document) keeps `read` and gets no message; a warning for it is a Debt ticket (https://app.notion.com/p/43f81c63584b81c2a7f8ed1023ee181e).
- **Source**: the feature guardian's end-of-side review of DT-42c part 1 (2026-12-22).

### CR-81 — A fake of the DOM finds an element by the argument it receives

- **Rule**: a fake `getElementById` or `querySelector` of a test looks for what it is asked among what was added, never returns a fixed value.
- **Risk**: a wrong id or selector passes every test.
- **Scope**: `tests/**`.
- **Check**: review of the fake `getElementById` and `querySelector`.
- **Source**: the test guardian's round 1 on DT-42c-2 unit 2.core.

### CR-82 — A pattern applied to a file of a design has a linear cost

- **Rule**: a pattern or a scan of a text from a design never starts again from each position of a run: no `\s+` before a searched word without an anchor, no `^\s*` with the `m` flag, no `[\s\S]*?` whose end may be missing.
- **Risk**: one file blocks the server or a command for seconds.
- **Scope**: `toolkit/tools/core`, `toolkit/lib/core`.
- **Check**: review; a test with a long input, or a measure at N and 2N.
- **Source**: the reliability guardian's round 1 on DT-42c-2 unit 2.core.

### CR-83 — A check that leaves files to another check leaves exactly the files that one reads

- **Rule**: a check that leaves out files because another check reads them leaves out exactly the list that one reads (built by the same function), never their folder or their kind.
- **Risk**: a file of the folder that nobody reads passes for sound.
- **Scope**: `toolkit/tools/app/check`, `toolkit/tools/core/check-*.mts`.
- **Check**: review; a test with a file of the folder that the other check does not read.
- **Source**: the clean architecture, conformity, reliability and test guardians' round 1 on DT-42c-2 unit 2.app (2026-12-22).

### CR-84 — A read that tells a missing file from an empty one is tested with an empty file

- **Rule**: a rule that tells a file that is not there (`null`) from an empty one (`''`) has a test with the empty file.
- **Risk**: `!text` instead of `=== null` passes unnoticed, and an empty file counts as none.
- **Scope**: `toolkit/tools/app/`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's round 1 on DT-42c-2 unit 2.app (2026-12-22).

### CR-85 — A program driven over time is killed when it does not end, and its end is awaited

- **Rule**: an adapter that keeps a program running waits for its end when it stops it, and kills it (`SIGKILL`) when it does not end in a bounded time; the polite close of a library is only a request. Every program it gave up on is waited for too.
- **Risk**: a stuck program stays, and keeps Node from ending.
- **Scope**: `toolkit/tools/details`.
- **Check**: a test with a program that ignores the close.
- **Source**: the reliability guardian's round 1 on DT-42c 2.details (2026-12-22).

### CR-86 — What releases a resource started on demand is final

- **Rule**: once an on-demand resource is released, a late request is refused and starts nothing (the retry after a failure is another thing).
- **Risk**: an answer still in flight during a stop starts the resource again, and nobody stops it.
- **Scope**: the adapters of `toolkit/tools/details` and their ports.
- **Check**: the port suite (a call after `close` is refused); a test counts no start.
- **Source**: the reliability guardian's round 1 on DT-42c 2.details (2026-12-22).

### CR-87 — A test that kills an external program uses `SIGKILL`

- **Rule**: a test kills a program it did not write with `kill('SIGKILL')`.
- **Risk**: outside Windows a program may catch `SIGTERM` and the test hangs, while Windows always kills.
- **Scope**: `tests/**`.
- **Check**: `grep -rn "\.kill()" tests`: each case on an external program is justified.
- **Source**: the test guardian's round 1 on DT-42c 2.details (2026-12-22).

### CR-88 — A default time limit is proven through the adapter, on both sides

- **Rule**: a default delay is tested with mocked timers on the adapter made without the option, just before and on the limit (with CR-12 and CR-33), never by the constant alone.
- **Risk**: the constant is no longer used and every test stays green.
- **Scope**: `tests/details`.
- **Check**: review.
- **Source**: the test guardian's round 1 on DT-42c 2.details (2026-12-22).

### CR-89 — A failure turned into a `DesignError` keeps it as the cause, never shown

- **Rule**: an adapter that converts a failure into a `DesignError` passes the original in `cause`; no route, command or page shows the cause.
- **Risk**: a defect disguised as an expected failure cannot be diagnosed.
- **Scope**: `toolkit/tools/details`.
- **Check**: review of each `catch` that throws a `DesignError`; a test asserts `error.cause`.
- **Source**: the conformity guardian's round 1 on DT-42c 2.details (2026-12-22).
- **Exception**: a damaged credentials file (`credentialsDamagedError`, `toolkit/tools/core/credentials.mts`) keeps no cause: the parser's error quotes a file that holds nothing but secrets (reliability guardian's round 1 on DT-116 unit core, 2026-12-23).

### CR-90 — A port added, or given a new use, updates every text that lists or describes it

- **Rule**: the unit that adds a port, or gives an existing port a new use, updates in the same work the port's comment, the table of ports of `docs/ARCHITECTURE.md` and the lists of `dezaign-toolkit-conventions` (CR-51 covers renames only).
- **Risk**: an agent that reads the text left behind is wrong about what the port covers.
- **Scope**: `toolkit/tools/app/**/ports.mts`.
- **Check**: `git grep` of the port's name in the three places; review.
- **Source**: the conformity guardian's round 1 on DT-42c 3.app (2026-12-22).

### CR-91 — A contract suite has a case for each promise of its port

- **Rule**: the contract suite of a port has a case for each promise written in the port's comment that can be seen through the port (with CR-16: the fake gives no more, the suite asks no less).
- **Risk**: a real adapter that forgets a promise passes the suite.
- **Scope**: `tests/app/helpers/*-contract.mts`.
- **Check**: review, sentence by sentence of the port's comment.
- **Source**: the test guardian's round 1 on DT-42c 3.app (2026-12-22).

### CR-92 — What stands in for the server looks an address up as the server does

- **Rule**: the order in which the server looks a path of a design up is written once, in the core (`DESIGN_BASES`, `sourceAddresses`), and read by the server, the compiler and the type checker; the checker is tested with each form of address (absolute, relative, an internal folder, a wrong case) against what the server answers, and any difference kept is written in "Known limits".
- **Risk**: a sound design is refused, or a page that does not load passes `check`.
- **Scope**: `toolkit/tools/details/typescript`, `toolkit/tools/details/http`, `toolkit/tools/core`.
- **Check**: review (`grep` of the lists of bases); `tests/details/type-checker.test.mts`.
- **Source**: the test and clean architecture guardians' round 1 on DT-42c 3.details (2026-12-22).

### CR-93 — A `finally` that closes a resource is tested with work that fails after it opened

- **Rule**: a command or a use case that closes a resource in a `finally` has a test where the work fails after the resource was opened.
- **Risk**: the path that succeeds does not prove the `finally`, and a program left running keeps the command from ending.
- **Scope**: `toolkit/tools`.
- **Check**: review by the test guardian; closing after the `try` without `finally` must fail a test.
- **Source**: the test guardian's round 1 on DT-42c 3.details (2026-12-22).

### CR-94 — A test skipped because a tool is missing fails in the CI

- **Rule**: a test that skips when a tool is not there (a browser, git) fails instead when the `CI` variable is set.
- **Risk**: the CI stays green having verified nothing.
- **Scope**: `tests/`.
- **Check**: review; `grep -rn "skip" tests` (a browser test skips through `tests/e2e/helpers/browser.mts`).
- **Source**: the test guardian's round 1 on DT-42d F2 (2026-12-23).

### CR-95 — The browser tests of a file share one browser context

- **Rule**: the browser tests of a file open their pages in one context, unless a need for isolation is written.
- **Risk**: each new context cost about a second here, so a test nears its time limit and fails on a slower or busier machine.
- **Scope**: `tests/e2e/`.
- **Check**: review; `grep -rn "browser.newPage" tests/e2e` finds none.
- **Source**: the test guardian's round 1 on DT-42d F2 (2026-12-23).

### CR-96 — The header of a shipped skill or agent is valid YAML

- **Rule**: an unquoted value of the header of a shipped skill or agent holds no colon followed by a space (nor ends with a colon) and no space followed by `#`, and starts with no YAML indicator (`[ ] { } & * ! | > % @`, backtick, comma); a quoted value ends with its quote.
- **Risk**: a tool that reads YAML strictly ignores the whole file without saying so.
- **Scope**: `.agents/`.
- **Check**: `tests/tooling/shipped-headers.test.mts`.
- **Source**: the conformity guardian's round 1 on DT-42d-2 (2026-12-23).

### CR-97 — What a long plan went through is read again when it is written

- **Rule**: a use case that plans and then applies reads again, when it writes them, the files the long plan went through (the documents, comments.json): the plan refuses before the first move and never carries their content. The files of the element moved (design.json, texts, registries, the JSON of a canvas) are read after that plan, just before the first move, and may be written from that read.
- **Risk**: what another program or screen wrote while the documents were being read is erased without a word.
- **Scope**: `toolkit/tools/app`.
- **Check**: review of each `plan` / `execute`: the order of the reads; a test with a port that changes a document or comments.json during `move`, and one that changes the element's files during the plan.
- **Source**: the reliability guardian's round 1 and the round 2 on DT-72 (2026-12-23).

### CR-98 — A check made before a repeated step is tested with a fault in the second element

- **Rule**: an operation that repeats a step over several elements has, for each check it makes before the first step, a test whose fault only touches the second element.
- **Risk**: a fault in the first element is refused by the step itself, so the check before the steps can disappear with every test green (completes CR-72).
- **Scope**: `toolkit/tools/app`, `tests/app`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's round 1 on DT-72 (2026-12-23).

### CR-99 — A change of an injected use case updates the comments of those that receive it

- **Rule**: the unit that changes the input or the methods of an injected use case updates, in the same work, the comments that describe it where it is received.
- **Risk**: a wrong contract misleads the next caller (CR-51 covers renames only, CR-90 ports only).
- **Scope**: `toolkit/tools/app`.
- **Check**: `git grep` of the class and instance names, then reading.
- **Source**: the conformity guardian's round 1 on DT-72 (2026-12-23).

### CR-100 — A damaged text from a screen never replaces a sound one

- **Rule**: a use case that saves a text a screen was shown refuses one that holds U+FFFD when the value it replaces does not (`core/damaged.mts`); it never strips the character.
- **Risk**: the screen may have been given the file before it was saved as UTF-8, and saving again would destroy what the conversion rescued.
- **Scope**: the use cases that save a text shown on a screen.
- **Check**: a test: refused on the file, converted, the same save refused.
- **Source**: the reliability guardian's round 1 on DT-72 (2026-12-23), decision of the decision proxy.

### CR-101 — An option of npm is read by one function, in any letter case

- **Rule**: an option given to npm itself is read from the environment only through `npmOption` (`toolkit/tools/details/system/npm-options.mts`): any letter case of its variable, the lower-case form first, an empty value being a value.
- **Risk**: on Linux and macOS `NPM_CONFIG_DRY_RUN=true` reaches the command as written, so a dry run is lost and the design is sent or written for real.
- **Scope**: `bin/`, `toolkit/tools/`.
- **Check**: `grep -rn "env\.npm_config_\|env\.NPM_CONFIG_" bin toolkit/tools` finds nothing.
- **Source**: the reliability guardian's round 1 on DT-77 unit 3 (2026-12-23).

### CR-102 — A replacement of a folder's files deletes first, and removes the folders it empties

- **Rule**: an operation that replaces the files of a folder with another version of them (a pull, a delivery), where a deleted name and a written name may differ by their letter case only, does every deletion before the first write, and skips none for that reason; between the two it removes the folders it has emptied, never the root of the part. A conversion that removes its source files is not concerned: it writes first (CR-75).
- **Risk**: on Windows and macOS `page.md` and `Page.md` are one file, so deleting after writing loses it; an emptied folder stands in the way of a file of its name, or keeps the old letter case.
- **Scope**: `toolkit/tools/app`.
- **Check**: review; a test of the order; e2e of a file renamed by its case, of a folder become a file and of a folder renamed by its case, with a second run that finds no difference.
- **Source**: the reliability, clean architecture and conformity guardians' reviews of DT-62 (2026-12-23).

### CR-103 — A pattern that removes a secret is linear and does not stop at `\s`

- **Rule**: a pattern that removes a secret from a text does not use `\s` as its limit (it names the characters that stop it: ASCII space, tab, line breaks, the separators of the format) and stays linear (no run, such as a URL scheme, that is scanned again from every position).
- **Risk**: `\s` also stops at a Unicode space, so a secret that holds one is shown or kept; a quadratic pattern freezes the command on a long output.
- **Scope**: `toolkit/tools/`.
- **Check**: core tests with U+00A0 in the secret and with a long run before it, exact results; review.
- **Source**: the conformity and reliability guardians' round 1 on DT-60 (2026-12-23).

### CR-104 — A JSON file that may hold a secret never fails with the parser's own error

- **Rule**: the failure to read as JSON a file that may hold a secret (`design.json`, `.delivery/*.json`, `comments.json`, `.dezaign-credentials`, the `package.json` read by `init` and `adopt`) never leaves a command as it is: it becomes an error that quotes neither the file nor the parser's message.
- **Risk**: Node shows the source line of an uncaught `SyntaxError`, the secret with it.
- **Scope**: `toolkit/tools/`.
- **Check**: these files are read with `parsedJson(path, text)` (`core/tree.mts`), or parsed where the failure is caught and replaced; review of each `JSON.parse` of them; an e2e test with a file cut inside the address.
- **Source**: the reliability guardian's round 1 on DT-60 unit app (2026-12-23).

### CR-105 — What a program says of an address with credentials is cleaned of the known secret

- **Rule**: the output of a program that was given an address with credentials is cleaned of that secret as it is known, not only of the `://…@` form.
- **Risk**: ssh repeats `user:password@host` without a scheme.
- **Scope**: `toolkit/tools/app/deliver`.
- **Check**: tests with an output `user:password@host`.
- **Source**: the reliability guardian's round 1 on DT-60 unit app (2026-12-23).

### CR-106 — A table filled with names from a file has no inherited name

- **Rule**: a table or a dictionary whose keys come from a file or a request is a `Map` or an object with no prototype (`Object.create(null)`).
- **Risk**: an inherited name passes for an entry, and `__proto__` changes the prototype instead of adding one.
- **Scope**: `toolkit/`.
- **Check**: review of the `Record<string, …> = {}` filled by a variable.
- **Source**: the conformity and reliability guardians' round 1 on DT-51 unit core (2026-12-23).

### CR-107 — A JSON file a command modifies or copies is parsed before its first write

- **Rule**: a JSON file that a command modifies or copies is parsed before the command's first write or move (a missing file still passes).
- **Risk**: the command stops half-way, and cannot be run again once the file is corrected.
- **Scope**: `toolkit/tools/app`.
- **Check**: a test with a damaged file: the project is unchanged, and a second run succeeds once the file is corrected.
- **Source**: the reliability guardian's round 1 on DT-113 unit app (2026-12-23).

### CR-108 — A fake of a port declares that it implements it

- **Rule**: a fake of a port written in TypeScript declares `implements <Port>`, the port imported with `import type`.
- **Risk**: a port changes, the fake keeps the old shape and the tests of the use cases stay green against a port that no longer exists (CR-16).
- **Scope**: the fakes of `tests/`.
- **Check**: the type check (`npm run check:types`); review that the clause is there.
- **Source**: the plan DT-42e (2026-12-23), section 2.7.

### CR-109 — A subclass redeclares a field of its parent only with `declare`

- **Rule**: a class never declares again a field its parent declares, but with `declare` (a narrower type, no value).
- **Risk**: Node removes the types and keeps the field, so the subclass resets the parent's value to `undefined`.
- **Scope**: `scripts/`, `tests/`.
- **Check**: the type check (`useDefineForClassFields` in `tsconfig.dev.json`: TS2612).
- **Source**: the plan DT-42e (2026-12-23), section 2.5.

### CR-110 — Test data that breaks its type says so where it is declared

- **Rule**: deliberately malformed data is cast `as unknown as <Type>` at its declaration, with a short comment saying what is wrong; a forbidden argument in one call has `// @ts-expect-error: <what is wrong>` above it. A missing field is never added to satisfy a type.
- **Risk**: a reader takes the fault for a mistake and corrects it, or a field added to please the compiler changes what the test proves.
- **Scope**: `tests/`.
- **Check**: review.
- **Source**: the plan DT-42e (2026-12-23), section 2.4.

### CR-111 — A rule that looks for a secret names what is allowed, not what is forbidden

- **Rule**: a rule that decides whether a text holds a secret lists the few forms that are allowed and holds every other one; it looks at every text of what is sent, whatever its shape or key.
- **Risk**: a forgotten protocol, shape or key lets the secret through without a word.
- **Scope**: `toolkit/tools/`.
- **Check**: review; core tests with an unknown protocol and an unexpected shape.
- **Source**: the reliability guardian's round 1 on DT-112 unit core (2026-12-23).

### CR-112 — A control that protects a file sent as it is reads the text sent, not only its parsed value

- **Rule**: a check that keeps a secret out of a file that leaves the machine as written looks at that text too, not only at the object parsed from it.
- **Risk**: `JSON.parse` keeps the last of two keys of one name, so the value it drops is sent without a word.
- **Scope**: `toolkit/tools/core`, `toolkit/tools/app` (the delivery and its check).
- **Check**: review; core and app tests with a key written twice and with an escaped string.
- **Source**: the reliability guardian's round 1 on DT-112 unit app (2026-12-23).

### CR-113 — A secret sent over http:// to this machine goes through no proxy

- **Rule**: a command that sends a secret to a local `http://` address turns the proxy off for that origin (git: `-c http.<origin>.proxy=`); over `https://` the proxy is left as it is.
- **Risk**: a proxy of the environment or of the settings receives the secret in clear, and the local server nothing.
- **Scope**: the git commands that are given credentials (`toolkit/tools/core`, `toolkit/tools/app`).
- **Check**: core tests of the exact arguments, over http and over https.
- **Source**: the reliability guardian's round 1 on DT-116 unit core (2026-12-23).

### CR-114 — A git command used as a security check takes only git's own message for "no repository"

- **Rule**: a git command that decides whether a secret may be written is run with `LC_ALL=C`; only status 128 with `not a git repository (or any` means there is no repository; any other failure is unknown, and nothing is written.
- **Risk**: git also ends with 128 for a repository it refuses to read (dubious ownership), so a check that fails lets the secret into a tracked file.
- **Scope**: `toolkit/tools/app`, `toolkit/tools/core`.
- **Check**: review; a test with 128 "dubious ownership" and one with a null status.
- **Source**: the reliability guardian's round 1 on DT-116 unit app (2026-12-23).

### CR-115 — A file kept private is judged by its real name, and every route to it is tested

- **Rule**: a file the toolkit keeps private is refused by its real name, links followed, in the file adapter, and by every other way that gives a content or a name (static file, compiled script, API list, delivery, package); it is still read by its own name where the toolkit needs it.
- **Risk**: a check on the asked name, or on one route, lets a link with an ordinary name or another route publish a secret.
- **Scope**: `toolkit/tools/`.
- **Check**: tests with a link of another name (file and folder) on each read and write method, and on each route, with sources that exist (CR-26).
- **Source**: the reliability, conformity and test guardians' end-of-side round 1 on DT-116 (2026-12-23).

### CR-116 — A test types the answer of a route with the contract type

- **Rule**: a test that reads the answer of a route types it with the contract type (table "The contract types" of `docs/ARCHITECTURE.md`), never with a shape written by hand.
- **Risk**: the contract changes and the test still compiles.
- **Scope**: `tests/e2e/`, `tests/details/`.
- **Check**: review.
- **Source**: the conformity guardian's round 1 on DT-42e-6 unit U8 (2026-12-23).

### CR-117 — A path removed from a clone's index, written again and ignored is added back by name, with `--force`

- **Rule**: a path removed from the index of a delivery's clone and written again (under the same name, or the same but for letter case or the writing of an accent) is added back by its name with `git --literal-pathspecs add --force`, in batches, only if `git ls-files -z --others --ignored --exclude-standard` lists it; `--force` is never put on the `add --all`.
- **Risk**: a file their repository tracks though its `.gitignore` covers it disappears from the branch without any error; a forced `add --all` sends what they ignore on purpose; a forced add of a path git does not ignore fails on a part folder that is a link.
- **Scope**: `toolkit/tools/app/deliver`.
- **Check**: tests with a tracked and ignored file (renamed, and removed by one part and written by another), a new ignored file that stays unsent, and a part folder that is a link.
- **Source**: the reliability guardian's round 1 on DT-109 unit app (2026-12-23).

### CR-118 — The fix of a defect of one system also has a test that fails without it on the system of the CI

- **Rule**: the fix of a defect that only one operating system shows also has a test that fails without the fix on the system of the CI (Linux); the test that reproduces the defect on its own system says in a comment that it detects it there only.
- **Risk**: the CI stays green when the fix disappears.
- **Scope**: `tests/`.
- **Check**: review; with the fix removed, a test fails under Linux.
- **Source**: the test guardian's round 1 on DT-105 unit details (2026-12-23).

### CR-119 — A name from outside written into a git pattern is escaped for that pattern

- **Rule**: a name that comes from outside (an argument, a file, a folder) and is written into a git pattern, such as a line of a `.gitignore`, is escaped for it (`[ ] * ?`, a leading `#` or `!`); the wildcards of the rule itself are not.
- **Risk**: `#`, `!` or `[` change or cancel the rule without any error, and files meant to stay private can be committed.
- **Scope**: `toolkit/tools/`.
- **Check**: tests with `git check-ignore` on such a name.
- **Source**: the reliability guardian's round 1 on DT-118 (2026-12-23).

### CR-120 — A screen that writes through the API treats a rejected `fetch` as a refusal

- **Rule**: a screen that writes through the local API treats a rejected `fetch` like a refused request and says it to the user.
- **Risk**: the change is lost without a word.
- **Scope**: `toolkit/**/*.{js,ts}` outside `toolkit/tools/`.
- **Check**: review.
- **Source**: the reliability guardian's round 1 on DT-73 unit front-end details (2026-12-23).

### CR-121 — A browser test that acts on an element of limited duration pauses the page's clock

- **Rule**: a browser test that acts on an element that leaves after a time (a toast) first pauses the page's clock.
- **Risk**: the test fails at random on a loaded machine.
- **Scope**: `tests/e2e/`.
- **Check**: review.
- **Source**: the test guardian's round 1 on DT-73 unit front-end details (2026-12-23).

### CR-122 — The declaration of a public module of `toolkit/lib` imports no type from `toolkit/tools`

- **Rule**: the generated declaration of `component`, `dom`, `runtime` or `interact` (the modules a design imports by their public address), and every declaration it re-exports or imports, imports no type from `toolkit/tools/`.
- **Risk**: the `check` command of a design is given `toolkit/lib` only, so such a type becomes `any` there without any message.
- **Scope**: these modules.
- **Check**: `tests/tooling/public-declarations.test.mts` follows the built declarations.
- **Source**: the reliability guardian's round 1 on DT-42f unit U1 (2026-12-23).

### CR-123 — An optional field of our types that may receive `undefined` says so

- **Rule**: an optional field of a type of this repository that may receive `undefined` is written `?: T | undefined`; the conditional spread `...(x && { x })` is only for the types of an external package.
- **Risk**: guards with no use are added at every call, some of them with another meaning (a falsy value left out).
- **Scope**: the TypeScript of `bin/`, `toolkit/`, `scripts/` and `tests/`.
- **Check**: `git grep -nE "\.\.\.\([^)]*&& ?\{" -- bin toolkit scripts tests`, then review of each line found.
- **Source**: the conformity guardian's round 1 on DT-145 (2026-12-23).

### CR-124 — A checking option of the compiler is held by a test that reads the configuration

- **Rule**: a checking option of the compiler that is added or removed changes a test that reads the `tsconfig` files.
- **Risk**: relaxing it breaks nothing, so L1 stays green.
- **Scope**: the `tsconfig` files of the repository.
- **Check**: `tests/tooling/build.test.mts`, "the strict options are on".
- **Source**: the test guardian's round 1 on DT-145 (2026-12-23).

### CR-125 — A test that says one thing is done before another proves it

- **Rule**: a test that says an operation is done before another one makes the first end at least a turn later, or notes both in one journal.
- **Risk**: a removed `await` or two swapped lines stay green.
- **Scope**: `tests/`.
- **Check**: review.
- **Source**: the test guardian's round 1 on DT-19b-1 unit front-end app (2026-12-23).

### CR-126 — Moved code that calls `fetch` keeps the same result on each failure

- **Rule**: code that calls `fetch` keeps, when moved, the same result on a refusal, on a rejection and on a body that cannot be read, and each of the three is tested with the exact request.
- **Risk**: one client replaces many calls, so a message appears or disappears, or an empty list takes the place of an error.
- **Scope**: `toolkit/lib/details/`.
- **Check**: review against section 2.4 of the plan DT-19b; `tests/details/lib-http-client.test.mts`.
- **Source**: the plan DT-19b, section 2.11 (unit P2-D1).

### CR-127 — A native browser function given to a class is wrapped in an arrow function

- **Rule**: a native function of the browser (`fetch`, `setTimeout`…) is given to a class as an arrow function around it, never itself.
- **Risk**: called as a method it throws `Illegal invocation`, which a read with a fallback turns into an empty list; Node does not show it.
- **Scope**: the compositions of `toolkit/lib/details/`.
- **Check**: review.
- **Source**: the plan DT-19b, section 2.11 (unit P2-D1).

### CR-128 — A request body and an answer of the front-end are checked against the contract types

- **Rule**: the body of each request `toolkit/lib/details/http/` writes is checked at compile time against the input type of the contract (table "The contract types" of `docs/ARCHITECTURE.md`), written field by field where the check is unless its type is the shared core one; an answer it reads is asserted with the contract's result type, never with the front-end's model alone.
- **Risk**: a field renamed on the server side still compiles on the front-end, and only an end-to-end test sees it.
- **Scope**: `toolkit/lib/details/http/`, except `http-client.ts`, which does not know the contract.
- **Check**: review.
- **Source**: the conformity guardian's round 1 on DT-19b-1 unit front-end details (2026-12-23); the guardians' rounds 1 and 2 on DT-19b-4 unit front-end details (2026-12-30).

### CR-129 — A module loaded on a page of a design never reaches the composition of the screens

- **Rule**: a module loaded on a page of a design never reaches `lib/details/screens/design-session`, directly or through other modules; nor does a shared browser module (`lib/details/dom/`), which receives what it uses from the screen.
- **Risk**: more reads, and a redirection, on the pages of a design.
- **Scope**: `runtime`, `interact`, the toolbar, the modes, the spec page, `lib/details/dom/`.
- **Check**: `tests/tooling/design-session-reach.test.mts`.
- **Source**: the conformity guardian's round 1 on DT-19b-1 unit front-end details DOM (2026-12-24).

### CR-130 — A key of the browser's storage is written once

- **Rule**: a key of `localStorage` or `sessionStorage` is written once, in `lib/details/storage/`; an exception is named in ADR-0001 and commented where it is.
- **Risk**: a key renamed on one side only loses a setting without any error.
- **Scope**: `toolkit/lib/details/`.
- **Check**: `grep -rnE "'design\." toolkit/lib/details`.
- **Source**: the conformity guardian's round 1 on DT-19b-1 unit front-end details DOM (2026-12-24).

### CR-131 — No source is hidden by a git ignore pattern

- **Rule**: a `.gitignore` pattern meant for a root folder starts with `/`; no source under `bin/`, `toolkit/`, `types/`, `scripts/` or `tests/` is ignored without a named exception.
- **Risk**: the working folder builds while a fresh clone does not, and `git clean -fdX` deletes the files.
- **Scope**: `.gitignore`.
- **Check**: `tests/tooling/ignored-sources.test.mts`.
- **Source**: the test guardian's end-of-side review of DT-19b-1 (2026-12-24).

### CR-132 — A test of a computation starts from a value that is not neutral

- **Rule**: a test of a computation starts from a value that is not neutral (not 1 for a factor, not 0 for a term), and each term of a minimum or a maximum decides alone in at least one case.
- **Risk**: a term can disappear with 100 % coverage and every test green.
- **Scope**: `tests/core/`, `tests/app/`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's round 1 on DT-19b-2 unit front-end core (2026-12-24); extended to `tests/app/` by its round 1 on unit app.

### CR-133 — What a ViewModel gives to draw is there before its signal

- **Rule**: what the view has to draw or do is in the state of the ViewModel, or given by a signal, before the drawing signal; a method that emits a signal never returns it (a boolean that only says whether the action was done, returned without a signal, is not concerned).
- **Risk**: a listener that throws loses the value, and the order of the effects on the screen changes.
- **Scope**: `toolkit/lib/app/**/view-model.ts`.
- **Check**: review; a test with a listener that throws.
- **Source**: the conformity and reliability guardians' round 1 on DT-19b-2 unit front-end app (2026-12-24).

### CR-134 — A ViewModel test reads at the signal what the view reads there

- **Rule**: the listener of a ViewModel test records the state the view reads at that signal, and the test compares the whole list; a test helper never emits the signal it observes.
- **Risk**: a signal forgotten or sent too early passes with 100 % coverage.
- **Scope**: `tests/app/`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's round 1 on DT-19b-2 unit front-end app (2026-12-24).

### CR-135 — A value of the page's address written into HTML is checked or encoded

- **Rule**: a value of the page's address written into HTML is checked against a list, or encoded for the place it goes to.
- **Risk**: a quote or a tag in the address breaks the markup, and a link from elsewhere writes into the page.
- **Scope**: `toolkit/`, outside `toolkit/tools/`.
- **Check**: `grep -rn URLSearchParams toolkit`, then each value is followed to where it is written.
- **Known exception**: `?lang=` in the address of the demos of the spec page, until DT-159 (pinned by `tests/e2e/screen-spec-language.test.mts`).
- **Source**: the reliability guardian's round 1 on DT-19b-2 unit front-end details (2026-12-24).

### CR-136 — Each condition of a moved view has a test before the move

- **Rule**: when a view is moved or split, each of its conditions (the guard of an event, a hidden element, an option of a markup function) has a test that names it; else a new end-to-end file adds one, green before and after.
- **Risk**: a condition lost in the move leaves every test green.
- **Scope**: `toolkit/lib/details/screens/`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's round 1 on DT-19b-2 unit front-end details (2026-12-24).

### CR-137 — A module of `toolkit/lib/core/` is listed where the layers are described

- **Rule**: a unit that adds, renames or removes a module of `toolkit/lib/core/` changes, in the same work, the list of `docs/ARCHITECTURE.md`, of decision D2 of ADR-0001 and of section 2 of the project skill.
- **Risk**: a rule written there is written a second time by someone who does not find it.
- **Scope**: `toolkit/lib/core/`.
- **Check**: `tests/tooling/core-listed.test.mts` (ARCHITECTURE); review for the two others.
- **Source**: the conformity guardian's round 1 on DT-19b-3 unit front-end core (2026-12-29).

### CR-138 — A `!` that moves takes its explanation with it

- **Rule**: code moved with a `!` takes the comment that justifies it, and the header it leaves loses what no longer applies there.
- **Risk**: a header justifies assertions that are no longer there, and the moved ones are not justified.
- **Scope**: `toolkit/`.
- **Check**: review.
- **Source**: the conformity guardian's round 1 on DT-19b-3 unit front-end core (2026-12-29).

### CR-139 — A moved table of constants is pinned whole

- **Rule**: a table of constants that is moved is compared whole to a literal, or each of its entries has a case it accepts and a case it refuses.
- **Risk**: coverage is complete as soon as the module loads, so a lost entry is not seen.
- **Scope**: `tests/core/`, `tests/app/`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's round 1 on DT-19b-3 unit front-end core (2026-12-29).

### CR-140 — A test that says a value does not change reads it after one action

- **Rule**: a test that says a value does not change reads it after a single action, from a state the defect would change.
- **Risk**: two opposite actions hide a write too many.
- **Scope**: `tests/core/`, `tests/app/`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's round 1 on DT-19b-3 unit front-end app (2026-12-29).

### CR-141 — A test of "nothing happens" or "the event is prevented" reads what the guard protects

- **Rule**: a test that says an action does nothing, or that an event is prevented, reads the state or the event that the guard protects.
- **Risk**: the guard can be removed and no test turns red.
- **Scope**: `tests/e2e/`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's round 1 on DT-19b-3 unit front-end details (2026-12-29).

### CR-142 — A changed layer rule or a first caller is written where the layers are described

- **Rule**: a unit that changes a rule of ADR-0001, or gives a first caller to something described as without one, changes in the same work `docs/ARCHITECTURE.md` and section 2 of the project skill.
- **Risk**: the agents read the skill, not always the ADR, and code or judge by a rule that no longer holds.
- **Scope**: `docs/adr/`, `docs/ARCHITECTURE.md`, `.dev-agents/skills/dezaign-toolkit-conventions/`.
- **Check**: `grep -n "no caller yet\|built only"` in the three, and the review.
- **Source**: the conformity guardian's round 1 on DT-19b-3 unit front-end details, modes (2026-12-29).

### CR-143 — An old address that names its exports has a test of its names and objects

- **Rule**: an old `/lib/` address that names its exports has a browser test that compares its names, and its objects, to those of its module.
- **Risk**: the table of the façades only sees `export *`, so a lost name passes.
- **Scope**: `toolkit/lib/*.ts`.
- **Check**: review. No such address is left since DT-19b-6 (their tests went with them).
- **Source**: the test and conformity guardians' round 1 on DT-19b-3 unit front-end details, modes (2026-12-29).

### CR-144 — A key sent after a dialog opens waits for its frame to be loaded and focused

- **Rule**: a test that sends a key to the page after a dialog is opened over it first waits for the frame to be loaded and to have the focus (`tests/e2e/helpers/overlay.mts`).
- **Risk**: the focus given at `load` takes the key, and the test fails on a slow machine.
- **Scope**: `tests/e2e/`.
- **Check**: review.
- **Source**: the test guardian's end-of-side review of DT-19b-3 (2026-12-29).

### CR-145 — A drag is tested with at least two moves of the pointer before the release

- **Rule**: a test of a drag (a move, a resize) moves the pointer at least twice before it releases it.
- **Risk**: a gap added up from one move to the next does not show with a single move.
- **Scope**: `tests/app/`, `tests/e2e/`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's round 1 on DT-19b-4 unit front-end app (2026-12-29).

### CR-146 — A test of a reset starts from a state other than the one it resets to

- **Rule**: a test that says a value is reset sets it to something else first.
- **Risk**: the reset can be removed and no test turns red.
- **Scope**: `tests/`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's round 1 on DT-19b-4 unit front-end app (2026-12-29).

### CR-147 — A design text written into markup is tested with HTML characters

- **Rule**: a design text a screen writes into its markup has a test with HTML characters at each place it is shown.
- **Risk**: an escaping call can be removed and no test turns red.
- **Scope**: `toolkit/lib/details/screens/`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's round 1 on DT-19b-4 unit front-end details (2026-12-30).

### CR-148 — A pointer gesture also ends on pointercancel

- **Rule**: a pointer gesture followed from press to release also ends on `pointercancel`. The two canvases, the canvas shown in a document (`screens/documents/embed-viewer.ts`) and the resize handle of the frame break it until DT-183 is done.
- **Risk**: a cancelled touch or pen gesture stays active and the element follows the pointer.
- **Scope**: `toolkit/lib/details/`.
- **Check**: review by the reliability guardian.
- **Source**: the reliability guardian's round 1 on DT-19b-4 unit front-end details (2026-12-30).

### CR-149 — A size that depends on the zoom is tested at two zooms

- **Rule**: a size a screen computes from the zoom has a test that reads it at two zooms, neither of them 1.
- **Risk**: the division by the zoom is lost in a move and every test stays green.
- **Scope**: `toolkit/lib/details/screens/`.
- **Check**: review by the test guardian.
- **Source**: the test guardian's end-of-side review of DT-19b-4 (2026-12-31).

### CR-150 — An action accepted with Ctrl or ⌘ is tested with both keys

- **Rule**: an action a screen accepts with Ctrl or ⌘ has a test with each of the two keys.
- **Risk**: half of the condition is lost, no test turns red and only the people on a Mac see it.
- **Scope**: `toolkit/lib/details/`.
- **Check**: review by the test guardian: each `metaKey` found by `grep -rn metaKey toolkit/lib/details` has a test that presses `Meta`.
- **Source**: the test guardian's round 1 on DT-19b-5 (2026-12-31).

### CR-151 — A module of the front-end core is imported outside the tests

- **Rule**: a module of `toolkit/lib/core` has at least one importer outside the tests.
- **Risk**: the tests pass on a copy of a rule that no screen runs.
- **Scope**: `toolkit/lib/core/`.
- **Check**: review by the conformity guardian: `git grep` of the module's name in `toolkit/`.
- **Source**: the end-of-side review of DT-19b-5 by the test and conformity guardians (2027-01-01).

### CR-152 — A `/lib/` address is deleted only after its users are searched on the disk

- **Rule**: before a `/lib/` address is deleted, its users are searched in `design/`, `content/`, the shipped skills, the READMEs, `toolkit/tools` and `tests/`. A user found: the address stays, as a façade on the closed list.
- **Risk**: a design, git-ignored or elsewhere, imports the address and gets a 404.
- **Scope**: the addresses of `toolkit/lib/`.
- **Check**: review: a search of the disk (not only of git), tests that build the address from a list of names included.
- **Source**: plan DT-19b, section 2.11 (DT-19b-6).

### CR-153 — What an action targets is kept before it waits

- **Rule**: an action on the open item keeps it before its first `await` and acts on what it kept; each wait is tested with another item opened and with the view left.
- **Risk**: one item written over, moved or deleted in place of another.
- **Scope**: the view models of `toolkit/lib/app/`.
- **Check**: tests that hold the answer of the repository or of the question.
- **Known exceptions**: the canvases (`app/shared/canvas/`, DT-203); a comment chosen while another is deleted (`app/comments/`, pinned by a test).
- **Source**: DT-191 (2027-01-01).

### CR-154 — Writes of an open item wait their turn

- **Rule**: every operation that writes the open item or changes its path, a move by the folders included, goes through one `Turns` (`app/shared/turns.ts`), and an item with a write not done is not read again: what is held is shown. A test of a write asked during another holds the answer after the server's effect, and checks the order of the calls.
- **Risk**: a file written again at its old path or after its delete; typed text replaced or marked saved and not written.
- **Scope**: the view models of `toolkit/lib/app/`.
- **Check**: tests on a held answer.
- **Known exceptions**: the canvases (`app/shared/canvas/`, DT-203); the Edit mode's save and undo (`app/edit/`); a document still being read, not yet open, when the folders move it.
- **Source**: DT-201 (2027-01-01).
