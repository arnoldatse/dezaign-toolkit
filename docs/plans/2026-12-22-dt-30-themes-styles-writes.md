# DT-30: style and theme writes, `check` on missing files

Ticket: DT-30 (bug, P1, back-end, S). Branch: `fix/DT-30-themes-styles-writes` (from 1be5412). One part, back-end only, one pull request. Units: U1 core, U2 app, each with its review loop and one commit; then squash, `npm run test:e2e`, end-of-side review.

Goal: Edit mode and the themes page really write the design's files; a value holding `$` is written as typed; `dezaign check` lists a missing `tokens.css` or `DECISIONS.md` as an error.

## Design decisions
- D1: paths are built with `uiPath(...)` and `UI_LAYOUT` (CR-18).
- D2: values are inserted by a replacer function, never a replacement string.
- D3: a missing required file reads `No such file: <path>` (same text as `blockedFileErrors`).
- D4: without the base tokens, theme tokens are not compared.
- D5: no migration of stray `uitokens/` folders (0.1.x failed before creating them).
- D6: `ReadDecisionsUseCase` still throws when the file is missing (`status` uses it; not in this ticket).

No route or DTO changes, no front-end change: `PATCH /__styles` 200, `PATCH /__themes` 200, `POST /__themes` 201.

## U1, core
- `core/styles.mts`, `editRule`, existing declaration: `lines[index]!.replace(/^(\s*)[^:]+:.*$/, (_line, indent: string) => `${indent}${property}: ${value};`)`. Change nothing else there.
- `core/themes.mts`: private helpers `changeToken(text, name, value)` and `appendToken(text, name, value, newline)` using replacer functions, replacing the four replacement strings. `setSharedToken` keeps its order (change the line if there; else refuse `token-missing` for the base; else append); `(value as string).trim()` passed at each call; keep the parameter named `value` (a test pins the TypeError). Space removal branch unchanged.
- `core/check-upkeep.mts`: export the frozen `REQUIRED_FILES`; `missingFileErrors(paths)` = `paths.map((p) => fileMissingError(p).message)`; `blockedFileErrors` uses it.
- `core/check-design.mts`: `ThemeInput.baseTokens: string | null` (null: no tokens.css, tokens of themes not compared: skip both "unknown tokens" warnings, shared and spaces; keep all errors).
- Tests: a value holding `$&`, `` $` ``, `$'`, `$1`, `$$` written unchanged through `styles` and the four theme paths; `REQUIRED_FILES` literal and frozen; `missingFileErrors` none/all; `baseTokens: null` cases. The app test "a value with $ is written as 0.1.x wrote it" changes in U1 (expect `--space: calc($1);`).

## U2, app
- `app/styles/use-cases.mts`: `uiPath(file)`; remove `UI`, the `LAYOUT` import, the "known bug" header.
- `app/themes/use-cases.mts`: `fileOf = (theme, space = '') => uiPath(space, theme === 'base' ? UI_LAYOUT.tokensFile : `${UI_LAYOUT.themes}/${theme}.css`)`; `makeFolder(uiPath(UI_LAYOUT.themes))`; remove `UI`, `dirOf`, the header. Keep `LAYOUT` for `CONFIG`.
- `app/check/use-cases.mts`, after the `blocked` return and before `readDesign`: `present = filesAmong(files, [...REQUIRED_FILES])`, `missing = REQUIRED_FILES.filter(not present)`, push `missingFileErrors(missing)`, return the result at once when `design.json` is missing; `themeChecks` reads `baseTokens` with `files.read` (null when missing); the journal checks take `[]` decisions when DECISIONS.md is missing. Rewrite the comment of `execute`. A damaged `design.json` still stops.
- Tests: app (paths under `ui/`; merge `BUGGY` into `REAL`; replace the KNOWN BUG tests with whole-list-of-files checks after each write; check cases: tokens, decisions, both, design.json, folder in place of tokens.css, with one unrelated error to prove it goes on; whole result compared). Details: `http.test.mjs` themes/styles fixture under `ui/` with file contents asserted; `http-guards.test.mjs`: a component folder linked outside with a real stylesheet, `PATCH /__styles` answers 400 `Path not allowed: ui/components/<id>/<id>.css`, outside file unchanged. e2e, changed on purpose: `http-api` KNOWN BUG tests become success tests reading the files (plus a token of space `client`; in the 400 table use a token `--nope`); `cli` "lacks a file" tests expect status 1, empty stderr, `${NO_SHOTS}error: No such file: ui/tokens/tokens.css\n\n1 error(s)\n` (same for DECISIONS.md).
- Docs: `docs/ARCHITECTURE.md` Known limits (remove the three fixed entries; add limits kept by Q1 with their ticket); `dezaign-toolkit-conventions` skill section 6 last line (then re-import in Notion); proposed conformity rule: a text from outside is inserted by a replacer function, never as a replacement string.

## Discoveries
- `dezaign status` still stops with a stack trace without `DECISIONS.md`.
- "No locking" becomes real for tokens: `themes.js` saves on each change without waiting (note on DT-22).
- DT-51 becomes more useful: `id: ['night']` would be written as an array in `design.json`.

## Decisions (decision proxy, 2026-12-22)
- Q1 A: DT-30 keeps the path and String.replace fixes only. The other CSS writer defects are a new P1 ticket, done next, before the release to main; list them in ARCHITECTURE Known limits and the PR notes (one-line rule, multi-line declaration, missing final semicolon, `/*` in a value, `**//` title, file ending with a comment, mixed CRLF, unlisted theme file overwritten).
- Q2 A: a missing design.json is the error line `No such file: design.json` (with the other missing required files), nothing else checked, exit 1. Invalid JSON still stops.
- Q3 A: list missing tokens.css / DECISIONS.md and go on; skip only the token-name comparisons; keep the journal checks on the changes.
- Q4 A: `migrate --dry-run` (P2) and `init`/`adopt` `--agents` validation (P3) are separate tickets.

## Guardian rounds
Rows in Notion "Tours des gardiens".

## Added in review
- Removing a value from a stylesheet that does not exist creates nothing (200).
- `app/texts/use-cases.mts` `fileOf` uses `uiPath`, same paths.
