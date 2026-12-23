> **Status: Approved — ready for development** (approved by Arnold, 2026-12-22).
> Written by the `planner`; where the **Amendments** at the end differ from the text above them, the amendments win.

# DT-42: convert the toolkit to TypeScript, layer by layer

Planner report, 2026-12-22. Base: `release/0.2.0` at 10c0b76. `git status` was clean before and after; I wrote nothing.

**Before you start**
- Q1 to Q4 block the work. Q1 (new dependencies) is Arnold's call. Q5 is only needed for ticket DT-42c.
- **The compiler I recommend, TypeScript 7.1.2, was not run.** I checked its npm metadata and announcement only. My emit and type-check experiments used 6.0.3, already on this machine. U0 therefore starts with a gate (section 2.2, item 1).

---

# 1. PLAN

**Request**: convert all JavaScript to TypeScript, one layer at a time, with no behaviour change. The library ships as JS plus `.d.ts`. Designs and texts become typed too.

**Goal of this plan**: a build from step 0, then the whole back-end in TypeScript, with the published package keeping the same layout, URLs and commands. The front-end and design TypeScript are outlined only.

**Plan file**: `docs/plans/2026-12-22-typescript-conversion.md`

## 1.1 Tickets (one PR each, into `release/0.2.0`)

| Ticket | Content | Side | Sessions |
|---|---|---|---|
| **DT-42a** `refactor/DT-42a-typescript-build` | U0 tooling, U1 `toolkit/lib/core` | back | 1 |
| **DT-42b** `refactor/DT-42b-typescript-back-end` | U2 `tools/core`, U3 `tools/app`, U4 `tools/details` + entry points + `bin/` | back | 3 (one per unit; end-of-side review in the last) |
| **DT-42c** | Design TypeScript, back-end: serve `.ts`, type-check designs, typed text files, migration | back | outline |
| **DT-19b** (3 tickets already planned) | Front-end layers, **written directly in TypeScript** | front | own plans |
| **DT-42d** | Front-end JS that DT-19b leaves, the 8 typed languages, design trial, example design, shipped skills, READMEs | front | outline |
| **DT-42e** | `scripts/` and `tests/` | tooling | outline |

Order: 42a, 42b, then 42c and DT-19b in either order, 42d, 42e.
- 42a and 42b should precede the 0.2.0 features, otherwise each feature is written in JS and then converted.
- 42a is separate because it changes how everything is run and published. It should be merged and proven in CI before 5,000+ lines move.
- DT-42 is too large for one session. The cut above follows the layer rule, so no layer is split.

## 1.2 Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | The build stages a complete package in git-ignored `dist/`: `package.json`, `bin/`, `toolkit/`, `content/`, the 3 shipped `.agents` paths, READMEs, `LICENSE`. Publish from `dist/`. | Published paths and URLs stay identical, and nothing compiled sits beside sources |
| D2 | `.mjs` becomes `.mts`, `.js` becomes `.ts`. Import specifiers keep the **output** extension (`./x.mjs`, `./x.js`) | Entry names, URLs and import lines do not change; unconverted neighbours keep working |
| D3 | `tsc` only, no bundler | One file in, one file out; browser modules keep their URLs |
| D4 | Tests, checks and npm scripts run against `dist/` | We test what ships |
| D5 | Types never change runtime: no added `?.`, `??`, guard or default | No behaviour change; error texts of malformed data are part of 0.1.x |
| D6 | Order is bottom-up, so a `.ts` file only imports converted files | No `allowJs`, no `any` leaking in |
| D7 | No source maps; comments kept | Shipped JS stays readable. Known cost, seen with 6.0.3: tsc drops blank lines and re-indents to 4 spaces |
| D8 | ADR-0002 "TypeScript and a build" amends ADR-0001's "no build" | Settled by Arnold |

## 1.3 Steps

Line counts are current sizes. "Errors" are strict type errors measured with TypeScript 6.0.3 on today's JS. They are lower bounds of the work, not exact.

| Unit | Goal | Size | Errors | Status |
|---|---|---|---|---|
| **U0** | Build, `dist/`, tsconfigs, checks, CI, publish, ADR. No product file converted | ~15 files, plus mechanical test path edits | n/a | to do |
| **U1** | `toolkit/lib/core` (4 modules), its 4 façades, shared design types | 9 files, ~720 lines | 214 | to do |
| **U2** | `toolkit/tools/core` | 30 files, ~2,700 lines | 618 | to do |
| **U3** | `toolkit/tools/app` | 30 files, ~3,100 lines | 462 | to do |
| **U4** | `toolkit/tools/details`, `toolkit/tools/*.mjs`, `bin/dezaign.mjs` | ~38 files + entries, ~2,000 lines | ~290 | to do |

## 1.4 Contract delivered to the front-end and to design TypeScript

