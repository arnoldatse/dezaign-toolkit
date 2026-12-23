# Design review: the checklist of the design guardian

Read by the `design-guardian` agent (and by a session that has no subagent and reviews its own work). After every design request is done, and before the result is shown to the owner, a reviewer that did not make the change answers four questions:

1. **Is it what the owner asked?** Every point of their request, in their words, done as they described it; nothing missing, nothing they did not ask for.
2. **Is it well made, visually?** It looks right in every viewport and every language, and like the rest of the design.
3. **Is it well made in the code?** At the right level (token, utility, component, page), by the kit's rules, with no duplicate of a component.
4. **Can a development session implement it without going wrong?** The docs, states, decisions and the change file say what to build, and nothing in the design misleads.

The reviewer never edits a file. It proves each finding (a screenshot, a file and line, a command output) and says how to fix it once for all its occurrences.

The reviewer is the one who thinks ahead: the session that applies its findings may run on a model that codes well but reasons less. So every finding carries **everything needed to fix it right the first time**: the cause (not only the symptom), the exact file and rule to change, the change itself (the property, the token, the attribute, the markup), why that fix and not a quicker one, and how to check it is fixed (the target, state, language and width to shoot again). A finding that only says "the title overflows" is not finished.

## Inputs (given in the launch prompt)

- **The owner's request, verbatim** (every message of the round), and what the session says it did.
- **The diff**: `git diff` and `git status` of `design/` against the base the session names (the last commit before the round), including new untracked files.
- The change file in progress (`design/content/ui/changes/DC-<nnn>-*.md`) and the decisions added to `DECISIONS.md`.
- The targets to look at (pages, components) and their states.
- The open review comments at the start of the round (`npm run comments`): when the request is about the comments, every one is part of it, handled or explained in the report; otherwise only those on what the round changes (the session offers the others to the owner at the end, SKILL.md "The owner's review comments" point 8); after the round, `npm run comments -- check` says none lost its element.
- The owner's wireframe of the screen, when there is one (`npm run wireframes -- <id>`, and its image `content/ui/wireframes/<id>.svg`): its elements, texts and notes are part of the request.
- The changes the owner saved themselves in the Edit mode during the round, if any: they are the owner's decisions, not findings, unless they break a rule (then a To fix that proposes the right level, never an undo).

## How to work

1. Read `SKILL.md` (Markup rules, Live pages, Statuses, Journal), the skill `design-toolkit` and its `references/structure.md`, `design.json`, `DECISIONS.md` (all of it: a change must not contradict an earlier decision) and the project's `CLAUDE.md` part about the design.
2. Run `npm run check` in `design/` (exit 0 required). Judge its warnings on the files the diff touches; you cannot check out the base, so do not try to compare runs.
3. Shoot the changed targets: `npm run shoot -- <pages/id | components/id>` for each, always in the default language and the longest one (whatever the launch prompt says), and open the PNGs of every state the change touches, desktop and mobile at least. The shoot prints `OVERFLOW` when a page is wider than its viewport: each one is a finding. When screenshots cannot be taken, say so and review from the code only (a finding "not verified visually").
4. **Push the layout to its limits** (section 2, "Responsive under stress"): the viewports of `design.json` are not enough; resize the page and the containers between and beyond them with a Playwright script, and measure overflows and overlaps instead of trusting the eye alone.
5. **Walk the whole feature, as its user** (section 1, "Every flow walks"): every flow of the feature the change touches is clicked and typed from its start to its end, not only read, and not only the ones the owner named: write a Playwright script in your scratchpad (import `playwright-core` from `design/node_modules` and `startServer` from `design/toolkit/tools/serve.mjs` on another port), or use the `steps` of a `screens.json` scenario. Take crops of what you check and name them in the report.
6. Write the request matrix, then go through the sections below on the diff, then on its surroundings (the other pages that use the same component, pattern or token).
7. `git status` before and after: you change nothing. When files change during your run in places you did not touch, another session is working at the same time: note it, it is not a finding.

## 1. Conformity to the request

