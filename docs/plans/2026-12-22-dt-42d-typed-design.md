# 1. PLAN: DT-42d, typed design

**Status**: decided (see Decisions); 42d-1 done, 42d-2 done (merged), 42d-3 in review
**File**: `docs/plans/2026-12-22-dt-42d-typed-design.md`
**Base**: `release/0.2.0` at 83cd7c6

**Goal**: `dezaign init` gives a design whose texts and scripts are TypeScript. The shipped skills teach that form. The toolkit's own 8 languages are typed. A 0.1.x JavaScript/JSON design keeps working; the only new thing it sees is one warning.

## Decisions (decision-proxy, 2026-12-22; they replace what differs below)

- **Q1**: three tickets and pull requests. This ticket keeps 42d-1; 42d-2 (skills, READMEs) after it; 42d-3 (toolkit texts) independent. No release between 42d-1 and 42d-2.
- **Q2**: a static `tsconfig.json` at the root of the example design (never in `ui/`), shipped by `init --empty` too; `migrate` does not create it. The skill says to adapt `paths` for a design in a nested folder.
- **Q3**: never edit the user's file. `init` and `adopt` print, whenever a root `tsconfig.json` exists (not parsed): `This project has a tsconfig.json: if it covers <dir>/, add "<dir>" to its "exclude" (if it has no "exclude" yet, list its output folder there too, such as "dist"), or its own type check reads the design.` `migrate` prints one static conditional line with the same meaning when it converted texts, in the dry run too (`core/migration.mts`, unit B1; changed expectations listed in the pull request). The skill says it too, also under delivering the design; release note for 0.1.x users. This corrects the goal, 1.2, 1.5, 2.2 and 2.8.
- **Q4**: new scripts in TypeScript; an existing `.js` stays until asked or wholly rewritten; a conversion deletes the `.js` in the same change; `components/index.js` stays JavaScript.

## 1.1 Split: three tickets, three pull requests (Q1)

It is too big for one reviewable pull request. The toolkit's texts alone are 8 files of 553 keys, and the skills are product prose that needs a different kind of review.

| Part | Branch | Content | Hand-written size (estimate) |
|---|---|---|---|
| **42d-1** Typed example | `feat/DT-42d-typed-design` (current) | JS/JSON fixture, JSON warning, `init` line, `/lib/dom.js`, example in TypeScript, `tsconfig.json`, Edit mode toast | 250 lines + tests; the fixture is a copy (36 files, about 1,250 lines) |
| **42d-2** Skills and READMEs | `docs/DT-42d-2-typescript-skills` | 2 skills, `design-guardian.md`, README and 7 translations | 200 lines of prose |
| **42d-3** Toolkit texts typed | `refactor/DT-42d-3-toolkit-texts` | `keys.ts` + 8 `<lang>.ts`, JSON made by the build | 80 lines; about 5,000 generated |

Order: 1, then 2. Part 3 is independent. No release between 1 and 2: the skills would describe the old form.

## 1.2 What I verified
Tried in the scratchpad folder `p42d`, with the current `dist/`.

| Fact | Consequence |
|---|---|
| `dezaign migrate` converts the example's texts with no problem | use it, do not convert by hand |
| `page.js` renamed to `.ts` gives 9 errors (`possibly 'null'`, `cloneNode` gives a `Node`) | the DOM helpers are needed |
| With draft helpers, the example passes `dezaign check` with no `as` or `!` in the page | the signatures in 2.3 work |
| Compiling a `dom.ts` gives `dom.js` and `dom.d.ts` | no hand-written declaration to keep in step |
| One `tsconfig.json` with three `paths` fallbacks passes for the toolkit in `../node_modules`, in `design/node_modules`, and in the cloned layout | the file does not depend on the installation |
| It needs `moduleResolution: bundler`; `nodenext` fails when no `package.json` above says `"type": "module"` | do not copy the checker's options |
| **A project whose root `tsconfig.json` has no `include` or `exclude` also compiles `design/`: 7 errors**, 0 once `design` is excluded | Q3: `init` could break the user's own type check |
| Without the `typescript` package, `check` fails on a TypeScript design (`TypeScript is not installed…`, exit 1) | `cloned-layout.test.mjs` must use the JavaScript fixture |
| 8 languages: 553 keys each, same order, same placeholders; `JSON.stringify(x, null, 2) + '\n'` gives the current bytes | the JSON files served can stay byte-identical |
| Here `check` finds `design/` before `content/` | the local L1 does not check the example; a test must |

