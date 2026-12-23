# 1. Plan: DT-51, inherited names and deep Markdown

- **Goal**: a name every object has (`constructor`, `toString`, `__proto__`) or a one-item array never passes for a known value. A diagram that cannot be drawn writes and moves nothing. Very deep Markdown no longer stops the program.
- **Branch**: `fix/DT-51-inherited-names-deep-markdown` (exists, from `release/0.2.0`)
- **Plan file**: `docs/plans/2026-12-23-dt-51-inherited-names-deep-markdown.md`
- **Ticket**: DT-51 (P2, S, "Back-end"). If Q1 is accepted, set Côté to "Les deux".
- **Size**: about 45 source lines, 150 test lines and 6 doc lines, in 9 back-end and 3 front-end source files.

| Unit | Layer | Content |
|---|---|---|
| 1 | core (`toolkit/lib/core` + `toolkit/tools/core`) | names, arrays, Markdown depth |
| 2 | app | the diagram is drawn before the first write or move; API tests |
| 3 | front-end (Q1) | the same lookups in three browser scripts |

Each unit runs L1, its layer tests and its guardians on the uncommitted `git diff HEAD` (`git add -N` for new files). It is committed only when every guardian is CLEAN. The back-end is closed (squash, e2e, end-of-side review) before unit 3 starts.

## What I reproduced
I built and ran a scratch copy, now deleted. The repository is unchanged.

| Case | Today |
|---|---|
| Node color `constructor`, `toString`, `__proto__`, `hasOwnProperty` | `normalize` keeps it, then `renderSvg` throws `TypeError: … is not iterable` |
| Saving such a diagram | the `.json` is written, with no `.svg` |
| **Moving such a diagram (worse than the ticket says)** | the JSON has moved but still holds the old id, the old image is deleted, no new one is made, and the documents are not relinked |
| Color `['blue']`, node id `['n6']`, link id `['l4']`, `updated: ['2026-01-02']` | kept as arrays in the saved JSON; an array id also gets past the duplicate check. A wireframe's `updated` has the same defect |
| `checkWireframeId(['home'])`, `checkDiagramId`, `checkKey(['a.b'])`, `checkThemeId(['dark'])` | accepted |
| `areaOf('constructor')`, `'toString'`, `'__proto__'` | accepted |
| **`areaOf(['wireframes'])` (not in the ticket)** | accepted, and `renameFolder` then moves the wireframes as plain documents, so their JSON keeps the old id |
| `renderMarkdown('>' × 20000)` | `RangeError` (5,000 passes) |
| List nested 3,000 deep (9 MB) | **Node runs out of memory at 4 GB and dies** |
| `check` with a space `constructor/web` whose parent is not declared | the message contains `function Object() { [native code] }` |
| `check` with a language named `constructor` | the "missing (a space with texts…)" error of a space is lost |
| Browser: `data-i18n="constructor"` | `text.replace is not a function`; the script stops and the texts after it are not translated |
| Browser: text `Hi {constructor}` | read in the code, not run on its own (the crash above hid it) |
| Browser: `design.toolkit-lang` = `constructor` in localStorage | taken as the language |
| Browser: `/frame/?device=constructor` | the frame gets no size |

