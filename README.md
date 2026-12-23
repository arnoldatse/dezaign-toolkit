**English** · [Français](docs/readme/README.fr.md) · [Español](docs/readme/README.es.md) · [Português](docs/readme/README.pt.md) · [Deutsch](docs/readme/README.de.md) · [中文](docs/readme/README.zh.md) · [日本語](docs/readme/README.ja.md) · [한국어](docs/readme/README.ko.md)

<p align="center"><img src="https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/brand/logo-256.png" width="112" height="112" alt="Dezaign Toolkit"></p>

# Dezaign Toolkit

Design your application's screens **in its own repository**, as plain HTML, CSS and TypeScript (or JavaScript) pages, with **any coding agent**, and hand them over to development in a form optimized so that even a modest model can implement them, keeping implementation mistakes and gaps with the design to a minimum.

## Design the whole project, not only its screens

Preparing a project or a feature is design work, and it has three levels. Dezaign Toolkit covers all three, in one place:

- **Functional design**: what each feature does, its rules, its open questions, the plan of work, written as Markdown documents (**Documents**).
- **Architectural design**: the system drawn as diagrams, with the architecture documents that explain it (**Architecture**).
- **UI design**: wireframes first, then the real screens, live, with their states, tokens and texts (**Wireframes**, the **board**).

These documents are the design's documentation, so they live with the design. A feature document shows its wireframe and its pages live inside it; an architecture document shows its diagrams. When agents write feature specifications, plans or architecture documents, they put them in the toolkit, where you read them, comment on them and edit them like any other part of the design. If your project already keeps its documents somewhere else (a `docs/` folder, a wiki, Notion…), the agents follow your way of working instead of imposing theirs.

## Why this toolkit exists

Agent providers now ship their own design tools: Claude has its design artifacts, other assistants have theirs. They are pleasant, but **the design then lives inside one provider**. The day you want to work with another model (OpenAI's Codex, Google's Antigravity, a local model…), your design stays behind or has to be rebuilt.

Dezaign Toolkit keeps the design where the code is, in a `design/` folder of the repository, made of files every agent and every person can read:

- **No lock-in**: plain web pages, no framework, no build (the local server compiles the TypeScript), no account. Any agent that reads and writes files can design with it; anyone can open it in a browser.
- **Made to be implemented**: each page comes with a short spec (`page.md`), section markers in its markup, design tokens instead of raw values, every text behind a key, screenshots of every state, language and viewport, and measure shots with the exact spacing. A development session reads a few files and images and rebuilds the screen in the application's own framework without guessing, even with a less capable model.
- **Cheap to change**: a color is one token, a text is one key, a piece used on ten pages is one component.
- **Nothing gets lost**: every decision of the design owner is written down with its reason, and every design change is carried into your backlog as a ticket.

## When to use it

Asking an agent to fix a layout or try another version of a screen is quick in a small project. In a large one it is not: a change to a screen goes through your whole development flow (rules, reviews, tests), and it often reaches the back end and the database too. Iterating on a screen there is slow, and every round of fixes in the real code can cause side effects that spread far.

Dezaign Toolkit moves that iteration out of the code. You and your agent work on the front end only, in `design/`, as many times as you need: fast, and with no risk for the application. When the screens are right, your agents implement them in one go, from a design made to keep implementation mistakes to a minimum, and you go into development with confidence.

It also serves to test a product idea, prototype it, and show clickable prototypes before anything is built.

## What you get

