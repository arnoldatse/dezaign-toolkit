# DT-66: a CSS writer that never damages a file

Planner's report: plan, implementation guide, questions, files read. Nothing was written in the repository; `git status` was clean before and after. I ran an inline prototype of the **reader** (section 2.3), not of the edits, over the 69 stylesheets of `content/`, `design/` and `toolkit/`. It read 2,876 rules and 10,240 declarations with no refusal and no unrecognised item. The same declaration appears twice in one rule 3 times, always the `height: 100vh; height: 100dvh` kind of fallback.

---

## 1. Plan

- **Ticket**: DT-66 (bug, P1, back-end, M). It absorbs DT-37 (the ticket "Dette tests : styles.mjs (editRule, findTopLevelRule)").
- **Branch**: `fix/DT-66-css-writer` (exists, from e7b4ebb).
- **Plan file**: `docs/plans/2026-12-22-dt-66-css-writer.md`.
- **Parts**: back-end only, one pull request `fix(tools): write CSS without damaging the file (DT-66)` into `release/0.2.0`.
- **Goal**: a write from Edit mode or the themes page changes only the declaration asked for. Where that cannot be done safely, it answers 400 and leaves the file untouched.

| Unit | Layer | Content | Size | Status |
|---|---|---|---|---|
| U1 | core | Reader, writer, value check, `styles.mts`, `themes.mts`, core tests, plus the mechanical call changes in the two app use cases (the build fails without them) | about 250 lines of code, 350 of tests | done (80e9148, squashed into cb993d7) |
| U2 | app | `CreateThemeUseCase` refuses a theme file `design.json` does not list; app tests of the refusals | about 10 lines of code, 80 of tests | done (in cb993d7) |
| U3 | details | Strict `readToEdit` in the file adapter (decision proxy D2), contract test; reviewed with U2 | about 15 lines of code | done (in cb993d7) |
| End of side | – | e2e cases, documentation, conformity rules | tests and docs | e2e cases and documentation in cb993d7; end-of-side review: decision D4 applied, to verify |

The routes already answer 400 with the text of a `DesignError`: the only `details` change is the strict read of U3.

### Decisions

- **D1. One reader in `toolkit/tools/core/css-reader.mts`, the edits in `css-writer.mts`.** Both `styles.mts` and `themes.mts` use them. No dependency (ticket, ADR-0001). `lib/core` was set aside: nothing in the browser uses it yet.
- **D2. Edits replace a span of the text.** The file is never split into lines and rejoined, so everything outside the span stays byte for byte, mixed line endings included.
- **D3. A file that cannot be read safely is refused** with one new code, `css-unreadable` (Q1).
- **D4. Values** keep the current pattern and must also be self-contained: strings closed, brackets balanced, comments closed. Codes and texts stay (`style-value`, `token-value`: `Not an acceptable value: …`). A **closed** comment in a value stays accepted: it is harmless, and Undo on the themes page sends back values read from the file, comments included.
- **D5. Setting** replaces only the value. Name, spacing, indentation and nearby comments stay. A missing final `;` is added.
- **D6. The same property twice in a rule** (Q3): setting changes the last, removing removes all.
- **D7. Styles edit the first top-level rule** whose selector is exactly the class, as today. It is also the one the editor picks (`editableRules` in `toolkit/lib/editor.js`).
- **D8. Theme tokens live in the theme's own top-level rules**: `:root` or `html` for the base, `[data-theme='<id>']` (optionally after `:root` or `html`, any quoting, also inside a selector list) for a theme. If no rule matches, existing tokens are looked for in every top-level style rule, as 0.1.x did. A new token never goes into another rule: with no matching rule, the theme's rule is added at the end of the file.
- **D9. A `:root` inside `@media` or `@layer` is not edited.** For the base this answers `token-missing`. Documented limit; nothing is damaged.
- **D10. Theme title**: every `*…/` run is removed with `/\*+\/+/g`, so removing one cannot create another. `a */ b` still gives `a  b`.
- **D11. Not changed**: `tokensOf` in `check-design.mts`, `CSS_VALUE`, `newlineOf` (still used for JSON), and the `TypeError` on a non-string shared token value (pinned by a test).

