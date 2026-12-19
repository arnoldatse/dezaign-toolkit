# Architecture of the Dezaign Toolkit

The architecture of the toolkit itself (not of the designs it helps to make). The decisions are in `docs/adr/` (ADR-0001: layers inside `toolkit/lib/` and `toolkit/tools/`); the rules found by the guardians are in `docs/CONFORMITY-RULES.md`; the plan of the refactor is `docs/plans/2026-12-18-dt-19-clean-architecture-refactor.md`.

State: the target below is introduced by the refactor DT-19, unit by unit. Unit 1 (core) has landed: `toolkit/lib/core/` and `toolkit/tools/core/` hold the pure rules, and the stores call them through the temporary shim `toolkit/tools/legacy-error.mjs` (it turns a `DesignError` back into the plain `Error` of 0.1.x; it is deleted with the stores in unit 3b). The `app` and `details` layers do not exist yet: the stores, `serve.mjs` and the commands still do the file access and the wiring. The contract in "The local HTTP API" and the command line are the same before and after.

## What the toolkit is

A Node package (`dezaign-toolkit`, commands `dezaign-toolkit` and `dezaign`): a local server that serves the screens of the toolkit and the design of a project, writes the design folder on request, and a set of commands (check, shoot, status, comments, wireframes, diagrams, documents, deliver, migrate, init, adopt, skills). Plain JavaScript ES modules, Node >= 20.12, no framework, no build: the files are served and run as written. One runtime dependency, `playwright-core` (screenshots).

## Two sides

| Side | Where | What |
|---|---|---|
| Back-end | `toolkit/tools/`, `bin/`, and the DOM-free modules of `toolkit/lib/` shared with Node | the server, the rules of the design folder, the commands |
| Front-end | the screens `toolkit/<screen>/`, the DOM modules and custom elements of `toolkit/lib/`, the CSS, `toolkit/lib/i18n/` | what runs in the browser |

Back-end first, then front-end (DT-19a, then DT-19b). Inside a side, one layer at a time, lowest first.

## Layers (target)

| Layer | Folder | Holds | May import |
|---|---|---|---|
| shared core | `toolkit/lib/core/` | the pure modules shared by the browser and Node: spaces, wireframe, diagram, markdown | itself, by relative paths only |
| back-end core | `toolkit/tools/core/` | pure rules: errors, comments, folders, styles, themes, texts, documents, spaces (`spaces-config`, `space-spec`, `component-registry`), canvases (wireframe and diagram ids, list rows, shape error texts), journal, delivery, server arguments, setup, and the shared helpers `tree` and `css`; the layout of the design folder and the check rules come with the use cases of unit 2 | `tools/core`, `lib/core` |
| back-end app | `toolkit/tools/app/` | per feature: ports (`ports.mjs`, JSDoc), errors (`errors.mjs`), use cases (`use-cases.mjs`, classes with one `execute`) | `tools/app`, `tools/core`, `lib/core` |
| back-end details | `toolkit/tools/details/` | adapters (file system, child processes, Playwright, console, prompt, clock), `http/` (server, routes), `cli/` (one module per command), `config/` (design discovery), the composition root | everything below, and the files of `toolkit/` in no layer |
| front-end app, details | `toolkit/lib/app/`, `toolkit/lib/details/` | designed by DT-19b | `lib/app`, `lib/core` (and `lib/details` for details) |

Entry points stay where they are: `toolkit/tools/<command>.mjs`, `setup.mjs`, `paths.mjs`, `bin/dezaign.mjs`. The four shared modules keep their old URLs (`/lib/spaces.js`, `wireframe.js`, `diagram.js`, `markdown.js`) as one-line `export *` façades of `toolkit/lib/core/`. The public URLs `/lib/runtime.js`, `component.js`, `interact.js`, `demo.css`, `runtime.css`, `favicon.svg`, `i18n/*.json` and `toolkit-tokens.css` are a contract with installed designs and do not move.

### Dependency rules

- `details` depends on `app`, `core` and `lib/core`; `app` on `core` and `lib/core`; `core` on `lib/core`; `lib/core` on itself. Nothing depends on a layer above it.
- No `node:` import and no package in a `core` or an `app`. `lib/core` imports by relative paths only and uses no `document`, `window` nor `fetch(`.
- The rules are enforced by `scripts/dev/check-layers.mjs` (rules in `scripts/dev/lib/layers.mjs`), part of L1 (`npm run check:dev`). A file in no layer is not judged.

### Ports (back-end app)

| Port | Role |
|---|---|
| `DesignFiles` | the design folder, by relative POSIX paths: list, read, write, remove, move, exists; one adapter confines every path to the folder |
| `ToolkitFiles` | the toolkit's own files (the base shapes) |
| `Clock` | today's date (UTC), so that the dates are testable |
| `ProcessRunner` | git, gh, glab: a program and an array of arguments, never a shell string |
| `Prompt` | the questions of a command (`--yes` answers them) |
| `Browser` | the screenshots (Playwright: Chrome, then Edge, or `DESIGN_BROWSER`) |
| `Output` | what a command prints |

The layout of the design folder (where the pages, the wireframes, the diagrams, the documents, the texts are) is knowledge of the core (`toolkit/tools/core/layout.mjs`). One in-memory fake of `DesignFiles` serves the tests of the app layer; a contract suite runs against the fake and the real adapter.

### Errors

The core and the app throw `DesignError` (a code, its parameters, and a message equal to the text of 0.1.x). The HTTP routes answer `text/plain` with the message: 400 when a write fails, 404 when a read of an id fails, 500 `Server error` for the rest. Error keys translated by the screens are a 0.2.0 Debt ticket.

## The design folder

Found by `toolkit/tools/paths.mjs`: `DEZAIGN_CONTENT`, else the first `design/design.json` (a package install), `content/design.json` next to a `toolkit/` (the cloned layout) or `design.json` from the current folder up, else `content/` of the package. It holds `design.json`, `comments.json`, `ui/` (pages, components, tokens, styles, i18n, spec, wireframes, changes, `DECISIONS.md`), `architecture/` (diagrams, docs, shapes) and `documents/`. A change of its layout or of a file format comes with `dezaign migrate` or a clear message.

## The local HTTP API

Started by `dezaign serve` (`toolkit/tools/serve.mjs`). Frozen by DT-19a: `tests/e2e/http-api.test.mjs` pins every cell below, and the refactor must keep them all.

**Binding and port.** Bound to `127.0.0.1` only. Port: the last of `--port N`, `--port=N`, `-p N` and a bare `N` on the command line (a trailing `--port` with no value counts as none); else the `PORT` variable when it is not empty; else 4300. An invalid port prints `The port must be a whole number from 1 to 65535: npm run serve -- --port 4400` (exit 1); a port in use prints `Port N is already used: choose another one (npm run serve -- --port N+1)` (exit 1). On start it prints `Design served on http://localhost:N/ (the board; the comments are /comments/, the preferences /preferences/)`.

**Answers.** A JSON answer is `application/json; charset=utf-8` with `cache-control: no-store`. An error is `text/plain; charset=utf-8` with the text alone and no cache header. An error text is today's text of the failing rule (see ADR-0001, D7).