- **The board** (`npm run design`, then http://localhost:4300/): every page and component, live, on one canvas.
- **Wireframes**: sketch the screen you want before any design, with simple blocks or freehand (strokes that look like a rectangle, a line or a circle become structured elements, the rest stays a drawing), and say what each part is in a note. An agent reads it as JSON or as an image and builds the real design from it.
- **Architecture**: diagrams of the system with simple shapes (services, databases, clouds, servers, users, queues, zones…), each shape an SVG file an agent can add to; agents read a diagram in words (`npx dezaign diagrams <id>`).
- **Documents**: the project's Markdown documents (features, plans, architecture) read and edited in the toolkit, with diagrams, wireframes and pages shown live inside them; any Markdown reader shows their images.
- **Folders and roles**: everything put away in folders (web, mobile, back end…); each person shows only the parts their role uses.
- **Delivery**: when the design has its own repository, `npx dezaign deliver` sends it to the developers' repository as a pull request, without overwriting a change made on their side.
- **Live pages**: buttons, menus, dialogs, forms, filters and navigation work on sample data, so you try the experience, not a picture of it. Each state of a screen (empty, error, loading…) is also a fixed state for the screenshots.
- **The frame**: a page inside a phone, a tablet, a desktop window or a browser, resizable, with breakpoints from 375 px up to 4K. Width and height are typed, or stepped with the arrows of their field or the keyboard (↑ ↓ 1 px, Shift 10 px, Page Up / Down 100 px).
- **Edit mode**: change an element's style with the design tokens and save it into its stylesheet, without asking an agent. Its texts too, in every language of the design: each text is a key, so a change goes everywhere the key is used, and a text shared beyond the page asks first.
- **Themes**: see, edit and copy the tokens, preview a theme everywhere, choose the application's theme.
- **Review comments**: pin a comment on any element; an agent fixes it and marks it *resolved*; only you mark it *done*.
- **Measure mode**, **the design specification**, **screenshots** of every scenario, and **checks** (`npx dezaign check`: files, texts in every language, tokens only).
- The toolkit itself speaks English, French, Spanish, Portuguese, German, Chinese, Japanese and Korean (its preferences, or the toolbar's View menu); dark by default, or light.
- **The toolbar** on every page: the page and its state, the modes Preview, Edit, Measure and Comment (keys P, E, M, C), the frame, this page's comments, a View menu; it collapses to a round button that you can drag anywhere in the window, as the toolbar by its grip.

## See it

Screenshots of the toolkit at work on its example design (made by `node scripts/readme-images.mts`). The application inside is a sample.

**The board**: every page and component, live, with their status and open comments; drag to move, wheel to zoom.

![The board](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/board.en.png)

**A page of the design** with the floating toolbar: the page and its state, the modes Preview, Edit, Measure, Comment, the frame, the comments, the View menu.

![A page of the design with the floating toolbar](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/page.en.png)

**Edit mode**: the layers at the left, the inspector at the right with the class and the file the change goes to; the toolbar counts the unsaved changes and saves them.

![Edit mode](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/edit-mode.en.png)

**Measure mode**: the boxes of the pinned element and its values, each with its token.

![Measure mode](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/measure-mode.en.png)

**Comment mode**: click an element, write; the comments of the page at the right.

![Comment mode](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comment-mode.en.png)

**The frame**: the page in a phone, a tablet, a window or a browser, at any breakpoint.

![The frame](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/frame.en.png)

**Themes**: every token with its value, a live preview, copy a theme, choose the application's.

![Themes](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/themes.en.png)

**Comments**: what is waiting for your check first, grouped by page, with each comment's history.

![Comments](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comments.en.png)

**Wireframes**: sketch a screen with blocks or freehand, and note what each part is; an agent builds the real design from it.

![Wireframes](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/wireframes.en.png)

**Architecture**: the system as a diagram of simple shapes, with its architecture documents; an agent reads it in words.

![Architecture](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/architecture.en.png)

**Documents**: features and plans in Markdown, edited in the page itself, with wireframes, diagrams and live pages shown inside.

![Documents](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/documents.en.png)

## The skills and the agent

The repository carries what your agent needs, in `.agents/` (the folder of the [Agent Skills](https://agentskills.io) standard):

| Item | What it teaches the agent |
|---|---|
| `.agents/skills/design-toolkit` | how the toolkit works: its folders, `design.json`, components, pages and states, live pages, texts, the runtime and its toolbar, the board, the frame, Edit mode, themes, comments, the preferences, the specification and the commands |
| `.agents/skills/design-prototyping` | how to design with you: the design session from brief to validation, your decisions in `DECISIONS.md`, one change file per design work, the review before you see anything, **the hand-over to your backlog** (a ticket created or updated in the tool where your development tasks are defined and organised: GitHub Issues, Jira, Linear, Notion, Trello… whichever your agents are connected to), and how a development session implements a validated screen |
| `.agents/agents/design-guardian.md` | a read-only reviewer launched after each design request: is it what you asked, does it look right in every viewport and language, is each change made at the right level, can a developer implement it |

## Installation

Requirements: git, Node.js 26 or later, and Chrome or Edge for the screenshots (nothing is downloaded). TypeScript comes with the toolkit.

1. **Install it** at the root of your project's repository:

   ```sh
   npx dezaign-toolkit init
   ```

   It creates `design/`, your design and nothing else: the toolkit itself (its server, screens and tools) stays in `node_modules`. It adds the scripts (`npm run design`, `npm run design:check`… in your `package.json`; for a project that is not JavaScript, such as Flutter, Python or Go, a `design/package.json` of its own, run from `design/`), the `.gitignore` lines, the skills and the review agent for your agent tools, and a short note in `AGENTS.md` / `CLAUDE.md`. It never overwrites anything and commits nothing. Options: `--empty` (no example pages), `--yes` (no question), `npx dezaign help`.

2. **Describe your application** in `design/design.json`: its name, the design `owner` (your name), its platform, its languages (the default one first), its viewports and breakpoints. Put your visual identity in `design/ui/tokens/tokens.css`. Set `target` to how your application's front end is built (for example `Flutter 3`, `Angular 20`, `SwiftUI`): each page and component then explains how to build it in that technology, without overriding your own rules.

3. **The skills and the review agent** are installed by `init`, where each tool reads them: `.agents/skills/` (Codex and the tools of the `.agents/` convention), `.claude/skills/` and `.claude/agents/` (Claude Code), `.codex/agents/` (Codex, in its TOML format). Other tools: `npx dezaign skills --agents claude,codex` or copy them from `.agents/`. Tools change: check your tool's documentation for the exact folders.

   **Set the review agent's model**: the agent file names none, so the toolkit stays provider-agnostic. Give it a model with strong reasoning, as it guides design sessions that may run on models that code well but anticipate less. Minimum at the time of writing (December 2026): Claude Opus 5.5, Gemini 4 Neon, GPT-6.2 Sol; for another provider, its model of the same tier. A more capable model works too if that is what you usually use (details: skill `design-prototyping`, "Setting up").

4. **Tell your agents** in the repository's instructions file (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`…):

   ```md
   ## Design
   The design is in `design/` (Dezaign Toolkit): read the skills `design-toolkit` and `design-prototyping`
   before any design work and before implementing a screen. Design owner: <your name>.
   Backlog: <the tool and project where the development tasks live>; design tickets go to <column or status>, written in <language>.
   Shared memory: <where design decisions are copied, or "none">.
   ```

5. Open a new agent session (skills and agents are usually read at start) and ask it to design your first screen. Delete the example pages (`home`, `settings`) once you have your own. If your repository already has an application, the setup offers to design it first in `design/`: from your code and your documents (in the repository or in the tools your agents use: Notion, Jira, Trello…), cleanly, with its visual bugs fixed rather than copied, so that every later change starts from a sound base.

**The design in its own repository?** Set `"delivery": { "repository": "<the developers' repository>" }` in `design.json`, then `npx dezaign deliver ui` (skill `design-toolkit`, "Delivering the design").

**Update** with `npm install --save-dev dezaign-toolkit@latest` (in the folder of the `package.json` that has the toolkit: `design/` for a project that is not JavaScript), then `npx dezaign migrate` (a design made with an older version) and `npx dezaign skills` (the new skills): your design is untouched. **Already cloned the toolkit into `design/`?** `npx dezaign-toolkit adopt` turns it into this install (it keeps your design and removes the copy of the toolkit). **Using the toolkit goes through npm** (or `npx dezaign-toolkit adopt`): a checkout of this repository is only for developing the toolkit, with `npm ci`, then `npm run serve` (its example design is in `content/`). **A design in JavaScript and JSON keeps working** (`migrate` converts its texts to TypeScript). If your project has its own `tsconfig.json`, exclude `design/` in it (and its output folder, such as `dist`, if it has no `exclude` yet); and `/lib/dom.js` is now the toolkit's, so a `design/ui/lib/dom.js` of yours is no longer served.

## Everyday commands

Anywhere in the repository (or the scripts `npm run design`, `npm run design:check`…):

```sh
npx dezaign serve                 # http://localhost:4300/ : the board, the toolbar on every page
npx dezaign serve --port 4400     # another port (or -p 4400, or PORT=4400)
npx dezaign check                 # files, registrations, texts in every language, tokens only
npx dezaign shoot                 # screenshots of every scenario, language and viewport, in design/*/screenshots/
npx dezaign shoot pages/home --lang fr --viewport mobile
npx dezaign wireframes            # the owner's wireframes; <id> one in reading order
npx dezaign diagrams              # the architecture diagrams; <id> one in words, shapes the shapes
npx dezaign documents             # the Markdown documents, with the canvases they show
npx dezaign deliver ui documents  # sends parts (ui, architecture, documents, or all); pull ui brings them back
npx dezaign status                # changes not yet in the backlog, open comments, decisions to carry
npx dezaign comments              # the open review comments (check, anchor, clean)
npx dezaign migrate               # a design made with an older version: brings it up to date
npx dezaign skills                # the skills and the review agent, again (after an update)
```

For a design in another folder than `design/`, use the scripts `init` added or `npx dezaign --content <folder> <command>`.

## The folder

| Where | What |
|---|---|
| `design/` | **your design**: `design.json` (the registry), `ui/` (`tokens/`, `styles/`, `components/`, `pages/`, `i18n/`, `spec/`, `DECISIONS.md`, `changes/`, `wireframes/`, and your spaces), `architecture/` (diagrams, shapes, docs), `documents/`, `comments.json`; the `screenshots/` folders are generated, never committed |
| `node_modules/dezaign-toolkit/` | the toolkit: the board, the editors and screens, the runtime (toolbar, Edit, Measure and Comment modes), the tools (Node; its dependencies are `playwright-core` and `typescript`); never copied into your repository nor into the application |
| `.agents/`, `.claude/`, `.codex/` | the skills and the review agent, for your agent tools |

**Share a design** by copying `design/`.

## Report a bug, ask for an improvement

Something in the toolkit does not work, or a need it does not meet? Open an issue on the [repository](https://github.com/arnoldatse/dezaign-toolkit/issues/new/choose): **Bug report** or **Improvement**. Check first that it is not already there, and never paste private content (a client, a confidential screen, a token): a small example is enough.

Agents do it too: when an agent working with you finds a problem that only an update of the toolkit can fix, it writes the issue, shows it to you, and opens it once you agree (skill `design-toolkit`, "When the toolkit itself is at fault").

## License

[MIT](LICENSE) © 2026 Arnold Atse
