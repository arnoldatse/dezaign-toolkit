# Architecture of the Dezaign Toolkit

The architecture of the toolkit itself (not of the designs it helps to make). The decisions are in `docs/adr/` (ADR-0001: layers inside `toolkit/lib/` and `toolkit/tools/`; ADR-0002: TypeScript and the build); the rules found by the guardians are in `docs/CONFORMITY-RULES.md`; the plan of the refactor is `docs/plans/2026-12-18-dt-19-clean-architecture-refactor.md`, the plan of the conversion to TypeScript `docs/plans/2026-12-22-typescript-conversion.md`.

State: the back-end side of DT-19 (DT-19a) has landed: the pure rules are in `toolkit/lib/core/` and `toolkit/tools/core/`, the use cases in `toolkit/tools/app/` (tested on in-memory fakes of their ports), and `toolkit/tools/details/` holds the adapters, the composition roots, the HTTP server and the command modules (`cli/`). `toolkit/tools/<command>.mts`, `serve.mts`, `setup.mts`, `paths.mts` and `bin/dezaign.mts` are thin entry points; the stores of 0.1.x are gone. The contract in "The local HTTP API" and the command line are the same before and after, except where a deviation was accepted (Known limits). The front-end side (DT-19b) is not started. DT-42a and DT-42b: the build and the whole back-end (`toolkit/lib/core`, `toolkit/tools/`, `bin/`) are in TypeScript; the front-end is still JavaScript.

## What the toolkit is

A Node package (`dezaign-toolkit`, commands `dezaign-toolkit` and `dezaign`): a local server that serves the screens of the toolkit and the design of a project, writes the design folder on request, and a set of commands (check, shoot, status, comments, wireframes, diagrams, documents, deliver, migrate, init, adopt, skills). ES modules, Node >= 26, no framework. The back-end sources are TypeScript, the front-end ones are still JavaScript (ADR-0002); the compiled files keep the `.mjs` and `.js` names. The package is built in `dist/` (see "Build"). One runtime dependency, `playwright-core` (screenshots).

## Build

`npm run build` (`scripts/dev/build.mjs`, ADR-0002) stages the published package in `dist/`, git-ignored: `.mts` and `.ts` are compiled to `.mjs` and `.js` with their declarations at the same place, every other shipped file is copied as it is, and `package.json` loses `private`, `scripts` and `devDependencies`. `dist/` is synchronized, never emptied. The npm scripts, the tests, L1 and the publish workflow build first and run what is in `dist/`; the layer check reads the sources. L1 and the publish workflow check what `dist/` would publish with `npm run check:package` (an allow-list). A change of a file under `toolkit/` is served after the next build. Run from this repository, the engine is in `dist/` and the design in `content/` (or `design/`), so the toolkit counts as installed as a package: `deliver toolkit` is refused here. Started from `dist/` in a folder with no design around it, the engine falls back to `dist/content`, a copy: what is written there is lost at the next build. The npm scripts run from the repository root, so they work on `content/` or `design/`.

## Two sides

| Side | Where | What |
|---|---|---|
| Back-end | `toolkit/tools/`, `bin/`, and the DOM-free modules of `toolkit/lib/` shared with Node | the server, the rules of the design folder, the commands |
| Front-end | the screens `toolkit/<screen>/`, the DOM modules and custom elements of `toolkit/lib/`, the CSS, `toolkit/lib/i18n/` | what runs in the browser |

Back-end first, then front-end (DT-19a, then DT-19b). Inside a side, one layer at a time, lowest first.

## Layers (target)