**Writes.** Every write (every method but GET of a listed route) first passes the same-origin guard: the `Origin` header must be present, its host must equal the `Host` header, and the `Content-Type` must start with `application/json`; otherwise `403 Forbidden`. The body is read up to 20 000 characters (one more closes the connection with no answer); a body that is not JSON, or JSON that is false (`null`, `0`, `""`), is `400 Bad request`. An `Origin` that is not a URL, or any uncaught error, is `500 Server error`. A write that fails in the rules is `400` with the text of the problem.

| Route | Method and input | Success | Errors |
|---|---|---|---|
| `/__comments` (and any path under it for GET) | GET | 200, the list | |
| | POST `{ body, page, state?, lang?, anchor? }` (also under `/__comments/<x>`, known limit) | 201, the comment | 400 `A comment needs a text`, `A comment needs the page path` |
| | PATCH `/__comments/<id>` `{ body }` (text, open only) or `{ status, note? }` | 200, the comment | 400 `Only an open comment can be changed: reopen it first`, `Status must be open or resolved or done`, `No comment <id>` |
| | DELETE `/__comments/<id>` `{}` | 200, the removed comment | 400 `No comment <id>` |
| | any other method or path | | 405 `Method not allowed` |
| `/__styles` | PATCH `{ file, selector, property, value }` | 200, the same four fields | 400 `Not an editable stylesheet: …`, `Only a single class selector can be edited: …`, `Not a CSS property: …`, `Not an acceptable value: …`; other methods 403 |
| `/__texts` | GET `?key=<key>&space=<space>` | 200 `{ key, forms, languages, defaultLanguage, values, level, uses }` | 404 `Not a text key: …`, `Unknown text key: …`, a bad space |
| | PATCH `{ lang, key, value, space? }` | 200 `{ lang, key, value, before, level }` | 400 `Not a language of the design: …`, `Not a text key: …`, `A text cannot be empty, longer than 2000 characters, or hold control characters`, `Unknown text key: … (an agent adds new keys)`, `The placeholders must stay {…}` |
| `/__wireframes`, `/__diagrams` | GET | 200, the list | |
| | GET `?id=<id>` | 200, the item | 404 `Not a wireframe id: …` / `Not a diagram id: …`, or the file system error when the item is not there |
| | PUT `{ wireframe }` / `{ diagram }` | 200, the item normalized (JSON and SVG written) | 400 `The id must be kebab-case …` |
| | POST `{ from, to }` | 200, the moved item; the documents that show it follow | 400 `<to> already exists`, file system error |
| | DELETE `{ id }` | 200 `{ id }` | 400 `Not a wireframe id: …` / `Not a diagram id: …` |
| `/__shapes` | any method, no guard | 200, every shape (base and project) | |
| `/__documents` | GET `?root=documents` (default) or `architecture/docs` | 200 `[{ path, title, folder, updated }]` | 404 `Not a documents folder: …` |
| | GET `?path=<path>` | 200 `{ path, text }` | 404 `Not a document path: …`, file system error |
| | PUT `{ path, text, create? }` | 200 `{ path }` (final newline added; `create` refuses an existing file) | 400 `Not a document path: …`, `<path> already exists`, `A document is at most 2 MB` |
| | POST `{ from, to }` | 200 `{ path }`; its links to canvases follow | 400 `<to> already exists`, file system error |
| | DELETE `{ path }` | 200 `{ path }`, even when it was not there | 400 `Not a document path: …` |
| `/__folders` | GET `?area=<part>&space=<space>` (wireframes, diagrams, documents, architecture-docs, pages, components) | 200, the folders | 404 `Not a part with folders: …` |
| | POST `{ area, action: create \| rename \| delete \| move, path, to, id, space }` | 200 `{ folder }` or `{ id }` | 400 `Unknown action: …`, `The folder … already exists`, `No folder …`, `The folder … is not empty …`, … |
| `/__spaces` | GET | 200, the spaces with their files | |
| | POST `{ action: create \| update \| rename \| delete \| spec \| move, … }` | 200, `{ id }`, the space, or `{ id, space, texts, kept }` | 400 `Unknown action: …`, `The space … already exists`, `No space …`, `The space … is not empty: …`, … |
| `/__themes` | PATCH `{ theme, name, value, space? }` | 200, the token | 400 `Not a token name: …`, `Not an acceptable value: …`, `No theme …`, with a space `No space …` or `No token <name> in the tokens of <space>: add it in a tokens.css first` |
| | POST `{ id, title, from? }` | 201 `{ id, title }` | 400 `A theme id is lowercase letters, digits and dashes`, `The theme … exists` |
| | PUT `{ id }` | 200 `{ theme }` | 400 `No theme …` |
| | any other method (with the guard passed) | | 405 `Method not allowed` |
| any other path | GET, and any method | the file, looked up in `toolkit/`, then `<design>/ui/`, then `<design>/`; a folder serves its `index.html` (with or without the final slash); `/favicon.ico` falls back to `/lib/favicon.svg` | 404 `Not found` |

Static files: `.html`, `.css`, `.js`, `.mjs`, `.json` (with `charset=utf-8`), `.svg`, `.png`, `.jpg`, `.webp`, `.woff2`; every other extension (`.md`, `.txt`) is `application/octet-stream`. `cache-control: no-store`. A path that leaves the three folders is 404; a malformed percent-escape is `500 Server error`.

## Known limits of 0.1.x (characterized, kept by the refactor, ticketed for 0.2.0)

