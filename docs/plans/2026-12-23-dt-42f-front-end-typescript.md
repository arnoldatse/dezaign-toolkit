# Zero hand-written JavaScript (DT-42f), then the whole clean architecture (DT-19b): plan and guide

**In short**
- **Phase 1:** convert the 26 front-end files in place. 5 pull requests, 3 of them in parallel. No clean-architecture move is mixed in.
- **Phase 2:** finish the back-end leftovers, then the front-end refactor. Characterization tests come first.
- **Phase 3:** bugs and features, only after that.
- Questions are at the end. Only Q1 (the separate `design/` repository) is really Arnold's.

**What I checked.** I tried this on scratch copies, now deleted. `git status` in the main checkout is clean before and after.

| Check | Result |
|---|---|
| 26 files renamed to `.ts`, compiled with the build options, compared with the old `.js` through the same compiler | **0 of 26 outputs differ** |
| `/lib/x.js` imports, with one `paths` line in `tsconfig.build.json` | All resolve, no import line changes |
| Strict errors to fix | **1,705**, all in the 26 files. Real work is larger: `response.json()` is `any` and raises no error |
| Imports still unresolved | 1: `/components/index.js` in `runtime.ts` (a design's file) |
| `content/ui/components/index.js` renamed to `.ts` | Build and design check pass. In the full suite 2 tests fail, seemingly on that literal file name (I read the test names, not the failure output) |

**Why it was still open:** DT-42 made the front-end wait for DT-19b, and DT-19b waited for Arnold's go. This plan removes that dependency.

---

# 1. PLAN

**Plan file:** `docs/plans/2026-12-23-dt-42f-front-end-typescript.md`
**Tickets:**
- DT-42 (parent, stays En développement).
- New sub-ticket "DT-42f — TypeScript : front-end et derniers fichiers JS".
- DT-19 waits for phase 2.

**Before starting:** two worktrees exist under `.claude/worktrees/`. `agent-a28dd9fc55480dd0c` (`fix/deliver-ignored-files`) has uncommitted changes. Pause it as it is: do not delete it, do not merge it.

## 1.1 All remaining hand-written JavaScript

| Where | Files | Lines | Decision |
|---|---|---|---|
| `toolkit/` screens and `toolkit/lib` | 26 | ~5,920 | Convert: U1 to U4 |
| `content/ui/components/index.js` | 1 | 4 | Convert: U0 |
| JavaScript the toolkit writes (`init --empty`, new space) | n/a | n/a | U0, Q2 |
| `.dev-agents/hooks/*.mjs` (git-ignored) | 5 | 186 | Convert last: U5, Q3 |
| `tests/tooling/agent-tier.test.mjs` (git-ignored) | 1 | ~110 | Convert with the hooks: U5 |
| `scripts/`, `bin/`, `toolkit/tools/`, config, other tests | 0 | 0 | Already done |
| `tests/fixtures/designs/example-js/**` | 4 | 60 | **Stays `.js`**: test data proving that 0.1.x JavaScript designs still work. Converting it removes that proof |
| `design/ui/**` (git-ignored, repository `dezaign-toolkit-designing`) | ~59 | ~12,500 | **Not in this repository**: Q1 |

Compiled `.js` in `dist/` and in the npm package stays: browsers cannot run TypeScript.

## 1.2 Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Convert in place first, DT-19b after | Arnold's order. The unchanged output is a strong proof that moving code at the same time would destroy |
| D2 | Rename and types only: no function moved, renamed, split or fixed | CR-38 |
| D3 | `"paths": { "/lib/*": ["./toolkit/lib/*"] }` in `tsconfig.build.json`; specifiers stay `/lib/x.js` | Tested. Served URLs, HTML and import lines unchanged |
| D4 | No `allowJs`: units go bottom-up | An unconverted import would silently be `any` |
| D5 | `toolkit/lib/component.d.ts` is deleted; its two types move into `component.ts` | The build generates the declaration |
| D6 | Contract types come by `import type` from `toolkit/tools/app/**` or `toolkit/tools/core/**`, never `tools/details`, directly in the file that calls the route | These files are in no layer, so L1 accepts it. **Temporary exception to amendment A13**; phase 2 moves them into the HTTP adapters (Q4) |
| D7 | The comparison tool is not committed | It would need its own review and removal. It runs from the scratchpad |
| D8 | A defect already in the old code becomes a ticket, never a fix here | Phase 3. It also keeps rounds short |

## 1.3 Units

Each unit = L1, tests, four-guardian loop until clean, one commit, one pull request into `release/0.2.0`. No commit before the guardians are clean.

| Unit | Branch | Files | Lines | Errors |
|---|---|---|---|---|
| **U0** leftovers | `refactor/DT-42f-0-typed-registry` | `content/ui/components/index.ts`, registry default (Q2), tests, shipped skill | small | n/a |
| **U1** foundations | `refactor/DT-42f-1-lib-foundations` | `toolkit-i18n`, `ui`, `ui-host`, `toolbar-shortcuts`, `tokens`, `anchor`, `component`, `interact`, `markdown-dom`, `folders`, `shell`; tsconfig and `types/` | 1,234 | ~308 |
| **U2** page modes | `refactor/DT-42f-2-page-modes` | `toolbar`, `editor`, `measure`, `lib/comments`, `runtime`, `spec/spec` | 1,756 | ~481 |
| **U3** documents and canvases | `refactor/DT-42f-3-documents-canvases` | `documents-panel`, `documents/documents`, `architecture`, `wireframes` | 1,984 | ~602 |
| **U4** board and screens | `refactor/DT-42f-4-screens` | `board`, `frame`, `themes`, `comments/comments`, `preferences` | 948 | ~314 |
| **U5** hooks and closing | no branch for the ignored files; the runner and doc changes go in the last PR of U2 to U4 | hooks, `agent-tier` test, end-of-side review | ~300 | n/a |

**Order**
1. U0 and U1 in parallel (no shared file).
2. U2, U3 and U4 in three parallel worktrees, from the merged U1. They import U1 and shared core only, never each other.
3. U5 last.

`toolbar`, `editor`, `measure` and `lib/comments` import each other dynamically, so they stay in one unit. U3 is the largest: if its first round is too long, split `documents-panel` + `documents` from the two canvases.

**Closing loop**
- Before the last merge: one end-of-side review (`feature-guardian-lite` + `conformity-guardian`) on the diff since `3cb9c13`, limited to phase 1 files.
- Then a browser smoke test by the session (Q5).
- DT-42 moves to Terminé only when the command of section 2.8 prints the four fixtures and nothing else.

---

# 2. IMPLEMENTATION GUIDE (phase 1)

## 2.1 Context
The build already turns any `.ts` under `toolkit/` into `.js` + `.d.ts` at the same place in `dist/`. No build script, package list, server route or HTML file changes. The package gains one `.d.ts` per module.

## 2.2 Every file, in this order
1. `git mv x.js x.ts`, then `git add -N`. Keep code order and formatting.
2. Type exported functions, then module state, then inner functions.
3. Run `npm run build`, then the comparison (2.5).
4. Update what names the file by its old source path (CR-51, list in 2.6).

## 2.3 U0
- Rename the example's `index.js` to `index.ts`; fix its comment and the 2 literal tests (`example-design.test.mts`, `setup.test.mts`).
- Q2, if accepted:
  - `init --empty` writes `UI_LAYOUT.componentsIndexTyped` (`app/setup/use-cases.mts:261`) and `EMPTY_COMPONENTS_CSS` names `index.ts`.
  - A new space gets `index.ts` when the shared registry is `index.ts`, else `index.js`. The read order (`index.js` first) is unchanged.
  - Update the literals in `tests/app/spaces.test.mts` (~429), `setup.test.mts` and `tests/e2e/setup.test.mts`.
- Correct the sentence "`components/index.js` stays JavaScript" in `structure.md:213`, and `structure.md:154`, `SKILL.md:46` and `83`, `design-prototyping/SKILL.md:67`, `design-review.md:80`.
- This is back-end code: `core`, then `app`, each with its review if both are touched.

## 2.4 U1
**Configuration**
- `tsconfig.build.json`: the `paths` of D3.
- `tsconfig.dev.json`: `"paths": { "/lib/*": ["./dist/toolkit/lib/*"] }`, then delete `tests/types/browser-modules.d.ts`. With untyped files this left exactly 2 errors, both in `inherited-names.test.mts` (lines 110 and 119); typing `defineComponent` and `badge` should clear them.
- `types/browser-modules.d.ts`: remove the `/lib/anchor.js*` pattern; add `declare module '/components/index.js*' {}` (CR-52); in `Window`, keep `designMeasure` and add `designPending?: Promise<unknown>[]`.

**Signatures to fix once, because U2 to U4 use them**
- `tt(key: string, args?: Record<string, unknown>): string`. Keys are often built (`` `status.${x}` ``): do not type them by `StringKeys` here.
- `ICONS: Record<string, string>`; `icon(name: string, size?: string)`; `esc(text: unknown): string`.
- `interface ButtonOptions { label: string; icon?: string; variant?: string; size?: string; iconOnly?: boolean; shortcut?: string; attrs?: string; href?: string }`. Exported option interfaces also for dialogs, `toast` and `segmented`.
- `badge(text: unknown, tone?: string, dot?: boolean)`; `TONE: { readonly constructor?: string; readonly [status: string]: string | undefined }`.
- `confirmDialog(…): Promise<boolean>`; `promptDialog(…): Promise<string | null>`. Check both against the code.
- `type PanelSide = 'left' | 'right'`; `openPanel<Panel extends HTMLElement>(side, element: Panel): Panel`.
- `anchorOf(element: Element): Anchor`; `elementOf(comment: { anchor: Pick<Anchor, 'selector' | 'i18n'> }): Element | null`. `Anchor` comes from `tools/core/comments.mjs`.
- `defineComponent` and `CountedKey`: copy the exact types of `component.d.ts`. Its test in `type-checker.test.mts` must pass unchanged.
- `shell.ts`: `config: DesignConfig`, `comments: Comment[]`, `described: DescribedSpace[]`; export `interface DesignItem` (kind, id, title, status, folder, space, path) and `interface SpecItem`.
- `folders.ts`: a generic `folderTreeHtml<Item>`. `Item` is used by `items`, `folderOf`, `idOf` and `row`, so CR-50 holds.

## 2.5 Behaviour proof (every unit)
- Take `git show 7bed0bb^:scripts/dev/compare-emit.mts` into the scratchpad.
- It imports `javaScriptPath`, which no longer exists: define it locally (`.mts` to `.mjs`, `.ts` to `.js`). Point its imports at the repository; it takes the worktree as its second argument.
- Base: `3cb9c13` for U1; the unit's branch point for the others.
- **Expected: 0 differ.** Allowed, listed in the report: parentheses left by a removed cast. Anything else is a defect.
- Give its output to the guardians with this scope: "the JavaScript that runs is identical; review types, comments, configuration and documents; a defect of the old code goes to a Debt list, not to a finding".

## 2.6 Anticipated problems

| Problem | Solution | Check |
|---|---|---|
| `querySelector` may be null | `!` where the old code assumed the element. Never `?.`, a guard, or `element()` of `lib/dom` | comparison |
| The `$` helpers | Return `HTMLElement \| null` where one call tests null, else `!` inside `$`. No type parameter on the return alone (CR-50) | review |
| `event.target` | `event.target as Element` once per handler; `HTMLInputElement` where `.value` is read | review |
| `response.json()` is `any` and silent | Annotate each result where parsed, from the table "The contract types" of `docs/ARCHITECTURE.md`. `/__shapes` is `ListedShape[]` | `grep -n "json()"`: every result has a type |
| `diagram`, `wireframe`, `selected` start at null | `let diagram: Diagram \| null = null`; narrow or `!`, no new branch | comparison |
| Values from `localStorage` or the URL | Type as unchecked (`string \| null`), never as the checked union (CR-46) | review |
| `row.hidden ? 0 : 1`, numbers put in attributes | Keep the expression; correct the type | comparison |
| Dynamic imports in `runtime.ts` | The computed one stays computed; the literal one uses the ambient pattern | build |
| Named imports of types | `import type`, never `import { type X }` | review |
| Old file names in documents (CR-51) | `CONFORMITY-RULES.md:385, 388, 556`; ADR-0002 lines 59 and 70; `tools/app/anchors/ports.mts:14, 16`; `tools/core/comments.mts:16`; `app/styles` and `app/texts` use-case headers. Keep `/lib/x.js` where it means the served URL | `git grep` |
| Two parallel units edit `CONFORMITY-RULES.md` | Each edits only the lines naming its own files; rebase before merging | git |

## 2.7 Tests
- The unchanged suite is the first proof, the comparison the second. No new test for a pure rename.
- Per unit: `npm run check:dev` and `npm run test:e2e`, with a browser present. The browser tests must not be skipped.
- Existing browser tests cover the themes screen, document drop and escape, inherited names, the example design and screenshots. **The board, canvases, folders and Edit mode have little or none**: acceptable here because the output is identical, not in phase 2.

## 2.8 U5
- Convert the 5 hook files and the `agent-tier` test to `.mts`. Node 26 runs them directly.
- Update every place that names them: `.claude/settings.json`, the agent headers and bodies in `.dev-agents/agents/`, `guardian-protocol/SKILL.md:21`, `AGENTS.md`, `.gitignore:23`, and the Notion copies.
- Do it when no agent runs, then **open a new session and prove the hook still refuses** a strong agent on the wrong model. A wrong path would silently stop the protection.
- `.claude/settings.json` is a permission-related file: the edit needs Arnold's own approval.
- Remove `.test.mjs` from the test runner (`scripts/dev/lib/files.mts`, its test, and the sentences in ADR-0002 and `AGENTS.md`).
- The hooks are git-ignored: give the guardians the file list and a saved copy of the old files, since `git diff` shows nothing.
- Final proof: `git ls-files | grep -E '\.(js|mjs|cjs|jsx)$'` prints only the four fixtures, and `.dev-agents/` has none.

## 2.9 Attention points for the guardians
- **Conformity:** CR-38, 39, 40, 46, 49, 50, 51, 52; D6 is a stated exception.
- **Clean architecture:** no layer is expected yet.
- **Reliability:** comparison at 0; no `any` left on data from the server.
- **Test:** no expectation weakened; no browser test skipped.

## 2.10 Out of scope
Any move to `lib/app` or `lib/details`, any split, any bug fix, typed `tt` keys, CSS.

---

# 3. PHASE 2: clean architecture, to the end

Units only. `planner` writes the detailed guide of each ticket on the code phase 1 leaves.

**Target**
- `lib/core`: pure rules.
- `lib/app/<feature>/`: ports, models and screen state with no DOM.
- `lib/details/http/`: one adapter per route group, the only place that imports contract types.
- `lib/details/storage/` and `lib/details/dom/`.
- Files at today's addresses become thin entry points or façades, so no URL changes (CR-45).
- Layered files import by relative paths, so Node can test them.

| Step | Content |
|---|---|
| **P0** safety net | Browser characterization tests of today's screens: board, shell and spaces, folders, frame, preferences, comments, documents, both canvases, toolbar, Edit, Measure, Comment. May be written in its own worktree during phase 1 if it slows nothing: it touches only `tests/e2e/` |
| **P1** back-end rest (DT-40) | `core`: user-facing wording out, keyed. `app`: repeated and unbounded reads. `details`: wording, failure diagnosis. Tooling: `process.getBuiltinModule` seen by the layer check. I did not check which points are still open: do it first |
| **P2** front-end foundation | A13 in `layers.mts`, its tests, ADR-0001 and ARCHITECTURE. `core`: one `slug` (today written five times: `folders.ts`, `shell.ts`, `themes.ts`, `architecture.ts`, `wireframes.ts`), folders, tree. `app`: design session, preferences. `details`: HTTP client, storage, then `ui`, `shell`, `folders` |
| **P3** DT-19b-1 | board, frame, preferences, runtime, toolbar, Edit, Measure, Comment |
| **P4** DT-19b-2 | wireframes and architecture: shared grid, history, selection and gesture rules in `core`/`app` |
| **P5** DT-19b-3 | documents, comments, themes, spec |

- Order: P0, P1, P2, then P3 to P5 in parallel worktrees.
- Each ticket goes `core`, `app`, `details` without DOM, `details` with DOM: one reviewed commit per layer, squashed at the end.
- Each layer adds its files to `tests/coverage-scope.json` (90 %).
- **Done when** every module of `toolkit/lib` and every screen script is in a layer or is a thin entry point, D6 is gone, and DT-19 and DT-40 are Terminé.

Phase 3 (bugs, features, the paused branches) starts only then.

---

# 4. QUESTIONS

**Q1, for Arnold (ask later; blocks nothing). The interface's design repository.** `design/` holds about 59 JavaScript files, but its source is another repository, and it runs on the published toolkit 0.1.1, which cannot compile TypeScript.
*Recommendation:* a separate ticket there, once 0.2.0 is published. *Trade-off:* that repository keeps JavaScript until then. Doing it now means running it on an unpublished build.

**Q2, decision proxy. What the toolkit writes in users' designs.** `init --empty` and a new space create an `index.js`.
*Recommendation:* `index.ts` for a new empty design, and for a new space of a design whose shared registry is TypeScript; JavaScript designs keep `index.js`. *Trade-off:* a small behaviour change, reversing decision D4 of the DT-42d plan.

**Q3, decision proxy. The generic hooks.** They are copies of files shared by all Arnold's projects through Notion.
*Recommendation:* convert here and in Notion together. *Trade-off:* a project on an older Node that does not run `.mts` directly must keep the old copy. Converting only here would make the copies diverge.

**Q4, decision proxy. Exception to its own decision A13.** A13 allows contract types only from the HTTP adapter folder, which does not exist yet.
*Recommendation:* accept D6 until P2. *Trade-off:* a temporary exception. Refusing it means duplicating the types, or creating the folder now and mixing the two phases.

**Q5, decision proxy, or Arnold if it keeps manual tests for him.** Is a manual test needed for phase 1?
*Recommendation:* no. The session does a browser smoke test, as for DT-19a, and Arnold tests at the end of each phase 2 front-end ticket. *Trade-off:* he sees nothing himself in phase 1, but the code that runs is proven identical.
