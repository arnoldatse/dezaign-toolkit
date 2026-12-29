# ADR-0001 — Layers inside `toolkit/lib/` and `toolkit/tools/`

- Status: accepted (2026-12-18, plan DT-19: decisions D1, D2, D3, D5, D6, D7)
- Ticket: DT-19 (clean-architecture refactor of the toolkit, behavior unchanged)
- Amended by ADR-0002 (2026-12-22): the toolkit is being converted to TypeScript and built into `dist/`; "nothing is built" no longer holds

## Context

(As the toolkit was at 0.1.x, before this decision.) The toolkit is plain JavaScript ES modules with no build step: the files of `toolkit/` are served and run as written. Until 0.1.x the code is not layered: the stores (`toolkit/tools/*-store.mjs`) mix the rules of the design folder, file access and error messages; the server (`serve.mjs`) mixes routing, the same-origin guard and the calls to the stores; the commands read their arguments and print in the same module. Four modules of `toolkit/lib/` (`spaces.js`, `wireframe.js`, `diagram.js`, `markdown.js`) are already pure and shared by the browser and Node.

The method asks for clean architecture (`core`, then `app`, then `details`) on each side. Two constraints shape where the layers can live:

- the server looks a URL up in `toolkit/` first, then in the design: a new top-level folder of `toolkit/` named `core` or `app` would shadow a space of that name in a design;
- nothing is built or bundled: what the browser loads must be reachable by relative imports, and what Node loads must not need a DOM.

## Decisions

The D numbers are those of the plan DT-19 (`docs/plans/2026-12-18-dt-19-clean-architecture-refactor.md`); D8 (strangler order) and D9 (characterization first) are in the plan only.

**D1. No new top-level folder under `toolkit/`.** The layers live inside `toolkit/tools/` (the Node side) and `toolkit/lib/` (the browser side and the core shared with Node).

**D2. Layout.**

- `toolkit/lib/core/`: the shared pure core (spaces, wireframe, diagram, markdown; with DT-19b: slug, folder-tree, design-parts, design-items, review-comment, token-levels, view-zoom, board-filter, frame-size, token-preview, page-state, style-target, measure, toolbar-mode, toolbar-place, canvas-geometry, next-id). Relative imports only; no DOM, no `node:`. `toolkit/lib/app/` and `toolkit/lib/details/` are for the front-end refactor (DT-19b).
- `toolkit/tools/core/`: the pure rules of the back-end (errors, comments, folders, styles, themes, texts, documents, spaces, canvases, journal, delivery, server arguments, setup, with the shared helpers `tree` and `css`; the design folder layout (`layout`) and the rules of the commands (`check-*`, `status`, `shots`, `migration`, `anchors`, `browser`, `design-location`) since DT-19a unit 2b). A core never reads the clock or randomness: the date comes in as a parameter (`Clock` port, D6), enforced by `scripts/dev/check-layers.mts`.
- `toolkit/tools/app/`: the ports (JSDoc), the errors and the use cases, one folder per feature; the helpers several features share in `toolkit/tools/app/shared/`.
- `toolkit/tools/details/`: the adapters (file system, child processes, Playwright, console, prompt), `http/` (server and routes), `cli/` (one module per command), `config/` (design discovery) and the composition root.
- `toolkit/tools/<command>.mjs`, `setup.mjs`, `paths.mjs` stay as thin entry points; the four shared modules of `toolkit/lib/` stay at their old paths as one-line `export *` façades of `toolkit/lib/core/`, because their URLs are public.

**D3. Dependency rule.** `details` depends on `app`, `core` and `lib/core`; `app` on `core` and `lib/core`; `core` on `lib/core`; `lib/core` on itself. No `node:` import in a `core` or an `app` (nor any package: they import layers only). `lib/core` imports by relative paths only and uses no `document`, `window` nor `fetch(`. The rule is enforced by `scripts/dev/check-layers.mts` (pure rules in `scripts/dev/lib/layers.mts`, tested in `tests/tooling/layers.test.mts`), part of L1 (`npm run check:dev`). It passes while a layer folder does not exist yet: each unit of the refactor adds its files under the rule.

_Amended on DT-19a unit 0 (2026-12-22): `lib/core` uses no `globalThis` nor `self` either, and no core or app, on either side, reads the clock or randomness (`new Date` without an argument, `Date.now(`, `Math.random(`: CR-05)._

