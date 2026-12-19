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
