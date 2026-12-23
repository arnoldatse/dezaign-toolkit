---
name: design-prototyping
description: How to design an application's screens with the design owner in the repository's design/ folder (the design toolkit, skill design-toolkit) - the design session from brief to validation, live pages they can use like the application, their review comments, the design-guardian review before they see anything, the journal of their decisions and design changes carried into the project's backlog (the tool that defines and organises the development tasks), and how a development session implements a validated screen. Use when the design owner asks to design, prototype, mock up, review or validate a screen, component or flow, and when a development session implements a screen that has a design. How each part of the toolkit works (files, runtime, board, comments, commands) is the skill design-toolkit. Not for production styles (design-tokens-styling) nor i18n code (typed-keys-internationalization).
---

# Design prototyping with the design owner

## Purpose

The design of an application lives in its repository, next to its code, so that it never depends on one agent, one tool or one account:

- **a design session** builds the screens the owner wants to see, as simple pages they can open and click, and gets them validated;
- **a development session** implements a validated screen exactly as validated, by reading a short spec, a few screenshots and the marked part of the markup, without spending many tokens;
- the design **changes cheaply**: a color is one token, a text is one key with one value per language, a piece used on ten pages is one component.

## The toolkit

The design is built with the design toolkit, a folder `design/` of plain web pages: **read the skill `design-toolkit` first** (its folder, the registry `design.json`, components, states, live pages, the runtime and toolbar, the board, the comments, the spec and the commands). The design itself is in `design/content/` (the toolkit around it is replaced on an update, never edited by a design session); the UI design is in `design/content/ui/`, and the paths below (`pages/<id>/`, `DECISIONS.md`, `changes/`…) are under it. This skill is the method: how to work with the owner, step by step, so that what they see is what they asked and a development session can build it without guessing.

References of this skill: `references/implementing.md` (a development session reading a design), `references/design-review.md` (the design guardian's checklist). The toolkit's formats and templates: `design-toolkit/references/structure.md`.

## Setting up (once per repository)

1. Install the toolkit in `design/` (skill `design-toolkit`, "Installing it in a repository"), with the project's visual identity in `tokens/tokens.css`.
   **Identify the target technology**: read the repository to see how the application's front end is built (its manifests and sources: `package.json`, `pubspec.yaml`, `Cargo.toml`, `*.csproj`, `build.gradle`, `Package.swift`…, and the project's agent instructions): the language, the UI framework or toolkit (Angular, React, Vue, Svelte, Flutter, SwiftUI, Jetpack Compose, WinUI, Qt, Tauri with a web front…), how it styles (CSS, SCSS, utility classes, a theme object, native styles), its component library and its i18n system. Write it in `design.json` `"target"` (`design-toolkit/references/structure.md`), with where the project's own front-end rules are. No front end yet: write what the owner plans, or `"not chosen yet"`, and update it when it is chosen.
2. Point the project's agent instructions file (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`… whichever the project uses) to `design/` and to both skills, so every agent finds them, and name there:
   - **the design owner**: the person whose design it is, who gives the decisions, validates, and alone marks review comments done;
   - **the backlog**: the project's backlog (the tool where the development tasks are defined and organised: GitHub Issues, Jira, Linear, Notion, Trello, a file in the repository…, reached through the agent's tools or connectors), how its tickets are written (fields, columns or statuses, language) and where a design ticket goes;
   - **the shared memory**, if the project keeps one outside the repository (a wiki, a knowledge base): where the design decisions are copied. Without one, `DECISIONS.md` is the record and its entries say `Memory: not used`.
3. The review agent `design-guardian` is installed by `npx dezaign-toolkit init` (or `npx dezaign skills`) where the project's agent tools read their agents (`.claude/agents/` for Claude Code, `.codex/agents/` for Codex; another tool: copy it from `.agents/agents/` into its folder, in its format). **Set its model** in the tool's format (the file ships without one, so the toolkit stays agnostic of any provider). Agents are usually read at session start: open a new session after adding it. A tool without subagents runs the same review itself ("Design review" below).

   **Choosing the guardian's model.** The guardian guides the design sessions, which may run on models that code well but reason less: it must anticipate, see what will go wrong later and explain each fix. Pick a model with **strong reasoning**, never the fastest or cheapest tier of a provider. References at the time of writing (December 12, 2026), the minimum by provider:

   | Provider | Minimum |
   |---|---|
   | Anthropic (Claude) | Claude Opus 5.5 |
   | Google (Gemini) | Gemini 4 Neon |
   | OpenAI (GPT) | GPT-6.2 Sol |

   For another provider, take its model of the same level (the reasoning tier comparable to the ones above, not its fast or small one). A more capable model is fine when the owner usually works with one for such tasks; the ones above are recommended, as they are enough for this review. When these names are outdated, take the current model of the same tier. Write the choice in the project's agent instructions next to the design part, so the next setup or update keeps it.