**D4. Public URLs and entry points are a contract.** `/lib/runtime.js`, `component.js`, `interact.js`, `demo.css`, `runtime.css`, `favicon.svg`, `i18n/*.json` and `toolkit-tokens.css` are loaded by installed designs and do not move; the four shared modules at their old paths become one-line `export *` façades of `toolkit/lib/core/`; every `toolkit/tools/<command>.mjs`, `setup.mjs` and `paths.mjs` stay. The `*-store.mjs` modules are internal and are deleted at the end of DT-19a; the shipped skill `design-toolkit` is updated in the same ticket if a path it names moves.

**D5. A use case is a class with one `execute` method**, its ports given by the constructor, one file per feature: `toolkit/tools/app/<feature>/use-cases.mjs` next to that feature's `errors.mjs` (one factory per `DesignError` code the use cases raise themselves) and, only when the feature needs a port no other feature needs, its own `ports.mjs` (the shoot, the anchors, the delivery); the ports shared by the features are in `toolkit/tools/app/ports.mjs`. A feature imports no other feature at runtime: a use case of another feature is given by the constructor, typed by a type-only JSDoc import of its class; what several features share is in `toolkit/tools/app/shared/` (enforced by the layer check, CR-13). A use case never reads the environment, the clock or the file system itself.

_Amended on DT-19a unit 2 (2026-12-18): the shared ports file, `app/shared/` and the rule between features; the text first said every feature had its own `ports.mjs`._

_Amended on DT-72 (2026-12-23): a use case that another one injects may also have `plan` (reads and computes what `execute` will write) or `check` (refuses what `execute` would refuse), which write nothing: the caller runs them before its first write, folder or move. The `check` of a canvas covers the item itself, not the documents that show it: the caller plans those with `relinkEmbeds.plan`. A route or a command calls `execute` only, and there is no `dryRun` option._