| Layer | Folder | Holds | May import |
|---|---|---|---|
| shared core | `toolkit/lib/core/` | the pure modules shared by the browser and Node: spaces, wireframe, diagram, markdown (TypeScript), `shape-content.ts` (what a shape file may hold), and `design-config.ts`, the types of design.json | itself, by relative paths only |
| back-end core | `toolkit/tools/core/` | pure rules: errors, comments, folders, styles, themes, texts, documents, spaces (`spaces-config`, `space-spec`, `component-registry`), canvases (wireframe and diagram ids, list rows, shape error texts), journal, delivery, server arguments, setup, the address of a page on the local server (`page-url`), and the shared helpers `tree` and `css`; the layout of the design folder (`layout`: the names of its areas and files, written once (CR-18), and where the pictures go) and the rules of the commands (`check-design`, `check-texts`, `check-styles`, `check-canvases` and `check-upkeep` for `check`; `status`; `shots` for `shoot`; `migration`; `anchors`; `browser`; `design-location`) | `tools/core`, `lib/core` |
| back-end app | `toolkit/tools/app/` | the ports shared by the features (`ports.mts`, types only); per feature (`app/<feature>/`): use cases (`use-cases.mts`, classes with one `execute`, ports by constructor), errors (`errors.mts`, one factory per code), and its own `ports.mts` only for a port no other feature needs (`app/shoot/`, `app/anchors/`, `app/deliver/`); the helpers several features share in `app/shared/` (`files.mts`: paths, `exists`, the reads of a file that must be there, the one walk of a folder, design.json, JSON with its line endings; `names.mts`: the order of names; `folders.mts`: the `.gitkeep`; `preview.mts`: the server and the browser of one piece of work; `cleanup.mts`: work then clean-up without hiding the work's error) | `tools/app`, `tools/core`, `lib/core`; a feature imports its own folder, `app/shared/` and `app/ports.mts`, never another feature (an injected use case is typed by `import type`) |
| back-end details | `toolkit/tools/details/` | `fs/` (design, project and temporary folders, file times, the pictures, where symbolic links lead (`links`), the replacement of a file (`replace-file`), an action tried again (`retry`)), `system/` (clock, output, prompt, process runner), `http/` (server, route shapes, `routes/` by group, the preview server of the commands), `browser/` (the Playwright adapters), `config/` (design discovery), `cli/` (one module per command), the composition roots (`composition.mts` for the design; `composition-commands.mts` for the delivery and the setup; `composition-browser.mts` for the shoot and the anchors, the only one that loads Playwright) | everything below, and the files of `toolkit/` in no layer |
| front-end app, details | `toolkit/lib/app/`, `toolkit/lib/details/` | designed by DT-19b | `lib/app`, `lib/core` (and `lib/details` for details) |

Entry points stay where they are (compiled to the `.mjs` names of 0.1.x): `toolkit/tools/<command>.mts`, `anchors.mts`, `journal.mts`, `setup.mts`, `paths.mts`, `bin/dezaign.mts`. A command entry reads the folders from `paths.mts`, calls its module of `details/cli/` and ends on the error of 0.1.x (`details/cli/failure.mts`: a `DesignError` thrown on as a plain `Error`, a missing file as a plain `Error` with the system's text (its `code`, `errno`, `syscall` and `path` are not on it); a clean-up that failed too is one `clean-up also failed: <message>` line on the standard error each; `deliver:` and `dezaign:` prefixes for the delivery and the setup). The four shared modules keep their old URLs (`/lib/spaces.js`, `wireframe.js`, `diagram.js`, `markdown.js`) as one-line `export *` façades of `toolkit/lib/core/`. The public URLs `/lib/runtime.js`, `component.js`, `interact.js`, `demo.css`, `runtime.css`, `favicon.svg`, `i18n/*.json` and `toolkit-tokens.css` are a contract with installed designs and do not move.

### Dependency rules

- `details` depends on `app`, `core` and `lib/core`; `app` on `core` and `lib/core`; `core` on `lib/core`; `lib/core` on itself. Nothing depends on a layer above it.
- No `node:` import and no package in a `core` or an `app`. `lib/core` imports by relative paths only and uses no `document`, `window`, `globalThis`, `self` nor `fetch(`.
- No core or app reads the clock or randomness (`new Date` without an argument, `Date.now(`, `Math.random(`): the value comes in as a parameter (CR-05).
- Inside `tools/app`, a feature folder imports no other feature folder at runtime (CR-13); a use case of another feature comes in by the constructor. A type-only import (`import type`, `export type … from`, `import('…').Name` in a type) may cross features and obeys every other rule; `import { type X }` counts as a runtime import.
- In TypeScript files a DOM or Node global in a core or the app is also a compile error (`tsconfig.pure.json`).
- The rules are enforced by `scripts/dev/check-layers.mjs` (rules in `scripts/dev/lib/layers.mjs`), part of L1 (`npm run check:dev`). A file in no layer is not judged.

### Ports (back-end app)

| Port | Role |
|---|---|
| `DesignFiles` (`app/ports.mts`) | the design folder, by relative POSIX paths (no leading slash, no empty segment, no `.`, `..` nor backslash, at most 4096 characters; the root is `''`): `read` (null when missing or a folder), `write` (its folder must exist), `makeFolder`, `list` (no order; `[]` when missing or a file), `kind` (`'file'`, `'folder'` or null), `removeFile` (refuses a folder), `removeFolder` (recursive), `move` (the source must exist); one adapter confines every path to the folder |
| `ToolkitFiles` (`app/ports.mts`) | the toolkit's own files (the base shapes), read-only: `read`, `list`, `kind` of `DesignFiles` |
| `ProjectFiles` (`app/ports.mts`) | a folder tree that is not the design folder (the repository of `init` and `adopt`, a temporary clone, the design folder when a command needs bytes): the grammar and answers of `DesignFiles` plus `readBytes`, `writeBytes` and `locate` (the platform path, for a program's working folder) |
| `PackageFiles` (`app/ports.mts`) | the package that holds the toolkit (its `content/` template, `.agents/`, `toolkit/`): a `ProjectFiles` rooted there |
| `TempFolders` (`app/ports.mts`) | `make(prefix)`: an empty temporary folder (its `ProjectFiles` and a `remove`), one per call |
| `Clock` (`app/ports.mts`) | `today()` (UTC, `YYYY-MM-DD`) and `now()` (milliseconds), so that the dates are testable |
| `FileTimes` (`app/ports.mts`) | when a file of the design was last changed, in milliseconds or null (the check compares pictures with their sources; the list of the documents shows the day) |
| `Screenshots` (`app/shoot/ports.mts`) | the pictures of `shoot`, written by path relative to the design folder (the use case makes the folder first) |
| `Fingerprint` (`app/deliver/ports.mts`) | the SHA-1 of a text or of bytes (the baselines of the delivery) |
| `DesignChecker` (`app/deliver/ports.mts`) | runs the check of the design and gives its verdict and what it printed (0.1.x ran it as a child process) |
| `RepositoryResolver` (`app/deliver/ports.mts`) | where a repository written as a path in `design.json` "delivery" is on this machine |
| `ProcessRunner` (`app/ports.mts`) | git, gh, glab, npm: a program and an array of arguments, never a shell string; no `show`: standard input empty and closed; `show`: the terminal is inherited; output bounded; no timeout (on purpose) |
| `Prompt` (`app/ports.mts`) | the questions of a command (`interactive` tells whether anybody can answer; `--yes` answers them) |
| `Output` (`app/ports.mts`) | what a command says, line by line as it goes |
| `PreviewServer` (`app/ports.mts`) | the design's own server on a free port (`start` gives its address and a `stop`) |
| `Browser` (`app/ports.mts`) | `launch` a browser session (Playwright: `DESIGN_BROWSER`, else Chrome, else Edge); narrowed by the commands that drive it: `ShotSession` (`app/shoot/ports.mts`: pages that run scenarios, a SVG drawn alone) and `AnchorSession` (`app/anchors/ports.mts`: a page that answers about the elements comments are anchored on) |

The design folder is reached through `DesignFiles` (the design features), `ProjectFiles` (the delivery, which also reads and writes bytes) and `Screenshots` (the pictures of `shoot`). The layout of the design folder (where the pages, the wireframes, the diagrams, the documents, the texts are) is knowledge of the core (`toolkit/tools/core/layout.mts`). One in-memory fake of `DesignFiles` (`tests/app/helpers/`) serves the tests of the app layer and gives no more than the port promises (CR-16); a contract suite runs against the fake and the real adapter.

### Errors

The core and the app throw `DesignError` (a code, its parameters, and a message equal to the text of 0.1.x), built by one factory per code (CR-07): in the core next to its rule, in `app/<feature>/errors.mts` for the errors of a use case; `file-missing` (`core/errors.mts`) stands for a file that must be there and is not; for a move its params also say where the file was going (`to`), so that no route computes a target again. The HTTP routes answer `text/plain` with the message: 400 when a write fails, 404 when a read of an id fails, 500 `Server error` for the rest (the comments, the spaces and the shapes are read outside the two route shapes: 500). One exception to the message: for `file-missing` the routes give back the system text of 0.1.x, with the absolute path (`details/error-text.mts`), because the API is frozen. Error keys translated by the screens are a 0.2.0 Debt ticket.

## The design folder

Found by `toolkit/tools/paths.mts`: `DEZAIGN_CONTENT`, else the first `design/design.json` (a package install), `content/design.json` next to a `toolkit/` (the cloned layout) or `design.json` from the current folder up, else `content/` of the package. It holds `design.json`, `comments.json`, `ui/` (pages, components, tokens, styles, i18n, spec, wireframes, changes, `DECISIONS.md`), `architecture/` (diagrams, docs, shapes) and `documents/`. A change of its layout or of a file format comes with `dezaign migrate` or a clear message.

## The local HTTP API

Started by `dezaign serve` (`toolkit/tools/serve.mts`, the routes in `toolkit/tools/details/http/`). Frozen by DT-19a: `tests/e2e/http-api.test.mjs` pins every cell below, and the refactor must keep them all.

**Host.** Every request (reads, writes, files, the preview server of the commands) must name this machine and the server's port in its `Host` header: `localhost`, `127.0.0.1` or `[::1]`, in any case (no port stands for 80). Anything else is `403` with `Forbidden: open http://localhost:<port>/`, before the request is read, so that another site cannot reach the design by giving its own name the address of this machine (DT-39).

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
| | POST `{ area, action: create \| rename \| delete \| move, path, to, id, space }` | 200 `{ folder }` or `{ id }` | 400 `Unknown action: …`, `The folder … already exists`, `No folder …`, `The folder … is not empty …`, `<path>: a name with a backslash cannot be moved: rename it first`, … |
| `/__spaces` | GET | 200, the spaces with their files | |
| | POST `{ action: create \| update \| rename \| delete \| spec \| move, … }` | 200, `{ id }`, the space, or `{ id, space, texts, kept }` | 400 `Unknown action: …`, `The space … already exists`, `No space …`, `The space … is not empty: …`, … |
| `/__themes` | PATCH `{ theme, name, value, space? }` | 200, the token | 400 `Not a token name: …`, `Not an acceptable value: …`, `No theme …`, with a space `No space …` or `No token <name> in the tokens of <space>: add it in a tokens.css first` |
| | POST `{ id, title, from? }` | 201 `{ id, title }` | 400 `A theme id is lowercase letters, digits and dashes`, `The theme … exists` |
| | PUT `{ id }` | 200 `{ theme }` | 400 `No theme …` |
| | any other method (with the guard passed) | | 405 `Method not allowed` |
| any other path | GET, and any method | the file, looked up in `toolkit/`, then `<design>/ui/`, then `<design>/`; a folder serves its `index.html` (with or without the final slash); `/favicon.ico` falls back to `/lib/favicon.svg` | 404 `Not found` |

Static files: `.html`, `.css`, `.js`, `.mjs`, `.json` (with `charset=utf-8`), `.svg`, `.png`, `.jpg`, `.webp`, `.woff2`; every other extension (`.md`, `.txt`) is `application/octet-stream`. `cache-control: no-store`. A path that leaves the three folders is 404, and so is a file a symbolic link leads to outside `toolkit/` and the design folder (`ui/` is looked in, but it is no bound of its own: a `ui/` linked outside the design serves nothing); a malformed percent-escape is `500 Server error`.

### The contract types

What each JSON route takes and answers, as TypeScript types. A file written `app/<feature>` is `toolkit/tools/app/<feature>/use-cases.mts`; `core/…` is `toolkit/tools/core/…` and `lib/core/…` is `toolkit/lib/core/…`. The input type names the fields of the body, the query and the path together. The types describe the JSON and check nothing when the server runs: the rules of core check what they take. `RequestBody` (`details/http/wire.mts`) is how the server reads a body and is no part of the contract. An error is a text, not a type. The front-end takes these types with type-only imports (plan DT-42, amendment A13; the layer check allows it from DT-19b).

| Route | Method, action | Input type | Result type | File |
|---|---|---|---|---|
| `/__comments` | GET | none | `Comment[]` | `app/comments` |
| `/__comments` | POST | `CommentInput` (`core/comments.mts`) | `Comment` | `app/comments` |
| `/__comments/<id>` | PATCH with a text `body` | `EditCommentInput` | `Comment` | `app/comments` |
| `/__comments/<id>` | PATCH otherwise | `SetStatusInput` (its `by` is not read by this route) | `Comment` | `app/comments` |
| `/__comments/<id>` | DELETE | `CommentIdInput` | `Comment` | `app/comments` |
| `/__styles` | PATCH | `DeclarationRequest` | `Declaration` | `app/styles` |
| `/__texts` | GET | `ReadTextInput` | `TextReading` | `app/texts` |
| `/__texts` | PATCH | `SetTextInput` | `SetTextResult` | `app/texts` |
| `/__themes` | PATCH | `SetTokenInput` | `SetTokenResult` | `app/themes` |
| `/__themes` | POST | `CreateThemeInput` | `CreatedTheme` | `app/themes` |
| `/__themes` | PUT | `SetApplicationThemeInput` | `ApplicationTheme` | `app/themes` |
| `/__wireframes` | GET | none | `WireframeRow[]` | `app/wireframes` |
| `/__wireframes` | GET `?id` | `WireframeId` | `Wireframe` (`lib/core/wireframe.ts`) | `app/wireframes` |
| `/__wireframes` | PUT `{ wireframe }` | `RawWireframe` (`lib/core/wireframe.ts`) | `Wireframe` | `app/wireframes` |
| `/__wireframes` | POST | `MoveWireframeInput` | `Wireframe` | `app/wireframes` |
| `/__wireframes` | DELETE | `WireframeId` | `WireframeId` | `app/wireframes` |
| `/__diagrams` | GET | none | `DiagramRow[]` | `app/diagrams` |
| `/__diagrams` | GET `?id` | `DiagramId` | `Diagram` (`lib/core/diagram.ts`) | `app/diagrams` |
| `/__diagrams` | PUT `{ diagram }` | `RawDiagram` (`lib/core/diagram.ts`) | `Diagram` | `app/diagrams` |
| `/__diagrams` | POST | `MoveDiagramInput` | `Diagram` | `app/diagrams` |
| `/__diagrams` | DELETE | `DiagramId` | `DiagramId` | `app/diagrams` |
| `/__shapes` | any | none | `ListedShape[]` (the values of `ShapeCatalog.shapes`, not the catalog) | `app/diagrams` |
| `/__documents` | GET `?root` | `ListDocumentsInput` | `DocumentRow[]` | `app/documents` |
| `/__documents` | GET `?path` | `DocumentPath` | `DocumentText` | `app/documents` |
| `/__documents` | PUT | `WriteDocumentInput` | `DocumentPath` | `app/documents` |
| `/__documents` | POST | `MoveDocumentInput` | `DocumentPath` | `app/documents` |
| `/__documents` | DELETE | `DocumentPath` | `DocumentPath` | `app/documents` |
| `/__folders` | GET | `ListFoldersInput` | `string[]` | `app/folders` |
| `/__folders` | POST `create`, `delete` | `FolderInput` | `FolderResult` | `app/folders` |
| `/__folders` | POST `rename` | `RenameFolderInput` | `FolderResult` | `app/folders` |
| `/__folders` | POST `move` | `MoveItemInput` | `MovedItem` | `app/folders` |
| `/__spaces` | GET | none | `DescribedSpace[]` | `app/spaces` |
| `/__spaces` | POST `create` | `SpaceChangeInput` | `SpaceId` | `app/spaces` |
| `/__spaces` | POST `update` | `SpaceChangeInput` | `Space` (`lib/core/design-config.ts`) | `app/spaces` |
| `/__spaces` | POST `rename` | `RenameSpaceInput` | `SpaceId` | `app/spaces` |
| `/__spaces` | POST `delete`, `spec` | `SpaceId` | `SpaceId` | `app/spaces` |
| `/__spaces` | POST `move` | `MoveEntryInput` | `MovedEntry` | `app/spaces` |

## Known limits of 0.1.x (characterized, kept by the refactor, ticketed for 0.2.0)

- **Style and theme writes do nothing.** The style and theme use cases (as `styles-store.mjs` and `themes-store.mjs` did) build paths as `UI + file` where `UI` has no trailing separator (`…/uicomponents/button/button.css`, `…/uitokens/tokens.css`): `PATCH /__styles`, `PATCH` and `POST /__themes` answer `400` with the file system error. A token of a space answers 400 `No token <name> in the tokens of <space>: add it in a tokens.css first` when no token of the chain has that name, and fails the same way on the path when one has. (`PUT /__themes` works: it writes `design.json`.)
- **No locking.** Two writes at the same moment on the same file can lose one: every write reads, changes and writes the whole file.
- **The body limit is 20 000 characters**, counted on the decoded text: a longer body closes the connection with no answer, so a large wireframe or diagram cannot be saved through the API (a document body is limited to 2 MB by the rules, but the 20 000 limit comes first).
- **The writes' guard compares `Origin` with `Host`**, and `Host` must name this machine (DT-39): a program on this machine passes both. The server listens on the loopback only.
- **A Windows link to a network share** is followed by `realpath` or `stat` before it is refused, which can open a connection to that host with the person's Windows identity (as 0.1.x did; not tried; a ticket).
- **A delivery through a link that stays inside the developers' clone** writes where the link leads, outside the folder delivered; the pull request shows it.
- **A design whose folder is the root of a repository** serves its `/.git/config` (as in 0.1.x).
- **Links are checked, then used** (DT-39): the file adapters follow a path's links (`details/fs/links.mts`) and refuse what leads outside the folder; a link changed between the two is not seen, which needs write access to this machine. Each operation resolves the folder and the path again (no cache). A drive on which `realpath` fails (some RAM disks) makes the operation fail.
- **File system errors reach the client as they are**, with the absolute path of the file, as the text of a 400 or 404. Not any more where a use case answers with a `DesignError` (decided on DT-19a unit 2): a file that must be there and is not is `file-missing` (`No such file: <path relative to the design>`), for example the source of a document move, now checked before the target folder is made; deleting a "folder" that is a file is `folder-not-a-folder` (`Not a folder: <path>`). The other file system errors still reach the client as they are. Since DT-39 a file behind a link that leads outside or nowhere, or in git's folder, is `No such file: <path>`: nothing is looked at there for a system text, and the text of a file of the design that is simply missing is made without reading it (`details/error-text.mts`). The HTTP routes give `file-missing` the system text of 0.1.x back (absolute path, `details/error-text.mts`), so the server answers as 0.1.x did; the commands print the system's error for it too.
- **`GET /__comments/<anything>` and `/__commentsXYZ` list the comments**, and `POST /__comments/<x>` adds a comment like `POST /__comments`; static files answer any method.
- **A killed `deliver` can leave its temporary clone behind** (Ctrl-C). In 0.1.x `fail()` called `process.exit` inside the `try`/`finally` that removes the `dezaign-deliver-*` folder of the temporary folder, so a refused delivery (the developers' copy changed, a git error) never cleaned it. Since DT-39 the use cases remove the clone however the run ends, and a clean-up that fails never hides the error of the work.
- **An unknown `--agents` of `init` is refused after the design folder was written**, which stays.
- **`dezaign check` stops with a stack trace**, instead of an error list, when `ui/tokens/tokens.css` or `ui/DECISIONS.md` is missing.
- **`dezaign check` on malformed data**: a page or a component with no `id` or a number as its `id` used to stop with a `TypeError` (exit 1); it now prints the error list (`pages/undefined: declared in design.json, folder missing`, exit 1). An id written `./zz` names its document as written (`pages/./zz/page.md`) where 0.1.x showed the joined path (`pages/zz/page.md`). Accepted by the decision proxy, pinned by `tests/e2e/cli.test.mjs` and `tests/core/check-design.test.mjs`.
- **`dezaign status` with a review comment that has no `body`** stops with a `TypeError` (exit 1) in 0.1.x and now; only the lines printed before the stack trace differ (0.1.x had printed the title of the open comments, the lines are now made first, then printed). Pinned by `tests/e2e/cli.test.mjs`.
- **`dezaign shoot` and unvalidated names**: the ids and scenario names of `design.json` are not validated. Since DT-19a unit 3b the file ports refuse a path with a `..` segment or a backslash (`Path not allowed: <path>`), so `shoot` no longer deletes or writes pictures outside the design as 0.1.x could. Since DT-39 `check` reports the unsafe ids, not the scenario names (below), and a picture folder linked outside the design is refused.
- **`dezaign init` on a `package.json` whose `scripts` is not an object**: a text, a number or `true` stops with the `TypeError` of the assignment (the design folder is already written); an array is written back as it was with no script added and no message; `null` is replaced by an object. Kept as 0.1.x had it, pinned by `tests/e2e/setup.test.mjs`.
- **`dezaign shoot` with a `screens.json` that is not a list of scenarios** stops with the `TypeError` of 0.1.x (`scenarios.forEach is not a function` for a component, `scenarios is not iterable` for a page, `Cannot create property 'url' on string …` for a text scenario); a bad scenario after good ones stops after their pictures are made. Pinned by `tests/e2e/shoot.test.mjs`.
- **Style and theme values go into a replacement string**: a value that contains `$'`, `$&` or a backtick pattern is expanded by `String.replace` and can corrupt the stylesheet and write braces after the value check (`core/styles.mts`, `core/themes.mts`). The server answers on the loopback to the design owner only. Fix for 0.2.0: pass a replacer function. Kept, because DT-19 changes no behavior.

- **Deviations of the use cases of the commands (DT-19a unit 2b, app), accepted by the decision proxy or the guardians, where valid designs behave as before**: the listings a command walks are sorted by name (`byName`, the order of a Windows folder) where 0.1.x took the order of the file system; the check walks in the order of Node's recursive `readdir` (the last folder met first) and the delivery keeps its depth-first sorted order (its baselines); the server is stopped when the browser fails to launch (0.1.x left it running until the process ended); a path built from `design.json` that the file ports refuse (`a/../b`) is a file that is not there for the check; a canvas whose JSON reads as nothing reports the settled `No such file: <path>` (0.1.x: the system's own text); a page or component label with a `/` is written with `/` (0.1.x used the separator of the system); `init` and `adopt` refuse a `--dir` that is absolute, has a drive letter or a `..` with `setup-dir` before reading or writing anything (0.1.x wrote there), `adopt` refuses a `--dir` that is the repository itself, and a `--dir ./design` is the folder `design`; every `git clone` puts `--` before the repository address (a value of `design.json` is never an option); a repository URL is shown without its user name and token in the lines and the git errors; the delivery's journal and comments are read through the real use cases and a defect that is not a problem of the data is thrown (0.1.x hid every failure with `.catch(() => [])`).
- **Comment pages and scenario URLs stay on the server** (DT-39): an address that would leave it (`//host/x`) is refused (`comment-page` when written, `page-outside` when `shoot` or `comments check` opens it).
- **What `check` reports of names and what delivery refuses** (DT-39): a page, component, language, theme or viewport name with `..`, a backslash or a control character is a `check` error; the scenario names of `screens.json` are not read by `check`, the file ports refusing them is their only guard. A delivery `folder` or path with a `..` or `.git` segment stops with `delivery-path-unsafe`.
- **The Markdown link and image patterns are quadratic** on `![` or `[a](` repeated, as in 0.1.x.
- **A write replaces the file** (`details/fs/replace-file.mts`): a temporary file (`.<start of the name>.<uuid>.tmp`) takes its name, so a failed write keeps the old content. `deliver` sends no such file a killed write left, nor git's folder of a repository nested in the design (a submodule's `.git` file). The owner, the access lists and the extended attributes of the old file are not copied (its mode is); there is no `fsync`. A file with other names (hard links), a read-only one, a folder that cannot be written to, a rename that stays refused or a file system without that operation is written directly, as in 0.1.x. `writeBytes` always writes directly, so an interrupted `deliver pull` can leave a file of the design cut short.
- **A temporary clone held by another program** is tried again for 5 seconds in all, then the error is said (`details/fs/temp-folders.mts`).
- **Node on Windows can fail to make a folder through a junction** (`ENOENT` or `EEXIST`, seen on a system drive), as in 0.1.x: a new folder below a linked folder may not be made.
- **A file that cannot be read for another reason than not being there** (a permission error): the adapters reject, where the stores of 0.1.x fell back to an empty value (`.catch(() => ...)`), for example `GET /__comments` answered `[]` and a comment added then overwrote the file. Now `GET /__comments`, `GET /__spaces` and `GET /__shapes` answer 500, any other read 404 and a write 400, with the system's text.
- **A segment of `design.json` with `..` or a backslash** (`check` reports it; spaces, ids, languages, themes) is refused by the file ports with `Path not allowed: <path>` where 0.1.x followed it; one of them in one space id fails the whole `GET /__spaces` (500). A slash between two valid segments passes. A space id written with extra slashes or `.` segments (`client/`, `./client`) is cleaned for its folder, as the join of 0.1.x did, and given back as written.
- **A file whose name holds a backslash cannot be reached** through the file ports (their path grammar refuses a backslash): a limit of the ports, as 0.1.x joined such a name on Linux. Renaming a wireframes or diagrams folder that holds such a name (or a path of more than 4096 characters) is refused before anything moves (`folder-unreadable-name`; 0.1.x removed the file with the old folder).
- **A folder of a part that cannot be reached in the developers' repository is refused** (DT-39): when the folder of a part, or one above it, is listed there and is not a folder that can be reached (a link that leads outside the clone or nowhere, or a file, which git writes for a link on Windows by default), `deliver` and `deliver pull`, dry runs included, stop with `delivery-part-unreachable` before anything is written: it would read as empty, and a pull would remove the files here (0.1.x removed them for a broken link or a file, and followed a link). The names are compared as Windows and macOS open them: a link or a file named in another letter case is refused too (on Linux as well, where it only shares the name). A folder they do not have at all is still an empty part.
- **A delivery part at the root of the developers' repository is refused** (decided on DT-19a unit 3b): a design part whose path (`paths.<part>` or `parts.<part>.path`) is `.`, `./`, `/` or empty stops `deliver` and `deliver pull` with `delivery-path-root` before the check, the clone and any write, because the part would own the whole repository (0.1.x sent it there). `"folder": "."` or `""` stays accepted (the design goes to `content/`). The `.` and empty segments of a folder or a path of `delivery` are dropped, as the join of 0.1.x did; the fingerprints 0.1.x recorded under the uncleaned prefix (`./design/…`) no longer match, so such a delivery asks to pull first, which writes a clean baseline. With such a setting (a folder or a path with `.` or an empty segment), a file that is no longer in the design is now removed from the developers' copy, as the count says; 0.1.x counted it and left it.
- **Symbolic links** (DT-39): a link that leads outside the design (or a clone of the delivery, or the toolkit's folders), a broken link and a loop are nothing there to read (`read`, `readBytes`, `kind`, `list`, the time of a file) and are refused to write (`Path not allowed: <path>`). So is a path in git's own folder, named directly or reached through a link. A removal or a rename acts on the link itself, so only the folder it is in is checked (`removeFolder('.git')` itself is not refused). Each repository of a delivery is cloned in a temporary folder of its own, so that a link of one never reaches another. A folder that holds only git's folder is not empty. The folder itself may be a link (`npm link`, pnpm, the macOS temporary folder), and links that stay inside work. So a design that links files from outside stops showing them, `comments.json` included, and `deliver` says `No such file`. The repository `init`, `adopt` and `skills` work on is the user's own: its links are followed wherever they lead. `list` marks an entry as a folder only for a real folder, never for a link (a link is listed as a file, so a walk never loops on it). `DesignFiles` answers the same way. The list of `describeSpaces`, the walk of `check` and the delivery all go through these adapters. So a folder or a space that holds only a link is not empty and is not deleted (0.1.x deleted it); a link to a file follows a folder rename; a broken link or a link to a folder is skipped; in a wireframes or diagrams rename a skipped link is removed with the old folder, as in 0.1.x (its target is not touched). Since DT-39 a list of files to be read keeps only what is a file: a link that is broken or leads to a folder or that leads outside the design is left out of the documents list, of the changes, of the uses of a text key and of the files `dezaign check` reads, and the links of such a document are not made again on a move (0.1.x stopped on it); `deliver` still stops. `dezaign check` gives one warning per entry that cannot be reached among `design.json`, `comments.json`, `ui/`, `architecture/` and `documents/`; when that entry hides `design.json`, `ui/tokens/tokens.css` or `ui/DECISIONS.md`, it reports the links and one `No such file` error per hidden file, and checks nothing else (exit 1). The report writes a control character as its `\uXXXX` code.
- **A static file that cannot be read** (a folder named `index.html`, a locked file) is 500 `Server error`; in 0.1.x it stopped the server. A route that fails after its answer started closes the connection.
- **Windows program lookup**: the process runner looks for a program in the absolute folders of `PATH` only, never in the working folder (0.1.x let the system look there first). A folder or a file that cannot be read (a share out of reach, access denied) is skipped and the search goes on; a Windows app alias, which refuses that reading (`EACCES`) and is a link, is taken.
- **`writeBytes` does not keep the file mode** that 0.1.x `fs.cp` copied; no tracked file of the package is executable.
- **Commands of the toolkit**: `Prompt.ask` when the input ends with no answer (Ctrl-D) resolves `''`; `gh` and `glab` are never exercised by the tests against a real program; `adopt` of a design whose `content/` holds an entry named `content` is refused as a clash; the labels of `check` are written with `/` on Windows too.
- **A shoot scenario name with a `/`** makes a folder of its own, as 0.1.x did; a name with `..` is refused by the file ports where 0.1.x wrote outside the screenshot folder.

## Tests

`tests/<layer>/` holds the unit tests of a layer (`npm run test:core`, `test:app`, `test:details`; a layer with its dependents: `test:from-core`, `test:from-app`); `tests/e2e/` the black-box tests of the HTTP API, the command line, the setup, the delivery and the screenshots (`npm run test:e2e`, on throw-away copies of the example design and of `tests/fixtures/designs/`); `tests/tooling/` the rules of the development tools. Coverage (90 % of lines, functions and branches) applies to the files listed in `tests/coverage-scope.json`; each refactored layer adds its files. The tests import and start the built package (`dist/`); `tests/e2e/cloned-layout.test.mjs` runs it in the cloned layout. L1 is `npm run check:dev`.
