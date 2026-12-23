# Reference – Implementing a screen from design/

For a development session that builds, in the application, a screen or component designed in `design/`. Goal: the running screen looks and behaves as validated, at the lowest reading cost.

## 1. Check the status

Open `design/content/design.json`. The screenshots are not committed: if `design/content/ui/screenshots/` is missing or older than the design, generate the ones you need (`cd design && npm install && npm run shoot -- pages/<id>`; Chrome or Edge must be installed). Implement only what is `validated`. A `draft` or `review` page, or a page missing from `design.json`, is asked about before any code (the project's decision process; never guessed from a draft).

## 2. Read in this order, stop when you know enough

| Step | File | What you take from it |
|---|---|---|
| 1 | `pages/<id>/page.md` | sections and their markers, components, states, interactions, links, texts, responsive rules, the rules for the tickets; **How the design builds it** (the subtleties and why they are there) and **Implementing it** (how they usually translate into your technology, and the traps) |
| 2 | `design/content/ui/screenshots/pages/<id>/<state>.<default lang>.<viewport>.png` | the look of each state you build: one desktop and one mobile shot per state is usually enough; the other language only to check lengths. The `measure-*` shots give exact margins, paddings, gaps and fonts with their tokens |
| 3 | the marked section of `pages/<id>/index.html` | the exact markup: search the marker (`grep -n "\[<id>.list\]" design/content/ui/pages/<id>/index.html`) and read to the next marker |
| 4 | the matching rules of `pages/<id>/page.css` | search the block's class (`.savings-list__row`) |
| 5 | `components/<cid>/<cid>.md` for each component used | the "Rendered markup", its variants, states and tokens, and its two sections for development: map it to the application's existing component, or build that component first if the application has none |
| 6 | the section of `spec/` that rules what you build (search its marker: `[spec.spacing]`, `[spec.typography]`, `[spec.layout]`, a pattern or a detail page) | the spacing, typography and layout rules a screenshot does not state |
| 7 | `tokens/tokens.css`, only the names the rules above use | the values to map |

A value you cannot read from these files: open the page with `?measure=1` (`npm run serve`) and point at the element, or ask; never guess a spacing from a screenshot's pixels.

Do not read `design/toolkit/`: it is the design's tooling, not the design.

## 3. Map, do not copy blindly

The design is written in HTML and CSS whatever the application is built with. When the application is not a web front end (Flutter, SwiftUI, Compose, WinUI, Qt…), or uses a web framework, translate the intent, not the code: the "Implementing it" sections say how each subtlety usually translates into the technology of `design.json` `"target"`. **They are guidance: the project's own rules and conventions for its front end win.** Use them to make sure nothing of the design is lost (a wrap, a minimum width, a focus move, a state), and choose the way to build it by your project's rules. When the two cannot both hold, ask (section 4).

- **Tokens**: use the application's token with the same name. A token missing in the application is added there, same semantic name and value, in the application's token files and format (CSS custom properties, SCSS, a theme object, DTCG JSON…).
- **Markup**: reproduce the structure, the element types, the ARIA attributes and the order; translate it to the framework (components, control flow, bindings). Class names follow the application's convention; keep the design's block and element names when the application uses BEM, so the two stay comparable.
- **Components**: a design component becomes the application's shared component (existing or new), with the same variants and states; its `.md` contract is the component's specification, and the attributes type its `.ts` exports is that contract in code.
- **Scripts**: never import the design's TypeScript (or JavaScript) into the application.
- **Texts**: every `data-i18n` key becomes a key of the application's i18n system (its naming convention), with the texts of `i18n/<lang>.ts` (or `.json`) unchanged in every language. Texts written as data in the markup (names, amounts) are data from the application, not texts.
- **States**: each `data-show-in` state is a state of the application's ViewModel or component (empty, loading, error…); the screen must reach each one.
- **Interactions**: the steps of `screens.json` show the interactions that matter (open menu, focus, field error); implement them and their keyboard behavior.
- **Responsive**: the `@media` widths of the design map to the application's breakpoints (or to the target's layout rules: window size classes, constraints); the result at each viewport matches the screenshots, and the layout stays coherent between them.

## 4. Differences

- The specification and the validated design normally agree. If they do not, or the framework cannot reproduce a detail, ask (the project's decision process) before choosing; never change the look silently.
- An accepted difference is written in the review report, and the design is then updated by a design session so that `design/` stays the truth.
- Never edit `design/` from a development session, except a fix the owner asks for there.

## 5. Proof in the review

Run the application at the viewport of each screenshot you used, in the same state and language, and compare side by side (a screenshot of the application when a browser tool is available). List in the review report: the design page and its `validatedOn` date, the states implemented, the tokens added to the application, and any difference accepted.

## The theme

The values to implement are the tokens of `design/content/ui/tokens/tokens.css`, overridden by `design/content/ui/tokens/themes/<id>.css` when `design.json` names another theme of the application (`"theme"`). The screenshots show that theme. A theme the owner only previews is not implemented.