**D6. File access goes through one generic port per root.** `DesignFiles` is design-scoped: it takes relative POSIX paths and nothing else (no leading slash, no empty segment, no `.`, `..` nor backslash; the root is `''`) and offers `read`, `write`, `makeFolder`, `list`, `kind`, `removeFile`, `removeFolder` and `move`, mirroring the file system of 0.1.x (the contract is in `toolkit/tools/app/ports.mjs`; it replaced the first draft's `remove` and `exists` on DT-19a unit 2), and the design folder's layout (where the pages, the wireframes, the documents are) is knowledge of the core (`toolkit/tools/core/layout.mjs`), not of the adapter. One file-system adapter confines every path to the design folder; one in-memory fake serves the tests of `app`. The other ports are `ToolkitFiles` (the toolkit's own files, such as the shapes: the reading part of `DesignFiles`), `Clock` (`today()` and `now()`), `FileDates` (per feature: the documents), `ProcessRunner` (an array of arguments, never a shell string), `Prompt`, `Browser` and `Output`.

**Amendment of D6 (2026-12-19, DT-19a unit 2b app).** The family of ports grew with the use cases of the commands: `ProjectFiles` (a folder tree that is not the design folder: the repository of `init` and `adopt`, a temporary clone, and the design folder when a command needs bytes: the grammar and answers of `DesignFiles` plus `readBytes`, `writeBytes` and `locate`), `PackageFiles` (a `ProjectFiles` rooted at the package that holds the toolkit), `TempFolders`, `FileTimes` (in place of the per-feature `FileDates`: the time of a file in milliseconds, the core `dayOf` makes the day), `Screenshots`, `Fingerprint`, `DesignChecker`, `RepositoryResolver`, `ProcessRunner` (without `show` the standard input is empty and closed, with `show` the terminal is inherited, the output is bounded, there is no timeout), `Prompt`, `Output`, `PreviewServer`, `Browser` and its narrowed sessions `ShotSession` and `AnchorSession`. The design folder is reached through `DesignFiles` (the design features), `ProjectFiles` (the delivery, for bytes) and `Screenshots` (the pictures of `shoot`). The shared ports and the browser typedefs are in `app/ports.mjs`; a feature's own ports stay in its `ports.mjs`.

**Amendment of D2, D5 and D6 (2026-12-22, DT-42b).** The sources of `tools/core`, `tools/app`, `tools/details`, the entry points and `bin/` are TypeScript: a file of theirs named `.mjs` in this document is written as `.mts` and compiled to that name (ADR-0002). The ports are interfaces and types instead of JSDoc, and a use case of another feature is typed with `import type`.

_Amended on DT-39 (2026-12-22): the confinement of the file adapters is no longer lexical only. They follow symbolic links and refuse what leads outside their folder, except for the repository `init`, `adopt` and `skills` set up (docs/ARCHITECTURE.md, Known limits)._

_Amended on DT-66 (2026-12-22): `DesignFiles` also has `readToEdit`, a `read` for a text that is written back or copied into a written file. It rejects bytes that are not UTF-8 text (`file-not-utf8`), because writing back what `read` gives would replace them for good._

_Amended on DT-72 (2026-12-23): `ProjectFiles` also has `readToEdit`, the same method with the same refusal, for the files `init` and `adopt` write back or copy._

**D7. Errors keep today's text and status codes.** The core and the app throw `DesignError` (a code, its parameters and a message equal to today's exact text). The HTTP routes answer `text/plain` with that message: 400 for a write that fails, 404 for a read of an id that fails, 500 `Server error` for anything unexpected. Answers built on error keys, translated by the screens, are a 0.2.0 Debt ticket (the contract is frozen by `tests/e2e/http-api.test.mts` until then).

_Amended on DT-19a unit 3a (2026-12-22): one exception to "with that message": for `file-missing` the HTTP routes give back the system text of 0.1.x, with the absolute path, and the rename text for a move (the error's `params.to`), in `toolkit/tools/details/http/error-text.mjs`; and the two route shapes answer every failure of their action with its text, a defect included, while the API is frozen (CR-06)._

_Amended on DT-19a unit 3b (2026-12-22): D2 names one composition root, there are three (`composition.mjs` for the design, `composition-commands.mjs` for the delivery and the setup, `composition-browser.mjs` for the commands that drive a browser), and `details/` also holds `browser/`; the module of D7 that gives the missing file's text is `toolkit/tools/details/error-text.mjs` (the routes and the commands share it)._

## Consequences

- Behavior does not change: the HTTP API and the command line are pinned by black-box tests (`tests/e2e/`) written before the first move, and run unchanged through the refactor, except where a deviation was accepted (docs/ARCHITECTURE.md, "Known limits"). Defects found while pinning them are recorded in `docs/ARCHITECTURE.md` ("Known limits") and kept, not fixed, in this ticket.
- A layer is tested alone (`npm run test:core`, `test:app`, `test:details`) and with the layers that depend on it (`npm run test:from-core`, `test:from-app`).
- The `*-store.mjs` modules are internal: they are replaced step by step (strangler order) and deleted at the end of DT-19a. The shipped skill `design-toolkit` is updated in the same ticket if a path it names moves.
- Plain JavaScript has no compiler to forbid a bad import: the layer check is the only guard, so it is part of L1 and its own rules are tested.
- A front-end `details` layer is unavoidably tied to the DOM; the browser modules that need none move to `lib/core` or `lib/app` where they can be tested in Node.

## Alternatives considered

- A top-level `toolkit/core/`, `toolkit/app/`, `toolkit/details/`: rejected (D1), a design may have a space with that name and the server serves `toolkit/` first.
- One port per file group (`ComponentFiles`, `DocumentFiles`, ...): rejected (D6), it would repeat the same path confinement in every adapter and multiply the fakes.
- Functions with a context object instead of classes: rejected (D5), the constructor makes the ports a use case needs visible and keeps the composition root the only place that wires them.

## Amendment (2026-12-23, DT-42d)

`/lib/dom.js` joins the public URLs of D4. Moving its source into a layer is left to DT-19b; the URL does not change.

## Amendment DT-19b (2026-12-23): the front-end layers

From the plan `docs/plans/2026-12-23-dt-19b-front-end-clean-architecture.md` (its decisions D3 to D7). Where the generic skill `clean-architecture-frontend` says otherwise, these differences are accepted.

- **A `ViewModel` per screen or mode, use cases as classes with one `execute`, repository ports, all without DOM** (D3). No exception types and no `ViewModelService` interface. The Measure mode has none: it writes nothing and asks nothing, its rules are in `core/measure` and its state is the element pinned in the page.
- **What a ViewModel calls**: a use case for everything that goes through the server, never a repository; the local ports (`Preferences`, `TabMemory`, `Notifier`, `ModeTools` (the switch of a mode, loaded when asked), the questions to the person and the wording of the view, `Today`, the address of the screen (`CanvasAddress`, `DiagramAddress`), the documents open in place of the drawing (`ArchitectureDocuments`)) directly, with no use case that would only pass the call on.
- **Files**: a feature is a folder `toolkit/lib/app/<feature>/` with `ports.ts` (its ports and its models), `use-cases.ts` (several use cases in one file) and `view-model.ts`, only those it needs. What every feature uses is in `lib/app/shared/` (`signal.ts`, `errors.ts`, `ports.ts`, `closed.ts`, `move-note.ts`, and the folder `canvas/`: what the two canvases share, `history.ts`, `zoom.ts`, `ports.ts`, `use-cases.ts` and `view-model.ts`, the abstract `CanvasViewModel` that the `wireframes` and `architecture` features extend). A feature imports another one for its types only (CR-13).
- **Composition**: classes are built only in `lib/details/screens/<screen>/<screen>-screen.ts`, in `design-session.ts`, and for the modes in `screens/modes/<mode>-mode.ts`. One module at a public address composes its own: `dom/tokens.ts` builds `ReadTokensUseCase` for `/lib/tokens.js`.
- **Signals instead of a lifecycle** (D6): a ViewModel says which parts to redraw through a `Signal`; there is no performing, successfully and performed cycle. A question to the person is one small port per feature, implemented by the view; no HTML in app. The app writes no text, only keys; it may receive one the view has already translated, to put it in a model (`sharedTitle`, `specTitle`), in the parameters of a notice (`rootName`) or in the memory of the tab (`movedNote`).
- **Views stay HTML strings and event delegation** (D5), in `lib/details/screens/`.
- **Models** (D7): the front-end has its own, in `lib/core` or beside its ports; the contract types of `toolkit/tools/` are imported only in `lib/details/http/`.
- **Errors**: a repository rejects with `RefusedError` (the server's text) or `UnreachableError` (the original message); a first read may give an empty value instead, as the port says. Who catches what is in section 2.4 of the plan.
- **Debt, on purpose** (D4): no abort-and-replace, no double-submission guard and no new error message, although the skill asks for them: they change the behaviour. One Debt ticket for later.
- **Outside the DOM**: `lib/details/http/` holds one client (`http-client.ts`: what each way of asking does of a refusal, of a server out of reach and of an answer that cannot be read) and one adapter per route group, with a mapper where an answer is read; `lib/details/storage/` holds `localStorage` and `sessionStorage`. Both receive what the browser gives (`fetch` in an arrow function, a `Storage`).
- **The DOM**: `lib/details/dom/` holds the shared browser modules (the toolkit's interface helpers, split into `ui-root`, `ui-html`, `dialogs`, `toast` and `close-mode` behind `ui.ts`; the shell, the folders, the tokens, the anchors, the toolkit's texts, `component`, `dom`, `notifier.ts` for the `Notifier` port). Their old addresses `/lib/<name>.js` are one-line `export *` façades. What runs on a page of a design alone has its screen folders: `lib/details/screens/runtime/` (the parts of `runtime.js`, which keeps their order) and `screens/toolbar/` (behind `toolbar.js`, which names what it gives), `screens/modes/` (the Edit, Measure and Comment modes, behind `editor.js`, `measure.js` and `comments.js`, which name what they give), and `dom/interact.ts` (behind `interact.js`, which only loads it: it gives nothing). `lib/details/screens/design-session.ts` is reached by the toolkit's screens only, through `dom/shell.ts`, `dom/folders.ts` and the folder of a screen (`board`, `frame`, `preferences` so far); never by the runtime, the toolbar, a mode, `interact` nor the spec page (`tests/tooling/design-session-reach.test.mts`).
- **Exceptions until a later unit of DT-19b** (the plan, "Left by P2 and P3"; `dom/tokens.ts` keeps `readSheet`, its own `fetch`, for the themes screen until P6): `dom/shell.ts` and `dom/folders.ts` import the composition `design-session.ts` instead of receiving what they use; `dom/ui-root.ts` and `dom/toolkit-i18n.ts` read `localStorage` themselves (under the keys of `storage/browser-preferences.ts`), and `toolkit-i18n.ts` fetches its dictionaries itself: these modules load on the pages of a design too, before and without any composition. `ui-root.ts` and `toolkit-i18n.ts` take the keys from the adapter's module, so a page that loads them loads it too. What loads on every page of a design, screenshots included, adds no module for this: `runtime.ts` (`design.lang`), `screens/runtime/states.ts` (`design.theme`) and `dom/interact.ts` (`design.lang`) write the key themselves (`tests/tooling/storage-keys.test.mts` compares them with the adapter's), and `screens/runtime/dictionary.ts` reads the texts with its own `fetch`, as `runtime.ts` does for `design.json` and `/__spaces`.
- **Layer rule (A13 of DT-42)**: only `lib/details/http/` imports from `toolkit/tools/` in `lib/details`, types only, from `tools/app` and `tools/core`, never `tools/details`; `lib/core` and `lib/app` import nothing of `toolkit/tools/`. A file of `lib/app` or `lib/details` imports by a relative path, never `/lib/…`, so that Node loads it for the tests.
- **Layer rule**: `lib/app` uses no `document`, `window`, `globalThis`, `self`, `localStorage`, `sessionStorage` nor `fetch(` (L1), and `tsconfig.pure.json` compiles it without DOM nor Node types.