- `npm run build` turns any `.ts` under `toolkit/` into `.js` + `.d.ts` at the same place in `dist/toolkit/`. **DT-19b can add `.ts` files with no more build work**, except the browser tsconfig (section 2.9).
- `/lib/<name>.js` and `/lib/i18n/<lang>.json` URLs are unchanged.
- `toolkit/lib/core/design-config.ts` holds the shared design types.
- Use-case result types are exported from `tools/app`, for the front-end to use with `import type`.
- The HTTP API, commands and exit codes are unchanged, proven by `tests/e2e`.

## 1.5 Closing loop

- **Each unit**: code, L1, the layer's tests, then the four guardians on the uncommitted diff (`clean-architecture-guardian-lite`, `conformity-guardian` without its feature lens, `reliability-guardian`, `test-guardian`). Fix until no Blocking or To fix is open. Run the real tests of the layer and its dependents, then make one commit. One Notion row per guardian run.
- **U0** is tooling, not a layer. It runs the same four guardians as one unit.
- **End of each PR**: squash to one commit, e2e, end-of-side review (`feature-guardian-lite` + `conformity-guardian` with feature and technical architecture lenses), Arnold's manual check, then the PR.

---

# 2. IMPLEMENTATION GUIDE

## 2.1 Goal and context

Read first: ADR-0001, `docs/CONFORMITY-RULES.md`, skills `typescript-implementation`, `readable-simple-implementation`, `dezaign-toolkit-conventions`. The e2e tests are the safety net: their expectations never change in this work.

## 2.2 U0: tooling, in build order

**1. Dependencies and gate** (after Q1). Exact versions in `devDependencies`: `typescript` 7.1.2, `@types/node` 20.19.43 (matches `engines >=20.12`, so newer Node APIs fail to compile). Before anything else, run the build fixture of 2.6. If 7.1.2 fails on an option listed here, stop and take the case to `decision-proxy`, with 6.0.3 as the fallback.

**2. tsconfig files** (root)
- `tsconfig.base.json`:
  - checks: `strict`, `noUncheckedIndexedAccess`, `isolatedModules`, `verbatimModuleSyntax`, `erasableSyntaxOnly`, `skipLibCheck`
  - output: `module` and `moduleResolution` `nodenext`, `target` `es2023`, `declaration`, `noEmitOnError`, `newLine` `lf`, `useDefineForClassFields: false`
- `tsconfig.build.json`: extends base. `rootDir: "."`, `lib: ["es2023","dom","dom.iterable"]`, `types: ["node"]`, includes `bin`, `toolkit`, `types`. DOM is needed because `page.evaluate` callbacks in `details/browser/playwright` use it.
- `tsconfig.pure.json`: extends base. `noEmit`, `lib: ["es2023"]`, `types: []`, includes `toolkit/lib/core`, `toolkit/tools/core`, `toolkit/tools/app`, `types/pure-globals.d.ts`. It makes a DOM or Node global in a core or app a compile error.
- `types/pure-globals.d.ts`: minimal `URL` and `TextDecoder`. I checked: these are the only platform globals used there (`core/anchors`, `core/shots`, `core/delivery`). Include it only in the pure project.

**3. `scripts/dev/lib/build.mjs`** (pure rules, tested)
```
isTypeSource(path)               .ts/.mts, not .d.ts/.d.mts
isStaged(path)                   what goes into dist (excludes screenshots, .delivery, type sources)
publishedManifest(pkg)           drops private, scripts, devDependencies
syncPlan(wanted, present)        -> { write, remove }   maps of path -> hash
```

**4. `scripts/dev/build.mjs [root]`** (`root` defaults to this repository; tests pass a fixture)
1. List type sources. If there are none, skip tsc (tsc fails with "no inputs" otherwise, which is the state at U0).
2. Run tsc with the pure project if it has inputs, then the build project into a unique temporary folder. On error, print it, exit 1, leave `dist/` untouched.
3. Add remaining JS and assets unchanged, plus the manifest.
4. Write only files whose content changed (temporary file, then rename), then remove orphans. **Never empty `dist/`**: guardians run tests in parallel, so a second build must be a no-op.
5. Use `process.exitCode`, never `process.exit()` (CR-35).

**5. `package.json`**: add `"private": true` at the root, so the repository root cannot be published by mistake, and `"build"`. Every script that ran `node toolkit/tools/X.mjs` becomes `npm run build && node dist/toolkit/tools/X.mjs`. `bin` and `files` stay as they are; `dist/package.json` inherits them.

**6. `scripts/dev`**
- `test.mjs`, `coverage.mjs`: build first; `--no-build` skips it.
- `check-dev.mjs`:
  - build first, then call tests with `--no-build`; stop after a failed build, since later results would be about an old `dist/`
  - format rules also cover `.ts`/`.mts`
  - pack check becomes `npm pack --dry-run --json ./dist`, same allow-list, plus a refusal of `.ts`/`.mts` that are not declarations
  - design check runs `dist/toolkit/tools/check.mjs`
- `check-layers.mjs`: accept `/\.m?[jt]s$/`, skip `.d.ts`/`.d.mts`; keep reading **sources**, not `dist/`.
- `lib/layers.mjs`: tell type-only imports apart. `import type … from`, `export type … from` and `import('…').X` in a type position may cross app features (CR-13 / D5), but still obey layer direction. `import { type X }` counts as a runtime import. **Needed**: I ran today's checker on a `.mts` file with a cross-feature `import type`, and it is refused.
- `compare-emit.mjs <base-ref>` (new): the behaviour proof, section 2.6.