**Already fixed, do not touch**: `checkDeclaration` in `styles.mts` (so the ticket's `selector: ['.a']` case) and `checkName` in `themes.mts`.

I prototyped units 1 and 2. All existing tests passed unchanged (1,962 passed, 8 skipped). After adding `check-texts` and unit 3, the core tests (614) and e2e tests (220, 2 skipped) passed too.

## Decisions
- **D1. An unknown color becomes `default`**, as `pink` does today. It is not refused, so diagrams already saved with a bad color open and redraw again.
- **D2. An array in `normalize` counts as a missing value** (new id, today's date). An array given to a `check…` function is refused with the same code and message as today (the ticket's rule).
- **D3. `typeof value === 'string'` always comes before `Object.hasOwn`.** `hasOwn` turns `['blue']` into `'blue'`, so it is not enough alone.
- **D4. The image is made in `prepareDiagram`**, not in `writeDiagram`. A move calls `#prepare` before `files.move`, so moves are protected too. Reordering only `writeDiagram` would leave the move broken.
- **D5. Wireframes do not get D4.** I found no normalized wireframe that fails to draw, so no test could prove the change.
- **D6. The depth limit counts quotes and lists together**, because both call the renderer again.

## Answers and state (2026-12-23)
- **Q1: A** (decision proxy): the three browser scripts are unit 3, the front-end part, in its own session on this branch; one pull request covers both sides. CR-47 then names the remaining cases (`editor.js` `name in args`, the `shoot` viewports lookup, both in a Debt ticket) and its grep covers that form.
- **Q2: A** (decision proxy): 100 levels, deeper content as escaped text.
- **State**: units 1 (core), 2 (app) and 3 (front-end) done and reviewed.
- **Unit 3 widened** (decision proxy, on two guardians that disagreed; small, local, same trigger): the toolbar's stored mode, component slots, the `TONE` table and the keys of `tt` are fixed too. Remaining, in a Debt ticket: `editor.js` `previewText` and the `shoot` viewports.
- **Difference from the guide**: `check-texts` keeps the old `!dictionaries[code]` test on tables with no prototype (a language file holding `null` must still give its errors), not `Object.hasOwn` plus a filter.

# 2. Implementation guide

## Unit 1: core

**`toolkit/lib/core/diagram.ts`**
- After `COLORS`: `const isColor = (value: unknown): value is Color => typeof value === 'string' && Object.hasOwn(COLORS, value);`
- In `normalize`:
  - `color: isColor(node.color) ? node.color : 'default'`
  - `let nodeId = typeof node.id === 'string' && /^n\d+$/.test(node.id) && !ids.has(node.id) ? node.id : …`, and the same for `linkId`
  - `updated: typeof input.updated === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.updated) ? input.updated : today`
- Remove the `as` casts this makes useless (CR-49), and the comments that describe the old defects ("an array of one id matches too", "defect of 0.1.x kept here", "as for the ids").

**`toolkit/lib/core/wireframe.ts`**: the same `updated` line; remove its comment.

**`toolkit/lib/core/markdown.ts`**
- `const MAX_DEPTH = 100;` with a comment: the levels of quotes and lists inside each other; deeper content stays as its Markdown text.
- `renderMarkdown(text)` keeps its one-argument signature. It cleans the text, splits it into lines and calls `renderBlocks(lines, 0)`.
- `function renderBlocks(lines: string[], depth: number): RenderedMarkdown` holds the current body. Its first line is `if (depth > MAX_DEPTH) return renderAsText(lines);`. The quote and the list call `renderBlocks(body, depth + 1)` and `renderBlocks(rest, depth + 1)`.
- `function renderAsText(lines: string[]): RenderedMarkdown`: non-blank lines go through `inline(line, embeds)`, joined by a space in one `<p>`; `''` when there is none; `headings: []`. It must use `inline`, which escapes the HTML and still collects the canvases.
- Say the limit in the file header.

**`toolkit/tools/core/`**
- `canvases.mts` (two functions), `texts.mts` (`checkKey`), `themes.mts` (`checkThemeId`): `if (typeof id !== 'string' || !ITEM.test(id)) throw …` with the error unchanged. Return without `as`; remove the "array of one text passes" comments.
- `folders.mts`: `const isArea = (name: unknown): name is keyof typeof AREAS => typeof name === 'string' && Object.hasOwn(AREAS, name);`. `areaOf(name: string)` throws the same `folder-area` error when `!isArea(name)`, else returns `AREAS[name]`.
- `check-texts.mts`:
  - `missing = config.languages.filter((code) => !Object.hasOwn(dictionaries, code))`
  - `for (const code of missing) dictionaries[code] = {};` replaces the `??=` loop
  - in `listedIn`, add `.filter((level) => Object.hasOwn(levels.names, level))` before the `.map`

**Tests** (`npm run test:core`, literal expectations, CR-03)
- `lib-diagram`:
  - each of `constructor`, `toString`, `__proto__`, `hasOwnProperty`, `['blue']` gives `default`, and `renderSvg` works
  - each of the seven colors is kept (CR-19)
  - array ids and date: `[{ id: ['n5'] }, { id: 'n6' }, { id: ['n6'] }]` gives `n1`, `n6`, `n3`
  - build the `__proto__` color as a value (`color: '__proto__'`), not as a key
- `lib-wireframe`: `updated: ['2026-01-02']` gives today.
- `canvases`, `texts`, `themes`: one array case per function, with exact code, message and params (`{ id: ['home'] }`). The theme error has no params.
- `folders`: `constructor`, `toString`, `__proto__`, `['wireframes']` refused; the six areas accepted.
- `check-texts`: the undeclared parent `constructor` (exact message, `en.json` only) and the language `constructor` (same errors as a language `xx`).
- `lib-markdown`:
  - 100 levels of `>` give 100 `<blockquote>`; 101 levels give 100 and `<p>&gt; a</p>` inside. Pin both sides (CR-12) and check the exact text by running it.
  - the same limit through nested lists
  - `'>'.repeat(20000)` returns
  - beyond the limit, `<b>` is escaped and a canvas is still in `embeds`

## Unit 2: app

**`toolkit/tools/app/diagrams/use-cases.mts`**
- `prepareDiagram` returns `{ diagram, image: renderSvg(diagram, shapes) }`. Update its comment: checked, dated today, and drawn; nothing is written.
- `writeDiagram(files, { diagram, image })` writes `image`.
- `SaveDiagramUseCase` and `MoveDiagramUseCase` do not change. `drawDiagram` stays as it is.

**Tests**
- `tests/app/diagrams.test.mjs`: a drawing that fails leaves everything as it was, for a save and for a move. Once unit 1 is in, no input makes the drawing fail, so simulate it: import `COLORS` from `dist/toolkit/lib/core/diagram.js`, set `COLORS.red = 0`, use a `red` node, and restore it in `t.after`. I checked that this fails on today's code and passes with the fix. Compare the whole file map and the folder list, and for the move, a document that shows the diagram.
- `tests/app/folders.test.mjs`: renaming with `area: ['wireframes']` is refused and nothing moves. Use a folder that exists (CR-26).
- `tests/e2e/http-api.test.mjs`: `PUT /__diagrams` with color `constructor` answers 200 with `default`, and both files exist. `POST /__folders` with an array area answers 400.

## Unit 3: front-end (Q1)
- `toolkit/lib/toolkit-i18n.js`:
  - `if (saved !== null && Object.hasOwn(TOOLKIT_LANGUAGES, saved))`
  - `Object.hasOwn(TOOLKIT_LANGUAGES, browser) ? …`
  - in `tt`, `Object.hasOwn(args, name)`
- `toolkit/lib/runtime.js`:
  - `const own = (texts, key) => (Object.hasOwn(texts, key) ? texts[key] : undefined);`
  - `const text = own(dictionary, key) ?? own(fallback, key);`
  - `Object.hasOwn(args, name)` in the replacer
- `toolkit/frame/frame.js`: `if (!Object.hasOwn(DEVICES, state.device)) state.device = 'browser';`
- Leave `'count' in args` alone: it is a fixed name.

**Test**: new `tests/e2e/inherited-names.test.mjs`, one browser context (CR-95), `launchBrowser` / `skipWithoutBrowser`, on `makeDesignCopy()`. The `typed` fixture does not load `runtime.js`, so it proves nothing here.
- `data-i18n="constructor"` shows `⟦constructor⟧`, and an element after it is translated.
- `Hi {name} {constructor}` shows `Hi A {constructor}`.
- With the saved language `constructor` and locale `en-US`, `document.documentElement.dataset.toolkitLang` is `en`.
- `/frame/?device=constructor` selects `browser`, with screen style `width: 1440px; height: 900px;`.

Wait for a selector, never for a fixed time.

## Documentation (with the unit concerned)
- `docs/ARCHITECTURE.md`, known limits:
  - widen "A key named as a property every object has" to colors, folder parts and arrays
  - add the Markdown limit: 100 levels, deeper lines shown as text in one paragraph; saving such a document from the visual editor joins those lines
- `docs/CONFORMITY-RULES.md`, CR-47: add D3 (`typeof` first). Its "existing occurrences are Debt tickets" is no longer true once unit 3 is done.

## Attention points for the guardians
- **Conformity**: CR-38 (no added check) covers type conversions only; this is a requested fix. CR-49 on the removed casts.
- **Reliability**: the depth limit also bounds memory. The 9 MB list that killed Node takes about 0.8 s in the prototype.
- **Test**: CR-12 on 100 and 101, CR-56 (one fault per refused case), and the reason for the `COLORS.red` simulation.

## Out of scope
- **Debt ticket to create**:
  - `editor.js` `previewText` has the same `name in args`. It affects only the preview in Edit mode and needs a heavy browser test.
  - `shoot` reads `config.viewports[name]` with an unchecked name from `screens.json`. What an unknown viewport should do is not decided.
- `summaryOf` in `delivery.mts` uses `in`, but its paths always hold a `/` or are fixed file names, so no inherited name can match.
- The quadratic link and image patterns (a known limit).

## Done
- Every unit CLEAN and `npm run check:dev` green.
- `grep -rnE " in [A-Z]" toolkit` finds no table lookup (comments, texts and types remain).
- Manual check: save and move a diagram, open a document with quotes and nested lists, open `/frame/`.

# 3. Questions for Arnold (decision proxy first)

**Q1. Does this ticket also fix the browser scripts?** The ticket is marked back-end but names `toolkit-i18n.js` as having the same defect. I found it in `runtime.js` and `frame.js` too; in `runtime.js` a text key named `constructor` stops the page's script.
- **A (recommended)**: include them as unit 3, after the back-end is closed. About 8 lines and one browser test, and the whole family is closed. Cost: one more review loop, and Côté becomes "Les deux". By the rule each side has its own session; for this size I suggest the same autonomous run, back-end closed first.
- **B**: a separate front-end ticket. DT-51 stays back-end only, but the crash stays for now.

**Q2. What does Markdown deeper than the limit show, and what is the limit?** The ticket asks for a maximum depth only.
- **A (recommended)**: 100 levels, then the rest as plain text. Nothing is hidden, canvases are still found, and real documents never get there. Drawback: saving such a document from the visual editor joins the deepest lines.
- **B**: refuse the document with an error. Clearer, but one file would then block `check`, the document list and every canvas move.
- **C**: a lower limit such as 20. No measured gain, and closer to real use.

# 4. Read
- **Rules**: `planner.md`, the `plan-guide` skill, the project instructions, ticket DT-51, `docs/CONFORMITY-RULES.md` (all titles; CR-06, 38, 46, 47, 48, 49, 56, 82 in full), `docs/ARCHITECTURE.md` (layers, known limits), the DT-97 plan for its format.
- **Code read in full**: `lib/core` `diagram`, `markdown`, `spaces`; `tools/core` `canvases`, `texts`, `styles`, `themes`, `folders`, `documents`, `tree`; the use cases for diagrams, wireframes and texts; the HTTP routes, `wire`, `route`; `toolkit-i18n.js`, `markdown-dom.js`.
- **Code read in part**: `wireframe.ts`, `check-texts`, `check-canvases`, `delivery`, `shots`, `spaces-config`, `comments`; the use cases for folders, documents, themes, shoot, deliver and check; `runtime.js`, `editor.js`, `frame.js`; `bin/dezaign.mts`.
- **Searched**: all of `toolkit/` for `in`, table lookups by variable, and patterns applied to unchecked values.
- **Tests**: `lib-diagram`, `diagrams`, `texts`, `not-utf8`, `dom`, `typed-texts`, `typed-scripts` (in part), and the e2e helpers.
- **Not read**: `docs/JURISPRUDENCE.md` (no such file in `docs/`), and the Notion project page beyond the ticket.