- **Style and theme writes do nothing.** `styles-store.mjs` and `themes-store.mjs` build paths as `UI + file` where `UI` has no trailing separator (`…/uicomponents/button/button.css`, `…/uitokens/tokens.css`): `PATCH /__styles`, `PATCH` and `POST /__themes` answer `400` with the file system error. A token of a space answers 400 `No token <name> in the tokens of <space>: add it in a tokens.css first` when no token of the chain has that name, and fails the same way on the path when one has. (`PUT /__themes` works: it writes `design.json`.)
- **No locking.** Two writes at the same moment on the same file can lose one: every store reads, changes and writes the whole file.
- **The body limit is 20 000 characters**, counted on the decoded text: a longer body closes the connection with no answer, so a large wireframe or diagram cannot be saved through the API (a document body is limited to 2 MB by the rules, but the 20 000 limit comes first).
- **The guard compares `Origin` with `Host` only**: a client that controls both headers passes it. The server listens on the loopback only.
- **Paths are confined lexically**, not by `realpath`: a symbolic link inside the design folder can lead out of it.
- **File system errors reach the client as they are**, with the absolute path of the file, as the text of a 400 or 404.
- **`GET /__comments/<anything>` and `/__commentsXYZ` list the comments**, and `POST /__comments/<x>` adds a comment like `POST /__comments`; static files answer any method.
- **`deliver` can leave its temporary clone behind**: `fail()` calls `process.exit` inside the `try`/`finally` that removes the `dezaign-deliver-*` folder of the temporary folder, so a refused delivery (the developers' copy changed, a git error) never cleans it.
- **An unknown `--agents` of `init` is refused after the design folder was written**, which stays.
- **A `# Architecture of the Dezaign Toolkit

The architecture of the toolkit itself (not of the designs it helps to make). The decisions are in `docs/adr/` (ADR-0001: layers inside `toolkit/lib/` and `toolkit/tools/`); the rules found by the guardians are in `docs/CONFORMITY-RULES.md`; the plan of the refactor is `docs/plans/2026-12-18-dt-19-clean-architecture-refactor.md`.

State: the target below is introduced by the refactor DT-19, unit by unit. Unit 1 (core) has landed: `toolkit/lib/core/` and `toolkit/tools/core/` hold the pure rules, and the stores call them through the temporary shim `toolkit/tools/legacy-error.mjs` (it turns a `DesignError` back into the plain `Error` of 0.1.x; it is deleted with the stores in unit 3b). The `app` and `details` layers do not exist yet: the stores, `serve.mjs` and the commands still do the file access and the wiring. The contract in "The local HTTP API" and the command line are the same before and after.

## What the toolkit is

A Node package (`dezaign-toolkit`, commands `dezaign-toolkit` and `dezaign`): a local server that serves the screens of the toolkit and the design of a project, writes the design folder on request, and a set of commands (check, shoot, status, comments, wireframes, diagrams, documents, deliver, migrate, init, adopt, skills). Plain JavaScript ES modules, Node >= 20.12, no framework, no build: the files are served and run as written. One runtime dependency, `playwright-core` (screenshots).

## Two sides

| Side | Where | What |
|---|---|---|
| Back-end | `toolkit/tools/`, `bin/`, and the DOM-free modules of `toolkit/lib/` shared with Node | the server, the rules of the design folder, the commands |
| Front-end | the screens `toolkit/<screen>/`, the DOM modules and custom elements of `toolkit/lib/`, the CSS, `toolkit/lib/i18n/` | what runs in the browser |

Back-end first, then front-end (DT-19a, then DT-19b). Inside a side, one layer at a time, lowest first.

## Layers (target)

| Layer | Folder | Holds | May import |
|---|---|---|---|
| shared core | `toolkit/lib/core/` | the pure modules shared by the browser and Node: spaces, wireframe, diagram, markdown | itself, by relative paths only |
| back-end core | `toolkit/tools/core/` | pure rules: errors, comments, folders, styles, themes, texts, documents, spaces (`spaces-config`, `space-spec`, `component-registry`), canvases (wireframe and diagram ids, list rows, shape error texts), journal, delivery, server arguments, setup, and the shared helpers `tree` and `css`; the layout of the design folder and the check rules come with the use cases of unit 2 | `tools/core`, `lib/core` |
| back-end app | `toolkit/tools/app/` | per feature: ports (`ports.mjs`, JSDoc), errors (`errors.mjs`), use cases (`use-cases.mjs`, classes with one `execute`) | `tools/app`, `tools/core`, `lib/core` |
| back-end details | `toolkit/tools/details/` | adapters (file system, child processes, Playwright, console, prompt, clock), `http/` (server, routes), `cli/` (one module per command), `config/` (design discovery), the composition root | everything below, and the files of `toolkit/` in no layer |
| front-end app, details | `toolkit/lib/app/`, `toolkit/lib/details/` | designed by DT-19b | `lib/app`, `lib/core` (and `lib/details` for details) |

Entry points stay where they are: `toolkit/tools/<command>.mjs`, `setup.mjs`, `paths.mjs`, `bin/dezaign.mjs`. The four shared modules keep their old URLs (`/lib/spaces.js`, `wireframe.js`, `diagram.js`, `markdown.js`) as one-line `export *` façades of `toolkit/lib/core/`. The public URLs `/lib/runtime.js`, `component.js`, `interact.js`, `demo.css`, `runtime.css`, `favicon.svg`, `i18n/*.json` and `toolkit-tokens.css` are a contract with installed designs and do not move.

### Dependency rules

- `details` depends on `app`, `core` and `lib/core`; `app` on `core` and `lib/core`; `core` on `lib/core`; `lib/core` on itself. Nothing depends on a layer above it.
- No `node:` import and no package in a `core` or an `app`. `lib/core` imports by relative paths only and uses no `document`, `window` nor `fetch(`.
- The rules are enforced by `scripts/dev/check-layers.mjs` (rules in `scripts/dev/lib/layers.mjs`), part of L1 (`npm run check:dev`). A file in no layer is not judged.

### Ports (back-end app)

| Port | Role |
|---|---|
| `DesignFiles` | the design folder, by relative POSIX paths: list, read, write, remove, move, exists; one adapter confines every path to the folder |
| `ToolkitFiles` | the toolkit's own files (the base shapes) |
| `Clock` | today's date (UTC), so that the dates are testable |
| `ProcessRunner` | git, gh, glab: a program and an array of arguments, never a shell string |
| `Prompt` | the questions of a command (`--yes` answers them) |
| `Browser` | the screenshots (Playwright: Chrome, then Edge, or `DESIGN_BROWSER`) |
| `Output` | what a command prints |

The layout of the design folder (where the pages, the wireframes, the diagrams, the documents, the texts are) is knowledge of the core (`toolkit/tools/core/layout.mjs`). One in-memory fake of `DesignFiles` serves the tests of the app layer; a contract suite runs against the fake and the real adapter.

### Errors

The core and the app throw `DesignError` (a code, its parameters, and a message equal to the text of 0.1.x). The HTTP routes answer `text/plain` with the message: 400 when a write fails, 404 when a read of an id fails, 500 `Server error` for the rest. Error keys translated by the screens are a 0.2.0 Debt ticket.

## The design folder

Found by `toolkit/tools/paths.mjs`: `DEZAIGN_CONTENT`, else the first `design/design.json` (a package install), `content/design.json` next to a `toolkit/` (the cloned layout) or `design.json` from the current folder up, else `content/` of the package. It holds `design.json`, `comments.json`, `ui/` (pages, components, tokens, styles, i18n, spec, wireframes, changes, `DECISIONS.md`), `architecture/` (diagrams, docs, shapes) and `documents/`. A change of its layout or of a file format comes with `dezaign migrate` or a clear message.

## The local HTTP API

Started by `dezaign serve` (`toolkit/tools/serve.mjs`). Frozen by DT-19a: `tests/e2e/http-api.test.mjs` pins every cell below, and the refactor must keep them all.

**Binding and port.** Bound to `127.0.0.1` only. Port: the last of `--port N`, `--port=N`, `-p N` and a bare `N` on the command line (a trailing `--port` with no value counts as none); else the `PORT` variable when it is not empty; else 4300. An invalid port prints `The port must be a whole number from 1 to 65535: npm run serve -- --port 4400` (exit 1); a port in use prints `Port N is already used: choose another one (npm run serve -- --port N+1)` (exit 1). On start it prints `Design served on http://localhost:N/ (the board; the comments are /comments/, the preferences /preferences/)`.

**Answers.** A JSON answer is `application/json; charset=utf-8` with `cache-control: no-store`. An error is `text/plain; charset=utf-8` with the text alone and no cache header. An error text is today's text of the failing rule (see ADR-0001, D7).

**Writes.** Every write (every method but GET of a listed route) first passes the same-origin guard: the `Origin` header must be present, its host must equal the `Host` header, and the `Content-Type` must start with `application/json`; otherwise `403 Forbidden`. The body is read up to 20 000 characters (one more closes the connection with no answer); a body that is not JSON, or JSON that is false (`null`, `0`, `""`), is `400 Bad request`. An `Origin` that is not a URL, or any uncaught error, is `500 Server error`. A write that fails in the rules is `400` with the text of the problem.

| Route | Method and input | Success | Errors |
|---|---|---|---|
| `/__comments` (and any path under it for GET) | GET | 200, the list | |
| | POST `{ body, page, state?, lang?, anchor? }` (also under `/__comments/<x>`, known limit) | 201, the comment | 400 `A comment needs a text`, `A comment needs the page path` |
| | PATCH `/__comments/<id>` `{ body }` (text, open only) or `{ status, note? }` | 200, the comment | 400 `Only an open comment can be changed: reopen it first`, `Status must be open or resolved or done`, `No comment <id>` |
| | DELETE `/__comments/<id>` `{}` | 200, the removed comment | 400 `No comment <id>` |
| | any other method or path | | 405 `Method not allowed` |
| `/__styles` | PATCH `{ file, selector, property, value }` | 200, the same four fields | 400 `Not an editable stylesheet: …`, `Only a single class selector can be edited: …`, `Not a CSS property: …`, `Not an acceptable value: …`; other methods 403 |
| `/__texts` | GET `?key=<key>&space=<space>` | 200 `{ key, forms, languages, defaultLanguage, values, level, uses }` | 404 `Not a text key: …`, `Unknown text key: …`, a bad space |
| | PATCH `{ lang, key, value, space? }` | 200 `{ lang, key, value, before, level }` | 400 `Not a language of the design: …`, `Not a text key: …`, `A text cannot be empty, longer than 2000 characters, or hold control characters`, `Unknown text key: … (an agent adds new keys)`, `The placeholders must stay {…}` |
| `/__wireframes`, `/__diagrams` | GET | 200, the list | |
| | GET `?id=<id>` | 200, the item | 404 `Not a wireframe id: …` / `Not a diagram id: …`, or the file system error when the item is not there |
| | PUT `{ wireframe }` / `{ diagram }` | 200, the item normalized (JSON and SVG written) | 400 `The id must be kebab-case …` |
| | POST `{ from, to }` | 200, the moved item; the documents that show it follow | 400 `<to> already exists`, file system error |
| | DELETE `{ id }` | 200 `{ id }` | 400 `Not a wireframe id: …` / `Not a diagram id: …` |
| `/__shapes` | any method, no guard | 200, every shape (base and project) | |
| `/__documents` | GET `?root=documents` (default) or `architecture/docs` | 200 `[{ path, title, folder, updated }]` | 404 `Not a documents folder: …` |
| | GET `?path=<path>` | 200 `{ path, text }` | 404 `Not a document path: …`, file system error |
| | PUT `{ path, text, create? }` | 200 `{ path }` (final newline added; `create` refuses an existing file) | 400 `Not a document path: …`, `<path> already exists`, `A document is at most 2 MB` |
| | POST `{ from, to }` | 200 `{ path }`; its links to canvases follow | 400 `<to> already exists`, file system error |
| | DELETE `{ path }` | 200 `{ path }`, even when it was not there | 400 `Not a document path: …` |
| `/__folders` | GET `?area=<part>&space=<space>` (wireframes, diagrams, documents, architecture-docs, pages, components) | 200, the folders | 404 `Not a part with folders: …` |
| | POST `{ area, action: create \| rename \| delete \| move, path, to, id, space }` | 200 `{ folder }` or `{ id }` | 400 `Unknown action: …`, `The folder … already exists`, `No folder …`, `The folder … is not empty …`, … |
| `/__spaces` | GET | 200, the spaces with their files | |
| | POST `{ action: create \| update \| rename \| delete \| spec \| move, … }` | 200, `{ id }`, the space, or `{ id, space, texts, kept }` | 400 `Unknown action: …`, `The space … already exists`, `No space …`, `The space … is not empty: …`, … |
| `/__themes` | PATCH `{ theme, name, value, space? }` | 200, the token | 400 `Not a token name: …`, `Not an acceptable value: …`, `No theme …`, with a space `No space …` or `No token <name> in the tokens of <space>: add it in a tokens.css first` |
| | POST `{ id, title, from? }` | 201 `{ id, title }` | 400 `A theme id is lowercase letters, digits and dashes`, `The theme … exists` |
| | PUT `{ id }` | 200 `{ theme }` | 400 `No theme …` |
| | any other method (with the guard passed) | | 405 `Method not allowed` |
| any other path | GET, and any method | the file, looked up in `toolkit/`, then `<design>/ui/`, then `<design>/`; a folder serves its `index.html` (with or without the final slash); `/favicon.ico` falls back to `/lib/favicon.svg` | 404 `Not found` |

Static files: `.html`, `.css`, `.js`, `.mjs`, `.json` (with `charset=utf-8`), `.svg`, `.png`, `.jpg`, `.webp`, `.woff2`; every other extension (`.md`, `.txt`) is `application/octet-stream`. `cache-control: no-store`. A path that leaves the three folders is 404; a malformed percent-escape is `500 Server error`.

## Known limits of 0.1.x (characterized, kept by the refactor, ticketed for 0.2.0)

- **Style and theme writes do nothing.** `styles-store.mjs` and `themes-store.mjs` build paths as `UI + file` where `UI` has no trailing separator (`…/uicomponents/button/button.css`, `…/uitokens/tokens.css`): `PATCH /__styles`, `PATCH` and `POST /__themes` answer `400` with the file system error. A token of a space answers 400 `No token <name> in the tokens of <space>: add it in a tokens.css first` when no token of the chain has that name, and fails the same way on the path when one has. (`PUT /__themes` works: it writes `design.json`.)
- **No locking.** Two writes at the same moment on the same file can lose one: every store reads, changes and writes the whole file.
- **The body limit is 20 000 characters**, counted on the decoded text: a longer body closes the connection with no answer, so a large wireframe or diagram cannot be saved through the API (a document body is limited to 2 MB by the rules, but the 20 000 limit comes first).
- **The guard compares `Origin` with `Host` only**: a client that controls both headers passes it. The server listens on the loopback only.
- **Paths are confined lexically**, not by `realpath`: a symbolic link inside the design folder can lead out of it.
- **File system errors reach the client as they are**, with the absolute path of the file, as the text of a 400 or 404.
- **`GET /__comments/<anything>` and `/__commentsXYZ` list the comments**, and `POST /__comments/<x>` adds a comment like `POST /__comments`; static files answer any method.
- **`deliver` can leave its temporary clone behind**: `fail()` calls `process.exit` inside the `try`/`finally` that removes the `dezaign-deliver-*` folder of the temporary folder, so a refused delivery (the developers' copy changed, a git error) never cleans it.
- **An unknown `--agents` of `init` is refused after the design folder was written**, which stays.
 in a style or token value corrupts the stylesheet.** `editRule`, `setSharedToken` and `setSpaceToken` pass the value to `String.replace` as a replacement string, so a value such as ``# Architecture of the Dezaign Toolkit

The architecture of the toolkit itself (not of the designs it helps to make). The decisions are in `docs/adr/` (ADR-0001: layers inside `toolkit/lib/` and `toolkit/tools/`); the rules found by the guardians are in `docs/CONFORMITY-RULES.md`; the plan of the refactor is `docs/plans/2026-12-18-dt-19-clean-architecture-refactor.md`.

State: the target below is introduced by the refactor DT-19, unit by unit. Unit 1 (core) has landed: `toolkit/lib/core/` and `toolkit/tools/core/` hold the pure rules, and the stores call them through the temporary shim `toolkit/tools/legacy-error.mjs` (it turns a `DesignError` back into the plain `Error` of 0.1.x; it is deleted with the stores in unit 3b). The `app` and `details` layers do not exist yet: the stores, `serve.mjs` and the commands still do the file access and the wiring. The contract in "The local HTTP API" and the command line are the same before and after.

## What the toolkit is

A Node package (`dezaign-toolkit`, commands `dezaign-toolkit` and `dezaign`): a local server that serves the screens of the toolkit and the design of a project, writes the design folder on request, and a set of commands (check, shoot, status, comments, wireframes, diagrams, documents, deliver, migrate, init, adopt, skills). Plain JavaScript ES modules, Node >= 20.12, no framework, no build: the files are served and run as written. One runtime dependency, `playwright-core` (screenshots).

## Two sides

| Side | Where | What |
|---|---|---|
| Back-end | `toolkit/tools/`, `bin/`, and the DOM-free modules of `toolkit/lib/` shared with Node | the server, the rules of the design folder, the commands |
| Front-end | the screens `toolkit/<screen>/`, the DOM modules and custom elements of `toolkit/lib/`, the CSS, `toolkit/lib/i18n/` | what runs in the browser |

Back-end first, then front-end (DT-19a, then DT-19b). Inside a side, one layer at a time, lowest first.

## Layers (target)

| Layer | Folder | Holds | May import |
|---|---|---|---|
| shared core | `toolkit/lib/core/` | the pure modules shared by the browser and Node: spaces, wireframe, diagram, markdown | itself, by relative paths only |
| back-end core | `toolkit/tools/core/` | pure rules: errors, comments, folders, styles, themes, texts, documents, spaces (`spaces-config`, `space-spec`, `component-registry`), canvases (wireframe and diagram ids, list rows, shape error texts), journal, delivery, server arguments, setup, and the shared helpers `tree` and `css`; the layout of the design folder and the check rules come with the use cases of unit 2 | `tools/core`, `lib/core` |
| back-end app | `toolkit/tools/app/` | per feature: ports (`ports.mjs`, JSDoc), errors (`errors.mjs`), use cases (`use-cases.mjs`, classes with one `execute`) | `tools/app`, `tools/core`, `lib/core` |
| back-end details | `toolkit/tools/details/` | adapters (file system, child processes, Playwright, console, prompt, clock), `http/` (server, routes), `cli/` (one module per command), `config/` (design discovery), the composition root | everything below, and the files of `toolkit/` in no layer |
| front-end app, details | `toolkit/lib/app/`, `toolkit/lib/details/` | designed by DT-19b | `lib/app`, `lib/core` (and `lib/details` for details) |

Entry points stay where they are: `toolkit/tools/<command>.mjs`, `setup.mjs`, `paths.mjs`, `bin/dezaign.mjs`. The four shared modules keep their old URLs (`/lib/spaces.js`, `wireframe.js`, `diagram.js`, `markdown.js`) as one-line `export *` façades of `toolkit/lib/core/`. The public URLs `/lib/runtime.js`, `component.js`, `interact.js`, `demo.css`, `runtime.css`, `favicon.svg`, `i18n/*.json` and `toolkit-tokens.css` are a contract with installed designs and do not move.

### Dependency rules

- `details` depends on `app`, `core` and `lib/core`; `app` on `core` and `lib/core`; `core` on `lib/core`; `lib/core` on itself. Nothing depends on a layer above it.
- No `node:` import and no package in a `core` or an `app`. `lib/core` imports by relative paths only and uses no `document`, `window` nor `fetch(`.
- The rules are enforced by `scripts/dev/check-layers.mjs` (rules in `scripts/dev/lib/layers.mjs`), part of L1 (`npm run check:dev`). A file in no layer is not judged.

### Ports (back-end app)

| Port | Role |
|---|---|
| `DesignFiles` | the design folder, by relative POSIX paths: list, read, write, remove, move, exists; one adapter confines every path to the folder |
| `ToolkitFiles` | the toolkit's own files (the base shapes) |
| `Clock` | today's date (UTC), so that the dates are testable |
| `ProcessRunner` | git, gh, glab: a program and an array of arguments, never a shell string |
| `Prompt` | the questions of a command (`--yes` answers them) |
| `Browser` | the screenshots (Playwright: Chrome, then Edge, or `DESIGN_BROWSER`) |
| `Output` | what a command prints |

The layout of the design folder (where the pages, the wireframes, the diagrams, the documents, the texts are) is knowledge of the core (`toolkit/tools/core/layout.mjs`). One in-memory fake of `DesignFiles` serves the tests of the app layer; a contract suite runs against the fake and the real adapter.

### Errors

The core and the app throw `DesignError` (a code, its parameters, and a message equal to the text of 0.1.x). The HTTP routes answer `text/plain` with the message: 400 when a write fails, 404 when a read of an id fails, 500 `Server error` for the rest. Error keys translated by the screens are a 0.2.0 Debt ticket.

## The design folder

Found by `toolkit/tools/paths.mjs`: `DEZAIGN_CONTENT`, else the first `design/design.json` (a package install), `content/design.json` next to a `toolkit/` (the cloned layout) or `design.json` from the current folder up, else `content/` of the package. It holds `design.json`, `comments.json`, `ui/` (pages, components, tokens, styles, i18n, spec, wireframes, changes, `DECISIONS.md`), `architecture/` (diagrams, docs, shapes) and `documents/`. A change of its layout or of a file format comes with `dezaign migrate` or a clear message.

## The local HTTP API

Started by `dezaign serve` (`toolkit/tools/serve.mjs`). Frozen by DT-19a: `tests/e2e/http-api.test.mjs` pins every cell below, and the refactor must keep them all.

**Binding and port.** Bound to `127.0.0.1` only. Port: the last of `--port N`, `--port=N`, `-p N` and a bare `N` on the command line (a trailing `--port` with no value counts as none); else the `PORT` variable when it is not empty; else 4300. An invalid port prints `The port must be a whole number from 1 to 65535: npm run serve -- --port 4400` (exit 1); a port in use prints `Port N is already used: choose another one (npm run serve -- --port N+1)` (exit 1). On start it prints `Design served on http://localhost:N/ (the board; the comments are /comments/, the preferences /preferences/)`.

**Answers.** A JSON answer is `application/json; charset=utf-8` with `cache-control: no-store`. An error is `text/plain; charset=utf-8` with the text alone and no cache header. An error text is today's text of the failing rule (see ADR-0001, D7).

**Writes.** Every write (every method but GET of a listed route) first passes the same-origin guard: the `Origin` header must be present, its host must equal the `Host` header, and the `Content-Type` must start with `application/json`; otherwise `403 Forbidden`. The body is read up to 20 000 characters (one more closes the connection with no answer); a body that is not JSON, or JSON that is false (`null`, `0`, `""`), is `400 Bad request`. An `Origin` that is not a URL, or any uncaught error, is `500 Server error`. A write that fails in the rules is `400` with the text of the problem.

| Route | Method and input | Success | Errors |
|---|---|---|---|
| `/__comments` (and any path under it for GET) | GET | 200, the list | |
| | POST `{ body, page, state?, lang?, anchor? }` (also under `/__comments/<x>`, known limit) | 201, the comment | 400 `A comment needs a text`, `A comment needs the page path` |
| | PATCH `/__comments/<id>` `{ body }` (text, open only) or `{ status, note? }` | 200, the comment | 400 `Only an open comment can be changed: reopen it first`, `Status must be open or resolved or done`, `No comment <id>` |
| | DELETE `/__comments/<id>` `{}` | 200, the removed comment | 400 `No comment <id>` |
| | any other method or path | | 405 `Method not allowed` |
| `/__styles` | PATCH `{ file, selector, property, value }` | 200, the same four fields | 400 `Not an editable stylesheet: …`, `Only a single class selector can be edited: …`, `Not a CSS property: …`, `Not an acceptable value: …`; other methods 403 |
| `/__texts` | GET `?key=<key>&space=<space>` | 200 `{ key, forms, languages, defaultLanguage, values, level, uses }` | 404 `Not a text key: …`, `Unknown text key: …`, a bad space |
| | PATCH `{ lang, key, value, space? }` | 200 `{ lang, key, value, before, level }` | 400 `Not a language of the design: …`, `Not a text key: …`, `A text cannot be empty, longer than 2000 characters, or hold control characters`, `Unknown text key: … (an agent adds new keys)`, `The placeholders must stay {…}` |
| `/__wireframes`, `/__diagrams` | GET | 200, the list | |
| | GET `?id=<id>` | 200, the item | 404 `Not a wireframe id: …` / `Not a diagram id: …`, or the file system error when the item is not there |
| | PUT `{ wireframe }` / `{ diagram }` | 200, the item normalized (JSON and SVG written) | 400 `The id must be kebab-case …` |
| | POST `{ from, to }` | 200, the moved item; the documents that show it follow | 400 `<to> already exists`, file system error |
| | DELETE `{ id }` | 200 `{ id }` | 400 `Not a wireframe id: …` / `Not a diagram id: …` |
| `/__shapes` | any method, no guard | 200, every shape (base and project) | |
| `/__documents` | GET `?root=documents` (default) or `architecture/docs` | 200 `[{ path, title, folder, updated }]` | 404 `Not a documents folder: …` |
| | GET `?path=<path>` | 200 `{ path, text }` | 404 `Not a document path: …`, file system error |
| | PUT `{ path, text, create? }` | 200 `{ path }` (final newline added; `create` refuses an existing file) | 400 `Not a document path: …`, `<path> already exists`, `A document is at most 2 MB` |
| | POST `{ from, to }` | 200 `{ path }`; its links to canvases follow | 400 `<to> already exists`, file system error |
| | DELETE `{ path }` | 200 `{ path }`, even when it was not there | 400 `Not a document path: …` |
| `/__folders` | GET `?area=<part>&space=<space>` (wireframes, diagrams, documents, architecture-docs, pages, components) | 200, the folders | 404 `Not a part with folders: …` |
| | POST `{ area, action: create \| rename \| delete \| move, path, to, id, space }` | 200 `{ folder }` or `{ id }` | 400 `Unknown action: …`, `The folder … already exists`, `No folder …`, `The folder … is not empty …`, … |
| `/__spaces` | GET | 200, the spaces with their files | |
| | POST `{ action: create \| update \| rename \| delete \| spec \| move, … }` | 200, `{ id }`, the space, or `{ id, space, texts, kept }` | 400 `Unknown action: …`, `The space … already exists`, `No space …`, `The space … is not empty: …`, … |
| `/__themes` | PATCH `{ theme, name, value, space? }` | 200, the token | 400 `Not a token name: …`, `Not an acceptable value: …`, `No theme …`, with a space `No space …` or `No token <name> in the tokens of <space>: add it in a tokens.css first` |
| | POST `{ id, title, from? }` | 201 `{ id, title }` | 400 `A theme id is lowercase letters, digits and dashes`, `The theme … exists` |
| | PUT `{ id }` | 200 `{ theme }` | 400 `No theme …` |
| | any other method (with the guard passed) | | 405 `Method not allowed` |
| any other path | GET, and any method | the file, looked up in `toolkit/`, then `<design>/ui/`, then `<design>/`; a folder serves its `index.html` (with or without the final slash); `/favicon.ico` falls back to `/lib/favicon.svg` | 404 `Not found` |

Static files: `.html`, `.css`, `.js`, `.mjs`, `.json` (with `charset=utf-8`), `.svg`, `.png`, `.jpg`, `.webp`, `.woff2`; every other extension (`.md`, `.txt`) is `application/octet-stream`. `cache-control: no-store`. A path that leaves the three folders is 404; a malformed percent-escape is `500 Server error`.

## Known limits of 0.1.x (characterized, kept by the refactor, ticketed for 0.2.0)

- **Style and theme writes do nothing.** `styles-store.mjs` and `themes-store.mjs` build paths as `UI + file` where `UI` has no trailing separator (`…/uicomponents/button/button.css`, `…/uitokens/tokens.css`): `PATCH /__styles`, `PATCH` and `POST /__themes` answer `400` with the file system error. A token of a space answers 400 `No token <name> in the tokens of <space>: add it in a tokens.css first` when no token of the chain has that name, and fails the same way on the path when one has. (`PUT /__themes` works: it writes `design.json`.)
- **No locking.** Two writes at the same moment on the same file can lose one: every store reads, changes and writes the whole file.
- **The body limit is 20 000 characters**, counted on the decoded text: a longer body closes the connection with no answer, so a large wireframe or diagram cannot be saved through the API (a document body is limited to 2 MB by the rules, but the 20 000 limit comes first).
- **The guard compares `Origin` with `Host` only**: a client that controls both headers passes it. The server listens on the loopback only.
- **Paths are confined lexically**, not by `realpath`: a symbolic link inside the design folder can lead out of it.
- **File system errors reach the client as they are**, with the absolute path of the file, as the text of a 400 or 404.
- **`GET /__comments/<anything>` and `/__commentsXYZ` list the comments**, and `POST /__comments/<x>` adds a comment like `POST /__comments`; static files answer any method.
- **`deliver` can leave its temporary clone behind**: `fail()` calls `process.exit` inside the `try`/`finally` that removes the `dezaign-deliver-*` folder of the temporary folder, so a refused delivery (the developers' copy changed, a git error) never cleans it.
- **An unknown `--agents` of `init` is refused after the design folder was written**, which stays.
 `` or `, instead of an error list, when `ui/tokens/tokens.css` or `ui/DECISIONS.md` is missing.

## Tests

`tests/<layer>/` holds the unit tests of a layer (`npm run test:core`, `test:app`, `test:details`; a layer with its dependents: `test:from-core`, `test:from-app`); `tests/e2e/` the black-box tests of the HTTP API, the command line, the setup, the delivery and the screenshots (`npm run test:e2e`, on throw-away copies of the example design and of `tests/fixtures/designs/`); `tests/legacy/` the characterization of the 0.1.x helpers, moved to their layer as the code moves; `tests/tooling/` the rules of the development tools. Coverage (90 % of lines, functions and branches) applies to the files listed in `tests/coverage-scope.json`; each refactored layer adds its files. L1 is `npm run check:dev`.
` pastes text of the file into itself (the value rule allows `# Architecture of the Dezaign Toolkit

The architecture of the toolkit itself (not of the designs it helps to make). The decisions are in `docs/adr/` (ADR-0001: layers inside `toolkit/lib/` and `toolkit/tools/`); the rules found by the guardians are in `docs/CONFORMITY-RULES.md`; the plan of the refactor is `docs/plans/2026-12-18-dt-19-clean-architecture-refactor.md`.

State: the target below is introduced by the refactor DT-19, unit by unit. Unit 1 (core) has landed: `toolkit/lib/core/` and `toolkit/tools/core/` hold the pure rules, and the stores call them through the temporary shim `toolkit/tools/legacy-error.mjs` (it turns a `DesignError` back into the plain `Error` of 0.1.x; it is deleted with the stores in unit 3b). The `app` and `details` layers do not exist yet: the stores, `serve.mjs` and the commands still do the file access and the wiring. The contract in "The local HTTP API" and the command line are the same before and after.

## What the toolkit is

A Node package (`dezaign-toolkit`, commands `dezaign-toolkit` and `dezaign`): a local server that serves the screens of the toolkit and the design of a project, writes the design folder on request, and a set of commands (check, shoot, status, comments, wireframes, diagrams, documents, deliver, migrate, init, adopt, skills). Plain JavaScript ES modules, Node >= 20.12, no framework, no build: the files are served and run as written. One runtime dependency, `playwright-core` (screenshots).

## Two sides

| Side | Where | What |
|---|---|---|
| Back-end | `toolkit/tools/`, `bin/`, and the DOM-free modules of `toolkit/lib/` shared with Node | the server, the rules of the design folder, the commands |
| Front-end | the screens `toolkit/<screen>/`, the DOM modules and custom elements of `toolkit/lib/`, the CSS, `toolkit/lib/i18n/` | what runs in the browser |

Back-end first, then front-end (DT-19a, then DT-19b). Inside a side, one layer at a time, lowest first.

## Layers (target)

| Layer | Folder | Holds | May import |
|---|---|---|---|
| shared core | `toolkit/lib/core/` | the pure modules shared by the browser and Node: spaces, wireframe, diagram, markdown | itself, by relative paths only |
| back-end core | `toolkit/tools/core/` | pure rules: errors, comments, folders, styles, themes, texts, documents, spaces (`spaces-config`, `space-spec`, `component-registry`), canvases (wireframe and diagram ids, list rows, shape error texts), journal, delivery, server arguments, setup, and the shared helpers `tree` and `css`; the layout of the design folder and the check rules come with the use cases of unit 2 | `tools/core`, `lib/core` |
| back-end app | `toolkit/tools/app/` | per feature: ports (`ports.mjs`, JSDoc), errors (`errors.mjs`), use cases (`use-cases.mjs`, classes with one `execute`) | `tools/app`, `tools/core`, `lib/core` |
| back-end details | `toolkit/tools/details/` | adapters (file system, child processes, Playwright, console, prompt, clock), `http/` (server, routes), `cli/` (one module per command), `config/` (design discovery), the composition root | everything below, and the files of `toolkit/` in no layer |
| front-end app, details | `toolkit/lib/app/`, `toolkit/lib/details/` | designed by DT-19b | `lib/app`, `lib/core` (and `lib/details` for details) |

Entry points stay where they are: `toolkit/tools/<command>.mjs`, `setup.mjs`, `paths.mjs`, `bin/dezaign.mjs`. The four shared modules keep their old URLs (`/lib/spaces.js`, `wireframe.js`, `diagram.js`, `markdown.js`) as one-line `export *` façades of `toolkit/lib/core/`. The public URLs `/lib/runtime.js`, `component.js`, `interact.js`, `demo.css`, `runtime.css`, `favicon.svg`, `i18n/*.json` and `toolkit-tokens.css` are a contract with installed designs and do not move.

### Dependency rules

- `details` depends on `app`, `core` and `lib/core`; `app` on `core` and `lib/core`; `core` on `lib/core`; `lib/core` on itself. Nothing depends on a layer above it.
- No `node:` import and no package in a `core` or an `app`. `lib/core` imports by relative paths only and uses no `document`, `window` nor `fetch(`.
- The rules are enforced by `scripts/dev/check-layers.mjs` (rules in `scripts/dev/lib/layers.mjs`), part of L1 (`npm run check:dev`). A file in no layer is not judged.

### Ports (back-end app)

| Port | Role |
|---|---|
| `DesignFiles` | the design folder, by relative POSIX paths: list, read, write, remove, move, exists; one adapter confines every path to the folder |
| `ToolkitFiles` | the toolkit's own files (the base shapes) |
| `Clock` | today's date (UTC), so that the dates are testable |
| `ProcessRunner` | git, gh, glab: a program and an array of arguments, never a shell string |
| `Prompt` | the questions of a command (`--yes` answers them) |
| `Browser` | the screenshots (Playwright: Chrome, then Edge, or `DESIGN_BROWSER`) |
| `Output` | what a command prints |

The layout of the design folder (where the pages, the wireframes, the diagrams, the documents, the texts are) is knowledge of the core (`toolkit/tools/core/layout.mjs`). One in-memory fake of `DesignFiles` serves the tests of the app layer; a contract suite runs against the fake and the real adapter.

### Errors

The core and the app throw `DesignError` (a code, its parameters, and a message equal to the text of 0.1.x). The HTTP routes answer `text/plain` with the message: 400 when a write fails, 404 when a read of an id fails, 500 `Server error` for the rest. Error keys translated by the screens are a 0.2.0 Debt ticket.

## The design folder

Found by `toolkit/tools/paths.mjs`: `DEZAIGN_CONTENT`, else the first `design/design.json` (a package install), `content/design.json` next to a `toolkit/` (the cloned layout) or `design.json` from the current folder up, else `content/` of the package. It holds `design.json`, `comments.json`, `ui/` (pages, components, tokens, styles, i18n, spec, wireframes, changes, `DECISIONS.md`), `architecture/` (diagrams, docs, shapes) and `documents/`. A change of its layout or of a file format comes with `dezaign migrate` or a clear message.

## The local HTTP API

Started by `dezaign serve` (`toolkit/tools/serve.mjs`). Frozen by DT-19a: `tests/e2e/http-api.test.mjs` pins every cell below, and the refactor must keep them all.

**Binding and port.** Bound to `127.0.0.1` only. Port: the last of `--port N`, `--port=N`, `-p N` and a bare `N` on the command line (a trailing `--port` with no value counts as none); else the `PORT` variable when it is not empty; else 4300. An invalid port prints `The port must be a whole number from 1 to 65535: npm run serve -- --port 4400` (exit 1); a port in use prints `Port N is already used: choose another one (npm run serve -- --port N+1)` (exit 1). On start it prints `Design served on http://localhost:N/ (the board; the comments are /comments/, the preferences /preferences/)`.

**Answers.** A JSON answer is `application/json; charset=utf-8` with `cache-control: no-store`. An error is `text/plain; charset=utf-8` with the text alone and no cache header. An error text is today's text of the failing rule (see ADR-0001, D7).

**Writes.** Every write (every method but GET of a listed route) first passes the same-origin guard: the `Origin` header must be present, its host must equal the `Host` header, and the `Content-Type` must start with `application/json`; otherwise `403 Forbidden`. The body is read up to 20 000 characters (one more closes the connection with no answer); a body that is not JSON, or JSON that is false (`null`, `0`, `""`), is `400 Bad request`. An `Origin` that is not a URL, or any uncaught error, is `500 Server error`. A write that fails in the rules is `400` with the text of the problem.

| Route | Method and input | Success | Errors |
|---|---|---|---|
| `/__comments` (and any path under it for GET) | GET | 200, the list | |
| | POST `{ body, page, state?, lang?, anchor? }` (also under `/__comments/<x>`, known limit) | 201, the comment | 400 `A comment needs a text`, `A comment needs the page path` |
| | PATCH `/__comments/<id>` `{ body }` (text, open only) or `{ status, note? }` | 200, the comment | 400 `Only an open comment can be changed: reopen it first`, `Status must be open or resolved or done`, `No comment <id>` |
| | DELETE `/__comments/<id>` `{}` | 200, the removed comment | 400 `No comment <id>` |
| | any other method or path | | 405 `Method not allowed` |
| `/__styles` | PATCH `{ file, selector, property, value }` | 200, the same four fields | 400 `Not an editable stylesheet: …`, `Only a single class selector can be edited: …`, `Not a CSS property: …`, `Not an acceptable value: …`; other methods 403 |
| `/__texts` | GET `?key=<key>&space=<space>` | 200 `{ key, forms, languages, defaultLanguage, values, level, uses }` | 404 `Not a text key: …`, `Unknown text key: …`, a bad space |
| | PATCH `{ lang, key, value, space? }` | 200 `{ lang, key, value, before, level }` | 400 `Not a language of the design: …`, `Not a text key: …`, `A text cannot be empty, longer than 2000 characters, or hold control characters`, `Unknown text key: … (an agent adds new keys)`, `The placeholders must stay {…}` |
| `/__wireframes`, `/__diagrams` | GET | 200, the list | |
| | GET `?id=<id>` | 200, the item | 404 `Not a wireframe id: …` / `Not a diagram id: …`, or the file system error when the item is not there |
| | PUT `{ wireframe }` / `{ diagram }` | 200, the item normalized (JSON and SVG written) | 400 `The id must be kebab-case …` |
| | POST `{ from, to }` | 200, the moved item; the documents that show it follow | 400 `<to> already exists`, file system error |
| | DELETE `{ id }` | 200 `{ id }` | 400 `Not a wireframe id: …` / `Not a diagram id: …` |
| `/__shapes` | any method, no guard | 200, every shape (base and project) | |
| `/__documents` | GET `?root=documents` (default) or `architecture/docs` | 200 `[{ path, title, folder, updated }]` | 404 `Not a documents folder: …` |
| | GET `?path=<path>` | 200 `{ path, text }` | 404 `Not a document path: …`, file system error |
| | PUT `{ path, text, create? }` | 200 `{ path }` (final newline added; `create` refuses an existing file) | 400 `Not a document path: …`, `<path> already exists`, `A document is at most 2 MB` |
| | POST `{ from, to }` | 200 `{ path }`; its links to canvases follow | 400 `<to> already exists`, file system error |
| | DELETE `{ path }` | 200 `{ path }`, even when it was not there | 400 `Not a document path: …` |
| `/__folders` | GET `?area=<part>&space=<space>` (wireframes, diagrams, documents, architecture-docs, pages, components) | 200, the folders | 404 `Not a part with folders: …` |
| | POST `{ area, action: create \| rename \| delete \| move, path, to, id, space }` | 200 `{ folder }` or `{ id }` | 400 `Unknown action: …`, `The folder … already exists`, `No folder …`, `The folder … is not empty …`, … |
| `/__spaces` | GET | 200, the spaces with their files | |
| | POST `{ action: create \| update \| rename \| delete \| spec \| move, … }` | 200, `{ id }`, the space, or `{ id, space, texts, kept }` | 400 `Unknown action: …`, `The space … already exists`, `No space …`, `The space … is not empty: …`, … |
| `/__themes` | PATCH `{ theme, name, value, space? }` | 200, the token | 400 `Not a token name: …`, `Not an acceptable value: …`, `No theme …`, with a space `No space …` or `No token <name> in the tokens of <space>: add it in a tokens.css first` |
| | POST `{ id, title, from? }` | 201 `{ id, title }` | 400 `A theme id is lowercase letters, digits and dashes`, `The theme … exists` |
| | PUT `{ id }` | 200 `{ theme }` | 400 `No theme …` |
| | any other method (with the guard passed) | | 405 `Method not allowed` |
| any other path | GET, and any method | the file, looked up in `toolkit/`, then `<design>/ui/`, then `<design>/`; a folder serves its `index.html` (with or without the final slash); `/favicon.ico` falls back to `/lib/favicon.svg` | 404 `Not found` |

Static files: `.html`, `.css`, `.js`, `.mjs`, `.json` (with `charset=utf-8`), `.svg`, `.png`, `.jpg`, `.webp`, `.woff2`; every other extension (`.md`, `.txt`) is `application/octet-stream`. `cache-control: no-store`. A path that leaves the three folders is 404; a malformed percent-escape is `500 Server error`.

## Known limits of 0.1.x (characterized, kept by the refactor, ticketed for 0.2.0)

- **Style and theme writes do nothing.** `styles-store.mjs` and `themes-store.mjs` build paths as `UI + file` where `UI` has no trailing separator (`…/uicomponents/button/button.css`, `…/uitokens/tokens.css`): `PATCH /__styles`, `PATCH` and `POST /__themes` answer `400` with the file system error. A token of a space answers 400 `No token <name> in the tokens of <space>: add it in a tokens.css first` when no token of the chain has that name, and fails the same way on the path when one has. (`PUT /__themes` works: it writes `design.json`.)
- **No locking.** Two writes at the same moment on the same file can lose one: every store reads, changes and writes the whole file.
- **The body limit is 20 000 characters**, counted on the decoded text: a longer body closes the connection with no answer, so a large wireframe or diagram cannot be saved through the API (a document body is limited to 2 MB by the rules, but the 20 000 limit comes first).
- **The guard compares `Origin` with `Host` only**: a client that controls both headers passes it. The server listens on the loopback only.
- **Paths are confined lexically**, not by `realpath`: a symbolic link inside the design folder can lead out of it.
- **File system errors reach the client as they are**, with the absolute path of the file, as the text of a 400 or 404.
- **`GET /__comments/<anything>` and `/__commentsXYZ` list the comments**, and `POST /__comments/<x>` adds a comment like `POST /__comments`; static files answer any method.
- **`deliver` can leave its temporary clone behind**: `fail()` calls `process.exit` inside the `try`/`finally` that removes the `dezaign-deliver-*` folder of the temporary folder, so a refused delivery (the developers' copy changed, a git error) never cleans it.
- **An unknown `--agents` of `init` is refused after the design folder was written**, which stays.
). Local and same-origin only. Fix for 0.2.0: pass a replacer function. Kept, because DT-19 changes no behavior.
- **`dezaign check` stops with a stack trace**, instead of an error list, when `ui/tokens/tokens.css` or `ui/DECISIONS.md` is missing.

## Tests

`tests/<layer>/` holds the unit tests of a layer (`npm run test:core`, `test:app`, `test:details`; a layer with its dependents: `test:from-core`, `test:from-app`); `tests/e2e/` the black-box tests of the HTTP API, the command line, the setup, the delivery and the screenshots (`npm run test:e2e`, on throw-away copies of the example design and of `tests/fixtures/designs/`); `tests/legacy/` the characterization of the 0.1.x helpers, moved to their layer as the code moves; `tests/tooling/` the rules of the development tools. Coverage (90 % of lines, functions and branches) applies to the files listed in `tests/coverage-scope.json`; each refactored layer adds its files. L1 is `npm run check:dev`.