**7. Tests**: mechanical path change only.
- `../../toolkit/` becomes `../../dist/toolkit/` in static imports.
- `tests/e2e/helpers/design-fixture.mjs`: add `DIST`; `BIN` and `SERVE` use it. `EXAMPLE` and `ROOT` stay.
- `tests/e2e/http-api.test.mjs` (lines 148, 178, 189, 195, 218), `tests/details/{cli,http,process-runner,system,entry-points}.test.mjs`, `tests/core/{layout,i18n}.test.mjs`: these read toolkit files by path; point them to `DIST`. In `cli.test.mjs`, `packageFolder: ROOT` becomes `DIST`.
- `tests/coverage-scope.json`: prefix `dist/`.

**8. Other users of the paths**: `scripts/readme-images.mjs` (imports and `toolkit:` option), `.claude/launch.json` (local file: `npm run serve -- 4377` and `4379`), `.gitignore` (`dist/`).

**9. CI**
- `ci.yml`: already runs `npm ci`; `check:dev` now builds.
- `publish.yml`: add `npm ci` and `npm run build`; run the check and `--version` through `dist/`; set the version, `npm pack --dry-run` and `npm publish --provenance` with `working-directory: dist`. Remove `npm pkg delete scripts` (the manifest rule does it).

**10. Docs**: `docs/adr/0002-typescript-and-build.md`, `docs/ARCHITECTURE.md`, `AGENTS.md` sections 4 and 8 (and its Notion copy), skill `dezaign-toolkit-conventions`, `docs/CONFORMITY-RULES.md` (rules in 2.7).

## 2.3 U1: `toolkit/lib/core`

Use `git mv`, then type. Order:
1. **`design-config.ts`** (new, types only): `Space`, `DesignEntry` (page or component), `DesignConfig`, and `RawDesign`, the same shape with everything optional, for code that inspects a possibly wrong file.
2. `spaces.ts`, `wireframe.ts`, `diagram.ts`, `markdown.ts`. Same exports, same order.
   - `normalize(input: unknown, …)` returns `Wireframe` / `Diagram`; its existing checks do the narrowing.
   - Element types derive from the table: `type ElementType = (typeof TYPES)[number]`, using `Object.freeze([...] as const)`. Keep the `Object.freeze` calls (CR-09).
3. Façades `toolkit/lib/{spaces,wireframe,diagram,markdown}.ts`: still `export * from './core/…js'`.

Callers: `tools/core`, `tools/app`, every screen, users' pages through `/lib/*.js`.

## 2.4 U2 to U4

**U2 `tools/core`**, in dependency order:
1. `errors`, `layout`, `tree`, `css`
2. `design-location`, `server-args`, `browser`, `canvases`, `documents`, `folders`, `journal`, `styles`, `texts`, `themes`
3. `spaces-config`, `component-registry`, `space-spec`, `comments`, `anchors`, `status`, `shots`, `migration`, `setup`, `delivery`
4. the `check-*` files

- `DesignError`: `readonly code: string; readonly params: Record<string, unknown>`, assigned in the constructor as today. Do not turn codes into a union here (Debt ticket if wanted).
- Existing JSDoc typedefs (`Comment`, `Anchor`, `HistoryEntry`…) become exported `type`s in the same file. JSDoc keeps its prose and loses its types.
- `check-*` functions take `RawDesign`; the rules that change a design take `DesignConfig`.
- `FOLDER_PARTS`, `PLATFORMS`, `STATUSES` and similar: `as const` inside `Object.freeze`, with a derived union.

**U3 `tools/app`**: `ports` and `errors` files first, then `shared/`, then each feature.
- Ports become `interface`s in the same `ports.mts` files. They compile to `export {};`, as now.
- Use cases keep their classes, constructor assignment and field order. No parameter properties (`erasableSyntaxOnly` refuses them).
- Export an input and a result type for each `execute`.
- JSON is typed once, where it is parsed: `const design: DesignConfig = JSON.parse(text)`. There are 9 such places in app: comments, deliver, diagrams, setup, shared/files, shoot, spaces (2), texts, wireframes.

**U4 `tools/details`, entries, `bin/`**: adapters declare `implements <Port>`; then `config/`, `http/`, `cli/`, composition; entries and `bin/dezaign.mts` last.
- `types/browser-modules.d.ts` declares `/lib/anchor.js` for the `import()` inside `page.evaluate`. Keep the literal specifier (CR-04).
- The shebang of `bin/dezaign.mts` must be line 1 of the output. Check it.
- `paths.mts` finds the toolkit from `import.meta.url`: unchanged, and correct in `dist/`.

## 2.5 Rejected alternatives

