# DT-19 — clean-architecture refactor of the toolkit (behavior unchanged)

Status: Approved — ready for development (decisions Q1–Q5 taken by the session with the planner's recommendations, Arnold's rule "no questions, keep going", 2026-12-18).

Written by the `planner` agent, saved here in condensed form. Tickets: DT-19a back-end (branch `refactor/DT-19a-backend-clean-architecture`, based on `chore/DT-18-dev-tooling` until DT-18 is merged), DT-19b front-end (stacked on DT-19a; split into three tickets, see Q4).

## Decisions

- **D1** No new top-level folder under `toolkit/` (a design may have a space named `core` or `app`; the server looks URLs up in `toolkit/` first). Layers live inside `toolkit/tools/` (back-end) and `toolkit/lib/` (front-end and the shared core).
- **D2** Layout: `toolkit/lib/core/` shared pure core (spaces, wireframe, diagram, markdown; relative imports only, no DOM, no `node:`); `toolkit/lib/app/` and `toolkit/lib/details/` (DT-19b); `toolkit/tools/core/` pure back-end rules; `toolkit/tools/app/` ports (JSDoc), errors, use cases per feature; `toolkit/tools/details/` adapters (fs, child process, Playwright, console, prompt), `http/` (server, routes), `cli/` (one module per command), `config/` (design discovery), `composition.mjs`. `toolkit/tools/<command>.mjs` stay as thin entry points.
- **D3** Dependencies: details → app, core, lib/core; app → core, lib/core; core → lib/core; lib/core → itself. No `node:` import in core or app. Enforced by `scripts/dev/check-layers.mjs` in L1.
- **D4** Public URLs and entry points are a contract: `/lib/runtime.js`, `component.js`, `interact.js`, `demo.css`, `runtime.css`, `favicon.svg`, `i18n/*.json`, `toolkit-tokens.css`; the four shared modules at their old paths become one-line `export *` façades; every `toolkit/tools/<command>.mjs`, `setup.mjs`, `paths.mjs` stay. The `*-store.mjs` modules are internal and deleted at the end of DT-19a; the shipped `design-toolkit` skill is updated in the same ticket.
- **D5** A use case is a class with one `execute`, ports injected by constructor; one file per feature (`toolkit/tools/app/<feature>/use-cases.mjs`) next to `ports.mjs` and `errors.mjs` (ADR-0001).
- **D6** File access goes through one design-scoped port `DesignFiles` (relative POSIX paths); the design folder layout is core knowledge (`toolkit/tools/core/layout.mjs`); one fs adapter confines every path; one in-memory fake serves app tests. Other ports: `ToolkitFiles`, `Clock`, `ProcessRunner` (args array, never a shell string), `Prompt`, `Browser`, `Output`.
- **D7** Errors keep today's text and status codes: core and app throw `DesignError` (code, params, message = today's exact text); routes answer `text/plain` with the message: write errors 400, GET with an id 404, unexpected 500 `Server error`. Key-based responses are a 0.2.0 Debt ticket.
- **D8** Strangler order: core extracted first and the old stores import it at once; app use cases proven with fakes while production still runs the stores; details rewires the server (3a) and the CLI (3b) and deletes the stores. L1 green after every commit.
- **D9** Characterization first: black-box tests pin the HTTP API and the CLI (`tests/e2e/`) before any move; they run unchanged through the refactor.

## Questions, resolved

- **Q1** Branch DT-19a from the DT-18 branch; pull request into `release/0.2.0` after the back-end side, the session's own browser smoke test standing in for the manual test (behavior unchanged); DT-19b stacked.
- **Q2** One generic `DesignFiles` port (ADR-0001).
- **Q3** Keep today's lexical path confinement (behavior unchanged); a security ticket for symlink/realpath in 0.2.0.
- **Q4** DT-19b split in three tickets (shell/board/runtime/Edit mode/measure; wireframes and architecture editors; documents/comments/themes/preferences), each planned from the frozen API.
- **Q5** Classes with `execute`, one file per feature.

## Local HTTP API (frozen by DT-19a)