### Contract for the front-end

Routes, inputs and success answers are unchanged. New 400 texts, which the existing toasts already show:

| Route | Code | Text |
|---|---|---|
| PATCH `/__styles`, PATCH and POST `/__themes` | `css-unreadable` | `<path> cannot be edited safely: <problem> (line <n>). Correct the file first` |
| POST `/__themes` | `theme-file-exists` | `The file <path> exists and design.json does not list its theme: list it there, rename the file or delete it` |
| PATCH `/__styles`, PATCH and POST `/__themes`, POST `/__spaces` (`move` of a component) | `file-not-utf8` | `<path> is not UTF-8 text: save it as UTF-8 first` |
| PATCH `/__themes` | `token-missing` | `No token <name> in the :root rule of tokens.css: add it or move it there first` (decision D4) |
| PATCH `/__themes` with a space | `token-not-in-chain` | `No token <name> in the :root rules of the tokens of <space>: add it or move it to the :root rule of a tokens.css first` (decision D4) |

`<path>` is relative to the design (`ui/tokens/tokens.css`).

### Guardians and closing loop

- **U1, then U2**, each with its own loop: `clean-architecture-guardian-lite`, `conformity-guardian` without its feature lens, `reliability-guardian`, `test-guardian`. Round 1 is exhaustive; later rounds verify until no Blocking or To fix is open.
- **The diff stays uncommitted during the loop** (`git add -N .`, then `git diff HEAD`). U2 starts only after U1 is clean and committed.
- For U1, tell the guardians that the app lines in the diff are mechanical call changes.
- **Real tests**: `npm run test:from-core` after U1, `npm run test:from-app` after U2.
- **End of side**: squash, `npm run test:e2e`, then `feature-guardian-lite` and `conformity-guardian` (feature and technical architecture lenses) on the whole diff.
- Each guardian writes its Notion row; the session completes it.
- Before closing: `npm run check:dev` on a fresh export (CR-34).

---

## 2. Implementation guide

### 2.1 Context

Today `editRule` works on lines, and the themes use regular expressions such as `[^;]+;`, which run past a closing brace. The new reader finds exact positions; the writer replaces spans.

### 2.2 U1 files, in build order

**1. `toolkit/tools/core/css-reader.mts`** (new)

```ts
/** One statement: a rule, an at-rule, a declaration, or text the browser drops. */
export interface CssItem {
  start: number;               // first character that is not a space or a comment
  end: number;                 // after its last character that is not a space or a comment (the ';' left out)
  after: number;               // after its ';', else = end
  closed: boolean;             // ended by ';' or by its block
  colon: number | null;        // its first ':' outside brackets
  valueStart: number;          // first character of the value (= the ';' or the end when empty; = end with no colon)
  block: { open: number; close: number } | null;
}
export interface CssDeclaration { name: string; item: CssItem }

export function readItems(text: string, path: string): CssItem[];                  // top level
export function bodyItems(text: string, path: string, rule: CssItem): CssItem[];   // inside its block
export function preludeOf(text: string, rule: CssItem): string;                    // comments removed, trimmed
export function declarationsIn(text: string, items: CssItem[]): CssDeclaration[];
export function isSelfContained(value: string): boolean;
```

Private: `skip(text, at)` (section 2.3), one scanner behind `readItems` and `bodyItems`, and a private error class carrying the problem and its position. `readItems`/`bodyItems` turn that error into the `DesignError`; `isSelfContained` turns it into `false`. Any other error is rethrown (CR-06).

`unreadableCssError(path, problem, line)` is the only factory of `css-unreadable` (CR-07), params `{ path, problem, line }`. Problems and their words:

| `problem` | Words |
|---|---|
| `comment` | `a comment is not closed` |
| `string` | `a quote is not closed on its line` |
| `parenthesis` | `a parenthesis or a square bracket is not closed` |
| `block` | `a brace is not closed` |
| `stray-brace` | `a closing brace has no opening one` |
| `unfinished` | `the last statement has no end` |

`line` is where the unclosed thing **opens** (for `unfinished`, where the statement starts). Compute it only when an error is raised.

**2. `toolkit/tools/core/css-writer.mts`** (new)

```ts
export function setDeclaration(text, path, rule: CssItem, name, value): string;   // changes the last one, else adds
export function removeDeclarations(text, path, rules: CssItem[], name): string;
export function appendRule(text, path, selector, name, value): string;
```

**3. `toolkit/tools/core/css.mts`**: keep `CSS_VALUE`; add `export const isCssValue = (value: string) => CSS_VALUE.test(value) && isSelfContained(value);`. Update the header comment.

**4. `toolkit/tools/core/styles.mts`**: `checkDeclaration` uses `isCssValue`. Delete `findTopLevelRule`.

```ts
export function editRule(text: string, path: string, { selector, property, value }: Pick<Declaration, 'selector' | 'property' | 'value'>): string
```

Take the first item with a block whose `preludeOf` equals the selector. None: return the text when the value is empty, else `appendRule`. Found: `setDeclaration`, or `removeDeclarations(text, path, [rule], property)`.

**5. `toolkit/tools/core/themes.mts`**: remove `tokenLine`, `changeToken`, `appendToken` and the `newlineOf` import. `checkValue` uses `isCssValue`.

```ts
/** A stylesheet of tokens: its path in the design, the theme it is for ('base' or an id), its text. */
export interface ThemeSheet { path: string; theme: string; text: string }

export function declarations(sheet: ThemeSheet): { name: string; value: string }[];
export function setSharedToken(sheet: ThemeSheet, name: string, value: unknown): string;
export function setSpaceToken(sheet: ThemeSheet, name: string, value: string): string;
export function checkTokenInChain(sheets: ThemeSheet[], name: string, space: string): void;
export function newThemeSheet(id: string, title: unknown, base: ThemeSheet, source: ThemeSheet = base): string;
```

- Private `ownRules(sheet)`: top-level items with a block, prelude not starting with `@`, at least one comma-separated part that is the theme's selector. Read the attribute with a fixed pattern and **compare the id as text**; never build a pattern from the id.
- Private `tokenRules(sheet)`: `ownRules`, or every top-level style rule when there is none.
- Private `selectorOf(theme)`: `:root` or `:root[data-theme='<id>']`, also used by `newSpaceSheet` and `newThemeSheet`.
- `declarations` keeps only names matching `/^--[\w-]+$/`.
- `setSharedToken` order: token found in `tokenRules` → set it in the last rule that has it; else base → `token-missing`; else add to the last of `ownRules`; else `appendRule`. Keep `(value as string).trim()` at the two write points and the parameter name `value`.
- `setSpaceToken`: same, without `token-missing`; an empty value removes the token from every rule of `tokenRules`.
- `newThemeSheet`: `from` is `source.theme`. The new file is LF, so `\r\n` inside a copied value becomes `\n`. Title per D10.

**6. Call changes in the app** (nothing else in U1):
- `app/styles/use-cases.mts`: `editRule(text, path, { selector, property, value })`; drop `newlineOf`.
- `app/themes/use-cases.mts`: build `ThemeSheet` objects from `fileOf(theme, space)`. Chain levels are `{ path: fileOf('base', level), theme: 'base', text }`.

**7. `tests/coverage-scope.json`**: add `css-reader.mjs` and `css-writer.mjs`.

### 2.3 Reader rules