| Decision | Rejected | Why |
|---|---|---|
| `dist/` package | Compile next to sources | Stale files, noise in searches; agents would read compiled JS |
| | Move sources to `src/` | Moves every file and path for no gain |
| `tsc` | esbuild + tsc | Second tool; types still need tsc |
| Test `dist/` | Node's own type stripping | Would test something other than what ships; not in Node 20 |
| Bottom-up | `allowJs` | Untyped JS would silently become `any` |

## 2.6 Tests

| When | Command | Cases |
|---|---|---|
| U0 | `node scripts/dev/test.mjs tooling` | See below |
| U1, U2 | `npm run test:core`, then `test:from-core` | Unchanged assertions |
| U3 | `npm run test:app`, then `test:from-app` | Unchanged assertions |
| U4 | `npm run test:details`, `npm run test:e2e` | Unchanged assertions |
| End | `npm run check:dev`, `npm run coverage` | 90 % kept |

**U0 cases** (new `tests/tooling/build.test.mjs`, real script on a temporary fixture tree):
- a `.mts` and a `.ts` file become `.mjs`/`.js` plus declarations, and JS and assets are copied byte for byte
- no type source at all: the build succeeds
- a type error: exit 1, `dist/` unchanged
- a DOM global in a core file: exit 1
- a deleted source disappears from `dist/`
- a second build writes nothing (compare modification times)
- the manifest has no `private`, `scripts` or `devDependencies`, and keeps `bin`, `files`, `engines`, `dependencies`
- pack rule: a raw `.mts` is refused, a `.d.mts` accepted
- layers: type-only across features accepted; type-only from core to app refused; `import { type X }` across features refused

**Behaviour proof, U1 to U4**: `node scripts/dev/compare-emit.mjs <base-ref>`. It takes each converted file's old JS from git and its new TS, compiles both with the same tsc options with comments removed, and compares. Expected: no difference. Allowed and listed in the unit report: parentheses left by a removed `/** @type */ (x)` cast. Anything else is a defect.

**Fakes**: keep the existing in-memory fakes. **Weak spots to protect**: orphan removal, "no change means no write", type-only detection.

## 2.7 Anticipated problems

| Problem | Why | Solution | Check |
|---|---|---|---|
| Strict types push towards `?.` or `?? []` | Malformed designs would then give another error than 0.1.x | Correct the type, not the code: `RawDesign`, or an optional field where the code already tests it | compare-emit |
| `noUncheckedIndexedAccess` on known-present items | Adding a guard adds a branch | Destructure or type as a tuple; otherwise `!` with a one-line reason | compare-emit, conformity |
| `catch (error)` is `unknown` | Code reads `.message`, `.code` | Type-only assertion where the code already relies on it | e2e |
| Class fields emitted as definitions | Changes property order and values | `useDefineForClassFields: false`; seen to emit nothing with 6.0.3 | compare-emit |
| An old `dist/` gives a false green | Tests run compiled code | Build inside `test.mjs`; L1 stops on a failed build | U0 cases |
| `packaged` becomes true when the repo runs from `dist/` | The design is no longer beside the engine | Accept. Only effect found: `deliver toolkit` is refused when run from this repository. Note it in the ADR | e2e deliver |
| A git clone no longer runs without a build | `bin/` imports compiled files | Say so in the release note: `npm ci && npm run build` | manual |
| `npm run check` picks `design/` on Arnold's machine and `content/` in CI | Existing search order from the current folder | Unchanged; do not "fix" it here | none |
| Git loses file history | Rename plus edits | `git mv` first, keep code order and formatting | `git diff -M --stat` |
| `.d.mts` files mention Node types | A user importing the library in TS may lack `@types/node` | Accept, state in the ADR | none |

## 2.8 Attention points per guardian

- **Clean architecture**: cores stay free of DOM and Node (CR-01 and the pure tsconfig); type-only cross-feature imports only (CR-13); `import type` never hides a wrong layer direction.
- **Conformity**: CR-04, CR-09, CR-18, CR-20, CR-35. No `any`, no `as` without need, no unexplained `!`.
- **Reliability**: concurrent builds, `dist/` untouched on failure, Windows paths and line endings, what the package contains.
- **Test**: test diffs are paths only, plus the new tooling tests. Any changed expectation is Blocking.
- **Proposed rules** for `docs/CONFORMITY-RULES.md`:
  1. Typing never adds a runtime check.
  2. JSON gets its type once, where it is parsed.
  3. Import specifiers use the output extension.
  4. Nothing compiled is written next to a source.

## 2.9 Outline of the later tickets

**DT-42c, design TypeScript, back-end**
- **Serving**: a request for `/components/x/x.js` returns that file if it exists, otherwise the `.ts` beside it, compiled in memory and cached by modification time. Existing JS designs keep working file by file, and nothing compiled is written or versioned in a design. A saved change is visible at the next load; automatic refresh is to be settled in that plan.
- **Places that must learn `.ts`**: `LAYOUT.componentsIndex`, `component-registry`, `check-design` (`requiredFiles`, `registrationErrors`), `check-texts`, the `['.html','.js']` filters in `app/check`, `mayUseTexts`, `app/spaces` text moves, `EMPTY_COMPONENTS_INDEX`, `http/static`.
- **Texts**: each space has `i18n/keys.ts` (the list of keys) and one `<lang>.ts` typed by it, so a missing or extra key does not compile. The file format is fixed and simple, so the interface can rewrite it. `/i18n/<lang>.json` is still answered, built from the `.ts`.
- **`dezaign check`** type-checks the design, and keeps the check of keys used in HTML.
- **`dezaign migrate`** converts JSON texts; converting component JS stays optional.

