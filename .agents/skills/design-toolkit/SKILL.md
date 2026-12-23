---
name: design-toolkit
description: How to use the design toolkit, a folder design/ of plain HTML, CSS and TypeScript or JavaScript (no framework, no build, the local server compiles) installed in a repository with the npm package dezaign-toolkit (npx dezaign-toolkit init, then the command dezaign; its engine stays in node_modules) - its files and design.json registry, components, pages and states, live pages, TypeScript scripts, typed texts per language, the runtime and its floating toolbar (state, the modes Preview, Edit, Measure, Comment, shortcuts), the board (live previews of every page and component), the frame (a page in a resizable device), the Edit mode (change a style with tokens and save it into its stylesheet), themes, review comments pinned on elements, the preferences, the specification, screenshots, the wireframes, the architecture diagrams and their SVG shapes, the Markdown documents with their embedded canvases, folders, the parts shown per role, the delivery to the developers' repository (npm run deliver), the dezaign command (init, adopt, skills) and the commands check, shoot, serve, status, comments, wireframes, diagrams, documents, deliver and migrate. Use whenever you create, change, read, check, shoot or serve anything in design/, or install the toolkit in a repository. The way of working with the owner (sessions, journal, review, tickets, validation) is the skill design-prototyping.
---

# The design toolkit

A folder `design/` in the application's repository where the screens are designed as plain web pages anyone can open, click and review: no framework, no build (the local server compiles the TypeScript), no account. This skill is the toolkit's manual: what each part is, how it works, how to use it. **How to run a design session with the owner** (brief, decisions, review, tickets, validation) is the skill `design-prototyping`; read both for design work.