**`skip(text, at)`** returns where the thing starting at `at` ends, or `at` when nothing special starts there:
- `/*` to `*/`; no end → `comment`.
- A quote to the same quote. A backslash skips the next character (`\r\n` counts as one). A bare line break or the end of the text → `string`.
- A backslash outside a string skips the next character (`.a\:hover`, `\{`).
- Unquoted `url(`, in any case, not preceded by a name character, next non-space character not a quote: up to the first unescaped `)`. Inside it `/*`, `;` and quotes are plain characters (`url(data:image/png;base64,…)`). No end → `parenthesis`. Use a loop, not a repeated group: data URLs are long.

**Scanner**, one pass with a stack of open brackets:
- An item starts at the first character that is neither a space nor in a comment. `end` moves forward on every such character, so a comment after a value stays out of it.
- `;` outside brackets ends an item in a body. At the top level it ends only an item starting with `@`: after `.a {};` the browser takes the `;` as the start of the next selector.
- A `{…}` outside brackets ends the item (rule, nested rule, at-rule). Exception: in a body, an item starting with `--` keeps the block as part of its value and has `block: null`.
- `}` with an empty stack → `stray-brace`. `}` while `(` or `[` is open → `parenthesis`, at the line of that opening.
- A `)` or `]` that matches nothing is ignored in a file (the browser drops only that declaration) but **refused in a value**.
- End of the text with something open → `block` or `parenthesis`.
- Text left at the end is an item with `closed: false`.

**A declaration** is an item with a colon, no block, and a name (comments removed, trimmed) matching `/^(--[\w-]+|-?[A-Za-z][\w-]*)$/` (CR-54). Lowercase the name unless it starts with `--`.

### 2.4 Writer rules

**Set an existing one**: replace `[valueStart, end)`; add `;` right after the value when the item is not closed.

**Add one**:
1. If the last item of the body is not closed, insert `;` at its `end`.
2. Blank body with no line break (`{}`, `{ }`): the body becomes `<eol>  name: value;<eol>`.
3. Blank body with a line break: insert `<eol>  name: value;` right after `{`.
4. Body on one line: insert ` name: value;` after its last non-space character.
5. Otherwise: insert `<eol><indent>name: value;` after its last non-space character (a final comment included). `indent` is that of the last declaration that starts its line, else two spaces.

**Remove**: alone on its line or lines → remove them with the final line break. First on its line with something after → remove it and the spaces after it. Otherwise → remove it and the spaces before it. A comment next to it stays.

**`appendRule`**: if the last top-level item is not closed → `unfinished` (after `@import url(x.css)` with no `;`, the new rule would be swallowed). Otherwise the present layout: `<gap><eol>selector {<eol>  name: value;<eol>}<eol>`, with `gap` empty when the text is empty or ends with a line break.

**`<eol>`**: the nearest line ending before the insertion point, else the first after it, else `\n`.

Apply several edits from the last position to the first. Build with `slice`, never `String.replace` with a value (CR-68).

### 2.5 U2 files

**`toolkit/tools/core/themes.mts`**: `themeFileExistsError(id, path)`, code `theme-file-exists`, params `{ id, path }` (wording belongs to the core, CR-22). Write it in U2, with its core test.

**`toolkit/tools/app/themes/use-cases.mts`**, `CreateThemeUseCase`: after `knownTheme(config, from)` and before the stylesheets are read, `if ((await this.files.kind(fileOf(id))) !== null) throw …`. A folder of that name is refused too. Existing order of refusals unchanged.

### 2.6 Anticipated problems

| Problem | Solution | Check |
|---|---|---|
| `[^;}]+` looks like a quick fix | It refuses a last token with no `;`. Use positions only | last token without `;`, followed by another rule |
| A comment after an unclosed last value (`color: red\n  /* group */\n}`) | `end` ignores comments; the `;` goes right after `red` | exact text |
| Positions go stale after a first edit | Edit from the end, or read again | remove a token present in two rules |
| The value check runs too late | `checkDeclaration` and `checkValue` stay where they are, before the read (CR-08) | existing order tests |
| A damaged file is half written | The text is computed before `files.write` | files unchanged, `design.writes` empty |
| Edit mode saves several changes one by one; one is refused | Earlier ones stay written, the toast offers Retry, repeating a write is harmless | none, as today |
| `design.json` (or the theme file) fails to save | The theme file just made is removed, the error of the write is the answer, and a retry works (decision proxy D3) | app tests |

