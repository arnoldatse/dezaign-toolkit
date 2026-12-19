# Conformity rules of the Dezaign Toolkit

The project rules found by the guardians over time (skill `guardian-protocol`, section 12). Read this file before writing code; every review checks it, citing the rule's ID (`CR-xx`) as its rule. A rule never weakens or contradicts the specification, an ADR, a skill or another rule. The repository is the source of truth; its French copy is the sub-page "Règles de conformité" of the project page in Agent Memory, refreshed when the work is closed.

One entry per rule: the rule in one sentence, the risk it prevents, its scope, how it is checked, and where it comes from.

## Rules

### CR-01 — The rules of a development tool are pure functions, tested in `tests/tooling/`

- **Rule**: what a script of `scripts/dev/` decides (which layer a file is in, what a layer may import, which package files are allowed, which format problems a file has) is a pure function in `scripts/dev/lib/` that takes text or paths and returns values; the script only reads the files, calls the function and prints. Each function has tests in `tests/tooling/` with exact literal expectations, and its file is in `tests/coverage-scope.json`.
- **Risk**: a check that is only a script cannot be tested without running the whole repository, so it silently stops checking (a wrong regular expression, a path that no longer matches) and L1 stays green.
- **Scope**: `scripts/dev/*.mjs` and `scripts/dev/lib/*.mjs`.
- **Check**: review; `npm run coverage` fails under 90 % on a listed file; a new rules file that is not in `tests/coverage-scope.json` is a finding.
- **Source**: the tooling review of DT-18 (2026-12-18), applied to `rules.mjs` and `layers.mjs`.

### CR-02 — A check of what is published is an allow-list

- **Rule**: a check on the content of the npm package, of `package.json` `files` or of `.gitignore` says what is allowed (the shipped paths) and flags everything else; it never lists what is forbidden. A new file is therefore refused until a ticket allows it.
- **Risk**: a deny-list lets a new development file (a skill, an agent, a note) reach the public package or repository the day nobody thought to add it to the list.
- **Scope**: `forbiddenPackagePaths` in `scripts/dev/lib/rules.mjs`, the `files` list of `package.json`, the ignore rules of `.gitignore`.
- **Check**: `npm run check:dev` (package check on `npm pack --dry-run`); review of any change of these three places.
- **Source**: the tooling review of DT-18 (2026-12-18).

### CR-03 — Characterization tests assert exact literals