**DT-19b in TypeScript**: its first ticket adds a browser tsconfig (DOM, no Node types, `paths` for `/lib/*`). I did not test `paths` in an emitting build.

**DT-42d, front-end**
- The toolkit's 8 languages become `.ts`; the build still generates `/lib/i18n/<lang>.json`.
- **Trial first**: component `button` and page `home` in TypeScript, compared with the JS version by Arnold and a development agent, before anything is generalized. Pass criteria: markup and styles unchanged; types only describe attributes, variants and sample data; no generics, `as` or `!` in page scripts; not longer apart from the contract types.
- **Expected effect on development agents: positive**, provided types stay limited to the contract. They would then read a component's attributes and allowed values in one place. The trial decides, not this prediction.
- Then the example design, `design-toolkit`, `design-prototyping`, `design-guardian.md`, `README.md` and the translations in `docs/readme/`.

**DT-42e**: `scripts/` and `tests/`; removes `compare-emit.mjs`.

## 2.10 Out of scope

- Any behaviour change, renaming or refactoring noticed on the way: write it in the plan's "Discoveries", then a Debt ticket.
- Describing JS behaviours and animations in the design's `.md` files (separate ticket, settled).
- Adding a linter.

## 2.11 Done

- **DT-42a**: L1 and coverage green locally and in CI; `npm pack --dry-run ./dist` lists the same files as today, plus declarations and `design-config`; guardians clean.
- **DT-42b**: no `.mjs` source left in `toolkit/tools` or `bin`, no `.js` in `toolkit/lib/core`; compare-emit clean; guardians clean.
- **Manual check for Arnold** (each PR): `npm run serve`, open the board, a page, the wireframe editor and the documents; edit one text; run `npm run check`. Everything behaves as before.

---

# 3. QUESTIONS FOR ARNOLD

**Q1. May we add two development dependencies: `typescript` and `@types/node`?**
Converting to TypeScript needs the compiler, and type descriptions of Node's functions. The project has one dependency today (`playwright-core`). These two are only for developing the toolkit; users would not install them. Licences: Apache-2.0 and MIT.
- **A. TypeScript 7.1.2**: the current stable version. Not yet tried on this project; its programming interface was redesigned, but the build only uses the command.
- **B. TypeScript 6.0.3**: I tried it on this code and it works. It is the previous generation, so an upgrade would follow.
- **C. Add esbuild too**: faster, but a second tool with no need for it at this size.

*Recommendation: A, with exact versions, and B as the fallback if the first check in U0 fails.*

**Q2. Where should the compiled code go?**
The published package must keep the same files and addresses, or existing projects break.
- **A. A complete package built in `dist/`, ignored by git**: sources stay clean and the published package looks the same. Running the toolkit from a clone needs a build, which the npm commands do.
- **B. Compiled files next to the sources**: no path changes, but every file appears twice and agents may read the wrong one.

*Recommendation: A.*

**Q3. Do you agree to split DT-42 into five tickets?**
One ticket would be a pull request of the whole toolkit, impossible to review. Proposed: 42a build and shared core, 42b back-end, 42c design TypeScript (back-end), 42d front-end, texts, example and skills, 42e scripts and tests.
- **Split**: short reviews, and the build is proven in CI early. More tickets to follow.
- **One ticket**: a single line in the Kanban, but it breaks the "one ticket per side" rule and blocks the 0.2.0 features for longer.

*Recommendation: split, with 42a and 42b before the 0.2.0 features.*

**Q4. Should DT-19b (front-end layers, not started) be written directly in TypeScript?**
DT-19b will move and rewrite most of the ~6,500 lines of front-end JavaScript.
- **Directly in TypeScript**: each file is touched and reviewed once. Those reviews cover the new structure and the types together, so they are a little heavier.
- **JavaScript first, then conversion**: each change is simpler, but every file is reviewed twice.

*Recommendation: directly in TypeScript, after 42a and 42b.*

**Q5. (Not urgent, needed before 42c) How do users' machines compile TypeScript designs?**
When a user edits a design in TypeScript, their installed toolkit must turn it into JavaScript and check its types and texts. That means something new in the published package.
- **A. Ship `typescript` as a dependency**: one tool for both jobs, and the user installs nothing else. The install grows by roughly 25 to 35 MB.
- **B. Use Node's built-in conversion, with `typescript` only for the check**: lighter if the check is optional, but then text gaps are not always caught. It needs a newer Node than the current minimum of 20.12, and Node 24 still prints an "experimental" warning.

*Recommendation: A, because you want a missing text to always fail. To confirm in the 42c plan.*