### 2.7 Tests

Exact literals and whole texts (CR-03, CR-60); refusals through `refused` with code, message and params (CR-10); each refused case has one reason (CR-56).

**`tests/core/css-reader.test.mjs`** (new): each problem with its line; comment, string, escape and `url(` cases, `\r\n` after a backslash included; `;` and braces inside strings and parentheses; nested rule and `a:hover {}` in a body; `--x: { a: b; }`; `.a {}; .b {}`; `isSelfContained` on both sides of each rule. Refused: `calc(1px + 2px`, a lone quote, `a)`, `(]`, `red /* x`. Accepted: `red /* x */`, `url(http://x/*)`, `url(data:image/png;base64,aa)`.

**`tests/core/css-writer.test.mjs`** (new): every branch of 2.4, in LF, CRLF and mixed files. Plus a sweep over every `content/ui/**/*.css`: change each declaration of each top-level style rule, read again, and compare the full list with only that value changed. Assert that the number of declarations swept is not zero.

**`tests/core/styles.test.mjs`**: the ticket's cases (one-line rule, declaration on several lines, missing `;`) and the DT-37 cases (empty rule, comments with no space around or not closed, braces with no space, `* {}` before the rule).

**`tests/core/themes.test.mjs`**: last token without `;` followed by a rule (change, remove, copy); token also in a comment over several lines; last block `@media`; file ending with a comment; double quotes and selector lists; no matching rule; title `**//`; CRLF.

**Existing expectations that change on purpose** (list them in the report):

| Case | Before | After |
|---|---|---|
| add to `.a {}` | `.a {\n  color: red;}` | `.a {\n  color: red;\n}` |
| add to `.a {\n\n}` | `.a {\n\n\n  color: red;}` | `.a {\n  color: red;\n\n}` |
| `color : blue` changed in styles | `color: red;` | `color : red;` |
| unclosed comment or rule | a rule appended | `css-unreadable` |
| space token removed in CRLF | `:root {\r}` | `:root {\r\n}` |
| `declarations(':root { --a: 1; }')` | `[]` | the token |
| `declarations` of text outside any rule | the token | `[]`: put the fixture inside `:root` |
| `$` values with theme `d` on a `:root` sheet | added in `:root` | use a `[data-theme='d']` fixture |

**App (U2)**: unlisted theme file → refused, files and folders unchanged, with an existing file whose content would be lost (CR-26). Damaged stylesheet → refused with nothing written, for styles, a shared token, a space token, a damaged chain file and a damaged theme source. Values `calc(1px` and `'` refused before any read.

**e2e (`tests/e2e/http-api.test.mjs`)**: one `css-unreadable` per route and one `theme-file-exists`, each with the file unchanged; two unclosed values in the 400 tables.

Mutation-prone spots: `closed`, the top-level `;` rule, own-line detection, last against first declaration, the `<eol>` search.

### 2.8 Attention points

- **Clean architecture**: no `node:` in the core; the use cases only order calls.
- **Conformity**: CR-07, CR-08, CR-22, CR-49, CR-54, CR-68. If the table of problem words is exported, freeze it (CR-09).
- **Reliability**: linear scan, no nested quantifier, no recursion on file content, nothing written after a refusal.
- **Tests**: CR-12 (both sides), CR-26, CR-56, CR-60.

### 2.9 Documentation