- **Rule**: a test that pins the behavior of 0.1.x (`tests/e2e/`, `tests/legacy/`, and the tests moved from them) compares with `assert.equal` or `assert.deepEqual` against a literal value written in the test (a status, a text, an object, a list), observed from the code before it changes. It never uses `assert.ok` on an object or an array, never computes the expected value with a production function, and never uses `.catch` to hide a failure (a failure that must be tested uses `assert.rejects` or `assert.throws` with the expected error). What varies by machine or day (an absolute path, today's date, a branch name with a time) is built in the test from node's own API, or matched with a pattern that fixes everything else.
- **Risk**: a test that checks only that something exists, or that recomputes its expectation with the code under test, still passes when the behavior changes, so the refactor loses the very safety net it was given.
- **Scope**: every test file of `tests/`.
- **Check**: review by the test guardian; a search for `assert.ok(`, `.catch(` and `assert.equal(…, true)` / `assert.equal(…, false)` in `tests/` finds the exceptions (a boolean is asserted only when it is the thing under test, and the test says why).
- **Source**: the tooling review of DT-18 (2026-12-18), applied to the characterization tests of DT-19a.

### CR-04 — Every `import()` in a layer is a lone string literal, or it is reported

- **Rule**: in a file of a layer (`scripts/dev/lib/layers.mjs`), a dynamic `import(` takes one string literal (alone, or followed by import attributes) and is then checked like a static import; any other argument (a variable, a concatenation, a template with a hole, a condition, nothing) is reported as computed. A concatenation of literals counts as computed.
- **Risk**: a computed specifier cannot be resolved, so a file can reach a forbidden layer or a `node:` module without the layer check seeing it.
- **Scope**: every file of `toolkit/tools/{core,app,details}/` and `toolkit/lib/{core,app,details}/`.
- **Check**: `npm run check:dev` (`scripts/dev/check-layers.mjs`); the cases are pinned in `tests/tooling/layers.test.mjs`.
- **Source**: the guardians' round 1 on DT-19a unit 0 (2026-12-18).

### CR-05 — A core or an app never reads the clock or randomness

- **Rule**: a file of `toolkit/tools/{core,app}/` or `toolkit/lib/{core,app}/` never calls `new Date()` without an argument, `Date.now(` or `Math.random(`; the date, the time or the random value comes in as a parameter (the `Clock` port of ADR-0001 D6, a function argument in a core).
- **Risk**: a hidden clock makes a pure rule return a different result on each call, untestable with exact literals, and it bypasses the port.
- **Scope**: `toolkit/tools/core`, `toolkit/tools/app`, `toolkit/lib/core`, `toolkit/lib/app`.
- **Check**: `npm run check:dev` (`scripts/dev/check-layers.mjs`); the cases are pinned in `tests/tooling/layers.test.mjs`.
- **Source**: the guardians' round 1 on DT-19a unit 1 (2026-12-18): `normalize` of the wireframe and the diagram took today's date itself.

### CR-06 — A wrapper converts only the expected error

- **Rule**: code that calls a core rule and turns its error into a message for the user (a command, a route, a store wrapper) converts only `DesignError`; any other error is rethrown.
- **Risk**: a defect (a TypeError) disguised as a user message hides the bug and changes the crash behavior of 0.1.x.
- **Scope**: `toolkit/tools/*.mjs` now; `details/cli` and `details/http` later. Applies to the rules of `tools/core`, which throw `DesignError`; `check.mjs` also catches the plain `Error` of `lib/core` `normalize` and a `SyntaxError` on purpose (those are the data errors it reports).
- **Check**: review; a `catch (error)` near `fail(` or `send(` starts with `if (!(error instanceof DesignError)) throw error;`.
- **Source**: the guardians' round 1 on DT-19a unit 1.

### CR-07 — One `DesignError` code, one factory

- **Rule**: a `DesignError` code that is raised from more than one place is built by one factory function (for example `unknownSpaceError(space)`); the message and the params exist once. A factory is named after the error (`spaceTakenError`), never like a predicate.
- **Risk**: the same text copied at many sites drifts, and the 0.2.0 move to error keys has to find every copy.
- **Scope**: `toolkit/tools/core`, `toolkit/tools/app`.
- **Check**: review; `grep -c "DesignError('<code>'"` gives 1 per shared code.
- **Source**: the guardians' round 1 on DT-19a unit 1.

### CR-08 — A store checks the input before it reads the file

- **Rule**: a store runs every check that needs only the request, in the order 0.1.x had them, before any file read; only the checks that need stored data come after the read.
- **Risk**: with a damaged file the user would see the read error instead of the input error, and an invalid request would cost a read.
- **Scope**: `toolkit/tools/*-store.mjs`, later the `app` use cases.
- **Check**: review.
- **Source**: the guardians' round 1 on DT-19a unit 1.

### CR-09 — An allow-list exported by a core is frozen

- **Rule**: a list or a table exported from `toolkit/tools/core/` or `toolkit/lib/core/` that an importer could widen (a set of statuses, of platforms, of roots, of parts) is made with `Object.freeze`, nested objects too.
- **Risk**: any importer could widen a validation allow-list for the whole process.
- **Scope**: `toolkit/tools/core`, `toolkit/lib/core`.
- **Check**: review; `grep -nE "^export const [A-Z_]+ = [\[{]" toolkit/tools/core toolkit/lib/core` returns nothing without `Object.freeze` (except `COLORS`; `RESERVED`, a `Set` exported by `lib/core/spaces.js`, is the other kept exception and is checked by review).
- **Source**: the guardians' round 1 on DT-19a unit 1 (the shared constants of `lib/core`, `COLORS` and `RESERVED`, are kept as they were: they are the public API of modules the browser loads).

### CR-10 — A layer's coverage comes from its own tests

- **Rule**: the 90 % threshold of the files of a layer is reached by the tests of that layer (`tests/<layer>/`), not by tests of other layers or of legacy code; every `DesignError` is asserted on its code, message and params together (`tests/core/helpers/refused.mjs`).
- **Risk**: coverage borrowed from `tests/legacy` or `tests/e2e` disappears when those move, and hides untested rules meanwhile; the params are the future error keys.
- **Scope**: `tests/core`, `tests/app`, `tests/coverage-scope.json`.
- **Check**: `node --test --experimental-test-coverage --test-coverage-include="toolkit/tools/core/**" --test-coverage-include="toolkit/lib/core/**" tests/core/*.test.mjs` shows at least 90 % branches on each file.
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
- **Scope**: `tests/core`, `tests/app`, `tests/legacy`.
- **Check**: review by the `test-guardian`, by reading; mutation testing only in the audit phase (skill `test-guardian` section 1).
- **Source**: the test guardian's round 5 on DT-19a unit 1, narrowed by the decision proxy. Existing tests that do not meet it are the Debt tickets of that round (wireframe `strokeToElement` thresholds, `wrap`/`textBlock`/`renderElement`, `renderSvg`, `normalize`/`readingOrder`/`numbered`; `diagram.js`; `markdown.js`; `styles.mjs`).