## 1.3 Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | The example as it is today becomes `tests/fixtures/designs/example-js/`, the default of `makeDesignCopy()` | the 0.1.x characterization tests must keep testing JavaScript and JSON |
| D2 | Write `toolkit/lib/dom.ts`, not `dom.js` + `dom.d.ts` | same served files, one source. It is new code, not a DT-19b conversion |
| D3 | Back-end units first; `dom.ts` is the first **front-end** unit | "back-end before front-end" wins over "first unit" |
| D4 | `components/index.js` stays JavaScript | it holds imports only, and the toolkit creates that name for `--empty` and new spaces. Existing behaviour: no change |
| D5 | One JSON warning per design, exit code unchanged | approved in DT-42c Q2; one per space would be noise |
| D6 | Toast: `i18n/fr` instead of `i18n/fr.json` | true in both formats; no API change and no new text in 8 languages |
| D7 | `dist/` ships the JSON plus `i18n/keys.js` and `keys.d.ts`, not the compiled `<lang>.js` | nobody loads them, and the type checker would receive them at each check |
| D8 | `tsconfig.json` at the root of the design, never in `ui/` | `ui/` is delivered to another repository, where the paths differ |

**Set aside**
- A hand-written `dom.d.ts`: it can drift.
- A `tsconfig.json` generated by `init`: useless, a static one works.
- Editing the user's `tsconfig.json`: it may hold comments, and it is their file.
- A `file` field in `PATCH /__texts`: a contract change for one label.

## 1.4 Steps (all to do)

| Step | Goal | Files |
|---|---|---|
| **42d-1** U0 | fixture; example texts converted by `migrate` | `tests/fixtures/`, test helpers, `content/ui/i18n/` |
| B1 core | JSON warning; `init` line (Q3) | `core/check-texts.mts`, `core/setup.mts` |
| B2 app | `init` looks for `tsconfig.json` (Q3) | `app/setup/use-cases.mts` |
| F1 | DOM helpers; toast | `toolkit/lib/dom.ts`, `toolkit/lib/editor.js` |
| F2 | example scripts, `tsconfig.json`, example docs | `content/` |
| **42d-2** S1 | design-toolkit, design-prototyping, guardian | `.agents/` |
| S2 | READMEs, package description | `README.md`, `docs/readme/`, `package.json` |
| **42d-3** T1 | build rule | `scripts/dev/` |
| T2 | the 9 text files | `toolkit/lib/i18n/` |

U0 holds tests and data only. It is reviewed with B1 and committed with it. Converting the texts there changes the `init` expectations once instead of twice.

## 1.5 Contract: back-end part to front-end part (42d-1)
- No route, DTO or error changes.
- `check` adds one warning when a space has JSON texts.
- `init` adds one line when a root `tsconfig.json` exists (Q3).

## 1.6 Left to DT-19b (not approved, not touched here)
- Every existing screen and DOM module stays JavaScript: `runtime.js`, `component.js` and its hand-written `component.d.ts`, `toolkit-i18n.js`, `editor.js`, and the others.
- Typing `tt(key)` with `keys.d.ts`, and choosing between `fetch` of the JSON and imported dictionaries.
- Showing in the page why a typed text file cannot be read: today the page shows the keys.
- Moving `dom.ts` into a layer, if its plan wants that. The URL `/lib/dom.js` is then a public contract.