- `docs/ARCHITECTURE.md`: remove the "CSS writer" limit; add the D9 limit and "a damaged stylesheet is refused"; add the new texts to the route table and the two files to the core list.
- `.dev-agents/skills/dezaign-toolkit-conventions/SKILL.md`: its known-defects line uses the CSS writer as its example; replace it, then re-import the skill into Notion.
- Proposed rules: **CR-69**, CSS is edited only through `css-reader.mts` and `css-writer.mts`, never with a pattern on the whole text; **CR-70**, a file that cannot be read safely is refused before any write, with its path and line.
- Added by the guardians' round 1 on U2 and U3: `readToEdit` in the ports of `docs/ARCHITECTURE.md`, a dated amendment of ADR-0001 D6, the port list of the conventions skill, one sentence per section (Edit mode, Themes) of the shipped skill `design-toolkit`, the conformity rules CR-72 to CR-74.
- Close DT-37 with DT-66.

### 2.10 Out of scope (for "Discoveries")

- **Front-end readers**: `toolkit/themes/themes.js` (`readValues`) and `toolkit/lib/tokens.js` still read tokens with line patterns. A last token with no `;` is shown wrongly or not at all, and Undo of it is refused. No file is damaged. Propose a P2 front-end bug, which could move the reader to `lib/core`.
- `tokensOf` in `check-design.mts` has the same weakness (check only): Debt P3.
- `check` could report a damaged stylesheet: a feature to propose.
- Arrays of one text accepted by the patterns, and simultaneous writes (DT-22): already known.

### 2.11 Done

Both units clean and committed, then squashed; e2e green; end-of-side review clean; docs updated; pull request open; Notion rows complete. Manual check for Arnold: change a padding in Edit mode then Undo; change a token; create a theme; break a brace in a copy of a stylesheet and see the refusal.

---

## 3. Questions for Arnold (to the decision proxy first)

**Q1. What should a write do when the stylesheet is already damaged?** Edit mode and the themes page write into files people also edit by hand. If a brace, quote or comment is not closed, the toolkit cannot tell where a rule ends. A browser guesses and shows something, so the user may not know the file is broken.
- **A (recommended)**: refuse with 400, naming the file, the problem and the line. Nothing is lost, but the user must fix the file first, even when the damage is far from the rule being edited.
- B: guess like a browser, closing everything at the end of the file. Fewer refusals, but a wrong guess is written into the file, which is this bug.
- C: refuse only when the damage comes before or inside the edited rule. Fewer refusals than A, but harder to explain and test.

**Q2. Creating a theme whose file exists but is not listed in `design.json`?** Today the file is overwritten without a word. It may be a theme written by hand, or left after an edit of `design.json`.
- **A (recommended)**: refuse, saying to list it, rename it or delete it. Nothing is lost; the user has one manual step.
- B: list the existing file as the theme. Quick, but the user asked for a copy of another theme and gets different values.
- C: write under another name (`night-2`). No blocking, but the id is not the one asked for and the stray file stays.

**Q3. When a rule holds the same property twice, which one is written?** This is a normal fallback for older browsers (`height: 100vh; height: 100dvh;`), present in the toolkit's own design. The browser uses the last one it understands; 0.1.x changed the first, with no visible effect.
- **A (recommended)**: setting changes the last; removing removes all, as the Edit mode preview does. Drawback: Undo of a removal restores one declaration, not the fallback.
- B: removing takes only the last. The fallback survives, but then applies, so the property is not really removed.
- C: refuse such rules. Safest, but blocks a legitimate pattern.

---

## Decisions (decision proxy, 2026-12-22): Q1 A, Q2 A, Q3 A
- Q1: refuse with 400 naming file, problem and line (where the unclosed thing opens); covers every stylesheet the write depends on. Valid CSS is never refused (escapes, braces in strings, unquoted `url(...)` tested). After a refusal nothing is written and no folder is made: in `CreateThemeUseCase` compute the sheet before `makeFolder` (U2, with a test). PR "Breaking changes".
- Q2: refuse (`theme-file-exists`), a folder of that name too, before any write; `The theme <id> exists` unchanged for a listed theme; the "no rollback" part is replaced by decision D3 below. PR "Breaking changes".
- Q3: set changes the last, remove removes all, styles and tokens. Document: undoing a removal restores one declaration; an earlier `!important` still wins.

