# ADR-0002 — TypeScript and a build

- Status: accepted (2026-12-22, plan DT-42: `docs/plans/2026-12-22-typescript-conversion.md`, decisions D1 to D8 and the amendments)
- Ticket: DT-42a (build tooling; the conversion follows, layer by layer)
- Amends: ADR-0001 (its "nothing is built or bundled" and "plain JavaScript" no longer hold; its layers and dependency rules do)

## Context

The toolkit was plain JavaScript ES modules, served and run as written. The conversion to TypeScript needs a compiler, and the published package must keep the same files, addresses and commands, so that installed designs do not change.

## Decisions

- **The package is built in `dist/`** (git-ignored): `package.json` (without `private`, `scripts` and `devDependencies`), `bin/`, `toolkit/`, `content/`, the three shipped `.agents` paths, `README.md` and `LICENSE`. It is published from there. The root `package.json` is `private`, so the repository itself cannot be published.
- **`.mts` becomes `.mjs`, `.ts` becomes `.js`**, each with its declaration file. Import specifiers keep the output extension (`./x.mjs`), so entry names, URLs and import lines do not change. No TypeScript source is published: under `bin/` and `toolkit/` only the listed extensions are (`scripts/dev/lib/rules.mts`).
- **`tsc` only**, no bundler, no source maps, comments kept. One file in, one file out. The order of the conversion is bottom-up, so there is no `allowJs`.
- **Tests, checks and npm scripts run against `dist/`**: we test what ships. A failed build stops them.
- **The publish job** installs with `npm ci --ignore-scripts` (it holds the publishing identity), and checks the package content before it publishes (`npm run check:package`).
- **`dist/` is synchronized, never emptied** (`scripts/dev/build.mts`): other test runs may be reading it. Only changed files are written, each by a rename; after a successful build it holds exactly the wanted files.
- **Three tsconfig files**: `tsconfig.base.json` (the checks), `tsconfig.build.json` (the package), `tsconfig.pure.json` (the cores and the app with no DOM and no Node types, so that such a global is a compile error; `types/pure-globals.d.ts` declares the two they use). A fourth, `tsconfig.dev.json`, checks the scripts and the tests (amendment of DT-42e below). `types/browser-modules.d.ts` declares, for the build project, what the TypeScript of the toolkit uses in a page and nothing declares (DT-42f: a `paths` entry of the build project resolves `/lib/…` to the sources). Types never change the runtime. `tsconfig.build.json` has `noEmit`, which the build turns off with its output folder, so `tsc` run by hand writes nothing beside the sources. This amends ADR-0001 D5: a type-only import may cross two app features, since the compiler erases it; it still obeys the direction of the layers.
- **Compiler: `typescript` 7.1.2**, exact, the latest stable version, with `@types/node` 26.6.12 and `target` `es2026`, the newest fixed level it offers. It builds the fixtures of `tests/tooling/build.test.mts`, and the JavaScript of `bin/` and `toolkit/` renamed to TypeScript compiled to the same output (compared by a tool removed at the end of DT-42e; git keeps it). The fallback planned on 6.0.3 (only for a compiler defect reproduced on our code) is not used.
- **Node 26 or later** (`engines.node` is `>=26`), the current long-term support line: Arnold's decision after the plan was approved (amendment A11 of the plan). **Breaking change**: a user on Node 24 or older is no longer supported. The build stays: Node does not strip the types of a file inside `node_modules`.

## Consequences

- A checkout no longer runs without a build: `npm ci`, then the npm scripts, which build. Using the toolkit goes through npm or `npx dezaign-toolkit adopt`.
- Run from this repository, the engine is in `dist/`, no longer beside the design (`content/`), so the toolkit counts as installed as a package and `dezaign deliver toolkit` is refused. Where the repository has its own `design/` folder this was already so. The built package copied in the cloned layout (`bin/`, `toolkit/`, `content/` side by side) behaves as before (`tests/e2e/cloned-layout.test.mts`).
- Started from `dist/` in a folder with no design around it, the engine falls back to `dist/content`, a copy: what is written there is lost at the next build. The npm scripts run from the repository root and are not concerned.
- **A build that reads the sources before a change and writes after a newer build** would put the older content back, both succeeding (not reproduced in 60 tries). Accepted: the next build repairs it, CI is alone in its folder, and a lock would add the case of an abandoned lock.
- The declaration files of `.mjs` modules name Node types: a TypeScript user who imports them may need `@types/node`.
- The shipped JavaScript is re-indented by the compiler and loses blank lines.

## Alternatives considered

- Compiling beside the sources: stale files, and agents may read the compiled one.
- Moving the sources to `src/`: moves every path for no gain.
- esbuild with `tsc`: a second tool, and the types still need `tsc`.
- Node's own type stripping for the tests: would test something other than what ships, and does not apply inside `node_modules`.

## Amendment (2026-12-22, DT-42c part 1): the typed texts of a design

The format is written in the users' designs, so it is costly to undo (plan `docs/plans/2026-12-22-dt-42c-design-typescript-back-end.md`, D6 to D8 and Q2).