## 1.7 Closing loop
1. Per unit: code, `npm run check:dev`, tests of the layer, `git add -N .`. The guardians read `git diff HEAD`; the session saves `<scratchpad>/<unit>-state-r<n>.patch`. **No commit, WIP included, before every guardian of the unit is CLEAN.**
2. Round 1: `clean-architecture-guardian-lite`, `conformity-guardian` (no feature lens), `reliability-guardian`, `test-guardian`. Next rounds: those not CLEAN plus `test-guardian`. No cap.
3. One Notion row per guardian run. Remaining Suggestions become Debt tickets.
4. End of the back-end side, then of the front-end side: squash, e2e tests, `feature-guardian-lite` + `conformity-guardian`.
5. F2 and S1 are design work and product text: also run the shipped `design-guardian` on the example (home, settings, button, app-shell).
6. Arnold's manual test, docs, pull request into `release/0.2.0`, `gh pr merge <n> --squash --auto`. No Claude attribution (Arnold's rule).

---

# 2. IMPLEMENTATION GUIDE

Read first: `docs/CONFORMITY-RULES.md`, ADR-0002 with its amendments, sections 1.5 and 5 of the DT-42c plan.

## 2.1 42d-1, U0: fixture and example texts
1. Copy the tracked files of `content/` to `tests/fixtures/designs/example-js/`, unchanged. They already pass the L1 format rules.
2. In `design-fixture.mjs`: `EXAMPLE` = the fixture; new `TYPED_EXAMPLE` = `content/`. `makeDesignCopy()` keeps its signature.
3. `cloned-layout.test.mjs`: put the fixture in the clone's `content/`. Add one case with the typed example: `check` exits 1 with `TypeScript is not installed`.
4. Run the built `migrate` with `DEZAIGN_CONTENT` = the repository's `content/`. Without the variable it would work on `design/`. Expected: `keys.ts`, `en.ts`, `fr.ts`, no JSON left.
5. `tests/e2e/setup.test.mjs`: the `init` lists get the typed files; `--empty` gives empty typed files, not `{}`. The `adopt` test keeps the fixture.

## 2.2 42d-1, back-end

**`core/check-texts.mts`**, in `textProblems`: collect the spaces whose format is `json` and that have texts (`hasTexts`), in the order of `spaces`. If there is at least one, add **one** warning, before the "not used" ones:
`i18n/, client/i18n/: texts in JSON, still read; the migrate command converts them to typed texts`
- Folders are written as in the other messages (`${dirOf(space.id)}i18n/`).
- The message names the command, not an npm script (CR-77).
- A space with no text file gives nothing.

**`core/setup.mts`** (Q3): `typescriptProjectLine(dir)`:
`This project has a tsconfig.json: add "<dir>" to its "exclude", or its own type check reads the design (which has its own tsconfig.json).`
`finishLines` receives it as an optional argument, before "Nothing was committed".

**`app/setup/use-cases.mts`** (Q3): in `finish`, `exists(project, 'tsconfig.json')` decides. It applies to `init` and `adopt`. Never read or write that file.

## 2.3 42d-1, F1: `toolkit/lib/dom.ts` and the toast

```ts
/** The element that matches; throws, naming the selector, when there is none or when it is not of `kind`. */
export function element(selector: string, root?: ParentNode): HTMLElement;
export function element<Kind extends Element>(selector: string, root: ParentNode, kind: new () => Kind): Kind;
/** A copy of a node, of the same type; `deep` (default true) copies what it holds. */
export function copy<Kind extends Node>(source: Kind, deep?: boolean): Kind;
```
- `root` defaults to `document`, `kind` to `HTMLElement`; the test is `instanceof`.
- The only `as` is on `cloneNode`, with its reason in a comment (CR-49).
- Nothing runs at import.
- Uses: `element('.row__name', row)`; `element('.field__input', document, HTMLInputElement).value`.

`editor.js`: line 502 gives `i18n/${change.lang}`; correct the comment at line 7. Nothing else in that file.

