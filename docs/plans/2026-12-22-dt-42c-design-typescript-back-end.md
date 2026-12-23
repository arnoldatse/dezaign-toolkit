# DT-42c: design TypeScript, back-end side

> **Status: approved by the decision proxy** (2026-12-22; Arnold asked to carry on through the tickets). Where **Decisions** below differ from the text, the decisions win.

## Decisions (decision proxy, 2026-12-22)

- **Q1**: three tickets and three pull requests (this ticket keeps part 1), order 1, 2, 3, then DT-42d.
- **Q2**: `migrate` converts JSON texts automatically; JSON still works in 0.2.x. Conditions: DT-67 (`migrate --dry-run`, unknown options refused) is merged first and the dry run also shows the text conversion; a text file that is not UTF-8 refuses the conversion, nothing converted; if the conversion is refused after the layout moves, the message says what moved and what was not converted and why; only the `migrate` e2e expectations change, listed in the pull request, which announces the format change to readers of a delivered design's JSON texts.
- **Q3**: a type error makes `check` fail (exit 1); the other checks still run; a missing or silent compiler is an error.
- **Q4**: written exception to CR-25: only `toolkit/tools/details/typescript/` imports `typescript/async`, `typescript/fs` or `typescript/sync`; never set `tsserverPath`; `cwd` is the toolkit folder; timeout and `close` mandatory; the rule's check also greps `typescript/` imports. Test a compiler crash: `tsc` inherits `stderr`.
- **Q5**: `toolkit/lib/component.d.ts` stays in part 3, with a test comparing its exports with `component.js`; `dom.js` and `dom.d.ts` move to DT-42d, first unit (remove them from sections 1.4, 1.5 and 2.4; "the package holds the three `lib` files" no longer applies).
- **Q6**: a design's `tsconfig.json` is decided in DT-42d; until then `check` ignores any `tsconfig.json` in or around the design, with a test.
- **D2**: confirmed, no compile cache (amendment A14 of the parent plan).
- **Text keys in a `.ts`** (unit 2.core, round 1, decision proxy): a key the markup patterns (`keysIn`) read is an ordinary use, checked as in a `.js`; only the other literals are marked `literal` (they count as used and are never "not defined"), and a key already read is not added again as a literal. The type check does not see what is written inside a markup string. [Decision](https://app.notion.com/p/43f81c63584b8159ac17e05ef2c52a2b).

# 1. Plan

**Request**: plan DT-42c, design TypeScript, back-end side.
**Goal**: a design may hold typed texts (`i18n/keys.ts` + one `<lang>.ts` per language) and TypeScript scripts. The local server serves them, `dezaign check` checks them, `dezaign migrate` converts JSON texts. Nothing compiled is ever written in a design. A 0.1.x JavaScript/JSON design behaves exactly as today and never loads the compiler.
**Plan file**: `docs/plans/2026-12-22-dt-42c-design-typescript-back-end.md`
**Base**: `release/0.2.0` at 1466b7c

## 1.1 Size: three tickets, three sessions, three pull requests

It is too large for one session: about 1,500 changed lines without tests (my estimate), three layers, one new runtime dependency. Each part is useful alone and is merged before the next starts.

| Part | Branch | Content |
|---|---|---|
| 42c-1 Typed texts | `feat/DT-42c-1-typed-texts` | file format, reading, editing, moving, checking, migrating, `/i18n/<lang>.json`. No compiler |
| 42c-2 Serve TypeScript | `feat/DT-42c-2-serve-typescript` | `x.js` answered from `x.ts`, visible error, `typescript` becomes a runtime dependency |
| 42c-3 Check types | `feat/DT-42c-3-check-types` | type check in `dezaign check`, the shipped declaration |

The current ticket keeps part 1; the session creates two tickets for parts 2 and 3 (Q1). The parent plan's order is otherwise unchanged: 42c-1 → 42c-2 → 42c-3 → 42d → 42e.

## 1.2 A9 settled: what I verified on the installed typescript 7.1.2 (Node 26.15.1, Windows x64)

| Fact | Evidence |
|---|---|
| The main entry only gives the version. Compiling one text is `new API().transpileModule(text, {fileName, compilerOptions, reportDiagnostics})` from **`typescript/async`** | package exports, run |
| It drives a native `tsc` child process, started at the first request and kept | `api.client.process`, active handles |
| First call 20 to 56 ms including the start; then 0.3 to 1.1 ms a file; 60 in parallel 4.4 ms; 50,000 lines about 20 ms | measured |
| Options must be the **enums** (`ScriptTarget.ES2026`, `ModuleKind.ESNext`). Strings make the compiler panic, with a long Go stack as message | run |
| A syntax error **still returns an output**, plus diagnostics: zero-based line and character, code, category 1, text | run |
| Transpile reports syntax only: not types, unknown names, nor `enum` | run |
| Without `moduleDetection: Force`, a file with no import/export gets `"use strict"`. With it, it gets `export {}` | run |
| An API left open **keeps Node alive**. `close()` works, even with work in flight (that request rejects "Client is closed") | run |
| If `tsc` is killed, the request in flight **hangs for ever**; a later one rejects "Connection is closed."; a new `API` works | run |
| If Node is killed, `tsc` ends by itself (Windows) | run |
| A whole design is type-checked from memory: `createSnapshot({fileSystem: createFileSystemWithLib(files), createPrograms: [{rootFiles, compilerOptions}]})`. 46 ms for the trial design; 64 ms for 200 components and 3 × 2,000 texts | run |
| That file system is closed: an absolute import, a `/// <reference>` and `../../..` to a file really on disk all answer "not found" | run |
| `paths: {'/*': ['/toolkit/*', '/design/ui/*', '/design/*']}` resolves the server's URLs. With `allowJs: true, checkJs: false`, JS helpers imported from TS are inferred; only their syntax errors are reported | run |
| Installed size: 5 MB + 30 MB for one platform (`playwright-core`: 14 MB) | `du` |

## 1.3 Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Compile with `typescript/async`, one process per server, imported at the first `.ts` needed | only API giving file, line and message; JS designs pay nothing |
| D2 | **No cache** (changes the parent plan's "cached by modification time") | about 1 ms a file; the static server already reads each file at each request; no stale result possible |
| D3 | An existing `x.js` always wins; `x.ts` is tried only when no `.js` is found in any base | 0.1.x unchanged |
| D4 | A compile failure answers **200 with a JavaScript module** that shows a panel (file, line, message) and calls `console.warn` | see P1 and P2 |
| D5 | The page shows syntax errors only; type errors are in `dezaign check` | transpile does not see types |
| D6 | A space is "typed" when its `i18n/keys.ts` exists, otherwise JSON. One rule used everywhere | no half state; `keys.ts`, written last, is the switch |
| D7 | The text files have a **fixed format, read without executing them** and edited in place | the Edit mode writes them; running a design's code in the server is a trust problem |
| D8 | Format of the binding skill (`StringKeys` object, `StringsType`), not the trial's array | the skill is binding |
| D9 | Diagnostics located in `i18n/*.ts` are dropped from the type check | the text rules already report missing and extra keys, in one short line |
| D10 | Automatic refresh: out of scope; a change is seen at the next load | no need shown, and it is front-end work |

**Set aside**
- `module.stripTypeScriptTypes` of Node (0.1 ms, no process): experimental with a warning, and its error gives no line.
- `typescript/sync`: blocks the server.
- `tsc -p` on the real folder: reads the disk through links (CR-62/63) and needs a config file in the design.
- Compiled files on disk: CR-38 to CR-41.
- Importing the dictionaries in Node: executes design code.

## 1.4 Steps

All "to do". Sizes are estimates, without tests.

| Step | Goal | About |
|---|---|---|
| 1.core | text file reader/writer, layout names, check, migration and setup rules | 400 lines |
| 1.app | shared access to a space's texts; texts, spaces, check, migrate, setup | 300 |
| 1.details | `/i18n/<lang>.json` route, wiring, migrate exit code, docs | 80 |
| 2.core | script source rule, error module, `.ts` in the check rules | 170 |
| 2.app | `CompileScriptUseCase`, registry in `index.ts`, check extensions | 130 |
| 2.details | compiler adapter, static fallback, closing, `package.json`, docs | 200 |
| 3.core | wording and filtering of type problems | 70 |
| 3.app | `TypeChecker` port used by the check | 80 |
| 3.details | checker adapter on the in-memory file system | 130 |
| 3.lib | `component.d.ts` (Q5) | 20 |

## 1.5 Contract delivered to DT-19b and DT-42d

- `GET /<path>.js`: the file if it exists; otherwise `<path>.ts` compiled, `text/javascript`, `no-store`. Imports in `.ts` files are written with `.js`.
- On a compile failure: 200, a module that fills `#dezaign-script-error` (`role="alert"`) and does not throw.
- `GET /[<space>/]i18n/<lang>.json`: same body shape for a typed space. A malformed text file answers the error status of the existing read routes, `{error}`, the message holding path, line and problem. Today's `runtime.js` treats that as an empty dictionary, so **the page shows the keys**, as it does for a broken JSON today. Showing that message in the page is DT-19b's.
- `/__spaces` (`files.i18n`, `files.components`) and `/__texts`: same shapes for typed spaces.
- `/lib/component.js` has a declaration (`defineComponent<Attributes>`, `CountedKey<Key>`). When DT-19b converts these to TypeScript, the emitted declarations replace the hand-written ones, with the same names.
- Left to 42d: example design, shipped skills, READMEs, the "texts still in JSON" warning (Q2), a `tsconfig.json` for editors (Q6), the typing of the toolkit's own texts.

## 1.6 Closing loop (each layer, then each part)

1. Code, then `npm run check:dev`, then the layer's tests.
2. `git add -N .`; the guardians read `git diff HEAD`. The session saves `<scratchpad>/<unit>-state-r<n>.patch` at each round. **No commit, not even WIP, before every guardian of the unit is CLEAN.**
3. Round 1: `clean-architecture-guardian-lite`, `conformity-guardian` (without its feature lens), `reliability-guardian`, `test-guardian`, limited to the layer. Every finding is applied. Next rounds: the ones not CLEAN plus `test-guardian`. No cap. Going in circles goes to `decision-proxy`.
4. One Notion row per guardian run, checked before any correction. Remaining Suggestions become Debt tickets.
5. Real tests of the layer and its dependents, then one commit.
6. End of part: squash, `npm run test:e2e`, end-of-side review (`feature-guardian-lite` + `conformity-guardian`, feature and technical architecture lenses), Arnold's manual test, docs, pull request into `release/0.2.0`, `gh pr merge <n> --squash --auto`. No Claude attribution in commits or pull requests.

---

# 2. Implementation guide

## 2.1 Context

Read first: `docs/CONFORMITY-RULES.md`, `docs/ARCHITECTURE.md`, `docs/adr/0002-typescript-and-build.md`, and `docs/plans/2026-12-22-dt-66-css-writer.md` (reader with positions + writer in place, the closest precedent).

## 2.2 Part 42c-1, typed texts

**The format** (the writer produces it; the reader accepts it plus `//` lines, blank lines, either quote, a value on the next line, CRLF, a byte order mark):

```ts
// keys.ts
export const StringKeys = {
  'home.title': 'home.title',
} as const;
export type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];
export type StringsType = Record<StringKeys, string>;
// fr.ts
import type { StringsType } from './keys.js';
const fr: StringsType = {
  'home.title': 'Accueil',
};
export default fr;
```

### core
- `core/layout.mts`: `UI_LAYOUT.textKeys = 'keys.ts'`; `textFile(lang, format)`.
- `core/text-files.mts` (new):
  - `type TextFormat = 'json' | 'typed'`
  - `interface TextEntry { key; value; start; end; valueStart; valueEnd }`
  - `readKeysFile(path, text): TextEntry[]` and `readTextsFile(path, text): TextEntry[]`; both throw `textFileError(path, line, problem)`, code `text-file`
  - `withText(source, entries, key, value, order)`: replaces only the literal; an absent key goes after its nearest predecessor in `order`, or first
  - `withoutTexts(source, entries, keys)`; `withKeys(source, entries, keys)`
  - `keysFile(keys, newline)`; `textsFile(lang, dictionary, keys, newline)`; `quoted(text)`
  - Tokenizer: one linear pass over spaces, `//` comments, strings, identifiers and punctuation. No regular expression over the whole file.
  - Refused, with the line: template literal, concatenation, spread, computed key, duplicate key, `__proto__`, line continuation, unknown escape, anything after the export; in `keys.ts`, a value different from its key.
  - `quoted` writes single quotes and escapes the backslash, the quote, newline, tab, other control characters, U+2028/2029 and lone surrogates.
  - Constant name: the language without `-` (`ptBR`); a reserved word (`in`, `do`…) gets the suffix `Texts`. The reader accepts any identifier.
- `core/check-texts.mts`: `TextInput.texts` becomes `Map<space, SpaceTexts>` with `SpaceTexts = {format, keys: string | null, files: Map<lang, string | null>}`. JSON messages stay **byte for byte**; typed ones name `.ts`. In a typed space the reference is `keys.ts`. A leftover `<lang>.json` gives a warning ("not used, delete it").
- `core/migration.mts`: `planTextConversion({languages, defaultLanguage, spaces})` → `{writes, removals, left}` or `{problems}`. Order of the keys = the default language's file.
- `core/setup.mts`: the empty typed files.

**Choices of the guardians' round 1 on 1.core** (2026-12-22)
- A default language outside `languages` still stops the check of JSON texts with the TypeError of 0.1.x: no new message. In a typed space the reference is `keys.ts`, so nothing stops.
- A language code names a file and a constant (`isLanguageCode`, `core/text-files.mts`): `en_US` and `e` are accepted; non-strings, duplicates ignoring case, `keys` and unsafe names are refused.
- The comments inside a removed entry are kept, not refused.
- In `keys.ts`, `}` then a line break then `as const` is refused, as TypeScript does.
- A key named as a property every object has (`constructor`, `toString`) is now compared like another, in JSON too, where 0.1.x said nothing: to say in the pull request.
- A JSON chain mixed with a typed one reads "en.json or keys.ts"; a typed space with no language file misses them all.

**Fit with DT-67** (merged after this plan; its section "Fit with DT-42c-1"): `migrate` reads no `design.json` any more, and has a dry run.
- core: `placeNow(moves, path)` gives where a file is before the moves. `planTextConversion` names its files at their final place (`ui/…`); its input files are the `.json` texts (those of a typed space, and of a language not in `design.json`, come back in `left`). `migrationPreview` and `migrationReport` take the converted `.json` files (`converted`) and the refusal reasons (`problems`); both are optional, so nothing is said differently while there is nothing to convert.

### app
- `app/shared/texts.mts` (new), the **only** place that knows both formats: `formatOf(files, space)`, `readDictionary(files, space, lang)`, `planTextWrite(...)`. Typed files are read with `readToEdit`. JSON reading is unchanged (strict UTF-8 there is DT-72).
- `app/texts/use-cases.mts`: `ReadTextUseCase` and `SetTextUseCase` go through it. New `ReadDictionaryUseCase.execute({space, lang})` → `{typed: false} | {typed: true, dictionary: Dictionary | null}`.
- `app/spaces/use-cases.mts`:
  - `DescribeSpacesUseCase`: languages from `.ts`, without `keys` and `.d.ts`.
  - `moveTexts` is split into plan and apply. **Everything is read and planned before `files.move`** (CR-72): `keys.ts` and every language, on both sides.
  - A target without texts takes the source's format. Two formats → error `text-format-mixed` ("convert the JSON one first with the migrate command": a message names the command, never an npm script), nothing moved. Raised only when there are texts to move.
- `app/check/use-cases.mts`: `textChecks` builds `SpaceTexts`.
- `app/migrate/use-cases.mts`: converts the texts.
  - In both modes the conversion is **planned before the first move**, each file read where it is now (`placeNow`); the use case reads `design.json` itself and refuses clearly.
  - The real run applies the moves, then the conversion; a refused conversion still moves the layout (Q2). The dry run says both.
  - `converted` and the refusal reasons go to the preview and the result, with `failed`; `runMigrate` returns 1 when `failed`, in a dry run too.
  - A file that is not UTF-8 is a refusal reason the use case adds itself. A `.ts` already at a target in a space without `keys.ts` (settled in 1.app): with the same text it is written again (an interrupted conversion); with another text, or a folder or a link there, the conversion (or the move) is refused.
  - The `.json` files are read again before the first `keys.ts`; one that changed converts nothing (1.app).
  - All spaces are planned first; one problem anywhere (invalid JSON, a value that is not a text, languages with different keys) converts nothing and says why.
  - Order per space: the languages, then `keys.ts`, then the JSON removals. A failed write removes the files created (CR-73).
  - The result gains `failed: boolean`.
- `app/setup/use-cases.mts` `#empty`: typed texts are emptied with the typed files, never `{}`.

### details
- `details/http/routes.mts`: `/[<space>/]i18n/<lang>.json` is looked up in this order: the toolkit folder (so a space named `lib` never replaces the toolkit's own texts; no `lib` exception in app), then the typed dictionary, then the design's files. `typed: false` → the design's files as today. `typed: true` without a dictionary → 404, never the leftover JSON. To do and test in 1.details.
- `composition.mts`: wire `readDictionary`. `cli/migrate.mts`: exit code 1 when `failed`.
- `docs/ARCHITECTURE.md`: the HTTP table.

### Tests
- `npm run test:core`: write → read gives the same dictionary (quotes, `\`, newline, emoji, lone surrogate, U+2028, `{name}`); editing one text changes only that literal (comments, order, CRLF, BOM kept); each refusal with its line; `pt-BR`, `in`; empty file; every JSON message unchanged.
- `npm run test:app`: set, read and move in typed, JSON and mixed designs; malformed target → nothing moved; migration refused → nothing written; write failing in the middle → still a JSON design; second run changes nothing.
- `npm run test:details`: the three route outcomes; a linked `keys.ts` leading outside is not there.
- End to end: a typed fixture; the existing files unchanged, except the migrate expectations of Q2.

## 2.3 Part 42c-2, serve TypeScript

### core
- `core/scripts.mts` (new):
  - `scriptSourcesOf(pathname): string[]`: `/a/b.js` → `ui/a/b.ts`, then `a/b.ts`; `[]` when it does not end in `.js`, is not a readable path, or would name a `.d.ts`
  - `interface ScriptProblem { path; line; message }`
  - `exportedNames(source): string[]`: best effort, `export const|let|var|function|class name`, `export { a as b }`, `export default`
  - `errorModule(problems, names): string`: panel built with `textContent`, data put in with `JSON.stringify`, system colours, `console.warn` (first, also without a `document`), at most 20 problems then "… and N more", and each name exported as `undefined`
- `core/check-design.mts`: a component's script is `<id>.js` or `<id>.ts`; the "missing" message is unchanged. New warning: `x.js` beside `x.ts` ("the .js is served, delete one").
- `core/texts.mts` `mayUseTexts`: `.ts` too. `core/check-texts.mts`: in a `.ts`, a key the markup patterns read is checked as in a `.js`; any other literal equal to a known key counts as used and never raises "undefined key" (see Decisions).
- `core/layout.mts`: `index.ts`. `component-registry.mts` needs no change: specifiers stay `.js`.

### app
- `app/scripts/ports.mts`: `interface ScriptCompiler { compile(input: {path: string; text: string}): Promise<{code: string} | {problems: ScriptProblem[]}>; close(): Promise<void> }`
- `app/scripts/errors.mts`: `compilerMissingError()` ("TypeScript is not installed: run npm install"), `compilerSilentError()`.
- `app/scripts/use-cases.mts`: `CompileScriptUseCase.execute({pathname}): Promise<string | null>`. Reads through `files.readToEdit` (links, git folder and UTF-8 are covered). `null` = no source. A `DesignError` becomes an error module; any other error propagates (500).
- `app/spaces/use-cases.mts`: `readRegistry` uses `index.js`, else `index.ts`, else creates `index.js`; the chosen name is kept in `Registry`, so writing goes to the same file. `components` in `/__spaces` is true for either.
- `app/check/use-cases.mts`: `.ts` added where `.js` is listed (`textChecks`, `componentChainErrors`, registration, screenshot sources).

**Choices of unit 2.app** (2026-12-22)
- A `ScriptProblem` needs a line: a problem of the whole file (not UTF-8, compiler missing or silent) is given line 1.
- Message of `compiler-silent`: "TypeScript did not answer: load the page again".
- Port: `close` is final, a `compile` after it rejects with `compiler-silent` and starts nothing (changed by the reliability guardian's round 1 on 2.details; it first started the compiler again). Its suite is `tests/app/helpers/compiler-contract.mjs`, to run on the real adapter in 2.details.
- `check` also refuses a `.ts` of `ui/` that is not UTF-8, as the server does (CR-80). Left out: a `.d.ts` (also left out of the keys, components and screenshot sources), a `.ts` its `.js` hides (never read by the server), and exactly the typed texts the text checks read (`keys.ts` and the declared languages of a typed space), not the rest of `i18n/`.
- The shadowed-script warning looks at every `.js` and `.ts` of `ui/`, helpers outside `pages/` and `components/` included.
- **For 2.details** (port promises, `app/scripts/ports.mts`, pinned by the contract suite): calls may overlap; `compile` always settles in a bounded time (`compiler-silent` past `COMPILE_TIMEOUT`); a call in flight when `close` is called rejects with `compiler-silent`, the compiler's own "Client is closed" included. Run `compilerContract(name, make, makeSilent)` on the real adapter (`makeSilent`: an injected API that never answers, with a short time), and test there that the type annotations are gone.

### details
- `details/typescript/compiler.mts` (new), `TypeScriptCompiler implements ScriptCompiler`:
  - `await import('typescript/async')` written literally (CR-04), at the first call; the starting promise is shared, so parallel requests start one process
  - options: `target ES2026`, `module ESNext`, `moduleDetection Force`, `verbatimModuleSyntax`, `isolatedModules`, `newLine LF`
  - any category 1 diagnostic → `problems`, output ignored, `line + 1`
  - `COMPILE_TIMEOUT = 8000` ms (under the 10 s of `shoot`). On timeout or rejection: forget the instance, close it without waiting, throw `compilerSilentError`. No automatic retry; the next request starts a new process
  - `close()` works when never started, or twice; `cwd` = the toolkit folder
- `details/http/static.mts`: split into `find(pathname)` and `sendFile(response, path)`. `routes.mts`: file, else script, else 404.
- `composition.mts`: `composeServer` also returns `close`. `HttpPreviewServer.stop` closes the server, then the compiler (used by `shoot` and `anchors`).
- `package.json`: `typescript` 7.1.2, exact, moves to `dependencies`, with the lock file. Adapt the package check if it lists the dependencies.
- CR-25 amended (Q4). Release note: +35 MB, Apache-2.0.

### Tests
- core: source candidates (`..`, backslash, `.d.js`, encoded names already decoded); `errorModule` parses for hostile paths and messages (`</script>`, backticks, quotes).
- app, with a fake compiler and its port suite (CR-16/27/74): no source; not UTF-8; compiler missing; registry in `index.ts` keeps its name.
- details: real compiler, valid file, syntax error with its line, 20 parallel calls and one process, call after `close`, call never answered (injected API) → error, then recovery. HTTP: `.js` wins; `.ts` compiled; content type; link outside → 404; edit then reload gives the new code.
- browser: a broken component and a **broken helper imported by name** both show the panel, and `shoot` prints the warning.
- end to end: `shoot` ends (no process left); `cloned-layout` (no `node_modules`) passes unchanged; a JS design never imports `typescript`.

**Choices of unit 2.details** (2026-12-22)
- `close` is final and waits for the end of every program the adapter started: the package only closes the program's input, so the adapter reads `client.process` (internal, exact version), kills it with `SIGKILL` after `END_GRACE` (1 s), and abandons its calls as soon as it ends. A start that never ends is waited for `COMPILE_TIMEOUT` + `END_GRACE`.
- A source longer than `MAX_SOURCE_LENGTH` (5 000 000 characters, `core/scripts.mts`) is not compiled: `CompileScriptUseCase` answers `source-too-large` at line 1 (conformity, round 2).
- `composeServer` gives `openAnswer`: each server session has its own compiler, so a server started again still compiles while `close` stays final (clean architecture, round 2).
- The compiler errors take `ErrorOptions`: the failure is their `cause`, never shown.
- `makeRoutes` takes the use cases and `compileScript`; `HttpPreviewServer` takes what opens a session.
- The layer check also judges files in no layer, for the `typescript` import only.

**Debt to ticket** (conformity, round 1 on 2.details): `details/browser/playwright.mts` (`launchChromium`) drops the error of a browser that fails to launch (CR-89); keep it as the cause. Priority low.

**Release note** (part 2): a design may now hold TypeScript scripts (`x.js` is served from `x.ts`); `typescript` 7.1.2 becomes a runtime dependency (about +35 MB installed, Apache-2.0).

## 2.4 Part 42c-3, check types

### core
`core/check-types.mts`: `interface TypeProblem {path; line; code; message}`; `typeErrors(problems): string[]` → `ui/components/button/button.ts:12: message (TS2322)`. First line of the message, cut at 300 characters; `i18n/*.ts` dropped (D9); sorted by path and line.

**Choices of unit 3.core** (replace D9 and the `i18n` condition of the app paragraph below, CR-83): the signature is `typeErrors(problems, textFiles)` and only the paths of `typedTextPaths` are left out, never a whole `i18n/`. In 3.app the checker runs when at least one served `.ts` (no `.d.ts`, none hidden by its `.js`) is not in that list, and the same list serves the condition and `typeErrors`; test: a design whose only non-text `.ts` is `ui/i18n/helper.ts` calls the checker.

### app
`app/check/ports.mts`: `interface TypeChecker { check(input: {design: ReadonlyMap<string, string>; toolkit: ReadonlyMap<string, string>}): Promise<TypeProblem[]>; close(): Promise<void> }`. `CheckDesignUseCase` calls it only when `ui/` holds a `.ts` outside the `i18n` folders. It gives every `.ts` and `.js` of `ui/` (without screenshots), and the `.js` and `.d.ts` of `toolkit/lib` through `ToolkitFiles`. A missing or silent compiler is an **error** of the check, never a silent pass.

**Choices of unit 3.app**
- The port's errors are the check's own (`app/check/errors.mts`, `type-checker-missing` and `type-checker-silent`), not those of `app/scripts`: a feature imports no other, and "load the page again" is not for the command. The code `session.mts` shares takes the errors to throw.
- Either is an error line of the report (the other checks are reported); an error that is not a `DesignError` stops the check.
- "A `.ts` outside the `i18n` folders" is read as the Choices of 3.core say: a served `.ts` that is no typed text, the pictures of `ui/screenshots/` not counted. `design` is every `.ts` and `.js` of `ui/`, declarations too, but not a `.ts` its `.js` hides (changes the app paragraph): what is checked is what the server serves, and `./x.js` resolves to the `.js`.
- **Round 1 (core changed in this unit)**: `core/scripts.mts` holds the one rule of the hidden and served sources (`hiddenSources`, `servedSources`, also used by `shadowedScriptWarnings`); `core/check-types.mts` chooses the checker's sources (`typeCheckSources`) and `typeErrors` takes every file left to another check; `sourceTooLargeError` moved to `core/errors.mts`; `LAYOUT.toolkitLibrary` names `lib`.
- A script the server refuses (not UTF-8, or longer than `MAX_SOURCE_LENGTH`) is an error of `check`; it stays among the checker's sources (its importers find it) and its type problems are left out.
- Port: only the syntax of an imported `.js` is reported, and nothing of a file of `toolkit`.
- **For 3.details** also: a test of the `check` command on a design with a wrong `.ts`, through the real composition, that the checker is closed.
- **For 3.details**: run `typeCheckerContract(name, make, makeSilent, makeMissing)` (`tests/app/helpers/type-checker-contract.mjs`; code 1109 to confirm on the real compiler) on the real adapter, replace `noTypeChecker` of `composition.mts`, and close the checker in `cli/check.mts`.

### details
`details/typescript/type-checker.mts`:
- in-memory paths `/design/…` and `/toolkit/…`; roots = the design's `.ts`; `createFileSystemWithLib` from `typescript/fs`
- options: `strict`, `noEmit`, `allowJs`, `checkJs: false`, `skipLibCheck`, `isolatedModules`, `verbatimModuleSyntax`, `erasableSyntaxOnly`, `types: []`, `moduleResolution Bundler`, `lib` = `lib.es2026.d.ts`, `lib.dom.d.ts`, `lib.dom.iterable.d.ts`, and `paths` of 1.2
- reads the program, global, syntactic and semantic diagnostics; keeps those of `/design/`; one without a file is reported on `design.json`
- timeout 30 s. The start / timeout / close code is shared with the compiler in `details/typescript/session.mts`, extracted here
- `details/cli/check.mts` closes it in a `finally`

**Choices of unit 3.details** (2026-12-22)
- Guardians' round 1: the sources are in memory at their address on the server (no `paths`, no `/design` nor `/toolkit`), so a relative import is found as an absolute one; names keep their case on every system; `ui/` and `toolkit/` only, not the design folder outside `ui/` ([decision](https://app.notion.com/p/43f81c63584b81108ddaed935effd11f)); the order of the server's folders is `DESIGN_BASES` (`core/layout.mts`); of a `.d.ts` of the design only the syntax is read; `component.d.ts` types an attribute and a named slot as possibly missing (`Attributes extends { … ?: string } = Partial<Record<string, string>>`).
- Guardians' round 2: `module` and `moduleResolution` are `NodeNext` in the checker only (instead of `Bundler` and `paths` above), in a module scope (`/package.json` in memory), so that an import with no extension is refused; `rootDirs` of the root and of `@taken/` keeps the relative imports of a script the toolkit hides.
- `session.mts` holds the start, the time limit, the kill and the close of a program (`Session`, `startProgram`); each adapter gives the errors of its port.
- `lib` as listed.
- The semantic diagnostics of a `.js` are left out: `// @ts-check` would turn `checkJs: false` around (a case added to the port's suite). Only the category "error" counts.
- `composeDesign` gives `closeChecker`; `cli/check.mts` calls it in a `finally`.
- Limits: those of "Known limits" of `docs/ARCHITECTURE.md` (among them: a `.json`, a `.css`, a script outside `ui/` and, of two names differing only by case, the second import are errors of `check`; `./decl.js` with only `decl.d.ts` passes it).

### lib
- `toolkit/lib/component.d.ts`: `defineComponent<Attributes>(name: string, render: (input: {attrs: Attributes; slots: Record<string, string>}) => string): void`; `CountedKey<Key extends string>` (the keys that have an `.other` form, without it)

### Tests
Each error kind with its line; `enum` refused; TS importing JS; unknown `/lib/x.js`; import of a real file outside the design → not found; key of a parent space; a JS design never calls the checker (its output is unchanged); full design with the shipped declarations; the package holds `component.d.ts`.

**Release note** (part 3): `npm run check` now fails on a type error in a design that has its own TypeScript; `lib/component.js` ships with its types. What the check does not find is in "Known limits" of `docs/ARCHITECTURE.md`.

## 2.5 Anticipated problems

| # | Problem | Why | Solution | Check |
|---|---|---|---|---|
| P1 | The panel never shows for a broken helper | when an imported name does not exist, linking fails and **no** module runs | `exportedNames` exports them as `undefined`; the panel runs first. `export *` is not covered (documented limit) | browser test |
| P2 | `shoot` photographs an error page silently | it listens to console **warnings** only | the module uses `console.warn` | browser test |
| P3 | Request or command that never ends | dead `tsc` hangs; an open API keeps Node alive | timeout, new instance, `close` everywhere | details and e2e |
| P4 | Compiler stack shown to the user | a panic rejects with a Go stack | only `DesignError` wording is shown | details |
| P5 | Design files read outside the design | the compiler follows imports | compile from text; check in a closed memory file system | "outside" test |
| P6 | Half-converted texts | failure between two writes | everything planned first, `keys.ts` last, cleanup | app |
| P7 | Component moved, texts not | today the texts are read after the folder moved | read and plan before the move | app |
| P8 | Hand formatting lost by the Edit mode | rewriting the file | replace the literal only | core |
| P9 | Stray `.js` hides its `.ts` | D3 | warning in `check` | core |
| P10 | `typescript` absent (clone, platform package omitted) | separate per-platform package | `compilerMissingError`, never a crash | app, e2e |
| P11 | Two edits at the same time | read then write | same risk as JSON today; no new lock | - |

## 2.6 Attention points per guardian
- **Clean architecture**: nothing of `typescript` outside `details/typescript/`; formats known only by `app/shared/texts.mts`.
- **Conformity**: CR-04, 07, 18, 24, 25 (amended), 38 to 41, 62/63, 70, 72, 73, 74.
- **Reliability**: P3 to P7; one process under parallel requests; linear reader.
- **Test**: JSON behaviour pinned, refusals, dead compiler.
- **Feature**: a 0.1.x design is identical; the error shows file, line and message.

## 2.7 Out of scope
Front-end conversion (DT-19b), 42d, automatic refresh, converting a design's JavaScript, `.mts`/`.tsx`, checking component usages in HTML, DT-72.

## 2.8 Done (each part)
L1 and all tests green, guardians CLEAN, end-to-end expectations unchanged except those approved in Q2, docs updated (`ARCHITECTURE.md`, `CONFORMITY-RULES.md`, ADR-0002 for the runtime dependency), coverage scope extended, manual test OK, merged into `release/0.2.0`.

---

# 3. Questions for Arnold (to `decision-proxy` first)

**Q1. Split DT-42c into three tickets?** The work adds a text file format, a compiler in the server and a type check. In one ticket the reviews are long and nothing is merged until the end.
- (a) Three tickets, three pull requests: short reviews, but two more tickets.
- (b) One ticket, three sessions on one branch: fewer tickets, but a large final review.
- **Recommended: (a).**

**Q2. Does `dezaign migrate` convert JSON texts by itself, and does JSON stay accepted?** Typed texts are "mandatory", but a 0.1.x design must keep working. Converting rewrites the user's files, and changes the pinned end-to-end expectations of `migrate`.
- (a) Automatic conversion; JSON still works in 0.2.x; `check` warns about it from 42d, when the example design is converted. One command, but those pinned expectations change.
- (b) Only with `migrate --texts`: nothing pinned changes, but many will miss it.
- (c) JSON refused: simplest code, but breaks 0.1.x designs.
- **Recommended: (a).** In (a), "mandatory" means every new or migrated design.

**Q3. Does a type error make `dezaign check` fail?** A type error does not stop the page from working, but an agent only corrects what fails.
- (a) Error, exit code 1: real guarantee; a design with one type error is not "OK".
- (b) Warning: softer, soon ignored.
- **Recommended: (a).** Only designs that contain TypeScript are concerned.

**Q4. Allow an exception to rule CR-25?** CR-25 says external programs run only through `NodeProcessRunner`. TypeScript 7 starts its own `tsc` program, and its API offers no way to use our runner.
- (a) Written exception, limited to `details/typescript/`, for the package's own executable, with no user argument and a timeout.
- (b) Run the `tsc` command through the runner for each file: rule kept, but a new process per file and files written on disk.
- **Recommended: (a).**

**Q5. Ship the declarations and the two DOM helpers in this back-end work?** They are browser files (about 50 lines), so front-end by the rule "back-end first, separate parts".
- (a) Last unit of part 3: the type check is proven with the real files; a small exception to the rule, which only Arnold can grant.
- (b) In DT-19b: rule kept, but until then `check` would report an error for every TypeScript component that imports `/lib/component.js`.
- **Recommended: (a).**

**Q6. Give each design a `tsconfig.json` for the editor?** Without it, `dezaign check` works, but an editor underlines `/lib/…` imports. The file depends on where the toolkit is installed.
- (a) Decide in 42d, with the example design and `init`.
- (b) Now, in part 3: better comfort at once, but touches the installation commands.
- **Recommended: (a).**

**To confirm with the plan's approval**: D2 (no cache) replaces a line of the approved parent plan.

---

# 4. Read

- `.dev-agents/agents/planner.md`; skills `plan-guide`, `typed-keys-internationalization`
- `docs/plans/2026-12-22-typescript-conversion.md`, `docs/ARCHITECTURE.md`, `docs/CONFORMITY-RULES.md`, `docs/adr/0002-typescript-and-build.md`; the Notion ticket DT-42c
- `toolkit/tools/core/`: layout, check-design, check-texts, check-styles, check-upkeep, texts, component-registry, tree, setup, migration, spaces-config, errors
- `toolkit/tools/app/`: ports, shared/files, texts, spaces, check, migrate, setup
- `toolkit/tools/details/`: composition, http (static, routes, server, preview-server, wire, edits), fs (design-files, links), system/process-runner, browser/playwright, cli
- `toolkit/lib/runtime.js`, `component.js`, `core/spaces.ts`, `core/design-config.ts`; the tests and build scripts concerned; the trial spike
- `node_modules/typescript` 7.1.2 (declarations and sources of its API)

**Not verified**
- macOS and Linux behaviour of the compiler process.
- P1 in a real browser: it follows from how JavaScript modules link; the browser test must prove it.
- Whether the package check lists the runtime dependencies.
- I did not open the DT-66 plan; it is cited as a precedent only.
- `docs/JURISPRUDENCE.md` does not exist.

`git status --short` was empty before and after. My experiments are only in `C:\Users\Arnold Atsé Dev\AppData\Local\Temp\claude\s\812382848020\scratchpad\p42c`.

---

# 5. Discoveries (for the front-end part, DT-19b or DT-42d)

- After a save in a typed space, the editor's toast still names `i18n/<lang>.json`, which is not there (the undo message too): `toolkit/lib/editor.js` lines 7 and 502. The answer of `PATCH /__texts` does not say which file was written: either add a `file` field to `SetTextResult`, or word the message with the language only.
- The shipped skill `design-prototyping` names only `i18n/<lang>.json`: `.agents/skills/design-prototyping/SKILL.md` lines 55 and 153, and `references/implementing.md` line 32 (ticketed; DT-42d).
- DT-42c-2, end of side: the DT-42d skills must say that `x.ts` is served as `x.js`, that imports are written with `.js`, that a type is imported with `import type`, and that `enum` is not allowed. DT-42c-3: one test for each of the two designer mistakes that give a dead page with no panel (an import written `./x.ts`; a type imported without `import type`), inferred from the code and not reproduced.
