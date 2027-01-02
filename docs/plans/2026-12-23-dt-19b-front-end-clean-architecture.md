# Plan DT-19b: clean architecture of the whole front-end

Revision 2 (2026-12-23), after round 1 of the three plan reviews. Nothing was built or run: everything here comes from reading the code. Sizes are estimates.

**Summary**
- Seven tickets: P0 (safety net), P2 (foundation), then P3 to P6 in four parallel worktrees, then P7 (closing). There is no P1.
- **P0 starts after DT-42f U5 is merged.**
- No step changes a screen, so **Arnold has no manual test to do**.
- **No technical-debt ticket is touched before DT-19 is closed** (Arnold, 2026-12-23).

---

# 1. PLAN

**Plan file:** `docs/plans/2026-12-23-dt-19b-front-end-clean-architecture.md`

**Goal.** Every module of `toolkit/lib/` and every screen script is either in a layer (`lib/core`, `lib/app`, `lib/details`) or is a thin entry point or façade on a closed list that L1 enforces. DT-19 closes.

**Scope on debts.** DT-38, DT-40, DT-88 and every other debt ticket stay as they are. DT-136 too: the architecture needs one slug, one `Position` and one comment repository (CR-21: a rule is written once), so those shared modules are made here, but **the ticket is neither moved nor closed**. Arnold decides what is left of it.

## 1.1 Tickets, branches, order

The session creates the sub-tickets under DT-19, which stays En développement. Each branch starts from an up-to-date `release/0.2.0`.

| Step | Ticket | Branch |
|---|---|---|
| **P0** | DT-19b-0: browser characterization tests | `test/DT-19b-0-browser-characterization` |
| **P2** | DT-19b-1: front-end foundation | `refactor/DT-19b-1-foundation` |
| **P3** | DT-19b-2: board, frame, preferences, spec | `refactor/DT-19b-2-board-frame` |
| **P4** | DT-19b-3: runtime, toolbar, Edit, Measure, Comment | `refactor/DT-19b-3-page-modes` |
| **P5** | DT-19b-4: wireframes and architecture | `refactor/DT-19b-4-canvases` |
| **P6** | DT-19b-5: documents, comments screen, themes | `refactor/DT-19b-5-documents-themes` |
| **P7** | DT-19b-6: closing (DT-19 closes with it) | `refactor/DT-19b-6-closing` |

**What runs in parallel**
- **P0**: after DT-42f U5 is merged. Its test files are independent, so several development agents can write them at once.
- **P2**: alone, after P0 is merged.
- **P3, P4, P5, P6**: four worktrees, from the merged P2. They import P2 only, never each other. One exception, the documents panel (section 2.8).
- **P7**: alone, after the four merges.
- **Inside a refactoring ticket**: never. One layer after the other.

**Shared files, each with one owner**

| File | Owner |
|---|---|
| `tests/coverage-scope.json` | P2 (globs), nobody after |
| `details/storage/*` and their ports, every key | P2 |
| `toolbar-shortcuts.ts` (used by preferences and the toolbar) | P2 |
| ADR-0001 amendment, conventions skill, ARCHITECTURE text | P2. P3 to P6 edit only their own state row |
| Numbers of new CRs | the session that merges, at merge time |

**Paused worktree** `.claude/worktrees/agent-a28dd9fc55480dd0c` (DT-121): do not delete it, do not merge it.

## 1.1b Where this stands (2027-01-01)