## Decision D1 (decision proxy, 2026-12-22, during U1): tokens inside `@layer`

Rules inside `@layer` (nested too) count as the theme's own rules for reading, copying, the chain check, editing and removing. This replaces the `@layer` part of D9; `@media`, `@supports` and `@container` stay ignored. Layered rules are looked at before the top-level ones, so a top-level declaration wins. The fallback to every top-level style rule applies only when the theme has no own rule, `@layer` included. A new token is added only to a top-level own rule, else a rule is appended.

## Decision D2 (decision proxy, 2026-12-22): a stylesheet that is not UTF-8

Named "decision proxy D2" to tell it from D2 of section 1. Copied as the proxy wrote it.

- **Question**: « DT-66 D2 : que faire quand la feuille de style à modifier n'est pas en UTF-8 ? »
- **Choix**: « A, limitée aux feuilles de style réécrites ou copiées. La lecture ordinaire ne change pas (check, documents, installation). Une lecture stricte est ajoutée au port et utilisée par les styles et les thèmes. Refus 400 : « \<chemin> is not UTF-8 text: save it as UTF-8 first » (code file-not-utf8), rien n'est écrit, aucun dossier créé. La marque d'ordre des octets (BOM) est conservée. Annoncé dans « Breaking changes ». Le même défaut pour les autres fichiers réécrits (textes JSON, design.json, commentaires, documents, .gitignore) devient un ticket Bug, P1 conseillé. »
- **Raison**: « 4.1 : l'intégrité des données d'abord ; profil de risque : ne jamais perdre du travail de design. Défaut antérieur, mais c'est l'objet même du ticket (« peut abîmer un fichier, requis avant 0.2.0 ») et la correction reste petite. Rendre stricte toute lecture changerait check et l'installation chez les utilisateurs de 0.1.x : hors de ce ticket (4.4, 4.5). Cohérent avec Q1 : refuser avant d'écrire plutôt que deviner. »

In the code: the base and the source of a new theme are refused too; a file of the chain that is only checked may be of another encoding. Added by the guardians' round 1 on U2 and U3: a text with a NUL is refused the same way, and moving a component reads its four registry files strictly before anything moves.

## Decision D3 (decision proxy, 2026-12-22, during U2): a theme creation that fails half way

It replaces the "no rollback" part of Q2. Copied as the proxy wrote it.

- **Question**: « DT-66 D3 : si la création d'un thème échoue en cours d'écriture, faut-il retirer la feuille qui vient d'être créée ? »
- **Choix**: « B. Remplace seulement la partie « pas de retour en arrière » de Q2 ; le refus d'un fichier déjà présent reste. Ordre des écritures inchangé. La feuille n'est retirée que si quelque chose existe maintenant à ce chemin (un lien cassé de la personne est gardé). Un échec du nettoyage ne cache pas la première erreur. Le dossier themes vide peut rester. Limites à documenter : arrêt brutal du programme entre les deux écritures ou nettoyage en échec (le message theme-file-exists dit alors quoi faire) ; deux créations simultanées du même thème (pas de verrou, déjà connu). »
- **Raison**: « 4.4 : le blocage est créé par le ticket, donc corrigé dans le ticket. 4.1 : robustesse avant simplicité du code. 4.5 : 0.1.x est publiée et permettait de réessayer. Profil de risque respecté : le chemin était vide juste avant, on ne retire donc que notre propre fichier. 4.7 : le défaut réel l'emporte ; le test demandé par le test-guardian ne faisait que fixer l'ancienne décision, il vérifie maintenant le nouveau comportement. »

## Decision D4 (decision proxy, 2026-12-22, end-of-side review): a token declared outside the theme's rule

Copied as the proxy wrote it. D8 is kept.