The toolkit is generic: nothing outside `content/` is specific to one application. Its source is the repository **Dezaign Toolkit** (https://github.com/arnoldatse/dezaign-toolkit), which also carries this skill, `design-prototyping` and the `design-guardian` agent in `.agents/`.

## Installing it in a repository

The toolkit is the npm package `dezaign-toolkit` (command `dezaign`): its engine (server, screens, tools) stays in `node_modules`, and the repository only holds the design.

1. At the repository root: `npx dezaign-toolkit init` (Node 26+). It creates `design/` from the example design, adds the scripts (to the repository's `package.json` as `design`, `design:check`, `design:shoot`…, or, in a project that is not JavaScript, to a `design/package.json` of its own as `serve`, `check`, `shoot`…), the `.gitignore` lines (the screenshots), the skills and the review agent where the agent tools read them (`.agents/skills/`; Claude Code: `.claude/skills/`, `.claude/agents/`; Codex: `.codex/agents/<name>.toml`), and a note between `<!-- dezaign:start -->` markers in `AGENTS.md` / `CLAUDE.md` / `GEMINI.md`; then `npm install`. It refuses when `design/` exists, never overwrites a script of the project, never commits, and never edits a `tsconfig.json`: **a project with its own `tsconfig.json` excludes the design folder** (`references/structure.md`, "Scripts: TypeScript"). An agent runs it with `--yes` (the default answers) after the owner's go; `--root` / `--inside` choose where the scripts go, `--empty` leaves out the example pages, `--agents claude,codex` names the tools, `--no-install` skips npm install. `--dir <name>` puts the design in another folder: the scripts of the repository's `package.json` then carry `--content "<name>"`, so that name holds only letters, digits, spaces and `. _ - + @ ( ) , & ' /` (any other name needs `--inside`).
2. `design/design.json`: the application's name, its `owner` (the design owner's name, written in the history of the review comments), its platform, its `target` (how the application's front end is built, read from the repository: see `references/structure.md`), its languages (the default one first), its viewports and breakpoints.
3. `design/ui/tokens/tokens.css`: replace the starter values with the project's visual identity; keep the semantic names when they fit, so the application maps them 1:1.
4. `npx dezaign check`, then `npx dezaign shoot` (the shoot drives the installed Chrome or Edge, or `DESIGN_BROWSER`; nothing is downloaded).
5. Delete the example pages (`home`, `settings`) and their keys once the first real page exists.
6. Complete the note in the agent instructions file: the design owner, the backlog, the shared memory (skill `design-prototyping`, "Setting up"), and set the review agent's model.
7. When the repository already has an application, offer the owner to design it in `design/` (skill `design-prototyping`, "Designing an existing application").

**Update**: `npm install --save-dev dezaign-toolkit@latest` (in the folder of the `package.json` that has the toolkit: `design/` for a project that is not JavaScript; it also raises the version range, which `npm update` does not do for a 0.x version), then `npx dezaign migrate` (the format of an older design; `--dry-run` first) and `npx dezaign skills` (the skills and the agent of the new version, replaced where they were installed). **A `design/` cloned from the toolkit's repository** (`design/toolkit/` and `design/content/`, the former way): `npx dezaign-toolkit adopt` moves the design up to `design/` and removes the copy of the toolkit (`--dry-run` first). **A design made before TypeScript** (JavaScript, JSON texts) keeps working. `migrate` converts its texts, not its scripts, and creates no `tsconfig.json`: copy the one of `references/structure.md`, "Scripts: TypeScript". A project with its own `tsconfig.json` excludes the design folder. `/lib/dom.js` is now a file of the toolkit: a design's own `ui/lib/dom.js` is no longer served (rename it). **The toolkit's own repository** keeps the cloned layout (`toolkit/` and `content/` side by side): it is where the toolkit is developed, with `npm ci` first, then `npm run <tool>`, which builds before it runs.

**Paths and commands in this skill** are written for the cloned layout: `content/…` is the design folder, `design/` in a package install (`content/ui/pages/home/` is `design/ui/pages/home/`); `npm run <tool> -- <args>` is `npx dezaign <tool> <args>` (or the project's script, `npm run design:<tool> -- <args>`). `toolkit/tools/paths.mjs` finds the design folder: `DEZAIGN_CONTENT` (`dezaign --content <folder>`), else the first folder from the current one up that has `design/design.json`, `content/design.json` next to `toolkit/`, or `design.json`. An installed toolkit that finds none of them stops ("no design found"): name the folder with `--content`, in the `design:*` scripts too if they lack it.

## The folder: the toolkit around, the design in `content/`

Everything that is **the design** lives in `design/content/`; **the toolkit** that shows, checks and edits it lives in `design/toolkit/` (with, at the root, only `.agents/`, `package.json`, the READMEs and the license). So:

- **sharing a design** is copying `content/` (into another copy of the toolkit, it works at once);
- **updating the toolkit** is `npm install --save-dev dezaign-toolkit@latest`, then `npx dezaign migrate` (`--dry-run` first) and `npx dezaign skills`: the design is untouched. For a cloned `design/`: `npx dezaign-toolkit adopt`.

```
design/
  content/                 THE DESIGN (the only folder a design session writes in)
    design.json            the registry: name, platform, target, languages, viewports, breakpoints, themes, every page and component
    comments.json          the review comments
    tsconfig.json          for the editor only ("Scripts: TypeScript" of references/structure.md)
    ui/                    THE UI DESIGN (its root is the shared space; a space is a folder of it, see "Spaces")
      screenshots/           pictures made by npm run shoot (pages, components, spec, wireframes): ignored by git, absent until the first shoot
      tokens/tokens.css      every raw value: the base theme;  tokens/themes/<id>.css another theme
      styles/base.css        base element styles and shared utility classes, tokens only
      components/<id>/       <id>.ts or <id>.js (render), <id>.css, <id>.md (contract), demo.html, screens.json
      components/index.js    + components.css: the registration of every component
      pages/<id>/            index.html (markup and states), page.css, page.md (spec), screens.json, page.ts or page.js (live, optional)
      i18n/                  every visible text, flat keys: keys.ts and one <lang>.ts per language (or <lang>.json)
      spec/                  the design specification: foundations, components, rules, patterns
      wireframes/            the owner's wireframes: <folders>/<id>.json (the source) and .svg (its image), drawn at /wireframes/
      DECISIONS.md, changes/ the UI design journal (skill design-prototyping)
    architecture/          THE ARCHITECTURE DESIGN
      diagrams/              <folders>/<id>.json (the source) and .svg (its image), drawn at /architecture/
      screenshots/           pictures of the diagrams made by npm run shoot: ignored by git
      shapes/                the project's own shapes (<id>.svg), next to the toolkit's
      docs/                  the architecture documents (Markdown, in folders)
    documents/             THE DOCUMENTS: features, plans, notes… (Markdown, in folders), read and edited at /documents/
    .delivery/             what npm run deliver last sent or pulled, per part (committed)
  toolkit/                 THE TOOLKIT (replaced on an update, never edited by a design session)
    index.html             the board (home page): every page, component and the spec, live, on one canvas
    wireframes/, architecture/, documents/   the wireframe editor, the architecture screen (diagrams and documents), the documents screen
    shapes/                the base shapes of the diagrams (one SVG each)
    frame/, themes/, comments/, preferences/   the device frame, the themes page, the comments page, the toolkit's preferences
    lib/                   the runtime (toolbar, Edit, Measure and Comment modes, interactions), the toolkit's screens' shell and styles, and lib/i18n/, the toolkit's own texts: never copied into the application
    tools/                 serve, check, shoot, status, comments, wireframes, diagrams, documents, deliver, migrate (Node; dependencies playwright-core and typescript)
  .agents/                 the skills and the review agent, copied into the project's agent folders
  package.json, README*.md, LICENSE   the toolkit's commands, short guide and license
```

**URLs do not show `content/` nor `ui/`**: the server looks a path up in `toolkit/`, then in `content/ui/`, then in `content/`, so `/lib/runtime.js` serves `toolkit/lib/runtime.js`, `/pages/home/` serves `content/ui/pages/home/` and `/design.json` serves `content/design.json`. Links, screenshots, comments and the board use these short URLs. File paths (in the docs, the tickets, a change file) name the real place: `design/content/ui/pages/home/page.md`. A design made with an older toolkit (pages at the root of `content/`): `npm run migrate` moves it (`npm run check` says so).

File formats and templates (design.json, page markup, page.md, screens.json, a component and its .md, TypeScript scripts, i18n files, the spec): `references/structure.md`. **A script `x.ts` is served as `x.js`**, so HTML and imports name `.js`; its rules are in "Scripts: TypeScript" there.

## The registry: content/design.json

Every tool reads `content/design.json` and nothing else to know what exists: the board and its sidebar show its pages and components, `npm run check` verifies their files and registrations, `npm run shoot` shoots them, the spec embeds the component demos. **Adding a page or a component to `design.json` is all it takes** for it to appear everywhere; nothing is copied. A page is `{ "id", "title", "status", "validatedOn" }` and lives at `content/ui/pages/<id>/`; a component is `{ "id", "status", "validatedOn" }` at `content/ui/components/<id>/`. Optional: `"breakpoints": { "xs": 375, "sm": 576, … }` (the frame's breakpoint list; the usual ones when absent). Statuses: `draft`, `review`, `validated`. Optional `"platform": "web" | "desktop" | "mobile"` picks the default device of the frame (a desktop application opens in a window, a mobile one in a phone). Optional `"themes": [{ "id", "title" }]` lists the themes besides the base, and `"theme": "<id>"` names **the theme of the application** (`base` when absent): the one a development session implements.

## Pages, states and components

- **A page** is `pages/<id>/index.html`: it loads `tokens.css`, `base.css`, its `page.css` and `/lib/runtime.js` (and `page.js`, written in `page.ts`, when it is live). Every section starts with a marker comment `<!-- [page.section] -->`.
- **States** are fixed screens of the page, chosen by URL: `<body data-states="default empty error …">` lists them, `data-show-in="default empty"` on an element shows it only in those states, `?state=empty` picks one. States exist for the screenshots, the measure shots and the specification.
- **Components** are light-DOM custom elements (`<ds-button label="…" variant="primary">`) defined with `defineComponent(name, ({ attrs, slots }) => html)` from `toolkit/lib/component.js`: rendered once from their attributes and children, no shadow DOM, so the global styles apply and the rendered markup is plain HTML. Register a new one in `design.json`, `components/index.js` and `components/components.css`. Each has a contract (`<id>.md`: usage table, anatomy, variants, rendered markup) and a `demo.html` showing every variant and state.
- **One source**: a piece used twice is a component; a change to a component, a token or a utility class shows on every page at once. A page never rewrites a component's markup (`npm run check` warns: a class equal to a component id in a page) and never restyles a component's classes in its `page.css`.
- **Scripts**: TypeScript (`references/structure.md`, "Scripts: TypeScript"); JavaScript still works.
- **Texts**: `data-i18n="key"`, `data-i18n-attr="aria-label:key; placeholder:key"`, `data-i18n-args='{"count":3}'` (a `count` picks `key.one` / `key.other`). Every language file has every key. A missing key shows as `⟦key⟧`.
- **Typed texts**, the normal form: a space whose `i18n/` has `keys.ts` keeps its texts in TypeScript: `keys.ts` lists the keys and each `<lang>.ts` gives their texts. The files are read without being run, so their form is fixed: copy the one of `references/structure.md`, "Texts" (every entry ends with a comma, the last one too). A new key goes in `keys.ts` and in every language. The pages still ask for `i18n/<lang>.json`, which the server answers from the `.ts`; a `.json` left beside `keys.ts` is not used. `npx dezaign migrate` converts JSON texts to this form (`--dry-run` first; all of them or none, and it ends on 1 saying why when none). JSON texts (no `keys.ts`) still work; `check` warns once.
- **Tokens only** in `page.css`, component and base styles: `npm run check` refuses a raw color or size and inline styles.

## Live pages

States are pictures; a live page reacts like the application, so whoever opens it lives the product before it is built (rules and limits: skill `design-prototyping`, "Live pages"). How it is built:

- `pages/<id>/page.ts` (or `page.js`), loaded with `<script type="module" src="page.js">` after the runtime. It holds a small in-memory sample of the data and the handlers; nothing is stored, a reload returns to the sample.
- **Wait for the shell before touching the page**: a layout component that wraps the page (`ds-app-shell`) renders its children again when it is defined, which replaces the nodes: start with `await customElements.whenDefined('ds-app-shell')` (or the wrapping component's name), then query the page.
- **Clone, never re-type**: a new row is a clone of an existing row (`copy` of `/lib/dom.js`), a dialog is the static state's section shown or cloned; the script fills values only. A counted text is updated by replacing the element with a clone carrying new `data-i18n-args` (the runtime translates added nodes).
- **Generic interactions** need no script (`toolkit/lib/interact.js`): `data-toggle-panel` (opens the `.dropdown-panel` or `[data-panel]` that follows), `data-overlay="/pages/x/?state=y"` (a page state as a dialog over the page, in an iframe in embed mode), `data-goto="state"` (switch the page to a state), `data-close` (close the overlay), `data-lang="fr"` and `data-lang-select` (switch language). Close buttons, Cancel and Escape close an overlay.
- A script that renders late pushes a promise to `window.designPending` so the screenshots wait for it.

## The runtime and its toolbar

`toolkit/lib/runtime.js` (loaded by every page, demo and spec page) translates, applies the state (the one asked, else `default`, else the page's first state), keeps the language in internal links, loads the components and the interactions, and adds the toolkit's **floating toolbar** (`toolkit/lib/toolbar.js`), centered at the bottom of the page (or at the top, preferences). The toolbar and everything the toolkit draws on a page (panels, pins, measure boxes, dialogs, toasts) live in a shadow root (`toolkit/lib/ui-host.js`), so the design's styles and the toolkit's never mix. Three groups:

- **Where am I**: the page or component (a link back to the board) and its **State** select.
- **What am I doing**: the modes **Preview**, **Edit**, **Measure**, **Comment**, exclusive (one at a time), switched without reloading. Edit, Measure and Comment open their panel at the right (Edit adds the layers at the left); the page makes room for them like a narrower window. In Edit mode the toolbar shows the unsaved changes, **Discard** and **Save**.
- **Actions**: **Frame** (this page in a device), this page's **comments** (with the count of open ones), the **View** menu (design language, theme previewed, toolkit language, preferences, shortcuts) and **collapse** (only a round button stays). **Moving it**: drag the grip at its left (or the round button when it is collapsed) anywhere in the window; with the grip focused, the arrow keys move it (Shift: farther) and Home or a double-click puts it back. The place is kept in this browser (`design.toolbar-place`) and kept inside the window; choosing a position in the preferences puts it back too.

Keys (never while typing; can be turned off in the preferences): **P**, **E**, **M**, **C** pick a mode, **Esc** goes back to Preview, **.** collapses or expands the toolbar, **[** and **]** change the state, **?** lists the shortcuts, **Ctrl/⌘ S** saves in Edit mode. The mode is kept for the tab and followed by the dialogs opened over the page (overlays).

**The toolkit's own language** (its buttons, labels and messages, not the design's texts): English, French, Spanish, Portuguese, German, Chinese, Japanese or Korean, chosen in the preferences (`/preferences/`) or the toolbar's View menu; kept in this browser (`localStorage` `design.toolkit-lang`), else the browser's language when the toolkit has it, else English. Every text of the toolkit is a key of the served `toolkit/lib/i18n/<lang>.json` (flat keys, `{name}` placeholders; English is the fallback of a missing key), read by `toolkit/lib/toolkit-i18n.js`: `tt('key', { n })` in scripts, `data-tt="key"` and `data-tt-attr="aria-label:key"` in markup. In the toolkit's repository the texts are typed: `toolkit/lib/i18n/keys.ts` and one `<lang>.ts` per language, from which the build makes the JSON. A new toolkit text adds its key to `keys.ts` and to the eight languages (a missing or extra key fails the build); a new language adds its `<lang>.ts` and its name in `TOOLKIT_LANGUAGES` (`toolkit-i18n.js`). The design's languages stay in `content/ui/i18n/` and `design.json`.

URL parameters: `theme=<id>` (show that theme), `lang=fr`, `state=empty`, `mode=edit|measure|comment` (the older `edit=1`, `measure=1`, `comment-mode=1` still work), `comment=C-003` (Comment mode with that comment open), `toolbar=collapsed` (the toolbar starts as its round button: the frame), `toolbar=none` (no toolbar: the themes preview), `shot=1` (no toolbar, for screenshots), `embed=1` (only the dialogs, for overlays).

**The toolkit's preferences** (`/preferences/`, kept in this browser): toolkit language, appearance (dark by default, light or the system's), toolbar position (bottom or top), start collapsed, single-key shortcuts on or off.

**Measure mode** (M): hover an element to see its margin, padding and content boxes with a short label; a click pins it and the panel at the right shows its box model, size, font, colors, radius and gap, each value with the token it matches, **Copy as CSS** and **Edit this element**; with an element pinned, hovering another one shows the distance between them (with its token). Escape unpins. Shoot it with a scenario `"measure": true` and a step `{ "measure": "<selector>" }` (in screenshots the label only, no panel).

## The board (home page)

`http://localhost:4300/` (`index.html`): every page of `design.json`, every component demo and the spec on one canvas, each card a **live preview of the real page** (an iframe of the page itself at a real viewport width, scaled down, loaded when it comes into view), with its status, its number of states and its open comments; on hover, quick actions (open in the frame, its comments). Nothing is re-coded in the board: it reads `design.json` and points to the pages, so a change to a page or a component shows on the board by itself. Filters by status (All, Draft, In review, Validated, With open comments); the sidebar (every page and component, with its status and open comments, and a filter field: Ctrl/⌘ K) also filters the cards. Drag anywhere (a card too) to move the canvas, wheel to zoom at the pointer (10 % to 400 %; Shift + wheel moves sideways), −, + and Fit; a card opens on a click that did not move; on the focused canvas, arrows move it, + and − zoom, 0 fits. The board, the frame, the themes, comments and preferences pages share one shell (`toolkit/lib/shell.js`): the same top bar, the same navigation, a sidebar, the appearance switch.

## Themes

`/themes/` (toolbar: **Themes**): every design token of a theme, by group, with its value (a color picker for colors), and a live preview of any page of the design at the right.

- **Edit a token**: change its value (or its color); the preview follows at once and the value is **saved** into the theme's file (`tokens/tokens.css` for the base, `tokens/themes/<id>.css` for another); a toast confirms it, with **Undo**. Each row shows the token, its value or alias and the value it resolves to; search by name.
- **Copy into a new theme**: a new theme with every token value that the `:root` rules of the base and of the one shown declare; a token declared only in another rule, such as `body`, is not copied (`tokens/themes/<new>.css`, `:root[data-theme='<new>'] { … }`, listed in `design.json`); then change what differs.
- **Preview everywhere**: every page of the design shows that theme **in this browser only** (the toolbar's **Theme** select does the same from any page); the application and the screenshots are not affected.
- **Make it the theme of the application**: `design.json` `"theme"` becomes that id (after a confirmation that says what changes). The screenshots use it, and a development session implements its values (the tokens of `tokens.css` overridden by the theme's file).
- Tokens are created in `tokens.css` (a new name for a new need); a theme only gives existing tokens other values (`npm run check` warns otherwise). Writes go through the server (`/__themes`), same origin only. A stylesheet that is damaged (something not closed) or not UTF-8 is refused and nothing is written; a `tokens/themes/<id>.css` that `design.json` does not list is never written over.

## Wireframes: the owner's sketch of a screen

`/wireframes/` (toolbar of every toolkit screen: **Wireframes**): the owner draws the screen they want, before any design, and says what each part is; an agent builds the real design from it. A wireframe is saved as `content/ui/wireframes/<folders>/<id>.json` (the source, exact) and `<id>.svg` (its image, made at each save, notes numbered and listed under it); `npm run shoot -- wireframes` makes a PNG of each in `content/screenshots/wireframes/` for an agent that reads images.

- **Structured**: the tools **Box** (a section, a card, a panel), **Heading**, **Text**, **Button**, **Field**, **Image**, **List** (one row per line of its text), **Icon**, **Line**, **Note** (a sticky note on the board): drag to draw (a click gives the usual size), everything on an 8 px grid. **Select** (V): click, drag to move, the four corner handles to resize, arrows to nudge (Shift: 8 px), Delete, Ctrl D to duplicate, Ctrl Z and Ctrl Y, bring to front or send to back. Keys: V, P, B, H, T, U, I, G, L, O, R, N.
- **Freehand**: the **Pen** (P) draws a stroke. With **Recognise shapes** on (the default, kept in this browser), a stroke that looks like a rectangle becomes a box, a straight one a line, a round one an icon, on the grid; anything else stays a **freehand drawing** (type `sketch`, its points kept). Every element, recognised or not, is then edited like the others; a freehand drawing becomes structured by changing its type in the inspector.
- **The inspector**: the selected element's type, the **text it shows**, the **note for the agent** (what it is, what it does, where it goes: "this is the page X", "put the filters here"), its place and size; with nothing selected, the wireframe: title, the **design page** it is for (an existing page or one to create), size (phone, tablet, desktop or custom), the **note about the whole screen**, the command to give an agent and the image.
- **Save** (Ctrl S) writes both files; leaving with unsaved changes asks first; deleting a wireframe asks first (`PUT` and `DELETE /__wireframes`, same origin only).
- **For an agent**: `npm run wireframes` lists them; `npm run wireframes -- <id>` gives one in reading order (top to bottom), each element with its text and the owner's note, and the files to look at. A JSON edited by hand: `npm run wireframes -- svg` makes the images again (`npm run check` warns when an image is missing or older than its JSON).

## Parts and roles

The toolkit has four parts: **ui** (the board, frame, themes, comments, spec and the design pages), **wireframes**, **architecture** and **documents**. `design.json` `"features"` turns a part off for the whole project (`{ "architecture": false }`); each person hides more for their role in the preferences (**Parts shown**, kept in their browser), so a designer, an architect or a product owner sees only their screens. Hiding changes what the screens show, never the files: an agent reads and writes every part.

## Folders

Everything is put away in folders, as deep as wanted (a repository with a web app, a mobile app and a back end: `web/…`, `mobile/…`, `backend/…`):

- **Wireframes and diagrams**: the id holds its folders (`mobile/onboarding/sign-in` is `content/ui/wireframes/mobile/onboarding/sign-in.json`); the screens list them by folder, **New** asks for the folder, and **Folder and name** in the inspector moves or renames one. An agent writes the JSON at that path, or moves both files (`.json` and `.svg`) together, and updates the documents that show it (`dezaign:<kind>/<id>`; the toolkit does it by itself).
- **Documents**: plain folders under `content/documents/` and `content/architecture/docs/`; the screens list them the same way.
- **Pages and components**: `design.json` `"folder"` on the entry (`{ "id": "sign-in", "folder": "mobile/onboarding", … }`) groups them in the board (a section per folder) and the sidebar. Their files stay flat in `pages/<id>/` and `components/<id>/`: their id is also their CSS block, the prefix of their text keys, their element name (`ds-<id>`) and their URL, which a development session relies on. Two pages of two apps cannot share an id: give them a prefix (`mobile-sign-in`).
- **Managed in the screens** (every list: wireframes, diagrams, documents, architecture documents, and the sidebar's pages and components): **New folder** at the top of a list makes an empty one (`client-front-end`, `admin/front-end`); on a folder, its buttons add an item or a sub-folder in it, rename or move it (its full path; what it holds follows), or delete it (only when empty). Drag an item, or a folder, onto a folder (or onto the root of the list) to move it there. A folder stays until it is deleted, even empty: on disk it then holds a `.gitkeep`; for pages and components `design.json` `"folders": { "pages": [...], "components": [...] }` keeps the empty ones. The server does it through `/__folders` (`toolkit/tools/app/folders/`); a moved wireframe or diagram is followed by the documents that show it, and a moved document's own links to its canvases are made again.

## Spaces: parts of the UI design that inherit

A design for several applications (a client web app, a client mobile app, an admin…) is cut into **spaces**, which nest: `client`, `client/web`, `client/mobile`, `admin/web`. The root of `content/ui/` is the **shared** space: what it holds applies to every space.

- **On disk**: a space is a folder `content/ui/<space>/` with the same folders as the root, all optional: `pages/`, `components/` (with its own `index.js` and `components.css`), `spec/`, `tokens/` (`tokens.css`, `themes/<id>.css`), `styles/`, `i18n/` (`<lang>.json`, or `keys.ts` and `<lang>.ts`). Its URLs follow: `/client/web/pages/home/`, `/client/web/spec/`. A space is never named like a folder of the design or a screen of the toolkit (`pages`, `tokens`, `themes`, `documents`…).
- **design.json**: `"spaces": [{ "id": "client/web", "title": "Client · Web", "platform": "web" }]` (every space above it listed too); a page or a component has `"space": "client/web"` (none: shared). A space's empty folders are its entry's `"folders"`.
- **What a page sees** is its chain, from the shared space down to its own (`lib/spaces.js`, `lib/runtime.js`): the tokens and the styles of every level in that order (a lower level adds tokens or gives them another value), the texts merged (a key of a lower level wins), the components of every level. Never those of a sibling space: `npm run check` says so, and then the component moves up to a space both see (often the shared one).
- **Ids**: a component's id is unique in the whole design (its element `ds-<id>` is global); a page's id is unique in its space (two spaces may each have a `home`). A page's reference in a document holds its space: `dezaign:page/client/web/home`.
- **In the toolkit**: the sidebar shows the spaces as a tree (New space, rename or move, delete an empty one, create its spec); drag a page or a component onto another space to move it (its folder, its registration, its texts when the old space is not above the new one, its comments and the documents that show it follow; a text the new space already has is kept there). The board groups by space; its space select shows one space with the components it inherits, dimmed; a card's quick action moves it. The themes page edits a space's own token values (Reset gives the inherited value back). The Edit mode writes a style or a text where the page gets it from.
- **An agent** creates a space by adding it to `"spaces"` and making its folder; it puts what every space needs in the shared space, and what one application needs in its space. `npm run shoot -- client/web` shoots a whole space; `npm run check` checks every space like the shared one.

## Diagrams: the architect's drawings

`/architecture/` (toolbar: **Architecture**): diagrams of the system, for the architect and for any agent to read. A diagram is saved as `content/architecture/diagrams/<folders>/<id>.json` (the source) and `<id>.svg` (its image, notes numbered and listed under it); `npm run shoot -- diagrams` makes PNGs in `content/screenshots/diagrams/`.

- **Tools**: **Select** (V), **Link** (K: drag from one element to another), and the **shapes** of the palette: box, service, circle, decision, cloud, database (disk, storage), server, user, queue, web app, mobile app, document, zone, text, note. Drag to draw (a click gives the shape's usual size), on an 8 px grid; drag to move (a **zone** takes along what it holds), corner handles to resize, arrows to nudge, Delete, Ctrl D, Ctrl Z / Ctrl Y, Ctrl S.
- **The inspector**: an element's shape, label, **note for the reader**, color (7) and place; a link's label, note, line (solid or dashed), arrow (end, both, none), reverse; the diagram's title, size, note, the command for an agent and the line to show it in a document.
- **Shapes are SVG files**: `toolkit/shapes/<id>.svg` (the base ones) and `content/architecture/shapes/<id>.svg` (the project's: a new kind of element, or one that replaces a base one of the same id). Format of a shape: `references/structure.md`, "A shape". `npm run diagrams -- shapes` lists them; after adding or changing one, `npm run diagrams -- svg` makes the images again.
- **For an agent**: `npm run diagrams` lists the diagrams; `npm run diagrams -- <id>` gives one in words: each element top to bottom (its shape, label, the zones it is in, its note) and each link (`"API" (Service) → "Orders DB" (Database): SQL`). An agent asked to draw one writes the JSON (format: `references/structure.md`, "A diagram") and runs `npm run diagrams -- svg` and `npm run check`.
- The architecture documents (`content/architecture/docs/`) open in the same screen, under the diagrams.

## Documents: features, plans, architecture

`/documents/` (toolbar: **Documents**): the project's Markdown documents, `content/documents/` (features, plans, notes, anything the project writes down), in folders; the architecture documents are the same, in `content/architecture/docs/`. They are plain Markdown files: agents read and write them directly (`npm run documents` lists them, with the canvases each one shows), people read and edit them in the toolkit.

Feature specifications, plans and architecture documents are design documentation (functional and architectural design, next to the UI design): an agent that writes one puts it here, unless the project already keeps its documents elsewhere, which it then follows (skill `design-prototyping`, "Documents, architecture and plans in the design folder").

- **Read**: the document rendered, with its canvases shown live; the inspector gives its outline (click to go), the canvases it shows, and **Folder and name** (move or rename) and Delete.
- **Write**: the document itself is editable, as in a word processor: type in it, select and use the toolbar, or click the **+** at the left of a block (or type **/** in an empty line) to add after it a text, a title, a section, a list, a checklist, a quote, a code block, a table, a divider or a canvas. What is typed is written back as Markdown (`lib/markdown-dom.js`), so the file stays the source; Ctrl + click follows a link.
- **Markdown**: the Markdown at the left, the same editable result at the right as you type; the toolbar sets titles (H1, H2, H3), bold (Ctrl B), italic (Ctrl I), struck, code, link (Ctrl K), lists, checklists, quotes, code blocks, tables and dividers on the selection; **Insert a canvas** puts the line that shows a diagram, a wireframe or a page (with a state) at the caret, its path relative to the document. Save: Ctrl S.
- **Showing a canvas** (embeds): a Markdown image or link whose title starts with `dezaign:` names a canvas. Any Markdown reader (GitHub, an editor, a model) shows the image and reads what it is and where; the toolkit shows the canvas itself, zoomed with − Fit + or Ctrl + wheel and moved by dragging, with **Open** to its editor; a page is shown live in a frame:

  ```md
  ![Diagram: System overview](../architecture/diagrams/overview.svg "dezaign:diagram/overview")
  ![Wireframe: Sign in](../ui/wireframes/mobile/sign-in.svg "dezaign:wireframe/mobile/sign-in")
  [Page: Home, empty](../ui/pages/home/index.html "dezaign:page/home?state=empty")
  ```

  The path is relative to the document's folder (one more `../` per subfolder). `npm run check` warns when a document shows a canvas that does not exist anymore.
- Raw HTML in a document is shown as text, never run.

## Delivering the design to another repository

When the design lives in its own repository (the designers') and the application in another (the developers'), `npm run deliver` sends a part as a branch and a pull request, in one command:

- **Set up once**, in `design.json`: `"delivery": { "repository": "<git URL or local path>", "base": "main", "folder": "design", "paths": { "documents": "docs" } }` (`folder`: where the toolkit sits in their repository; `paths`: a part that goes elsewhere than `<folder>/content/<part>`; neither takes `..` nor `.git`). A part kept in another repository gets its own entry, any key left out coming from the top level: `"parts": { "documents": { "repository": "<the docs repository>", "base": "develop", "path": "docs" } }`. Any git host works (GitHub, GitLab, Bitbucket, Azure DevOps, a self-hosted server, a local path): git clones and pushes with the person's own credentials.
- **The parts**: one, several or all, by name: `npm run deliver -- ui`, `-- ui documents` (or `ui,documents`), `-- all`; `-- toolkit`, the toolkit itself, goes alone. `npm run check` must pass; open changes and comments are said and asked about; each repository is cloned in a temporary folder, the parts going there replace their copy on one new branch (`design/<parts>-<date>`), pushed, and a pull request is opened (`gh` or `glab` when installed and signed in, else it says where to open it): one branch and one pull request per repository. The commit and the pull request list the design changes delivered. `--dry-run` says what would change, `--yes` goes on without asking (an agent asks the owner first), `--no-pr` pushes the branch only, `--message "…"` sets the commit's first line.
- **Getting the design from a repository**: `npm run deliver -- pull ui`, `-- pull ui architecture`, `-- pull all` brings the version of those parts kept in their repositories here (said first, asked before it replaces files; `--dry-run` lists them). A part's folder that is there as a link leading outside their repository, a broken link or a file is refused, by `deliver` and `pull` alike. The same settings serve both ways: in the developers' repository, `"repository"` names the designers' one, and `pull` fetches the design from it.
- **Their type check**: a delivered `ui/` holds TypeScript that imports `/lib/…`, and `tsconfig.json` is not delivered: a developers' repository with its own `tsconfig.json` excludes the folder `ui` is delivered to (`design` by default; the one of `folder` or `paths` when set), as in "Scripts: TypeScript" (`references/structure.md`).
- **Nothing of theirs is overwritten unseen**: `content/.delivery/<part>.json` keeps the copy this repository last delivered or pulled. If their copy changed since (a fix made on their side), nothing is sent: the files are listed, and `npm run deliver -- pull <part>` brings their version here (look at it, check, commit), then deliver again. Delivering again before the last pull request is merged says so instead of opening a second one.
- Git does the sending, with the person's own credentials; the toolkit stores none.

## The frame: a page in a device

`/frame/` (toolbar: **Frame**, or a board card's quick action) shows a page of the design inside a device on a large canvas: **phone**, **tablet**, **desktop application window** (title bar with the application's name) or **browser** (address bar). The page is the real one: navigate in it, use it, comment it, edit it as anywhere else (its toolbar starts collapsed, a round button in the corner); the sidebar picks the page. Drag the round handle at the bottom right (or use the arrow keys on it) to resize the screen and see the layout respond, pick a **breakpoint** button (those of `design.json`, else xs 375, sm 576, md 768, lg 1024, xl 1280, xxl 1536, fhd 1920, qhd 2560, uhd 3840 (4K); the one the current width falls in is marked), type an exact width and height (or step them: the two arrows at the right of each field, a click 1 px, Shift-click 10 px, held to repeat; in the field ↑ ↓ 1 px, Shift 10 px, Page Up / Page Down 100 px; from 240 to 3840 × 2160 px), **Rotate**, zoom with −, Fit and +. The URL keeps the page, the device and the size (`/frame/?page=/pages/x/&device=phone&w=390&h=844`), so a link reopens the same view. A desktop application (`"platform": "desktop"` in `design.json`) is designed the same way: its screens are pages, shown in a window frame.

## Edit mode: change a style or a text without an agent

Pick **Edit** in the toolbar (key **E**, or `?mode=edit`): the **layers** of the page (the elements of its `main`) open at the left, the **inspector** at the right. Select an element by clicking it in the page or in the layers; the inspector shows the class the change goes to (chips to pick another class), the file it is saved in, how many elements use the class, and the element's properties in groups that open and close (filter field at the top):

- **Layout**: display, direction, wrap, alignment, justification, gap.
- **Spacing**: padding, padding-block, padding-inline, margin, margin-block, margin-inline.
- **Fill and border**: background color, background image (a **Gradient** helper: two color tokens and an angle), border width, style, color, radius.
- **Text**: color, size, weight, alignment.
- **Size**: width, max width, min height.
- **Effects**: opacity, shadow, backdrop blur.
- **Position**: position, top, right, bottom, left, z-index.

Each property shows its token (or raw value) and the value it resolves to; its picker lists the matching **tokens** (and the usual keywords) under a free field (type a value, Enter). The value applies at once to **the class**, so every element with that class changes, everywhere on the page; the field is marked changed, and the toolbar counts the unsaved changes. **Save** (toolbar, or Ctrl/⌘ S) writes each change into the stylesheet where the class is styled: its rule in the component's stylesheet, else the page's `page.css` (`pages/<id>/page.css`), or `styles/base.css` for a shared utility. A change that goes beyond the page (a component's or a shared stylesheet) asks first, listing each change. A class with no rule yet gets one in the file it belongs to. A toast names the files written, with **Undo** (writes the previous values back). **Discard** drops what is not saved. Rules:

- **Where the change goes**: an element that belongs to a **component** is changed **in the component** (`components/<id>/<id>.css`), even when you select it on a page, so every page using the component changes; an element that belongs only to the **page** is changed in the page's `page.css`. How it is decided: a class whose block is a component id (`.toggle__face`) or that is already styled in a component's stylesheet goes to that component; a class whose block is the page id (`.dashboard__card`) goes to the page; a class styled in `styles/base.css` (a shared utility) goes there, with a warning; an unknown class inside a component goes to that component, else to the page. When the page's `page.css` also styles a component's class (an override), the panel says so.
- The element's own class is chosen first (`block__element`), a shared utility last; the chips switch the class to edit.
- Tokens only: a raw size or color is accepted by the free field but `npm run check` refuses it; the field is marked and says so.
- Only plain, top-level rules are written (`.class { … }`); a rule inside `@media`, a state selector or a nesting is left to an agent.

**Texts** (the inspector's first group, **Texts**): the text keys of the selected element and of what it holds (`data-i18n`, and the keys of `data-i18n-attr` with their attribute), each with a field per language of `design.json`, the language shown first (marked **Shown**); a counted key shows each plural form (`.one`, `.other`…). Typing shows the text at once in the page when it is the language shown, and counts as an unsaved change; **Save** writes it into the language file (`i18n/<lang>.ts`, that text only; or `<lang>.json`, keys kept in alphabetical order), with the same toast and **Undo**; **Discard** puts the page back. Rules:

- **A key is the one source of its text**: changing it changes every page and component that uses it, in that language. The group says in how many files the key is used; a key used beyond this page (a component's key, `common.*`, a key of the shell) is marked **Shared beyond this page** and Save asks first, naming the files. To change a text on one page only, an agent gives that page its own key.
- The `{placeholders}` of the default language stay: a text with an unknown placeholder, or one that drops a placeholder (except a plural form, "One item" for `{count}` = 1), is refused with the reason. A text cannot be empty.
- Only existing keys are changed (a missing translation of an existing key can be filled); new keys, and texts written as data in the markup (names, amounts: the group says so), are an agent's work.
- Needs `npm run serve` (`GET` and `PATCH /__texts`).
- Free positioning by dragging is not offered: positions in a page come from layout (gap, alignment, margins) and, for an overlay, from `position` and its offsets.
- Writes go through the server (`PATCH /__styles { file, selector, property, value }`, same origin only), to `pages/*/page.css`, `components/*/*.css` and `styles/*.css` only. A stylesheet that is damaged (something not closed) or not UTF-8 is refused with its path, and nothing is written: correct the file first.

## Review comments

- **Leave one**: pick **Comment** in the toolbar (key **C**, or `?mode=comment`), then click any element of a page, a component demo or the spec: a field opens next to it; type, **Comment** (or Ctrl/⌘ Enter). The comment shows as a numbered pin next to its element: amber while **open**, blue once an agent marked it **resolved** (shown "To check"), green when the owner marked it **done**.
- **This page**: in Comment mode, the panel at the right lists the comments of the page or component you are on, in every state, by status (Open, To check, Done, All); a click opens one (in its state).
- **Read, change or delete one**: click its pin or its row: its thread in the panel (text, element, state and language, history: who, when, what was done), **Mark done** and **Reopen** with an optional note, and **Delete** (after a confirmation). An agent never marks a comment done: it marks it **resolved** with a note of what it changed; the owner checks each resolved comment and marks it done, or reopens it. While the comment is **open**, its text is in a field: change it and **Save the text**; a comment marked done keeps its text (reopen it to change it). Each action ends with a toast.
- **In dialogs**: a dialog opened over a page (an overlay) follows the mode of the page: in **Comment** (or **Edit**) mode, click its elements as anywhere else; the comment belongs to the dialog's own page and state, so "Go to the element" opens that page with the dialog shown. The mode stays while you move between pages of the same tab, until you pick Preview.
- **All comments**: `/comments/`, opening on those **to check** (resolved by an agent, the owner's job), then open, done or all, grouped by page, searchable; the selected one at the right with its history and the same actions; "Go to the element" opens the page in the comment's state and language, in Comment mode, with the comment open.
- **For an agent** (no server needed): `npm run comments` lists the open ones with where each is (the page, the state, a CSS path, the section marker, the component, the text key and the text); `npm run comments -- resolve C-003 "what changed"` marks one resolved (`done` is refused: it is the owner's); `npm run comments -- resolved` lists those waiting for their check; `npm run comments -- all` lists everything (costly: prefer the open ones). Reopening is the owner's. `npm run comments -- check` opens the pages and lists the comments (not done) whose element is lost or changed; `npm run comments -- anchor C-003 "<css selector>" "note"` moves a comment onto the element that now stands for its own (the first anchor stays as its `origin`, shown as "First pinned on" in its thread). When done comments pile up (20 or more, or done more than 30 days ago), `npm run comments` and `npm run status` say so: `npm run comments -- clean [days]` shows the old done ones, and `-- clean [days] --yes` deletes them, only after the owner said yes (skill `design-prototyping`).
- **Storage**: `comments.json`, committed. A comment is `{ id, status (open|resolved|done), page, state, lang, anchor: { selector, marker, component, i18n, text, tag }, origin (the first anchor, once a comment was re-anchored), body, createdOn, history: [{ on, by, status, note }] }`. The server writes it (`GET /__comments`, `POST /__comments`, `PATCH /__comments/C-001 { status, note }` or `{ body }` while open, `DELETE /__comments/C-001`), accepting writes only from the design's own pages (same origin, JSON).

## The specification

`spec/index.html`: the foundations generated from `tokens.css` (colors, type scale, spacing with pixel values, radii, shadows, sizes), the component demos generated from `design.json`, and the hand-written rules (typography roles, where each spacing step is used, layout, patterns). A subject that needs more gets `spec/<subject>.html`, linked from the index, with its scenarios in `spec/screens.json`. A new token group gets its section (`data-token-group="<group comment>"`).

## Commands (from `design/`)

| Command | What it does |
|---|---|
| `npm run serve` | the design at `http://localhost:4300/` (the board), loopback only, under `localhost`, `127.0.0.1` or `[::1]` with its port (403 under another name: a tunnel or a forwarding to another port gets it); also the comments API. Another port: `npm run serve -- --port 4400` (or `-p 4400`, a bare `4400`, or the `PORT` environment variable); a port already used is said, never taken silently. The URLs in these skills then use that port |
| `npm run check` | every page and component of `design.json` has its files and registration; the spec exists; every language has every key and every key used exists; the TypeScript has no type error (a `.js` is not type-checked); no raw color or size, no inline style; the journal is valid; no page, component, language, theme or viewport name with `..`, a backslash or a control character. Warns about a file or folder it cannot reach (a broken link, or one that leads outside the design). Warns: unused keys, component markup written by hand in a page, a finished change missing a section of its template, texts still in JSON, a script there both as `.js` and `.ts`, screenshots older than the design, `content/screenshots/` absent (once) |
| `npm run shoot [-- pages/<id> \| components/<id> \| spec \| wireframes \| wireframes/<id> \| diagrams \| diagrams/<id>] [--lang fr] [--viewport mobile]` | one PNG per scenario × language × viewport in `content/screenshots/`, replacing the target's old ones; prints `OVERFLOW` when a page is wider than its viewport |
| `npm run diagrams [-- <id> \| shapes \| svg]` | the architecture diagrams: the list, one in words (elements, zones, links, notes), the shapes, or every image made again |
| `npm run documents` | the Markdown documents (content/documents/, content/architecture/docs/), with the canvases each one shows |
| `npm run deliver -- <parts> [--dry-run] [--yes] [--no-pr]` / `-- pull <parts>` | sends one part, several (`ui documents`) or `all` (and `toolkit`, alone) to their repositories as pull requests; brings them back from there ("Delivering the design") |
| `npm run migrate [-- --dry-run]` | moves a design made with an older toolkit into the current layout (the UI design into `content/ui/`) and converts its JSON texts to typed texts; `--dry-run` only says what would move, be converted and be removed (`npx dezaign migrate --dry-run`), any other argument is refused |
| `npm run wireframes [-- <id> \| svg]` | the owner's wireframes: the list, one in reading order with its texts and notes and its files, or every image made again from its JSON |
| `npm run status` | changes in progress, changes not yet in the backlog, changes in the backlog, open review comments, resolved ones waiting for the owner's check, decisions not yet in the shared memory, and a warning when done comments pile up |
| `npm run comments [-- all \| resolved \| resolve C-001 "note" \| reopen C-001 "why" \| check \| anchor C-001 "<selector>" \| clean [days] [--yes]]` | the review comments for an agent; `check` finds the comments whose element is lost or changed, `anchor` re-pins one; `clean` lists (and with `--yes`, after the owner's OK, deletes) the comments done more than 30 days ago |

Scenarios (`screens.json`): `{ "name", "state", "viewports", "fullPage", "measure", "steps": [{ "click" \| "focus" \| "hover" \| "fill" \| "measure": "<selector>", "value" }] }` (`references/structure.md`).

## When something is missing

- **A design file that is not UTF-8** (Latin-1, Windows-1252): JSON files (`design.json`, `comments.json`, JSON texts, wireframes, diagrams), Markdown documents and stylesheets still show, with `�` in place of the characters that cannot be read, but they are not rewritten: the action is refused with `<path> is not UTF-8 text: save it as UTF-8 first`. Save it as UTF-8, reload the page (a screen that was given the old text is refused), then edit; `check` does not report these files. A UTF-16 JSON file cannot be read. Typed texts (`i18n/*.ts`) and `.ts` scripts that are not UTF-8 are not served (the page falls back to the default language; a script shows why), and `check` reports them as errors.
- **No Chrome or Edge, no `DESIGN_BROWSER`**: everything but the screenshots works; say so. Do not download a browser unasked.
- **No Node**: a design in JavaScript and JSON opens through any static server (TypeScript scripts and typed texts need `serve`), but the check, the shots, the comments and the board's comment counts need Node 26+.
- **The server is not running**: start `npm run serve`; opened from the file system, a page has no runtime, texts nor scripts.
- **A page that does not react** after its script changed: a stale tab; reload. A script that sees no element: it ran before the shell rendered (see "Live pages"). A panel at the bottom of the page: a script does not compile (it names the file and line). On a narrow page the toolbar can cover it: **.** collapses the toolbar.

## When the toolkit itself is at fault: an issue for its author

Some problems are not the project's design but the toolkit's: a screen or a command that misbehaves, a check that is wrong, a skill or the review agent that leads astray, a need of the owner that only a change of the toolkit can meet. Nothing in the project can fix them, and `node_modules/dezaign-toolkit/` is never edited. The toolkit's author learns of them through the issues of its repository:

1. **Make sure it is the toolkit**: reproduce it on a minimal case, read the version (`npx dezaign --version`); `npm install --save-dev dezaign-toolkit@latest` may already fix it (then `npx dezaign migrate` and `npx dezaign skills`).
2. **Look for it first**: `gh issue list --repo arnoldatse/dezaign-toolkit --search "<words>" --state all`, or https://github.com/arnoldatse/dezaign-toolkit/issues. Already reported: say so, and add what is new there as a comment (after the owner's yes), never a second issue.
3. **Write it** with the fields of the repository's forms (bug: version, where, what happens, what should happen, steps, environment, reported by; improvement: the need, an idea, version, asked by), in English. **Nothing private**: no client or product name, no screen, text, token, credential or file of the project; a small made-up example instead.
4. **Show the draft to the person you work with, and open it only after their yes**: `gh issue create --repo arnoldatse/dezaign-toolkit --label bug --title "[Bug] …" --body-file <file>` (`--label enhancement`, `[Improvement] …` for a need), "Reported by: an agent, on behalf of the person it works with". Without `gh` or its sign-in: give them the link `https://github.com/arnoldatse/dezaign-toolkit/issues/new?template=bug_report.yml` (or `feature_request.yml`) with the text to paste.
5. **Meanwhile**, keep the project going: a workaround in the design (never in the toolkit), said in the end report with the issue's link, to be removed once a version fixes it.