Bound to 127.0.0.1; port: the last of `--port N`, `--port=N`, `-p N` and a bare `N`, else `PORT` when not empty, else 4300. JSON responses `application/json; charset=utf-8` + `cache-control: no-store`; errors `text/plain`. Same-origin guard on every write (Origin host equals Host, content-type `application/json`, else 403 `Forbidden`); body at most 20 000 characters; invalid JSON 400 `Bad request`; uncaught 500 `Server error`.
Routes: `/__comments` (GET list, POST 201 — also under `/__comments/<x>`, `/<id>` PATCH edit or status, DELETE, else 405), `/__styles` (PATCH), `/__texts` (GET, PATCH), `/__wireframes` and `/__diagrams` (GET list or `?id=`, PUT, POST move, DELETE), `/__shapes` (GET), `/__documents` (GET root or path, PUT, POST move, DELETE), `/__folders` (GET, POST create|rename|delete|move), `/__spaces` (GET, POST create|update|rename|delete|spec|move), `/__themes` (PATCH token, POST 201 create, PUT apply, else 405), static files (`toolkit/` → `content/ui/` → `content/`, directory serves `index.html`, `/favicon.ico` falls back to `/lib/favicon.svg`, 404 `Not found`). Each cell is pinned by `tests/e2e/http-api.test.mjs`.

## Units (DT-19a)

0. **Tests and tooling** (~1100 lines): e2e characterization (HTTP, CLI, setup, deliver, shoot when a browser exists), `check-layers.mjs` in L1, ADR-0001, `docs/ARCHITECTURE.md`, `docs/CONFORMITY-RULES.md`, conventions skill §2.
1. **Core** (~1000 + 800 tests): shared modules to `toolkit/lib/core/` + façades; pure rules of the stores and commands to `toolkit/tools/core/*` (errors, layout, comments, folders, styles, themes, texts, documents, spaces-config, journal, check-rules, delivery, server-args, setup); stores import them at once; legacy tests moved to `tests/core/`.
2. **App** (~1400 + 1100 tests): ports, use cases per feature, in-memory fakes, app tests.
3a. **Details: adapters + HTTP** (~900 + 500): fs/process/clock/prompt/output adapters, composition root, server and routes; contract suite adapter vs fake.
3b. **Details: CLI** (~1300 + 300): commands on use cases, stores deleted, shipped skill paths updated.
End of side: squash into one commit, `npm run check:dev`, `npm run test:e2e`, `npm run coverage`, end-of-side review, browser smoke test, pull request.

## Anticipated problems

Tests set `DEZAIGN_CONTENT` to a temp copy (this repository has a git-ignored `design/design.json` that discovery would pick); import-time state (CONTENT, OWNER, config) moves to the composition root; byte-identical messages and JSON formatting, UTC dates; filesystem errors on writes stay 400; 20 000-character body behavior characterized, not changed (Debt); `RelinkEmbedsUseCase` injected to avoid the wireframes/documents cycle; no locking (known); Windows POSIX paths converted in the adapter; browser-loaded `lib/core` modules use relative imports only; child processes with args arrays; package content checked by L1.

## Out of scope

Any behavior change, new route, new dependency, TypeScript, front-end modules other than the four shared ones.

## Progress (updated at the hand-off, 2026-12-18)

