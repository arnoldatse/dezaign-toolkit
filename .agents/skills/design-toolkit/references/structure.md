# Reference – Structure, formats and templates of design/content/ui/

Every file described here is part of the UI design and lives under `design/content/ui/`, except `design.json` and `comments.json` at the root of `design/content/` (the toolkit around it is in `design/toolkit/`; see SKILL.md, "The folder"). Paths below are relative to `design/content/ui/`; URLs (`/pages/<id>/`) do not show `content/ui/`.

## design.json

```json
{
  "name": "My application",
  "owner": "Your name",
  "languages": ["en", "fr"],
  "defaultLanguage": "en",
  "target": { "frontend": "Flutter 3 (Material 3, flutter_localizations)", "rules": "AGENTS.md, section Front-end" },
  "viewports": { "mobile": { "width": 375, "height": 812 }, "tablet": { "width": 768, "height": 1024 }, "desktop": { "width": 1440, "height": 900 } },
  "pages": [{ "id": "savings-list", "title": "Savings", "status": "validated", "validatedOn": "2026-12-10" }],
  "components": [{ "id": "button", "status": "validated", "validatedOn": "2026-12-10" }]
}
```

- `id`: kebab-case, the folder name under `pages/` or `components/`. A page id names a screen (`savings-list`, `saving-details`), a dialog that is its own screen gets its own page (`transaction-dialog`).
- `status`: `draft`, `review` or `validated`; `validatedOn` is required when validated.
- `features` (optional): `{ "ui": true, "wireframes": true, "architecture": true, "documents": true }`, a part set to `false` leaves every screen of the project (SKILL.md, "Parts and roles").
- `delivery` (optional): where `npm run deliver` sends the design (SKILL.md, "Delivering the design").
- `folder` (optional, on a page or a component): the folder it is listed in (`"mobile/onboarding"`); its files stay in `pages/<id>/` or `components/<id>/`.
- `target`: how the application's front end is built, read from the repository at setup: `frontend` (language, UI framework or toolkit, styling, component library, i18n system; `"not chosen yet"` when there is none) and `rules` (where the project's own front-end rules are, or `"none"`). The "Implementing it" sections of `page.md` and of the component `.md` files are written for it. `npm run check` warns when it is missing.
- The check refuses a folder not declared here, and a declared entry without its files.

Files and folders of the design are real ones, or links that stay inside it: copy what is shared from outside.

## A page: pages/<id>/

### index.html

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Page: savings-list</title>
    <link rel="stylesheet" href="/tokens/tokens.css" />
    <link rel="stylesheet" href="/styles/base.css" />
    <link rel="stylesheet" href="page.css" />
    <script type="module" src="/lib/runtime.js"></script>
  </head>
  <body data-states="default empty error loading">
    <ds-app-shell current="savings-list">
      <!-- [savings-list.header] title and the create action -->
      …
      <!-- [savings-list.list] state default: one row per saving -->
      <section class="card" data-show-in="default">…</section>
      <!-- [savings-list.empty] state empty -->
      <section class="card" data-show-in="empty">…</section>
    </ds-app-shell>
  </body>
</html>
```

- Paths are absolute from `design/` (the server's root).
- A live page adds `<script type="module" src="page.js"></script>` after the runtime; write it in `page.ts` ("Scripts: TypeScript").
- `data-states` on `<body>`: every state of the page, the first one is the default; the toolbar lists them.
- `data-show-in="empty error"`: the element is shown only in those states. A section without it is always shown.
- A state that changes a detail rather than a section can be styled on `body[data-state='error'] .field__input`.

### page.css

The page's own blocks only (`.savings-list__row`), tokens only. Shared looks go to `styles/base.css` (a utility used by several pages) or to a component.

### page.md (template)

```markdown
# Page: <id>

Status: draft · Route in the app: `/…` · Screenshots: `screenshots/pages/<id>/`

## Purpose
One or two sentences: who comes here, to do what.

## Layout (top to bottom)
| Section (marker in index.html) | Content | Components |
|---|---|---|
| `[<id>.header]` | … | `button` |

## States
| State (`?state=`) | What changes |
|---|---|
| `default` | … |