---

# 4. READ

- **Repository**: `package.json`, `bin/`, `toolkit/tools/**` and `toolkit/lib/core` (some files in part), the front-end runtime modules, `scripts/`, `tests/` (helpers, and every place that uses paths), `.github/workflows/`, `.gitignore`, `.claude/launch.json`, the example `content/`.
- **Documents**: `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/adr/0001-layers-inside-lib-and-tools.md`, `docs/CONFORMITY-RULES.md`, READMEs, shipped skills and `design-guardian.md`, `.dev-agents/agents/planner.md`, skills `plan-guide`, `typescript-implementation`, `dezaign-toolkit-conventions`, `guardian-protocol` (in part).
- **Outside**: npm metadata (versions, licences, sizes), the TypeScript 7.1 announcement.
- **Experiments, in memory only**: strict type check of `toolkit/` and `bin/`; compilation of the 120 back-end files; platform globals used by the cores and app; today's layer checker on TypeScript imports.
- **Not verified**: TypeScript 7.1.2 on this code; `paths` for `/lib/*`; the edited `publish.yml` (only a real release proves it; `npm pack --dry-run` in `dist/` is the nearest check).


---

# DT-42 plan: Amendments

U0 and U1 change only as listed here. U2 to U4 are unchanged. The working tree is still clean at 10c0b76.

**One fact to correct**: at this commit, README line 161 is the `npx dezaign status` example. "Clone this repository…" is at the end of **line 145**, in `README.md` and in the French translation. The other six have their "already cloned" sentence on the same line, so expect it there too.

## A1. Compiler (Q1)
*Replaces section 2.2 item 1, the second bullet of "Before you start", and Q1.*
- `devDependencies`, exact versions: `typescript` 7.1.2 and `@types/node` 20.19.43. No esbuild.
- Run the build fixture first, then the build on our code. Fall back to 6.0.3 **only** for a compiler 7 defect reproduced on our code: a wrong emit, a crash, or a documented option that does not work. A type error is fixed in our code and never justifies the fallback.
- ADR-0002 records the version, the reason, and the reproduction if the fallback is used.

## A2. No stale file in `dist/` (Q2, condition 1)
*Replaces section 2.2 item 4, step 4.*

I keep **synchronizing** and do not empty the folder first. Emptying it would remove files that another test run is reading, giving random failures while guardians work in parallel. The guarantee is the same: **after a successful build, `dist/` holds exactly the wanted files.**

1. Compile into a new temporary folder, with no incremental cache.
2. Compute the full wanted list (path and hash), then write only what differs: temporary file, then rename. On Windows, a rename can fail while another process holds the file: retry a few times, then fail the build.
3. Remove everything in `dist/` that is not wanted, including empty folders.
4. List `dist/` again and compare it with the wanted list. Any difference: exit 1.
5. If the build fails, `test.mjs`, `coverage.mjs`, `check-dev.mjs` and the npm scripts stop, so an old `dist/` is never tested or served by them.

CI and publishing start from a fresh checkout, so `dist/` does not exist there beforehand.

*Adds to the U0 cases in section 2.6*: a stray file and a stray folder placed in `dist/` disappear; a source renamed from `.mjs` to `.mts` leaves one output; two builds started together both succeed and leave the exact list.

## A3. Build first, and the package allow-list (Q2, condition 2)
*Replaces the pack-check bullet of section 2.2 item 6, and the "pack rule" case of section 2.6. Section 2.2 item 9 already builds first in both workflows and publishes from `dist/`.*

`forbiddenPackagePaths` accepts anything under `toolkit/` today. Refusing `.ts` by name would be a deny-list, against CR-02. Instead:
- under `bin/` and `toolkit/`, a file passes only if its extension is in an **allowed list**: the extensions shipped there today, plus `.d.ts` and `.d.mts`. A raw `.ts` or `.mts` is refused because it is not listed.
- `content/`, `.agents/` and the root files keep today's rules. 42c or 42d will allow design `.ts` under `content/`.
- Test cases: `.d.mts` accepted; `.mts`, `.ts` and an unknown extension refused.

## A4. Cloned layout test (Q2, condition 3)
*Adds to section 2.2 item 7 and section 2.6. e2e already runs on the built output.*

No e2e test runs the toolkit in the cloned layout today: `runCli` and `startToolkit` pass a design folder, the `adopt` tests use a fake `toolkit/`, and `tests/details/design.test.mjs` only checks the folder search. So this is a **new** file, `tests/e2e/cloned-layout.test.mjs`:
- Copy `bin/`, `toolkit/`, `content/` and `package.json` side by side into a temporary folder. Run from there without `DEZAIGN_CONTENT`.
- Cases:
  - `check` passes and its messages say `content/`, not `design/`
  - `serve` answers `/design.json` with the copy's design
  - `deliver toolkit --dry-run`, with a local bare repository in `delivery`, is not refused as "installed as a package"
- **Write it first against today's sources and see it pass**, then point it to `dist/`. That proves the behaviour did not change.
- Leave out `shoot` and the anchors check: they import `playwright-core`, which the temporary folder does not have.