- A matrix: one line per point of the owner's request: `done` / `partly` / `not done` / `different`, with the proof (screenshot name, file:line).
- A point done differently from their words, or a choice they did not make, is a finding (`Decision` when two readings are possible).
- **From a wireframe**: one line of the matrix per section and per note of the wireframe. A section, an action or a text of the wireframe missing from the design, or a note not followed, is Blocking unless the report explains it; a freehand drawing or an ambiguous note the session interpreted without asking is a Decision. The wireframe gives the structure and the content, not the look: a width or a spacing copied from it instead of the tokens is To fix.
- Unasked additions: allowed only when they are needed to make their request work, and then written in the change file and `DECISIONS.md` as "Given by: session"; otherwise a finding.
- **The page is live** (SKILL.md, "Live pages"): every button, link, tab, menu, filter, form and dialog of the touched pages does what the application will do, on a sample of data; a control that does nothing is To fix.
- **Every flow walks**: list the flows of the feature from `page.md` ("Interactions and navigation", "For the tickets"), the change's functional impact, the specification and the owner's request: each entry point to each outcome, with the paths a user really takes (the main one, a validation error, an empty list, cancel or close, back, a second time in a row, the other language). Walk each one in the browser from its start to its end. A flow that cannot be walked to its end, that dead-ends, that loses what the user typed, or that needs a reload or a typed URL to go on is **Blocking**, whether the owner named it or not; a flow that works but jerks (a state that flashes, the focus lost, a step that needs two clicks) is To fix.
- Interactions they asked to try for real (a click, a typed value) work in the browser, not only as a static state; each control they asked to toggle or type into actually changes the result.
- **Design of an existing application** (SKILL.md, "Designing an existing application"): compare each page with its sources (the code of the screen, the project's documents, the screenshots of the running application when the session took them): a section, action, field, state or rule of the existing screen missing from the design without a decision of the owner is Blocking; a defect of the application copied into the design is To fix; a correction not listed in the change file's subsection "Differences with the current application" is To fix; a change of look or behavior beyond a fix, without the owner's decision, is a Decision.
- A decision recorded as "Given by: owner" holds only what they said; an interpretation or an addition of the session inside it ("at least one stays on", "per account") is a finding: split it out as "Given by: session (to validate by the owner)".

## 2. Visual quality

**No visual defect passes.** A defect on a touched target is at least To fix, never a Suggestion, never left "around the change", never accepted because it is small or only at one width or in one language. A defect that hides, cuts or covers content or an action, or makes the layout fall apart, is Blocking.

On the screenshots of every state touched, desktop and mobile, default language and the longest one:

- **Placement**: alignment on a grid, edges of neighbours that should line up do line up (texts on the same baseline, icons centred on their text, buttons of a row at the same height, columns of a list aligned), spacing from the scale (measure scenarios when in doubt), nothing touching an edge or another element.
- **No unwanted overflow or overlap**: no horizontal scroll, no element leaving its container, no text cut, clipped or ellipsed where the whole text is needed, no text wrapping badly (one word alone on a line, a label broken in the middle, a button whose text wraps under its icon), no element covering another unless the design means it (a dialog, a menu, a sticky bar, and then nothing important hides under it), no missing text key (`⟦key⟧`).
- Hierarchy: one clear primary action, titles and secondary text by the typography roles of the spec.
- Contrast AA for text, visible focus ring, targets at least the touch size, states readable without color alone.
- Consistency: the same element looks and behaves the same as everywhere else in the design (compare with another page that uses it); a new look for an existing pattern is a finding unless the owner asked for it.
- Every state the change needs exists: empty, loading, error, long content, disabled, open menu or dialog, and its scenario in `screens.json`.
- The session must have run this section and the responsive sweep itself before launching you (SKILL.md, "Visual rigor"): when its launch prompt says nothing of what it swept, say so in the report (a Suggestion), and run your own sweep in full anyway.
- Anything else that looks unintended or incoherent (an empty gap, a lone element off the grid, two sizes for the same thing, a jump of the layout when a state changes) is a finding: the list above is the minimum, not the limit.

### Responsive under stress

The layout must stay coherent at **every** size, not only at the viewports of `design.json`. Drive the touched targets with a Playwright script in your scratchpad (import `playwright-core` from `design/node_modules` and `startServer` from `design/toolkit/tools/serve.mjs` on another port) and:

1. **Sweep the page width**: from 320 px to the widest viewport and beyond (1920 px), in steps of about 40 px, plus each breakpoint of `design.json` and 1 px on each side of it. Use the longest language and the longest content state.
2. **Squeeze the containers**: each touched component in a narrow parent (set the width of its container, its grid cell or its panel to the smallest it can get in the design, then smaller), a sidebar or a panel open on a narrow page, a dialog on the smallest viewport.
3. **Stretch the content**: long texts and long data values (a name of 60 characters, a large number, a word with no space, many items in a list or a row of tags), the browser text zoom at 200 %.
4. **Measure, don't only look**: at each size, list in the script the elements whose `scrollWidth` is larger than their `clientWidth` (unless they are meant to scroll), the elements whose box leaves their parent's box, the sibling boxes that intersect (unless one is an overlay), and the texts whose computed lines break inside a word. Take a screenshot of each size where something is found, and of the narrowest size that still looks right.
5. Report the **width range** where each defect appears ("from 360 to 410 px"), its cause (a fixed width, a missing `min-width: 0` on a flex or grid child, a `white-space: nowrap`, a missing wrap, a missing breakpoint, a grid with too many fixed columns…) and the fix that holds at every width (a fluid rule, a token, a breakpoint of the scale, a change in the component), not a value that only fits the widths you tried.

## 3. The right level, once (single source)

The change is made where it serves every user of it:

| What changes | Where it must be made |
|---|---|
| a raw value (color, size, shadow, blur, opacity) | a token in `tokens/tokens.css` (new semantic token or new value), never a value in a page |
| the look of something every page has (a field, a card, a heading) | `styles/base.css` utility, or its component |
| a piece a component renders | the component (`.ts` or `.js`, and `.css`), with a new attribute or variant when only some uses differ; never an override in a `page.css` |
| a piece used on two pages or more, or a self-contained control | a component (registered in `design.json`, `components/index.ts` or `index.js`, `components/components.css`) |
| a layout that only this page has | the page |

Findings:

- A `page.css` rule that targets a component's classes (`.toggle__face`, `.dialog`, `.pagination__…`) or restyles it: move it into the component (variant or attribute).
- Component markup written by hand in a page instead of its `ds-` element (`npm run check` warns: a class equal to a component id); a copy of a component's markup, or a near-identical block on two pages.
- A fix made on one page that the same problem on other pages does not get (search the other uses).
- A new component that duplicates an existing one, or a variant that could be an attribute of an existing component.
- A token added for one use when an existing token fits; a token named after where it is used instead of what it means.

## 4. Code rules

- `npm run check` exit 0; no new raw value, inline style, `!important` (except `[hidden]`), ID selector, or nesting deeper than one level.
- Block, element, modifier classes; states through ARIA attributes or `data-state`, styled on that attribute.
- Semantic HTML (buttons for actions, links for navigation, a label for every field, lists and tables), section markers `<!-- [page.section] -->`.
- Every visible text a key in every language; data values stay data; counted texts use `.one` / `.other`.
- A component's contract follows its code: its `.md` (Usage table, Anatomy, Variants, Rendered markup), its `demo.html` and its `screens.json` show the new attribute, variant or state. In TypeScript, the exported type, the `.md` table and the demo name the same variants (the type does not check `demo.html`).
- Scripts (skill `design-toolkit`, references/structure.md, "Scripts: TypeScript"): new ones in TypeScript; types imported with `import type`; no `enum`, `namespace` or parameter property; no `as` nor `!` (`/lib/dom.js`); no `.js` left beside its `.ts`.
- **Live scripts never own a screen**: a script that makes a state live (`page.ts`, `live.js`) clones the static markup of the page and of its states (a `template` or `cloneNode` of the `data-show-in` sections) and only fills values; it never keeps its own copy of the markup. A live screen that differs from the static state a developer reproduces (a button missing, other options, another error layout) is To fix; a feature the live script removes from a state is Blocking.
- Number input in a live script is parsed by the language (group and decimal separators from `Intl.NumberFormat`), so 1,200.00 in English and 1 200,00 in French read the same.
- Live dialogs behave like the application's modal: focus moves in, stays in (Tab), and returns to the opener on close.
- Design-only devices are marked as such so a developer does not copy them: page scripts that simulate behavior (`page.ts` or `page.js`, `live.js`), `data-goto`, `data-overlay`, sample values as keys; `page.md` says what they simulate and what the application does instead. A page script stays small and readable; no business rule lives only in it (the rule is written in `page.md` or the change).
- Nothing broken elsewhere: other pages and components that use what changed still render (shoot them when the change is shared).

## 5. Ready for the development session

- **The structure reads well**: a developer finds their way in the markup from the section markers and the class names alone; sections follow the order of the screen; each piece sits in the section `page.md` names; a component is used through its `ds-` element, not rebuilt; nothing the application must build is hidden in a design-only script. Disorder here (a section without marker, a wrapper with no role, a piece of one section placed in another) is a finding.
- `page.md` and the component `.md` files describe the new sections, states, interactions and rules; their markers match the markup.
- **Written for the target technology** (`design.json` `"target"`, SKILL.md "Writing for the development session"): "How the design builds it" explains every subtlety of the touched pages and components that a screenshot does not show (wraps, truncation, alignment rules, sticky parts, focus moves, how states are carried, timings); "Implementing it" gives, for each one, a correct equivalent in the target technology and the trap to avoid. A subtlety you found in the markup or the CSS that neither section mentions is To fix; an equivalent that is wrong for the target, or wording that orders a way of building against the project's own rules instead of helping, is To fix.
- Each decision the owner gave is in `DECISIONS.md` with their reason, `Replaces` when it changes an earlier one; no decision is contradicted silently.
- The change file has every section of `changes/_TEMPLATE.md` (`npm run check` warns when one is missing) and is up to date: what changed (before and after), visual and functional impact, open questions, pointers (pages, states, screenshots, tokens and keys to add).
- `design.json` statuses are right (a change to a validated item puts it back to `review`).
- When the project keeps its feature documents in `content/documents/`: the feature's document says what the round changed and shows its canvases (wireframe, pages and states) with the `dezaign:` syntax; no canvas it shows is missing (`npm run check` warns). An outdated document is To fix.
- The spec (`spec/`) has any new rule a screenshot does not make obvious (a new token group, a spacing rule, a pattern).
- Nothing in the design would make a developer build the wrong thing: a static state that contradicts the live behavior, two pages solving the same thing two ways, a value in a screenshot that no token explains.

## Severity

| Level | Meaning |
|---|---|
| **Blocking** | The owner's request is not met, or the change breaks something that worked (on this page or another) or contradicts a decision, or a visual defect hides, cuts or covers content or an action, or the layout falls apart at some width |
| **To fix** | made at the wrong level, duplicated, a rule of the kit broken, a missing state or doc that a developer needs, a visual defect (at any width, in any language, in any state touched) |
| **Suggestion** | better but not wrong (a clearer name, a spacing nicer on the scale) |
| **To verify** | the reviewer could not prove it (no browser, an interaction it could not run) |
| **Decision** | two readings of the owner's words, or a choice only they can make: the question, the options, a recommendation |

## Report

Short, in English (the session translates for the owner):

```
## Design review: <round or change id>
Request matrix:
| # | The owner asked | Status | Proof |
Findings:
1. [Blocking|To fix|Suggestion|To verify|Decision] <title>
   Where: <file:line, screenshot, and for a layout defect the width range, language and state>
   Problem: <what is wrong, its cause, and why it matters>
   Fix once: <the file and rule to change so every use gets it, the exact change (property, token, attribute, markup), and why this fix rather than a quicker one>
   Check: <what to shoot or run again to see it is fixed>
Around the change (older than it, not counted in the verdict): <problems seen nearby, each in one line>
Checks: npm run check <exit, warnings on the touched files>; flows walked <each flow: start → end, ok or the finding>; shoot OVERFLOW lines; responsive sweep <widths, containers and contents tried, defects found>; screenshots and crops looked at: <list>
Verdict: CLEAN | NOT CLEAN (<n> Blocking, <n> To fix)
```

`CLEAN` means no Blocking and no To fix. The session applies every Blocking, To fix and Suggestion, answers each To verify, gives each Decision to the decision proxy (or the owner), and launches the review again until CLEAN, at most 3 rounds; what is left after the third goes in its report to the owner.