## Interactions and navigation
- "<action>": what it does, where it goes (a page id, a state, a dialog page).

## Texts
Keys `<id>.*` (and shared `common.*`). Counted keys: …

## Responsive
What changes between mobile, tablet and desktop.

## For the tickets
- Data the screen needs (fields, from where).
- Rules the design shows (limits, conditions, ordering, empty and error cases).
- Open questions (for the specification, not decided by the design).

## How the design builds it
The subtleties a screenshot does not show, in the design's terms (HTML, CSS, script): what wraps and when, what is truncated and what never is, what keeps things aligned, what is sticky, how each state is carried, where the focus goes, timings.

## Implementing it
Target: <design.json "target".frontend>. Guidance, not orders: the project's own front-end rules win.
- <section or subtlety>: the usual equivalent in the target; the trap to avoid.

## Decisions
- YYYY-MM-DD: decision (why).
```

Keep it short: it is the first, often the only, file a development session reads. `npm run check` warns when "How the design builds it" or "Implementing it" is missing.

### screens.json

```json
[
  { "name": "default", "state": "default" },
  { "name": "empty", "state": "empty", "viewports": ["mobile", "desktop"] },
  { "name": "menu-open", "viewports": ["desktop"], "steps": [{ "click": ".saving__menu-button" }] },
  { "name": "long-list", "fullPage": true, "url": "index.html" }
]
```

| Field | Default | Meaning |
|---|---|---|
| `name` | (required) | File name part: `<name>.<lang>.<viewport>.png` |
| `state` | `default` | The `?state=` of the page |
| `viewports` | all of `design.json` | The viewports to shoot |
| `steps` | none | Run in order before the shot: `{ "click": sel }`, `{ "hover": sel }`, `{ "focus": sel }` (by keyboard, shows the focus ring), `{ "measure": sel }` (pins the measure overlay on that element), `{ "fill": [sel, text] }`, `{ "press": "Escape" }`, `{ "scroll": sel }`, `{ "wait": ms }` |
| `measure` | `false` | Turns on the measure mode (`?measure=1`); pin an element with a `measure` step, and usually set `fullPage: false` |
| `url` | the page's `index.html` (`demo.html` for a component, set by the shoot) | Another file of the same folder |
| `fullPage` | `true` | `false` shoots the viewport only (a fixed bar, a dialog) |

Every language is shot. One scenario per state, plus the interactions the owner must see (an open menu, a field in error, a focus).

## A component: components/<id>/

| File | Content |
|---|---|
| `<id>.ts` (or `<id>.js`) | `defineComponent<Attributes>('ds-<id>', ({ attrs, slots }) => \`…markup…\`)`: renders once from its attributes and children, light DOM |
| `<id>.css` | `.<id>` block, its component tokens first, then elements, variants (`--modifier`) and states |
| `<id>.md` | the contract (template below) |
| `demo.html` | every variant and state side by side (links `/lib/demo.css` for the demo layout) |
| `screens.json` | its scenarios (same format as a page) |

Children: an element with `slot="actions"` goes to `slots.actions`, the rest to `slots.default`; comments are kept. Texts inside a component are keys passed as attributes (`label="common.save"`) or written as `data-i18n` in its markup.

### Adding a component

1. Create the folder and its five files (copy `button/` as a model).
2. Add `import './<id>/<id>.js';` (also for `<id>.ts`) to `components/index.ts` (or the `components/index.js` the design has) and `@import url('/components/<id>/<id>.css');` to `components/components.css`.
3. Add `{ "id": "<id>", "status": "draft", "validatedOn": null }` to `design.json`.
4. `npm run check`, then `npm run shoot -- components/<id>`.

### <id>.md (template)

```markdown
# Component: <id>

Status: draft · Screenshots: `screenshots/components/<id>/`

## Purpose
What it is for, when to use it and when not.

## Usage
(the custom element with its attributes)

| Attribute | Values | Default | Meaning |
|---|---|---|---|

## Anatomy
Its parts (container, icon, label, badge…), their order, sizes and spacing in tokens.

## Variants
| Variant | When | What changes (tokens) |
|---|---|---|

## Rendered markup (what the application reproduces)
(the HTML it renders, with the texts resolved)

## Tokens
Component tokens and the semantic tokens it reads.

## States
Hover, focus, disabled, selected, error…: how each looks and which attribute carries it.

## Accessibility
Role, name, keyboard behavior.

## How the design builds it
The subtleties of its markup, CSS and script that a screenshot does not show (see the page template).

## Implementing it
Target: <design.json "target".frontend>. Guidance, not orders: the project's own front-end rules win.
- <part or subtlety>: the usual equivalent in the target (the widget, the component of the application's library, the modifier); the trap to avoid.

## Decisions
- YYYY-MM-DD: decision (why).
```

## Scripts: TypeScript

A component, a page script or a helper is written in TypeScript.

- **`x.ts` is served as `x.js`**, compiled at each load by the local server (`serve`); nothing compiled is written. HTML and imports name `.js` (`src="page.js"`, `import './card.js'`), extension included. If both `x.js` and `x.ts` exist, the `.js` is served (`check` warns).
- **A type is imported with `import type`**. No `enum`, `namespace` or constructor parameter property.
- **A syntax error** shows in a panel in the page. **A type error** shows only in `check`, which fails (the scripts of `ui/`; a `.js` is not type-checked).
- **Types describe attributes, variants and sample data**, nothing more. The exported attributes type is the component's contract: it types the component's own code and does not check each use of the element in HTML. `StringKeys` holds the keys of one `keys.ts`. With JSON texts there is no `keys.ts`: do not import `StringKeys`, type such an attribute `string` (no `CountedKey<StringKeys>` either).
- **No `as` nor `!`**: `/lib/dom.js` gives `element(selector, root?, kind?)`, which returns an `HTMLElement` (or the `kind` given, after a `root`) and throws when there is none or it is of another kind, and `copy(node, deep = true)`, a clone of the same type. `/lib/component.js` gives `defineComponent` and `CountedKey<StringKeys>`, the keys that have plural forms.
- **A JavaScript design keeps working**: write new scripts in TypeScript; an existing `.js` stays until the owner asks to convert it or it is wholly rewritten; a conversion deletes the `.js` in the same change. The registry of the components is `components/index.ts` in a new design; a `components/index.js` stays as it is and, when both are there, is the one read.

`components/tag/tag.ts`:

```ts
import { defineComponent } from '/lib/component.js';
import type { StringKeys } from '../../i18n/keys.js';

export type TagTone = 'plain' | 'accent';

export interface TagAttributes {
  tone?: TagTone;
  label: StringKeys;
}

defineComponent<TagAttributes>('ds-tag', ({ attrs }) => `<span class="tag tag--${attrs.tone ?? 'plain'}" data-i18n="${attrs.label}"></span>`);
```

`pages/notes/page.ts` (when a layout component wraps the page, the script first waits for it, `await customElements.whenDefined('<its name>')`: SKILL.md, "Live pages"; with none, no wait, which would never end):

```ts
import { copy, element } from '/lib/dom.js';

const list = element('.notes__list');
const field = element('.notes__field', document, HTMLInputElement);

element('.notes__add').addEventListener('click', () => {
  const row = copy(element('.notes__item', list));
  row.textContent = field.value;
  list.append(row);
});
```

### tsconfig.json

`design/tsconfig.json` is for the code editor only (`check` does not read it); the editor accepts an import without extension, which `check` refuses. `init` creates it; an older or adopted design copies it from here:

```json
{
  "compilerOptions": {
    "target": "es2026",
    "module": "esnext",
    "moduleResolution": "bundler",
    "moduleDetection": "force",
    "lib": ["es2026", "dom", "dom.iterable"],
    "types": [],
    "strict": true,
    "noEmit": true,
    "allowJs": true,
    "checkJs": false,
    "skipLibCheck": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "erasableSyntaxOnly": true,
    "paths": {
      "/lib/*": ["../node_modules/dezaign-toolkit/toolkit/lib/*", "./node_modules/dezaign-toolkit/toolkit/lib/*", "../toolkit/lib/*"],
      "/*": ["./ui/*"]
    }
  },
  "include": ["ui"]
}
```

- `/lib/*` looks for the toolkit above the design, inside it, then next to it (cloned layout). A design in a nested folder whose toolkit is installed higher adapts `paths`: for `apps/web/design/` and a toolkit at the repository's root, add `"../../../node_modules/dezaign-toolkit/toolkit/lib/*"`.
- **A project with its own `tsconfig.json`** excludes the design folder, or its type check reads the design: add the folder (`design`) to `"exclude"`; with no `"exclude"` yet, list its output folder there too, such as `"dist"`. The toolkit never edits that file.

## Texts: i18n/

Typed (`keys.ts` and `<lang>.ts`) is the normal form; JSON is still read.

For both formats:

- Keys are dot-separated by page or component: `savings-list.empty.title`, `common.save`, `nav.savings`.
- The same keys in every language (the check refuses a missing or extra one).
- Placeholders `{name}`; counted texts `key.one` / `key.other` (and `zero`, `two`, `few`, `many` for languages that use them), chosen with `Intl.PluralRules`.
- A missing key shows `⟦key⟧` on the page and a console warning (also printed by the shoot).
- Test the longest language: a screen is not validated until its screenshots in every language fit.

### Typed: `keys.ts` is there

`i18n/keys.ts` lists the keys, each with itself as value:

```ts
export const StringKeys = {
  'common.save': 'common.save',
  'home.title': 'home.title',
} as const;
export type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];
export type StringsType = Record<StringKeys, string>;
```

One `i18n/<lang>.ts` per language, here `fr.ts` (the constant is the language without `-`: `ptBR`; a reserved word takes the suffix `Texts`):

```ts
import type { StringsType } from './keys.js';
const fr: StringsType = {
  'common.save': 'Enregistrer',
  'home.title': 'Accueil',
};
export default fr;
```

The files are read without being run, so keep this form: quoted strings only, `//` comments allowed. Refused: a template literal, texts joined with `+`, a spread, a computed key, a key there twice, an entry without its comma (the last one too).

### JSON: no `keys.ts`

A design made before; `migrate` converts it.

One flat object per language, `i18n/<lang>.json`, keys sorted.

## Tokens: tokens/tokens.css

- Primitives first (`--blue-500`), used only by semantic tokens; semantic tokens next (`--color-accent`, `--space-md`, `--radius-sm`), grouped by kind with a comment. Component tokens live in the component stylesheet.
- Names follow the skill `design-tokens-styling` (and the project's existing token names when the application already has tokens, so the mapping stays 1:1).
- Breakpoints are written in `@media` lines (custom properties cannot be used there); the page or component `.md` says which width changes the layout.
- A theme (dark, light) is a block `:root[data-theme='dark'] { … }` that remaps semantic tokens; add a `theme` toolbar entry only when the project has several themes.

## The specification: spec/

| File | Content |
|---|---|
| `index.html` | the main specification: generated sections (`<div data-token-group="<group comment of tokens.css>" data-preview="color\|type\|space\|shape">`, `<div data-components>`) and hand-written tables (typography roles, where each spacing step is used, layout rules, patterns), each section with its `<!-- [spec.<section>] -->` marker |
| `<subject>.html` | a detail page (forms, tables, motion, a complex component's anatomy): same head as `index.html`, linked from it, plain HTML with visual examples and tables of values |
| `/spec/spec.js`, `/spec/spec.css` | from the toolkit (`toolkit/spec/`), never copied into the design: `spec.js` fills the generated sections (a page script that renders late pushes a promise to `window.designPending` so the screenshots wait for it), `spec.css` is the documentation layout; `index.html` and a detail page load them by these absolute paths |
| `screens.json` | its scenarios (`{ "name": "spec", "viewports": ["desktop"] }`, plus one per detail page with `"url": "<subject>.html"`) |

Every value in a hand-written rule is a token name (`--space-lg`), never a raw value, so the rule and the tokens cannot drift. A rule per viewport says which viewport.

## The runtime: toolkit/lib/

| File | Role |
|---|---|
| `runtime.js` | loads `design.json` and the language file, translates `data-i18n*`, applies `?state=` (else `default`, else the first state), keeps `lang` in internal links, adds the toolkit's toolbar (`details/screens/toolbar/`, in a shadow root: `details/dom/ui-host.js`), sets `html[data-ready="true"]` when the page is ready (the shoot waits for it) |
| `component.js` | `defineComponent`; its types, with `CountedKey` |
| `dom.js` | `element` and `copy`, typed DOM helpers for a design's scripts |
| `tokens.js` | reads the token groups of `tokens.css` and resolves each token to its computed value |
| `details/screens/modes/measure-mode.js` | the measure mode: box overlay and the values with their tokens; `window.designMeasure(selector)` pins an element |
| `details/screens/toolbar/`, `details/screens/modes/` | the toolbar and its modes (Edit, Measure, Comment) |
| `toolkit-tokens.css`, `toolkit.css`, `runtime.css`, `shell.css`, `ui.js`, `details/dom/shell.js` | the toolkit's own tokens (`--tk-*`), controls, toolbar and screens (board, frame, themes, comments, preferences): not design |
| `demo.css` | the demo layout: not design, raw values allowed |

URL parameters: `?lang=fr`, `?state=empty`, `?mode=edit|measure|comment`, `?measure=1` (with `shot=1`: the measure label for a screenshot), `?shot=1` (no toolbar, used by the shoot), `?toolbar=collapsed|none`. The chosen language is remembered in `localStorage`.

## DECISIONS.md

One section per decision, newest first, ids `D-001`… never renumbered (the format is at the top of the kit's file):

```markdown
## D-004 · Amounts use the mono font
- Date: 2026-12-10 · Given by: owner · Change: DC-003
- Decision: every amount uses --font-family-amount, digits tabular.
- Why: "the digits must line up in the lists".
- Applies to: pages/savings-list, components/money
- Replaces: none
- Memory: not synced
```

Every token added for a reason, every rule the owner gives about the look and every accepted proposal goes here. `npm run check` refuses a missing Decision, Why or Memory line or a duplicate id.

## wireframes/

The owner's wireframes, drawn at `/wireframes/` (skill design-toolkit, "Wireframes"). `<id>.json` is the source; `<id>.svg` is made from it at each save (`npm run wireframes -- svg` after a hand edit). A design session reads them, never changes them: they are the owner's.

```json
{
  "id": "checkout",
  "title": "Checkout",
  "page": "checkout",
  "width": 375,
  "height": 812,
  "note": "One screen, the total always visible.",
  "elements": [
    { "id": "e1", "type": "heading", "x": 16, "y": 24, "w": 240, "h": 40, "text": "Checkout", "note": "" },
    { "id": "e2", "type": "list", "x": 16, "y": 80, "w": 343, "h": 160, "text": "Item\nItem\nItem", "note": "The cart, editable here." },
    { "id": "e3", "type": "sketch", "x": 16, "y": 260, "w": 120, "h": 60, "text": "", "note": "A small chart", "points": [[0, 900], [500, 100], [1000, 600]] }
  ],
  "updated": "2026-12-12"
}
```

- `page`: the id of the design page it is for (an existing page, or one to create), or `null`.
- `type`: `box`, `heading`, `text`, `button`, `input`, `image`, `list` (one row per line of `text`), `icon`, `line`, `note` (a sticky note: `text` is the note), `sketch` (a freehand stroke: `points` from 0 to 1000 across its box).
- `text`: what the element shows; `note`: what the owner says about it, for the agent. Positions and sizes in pixels of the wireframe, on an 8 px grid.

## A diagram: content/architecture/diagrams/<folders>/<id>.json

The architect's diagrams, drawn at `/architecture/` (SKILL.md, "Diagrams"). The JSON is the source; `<id>.svg` is made from it at each save (`npm run diagrams -- svg` after a hand edit). An agent may write one when asked; it never changes the architect's without being asked.

```json
{
  "id": "backend/payments",
  "title": "Payments",
  "note": "How a payment goes through.",
  "width": 1120,
  "height": 640,
  "nodes": [
    { "id": "n1", "shape": "zone", "x": 400, "y": 40, "w": 480, "h": 400, "label": "Cloud", "note": "", "color": "gray" },
    { "id": "n2", "shape": "rounded", "x": 440, "y": 200, "w": 160, "h": 80, "label": "API", "note": "The only entry point.", "color": "green" },
    { "id": "n3", "shape": "database", "x": 680, "y": 160, "w": 120, "h": 140, "label": "Orders DB", "note": "", "color": "orange" }
  ],
  "links": [
    { "id": "l1", "from": "n2", "to": "n3", "label": "SQL", "note": "", "style": "solid", "arrow": "end" }
  ],
  "updated": "2026-12-12"
}
```

- `shape`: the id of a shape file (`npm run diagrams -- shapes`); `color`: default, blue, green, orange, red, purple, gray.
- A node inside a zone's box is in that zone (the zone is drawn under it and moves it along).
- `style`: solid | dashed; `arrow`: end | both | none. A link to a node that does not exist is dropped at the next save (`npm run check` warns).

## A shape: toolkit/shapes/<id>.svg, content/architecture/shapes/<id>.svg

One plain SVG per kind of element. To add one, write it in `content/architecture/shapes/` (an id of a base shape replaces it for this project), then `npm run diagrams -- svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 80" data-label="Service" data-text="inside" data-fit="stretch">
  <title>Service (rounded box)</title>
  <rect class="fill" x="1" y="1" width="158" height="78" rx="14" stroke="currentColor" stroke-width="2"/>
</svg>
```

- `viewBox`: required; the shape is drawn in it, then fitted to the element's box.
- The outline in `stroke="currentColor"` (it takes the element's color); the body in `class="fill"`, a second tone in `class="soft"` (both follow the color); `fill="none"` or a fixed color otherwise.
- `data-label`: its name in the palette; `<title>`: what it stands for. `data-text`: `inside` (the label in the middle), `below` (under it: icons such as user, server) or `top` (zones). `data-fit`: `stretch` (to the box) or `contain` (in proportion). `data-zone="true"`: drawn under the others, holds them. `data-note="true"`: a sticky note (its label is the note).
- Inside the `<svg>` element a shape may only draw (the attributes of `<svg>` itself are the ones above). A shape that holds anything else is left out, and `npm run check` says why:
  - elements: `g path rect circle ellipse line polyline polygon text tspan title desc defs linearGradient radialGradient stop clipPath mask pattern symbol use` (no `<style>`, `<image>`, `<a>`, `<script>`, animation);
  - attributes: `id class style transform role xml:space`, the geometry, paint (`fill*`, `stroke*`, `opacity`, `clip-path`, `mask`…), text (`font*`, `text-anchor`…) and gradient/pattern units attributes, `href` / `xlink:href` starting with `#`; of the `data-*` only `data-name`, and `aria-*`; no event attribute;
  - quoted values with no `<`; outside `data-name` and `aria-*`, also no `&`, `\`, `javascript:`, `src(`, `image(`, `image-set(`, `cross-fade(`, and no `url(` other than `url(#…)`;
  - tags properly nested and closed; inside `<desc>` and `<title>`, text only;
  - no `<use>` in an element with an id; no `mask` or `clip-path` inside a `<mask>` or `<clipPath>` (nor `url(` in a `style` there); no `url(` inside a `<pattern>`.

## Documents: content/documents/, content/architecture/docs/

Plain Markdown, in folders. The first `#` heading is the title shown in the lists. A canvas is shown with an image or a link whose title starts with `dezaign:` (SKILL.md, "Documents"): `dezaign:diagram/<id>`, `dezaign:wireframe/<id>` (the image path points at the `.svg`), `dezaign:page/<id>?state=<state>` (a link to the page's `index.html`). Paths are relative to the document.

A link or an image is made only for an `http`, `https`, `mailto`, `tel` or relative address; any other (`javascript:`, `data:`, `file:`, `vscode:`, `figma:`…) stays as its Markdown text. The query of a `dezaign:` embed (`?state=…`) is made of letters, digits and `_ . ~ % = + , : ; @ / ? # ! $ ' ( ) * -`; with another character it is no embed.

## changes/

`_TEMPLATE.md` is the model; a change is `DC-<nnn>-<kebab-title>.md` (the id in the name and in the front matter). Front matter values: `status` in-progress | done, `design` draft | review | validated, `backlog` not-synced | synced, `ticket` none | `<id> (created)` | `<id> (updated)`, `syncedOn` none | date. `npm run status` reads them; a synced change without ticket or date is an error.