- A space is typed when its `i18n/keys.ts` is there; otherwise its texts are JSON. One rule everywhere; `keys.ts`, written last, is the switch.
- `keys.ts` and each `<lang>.ts` have a fixed format (the `StringKeys` object and the `StringsType` type of the skill `typed-keys-internationalization`). The toolkit reads them without executing them and edits one literal in place.
- JSON texts stay accepted in 0.2.x; `dezaign migrate` converts them, all or none.
- Set aside: importing the dictionaries in Node (runs a design's code in the server), and `tsc -p` on the design folder (reads the disk through links and needs a configuration file in the design).

## Amendment (2026-12-22, DT-42c part 2): TypeScript is a runtime dependency

- `typescript` 7.1.2, exact, moves from `devDependencies` to `dependencies`: the server compiles a design's `.ts` when its `.js` is asked (nothing compiled is written in a design, and there is no cache). The install grows by about 35 MB (the package and the compiler of one platform), under the Apache-2.0 licence.
- Only `toolkit/tools/details/typescript/` imports it (`typescript/async`), and only at the first `.ts` asked. It starts its own `tsc` program: a written exception to CR-25, with no `tsserverPath`, the toolkit folder as `cwd`, a time limit per call and `close`. `close` is final and waits for the end of the program, killed when it does not end by itself: the package only closes its input, so the adapter reads its internal `client.process` (admitted because the version is exact; a test fails if it moves). The program inherits the standard error: a crash of the compiler prints its trace there.
- Set aside: `module.stripTypeScriptTypes` of Node (experimental, errors with no line) and `typescript/sync` (blocks the server).

## Amendment (2026-12-22, DT-42c part 3): `check` types a design's TypeScript

- `details/typescript/` also imports `typescript/fs`: the sources are given to the compiler in a file system in memory (`createFileSystemWithLib`: they and the compiler's own lib files, nothing else of the disk). The lib folder is opened at the address the package gives and at the real one, read from the `spawnfile` of the program: on Windows, a link on the way (pnpm) makes them differ (DT-105). The compiler and the checker share the start, time limit, kill and close of the program (`session.mts`).
- The checker resolves as NodeNext (in a module scope of its own, `/package.json` in memory), not as a bundler: a browser needs the extension in an import.
- The checker's options are the toolkit's, never a design's `tsconfig.json`: a check says the same on every machine, and an editor's configuration cannot silence it.
- `component.d.ts` is generated by the build from `toolkit/lib/details/dom/component.ts` (DT-42f; written by hand until then). A test compares its exports with those of `component.js`.
- Limit (DT-42f): the `check` command of a design is given `toolkit/lib` only, so a type that a declaration of `toolkit/lib` takes from `toolkit/tools/` (the mappers of `lib/details/http/` since DT-19b-1; `anchor.d.ts` and `shell.d.ts` until then) is `any` there, without a message; an editor using the `tsconfig.json` of a design sees it. These modules are no public address of the contract; `component.d.ts` and `dom.d.ts` take no such type (CR-122).
- Set aside: `tsc -p` on the design folder (see the amendment of part 1) and a checker kept by the server (the type errors are the `check` command's; a page shows syntax errors only).

## Amendment (2026-12-23, DT-42d): the `tsconfig.json` of a new design

A new design has a static `tsconfig.json` at its root, never in `ui/`, which is delivered to another repository. Its `paths` find the toolkit in `../node_modules`, `./node_modules` or `../toolkit`; it resolves as a bundler, so it accepts an import with no extension, which `check` refuses. A design in a nested folder adapts `paths`.

## Amendment (2026-12-23, DT-42d): the toolkit's own texts are typed, the build makes the JSON

- `toolkit/lib/i18n/keys.ts` and one `<lang>.ts` per language, in the form of a design's typed texts: a missing or an extra key fails the compilation.
- The build imports each compiled dictionary and writes it as `<lang>.json` (two spaces, final newline, the order of the file), the only thing the browser fetches. `dist/` holds `keys.js` and `keys.d.ts`, not the compiled `<lang>.js`: nothing loads them, and the type checker would be given them at each check. A JSON file left beside its dictionary is refused.
- To add a text: its key in `keys.ts` and its line in the eight languages. To add a language: its `<lang>.ts`, its name in `TOOLKIT_LANGUAGES` (`toolkit/lib/details/dom/toolkit-i18n.ts`) and its file in `tests/core/i18n.test.mts`.

## Amendment (2026-12-23, DT-42e): the scripts and the tests are TypeScript run by Node

- `scripts/` and `tests/` are written in `.mts` and run directly by Node 26, which removes their types: nothing compiles them to a file, so the build needs no build. Between them, an import names the source (`./x.mts`). The alternative set aside above concerned the toolkit's own code: the tests still import `dist/`, so they still test what ships.
- Node checks no type, so L1 has a `types` step after the build (`scripts/dev/check-types.mts`, `tsconfig.dev.json`; `npm run check:types`): the types of the toolkit that the scripts and tests use come from `dist/`.
- `tsconfig.dev.json` sets `useDefineForClassFields`, as Node treats a class field.
- The scripts and the tests are all converted, and the comparison of the compiled outputs that proved each conversion is removed. The runner runs `.test.mts` files only.

## Amendment (2026-12-23, DT-145): stricter options, editor projects

- `tsconfig.base.json` also sets `exactOptionalPropertyTypes`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, `noImplicitOverride` and `noFallthroughCasesInSwitch`, asked by Arnold: `strict` alone let through an `undefined` written where a property is meant to be absent, dead code, forgotten returns and silent overrides. A property of our own types that may receive `undefined` says so (CR-123). `noPropertyAccessFromIndexSignature` is not set. Every project inherits them; a test holds them (`tests/tooling/build.test.mts`).
- Three projects are for the editor only, which finds no `tsconfig.<name>.json`: `tsconfig.json` (extends the build project), `scripts/tsconfig.json` and `tests/tsconfig.json` (extend `tsconfig.dev.json`). They add no rule, neither the build nor L1 compiles with them, and they are not published. Limit: the editor does not flag a DOM or Node global in a core or in the app (`tsconfig.pure.json` does, at the build).
- The options of a design are unchanged: neither its `tsconfig.json` nor those of the `check` command take these.
- The change is one unit for core, app, details and the screens, on purpose: a compiler option applies to every layer at once and cannot be enabled per layer.