- **Question**: « DT-66 D4 : la page des thèmes doit-elle encore modifier un jeton déclaré ailleurs que dans la règle du thème (body, *, .x) ? »
- **Choix**: « A complétée. Le code de recherche ne change pas. Les deux messages de refus disent où le jeton est attendu : la règle :root de tokens.css (ajouter ou déplacer). Limites écrites dans ARCHITECTURE et dans « Breaking changes » : modification refusée, jeton non copié, espace refusé, Reset qui répond 200 sans rien changer. Tests : modification, copie, chaîne d'un espace, et un thème avec une variable locale de composant qui reste intacte. »
- **Raison**: « 4.1 : ne jamais écrire dans la mauvaise règle passe avant le confort. Différence avec D1 : un :root dans @layer donne bien une valeur à toute la page ; un jeton de body ou .x est local. La page des thèmes calcule et prévisualise sur la racine, et une valeur copiée dans le :root d'un thème serait masquée par celle de body : la copie et le remplacement de 0.1.x n'avaient pas d'effet à cet endroit. 4.5 et profil : 0.1.x est publiée, donc un message clair et une annonce, pas une rupture silencieuse. Confiance moyenne : une possibilité de 0.1.x (modifier ce jeton dans la base) est retirée. »

## Changes asked by the guardians' round 1 on U1

- A name is read whole, escapes included, so `url(` is recognized only when the name says `url` and does not follow `#` or `@`; `<!--` and `-->` between rules count for nothing.
- New problem of `css-unreadable`: `semicolon` (`a semicolon is missing before the next declaration`), raised for a declaration about to be changed, removed or copied.
- A file, selector, property or token name that is not a text is refused.
- Selector splitting, trimming and comment removal live in `css-reader.mts`.
- Conformity rules added: CR-69, CR-70 (as proposed in 2.9) and CR-71.

## Known limits to write in `docs/ARCHITECTURE.md` (section 2.9)

- Two layers with the same token: the last one in the file is used; the `@layer` order statement is not followed.
- A value that holds, on a new line (the first one after the `:` included), `name:` outside strings, comments and brackets is refused as a missing semicolon: a custom property that means it, or `filter:` with `progid:` on the next line.
- With the same token in a layer and in a layer nested in it, written after, the nested one is changed although the outer one wins in the cascade.
- A missing semicolon is seen only for the declaration changed, removed or copied: a property swallowed by the one above it is not found, so setting it adds it and removing it changes nothing.

## Discoveries (for tickets)

- Arrays of one text are still accepted by the patterns of `core/canvases.mts`, `core/texts.mts` and `checkThemeId` in `core/themes.mts` (Debt).
- The token readers of the browser (`toolkit/themes/themes.js` `readValues`, `toolkit/lib/tokens.js`) use line patterns: a last token with no `;` is shown wrongly or not at all (P2 front-end bug).
- `tokensOf` in `core/check-design.mts` has the same weakness (check only, Debt P3); the same file writes the literal `'base'` instead of `BASE_THEME`.
- Deeply nested `@layer` blocks are scanned once per level (quadratic on a pathological file only; 2,000 levels 0.23 s; 8,000 duplicates on one line removed 0.46 s).
- A missing `;` on a token followed by a nested rule (`--a: 1` then `.b { top: 0 }`): the rule is part of the value for the browser, and is lost when the token is changed.
- A value with 40,000 blank lines takes 1.6 s to check (`startsDeclaration` reads the spaces again at each line).
- A stylesheet that is not UTF-8 would be damaged outside the edit: fixed by U2 and U3 (`readToEdit`, code `file-not-utf8`: `<path> is not UTF-8 text: save it as UTF-8 first`).
- The other rewritten files (JSON, documents, `.gitignore`) are still damaged when they are not UTF-8: DT-72, "Bug : un fichier non UTF-8 (textes, design.json, comments.json, .gitignore) est abîmé quand il est réécrit".

Known limit added by reliability round 3: a `;` missing on the same line (`color: margin: 1px;`) still loses the second declaration; only line breaks are checked.