4. **Offer to design the existing application.** When the repository already has an application with screens (or a design elsewhere: a design tool, an artifact, mock-up images), once the setup is done and `npm run check` passes, ask the owner whether to design what exists now in `design/`, cleanly, so that every later fix and feature starts from a sound base. On their yes, follow "Designing an existing application" below; on their no, nothing more.

## Designing an existing application

The goal: `design/` describes the application as it is meant to be, built cleanly. Its screens, components, texts and behavior come from what exists, its defects do not. It works whatever the application is built with (web or not): the session reads and understands the code in its own technology.

1. **Agree on the scope** with the owner: every screen, or the ones they name, and in which order (the most used first, or the shared frame and components first). Open one change, `DC-<nnn>-design-of-the-existing-application`, that will carry the inventory and the differences.
2. **Gather every source**, not only one:
   - **The project's documents, where the owner and their agents keep them**: the files of the repository (feature lists, specifications, design and architecture documents, ADRs, READMEs) and the external tools the project's agent instructions name (Notion, Confluence, Jira, Linear, Trello, a wiki…), reached through the agent's tools and connectors. They say what each screen is for and the rules it follows. A source named but out of reach: say so to the owner, do not guess its content.
   - **The code**: routes and navigation, screens and their components, the theme and styles (colors, typography, spacing, radius, shadows, breakpoints or size classes), the shared components, the i18n files and their texts, the states each screen handles (loading, empty, error, disabled, forbidden), the forms and their validation, the dialogs, the responsive or adaptive rules.
   - **The running application**, when it can be run: screenshots of its screens and states, in the session's scratchpad (not committed), as a reference of what exists.
   - **An earlier design**, if there is one (a design tool, an artifact, mock-up images): noted as a source in `DECISIONS.md`.