## A5. `deliver toolkit` from this repository (Q2, condition 4)
*Replaces the `packaged` row of section 2.7.*
- Accepted, and documented in `docs/ARCHITECTURE.md` as well as in the ADR.
- From reading the folder search: on a machine where this repository has its own `design/` folder, as here, `packaged` is already true today. The change therefore only affects a checkout without `design/`.

## A6. Shipped texts broken by the build (Q2, condition 5)
*Adds to section 2.2 item 10. Replaces the git-clone row of section 2.7.*

They belong to **DT-42a**: from U1, a source checkout can no longer run without a build.
- `.agents/skills/design-toolkit/SKILL.md` line 33 (update by copying a clone): replace with `npm update dezaign-toolkit`, then `npx dezaign migrate` and `npx dezaign skills`. For a cloned `design/`: `npx dezaign-toolkit adopt`.
- Same file, line 24, last sentence (the toolkit's own repository): say that `npm ci` comes first and that the npm scripts build.
- `README.md` line 145, last two sentences, and the seven translations in `docs/readme/`: using the toolkit goes through npm or `adopt`. A checkout is only for developing the toolkit, with `npm ci`, then `npm run serve`.
- Line 26 of the skill and the `cd design && npm install` instructions of `design-prototyping` stay: they still serve existing cloned designs.
- `design-toolkit` is a shipped skill, so the PR lists this change. The guardians review it with U1.

## A7. Tickets and order (Q3)
*Replaces the order and first two bullets of section 1.1, and the "Trial first" bullet of section 2.9.*

DT-42 is the parent; each sub-ticket has its own PR. Order:
1. **DT-42a**
2. **DT-42b**
3. **DT-39** (security, P1), then **DT-30**
4. **Trial spike**: one component (`button`) and one page (`home`) in TypeScript
5. **DT-42c**, then **DT-42d**, only if the trial is good
6. **DT-42e**

**Trial spike**
- Work on a copy of the example design outside the shipped code, compiled by hand with the `tsc` already installed. No server change, nothing merged.
- A development agent integrates the component and page from the TypeScript version, and another does so from the JavaScript version, with the same prompt.
- Compare integration errors, questions asked, and code length. The pass criteria of section 2.9 also apply. Arnold decides.
- If it fails, 42c and 42d are planned again. 42a and 42b keep their value either way.

## A8. DT-19b and DT-42d (Q4)
*Replaces the DT-19b and DT-42d rows of section 1.1, "DT-19b in TypeScript" in section 2.9, and Q4.*
- DT-19b is written directly in TypeScript, after 42a and 42b. It keeps its three tickets and its units per layer. Tests that pin the current screen behaviour come **before** any code moves.
- **It has no place in the order above: it waits for Arnold's go.**
- DT-42d keeps only the typed texts, the example design and the shipped skills. I include the README parts about TypeScript designs with the skills.
- Consequence: all front-end JavaScript outside `lib/core` is now DT-19b's. Whatever its three tickets do not cover stays JavaScript, so its plan must list every front-end file.

## A9. Design compiler on users' machines (Q5)
*Replaces Q5; adds to the DT-42c outline in section 2.9.*
- `typescript` becomes a runtime dependency **with 42c, not before**. The release notes give the added size, about 35 MB.
- 0.1.x JavaScript designs keep working without compilation.
- The 42c plan must say what the interface shows when compilation fails: a visible error with file, line and message, never a blank page.
- The 42c plan must also settle **how the server compiles one file**. The 7.1 announcement describes compiling a whole program, not a single file, and I found no confirmation that the older single-file function remains.

## A10. Questions
*Replaces section 3.*
- Q1 to Q5 are closed.
- **Still open for Arnold, not blocking 42a or 42b**: does 0.2.0 include the whole conversion and DT-19b before its interface features?

## A11. Latest stable versions (Arnold, 2026-12-22, after the approval)
*Replaces the versions of section 2.2 items 1 and 2 and of A1, and the "not in Node 20" reason of section 2.5.*
- `engines.node` `>=26`, `@types/node` 26.6.12, `typescript` 7.1.2, `target` and `lib` `es2026`. No compatibility with older Node is kept; CI and publishing run on Node 26.
- Breaking change for users on Node 24 or older, to state in the release notes and the pull request. See `docs/adr/0002-typescript-and-build.md`.

## A12. Update command (end-of-side review of DT-42a, 2026-12-22)
*Replaces the command of the first bullet of A6.*
- The documented update command is `npm install --save-dev dezaign-toolkit@latest`, followed by `npx dezaign migrate` and `npx dezaign skills`, in `design-toolkit`, `README.md` and the seven translations.
- Why: `init` and `adopt` write `^<version>`, and for a 0.x version `^0.1.1` excludes 0.2.0, so `npm update dezaign-toolkit` leaves a 0.1.x user on 0.1.x with no message.
- The range `init` writes and the message of `toolkit/tools/core/delivery.mjs` do not change here. The pull request and the release notes give this command with the Node 26 requirement: 0.1.x users still have the old skill.

## A13. How the front-end imports the contract types (decision proxy, 2026-12-22)
*Completes the fourth bullet of section 1.4.*
- Only type-only imports: `import type` and `export type … from`, not `import { type X }`.
- Only from the HTTP adapter folder of `toolkit/lib/details/` (the DT-19b plan names it), to `toolkit/tools/app/` and `toolkit/tools/core/`, never `toolkit/tools/details/`.
- `toolkit/lib/app/` and `toolkit/lib/core/` import nothing from `toolkit/tools/`.
- An imported type describes the JSON actually sent.
- The layer rule does not allow this yet. `scripts/dev/lib/layers.mjs`, its tests, ADR-0001 and the rule in `docs/ARCHITECTURE.md` change in the first DT-19b unit that needs it. Tests: a type-only import accepted from the HTTP folder; a runtime one refused; a type-only one refused from elsewhere in `lib/details`, from `lib/app`, and to `tools/details`.

## A14. No compile cache for design scripts (decision proxy, 2026-12-22)
*Replaces "cached by modification time" in the DT-42c outline of section 2.9.*
- A design `.ts` file is compiled at each request (about 1 to 2 ms a file once the compiler runs): no stale result is possible.

---

# Discoveries

Noticed on the way and not changed (section 2.10). DT-42a U1, guardian round 1, 2026-12-22.

**Defects inherited from 0.1.x, in `toolkit/lib/core`** (same behavior as at 868eaba; Debt tickets opened by the session):
- H1: `diagram.normalize` accepts a color every object has (`constructor`) because it asks with `in`, then `renderSvg` throws, after the JSON was written. An array of one id or date passes the patterns too. Same `in` in `toolkit/lib/toolkit-i18n.js`.
- H2: the script filter of `parseShape` can be passed (`<rect/onload=…>`, `onerror =…`, `href="javascript:…"`).
- H3: the URL filter of `renderMarkdown` can be passed with a leading control character; a text holding its internal NUL placeholder shows `undefined`.
- H4: `renderMarkdown` recurses without limit on nested quotes and lists.

**For U2 (`toolkit/tools`)**:
- `core/spaces-config.mjs` declares its own `Space` (with `folders` typed otherwise): use the one of `design-config.ts`; write `PLATFORMS` with `satisfies readonly Platform[]`.
- `core/check-design.mjs`: link its list of statuses to `DesignEntry['status']`.
- `RawDesign` is optional at its top level only: decide whether `check-*` needs partial entries.

**Other**: `strokeToElement` with no point and `recognise` on throws (the editor never gives fewer than two).

**DT-42b U2** (`tools/core`, 2026-12-22):
- Defect inherited from 0.1.x, not changed: `core/folders.mts` `areaOf` reads `AREAS[name]` with a name from the request, so a name every object has (`constructor`) is not refused (same family as H1, CR-47).
- Decided: no partial entries for `check-*` (CR-46). Each function takes a `Pick` of the parts it reads.
- For U3: the checks that narrow (`checkStatus`, `checkPlatform`, `checkMoveKind`, `checkCommentPage`) are assertion functions, and `changeSpace`, `editRule`, `diagramRow` and the others now have typed parameters that `tools/app` has to meet.
- Defect inherited from 0.1.x, not changed (same family as H1): an array of one text passes the patterns of `core/canvases.mts`, `core/texts.mts`, `core/styles.mts` (`checkDeclaration`) and `core/themes.mts` (`checkName`, `checkThemeId`) and comes back as it is, typed as a text; `editRule` then never finds the rule of such a selector and adds it again. The fix (a `typeof` check before the pattern, same code and message) belongs to the Debt ticket of H1.
- For U3: `addTheme` returns `title: unknown`, so the `title: string` of `CreateThemeUseCase` (`app/themes`) has to follow.

**DT-42b U4** (`tools/details`, entries, `bin/`, 2026-12-22):
- An ambient module cannot be named `'/lib/anchor.js'` (TypeScript treats a leading "/" as a relative name): `types/browser-modules.d.ts` declares the pattern `'/lib/anchor.js*'` (CR-52); the specifier in the code is unchanged.
- For the DT-19b plan: `types/browser-modules.d.ts` copies the signatures of `toolkit/lib/anchor.js`, which nothing compares; remove the declaration when `anchor.js` is converted (the pattern would keep answering).
- Inherited from 0.1.x, not changed: a write whose body is JSON but not an object (a number, a text) passes `if (!input)` in `details/http/route.mts` and reaches the use case; a `GET /__texts` or `/__folders` without `key` or `area` passes null to the use case.

**DT-42b end of side** (2026-12-22):
- For the DT-19b plan (amendment A13): name the HTTP adapter folder of `toolkit/lib/details/`; in the first unit that imports a contract type, change `layers.mjs`, its tests, ADR-0001 and the layer rule of `docs/ARCHITECTURE.md` as A13 says. The types of each route are in the table of `docs/ARCHITECTURE.md`, "The contract types".
