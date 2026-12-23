# DT-42e: plan and implementation guide (planner, 2026-12-23)

Base: `release/0.2.0` at 56eff61. The repository is unchanged: `git status` clean before and after.

**In short**
- 142 JavaScript files remain that belong to this ticket: 16 in `scripts/`, 126 in `tests/`.
- I recommend six pull requests, each safe to merge alone.
- Four questions are at the end. Q1 to Q3 must be answered before the start.
- I tested the approach on a scratch copy. With every script and test renamed to `.mts`, Node 26 runs them directly. All 1,998 tests give the same result as today (1,990 pass, 8 skipped) with the same coverage.
- The type-check work is large: about 4,700 strict errors.

---

# 1. PLAN

**Request**: convert `scripts/` and `tests/` to TypeScript with no change in what they check. This is the last part of DT-42.
**Kanban**: "DT-42e — TypeScript : scripts et tests" (https://app.notion.com/p/43e81c63584b811e92f8d2ec34c5de8f, internal ID DT-48). Planifié, P3, size M, no branch. The real size is **L**.
**Plan file**: `docs/plans/2026-12-23-dt-42e-typescript-scripts-tests.md`
**Side**: development tooling, neither back-end nor front-end. Nothing shipped changes except the script name quoted in `README.md`.

## 1.1 State of the code (tracked files)

| Remaining JavaScript | Files | Lines | Belongs to |
|---|---|---|---|
| `scripts/**` | 16 | 1,286 | **DT-42e** |
| `tests/**/*.mjs` | 126 | ~24,100 | **DT-42e** |
| `toolkit/**/*.js`: 18 in `toolkit/lib/`, 8 screen scripts | 26 | ~5,860 | **DT-19b: not approved, not planned here** |
| `tests/fixtures/designs/example-js/**/*.js` | 4 | 60 | Stays JS: the 0.1.x example that the characterization tests run on |
| `content/ui/components/index.js` | 1 | 4 | Example design. Not in this ticket |
| `tests/tooling/agent-tier.test.mjs` | 1 | n/a | Git-ignored local test of a `.dev-agents` hook. Stays `.mjs` |

`bin/` and `toolkit/tools/` are fully converted. After DT-42e, DT-42 still cannot close, because of DT-19b's 26 files.

## 1.2 Measured on the scratch copy

| Folder | Lines | Strict type errors |
|---|---|---|
| `scripts/` | 1,286 | 201 |
| `tests/tooling` + helper | 1,248 | 169 |
| `tests/core` + helper | 5,768 | 753 |
| `tests/app/helpers` | 1,698 | 400 |
| `tests/app` | 7,116 | 1,349 |
| `tests/details` + helper | 4,647 | 1,122 |
| `tests/e2e` + helpers | 3,646 | 708 |

- Many errors come from untyped helpers (fields of the fakes, options objects), so typing the helpers first should remove part of the rest. I did not measure how much.
- The type check itself took about 0.3 s.
- An adapted emit comparison ran on 135 files after rename and import rewriting: **0 differ**. It left out `scripts/dev/lib` and `compare-emit` itself.

## 1.3 Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Scripts and tests are `.mts`, **run directly by Node 26**, never compiled to a file | The build cannot need a build. Tests still import `dist/`, so they test what ships (Q2) |
| D2 | Between scripts and tests, imports name the **source** (`./x.mts`). Imports of `dist/` keep `.mjs` / `.js` | Node resolves the real file. This is a written exception to CR-40 |
| D3 | New `tsconfig.dev.json` and a **types** step in L1, after the build | Node removes types without checking them, and the test types come from `dist/**/*.d.mts` |
| D4 | One strict level everywhere, no `any` (Q1) | The end criteria of DT-42 ask for "contrôle des types strict vert dans L1" |
| D5 | Types only: no assertion, test title, fixture value or order changes | The tests are the safety net. CR-38 extends to these folders |
| D6 | Helpers are converted before the tests that use them | A `.mts` importing an untyped local `.mjs` is an error. The reverse works, so each PR is safe alone |
| D7 | The runner accepts `.test.mts` **and** `.test.mjs`, permanently | Needed between PRs, then for the local `agent-tier` test |
| D8 | `compare-emit` is extended to these folders, used as proof, then removed in the last PR (Q4) | The approved DT-42 plan says DT-42e removes it |

## 1.4 Pull requests

Create sub-tickets `DT-42e-1` to `DT-42e-6`, as was done for 42c and 42d. All target `release/0.2.0`, in this order.

| PR | Branch | Units (each has its own review loop) | Lines | Status |
|---|---|---|---|---|
| **1** | `refactor/DT-42e-1-typescript-scripts` | **U1** `scripts/`, type check in L1, docs. **U2** `tests/tooling` + `tests/e2e/helpers/design-fixture` | ~2,730 | done (#24) |
| **2** | `refactor/DT-42e-2-core-tests` | **U3** `tests/core` + its helper | ~5,770 | done (#27) |
| **3** | `refactor/DT-42e-3-app-tests` | **U4** `tests/app/helpers` + `fakes.test`. **U5** app tests except the four of PR 4 | ~5,450 | done (#29) |
| **4** | `refactor/DT-42e-4-app-tests-large` | **U6** `deliver`, `not-utf8`, `setup`, `typed-texts` | ~3,360 | done (#30) |
| **5** | `refactor/DT-42e-5-details-tests` | **U7** `tests/details` + its helper | ~4,650 | done (#31) |
| **6** | `refactor/DT-42e-6-e2e-tests` | **U8** `tests/e2e` + `helpers/browser`. **U9** remove `compare-emit`, close the docs | ~3,450 | in progress |

- Line counts are file sizes. Review with `git diff HEAD -M`, which shows only the changed lines.
- PRs 2, 3 and 5 depend on PR 1. PR 4 and PR 5 depend on PR 3, because `tests/details` uses the app helpers. PR 6 is last.
- Stopping after any PR leaves a green repository with some tests still in JavaScript.

## 1.5 Closing loop

- **Each unit**: code, L1, the unit's tests, then the four guardians on the uncommitted diff: `clean-architecture-guardian-lite`, `conformity-guardian` without its feature lens, `reliability-guardian`, `test-guardian`. Fix until no Blocking or To fix is open. Then run the real tests and make one commit.
- **Uncommitted diff**: use `git mv`, then `git add -N` for new files. Guardians read `git diff HEAD -M`.
- **No commit before every guardian of the unit is CLEAN**, a WIP commit included. In PRs with two units, U2 starts only after U1's commit.
- **Each PR**: squash, `npm run check:dev`, `npm run coverage`, end-of-side review (`feature-guardian-lite` + `conformity-guardian` with feature and technical architecture lenses), then the manual check in 2.8.
- One Notion row per guardian run.

---

# 2. IMPLEMENTATION GUIDE

## 2.1 Goal and context

Read first: ADR-0002, `docs/CONFORMITY-RULES.md` (CR-01, 03, 10, 14, 16, 34, 35, 38 to 41, 43, 44, 49 to 51), and the skills `typescript-implementation` and `dezaign-toolkit-conventions`.

Test counts before the work: core 633, app 621, details 410, e2e 229, tooling 105. A count that drops means a test was lost.

## 2.2 U1: `scripts/`, in build order

**1. `tsconfig.dev.json`** (new, root)
```json
{
  "extends": "./tsconfig.base.json",
  "compilerOptions": {
    "noEmit": true,
    "declaration": false,
    "allowImportingTsExtensions": true,
    "useDefineForClassFields": true,
    "lib": ["es2026", "dom", "dom.iterable"],
    "types": ["node"]
  },
  "include": ["scripts", "tests"],
  "exclude": ["tests/fixtures"]
}
```
- `useDefineForClassFields: true` matches what Node does with a class field (problem 1 in 2.5).
- No `allowJs`: files still in `.mjs` are not checked.

**2. `scripts/dev/lib/`**: `git mv` each file to `.mts`, then type it in this order: `rules`, `files`, `build`, `layers`, `tsc`, `run-build`. JSDoc keeps its prose and loses its types.
```
// rules.mts
ORDER, OTHER: readonly string[]
layersFor(layer: string | undefined, flags: readonly string[] = []): string[]
formatProblems(path: string, text: string): string[]
inPackage(path: string): boolean
forbiddenPackagePaths(paths: readonly string[]): string[]
packedPaths(stdout: string): string[]
definedRequirements(markdown: string): Set<string>      citedRequirements(text: string): Set<string>

// files.mts
slashed(base: string, path: string): string
walk(dir: string, out: string[] = []): string[]
testFiles(root: string, folders: readonly string[]): string[]    // filter: /\.test\.m[jt]s$/

// build.mts
type Hashes = ReadonlyMap<string, string>
type Present = { files: Map<string, string>; folders: string[] }
type Differences = { write: string[]; remove: string[]; folders: string[] }
type CompilationResult = { status: number | null; error?: Error & { code?: string }; stdout?: string | null; stderr?: string | null }
type RootFolders = { list(): string[]; modified(name: string): number | undefined; remove(name: string): void; warn(message: string): void }
dictionaryJson(source: string, texts: unknown): string
publishedManifest(manifest: Record<string, unknown>): Record<string, unknown>
compilationFailure(tool: string, result: CompilationResult): string | null
syncPlan(wanted: Hashes, present: Hashes): Pick<Differences, 'write' | 'remove'>
differences(wanted: Hashes, found: Present): Differences
leftOver(wanted: Hashes, found: Present): string | null
whenFree<T>(work: () => T, pause: (milliseconds: number) => void): T
removeStaleTempFolders(files: RootFolders, now: number): void

// layers.mts
type Layer = keyof typeof ALLOWED
type Mode = 'code' | 'line' | 'block' | "'" | '"' | '`'
type ScanState = { source: string; index: number; mode: Mode; last: string; depth: number; templates: number[]; code: string; blank: string }
type Reader = (state: ScanState, char: string, next: string) => void    // MODES: Record<Mode, Reader>
type FoundImport = { specifier: string; typeOnly: boolean }
layerOf(path: string): Layer | null
checkLayers(files: readonly { path: string; source: string }[]): { problems: string[]; checked: number }

// tsc.mts
runTsc(args: readonly string[], cwd: string, tool: string): void
```
- `ALLOWED` stays a plain object literal; annotate its values as `readonly Layer[]`.
- `run-build.mts` points to `../build.mts`.

**3. `scripts/dev/*.mts`**: `build`, `check-layers`, `check-package`, `check-traceability`, `check-dev`, `test`, `coverage`, `compare-emit`. Change the script names inside strings, usage texts and header comments too.
- `check-dev.mts`: starts the `.mts` scripts. Its `node --check` filter stays on `.js` / `.mjs`. In `checkBuilt()`, add `run('types', …, ['scripts/dev/check-types.mts'])` between `package` and `design check`. Update the numbered header.
- `compare-emit.mts`:
  - compare `['bin', 'toolkit', 'scripts', 'tests']`, without `tests/fixtures`
  - filter with `isTypeSource` instead of `isCompiled`
  - add `rewriteRelativeImportExtensions: true`, so `./x.mts` is emitted as `./x.mjs` and compares equal

**4. `scripts/dev/check-types.mts [root]`** (new, thin): `runTsc(['-p', 'tsconfig.dev.json'], ROOT, 'Types')`. It prints `Types: OK`, or the failure with `process.exitCode = 1` (CR-35).

**5. `scripts/readme-images.mts`, `scripts/brand-images.mts`**
- `page: Page` from `import type { Page } from 'playwright-core'`.
- `type Picture = readonly [name: string, path: string, prepare: (page: Page) => Promise<void>]`, with `PICTURES: readonly Picture[]`.

**6. What names these files (CR-51)**
- `package.json` scripts, plus `"check:types": "npm run build && node scripts/dev/check-types.mts"`
- `tests/coverage-scope.json`: 3 paths
- `README.md` line 57 and the seven files of `docs/readme/`
- `docs/ARCHITECTURE.md` lines 13 and 44
- ADR-0001 and ADR-0002; `docs/CONFORMITY-RULES.md` (2.7)
- `AGENTS.md` section 8 and the conventions skill, each with its Notion copy
- `.github/workflows/` needs no change: it calls npm scripts

**7. `tests/tooling`, still `.mjs` in this unit**: only script names and import paths change, plus:
- `helpers/repository.mjs` also copies `tsconfig.dev.json`
- in `run-build.test.mjs`, the fixture test becomes `tests/core/x.test.mts`
- new cases:
  - a type error in a test gives `types failed`
  - after a failed build, `types` does not run
  - a `.test.mjs` and a `.test.mts` both run
  - `check-types.mts` alone: OK and failure

## 2.3 U2 to U9

**U2: `tests/tooling`, `tests/e2e/helpers/design-fixture`**
- `runScript(...)` returns `{ status: number | null; stdout: string; stderr: string; output: string }`.
- `repository(files: Record<string, string>, work: (root: string) => unknown, options?: { copied?: string[]; modules?: boolean }): Promise<unknown>`
- In `design-fixture.mts`, turn the JSDoc shapes into exported types: `Toolkit`, `HttpAnswer`, `SendOptions`, `CliResult`. `HttpAnswer.data` is `any` today: make it `unknown` and type it where it is read.
- Update the import line of every `.mjs` test in `details`, `e2e` and `tooling` that uses this helper.

**U3: `tests/core`**
- `refused(action: () => unknown, code: string, message: string, params: Record<string, unknown> = {}): void`
- `designError(error: unknown, …): void`. The code asserts `instanceof` first, so read the fields through one `error as DesignError`.

**U4: `tests/app/helpers`**, in order:
1. `confined`, `refused`, `sha1`, `memory-file-times`
2. `memory-design-files`, `linked-design-files`, `memory-project-files`
3. `scripted-prompt`, `fake-process-runner`, `fake-compiler`, `fake-type-checker`, `fake-design-checker`, `fake-browser`
4. the contracts, the scenarios, `deliver-world`, `setup-world`
5. `fakes.test`

- Each fake declares `implements <Port>`, with a type-only import from `dist/toolkit/tools/app/**/ports.mjs`. The compiler then proves part of CR-16.
- Recording fields become declared fields (`reads: string[]`, `calls: Call[]`), in the constructor's order.
- `deliverWorld(options: DeliverWorldOptions = {})`: export a type for the world it returns.
- Update the imports in the unconverted app and details tests.

**U5, U6, U7**: convert the tests by the rules of 2.4. In U7, `watched()` in `typescript-package` reads internals of the compiler package: type only the members used, in one local type with a comment.

**U8: `tests/e2e`**
- `inherited-names.test` imports `/lib/toolkit-i18n.js`, `/lib/component.js` and `/lib/ui.js` inside the browser. Declare them in a new `tests/types/browser-modules.d.ts`, with only the functions used and patterns ending in `*` (CR-52).
- Do not put them in `types/`: the package build reads that folder.
- Note for DT-19b: remove each declaration when its module is converted.

**U9: closing**
- Rename the old `.mjs` names in the test titles of `tests/tooling` (left as they were in U1 and U2, D5; suggested by the conformity and feature guardians).
- Delete `compare-emit.mts`, its tests in `build.test.mts`, and `javaScriptPath` if nothing else uses it.
- Update CR-38, ADR-0002, `AGENTS.md` and the conventions skill.
- Reading `docs/ARCHITECTURE.md` and the rules once more, `git grep -nE "(tests|scripts)/[^ ]*\.mjs"` may find only past plans and the local `agent-tier` test. Each earlier PR updates the test paths it renames.

## 2.4 Typing rules for test data

| Case | Write |
|---|---|
| Valid data, complete | An annotation: `const design: DesignConfig = {…}` |
| Partial data, enough for the function | A single `as` at the declaration: `{ pages: [{ id: 'home' }] } as DesignConfig`. The compiler still refuses a wrong property |
| Deliberately malformed data | `as unknown as DesignConfig` at the declaration, with a short comment saying what is wrong |
| A forbidden argument in one call | `// @ts-expect-error: <what is wrong>` on the line above |
| Growing arrays | `const events: string[] = []` |
| Caught errors | `(error as Error).message`, without a new check |

Never add a missing field to satisfy a type: it changes what the test proves.

## 2.5 Anticipated problems

| # | Problem | Solution | Check |
|---|---|---|---|
| 1 | Node turns a redeclared field into a real one, so a subclass field resets the parent's value to `undefined` (reproduced). It concerns `LinkedDesignFiles`, `FailingWrites` and similar | Do not redeclare it, or write `declare files: …` | TS2612, with the D3 setting |
| 2 | An `import { SomeType }` without `type` fails at run time | `import type` | `verbatimModuleSyntax` |
| 3 | Node does not check types, so a direct `node --test` can pass with a type error | L1 has the `types` step; run `npm run check:types` before each round | new tooling cases |
| 4 | `types` against an old `dist/` misleads | It runs only after a successful build | tooling case |
| 5 | A renamed test is silently no longer run | The new `testFiles` filter, and the counts of 2.1 | compare counts |
| 6 | `noUncheckedIndexedAccess` pushes towards `?.` in assertions, which weakens them | `!` with a reason (CR-49), or compare the whole list | test guardian, compare-emit |
| 7 | Names in strings (`'build.mjs'`, usage texts) are not import specifiers | Change them by hand. compare-emit shows them: list each in the unit report | compare-emit |
| 8 | Names of **built** files (`dezaign.mjs`, `serve.mjs`, `echo.mjs`, fixture sources) look the same | They stay `.mjs`: no global replacement | tests |
| 9 | A file is renamed on another branch meanwhile | One DT-42e PR at a time; start each from the updated `release/0.2.0` | `git diff -M --stat` |

## 2.6 Tests and proof

| Unit | Command | Expected |
|---|---|---|
| U1, U2 | `node scripts/dev/test.mts tooling` | 105, plus the new cases |
| U3 | `npm run test:core` | 633 |
| U4 to U6 | `npm run test:app`, `npm run test:details` | 621, 410 |
| U7 | `npm run test:details` | 410 |
| U8 | `npm run test:e2e` | 229 |
| Every unit | `node scripts/dev/compare-emit.mts HEAD` (before the commit), `npm run check:dev`, `npm run coverage` | Only listed differences; coverage ≥ 90 % |

- In U1, compare-emit also reports the intended changes: the `testFiles` filter, the `types` step and compare-emit itself.
- CR-34: run L1 on a fresh export, or rely on the green CI of the PR.

## 2.7 Attention points for the guardians

- **Test**: any changed expectation, title, fixture value or count is Blocking. No assertion weakened by `?.`.
- **Conformity**: no `any`; every `as unknown as` has its reason; CR-51 on renames.
- **Reliability**: L1 stops after a failed build; `types` never passes on an old `dist/`; exit codes unchanged.
- **Clean architecture**: `scripts/` and `tests/` are outside the layers. Fakes import ports as types only.

**Rule and document changes (U1)**
- Extend to `scripts/` and `tests/`: CR-38, CR-39, CR-49, CR-50. Update file names in CR-01, 04, 05, 10, 13, 35, 41, 43, 44.
- CR-40: add the exception of D2.
- ADR-0002 amendment: Node runs the scripts and tests directly. The earlier refusal concerned the toolkit's own code, which is still tested from `dist/`.
- Proposed new rules:
  1. A fake declares `implements` its port.
  2. A subclass never redeclares a field without `declare`.
  3. Test data that breaks a type says so where it is declared.

## 2.8 Out of scope and done

**Out of scope**
- The 26 files of DT-19b, `content/`, and `tests/fixtures/`.
- DT-50 (`check-traceability` has no test that runs it): keep its own ticket.
- Splitting long tests, renaming, or any defect the types reveal: write it in "Discoveries", then a ticket.

**Done**
- No tracked `.mjs` left in `scripts/` or `tests/`.
- L1 with the `types` step and coverage green in CI, same test counts, guardians clean.
- The DT-42 parent keeps "remaining: DT-19b".

**Manual check** (each PR): `npm run check:dev`. PR 1 also needs `node scripts/readme-images.mts board en`: no automatic test runs it. It rewrites `docs/images/board.en.png`; restore that file afterwards.

---

# 3. QUESTIONS

**Q1. How strict should the types be in the tests?** *(blocks the start)*
The tests are about 24,000 lines, and full strictness reports about 4,500 errors there. Many are deliberately wrong or incomplete data, which is what those tests exist for.
- **A. Same strictness as the toolkit**: a changed port or result breaks the test that no longer matches it. Cost: six pull requests.
- **B. Allow untyped parameters in tests**: about 2,700 errors instead of 4,500. Faster, but silent `any` values, against the project's rule, and two strictness levels.
- **C. Convert only `scripts/`, `tests/tooling` and the shared helpers**: most of the value for about a quarter of the lines. The other tests stay in JavaScript.

*Recommendation: A, because Arnold asked for everything in TypeScript and a strict check. The order puts the most useful parts first, so C remains a clean stopping point: PR 1, then unit U4.*

**Q2. How should the TypeScript scripts and tests run?** *(blocks the start)*
- **A. Directly with Node 26**, plus a type check in L1: no compiled copy and the same commands. I ran the whole suite this way. The import rule gets a written exception, and ADR-0002, which had set this option aside for tests, gets an amendment.
- **B. Compile them to a second output folder first**: one import rule everywhere. But the build script would need a build, and the tests' relative paths would change.

*Recommendation: A. The tests still use the built `dist/`, so they still test what ships.*

**Q3. Six pull requests now, or wait for DT-19b?** *(blocks the start)*
The parent ticket puts scripts and tests at the very end, after the front-end. DT-19b is not approved, and its tests do not exist yet.
- **A. Now, in six pull requests**: DT-19b can then write its tests in TypeScript from the start. This is P3 work that uses time before the 0.2.0 features.
- **B. After DT-19b**: follows the original order, but its new tests would be written in JavaScript and converted later.
- **C. PR 1 now, the rest between other tickets**: new tests can be in TypeScript at once, and JavaScript and TypeScript tests coexist for longer.

*Recommendation: A if nothing with a higher priority is waiting, otherwise C. Both are safe.*

**Q4. Remove the comparison tool `compare-emit` at the end?** *(needed only for PR 6)*
It proves that a conversion changed only types. The approved plan removes it in DT-42e, assuming the conversion would then be finished. DT-19b remains.
- **A. Remove it, as approved**: less tooling to maintain. Git keeps it if needed.
- **B. Keep it until DT-19b is done**: useful only for files converted without being moved, and DT-19b mostly moves and rewrites files.

*Recommendation: A.*

---

# 4. READ

- **Repository**: `AGENTS.md`, `planner.md`, `plan-guide`; `typescript-implementation` and `dezaign-toolkit-conventions` in part; `docs/plans/2026-12-22-typescript-conversion.md`, ADR-0002, `docs/CONFORMITY-RULES.md` (all headings and scopes, the relevant rules in full); all of `scripts/`; the tsconfig files, `package.json`, workflows and `types/`; the tooling tests and test helpers, some in part. The other tests were measured, not read one by one.
- **Notion**: DT-42e, DT-42, DT-50, Jurisprudence.
- **Experiments**: on a copy in the session scratchpad, now deleted. I first unpacked it into an existing folder there, `w`, left by an earlier run. I then moved out only what I had added; its 30 original folders are still there.
- **Not verified**: how many errors remain once the helpers are typed; the two image scripts (not run); the extended `compare-emit` on `scripts/dev/lib`.