`docs/ARCHITECTURE.md`: add `/lib/dom.js` to the public URLs, and update the "State" paragraph.

## 2.4 42d-1, F2: the example

- **`button.ts`**: exported `ButtonVariant` (`'primary' | 'ghost' | 'danger'`) and `ButtonAttributes { variant?: ButtonVariant; label: StringKeys; href?: `/pages/${string}/` }`; then `defineComponent<ButtonAttributes>('ds-button', …)`, body unchanged.
- **`app-shell.ts`**: exported `AppShellAttributes { current?: string }`; internal `NavigationEntry { id: string; href: `/pages/${string}/`; label: StringKeys }`; `const NAVIGATION: readonly NavigationEntry[]`. Keep the form `label: 'nav.home'`: `check` reads it.
- **`page.ts`**: `element` and `copy` from `/lib/dom.js`; `const COUNT: CountedKey<StringKeys> = 'home.list.count'`; clone a row found with `element('.home__item')`. Keep the three opening comments and the `whenDefined` wait.
- Type imports: `import type { StringKeys } from '../../i18n/keys.js'`; `import type { CountedKey } from '/lib/component.js'`.
- HTML unchanged: pages still load `page.js`. Delete the three `.js` files; `components/index.js` stays (D4).
- **Docs of the example**: `app-shell.md` line 17, `home/page.md` lines 24 and 28. `button.md`: the attribute table names the same values as the type.
- **`content/tsconfig.json`** (Q2), strict JSON, no comment:

```json
{
  "compilerOptions": {
    "target": "es2026", "module": "esnext", "moduleResolution": "bundler", "moduleDetection": "force",
    "lib": ["es2026", "dom", "dom.iterable"], "types": [],
    "strict": true, "noEmit": true, "allowJs": true, "checkJs": false, "skipLibCheck": true,
    "isolatedModules": true, "verbatimModuleSyntax": true, "erasableSyntaxOnly": true,
    "paths": {
      "/lib/*": ["../node_modules/dezaign-toolkit/toolkit/lib/*", "./node_modules/dezaign-toolkit/toolkit/lib/*", "../toolkit/lib/*"],
      "/*": ["./ui/*"]
    }
  },
  "include": ["ui"]
}
```
`dezaign check` ignores it (already tested). It is for editors only: it accepts an import with no extension, which `check` refuses.

**Pass criteria** (parent plan): same markup and styles; types only for attributes, variants and sample data; no `as`, `!` or declared generic in a page script; not longer, apart from the contract types.

## 2.5 42d-2: skills, agent, READMEs

**Must be said, once, in `design-toolkit/references/structure.md`** (new section "Scripts: TypeScript"), the other files pointing to it:
1. `x.ts` is served as `x.js`, compiled at each load; nothing compiled is written. HTML and imports name `.js`.
2. A type is imported with `import type`.
3. No `enum`, `namespace` or parameter property.
4. If both `x.js` and `x.ts` exist, the `.js` is served.
5. A syntax error shows in a panel in the page; a type error only in `check`, which fails.
6. Types describe attributes, variants and sample data. No `as` or `!`: use `/lib/dom.js`.
7. The design's `tsconfig.json` is for the editor. A project with its own `tsconfig.json` excludes the design folder. A migrated design copies the file from the skill.
8. An existing JavaScript design keeps working (Q4).

**Places to edit**