3. **Inventory first**, in the change file: the screens (with their route), the shared components, the tokens found in the theme, the states, and the documents used. Show it to the owner before building.
4. **Build from the bottom**: tokens from the application's theme (semantic names that the application can map 1:1), then the shared components, then the pages, each live and with every state the code handles. Keep the application's text keys and texts (`i18n/keys.ts` and `<lang>.ts`, or the design's `<lang>.json`), so the mapping stays direct. The usual method holds for every page: "Design session" steps, "Visual rigor", the two sections for the development session, the guardian.
5. **Clean, not a copy of the defects**: a visual bug of the application (text badly placed, overflow, overlap, misalignment, a layout that breaks at some width, a missing state, two looks for the same thing, a value off the scale) is **not reproduced**: the design shows it right. Each one goes into the change file, subsection "Differences with the current application" (of "What changed"): what the application does, what the design does, why. Fixing a defect needs no decision; changing the look or the behavior beyond a fix, or adding what the application does not have, does: ask the owner (through the decision proxy where the project has one).
6. **Nothing of the existing is lost**: every section, action, field, state and rule of an existing screen is in its design page, or its absence is a decision of the owner.
7. **Validation and backlog**: the owner validates page by page as usual. At the end of the session, the differences become tickets in the backlog ("End of a design session"), so the development fixes the application to match the design. From then on, `design/` is the source of truth.

## Design session: building a screen

Work in this order; show the owner early, iterate on their remarks.

1. **Read first**: `npm run status` (changes in progress, changes not yet in the backlog, decisions not yet in the memory: carry what is pending first, see "End of a design session"), `npm run wireframes` (the owner's wireframes: one for the screen you build is part of the request, see "The owner's wireframes"), `npm run comments` (the owner's open review comments: those this request touches are handled with it, the others are offered to the owner at the end, see "The owner's review comments"), `design.json`, `DECISIONS.md`, `tokens/tokens.css`, the list of components and their `.md` files, the project's visual identity, and the feature's specification when one exists.
2. **Open the change**: copy `changes/_TEMPLATE.md` to `changes/DC-<next number>-<kebab-title>.md` (`status: in-progress`), or reopen the change in progress for the same work. Fill it as you go, not at the end.
3. **Restate the brief** in a few lines: the pages, their purpose, their states, what is out of scope. Ask the owner what the brief and the specification leave open (through the decision proxy where the project uses one); do not invent product behavior.
4. **Reuse before creating**: an existing component, utility class or token. Create a component when a piece appears on two pages or more, or is a self-contained control (`design-toolkit/references/structure.md`, "Adding a component"). Register it in `design.json`, `components/index.ts` (or `index.js`) and `components/components.css`.
5. **Tokens only**: no raw color or size in a page or component stylesheet (`npm run check` refuses them). A missing value becomes a new semantic token in `tokens/tokens.css`, with a line in `DECISIONS.md`.
6. **Write the page** (`pages/<id>/index.html` and `page.css`), following the markup rules below, **and make it live** (see "Live pages" below): whoever opens it must feel the application, not a picture of it.
7. **Every state** the screen can be in has its scenario: at least the normal one, and where they apply empty, loading, error, long content, a disabled or forbidden action, an open dialog or menu. States are switched with `?state=` (`data-states` on `<body>`, `data-show-in` on the sections); interactions that need a click or a focus are steps of `screens.json`.
8. **Write `page.md`** (template in `design-toolkit/references/structure.md`): purpose, sections with their markers, components, states, interactions and links, texts, responsive behavior, "For the tickets" (the data the screen needs, the rules it shows, the open questions), and the two sections for the development session (see "Writing for the development session" below): **How the design builds it** and **Implementing it**. A component's `.md` has the same two sections.
9. **Specify**: add to `spec/` every rule the page introduces or relies on that a screenshot does not make obvious (see "The design specification"), and measure scenarios for its key spacing.
10. **Check and shoot**: `npm run check` (exit 0 required), `npm run comments -- check` (every comment still on its element; re-anchor the others, see "The owner's review comments"), then `npm run shoot -- pages/<id>` (and `-- spec` when the spec changed).
11. **Clean it yourself before the guardian** (see "Visual rigor" below): the guardian checks work that is already clean, it does not find your defects for you. Go through section 2 of `references/design-review.md` on your own screenshots, run its responsive sweep, **walk the whole feature yourself** (every flow from its start to its end, "Live pages"), and fix every defect at its right level before step 13.
12. **Record as you go**: each decision the owner gives goes to `DECISIONS.md` with its reason, and the change file follows the work (see "The design journal").
13. **Review by the design guardian** before showing anything (see "Design review" below), then show the owner.
14. **Show the owner** (ending with the open comments, "The owner's review comments" point 8): send the screenshots of the main state in each viewport, and give them the URL to click through (`npm run serve`, then `http://localhost:4300/`, the board; the toolbar of every page switches the state, and its View menu the language). Apply their remarks, reshoot, show again.
15. **Validation is the owner's**: only on their explicit OK, set the page (and its new components) to `"status": "validated"` with `"validatedOn": "YYYY-MM-DD"` in `design.json` and in `page.md`, write the decisions in `DECISIONS.md`, reshoot, run the check, and commit (`docs(design): …` or the project's convention; never before their OK when the project says so). The screenshots are not committed (ignored by git).
16. **Hand over to the backlog** at the end of the session: close the change and create or update its ticket ("End of a design session"). The "For the tickets" section of `page.md` and the change's functional impact are what the ticket and the specification are written from.

Statuses: `draft` (being built), `review` (shown to the owner, waiting for their answer), `validated` (his OK, with the date). A change to a validated page or component puts it back to `review` until the owner validates it again, with a `DECISIONS.md` entry; the screenshots are reshot in the same change.

## The owner's wireframes

The owner can sketch a screen in the toolkit before asking for it (`/wireframes/`, skill `design-toolkit`, "Wireframes"). A wireframe for the page you build (its `page` names it), or one the owner names, is **part of their request**:

1. Read it: `npm run wireframes -- <id>` (every element in reading order, its text and the owner's note), and look at its image (`content/ui/wireframes/<id>.svg`, or the PNG of `npm run shoot -- wireframes/<id>`).
2. **What it fixes**: the sections and their order, what each holds, the texts it shows, and every note (a note is the owner's words: "this is the page X", "put the filters here"). **What it does not**: the look. Sizes, spacing, colors and fonts come from the tokens and the components; a box drawn 300 px wide is a section, not a width. Its blocks map to the existing components first.
3. A **freehand drawing** (type `sketch`) or a note that can be read two ways is a question for the owner (through the decision proxy where the project has one), never a guess.
4. Quote the wireframe in the request given to the design guardian (its id, and every note verbatim), name it in the change file (`Source: wireframe <id> (<updated>)`), and record in `DECISIONS.md` each note that decides something ("Given by: owner (wireframe <id>)").
5. Where the design differs from the wireframe on purpose (a component that already solves it, a state the wireframe did not show), say so in the report to the owner.
6. Never change, move or delete a wireframe: it is the owner's. After the design is validated, it stays as the record of what they asked.

## Documents, architecture and plans in the design folder

**Preparing a project or a feature is design work**, at three levels: functional design (what a feature does, its rules, its plan), architectural design (the system, its diagrams), UI design (wireframes, then screens). The toolkit holds all three. So when the owner asks to prepare a project or a feature, to write a specification, a feature list, a plan or an architecture document, that document is design documentation: it goes in the toolkit, where the owner reads it, comments on it and edits it later (Documents, Architecture), with the canvases that show it embedded.

**The owner's own way of working comes first.** Before writing a project document, look where the project already keeps them: its agent instructions (`AGENTS.md`, `CLAUDE.md`…), a `docs/` folder, ADRs, an external tool (Notion, Confluence, a wiki…).
- Nothing says otherwise: write it in the toolkit, as below.
- The project keeps such documents elsewhere: follow that place and its form. Never move or copy existing documents into the toolkit without the owner's yes; one document lives in one place only (two copies drift apart). When it would help the owner to see them in the toolkit, suggest it once (for documents in the same repository, the delivery `paths` can send them back where developers expect them: skill `design-toolkit`, "Delivering the design"), and write their answer in the project's agent instructions so the next session does not ask again.
- A new kind of document the project has no place for yet: the toolkit is its place.

The design folder is also where the project's written design lives, so everyone (people and agents) finds it in one place and sees it in the toolkit:

- **Feature documents and plans** go in `content/documents/<folders>/` (Markdown): what a feature does, its rules, its open questions, a plan of work. When the project keeps its feature documents there (its agent instructions say so), a design session that designs a feature updates its document: what changed, and the canvases that show it (its wireframe, its pages with their states, embedded with the `dezaign:` syntax, skill `design-toolkit`, "Documents"). Development agents read and update the same files.
- **Architecture**: diagrams in `content/architecture/diagrams/`, architecture documents in `content/architecture/docs/` (with their diagrams embedded). An agent asked to draw or update a diagram writes its JSON (skill `design-toolkit`, references/structure.md, "A diagram"), adds a shape the base ones lack as an SVG in `content/architecture/shapes/`, runs `npm run diagrams -- svg` and `npm run check`, and reads it back with `npm run diagrams -- <id>`. A diagram drawn by the architect is theirs: change it only when asked.
- **Folders**: put things where they belong (`web/…`, `mobile/…`, `backend/…`), the same way in every part; pages and components get their `folder` in `design.json`.
- `npm run check` warns when a document shows a canvas that no longer exists (after a rename or a move): fix the line in the document in the same change.
- **Delivery**: when the design is delivered to another repository, the owner (or the agent, on their go) runs `npm run deliver -- <part>` at the end of the work (skill `design-toolkit`, "Delivering the design"); never with `--yes` on open items the owner did not see.

## Visual rigor: no defect reaches the guardian

The design session holds itself to the same visual standard as the guardian (`references/design-review.md`, section 2), **before** launching it. The fewer defects the guardian receives, the less likely one slips through both.

- Look at every screenshot you shot, every state, desktop and mobile, the default language and the longest one: placement and alignment, unwanted overflow or overlap, text cut or wrapping badly, missing keys, contrast, focus ring.
- Run the responsive sweep of "Responsive under stress" on what you touched: page widths from 320 px up and around each breakpoint, squeezed containers, long contents, text zoom 200 %; measure overflows and overlaps with the script, not only by eye. Keep the script in your scratchpad and reuse it every round.
- Fix each defect at its cause and at its level (a fluid rule, `min-width: 0`, a wrap, a token, the component), never with a value that only fits the widths you tried, then shoot again.
- Tell the guardian in the launch prompt what you swept (widths, containers, contents) and what you fixed. A defect it still finds is fixed like any finding; never answer one with "it was already there" when it is on a target you touched.

## Writing for the development session

The design is read by development sessions that build the application in **its own technology** (`design.json` `"target"`), which may not be HTML and CSS at all (Flutter, SwiftUI, Compose, WinUI, Qt…), or a web framework with its own way of doing things (Angular, React, Vue…). Each `page.md` and each component `.md` helps them build it right, in that technology, without missing a subtlety, with two sections:

- **How the design builds it**: the techniques the design uses for what is not obvious from a screenshot, in the design's own terms (the HTML structure, the CSS layout and its rules, the script of a live behavior): why a header wraps, what keeps a row aligned, what truncates and what never does, what is sticky, how a state is carried (`aria-*`, `data-state`), how the focus moves, the timing of a transition. It lets a developer in any technology understand the intent and choose their own way to reach it.
- **Implementing it** (in the target technology): guidance, not orders. For each section or subtlety, the usual equivalent in the target (a widget, a layout, a modifier, a directive, a binding, a theme value), and the trap to avoid (what is easy to miss or get subtly wrong: a minimum width, a wrap, the order of focus, a counted text, a state the screen must reach). Write it as help ("the usual way in Flutter is…", "keep in mind that…"), and say once at the top that **the project's own rules and conventions win**: the development agents may have their own way of building things, and this section must never override it, only make sure nothing of the design is lost.

Keep both short and specific to the page or component: what a screenshot and the markup already say plainly is not repeated. When the target is `"not chosen yet"`, write "How the design builds it" fully and leave "Implementing it" with that mention; fill it when the target is known. When the target changes, the next design session updates these sections on the pages it touches, and the change file lists the others.

## Live pages: the design behaves like the application

A design page is not a set of pictures: the owner clicks through it and must live the experience as if the application were already built. **States** (`?state=`) stay, because the screenshots, the measure scenarios and the specification need each state as a fixed screen; **on top of them, every page reacts to the user** like the application will:

- **What a click shows, it shows**: a button that opens a dialog, a menu, a drawer or a panel opens it in the page (and Close, Cancel, Escape and a click outside close it); a tab switches its content; a "show more" shows more; an accordion opens.
- **Data behind the screen**: the page keeps a small in-memory sample of the data (in its script, or `pages/<id>/data.json`), and the actions change it: adding an item adds a row, editing changes it, deleting removes it, a filter or a search filters the list, a sort sorts it, a pager pages, totals and counts follow, an empty list shows the empty state.
- **Forms work**: typing updates what depends on it (a total, a preview, a counter), validation shows the errors of the specification when the user submits, and a valid submit does what the application does (closes the dialog, adds the row, shows the confirmation).
- **Navigation is real**: links and back buttons go to the other pages of the design; a flow across pages or states can be walked from start to end.
- **Nothing is stored**: a reload returns to the sample. A live page never calls a network service.

How to build it so a development session is not misled:

1. **The static markup is the single source**: each state is written in the page's markup; the page script **clones** those sections and only fills in values (how: skill `design-toolkit`, "Live pages"). It never keeps its own copy of a screen; a live screen and its static state look the same.
2. **Components first**: interactions that every use of a component needs (a menu that opens, a picker, a sortable list) live in the component's script, so every page gets them; the page script only wires the page's data and flow.
3. **Generic interactions first**: the toolkit's attributes (`data-toggle-panel`, `data-overlay`, `data-goto`, `data-close`) before any code.
4. **Small and readable**: the page script holds the sample data, a render function per region and the event handlers; a business rule the application must follow is written in `page.md` (and the change), never only in the script. Numbers typed by the user are parsed by the language (`Intl.NumberFormat` separators). A live dialog moves the focus in, keeps it there and returns it to its opener.
5. `page.md` says what is live, what the sample is, and which part is a design-only device (the script, the sample, `data-goto`); the screenshots can drive the live page with `steps` (`click`, `fill`) to show a result.

**Walk it before the guardian**: when the work is done, use the feature as its user would, in the browser (a Playwright script in your scratchpad, kept and reused each round): every flow from its entry point to its outcome, the main path and the real side paths (a validation error, an empty list, cancel, back, the same action twice, the other language). Fix what breaks or jerks, then tell the guardian in the launch prompt which flows you walked. The owner must be able to test the whole feature fluidly from the design, not only the screens one by one.

A page whose buttons do nothing is not finished, and a flow that cannot be walked to its end is not either; the design guardian walks them all again.

## The owner's direct edits

The owner can change a style or a text themselves in the browser (the toolkit's Edit mode) and save it into the stylesheets or the language files (`i18n/<lang>.ts`, or `.json`), without asking an agent. Those changes are **their decisions**:

1. At the start of a design session (and before committing), `git status design/` and `git diff design/` show the stylesheets and language files they changed since the last commit.
2. Record each as a decision in `DECISIONS.md` ("Given by: owner (Edit mode)", with what changed; ask them the reason once when it is not obvious) and in the change in progress, and reshoot what it touches.
3. Never undo one silently. When an edit breaks a rule (a raw value, a component restyled from a page, a value that differs from the same element elsewhere, a shared text changed where only one page was meant, a text left in one language only), say so and propose the fix at the right level (for a text meant for one page: a key of that page); apply it on their OK.

## Themes

The owner can make and try themes themselves on the themes page (skill `design-toolkit`, "Themes"). Previewing a theme changes nothing for the application; **choosing the theme of the application** (`design.json` `"theme"`) is their decision: record it in `DECISIONS.md` and in a change, with the tickets the application needs (a development session implements the chosen theme's values). A session never changes the theme of the application by itself; it may create a theme the owner asked for and edit its values like any design work.

## The owner's review comments

The owner reviews in the browser: the board (`http://localhost:4300/`, every page live) and comments they pin on elements (how they work: skill `design-toolkit`, "Review comments"). What the session does with them:

1. **Before every design change, whatever its size** (a new screen, a fix, a round of remarks, a correction asked in the chat, a single token), run `npm run comments`: it lists the open comments, each with where it is and what it says.
   - **The request is about the comments** (the owner asks to handle them, or names some): handle each one in the round, like the owner's messages (in the request given to the design guardian too). A comment the round does not fix (a product choice, a contradiction with the request or a decision) is named in the report with the reason; none is skipped silently.
   - **The request is about something else**: do what was asked. A comment on what the request changes anyway (the same element, the same text) is handled with it, and said so. The others wait for point 8.
2. Fix each one **at the level it needs** (token, utility, component, page), like any request, then mark it **resolved** with a short note of what changed: `npm run comments -- resolve C-003 "badge muted variant in ds-badge"` (the history records it, by "agent"). Only the owner marks a comment **done**, after they checked it.
3. Never mark a comment resolved that was not fixed (a question answered in its note counts as fixed, point 8), never mark one done, and never change, delete or reopen one: done, changing its text, deleting it and reopening it are the owner's (a reopened comment is open again for the next session). Two exceptions: re-anchoring a comment on the element that replaced its own (point 4), and cleaning old done comments on the owner's yes (point 7).
4. **Keep every comment pinned where it belongs.** A comment points at its element by a CSS path and the text it showed; a design change (a fix for that comment or any other change) can move, rename, rewrite or remove that element, and the comment would then point at nothing, or at the wrong element. So after every design change, before marking anything resolved and before showing the result, run `npm run comments -- check` (it opens the pages and lists each comment not done whose element is **lost** or **changed**). For each one, find the element that now stands for the original one (the same thing, renamed, moved, reworded or replaced) and re-anchor the comment on it: `npm run comments -- anchor C-003 "<css selector of the new element>" "why it moved"` (it opens the comment's page, state and language, records the new element, keeps the first one as the comment's origin, and writes the move in its history). Run `check` again until it says every comment points at its element. When the element is gone with nothing standing for it (a section removed on purpose), anchor the comment on the nearest element that still carries its meaning (its section or its parent) and say so in the note and in the report.
5. A comment that asks for a product choice the session cannot make goes to the decision proxy or the owner, like any question; the comment stays open until it is answered and fixed.
6. `comments.json` is committed with the design, so the next session and any other agent see the same comments.
7. **When the comments pile up**: done comments stay as a record, but every agent that reads `comments.json` pays for them in tokens. When `npm run comments` or `npm run status` says they pile up (20 done comments or more, or comments done more than 30 days ago), ask the owner, in one line with the numbers, whether to delete the old done ones; `npm run comments -- clean` shows which. Only on their explicit yes run `npm run comments -- clean --yes` (or `clean <days> --yes` for the age they chose), and say in the report how many were deleted. Never delete an open or resolved comment, and never clean without asking.
8. **At the end of every request that was not about the comments** (after the guardian, before handing over): run `npm run comments` again, and close the report with the comments still open, so nothing waits unseen:
   - a comment that **asks a question** (how something works, why it is so, which option was taken), not a change: answer it in the report, and record the answer on it: `npm run comments -- resolve C-004 "Answer: <the answer>"` (the owner reads it in the browser and marks it done, or reopens it);
   - every **other** open comment: list it in one line each (id, page, what it asks) and ask the owner whether to handle them now (all, some, or later). Handle them only on their answer, as a request about the comments (point 1).
   - None open: say so in one line.
   Never handle these comments without asking, and never leave the list out because the request was small.

## Design review: the design guardian

Every design request the owner makes ends with a review by someone who did not do the work. When the session has finished a request (a new screen, a fix, a round of remarks), checked it and reshot it, and **before** it shows the result to the owner:

1. Launch the `design-guardian` agent (read-only, on the reasoning model chosen at setup, "Setting up" step 3) with: the owner's request **verbatim** (every message of the round), what the session did in a few lines, the base commit of the round (`git diff <base> -- design/` plus the untracked files), the change file, the decisions added and the targets and states to look at.
2. It answers with a request matrix (each point the owner asked: done, partly, not done, different), its findings (Blocking, To fix, Suggestion, To verify, Decision) and a verdict. It checks the four questions of `references/design-review.md`: conformity to the request, visual quality and consistency with the whole design, the right level once (token, utility, component, never a page override or a hand-written copy of a component), and readiness for the development session.
3. Apply every Blocking, To fix and Suggestion **at the level it names** (a component, not the page), answer each To verify, give each Decision to the decision proxy where the project has one (else to the owner), run `npm run check`, reshoot, and launch the review again. A guardian that said CLEAN is not relaunched for the next request unless the change touches its findings again; cap 3 rounds per request, then what is left goes in the report to the owner.
4. Show the owner the result with one line on the review (rounds, what was fixed, what is left).

A session or agent that cannot launch subagents runs the same checklist itself, as a separate pass after the work, and says so. The review does not replace the owner's validation: it makes sure that what they see is what they asked, made properly.

## The design journal: decisions, changes, tickets

The owner explains their choices while they design. Nothing they say is lost, and nothing designed stays out of the backlog.

**Decisions** (`DECISIONS.md`): every decision about the look or the behavior of the design, as soon as it is given: what is decided, precisely, and **why** in the owner's words. When they give no reason and it is not obvious, ask them once. A decision a session proposes and the owner accepts is recorded too ("Given by: session (accepted by the owner)"). A decision that changes an earlier one names it (`Replaces: D-00x`); never delete an entry. Each entry carries `Memory: not synced` until it is copied into the shared memory. Read the decisions before any design work and follow them; designing against one needs the owner's new decision first.

**Changes** (`changes/DC-<nnn>-*.md`, format in `changes/_TEMPLATE.md`): one file per design work (a page, a component, a redesign, a set of fixes the owner asked for), kept up to date during the session: why, what changed (with before and after), the visual impact, the functional impact (what the application must do: data, actions, rules, states, navigation; open questions), the decisions, the pointers for the development session (design pages, screenshots, spec sections, tokens and text keys to add) and the ticket text. Its front matter tells where it stands: `status` (in-progress, done), `design` (draft, review, validated), `backlog` (not-synced, synced), `ticket` and `syncedOn`. `npm run status` lists what is pending; `npm run check` refuses a malformed entry.

### End of a design session

When the owner says the work is finished ("that's it", "we stop here", "this design is fine", in any language), or before a session that designed something ends:

1. **Close the change**: `status: done`, every section filled, `design` set to the status the owner gave (validated only on their explicit OK), `npm run check` and the screenshots up to date.
2. **Find the backlog**: the project's backlog (the tool where the development tasks are defined and organised: GitHub Issues, Jira, Linear, Notion, Trello, a file in the repository…, reached through the agent's tools or connectors), as the project's agent instructions name it; read how its tickets are organised (fields, columns or statuses) before writing. Updating it is what lets every agent connected to it find the design work.
3. **Find the ticket**: search the backlog for a ticket about the same feature, page or component (its title, the feature's name, the page id, a design link already in a ticket).
   - **Found and not finished**: update it. Add (or replace, if this change is already there) a section "Design" with the change id and date, the design status, the visual and functional impact, the pointers to `design/` and the screenshots, the tokens and texts to add, and the acceptance criteria. Keep every other part of the ticket as it is.
   - **Found but finished** (a redesign of a delivered feature), or **not found**: create a ticket in the column of the backlog role (to do), with the project's ticket fields and language, the title of the feature or "Design: " followed by the page name, the same content, and a link to the related tickets.
   - Do not move tickets between other columns: the development flow does that.
   - When the design is not validated yet, the ticket says so in its first line ("Design in review: do not implement before validation", in the project's language); the validation later updates the ticket again.
4. **Write the result back** in the change: `backlog: synced`, `ticket: <id> (created)` or `<id> (updated)`, `syncedOn: YYYY-MM-DD`.
5. **Carry the decisions** marked `Memory: not synced` into the project's shared memory when it keeps one (its design page; create it if there is none), then mark them `Memory: synced YYYY-MM-DD`. Without a shared memory, the entries say `Memory: not used`.
6. **Report** to the owner: the change, the ticket (created or updated, with its link), the decisions carried, what is still pending.
7. Commit the design files and the journal by the project's git rules (after the owner's OK where the project requires it).

If the backlog or the memory cannot be reached (no tool or connector for it in this session), leave the entries `not-synced` / `not synced` and say so: the next session sees them in `npm run status` and carries them first. A change edited after its sync goes back to `backlog: not-synced` and its ticket is updated again (a dated line "Design updated" in its Design section).

## The design specification: detail without hesitation

A screen shows what the design looks like; the specification says **why and by how much**. Keep `design/content/ui/spec/` complete and do not hesitate to add to it: whenever a rule of the design is not obvious from a screenshot, write it there, with a visual example. Too much detail costs a development session a few lines; a missing rule costs a wrong screen.

- **What goes in `spec/`** (how it is built: skill `design-toolkit`, "The specification"): typography roles (which size, weight and color for a title, a body text, a hint), **where each spacing step is used** (page gutter, card padding, between sections, between a title and its content, list rows, per viewport), layout rules (breakpoints, columns, widths, alignment, touch targets) and patterns (empty, error, loading, forms, dialogs, lists); a subject that deserves more gets its own detail page.
- **Measure shots**: add measure scenarios for the spacing that matters on each page (the header, a card, a list row), so a development session reads exact values from an image.
- **Each component `.md`** describes its anatomy, every variant and every state; its `demo.html` shows them all side by side, which the spec page embeds.
- Update the specification in the same change as the design: a new token, a new spacing rule, a new component variant or a rule the owner gives goes to the spec (and `DECISIONS.md`), then `npm run shoot -- spec`.

## Markup rules (what makes a design cheap to implement)

- **Plain, semantic HTML**: `header`, `nav`, `main`, `section`, `h1`-`h3` in order, `button` for actions, `a` for navigation, `label` for every field, real `table`/`ul` for tables and lists. The markup is what a development session reproduces: write it as the application should render it.
- **Section markers**: every section of a page starts with a comment `<!-- [page.section] short description -->`, and `page.md` lists the same markers, so a session finds a section with one search instead of reading the whole page.
- **Classes**: block, element, modifier (`.home__item`, `.button--ghost`); one class per element, one level of nesting at most, no ID selectors, no `!important` (except the `[hidden]` utility). States through ARIA attributes (`aria-current`, `aria-selected`, `aria-expanded`, `aria-invalid`, `aria-disabled`) or `data-state`, styled on that attribute.
- **Component tokens** at the top of each component stylesheet (`--button-bg: var(--color-accent)`), variants change only them (skill `design-tokens-styling`).
- **Realistic static data** written in the markup (names, amounts, dates of the domain, a long name to test wrapping); no lorem ipsum. A list rendered from data in JavaScript only when it is long or computed, from a fixture in `pages/<id>/data.json`.
- **Every visible text is a key**: `data-i18n="key"` for text, `data-i18n-attr="aria-label:key; placeholder:key"` for attributes, `data-i18n-args='{"count":3}'` for values (a `count` picks `key.one` / `key.other`). Data values (a name, an amount) stay in the markup.
- **Navigation**: plain links with absolute paths (`<a href="/pages/settings/">`); the runtime keeps the language across pages. A flow is a chain of pages or of states of one page.
- **Accessibility**: targets at least `--touch-target-min`, a visible focus (the global `:focus-visible` ring), text contrast AA, a name for every control and landmark.
- **JavaScript where it makes the page live**: components render once from their attributes (`toolkit/lib/component.js`), in the light DOM, so the global styles apply and the rendered markup is plain HTML; the page's script (`pages/<id>/page.ts`, or `.js`; skill `design-toolkit`, references/structure.md, "Scripts: TypeScript") makes the page react like the application ("Live pages"), cloning the static markup, never replacing it.
- **Libraries**: none by default. When a screen needs one (a chart, a map), the owner agrees first; the file is vendored in `design/vendor/` with its licence (no CDN, so the design works offline and does not change by itself), and `page.md` names it. A simple chart is an inline SVG.

## Development session: implementing a validated screen

Read `references/implementing.md` before writing code. In short:

1. The screenshots are not in the repository: if `design/content/ui/screenshots/` is missing or older than the design, run `cd design && npm install && npm run shoot -- pages/<id>` (the pages you build) first. Start from the ticket: its Design section names the change (`design/content/ui/changes/DC-<nnn>-*.md`); read that file's "For the development session" first. Only a `validated` page or component is implemented; a `draft` or `review` one is asked about first.
2. Read in this order and stop as soon as you know enough: `design.json` (status) → `pages/<id>/page.md` → the screenshots of the states and viewports you build (default language), including its `measure-*` shots → the marked section of `index.html` and the matching rules of `page.css` → the `.md` of each component used ("Rendered markup") → the part of `spec/` that rules what you build (spacing, typography, the pattern). Once per project or when the foundations change: the spec's foundations.
3. Map tokens 1:1 by name into the application's tokens (add the missing ones there with the same name and value); copy texts by key into the application's i18n (its key convention, the same text in every language).
4. Rebuild with the application's framework and its own components; never import `design/toolkit/`, the design's scripts (`design/content/ui/components/*.ts`, `*.js`) or its stylesheets into the application.
5. Any visible difference with the validated design (a framework limit, a rule of the specification) is asked to the owner, or noted in the review report when they already agreed; the design is then updated by a design session so it stays true.
6. The implementation's review compares the running screen with the screenshots of the same state, language and viewport.

## Done

A design change is done when `npm run check` exits 0, the screenshots of what changed are reshot (no `OVERFLOW`), the touched pages are live, and the design guardian says CLEAN. The commands: skill `design-toolkit`, "Commands".

## When something is missing

- **Screenshots, Node or the server unavailable**: skill `design-toolkit`, "When something is missing"; say what could not be done.
- **A brief that contradicts the specification or a validated page**: ask the owner, do not choose.
- **A request to design inside an agent's artifact or a design tool**: build it in `design/` instead, unless the owner asks for that tool explicitly.