- DT-18 (tooling): done, one commit `48740d2`, PR #2 into `release/0.2.0` (open, not merged; Notion: À tester).
- DT-19a unit 0 (characterization tests, check-layers, ADR-0001, ARCHITECTURE, CONFORMITY-RULES CR-01..CR-04): committed (`be013b4`, `86c37f8`, then the `.dev-agents/` move `ea35c66`), PR #3 into `release/0.2.0` (stacked on #2). Round 1 of the guardians applied in full; **the round-2 verification of unit 0 has not run yet** (launch the guardians not CLEAN: conformity, test, reliability, with this plan and the review's correction brief: layers.mjs `import(` rule, docs corrections, hygiene of the e2e tests).
- Next: unit 1 (core), then 2 (app), 3a (details: adapters + HTTP), 3b (details: CLI), each with its review loop and one commit; then squash, `npm run test:e2e`, end-of-side review, browser smoke test, update PR #3. DT-19b (3 tickets) afterwards. Arnold asked to **pause after DT-19a** (no DT-19b without his go).
- Notion ticket DT-19 is "Partiellement livré" (Commits be013b4, 86c37f8). A Bug ticket records the 0.1.x defects found by the characterization tests (styles/themes writes fail on a missing path separator; `check` crash on missing tokens.css/DECISIONS.md; `deliver` leaks its temp clone; `migrate` has no dry-run; `init --agents <unknown>` leaves the folder).
- Layout rule (Arnold, 2026-12-18): everything for developing the toolkit is in `.dev-agents/` (skills, agents, models.json, hooks); `.agents/` holds only the shipped files. Launch agents with "Read `.dev-agents/agents/<name>.md` …"; the hook `.dev-agents/hooks/agent-tier.mjs` enforces the model of the tier (strong → opus, fast → sonnet).
- Working rules from Arnold: no questions (the decision proxy decides; Q1–Q5 already answered above), test the interface yourself, move on without waiting; pause after this ticket.

## Unit 1 (core): state and discoveries (2026-12-18)

- Code: the shared pure modules are in `toolkit/lib/core/` (façades at the old URLs); the pure rules of comments, texts, themes, styles, folders, documents, journal, spaces (`spaces-config`, `space-spec`, `component-registry`), canvases, server arguments, delivery and setup are in `toolkit/tools/core/`, with the helpers `tree`, `css` and `errors`. The stores, `deliver.mjs`, `setup.mjs`, `serve.mjs` and `journal.mjs` call them; `toolkit/tools/legacy-error.mjs` turns a `DesignError` back into the plain `Error` of 0.1.x (deleted in unit 3b).
- **Not in unit 1, moved to unit 2** (decision of the session): `core/layout.mjs` (the layout of the design folder) and the rules of `check.mjs`. They only make sense with the `DesignFiles` port and the check use case, which unit 2 writes; `check.mjs` mixes its rules with its file reads.
- Round 1 of the guardians (clean architecture lite, conformity, reliability, test) found one To fix of substance in each: the hidden clock in `lib/core`, the order of checks, HTTP content types in core, `deliver` swallowing every error, and the tests (CR-03, coverage of `lib/core`, mutants). The decision proxy decided (Notion "Décisions du décideur", 4 rows): (Q1) `today` becomes a required argument of `normalize` (wireframe: `normalize(input, today)`, diagram: `normalize(input, shapeIds, today)`); (Q2) the refusal of a non-string token value is restored as in 0.1.x (a TypeError exactly where 0.1.x trimmed it); (Q3) the order of the checks of 0.1.x is restored (input first, then the file); (Q4) all Suggestions applied, except the `$` replacement problem (kept, documented in ARCHITECTURE "Known limits", a Bug ticket for 0.2.0).
- **Small front-end contract fix, allowed by the global rule and said here**: the four browser call sites of `normalize` now pass today's date (`toolkit/wireframes/wireframes.js` ×2, `toolkit/architecture/architecture.js` ×2). Behavior is unchanged. DT-19b should replace them by its own clock.
- New rules: CR-05 to CR-10 (`docs/CONFORMITY-RULES.md`); CR-05 is enforced by `check-layers`.
- **Debt (Suggestions kept, to ticket)**: `journal.frontMatter` returns fields or `{ invalid }` (a key named `invalid` is ambiguous: return a discriminated shape); `core/setup.mjs` shares its name with the entry point (rename `setup-rules.mjs`); user-facing CLI wording sits in core messages (move to `details` with the error keys, 0.2.0); the core functions mutate their arguments as 0.1.x did (unit 2's use cases must copy or return); `moveEntry` checks the kind twice (remove the store's copy in 3b); JSDoc and typedefs are partial (`Comment`, `Space` done); a per-layer `npm run coverage -- core`; the `$` replacement bug; `normalize(input, shapeIds = null, today)` has a required parameter after an optional one and a missing `today` gives `updated: undefined` (take an options object or throw, when the caller moves to `app`).