| File | What |
|---|---|
| `design-toolkit/SKILL.md` | description (line 3), 16 and 24 (`tsconfig.json`), 44 to 47 (tree), 81, 83 and 84 (typed is the normal form, JSON still read), 91 (`page.ts`), 226 |
| `references/structure.md` | component table (`<id>.ts`), "Adding a component", page script, texts (typed first), runtime table (`dom.js`) |
| `design-prototyping/SKILL.md` | "a text is one key in a JSON file"; lines 55 and 153 (`i18n/<lang>.ts`, or `.json`); `page.js`; "never import `components/*.js`" also for `.ts` |
| `references/implementing.md` | texts line; the exported attributes type is the component's contract; never import the design's TypeScript into the application |
| `references/design-review.md` | component `.ts`; new check: the type, the `.md` table and the demo name the same variants; points 2, 3 and 6 above |
| `design-guardian.md` | one line: `npm run check` also reports type errors, a red check is Blocking |
| `README.md` line 7 and the requirements, same lines of the 7 translations, `package.json` `description` | "HTML, CSS and TypeScript (or JavaScript)". "No build" stays true: say the local server compiles |

Keep the existing wording elsewhere. Do not touch the model table.

## 2.6 42d-3: the toolkit's texts

- **T1**, `scripts/dev/lib/build.mjs` (pure): `dictionaryJsonPath(path)`: `toolkit/lib/i18n/<lang>.js` gives `toolkit/lib/i18n/<lang>.json`; null for `keys.js` and anything else. `build.mjs`: after compiling, import each compiled dictionary from the temporary folder (`pathToFileURL`), write `JSON.stringify(dictionary, null, 2) + '\n'`, and leave its `.js` and `.d.ts` out of the wanted files. `build()` becomes async; keep `process.exitCode` (CR-35).
- **T2**: a throw-away script makes `keys.ts` and the 8 `<lang>.ts` with `keysFile` and `textsFile` of `core/text-files`, in the current order. Delete the 8 JSON sources. `toolkit-i18n.js` does not change, except its header comment, which named the JSON as the source (review round 1).
- **Proof**: each `dist/toolkit/lib/i18n/<lang>.json` is byte-identical to the file at the base commit. Put the result in the pull request.
- Also: line 107 of the `design-toolkit` skill (where the toolkit's texts live), `docs/ARCHITECTURE.md`, ADR-0002 amendment (the build generates JSON).

## 2.7 Anticipated problems

| # | Problem | Solution | Check |
|---|---|---|---|
| P1 | Characterization tests silently stop testing JavaScript and JSON | D1, before any conversion | existing e2e files unchanged except the listed lines |
| P2 | The new warning changes many expected outputs | one constant per test file; list each changed line in the pull request (approved, DT-42c Q2) | review |
| P3 | The local L1 checks `design/`, not the example | new e2e test on a copy of `content/` | `example-design.test.mjs` |
| P4 | The example looks or behaves differently | compare the rendered page of both versions | browser test |
| P5 | A user's design already has `ui/lib/dom.js`: the toolkit's now answers first | say it in the release note | pull request |
| P6 | `migrate` run on the wrong folder | always set `DEZAIGN_CONTENT` | `git status` |
| P7 | A missing key in the toolkit no longer fails a test but the build | wanted; prove it | tooling test |
| P8 | Windows: temporary folder removed after an `import()` from it | the existing `rmSync` already retries | build run twice |

## 2.8 Tests
- **core** (`npm run test:core`): the warning for the shared space only, for two spaces with different answers (CR-78), for typed only, and for none; the `init` line. For 42d-3, placeholders equal in the 8 languages.
- **app** (`npm run test:app`): `init` and `adopt` with and without a root `tsconfig.json`; that file is never written.
- **details** (`npm run test:details`): `dom.js` with a fake that answers by the selector received (CR-81): found, not found, wrong kind, inside a root, shallow and deep copy. Real checker: `element` gives `HTMLElement`, `HTMLInputElement` with its kind, `copy` keeps the type.
- **e2e**, new `example-design.test.mjs`:
  - `check` on a copy of `content/` is OK, with no type error.
  - A browser compares `document.body.innerHTML` at `?shot=1`, once `html[data-ready]` is set, between fixture and example: home (both states), settings, both demos, both languages. Then "Add" gives 4 rows and the count follows.
  - A text saved in Edit mode writes `fr.ts`; the toast says `i18n/fr`.
  - The shipped `tsconfig.json` passes `tsc` in the three layouts.
- **skills** (CR-79): each `ts` block of the new section is a whole file, extracted and given to the real type checker.
- **tooling**: a missing key and an extra key fail the build; `dist/` holds the JSON and `keys.*`, not `<lang>.js`.
- Add `dist/toolkit/lib/dom.js` to `tests/coverage-scope.json`.

Mutation-sensitive spots: `instanceof` branch, default `deep`, `hasTexts` condition.

## 2.9 Attention points per guardian
- **Clean architecture**: `dom.ts` is in no layer and imports nothing; the use case decides nothing about wording (CR-22).
- **Conformity**: CR-18, 38, 40, 41, 42, 49, 50, 51, 77, 79, 90.
- **Reliability**: async build failure leaves `dist/` untouched; nothing left in the temporary folder.
- **Test**: P1 and P2; every changed expectation is listed.
- **Feature**: a 0.1.x design differs only by the warning.

## 2.10 Out of scope
- DT-19b (section 1.6).
- Converting `design/` (the toolkit's own interface): its source is `dezaign-toolkit-designing`, so propose a ticket there.
- `migrate` converting JavaScript scripts; `components/index.ts`; automatic refresh; DT-72.
- Discovered work goes to the plan's "Discoveries", then to a ticket.

## 2.11 Done
L1 and coverage green locally and in CI, guardians CLEAN, docs updated (ARCHITECTURE, ADR-0002, CONFORMITY-RULES), Notion copies refreshed, pull request merged.

**Arnold's manual check**
- *42d-1*: `init` in an empty folder, open home, click "Add", switch to French, edit a text and undo, break `button.ts` and see the panel, then run `check`. Open `page.ts` in the editor: no red underline.
- *42d-2*: read the French README and the new skill section.
- *42d-3*: open the board in French and Japanese.

---

# 3. QUESTIONS FOR ARNOLD (to `decision-proxy` first)

**Q1. Split DT-42d into three tickets?** It covers the example design, the instructions shipped to agents, and the toolkit's own 8 languages. They need different reviews, and the third adds about 5,000 generated lines.
- (a) Three tickets and pull requests: short, focused reviews; two more tickets to follow.
- (b) One ticket: a single line in the Kanban, but the hand-written changes disappear among the generated ones.
- **Recommended: (a).**

**Q2. Ship a `tsconfig.json` in every new design?** (left open by DT-42c Q6) Without it `check` works, but a code editor underlines every `/lib/…` import in red. One fixed file worked in the three installation layouts I tried.
- (a) In the example, so every `init` gets it. A migrated design copies it from the skill. One more file in the design; nothing changes in the install commands.
- (b) (a), and `migrate` also creates it: covers existing designs, but adds back-end work and writes a file nobody asked for.
- (c) None: no extra file, but false errors in the editor.
- **Recommended: (a).**

**Q3. What do we do when the user's project is itself in TypeScript?** Its `tsconfig.json` often covers the whole repository, so it will also read `design/` and report errors: I got 7 with the example. Their own type check, perhaps their build, would fail after `init`. The fix is one word in their `exclude`.
- (a) `init` and `adopt` print a line saying to add it, and the skill says it too. Nothing of theirs is changed, but someone must do it.
- (b) `init` edits their `tsconfig.json`: automatic, but the file may hold comments or inherit from another, so we could damage it.
- (c) Documentation only: no code, but many will find out through a broken build.
- **Recommended: (a).**

**Q4. In an existing JavaScript design, what does the skill tell the agent to write?** Both languages work side by side.
- (a) New scripts in TypeScript; an existing `.js` stays until the owner asks to convert it, or it is rewritten. The design moves gradually and is mixed for a while.
- (b) Stay in JavaScript until the owner decides to convert all: uniform, but new components get no checked contract.
- (c) Convert everything at the first session: uniform and typed, but a large change nobody asked for.
- **Recommended: (a).**