- Done and merged: DT-19b-0 (PR #46), DT-145 (PR #47), DT-19b-1 (PR #48), DT-19b-2 (PR #49), DT-19b-3 (PR #50), DT-19b-4 (PR #51), DT-19b-5 (PR #52).
- DT-19b-5, branch `refactor/DT-19b-5-documents-themes`: the core (with `embed-filter.ts`), app (with `app/shared/refusal.ts`) and details layers are committed and reviewed. Reviewed at the end of the side.
- DT-19b-6, branch `refactor/DT-19b-6-closing`: P7 as built (section 2.11), reviewed.
- To refresh at the close: the Notion copies of `docs/CONFORMITY-RULES.md` (up to CR-152, CR-128 and CR-129 changed), of `docs/ARCHITECTURE.md`, of ADR-0001 and of the conventions skill, and the skill file itself (`embed-filter`, `refusal.ts`, the new ports, the exception of `ThemesViewModel`).

## 1.2 Decisions

| # | Decision | Reason, and what was set aside |
|---|---|---|
| D1 | Behaviour, DOM, classes, texts, requests, storage keys and their order stay the same | Arnold's order, CR-20 |
| D2 | An old defect is **pinned** by a named test (section 2.3), never fixed here | Phase 3 comes after. The launch prompts say so, or CR-120 is raised in every unit |
| D3 | A `ViewModel` per screen or mode, use cases as classes with one `execute`, repository ports, all without DOM | `clean-architecture-frontend`, ADR-0001 D5 |
| D4 | No abort-and-replace, no double-submission guard, no new error message, although the skill asks for them | They change behaviour. One Debt ticket for phase 3 |
| D5 | Views stay HTML strings and event delegation, in `lib/details/screens/` | No framework (ADR-0001) |
| D6 | A ViewModel says **which parts to redraw** through a `Signal`, instead of the skill's ViewModelService and its performing / successfully / performed cycle | Today each action redraws chosen parts. Redrawing the inspector while typing would lose the caret |
| D7 | The front-end has its own models. Contract types are imported only in `lib/details/http/` | Amendment A13. DT-42f's temporary D6 disappears |
| D8 | Public addresses stay: `runtime`, `component`, `interact`, `dom`, `spaces`, `wireframe`, `diagram`, `markdown` | ADR-0001 D4 |
| D9 | `anchor`, `ui`, `toolkit-i18n`, `board` and **`tokens`** stay too | Used by `playwright.mts`, the e2e tests, `index.html`, and `design/ui/pages/measure-mode/page.js` |
| D10 | Ten addresses are deleted in P7: `measure`, `toolbar`, `editor`, `comments`, `shell`, `ui-host`, `folders`, `documents-panel`, `markdown-dom`, `toolbar-shortcuts` | A search found no import of them outside `toolkit/`. The search is run again before deleting (section 2.11) |
| D11 | Layered files and entry points import by **relative path**, never `/lib/...` | Node must load them for the tests. L1 enforces it from P2-D1 |
| D12 | Computed imports stay in `toolkit/lib/runtime.ts`, an entry point | The layer check refuses them in a layer |
| D13 | Lazy loading stays, with literal paths, at the same moments and under the same conditions (section 2.7) | A static import would add listeners and requests to the screenshots |

## 1.3 Units

One unit is one layer: code, L1, the layer's tests, the guardian loop on the **uncommitted** diff, then one commit. No commit, WIP included, before every guardian of the unit is CLEAN.

| Unit | Content | Size (lines) |
|---|---|---|
| **P0-a** | helper, shared parts, shell, folders, board, frame, preferences, spec, page | ~1,400 |
| **P0-b** | the two canvases | ~1,000 |
| **P0-c** | documents, comments screen, themes | ~900 |
| **P0-d** | toolbar, Edit, Measure, Comment | ~1,000 |
| **P2-C / A / D1 / D2** | foundation: core / app / HTTP and storage / DOM | 450 / 550 / 550 / 900 |
| **P3-C / A / D1 / D2** | board, frame, preferences, spec | 250 / 300 / 40 / 600 |
| **P4-C / A / D1** | runtime and page modes | 450 / 550 / 150 |
| **P4-D2a, P4-D2b** | runtime, interact, toolbar; then Edit, Measure, Comment | 700, 800 |
| **P5-C / A / D1 / D2** | canvases | 350 / 650 / 200 / 900 |
| **P6-C / A / D1** | documents, comments, themes | 350 / 550 / 250 |
| **P6-D2a, P6-D2b** | documents; then comments and themes | 750, 450 |
| **P7** | deletions, closed list in L1, documents | ~250 |

**The layer test of a DOM unit** (every D2, D2a, D2b) is `npm run test:e2e`: green before round 1 and before the commit.

## 1.4 Contract between the sides

The HTTP API is frozen. `tests/e2e/http-api.test.mts` passes **unmodified** in every ticket.

## 1.5 Manual tests

None for Arnold. In each refactoring ticket P0's tests pass unmodified, then the session goes through the screens in the browser.

The proof, in every ticket after P0, prints nothing:
```
git diff --stat --diff-filter=a a1f468c -- "tests/e2e/screen-*.test.mts" tests/e2e/helpers/screens.mts tests/e2e/documents-escape.test.mts tests/e2e/themes-screen.test.mts
```
The base is `a1f468c` (PR #47), not the merge of P0: #47 adapted `screen-frame.test.mts` to the stricter compiler options. `--diff-filter=a` leaves out the added files (each ticket may add its own tests) and keeps a change, a removal or a rename visible; so a file added after P0 is not watched by this command.

**Exception approved by Arnold (2026-12-29)**: `screen-edit.test.mts` gets one wait in the DT-141 test (the CI lost the `e` sent right after Escape, the race of DT-163, older than the refactor). No product code changed; the proof command now prints this one file. Arnold tests it by hand before the merge of #50.

If a P0 test has to change, the interface changed: the session stops, asks `decision-proxy`, and that step then needs Arnold's test.

## 1.6 Closing loop

**Before the code**: the grouped guardians review this plan until CLEAN, then Arnold approves it.

**Each ticket**
1. When its last layer is clean, squash into one commit (`Refs: DT-<n>`).
2. Run the end-to-end tests.
3. End-of-side review on the whole diff: `feature-guardian-lite`, `conformity-guardian` (feature and technical architecture lenses), `test-guardian`. Only here does `test-guardian` run tests.
4. Kanban to En test, then the session's browser pass.
5. Pull request into `release/0.2.0`, merged by the session once CI is green.
6. Fill the time properties, then Terminé.

Every guardian run has its Notion row, completed by the session. Debt tickets to open, not to work on: D4, and the `deliver` warning (section 2.7).

## 1.7 Time tracking

Real figures only (`duration_ms`, `subagent_tokens`, timestamps, durations printed by the tools), written when each step ends. No commit of a unit before its rows. No ticket Terminé before its time properties are filled. Development agents report the duration of each build and test run.

```markdown
## Suivi des temps

### DT-19b-0 (one table per ticket, DT-19b-0 to DT-19b-6)

| Étape | Côté | Couche | Début | Fin | Durée (min) | Tokens | Note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Plan | Front-end | - | 2026-12-23 18:53 | 2026-12-23 19:09 | 9.0 | 670148 | planner, DT-19b entier ; relecture par trois gardiens 19:00-19:14 |
| Dev | Front-end | Details | 2026-12-23 19:14 | 2026-12-23 19:45 | 85.6 | 1319004 | somme de 5 agents en parallèle (outil commun et quatre groupes) |
| Vérification | Front-end | Details | 2026-12-23 19:46 | 2026-12-23 20:29 | 23.3 | 3285017 | 3 tours, 12 passages de gardiens ; somme des durées |
| Correction | Front-end | Details | 2026-12-23 19:50 | 2026-12-23 20:12 | 60.2 | 1397010 | somme de 5 agents ; les derniers correctifs de la session ne sont pas mesurés |
### DT-19b-1

| Étape | Côté | Couche | Début | Fin | Durée (min) | Tokens | Note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Dev | Front-end | Core | 2026-12-23 | 2026-12-23 | 12.1 | 226964 | un agent |
| Vérification | Front-end | Core | 2026-12-23 | 2026-12-23 | - | - | 2 tours, 7 passages ; mesures dans Tours des gardiens |
| Correction | Front-end | Core | 2026-12-23 | 2026-12-23 | 13.3 | 298686 | le même agent |
| Dev | Front-end | App | 2026-12-23 | 2026-12-23 | 16.6 | 292926 | un agent |
| Correction | Front-end | App | 2026-12-23 | 2026-12-23 | 19.2 | 381104 | le même agent, 2 passes ; 3 tours de gardiens |
| Dev | Front-end | Details | 2026-12-23 | 2026-12-23 | 12.7 | 319596 | HTTP et stockage, un agent |
| Correction | Front-end | Details | 2026-12-23 | 2026-12-23 | 11.2 | 361498 | le même agent ; 3 tours de gardiens |
| Dev | Front-end | Details | 2026-12-24 | 2026-12-24 | 24.9 | 302455 | DOM, un agent |
| Correction | Front-end | Details | 2026-12-24 | 2026-12-24 | 34.6 | 355588 | DOM, chargement puis retours ; 2 tours de gardiens |
| Vérification | Front-end | - | 2026-12-24 | 2026-12-24 | 24.2 | 320273 | revue de fin, gardien des tests (2 tours, suite complète incluse) |

### DT-19b-2

| Étape | Côté | Couche | Début | Fin | Durée (min) | Tokens | Note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Dev | Front-end | Core | 2026-12-24 | 2026-12-24 | 20.3 | 173475 | un agent |
| Correction | Front-end | Core | 2026-12-24 | 2026-12-24 | 9.9 | 211555 | le même agent ; 3 tours de gardiens |
| Dev | Front-end | App | 2026-12-24 | 2026-12-24 | 11.3 | 236654 | un agent |
| Correction | Front-end | App | 2026-12-24 | 2026-12-24 | 11.1 | 292158 | le même agent ; 2 tours de gardiens |
| Dev | Front-end | Details | 2026-12-24 | 2026-12-24 | 30.3 | 391958 | deux agents (D1 : un test seul ; D2 : les écrans) |
| Correction | Front-end | Details | 2026-12-24 | 2026-12-24 | 11.5 | 363169 | agent des écrans ; 2 tours de gardiens |
| Vérification | Front-end | - | 2026-12-24 | 2026-12-25 | 18.4 | 301224 | revue de fin, gardien des tests (2 tours, suite complète incluse) |
| Tests | Front-end | - | 2026-12-24 | 2026-12-25 | 10.3 | 402638 | compléments de la revue de fin |

### DT-19b-3

| Étape | Côté | Couche | Début | Fin | Durée (min) | Tokens | Note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Dev | Front-end | Core | 2026-12-29 | 2026-12-29 | 19.2 | 294342 | un agent |
| Correction | Front-end | Core | 2026-12-29 | 2026-12-29 | 9.0 | 347566 | après une pause (le temps du passage interrompu n’est pas mesuré) ; 2 tours de gardiens |
| Dev | Front-end | App | 2026-12-29 | 2026-12-29 | 15.5 | 282669 | un agent |
| Correction | Front-end | App | 2026-12-29 | 2026-12-29 | 11.8 | 364295 | le même agent ; 2 tours de gardiens |
| Dev | Front-end | Details | 2026-12-29 | 2026-12-29 | 9.2 | 190596 | D1, adaptateurs HTTP |
| Correction | Front-end | Details | 2026-12-29 | 2026-12-29 | 10.1 | 216407 | D1 ; 2 tours de gardiens |
| Dev | Front-end | Details | 2026-12-29 | 2026-12-29 | 39.8 | 282916 | D2a, runtime et barre d’outils |
| Correction | Front-end | Details | 2026-12-29 | 2026-12-29 | 16.1 | 346564 | D2a ; 3 tours de gardiens |
| Dev | Front-end | Details | 2026-12-29 | 2026-12-29 | 18.2 | 399790 | D2b, les trois modes ; le temps avant le crash du PC n’est pas mesuré |
| Correction | Front-end | Details | 2026-12-29 | 2026-12-29 | 58.5 | 542018 | D2b ; 3 tours de gardiens |
| Tests | Front-end | Fin de côté | 2026-12-29 | 2026-12-29 | 12.2 | 335463 | DT-19b-3 ; revue de fin, L1 10 min et couverture 1 min |
| Correction | Front-end | Fin de côté | 2026-12-29 | 2026-12-29 | 10.7 | 110715 | DT-19b-3 ; un test fragile, deux documents |

### DT-19b-4

| Étape | Côté | Couche | Début | Fin | Durée (min) | Tokens | Note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Dev | Front-end | Core | 2026-12-29 | 2026-12-29 | 13.5 | 179953 | P5, règles des canevas |
| Correction | Front-end | Core | 2026-12-29 | 2026-12-29 | 12.6 | 226957 | P5 ; 2 tours de gardiens |
| Dev | Front-end | App | 2026-12-29 | 2026-12-29 | 23.2 | 280135 | P5, logique des canevas |
| Correction | Front-end | App | 2026-12-29 | 2026-12-29 | 12.4 | 368303 | P5 ; 2 tours de gardiens |
| Dev | Front-end | Details | 2026-12-30 | 2026-12-30 | 67.2 | 150587 | P5 D2, un agent, exécutions de tests comprises (durée non séparée) ; D1 par la session, non mesuré |
| Vérification | Front-end | Details | 2026-12-30 | 2026-12-30 | - | - | D1 et D2 relus ensemble, 3 tours, 10 passages ; mesures dans Tours des gardiens |
| Correction | Front-end | Details | 2026-12-30 | 2026-12-30 | 70.8 | - | le même agent, tests compris ; les retouches des tours 2 et 3 par la session ne sont pas mesurées |

### DT-19b-5

| Étape | Côté | Couche | Début | Fin | Durée (min) | Tokens | Note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Dev | Front-end | Core | 2026-12-31 | 2026-12-31 | 2.8 | 173790 | P6, règles des documents, commentaires et thèmes |
| Correction | Front-end | Core | 2026-12-31 | 2026-12-31 | 2.2 | 196014 | après le tour 1 des gardiens (4 passages, mesures dans Tours des gardiens) |
| Dev | Front-end | App | 2026-12-31 | 2026-12-31 | 20.7 | 324524 | P6, view models des documents, commentaires et thèmes |
| Correction | Front-end | App | 2026-12-31 | 2026-12-31 | 13.1 | 234847 | après le tour 1 des gardiens (4 passages) |
| Dev | Front-end | Details | 2026-12-31 | 2026-12-31 | 57.4 | 308623 | P6 D1 et D2a, documents ; L1 compris |
| Dev | Front-end | Details | 2026-12-31 | 2026-12-31 | 47.7 | 230980 | P6 D2b, commentaires et thèmes ; L1 compris |
| Correction | Front-end | Details | 2026-12-31 | 2026-12-31 | 87.3 | 251996 | après le tour 1 des gardiens (4 passages) ; L1 compris |
| Vérification | Front-end | Fin de côté | 2027-01-01 | 2027-01-01 | 45.9 | 151877 | revue de fin, tests et couverture ; machine chargée. Les autres mesures sont dans Tours des gardiens |
| Correction | Front-end | Fin de côté | 2027-01-01 | 2027-01-01 | 57.2 | 307247 | filtre de la fenêtre d'insertion et tests manquants ; L1 compris |

```

Étape: Plan, Dev, Vérification, Correction, Tests, Autre. Dates: `AAAA-MM-JJ HH:mm`.

---

# 2. IMPLEMENTATION GUIDE

## 2.1 Target layout

```
toolkit/lib/core/                pure rules and models
toolkit/lib/app/shared/          signal.ts, errors.ts, ports.ts, canvas/
toolkit/lib/app/<feature>/       ports.ts, use-cases.ts, view-model.ts
toolkit/lib/details/http/        one adapter per route group (the only place with contract types)
toolkit/lib/details/storage/     localStorage, sessionStorage
toolkit/lib/details/dom/         ui, ui-host, shell, folders, tokens, anchor, i18n, component, dom
toolkit/lib/details/screens/<s>/ <s>-screen.ts (events, composition), <s>-html.ts (markup)
toolkit/<screen>/<screen>.ts     entry point: a call to startXScreen()
```

A feature folder holds only the files it needs. CSS, `index.html`, `i18n/` and `shapes/` do not move. Classes are built only in `<s>-screen.ts`, `screens/modes/<mode>-mode.ts`, `design-session.ts`, `screens/canvas/canvas-composition.ts` (what the two canvases compose alike), and `dom/tokens.ts` for its public address.

## 2.2 Shared building blocks (P2)

```ts
// app/shared/signal.ts
export class Signal<Value> { on(listener: (value: Value) => void): () => void; emit(value: Value): void }
// app/shared/errors.ts
export class RefusedError extends Error {}      // the server answered an error: message = its exact text
export class UnreachableError extends Error {}  // fetch rejected: message = the original message, cause = the original
// app/shared/ports.ts
export interface Today { today(): string }      // AAAA-MM-JJ, UTC, as toISOString().slice(0, 10)
export interface Notice { key: string; params?: Record<string, unknown>; tone?: 'success' | 'info' | 'danger'; action?: { key: string; run: () => unknown } }
export interface Notifier { say(notice: Notice): void }   // the DOM adapter calls toast(tt(key, params))
```

- `emit` is synchronous, in subscription order (today's drawing is synchronous).
- `UnreachableError` keeps the original message: an unhandled one gives the same page error as today, and the screens that show it show the same text.
- Questions to the user are one small port per feature (for example `confirmLeave(): Promise<boolean>`), implemented by the view with `confirmDialog`. No HTML and no `tt` in app.
- **Who catches what** is in section 2.4. There is no general rule.

## 2.3 P0: characterization tests

### Helper `tests/e2e/helpers/screens.mts`

```ts
export interface DataRequest { method: string; path: string; body: unknown }   // path: with its query
export interface OpenedScreen { page: Page; requests: DataRequest[]; problems: string[] }
export interface ScreenWorld { browser: Browser | null; context: BrowserContext; dir: string; toolkit: Toolkit }
export function useScreens(prepare?: (dir: string) => void): ScreenWorld   // before(), after(), afterEach()
export function openScreen(world: ScreenWorld, path: string, before?: (page: Page) => Promise<void>): Promise<OpenedScreen>
export function prepareDesign(dir: string): void                           // the design below
```

- `requests`: the same-origin **data** requests of the main frame, in order (`/design.json`, `/__…`, `*.json`, `/tokens/*.css` read by script). Modules are left out: their list changes with the refactor. Requests sent together (`Promise.all`) are compared as a set.
- On the spec page, `runtime` and `spec` read at the same time: compare the whole list as a multiset (`/design.json` twice), then prove each chain's order by holding one answer with a route. While the `/tokens/tokens.css` read by script is held, only one `/design.json` has been asked. While the first `/design.json` is held, `/__spaces` has not been asked. "Read by script" means `request.resourceType() === 'fetch'`, because a `<link>` also loads that stylesheet.
- `problems`: page errors, console errors, failed requests, same-origin answers of 400 or more, a missing module included. `net::ERR_ABORTED` is ignored (a reload cuts requests). **Each test asserts the exact list**, empty unless a defect is pinned.
- `before` receives the page before it loads, for `page.route` and the clock.
- `afterEach` empties `localStorage` from a page at `/lib/favicon.svg`: the context is shared by the file. `sessionStorage` goes with each tab.
- `prepareDesign`: two spaces (one inside the other) with their own token, component and spec; one theme; a comment of each status; a page with three states and an overlay; two wireframes and two diagrams, one with a zone holding nodes and a link; two documents, one with a canvas; one folder per area. The example design has none of the first four.

### Files `tests/e2e/screen-*.test.mts`

| File | What it pins |
|---|---|
| `shared` | dialog: focus on entry, Tab loop, Escape, backdrop, Enter in a field, focus given back. Toast: gone after 4 s, an error stays, action, one at a time, inside `.tk-host` on a page. `defineComponent`: slots, rendered once |
| `interact` | panel opened and closed, click outside, Escape, scroll, `data-goto`, language choice, overlay closed by button, backdrop and message, place of a fixed panel |
| `page` | `runtime`: language, theme, plural, states, links that keep the language; data requests in order; `/design.json` count; `data-ready` absent while a promise of `designPending` is not kept. **`?shot=1`**: no `.tk-host`, no `/lib/i18n/` request, no `data-toolkit-lang`. `?shot=1&measure=1`: the label names the token when `data-ready` comes |
| `shell` | data requests in order; one `.tk-host` at most; parts shown and hidden; redirect of `/` when `ui` is hidden, **sent before `/__comments` answers** (held by a route); open counts; language; appearance and its key; Ctrl K; drawer under 1024 px; tree filter; spaces: create, rename, delete, spec, drag, closed ones kept, note after reload |
| `folders` | create, rename, delete, item and folder drag, ignored drop on itself or below itself, closed folders kept per area |
| `board` | data requests in order; cards per space, inherited components, number of states, five filters and their reset, search, `?space` and its memory, zoom steps, bounds, Fit, wheel, keys + − 0 and arrows, drag threshold (5 px), view kept in the tab, previews loaded near the view, move to a space |
| `frame` | default device per platform, breakpoints, size bounds, rotate, repeat of the steppers, zoom, handle by pointer and by keyboard, page opened from the sidebar, address shown, URL |
| `preferences` | each key and value, at least one part stays shown, `design.toolbar-place` removed when the position changes |
| `spec` | data requests in order; tokens per group, a missing group, height of the demos, `data-ready` after them |
| `wireframes` | list C below; each tool, pen with and without recognition, the kept recognition choice, `?id` |
| `architecture` | list C below; shapes, links, reverse, colors, a zone moving what it holds, delete of a node with its links, copy of the embed line, switch between diagram and document, the question for an unsaved document |
| `documents` | list, three modes, Markdown toolbar, visual edits back to Markdown, plain-text paste, `+` and `/` menus, Ctrl B, I, K and S, save before the 200 ms end, task checkbox, Ctrl click on a link, relative links, outline, question before leaving, move, delete; viewer: Fit, zoom bounds, missing image; insert window: filter and arrows |
| `comments` | filters, search, grouping, save text, done, reopen with a note, delete, `#C-…` |
| `toolbar` | modes by click, key and URL, `?mode`, `?toolbar`, moving, keyboard, Home, states, intro card, an overlay following its page; back and forth between two modes: one action per click; the ✕ of the panel in each of the three modes goes back to Preview |
| `edit` | target file of a class (the five rules), change, discard, Ctrl Z, texts, shared warning, order of the writes (styles then texts), partial failure, Retry, Undo and Undo refused, focus kept on redraw, open groups kept in the tab, `beforeunload` |
| `measure` | labels, tokens, distance, pin, Escape (unpins, then leaves), "Edit this element", Copy as CSS |
| `comment-mode` | exact POST body with its anchor, text edited, done, reopened with a note, deleted, empty text, Ctrl Enter, Escape, pins, lost pins, thread, jump to another state |

`themes-screen.test.mts` gains: search, duplicate, make official, space reset.

**List C, on both canvases with the same tests**: draw, move, resize and bounds, nudge, undo, redo, duplicate, delete, save with the caret kept, create, create with a taken name, move, delete, and every difference of section 2.8. Also:
- 101 pointer moves, then 101 undos: back to the start.
- 101 nudges, then 101 undos: the oldest step is gone, one nudge remains.

### Failures

For **each write route of each screen**: accepted, refused (400) and unreachable (`route.abort()`). Assert the exact toast or its absence, the state kept, and `problems`. Also:
- server stopped for folders, spaces and the editor (they show a message today);
- a refused and an interrupted delete on the two canvases and the documents;
- a list read again after a save, refused (no fallback) against the first read of that list, refused (fallback);
- an unreadable body (200, not JSON) on one first read and one reread.

### Pinned defects

A test is named `today: … (DT-n)`. The expected values are read from today's screen, never guessed.

| Ticket | Where | Test |
|---|---|---|
| DT-71 | `themes-screen`, `tests/app/lib-themes` | Undo writes the inherited value as an own value |
| DT-114 | `screen-edit` | the preview of a text with `{constructor}` (the `shoot` half is back-end: not touched) |
| DT-119 | `screen-shell`, `screen-board`, `screen-page`, `screen-spec` | an id with a quote, given by a routed `/design.json`, breaks its attribute |
| DT-120 | `screen-documents` | each refresh of a preview with a canvas adds listeners to `window` (counted by an init script) |
| DT-126 | `tests/core/lib-tokens.test.mts`, one test added | `éurl(` is read as `url(` (a core rule, not visible in a screen) |
| DT-127 | `screen-wireframes`, `-architecture`, `-documents` | server stopped: a save shows no message |
| DT-129 | `themes-screen` | a token declared twice gives two rows, and what Undo writes |
| DT-132 | `screen-shell`, `screen-folders` | a page without title breaks the tree; a kept list of the wrong kind; a refused reread after a folder move shows no message |
| DT-133 | `screen-frame` | `"breakpoints": {}` stops the screen |
| DT-134 | `screen-comments`, `screen-comment-mode`, `screen-board` | server stopped: no message |
| DT-135 | `screen-wireframes`, `-architecture`, `-documents` | creating drops unsaved changes; a change made during a save is lost or marked saved; a refused delete is announced as done; a key during a gesture |
| DT-140 | `screen-shell` | under 1024 px the toggle marks the drawer open, the sidebar stays off screen |
| DT-141 | `screen-edit` | after an unreadable `design.json` the panel of the Edit mode is not shown nor read again |
| DT-142 | `screen-interact` | a button that carries the Cancel key itself does not close the dialog |
| DT-143 | `screen-measure` | "Edit this element" opens Edit with nothing selected the first time |
| DT-144 | `screen-wireframes` | a double click on an element does not put the caret in its text field |
| DT-146 | `screen-documents` | the </> button of the visual editor writes nothing |
| DT-147 | `screen-documents` | a visual save loses image titles and table alignment, adds a space after a hard break |
| DT-148 | `screen-documents` | a refused save does not stop a move |
| DT-149 | `screen-board` | a shared button moved into a space is no longer drawn on the shared pages, with no message |
| DT-150 | `screen-wireframes` | Ctrl S from a number field saves, then breaks: no message |
| DT-151 | `screen-edit` | after Discard or Undo the page keeps a text the language did not have |
| DT-152 | `screen-edit` | a typed 0 is said raw |
| DT-159 | `screen-spec-language` | `?lang=` is written as it is into the address of the demos: a quote cuts it |
| DT-163 | `tests/app/lib-toolbar` | two mode changes asked at once are not put in a row |
| DT-166 | `tests/app/lib-edit` | a change made while a save of the Edit mode is on its way is dropped, not written |
| DT-167 | `tests/app/lib-edit`, `tests/core/lib-style-target` | on a page of a space no text is said shared, so Save does not ask |
| DT-168 | `tests/app/lib-edit` | a second entry into the Edit mode while `design.json` loads is made without the components |
| DT-182 | `screen-wireframes-details`, `screen-architecture-details` | the shapes drawn during a gesture (draft rectangle, pen stroke, link line) stay hidden |
| DT-183 | `screen-wireframes-details`, `screen-architecture-details`, `screen-documents-details`, `screen-frame-details` | a cancelled pointer does not end a gesture, which goes on following it: on the two canvases, a canvas shown in a document and the resize handle of the frame |
| DT-186 | `tests/core/lib-canvas-geometry` | a box larger than the board, or shorter than a step against its side, goes past the board |
| DT-187 | `tests/core/lib-markdown-edit` | a line mark at 0, on a text that starts with an empty line, writes that line twice |
| DT-188 | `tests/core/lib-markdown-edit` | a link `//` of a document throws `TypeError: Invalid URL`; `HTTP://x/documents/a.md` is read as a document |
| DT-189 | `tests/core/lib-comment-filter` | the comment ids are compared as texts: `C-999` is listed before `C-1000` |
| DT-190 | `tests/core/lib-markdown` | the query of an embed is cut at its second `?` |
| DT-191 | `tests/app/lib-documents` | fixed after DT-19b: a save, a move and a delete act on the document open when asked |
| DT-201 | `tests/app/lib-documents`, `lib-folders` | fixed after DT-19b: the writes of a document, the moves by the folders included, are made one at a time, and it is not read again while one waits |
| DT-192 | `tests/app/lib-documents` | of two openings the last answer wins; what the visual editor has not given yet is ignored by a save and lost on opening; a link to a document with the server out of reach is a rejection nothing handles |
| DT-193 | `screen-documents-details` | in the insert window, a choice hidden by the filter stays chosen: Insert inserts it |
| DT-194 | `screen-comments-details` | after a write, the search field holds the search without its spaces and capitals |
| DT-197 | `screen-documents-details` | the inspector writes the name of a canvas escaped twice |

DT-135's `parseShape` point is a rule of `lib/core/diagram.ts`, which this plan does not change.

### One existing test is corrected in P0

`tests/e2e/documents-escape.test.mts` replaces `**/lib/markdown.js`, an address the panel will no longer load after P6. In P0-c it replaces `**/lib/core/markdown.js` instead, and the replacement re-exports `/lib/core/markdown.js?real=1` (which the pattern does not catch, so it does not import itself). Today's façade goes through the core module, so the same test is valid before and after. Check that it still fails when the escaping is removed.

### Rules

- Exact literals (CR-03), one context per file (CR-95), clock paused for toasts (CR-121), a missing browser fails in CI (CR-94).
- Never assert a module address. Public addresses have their own test (section 2.5).
- Before the merge, run the P0 files five times in a row; an unstable test is fixed, never retried.
- 2026-12-23: test files run one at a time outside CI (Arnold asked, for his CPU), and the five full passes were replaced by one full local pass, repeated passes of each file while writing it, and the CI run.
- `node --test` runs files in parallel, so many browsers may start together. Record the suite's duration before and after. If unstable, limit the concurrency of `tests/e2e` in `scripts/dev/test.mts`. Never raise the timeouts.

## 2.4 HTTP: every request of today, and its behaviour

This table replaces any general rule. "Fallback" is the empty value the code gives. "Silent" means an unhandled rejection: a page error, no message.

| Method of `HttpClient` | Refused | Unreachable | Unreadable body | Calls of today |
|---|---|---|---|---|
| `readOr(url, fallback)` | fallback | fallback | rejects | first reads of the lists, `/__folders`, `/__spaces`, `/__comments` (shell, toolbar, Comment), page and toolkit dictionaries, `documents.ts` |
| `readUnlessRefused(url, fallback)` | fallback | rejects | rejects | open a canvas (`wireframes.ts:60`, `architecture.ts:67`); insert a canvas, two reads (`documents-panel.ts:341`) |
| `readUnchecked(url)` | body read as JSON all the same | rejects | rejects | `/design.json` (shell, runtime, spec, editor), `/__shapes`, lists read again (`wireframes.ts:79,125,138,147,174`, `architecture.ts:89,132,144,153,617`) |
| `readTextOr(url, fallback)`, with `cache: 'no-store'` | fallback | fallback | n/a | `readSheet` (`tokens.ts:22`) |
| `read(url)` | `RefusedError` | `UnreachableError` | rejects | open a document (`documents-panel.ts:98`); texts of the editor (`editor.ts:587`) |
| `write(method, url, body)`, gives the answer | `RefusedError` | `UnreachableError` | rejects | folders, spaces, board move, comments, save of a canvas |
| `send(method, url, body)`, does not read the answer | `RefusedError` | `UnreachableError` | n/a | documents (PUT, POST), create and move a canvas, styles, texts, themes |
| `sendUnchecked(method, url, body)` | ignored | `UnreachableError` | n/a | DELETE of a canvas or a document (`wireframes.ts:146`, `architecture.ts:152`, `documents-panel.ts:649`) |

**What the screens catch, and what the user sees**

| Where | Catches | Message |
|---|---|---|
| Folders (create, rename, delete, drop) | everything thrown by the request | `folders.failed`. What `onChanged` or `onNew` throws at once is caught and said; what it rejects later is **not** (not awaited today, DT-132) |
| Spaces of the shell | everything | `spaces.failed` |
| Editor, Save and Undo | everything | `edit.not-saved`. A refused text is prefixed `key (lang): `, an unreachable one is not |
| Editor, texts of an element | `RefusedError`: its text; `UnreachableError`: `edit.texts.no-server` | shown in the panel. An unreadable body stays silent |
| Themes | everything | `themes.not-saved`, `-not-changed`, `-not-created` |
| Canvases: save, create, move | `RefusedError` only | `wireframes.not-saved`, `arch.not-saved`. Unreachable: silent (DT-127) |
| Documents: save, create, move | `RefusedError` only | `docs.not-saved`. Unreachable: silent |
| Documents: open | `RefusedError` only | `docs.missing` with the path, not the server's text |
| Comments screen and Comment mode; board move | `RefusedError` only | `comment.not-saved`, `spaces.failed`. Unreachable: silent (DT-134) |
| Every reread | nothing | silent |

After a save, the reread comes after `saved` is set and before the redraw: refused, it leaves the canvas saved, not redrawn, with no message. Keep that order.

**The client**
```ts
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export class HttpClient { constructor(fetch: Fetch); /* the eight methods */ }
```
The composition gives `(url, init) => fetch(url, init)`, never `fetch` itself: called as a method, the native one throws `Illegal invocation`, which `readOr` would turn into an empty list. Node does not show it, so one test uses a fake that refuses a `this` other than `undefined`.

**Tests**: each method with refused, unreachable and unreadable, and the exact address, method, headers and body.

## 2.5 P2: foundation

**P2-C, `lib/core`**

| File | Main exports |
|---|---|
| `slug.ts` | `slug(text): string`, may be empty. Replaces the copies of `folders`, `shell` and `themes`; those of the two canvases are unused and go. `askTitleAndFolder` keeps its `\|\| 'item'`. `markdown.slugOf` is **another rule** and stays |
| `folder-tree.ts` | `folderOf`, `nameOf`, `cleanId`, `cleanFolder`, `joinFolder`, `allFolders`, `isIgnoredDrop(to, folder)`, `followedId(openId, change)`, `freeId(base, taken)` |
| `design-parts.ts` | `PARTS`, `NAV`, `enabledParts(config)`, `shownParts(config, hidden)`, `homeRedirect(config, hidden, path): string \| null` |
| `design-items.ts` | `DesignItem`, `SpecItem`, `itemsOf(config)`, `specsOf(spaces, titleOf)`, `pickDesignLanguage(config, asked)` |
| `review-comment.ts` | `ReviewComment`, `Anchor`, `CommentStatus`, `numberOf`, `whereOf`, `isOpen`, `openCount(comments, path)` |
| `token-levels.ts` | `ReadToken`, `ReadTokenGroup`, `mergeTokenLevels(levels: { space: string; groups: TokenGroup[] }[])` |

**P2-A, `lib/app`, with its rules and its texts first**
- **L1 before the code**: `toolkit/lib/app` in `tsconfig.pure.json` **and** in `PURE` of `scripts/dev/lib/build.mts:19`, with the two tests that pin these lists (`tests/tooling/build.test.mts:352`, `:467`). In `layers.mts`: CR-13 for `toolkit/lib/app/<feature>/` (`shared` is free), and no `document`, `window`, `localStorage`, `sessionStorage` nor `fetch(` in `lib/app`.
- **Binding before the code**: the ADR-0001 amendment DT-19b and section 2 of `dezaign-toolkit-conventions` say, as differences from the front-end skill: D3 to D7, the file names `ports.ts` / `use-cases.ts` / `view-model.ts` (several use cases in one file), where composition happens, and the debt of D4. The skill is git-ignored: give the guardians its path.
- `design/`: `DesignSource { readConfig(); readComments(); readSpaces(); readTokenSheet(space) }`, `Navigation { replace(href) }` (the adapter of `readTokenSheet` builds the address of the file with `dirOf`), `LoadDesignSessionUseCase`, `ReadTokensUseCase`.
- `preferences/ports.ts`: `Preferences` and `TabMemory`, **one named method per key, all of them now**:

| Storage | Keys |
|---|---|
| `localStorage` | `design.lang`, `design.theme`, `design.toolkit-lang`, `design.toolkit-appearance`, `design.toolbar-position`, `-place`, `-collapsed`, `-keys`, `-intro`, `design.hidden-parts`, `design.spaces-closed`, `design.folders-closed.<area>`, `design.wireframe-recognise` |
| `sessionStorage` | `design.mode`, `design.board`, `design.board-space`, `design.space-note`, `design.edit-groups` |

- `folders/`: `FolderRepository`, four use cases, `FoldersViewModel`. `spaces/`: `SpaceRepository`, `MoveEntryUseCase`, `SpacesViewModel`.
- `comments/`: `CommentRepository { list(); add(draft); editText(id, text); setStatus(id, status, note); remove(id) }` and its use cases, shared by the Comment mode and the comments screen.

**P2-D1, outside the DOM**
- **L1 first**: A13 (`lib/details/http/` imports **types only** from `tools/app` and `tools/core`, never `tools/details`; any other layered `lib` file importing `tools/` is refused). An import starting with `/` is refused in `lib/app` and `lib/details`. ADR-0001 and ARCHITECTURE in the same unit.
- `details/http/`: `http-client.ts`, `http-design-source.ts`, `http-folders.ts`, `http-spaces.ts`, `http-comments.ts`, each with its mapper.
- `details/storage/browser-preferences.ts` and `tab-memory.ts` receive the `Storage`. An unreadable `hidden-parts`, `spaces-closed` or `folders-closed` gives an empty list; an unreadable `board`, `edit-groups` or `toolbar-place` throws, as today. Values are parsed, not checked (DT-132). Tests: one literal key and one literal value per method.
- Coverage globs: `dist/toolkit/lib/core/*.js`, `lib/app/**/*.js`, `lib/details/http/*.js`, `lib/details/storage/*.js`. A file no test loads does not appear in a glob's report: each unit's report lists its files with their coverage.

**P2-D2, DOM**
- `git mv`, then relative imports: `ui-host.ts`, `toolkit-i18n.ts`, `tokens.ts`, `anchor.ts`, `dom.ts`, `component.ts`, `shell.ts`, `folders.ts`, `toolbar-shortcuts.ts`.
- `ui.ts` becomes `ui-root.ts` (the only holder of `uiRoot`, with `setUiRoot`), `ui-html.ts`, `dialogs.ts`, `toast.ts` and `close-mode.ts` (owner of the one `data-close-mode` listener). `ui.ts` re-exports them and loads `close-mode`.
- `closeModeButton` and its `data-close-mode` listener live in the same module, `close-mode.ts`, re-exported by `ui.ts`: whoever shows the button loads the listener (plan review round 2).
- **`design-session.ts`** imports `toolkit-i18n` (the titles need its texts), then `export const session = await ...execute()`. `LoadDesignSessionUseCase` does, one after the other:
  1. read `/design.json`;
  2. if `homeRedirect` gives an address, call `Navigation.replace` and **go on**, as today;
  3. read `/__comments`;
  4. read `/__spaces`.
- **Only the toolkit's screens import `design-session`**: never the runtime, the toolbar, a mode, `interact`, nor the spec page. The runtime and the spec page read `/design.json` themselves, the toolbar reads `/__comments` itself.
- Old addresses become `export * from './details/dom/x.js'`.

**Tests of the addresses (P2-D2)**
- New `tests/e2e/public-addresses.test.mts`: the 13 addresses of D8 and D9 answer 200; in the browser, each of the 11 façades gives the same objects as its module. `runtime` (its `t`) and `board` are entry points.
- `lib-facades.test.mts` gains `component`, `dom` and `anchor`, which load in Node. `ui`, `toolkit-i18n`, `tokens` and `interact` are checked in the browser.
- **CR-122 made useful again**: a façade never contains `../tools/`, so the search on four files would always pass. New `tests/tooling/public-declarations.test.mts` follows every declaration re-exported or imported from `component`, `dom`, `runtime` and `interact`, and refuses one that reaches `tools/`; a fixture proves it fails.
- CR-45 is widened to every façade, CR-122 to followed declarations.
- `tests/coverage-scope.json`: `dist/toolkit/lib/dom.js` becomes `dist/toolkit/lib/details/dom/dom.js`.

**Left by P2 and P3 to a later unit** (guardian round 1 on P2-D2, each an exception of ADR-0001, amendment DT-19b, until then; guardian round 1 on P3-C)

| What | Unit |
|---|---|
| The themes screen reads its tokens through `ReadTokensUseCase` | P6-D2b |
| `details/dom/tokens.ts` goes through `ReadTokensUseCase` and `HttpDesignSource` and loses its loop, for Edit and Measure too: same `cache: 'no-store'`, order of reads and fallbacks (CR-126), `/lib/tokens.js` kept, never through `design-session`; measured with P4's load measure | P4-D2b |
| `ui-root.ts` and `toolkit-i18n.ts` take their `localStorage` keys from the storage adapter, if the load measure allows the module | P4-D2a |
| `shell.ts` and `folders.ts` receive what they take from `design-session` instead of importing it | P7 |
| The `Today` port gets its adapter and a fake with its first caller (the canvases) | P5 |
| Measure the duration of `check` before and after the refactor (section 2.10; not taken after P2) | P7 |
| The zoom of the two canvases (`wireframes.ts`, `architecture.ts`) reuses `core/view-zoom` (`zoomAround`, `zoomLabel`), their own factors and behaviour kept | P5 |
| The zoom of `documents-panel.ts` reuses `core/view-zoom`, its own factors and behaviour kept | P6-D2a |
| The themes screen takes `depthOf` from `core/spaces` | P6-D2b |

## 2.6 P3: board, frame, preferences, spec

- **Core**: `view-zoom.ts` (`zoomAround(view, next, cx, cy, limits)`, `nextStep(steps, zoom, direction)`), `board-filter.ts` (`isShown(card, filter, query)`, `boardSections(items, space)`), `frame-size.ts` (`DEVICES`, `BREAKPOINTS`, `breakpointOf`, `clampSize`, `fitScale`), `token-preview.ts`.
- **App**: `BoardViewModel`, `FrameViewModel`, `PreferencesViewModel`.
- **D1**: the adapter of the spec page (`readUnchecked` of `/design.json`).
- **D2**: `screens/board/`, `screens/frame/`, `screens/preferences/`, `screens/spec/`. Entry points: `lib/board.ts` and the three screen scripts.
- **Watch**: `spec.ts` pushes to `window.designPending` before its first `await`, then reads the tokens, then `/design.json`. A static import that awaits would delay the push, so `screens/spec/` imports nothing that awaits.
- **D2, from the guardians' round 1 on P3-A**: the frame view writes `state.address` first in its drawing, before `breakpoint()`. For a key, the view tests the core table with `Object.hasOwn` (`FIELD_KEYS`, `HANDLE_KEYS`, `PAN_KEYS`), calls `preventDefault()`, then the ViewModel (never for `ZOOM_KEYS`). The check of DT-133 is extended by a **new** e2e file (the P0 files do not change): with `"breakpoints": {}` the address is written and the key is prevented.

**P3-D1 as built**: no production code. The adapter the spec page needs, `HttpDesignSource.readConfig` (`readUnchecked` of `/design.json`), is there since P2-D1. One test pins how the tokens of a space are read (`tests/details/lib-http-adapters.test.mts`), committed with P3-D2; the order of the page (its tokens, then `design.json`) is pinned by `tests/e2e/screen-spec.test.mts`.

**P3-D2 as built**: `screens/board/`, `frame/`, `preferences/`, `spec/`; the four old script addresses only start them. The spec page now reads its tokens through `ReadTokensUseCase`. New e2e files `screen-frame-no-breakpoints.test.mts`, `screen-board-details.test.mts`, `screen-frame-details.test.mts` and `screen-spec-language.test.mts` (green on `fa33e27` and after the move). P3-C had added `front-spec-samples.test.mts` (`a582113`). The end-of-side review added `screen-texts.test.mts` and cases to three of these files (green on `4247939` and on the branch).

**Figures of P3-D2** (against `fa33e27`, same machine, example design, before and after alternated)

| Measure | Before | After |
|---|---|---|
| `?shot=1` page of the design, requests (of which `/lib/`); `data-ready`, median of 40 | 21 (7); 68 ms | 21 (7); 66 ms |
| Spec `?shot=1`, requests (of which `/lib/`); `data-ready`, median of 40 | 62 (22); 161 ms | 73 (33), **+18 %**; 158 ms |
| Example board: requests; time to previews, median of 15 | 190; 271 ms | 201, +6 %; 266 ms |
| Frame screen: requests; time to the address, median of 15 | 98; 120 ms | 98; 108 ms |
| Preferences screen: requests; time to the top bar, median of 15 | 55; 97 ms | 54; 85 ms |
| `shoot` of the example design (36 shots), median of 5 | 9.96 s | 9.89 s |

- The spec page's requests are over the 10 % of section 2.10: it now loads the tokens use case and the design adapter (11 more modules), with no slower `data-ready`. Against before P2 the board is at +37 % of requests (147). Decided (`decision-proxy`): accepted, no grouping. Measure again after P4 and P7, against `a1f468c`, the spec page included.

## 2.7 P4: runtime and page modes

- **Core**: `page-state.ts` (`pickDesignLanguage`, moved from `design-items`, `shownTheme`, `shownState`, `pluralKey`, `fillText`, `levelStyles`), `style-target.ts` (`EDITABLE`, `localPath`, `spreads`, `targetFile(input): string` for the five rules, `GROUPS`, `KEYWORDS`, `KIND`, `isRawValue`), `measure.ts` (`tokenOf`, `hexOf`, `gapBetween(a, b)`, `cssLines`), `toolbar-mode.ts` (`MODES`, `askedMode(params, saved)`, `keyAction`), `toolbar-place.ts` (`placeInside(...)`).
- **App**: `ToolbarViewModel`; `EditViewModel` (pending styles and texts, unsaved count, save, undo, discard) with `StyleRepository` and `TextRepository`; `CommentModeViewModel`.
- **Size of `EditViewModel`** (P4-A round 1, decided by `decision-proxy`): it stays over about 300 lines. Only the shared-text rule, the twin of `spreads`, went to `core/style-target.ts`; `languagesOf`, `textValue` and `isMissing` stay, and no class is extracted: the styles and the texts are saved, undone and discarded together. Debt ticket DT-169, re-examined after P4-D2b (2026-12-29): the debt is kept, the class is unchanged in size (but for the `language` getter) and its API is what the view uses.
- **D1**: `http-styles.ts`, `http-texts.ts`.
- **D2a**: `screens/runtime/` (dictionary, styles, translate, states), `screens/toolbar/`, `details/dom/interact.ts`. **D2b**: `screens/modes/edit-mode.ts`, `measure-mode.ts`, `comment-mode.ts`.

**Load rule** (`decision-proxy`, 2026-12-29, standing for P4-D2a, P4-D2b and P7; it completes section 2.10): P4-C's extra requests are accepted, no grouping. Then: (1) first remove the avoidable requests (internal imports by their direct path, never through an old `/lib/` address); (2) if the requests are over 10 % but every time stays within 10 %, accept, write the figures and go on without asking; (3) if a time is over 10 % (screenshot page, spec page, screenshot with measures, board previews, `shoot`), group modules in the same unit and measure again, and ask only if the time stays over.

**Figures of P4-C** (2026-12-29, against `a1f468c`, example design, 40 runs alternated)

| `?shot=1` page | Requests (of which `/lib/`) | `data-ready`, median |
|---|---|---|
| `/pages/home/` | 20 (6) to 22 (8), +10 % | 140 to 136 ms |
| `/spec/` | 58 (18) to 76 (36), +31 % | 270 to 283 ms |
| `/pages/home/` with `measure=1` | 31 (16) to 44 (29), +42 % (mostly since P2) | 142 to 143 ms |

P4-C itself adds one request to each page (`core/page-state.js`) and two with `measure=1` (`core/measure.js`). The board and `shoot` were not measured.

**Left by P4-C**
- P4-D2a: imports by their direct path (rule above); measure the board previews and `shoot` too; `details/dom/toolbar-shortcuts.ts` takes the letters of the modes from `MODES` of `core/toolbar-mode`.
- P4-D2b: `measure-mode.ts` and `edit-mode.ts` keep using `core/measure` and `core/style-target`; measure the `measure=1` page again.
- P6-D2b: the themes screen takes `BASE_THEME` from `core/page-state`, and `preferences-html.ts`, which writes 'base' too.

**P4-D2a as built** (2026-12-29; after guardian round 1: `ToolbarViewModel.describePage`, `showInState` in `core/page-state`, the keys written by the pages named in ADR-0001 and checked by `tests/tooling/storage-keys.test.mts`; left to a Debt ticket: the visible literals `Base` (runtime) and `Overlay` (interact)): `screens/runtime/` (`dictionary`, `styles`, `states`, `translate`), `screens/toolbar/` (`toolbar-screen`, `toolbar-html`, `toolbar-moving`), `dom/interact.ts`. `lib/toolbar.ts` names its exports and `lib/interact.ts` only imports its module: neither is an `export *`, so the table of `public-addresses.test.mts` (unchanged) is still complete. `tests/tooling/public-declarations.test.mts` lists one more declaration, `details/dom/interact.d.ts` (the module moved, as `component` and `dom` did). The runtime keeps its two reads (`/design.json`, `/__spaces`) and reads the dictionaries with its own `fetch`: no adapter is added to the pages. New e2e files `screen-runtime-details.test.mts` and `screen-toolbar-details.test.mts` (green on `38ef2a0` and after the move).

**Figures of P4-D2a** (against `a1f468c`, example design, runs alternated)

| Measure | Requests (of which `/lib/`) | Time, median |
|---|---|---|
| `?shot=1` page, `data-ready`, 40 runs | 19 (5) to 24 (10), +26 % | 59 to 58 ms |
| Spec `?shot=1`, 40 runs | 58 (18) to 88 (48), +52 % | 147 to 153 ms, +4 % |
| `?shot=1&measure=1`, 40 runs | 30 (15) to 47 (32), +57 % | 86 to 88 ms, +2 % |
| Page with its toolbar, 40 runs (not a listed measure) | 30 (15) to 54 (39), +80 % | 86 to 91 ms, +6 % |
| Example board, time to previews, 9 rounds of 15 to 40 runs | 146 (52) to 235 (141), +61 % | +9 % (median of the rounds, from +6 % to +12 %; 261 to 310 ms before) |
| `shoot` (36 shots), median of 5 | | 8.98 to 8.83 s |

Against `38ef2a0` (this unit and P4-D1 alone), the time to the board previews does not change (3 rounds: -3 % to 0 %). Requests over 10 %, times within: accepted by the load rule, no grouping. The board previews are close to the limit: measure them again after P4-D2b.

**P4-D2b as built** (2026-12-29): `screens/modes/` (`edit-mode`, `edit-page`, `edit-html`, `measure-mode`, `measure-html`, `comment-mode`, `comment-html`); `editor.js`, `measure.js` and `comments.js` name what they give, and the toolbar and the runtime import the modes by their direct path. `dom/tokens.ts` builds `ReadTokensUseCase` on `HttpDesignSource` (written in ADR-0001). The measure mode has no view model (none planned). New e2e files `screen-edit-details.test.mts`, `screen-measure-details.test.mts` and `screen-comment-mode-details.test.mts` with `helpers/modes-lab.mts` (29 tests, green on `38ef2a0` and after the move; 78 removals of a condition, each seen by one of them). After guardian round 1: `screens/modes/place-box.ts`, `core/style-target` `isComponentSheet` and `isSharedSheet`, `core/page-state` `attributePairs`, `EditViewModel.language`, `tests/e2e/screen-mode-addresses.test.mts`, CR-142 and CR-143 (51 tests in the four files, green on `38ef2a0` except the identity of the addresses with modules that did not exist), and five Debt tickets.

**Figures of P4-D2b** (against `a1f468c`, example design, runs alternated)

| Measure | Requests (of which `/lib/`) | Time, median |
|---|---|---|
| `?shot=1` page, `data-ready`, 40 runs | 19 (5) to 24 (10), +26 % | 72 to 71 ms |
| Spec `?shot=1`, 40 runs | 58 (18) to 88 (48), +52 % | 170 to 179 ms, +5 % |
| `?shot=1&measure=1`, 40 runs | 30 (15) to 55 (40), +83 % | 88 to 94 ms, +7 % |
| Example board, time to previews, 3 rounds of 30 | 146 (52) to 235 (141), +61 % | 256 to 281, 276 to 300, 271 to 298 ms: +10 %, +9 %, +10 % |
| `shoot` (36 shots), median of 5 | | 11.16 to 11.48 s, +3 % |

No time is over 10 %: no grouping. The board previews are at the limit (median of the rounds +9.8 %); this unit adds no request to them.

Board previews again after the corrections of guardian round 1 (2026-12-29, two rounds of 30): 282 to 300 ms (+6 %) and 282 to 303 ms (+7 %), requests unchanged (146 to 235). The other measures were not taken again.

**`lib/runtime.ts`** stays the entry point and still declares `export function t(key: string, args: object = {})`. Its sequence does not change: config, spaces, dictionaries, theme and level links, state, observer, components, links loaded, refresh, `interact`, toolbar, `designPending`, `data-ready`.

**What stays a dynamic `import()`**, at the same place and under the same condition:

| Module | When |
|---|---|
| `/components/index.js`, then each space's | after the observer |
| `interact` | after `refresh(document)`, so its listeners come after the components' |
| `toolbar` | only without `?shot=1` and `?toolbar=none` |
| `measure-mode`, then `ui-host` | only with `?shot=1&measure=1`; from the toolbar, when the mode starts |
| `edit-mode`, `comment-mode` | when the mode starts, or from the toolbar's comment button |

`screens/runtime/*` and `interact` import nothing of `ui*`, `toolkit-i18n` or `design-session`. `component` and `dom` keep having no import.

**Written exception to "only session and entry points await at load"**: `measure-mode.ts` keeps `await tokenIndex()` and `comment-mode.ts` keeps `await` of the comments before they export, so that `setMeasuring(true)` and `window.designMeasure` are ready when `data-ready` comes. Their global listeners are set once, at the first load.

- The editor keeps the live `CSSStyleRule` in the view, keyed `file|selector|property`. The ViewModel holds texts only.
- `postMessage` keeps its origin check as it is.
- **Debt to open, nothing to change**: `deliver` compares only `toolkit/lib/runtime.js` to notice another toolkit (`app/deliver/use-cases.mts:513`). A thinner file will change less often, so the warning will miss more differences.

## 2.8 P5: canvases

- **Core**: `canvas-geometry.ts` (`Position`, re-exported by `diagram.ts`; `GRID`, `CORNERS`, `Corner`, `cornerPoint(box, corner)`, `snap`, `moveBox(origin, delta, board)`, `resizeBox(origin, corner, delta, board)`, `spannedBox(from, to)`, `drawnBox(from, to, { minimum, usual })`, `heldBy(zone, nodes)`), `next-id.ts`. The signatures of `normalize` do not change (DT-38).
- **App**, in `lib/app/shared/canvas/` (CR-13 forbids one feature importing another):
```ts
export type Part = 'side' | 'bar' | 'canvas' | 'inspector';
export class History {
  record(before: string): void;         // change(): push, then drop ONE oldest step when there are more than 100
  recordGesture(before: string): void;  // move, resize, typing: push, never drop (as today)
  undo(current: string): string | null; redo(current: string): string | null; clear(): void;
}
export abstract class CanvasViewModel<Doc extends { id: string }, Selection> {
  readonly redraw: Signal<readonly Part[]>;
  open(id: string | null): Promise<boolean>; save(): Promise<void>; change(apply: (doc: Doc) => void): void;
  create(folder?: string): Promise<void>; move(to: string): Promise<void>; remove(): Promise<void>;
}
```
  Both records empty the redo list. App tests at 100 and 101 for each, and `record` after 150 gestures (one step dropped, not fifty). `WireframesViewModel` and `ArchitectureViewModel` extend the class. Gestures are a discriminated union with `start`, `moveTo` and `end`.
- **D1**: `http-wireframes.ts`, `http-diagrams.ts` (with `/__shapes` typed `ListedShape[]`).
- **D2**: `screens/wireframes/`, `screens/architecture/`, and shared `screens/canvas/` (pointer in board units, caret kept after a save).

**Differences to keep, not to unify.** Each is a parameter or an override, **pinned on both screens in P0 before the merge of the code**, then tested in app (CR-33).

| Point | Wireframes | Architecture |
|---|---|---|
| Fit limit | 1.5 | 1.25 |
| Duplicate offset | 2 grid steps | 3 grid steps |
| Smallest drawn size | 1 grid step | 2 grid steps |
| Side list while typing | redrawn | redrawn only when the field is left |
| After `create` | the open drawing is dropped, `saved = ''` | `saved` = the open drawing |
| Selection lost after a change | kept | emptied |
| Ctrl D without a selection | left to the browser | blocked |
| `open` | asks for the unsaved drawing | also asks for an unsaved document, closes it, and says whether it opened |

- **Documents panel**: P5 imports it through the façade `toolkit/lib/documents-panel.ts`, whose signature (`startDocuments(options)` giving `{ open, close, isOpen, dirty }`) is frozen for P5 and P6. P7 switches it to the direct path.

**Two accepted differences** (P5-A, guardian round 1, `decision-proxy`, 2026-12-29; CR-20, limited to these two points, every other pinned defect is kept). (1) `remove` deletes the drawing that `confirmDelete(id)` named; the screens read the open one again after the answer. (2) `setSelected` with nothing selected does nothing; the wireframe screen added an Undo step, emptied Redo and threw. Both are tested in `tests/app/lib-wireframes.test.mts`.

**For D2**: the delete dialog names the `id` that `confirmDelete` receives; the number and type fields go through the view model (`setSelected`, `setType`, `setSize`, `setDrawing`); the view marks a field `data-typing` before it calls `type`, only when there is something to type in.

**P5-D2 as built** (2026-12-30). `wireframes/wireframes.ts` and `architecture/architecture.ts` only call `start<Screen>Screen()`. In `lib/details/screens/`: `canvas/` (`canvas-composition.ts`, `canvas-events.ts`, `canvas-html.ts`, `pointer.ts`, `keep-caret.ts`), then `wireframes/` and `architecture/`, each with `<screen>-screen.ts`, `<screen>-html.ts` (bar and board) and `<screen>-inspector-html.ts`. Two changes to the app: both view models say whether a gesture goes on (`gesturing`), so that a move of the pointer over an empty board reads nothing; `fitTo` takes a function and measures the area only while "Fit" is on and a drawing is open. One to the core: `markPlace`, where the number of a note goes, shared by the image and the screen. The shapes drawn during a gesture (draft, stroke of the pen, line of a link) get their attributes but stay hidden, as before: the screens set a `hidden` property that an SVG element does not have. This is kept and pinned by the three `today: … (DT-182)` tests of `tests/e2e/helpers/canvas-details.mts`, `screen-wireframes-details.test.mts` and `screen-architecture-details.test.mts`; to fix in DT-182. The excerpt of `CanvasViewModel` in this section is the original design; the class is in `toolkit/lib/app/shared/canvas/view-model.ts`.

## 2.9 P6: documents, comments screen, themes

- **Core**: `markdown-edit.ts` (`formatSelection(name, text, start, end, words)`, `insertBlock`, `linkTarget(path, href)`), `document-path.ts`, `comment-filter.ts` (`shownComments`, `groupByPage`), `theme-values.ts` (`isColor`, `fullHex`, `themeFile`, `ownTokens`).
- **App**: `DocumentsViewModel` with `DocumentRepository` and `CanvasCatalog { list(): Promise<EmbedChoice[]> }`; `CommentsViewModel` on P2's use cases; `ThemesViewModel` with `ThemeRepository` and the write queue (`inTurn`, one write at a time).
- **D1**: `http-documents.ts`, `http-canvas-catalog.ts`, `http-themes.ts`.
- **D2a**: `screens/documents/` split into `documents-panel.ts`, `document-html.ts`, `visual-editor.ts`, `embed-viewer.ts`, `insert-canvas.ts`, and `markdown-dom.ts`. **D2b**: `screens/comments/`, `screens/themes/`.
- **As built**: also `screens/confirm-leaving.ts` (the question the canvases and the documents panel ask), `details/http/canvas-catalog-mapper.ts` and `screens/documents/documents-screen.ts`; the old addresses `/lib/documents-panel.js` and `/lib/markdown-dom.js` name what they give instead of `export *`; the new browser tests are `front-http-documents` and `screen-documents-details`, `screen-comments-details`, `screen-themes-details`. Left as they were: the text `code` of a new code span or block is written in `document-html.ts` and `visual-editor.ts`, not in the toolkit's texts; the language of a page shown in a document falls back to the design's default one, not as `designLanguage()` of the shell does; `screens/runtime/styles.ts` (since DT-19b-6 in `page.ts`) keeps its own path of a theme sheet.
- **Watch**: the 200 ms and 250 ms timers stay in the view. The save flushes the visual timer first. DT-57 and DT-73 are covered by `documents-escape` (as corrected in P0) and `themes-screen`.

## 2.10 Problems to expect

| Problem | Why here | Solution | Check |
|---|---|---|---|
| Two instances of a module with state | Two addresses would give two dialog roots or two sessions | A façade only re-exports, and nobody adds a query | `screen-shell`, `screen-page` |
| Load order changes | Several modules await or touch the DOM at import | Sections 2.5 and 2.7 say who awaits and who imports whom | request order in `screen-shell`, `-page`, `-board`, `-spec` |
| A message appears or disappears | One HTTP client replaces about 40 calls | The two tables of section 2.4 | the failures of section 2.3 |
| Slower load | Each board preview and spec demo is a `?shot=1` page that reloads the runtime, with no cache: 4 toolkit modules today | See the measure below | figures in the report |
| `check` slower for a design | The type checker receives all of `toolkit/lib` | Compare its duration before and after P2 and P7 | tell `reliability-guardian` |
| A moved regex loses its range | Three copies hold literal combining characters | Write `\u0300-\u036f` once, in `slug.ts` | `É`, `ç`, a decomposed text |

**Load measure**: before P2, then after P2, P4 and P7, on the same machine, median of five runs: number of requests and time to `data-ready` of a `?shot=1` page; time until the example board has its previews; duration of `shoot` on the example design. **Over 10 %** more than before P2: group the small modules of the `?shot=1` path in the same unit and measure again. Still over: `decision-proxy`. No cache and no bundler here.

**Figures after P2** (P2-D2, against `a1f468c`, same machine)

| Measure | Before P2 | After P2 |
|---|---|---|
| `?shot=1` page, requests (of which `/lib/`) | 20 (6) | 21 (7), +5 % |
| `?shot=1` page, `data-ready`, median of 40 runs alternated before and after | 115 ms | 116 ms, +1 % |
| Example board (5 previews), requests | 147 | 188, +28 % |
| Example board, time to previews (medians of 5, three rounds) | 272 to 273 ms | 282 to 293 ms, about +7 % |
| `shoot` of the example design (36 shots), median of 5, alternated | 9.26 s | 9.34 s, +1 % |

- The time to `data-ready` has two modes (about 75 ms and 115 ms) on both sides, so a median of 5 lands on either one (rounds from 74 to 123 ms). The fast mode came 17 times in 40 before, 7 times after.
- The first measure of the unit gave 24 requests. `decision-proxy` then decided: `parentOf` is written in `core/spaces`, `folder-tree` takes it from there, and the runtime imports `./core/spaces.js`.

## 2.11 Tests, guardians, end

**Tests per layer**
- Names: `tests/core/lib-*.test.mts`, `tests/app/lib-*.test.mts`, `tests/details/lib-*.test.mts`.
- **One contract suite per port** (`tests/app/helpers/<port>-contract.mts`), run on the in-memory fake **and** on the real adapter (CR-16, CR-91, CR-108): HTTP adapters against the real server in `tests/e2e/front-http.test.mts` (styles and texts: `front-http-edit.test.mts`), storage adapters in `tests/details/`. Each repository suite has the refused and unreachable cases.
- DOM: the P0 files. They are not in the coverage scope (except `dom.ts`), and ARCHITECTURE says so.
- Commands: `npm run test:core`, `test:from-core`, `test:app`, `test:details`, `test:e2e`, `coverage`, `check:dev`.
- Hard for mutation testing: `resizeBox` at each edge, zoom bounds, `History` at 100 and 101, `placeInside`. Pin both sides (CR-12).

**Attention points for the guardians**
- Lite clean architecture: no DOM, `tt` or HTML in app; contract types in `details/http/` only; the differences written in the ADR amendment are accepted.
- Conformity: CR-13, 20, 21, 40, 45, 51, 122.
- Reliability: load order, listeners added once, the two tables of section 2.4.
- Test: a P0 test modified after P0 is Blocking unless a proxy decision covers it.

**How they read a unit**: `git add -N .`, then `git diff HEAD`. The session keeps a copy of each round in the scratchpad.

**New conformity rules**, added in the unit that first needs them
1. Before a `/lib/` address is deleted, its users are searched in `design/`, `content/`, the shipped skills, the READMEs, `toolkit/tools` and `tests/` (P7).
2. Code that calls `fetch` keeps, when moved, the same result on a refusal, a rejection and an unreadable body (P2-D1).
3. A native browser function given to a class is wrapped in an arrow function (P2-D1).
4. A characterization test of a screen pins, for each write, the accepted, refused and unreachable cases (P0-a).

**P7, closing**
1. Search each address of D10 as rule 1 says (`design/` is git-ignored: search the disk, not git). A user found: the address stays, as a façade on the closed list.
2. Delete the unused addresses. The pull request's "Breaking changes" section names them.
3. `tsconfig.build.json`: reduce `paths` to `/lib/anchor.js`, with a comment: `playwright.mts` imports it inside the page, so never by a relative path. `tsconfig.dev.json` keeps its entry.
4. `scripts/dev/check-layers.mts` reads all of `toolkit/` (today only `tools/` and `lib/`). `layers.mts` has a frozen list `FRONT_ENTRY_POINTS`: the 13 addresses of D8 and D9 and the screen scripts. Any other unlayered source outside `tools/` and `i18n/` is an error. An entry point imports no file of `tools/`, and no `/lib/…` address. Tests run the script itself on an unlisted file in a screen folder (CR-43).
5. Documents: state of ADR-0001 (D4 with `tokens`), `docs/ARCHITECTURE.md`, `docs/CONFORMITY-RULES.md`, the conventions skill, `AGENTS.md` section 4, and their Notion copies. **The shipped skill** `.agents/skills/design-toolkit/references/structure.md` (table "The runtime: toolkit/lib/") names modules that moved: update those rows.

**P7 as built** (2027-01-01): the ten addresses of D10 are deleted; no design file, shipped file or tool imported one. `shell.ts` receives a `ShellSource` (`shellSource` of `design-session.ts`) through `startShell`, `folders.ts` receives `preferences` and `createModel` through its arguments: neither imports the composition. `runtime.ts` takes `DescribedSpace` from `app/design/ports`. Tests of the deleted addresses removed (`screen-mode-addresses.test.mts`, one test of `screen-documents-details`, four rows of `public-addresses`) or aimed at the modules. The conventions skill is not in this checkout, and neither is `AGENTS.md`.

**Figures of P7** (2027-01-01, against `a1f468c`, example design, runs alternated, on a machine loaded by other work: the times are several times those of the earlier tables and vary widely)

| Measure | Requests (of which `/lib/`) | Time, median |
|---|---|---|
| `?shot=1` page, `data-ready`, 40 runs | 20 (6) to 26 (12), +30 % | 955 to 957 ms |
| Spec `?shot=1`, 40 runs | 58 (18) to 88 (48), +52 % | 1240 to 1285 ms, +4 % |
| `?shot=1&measure=1`, 40 runs | 32 (17) to 58 (43), +81 % | 1078 to 1137 ms, +6 % |
| Example board (7 previews ready), two runs of 3 rounds of 30 | 148 (54) to 239 (145), +61 % | first run +40 %, +36 %, +17 %; second +14 %, +12 %, +3 % |
| `shoot` (36 shots), median of 5 | | 61.1 to 62.2 s, +2 % |
| `check` of the design, median of 7, two runs | | 1336 to 1409 ms and 1738 to 1822 ms, +5 % |

P7 adds no request: on `5de028c` and after it, the four pages above ask for the same files, the same number of times.

**The board, measured again** (2027-01-01, 7 previews ready, 3 rounds of 30 alternated, medians of the rounds, against `a1f468c`)

| Run | CPU | Before the refactor | Compared | Requests (of which `/lib/`) |
|---|---|---|---|---|
| Loaded machine | 70 to 85 % | 1782 ms | `5de028c` 2079 ms; P7 (`f23a031`) 2065 ms, +15.8 % | 148 (54) to 239 (145) |
| Less loaded | 32 to 45 % | 1589 ms | P7, +13.1 % | 148 (54) to 239 (145) |
| After grouping | 45 to 50 % | 1582 ms | P7 grouped, +14.2 % (without the grouping, same run, +15.2 %) | 148 (54) to 218 (124) |

Decided (`decision-proxy`, 2027-01-01): over 10 %, so the four parts of the runtime that every page loads (dictionary, states, styles, translate) are one module, `screens/runtime/page.ts`; still over, the rest is accepted and the next step is a debt ticket for phase 3, opened in the backlog (cache of the toolkit's `/lib/` files, or more grouping). The other pages were not measured again after the grouping.

**Done when**
- `npm run check:dev` and `npm run coverage` are green, and the command of section 1.5 prints nothing.
- `grep -rln "tools/" toolkit --include=*.ts` finds only `toolkit/lib/details/http/` (comments aside).
- No front-end file is outside a layer or the closed list.
- The seven DT-19b tickets, then DT-19, are Terminé with their time properties. DT-136 is where it was.

**Out of scope**: bugs and features (phase 3), every debt ticket (DT-31 to DT-36, DT-38, DT-40, DT-88 and DT-136 included), CSS, texts, the design repository, DT-42f U5.

---

# 3. QUESTIONS

None. The start (after DT-42f U5), the scope (no debt ticket) and DT-136 are answered.

# 4. WHERE EACH FINDING OF ROUND 1 IS APPLIED

| Report | Finding → section |
|---|---|
| Conformity | T1 → 2.5 (P2-A, P2-D1), 2.11 (P7) · T2 → 2.5 (P2-A) · T3 → 1.1, 2.5 · S1 → 2.8 · S2 → 1.3 · B1 → D9, 2.5, 2.11 · T4 → 2.5, 2.3 · T5 → 2.5 · S3 → 1.1 · B2 → 2.4, 2.3 · T6 → 2.3 · T7 → 2.3 · T8 → Goal · V1 → 1.1 · Decision 1 → Goal · 2 rules → 2.11 |
| Reliability | 1 → D9, 2.11 · 2 → 2.4 · 3 → 2.4, 2.3 · 4 → 2.11 · 5 → 2.7, 2.3 · 6 → 2.5, 2.3 · 7 → 2.7, 2.5, 2.3 · 8 → Goal · 9 → 2.7 · 10 → 2.10 · 11 → 2.5 · 2 rules → 2.11 |
| Test | B1 → 2.3 · B2 → 2.3, 2.4 · B3 → 2.3, 2.8 · B4 → 2.8, 2.3 · F1 → 2.3 · F2 → 1.3 · F3 → 2.8 · F4 to F8 → 2.3 · F9 → 2.5 · F10 → 2.11 · F11 → 2.3 · F12 → 2.5 · S1 → 1.5, 2.3 · S2 → 1.3 · S3 → 2.3 · S4 → Goal · rule → 2.11 |
