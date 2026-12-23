# 1. Plan: DT-72, a file that is not UTF-8 is never damaged

- **Goal**: no command or server write puts replacement characters (U+FFFD) in a user's file. It answers `<path> is not UTF-8 text: save it as UTF-8 first` (the existing `file-not-utf8` error) before the first write, folder or move. Files that are only displayed still open.
- **Branch**: `fix/DT-72-non-utf8-files`
- **Plan file**: `docs/plans/2026-12-23-dt-72-non-utf8-files.md`
- **Side**: back-end only, one part, vibe coding.
- **Size (estimate)**: 230 source lines, 350 test lines. That is M rather than the ticket's S, because the check has to come before the moves.

| Unit | Content | Status |
|---|---|---|
| 1 core | `ownerOf` (Q1). A few lines, so it may be reviewed with unit 2 (AGENTS.md section 3); say so in the report | to do |
| 2 app | strict reads, and "plan then apply" for operations that move something. Includes the wiring lines of `composition.mts`, without which the build fails | to do |
| 3 details | port contract tests, HTTP and setup end-to-end tests, docs | to do |

Each unit: L1, layer tests, guardians on the uncommitted `git diff HEAD` (`git add -N` for new files) until CLEAN, then its commit.

## Reproduced
I ran the existing `dist/` build on temporary designs holding Latin-1 files. Every row was seen, except those marked "read in code".

| Damaged file | By |
|---|---|
| `design.json` | create, update, rename or delete a space; move a page; create a page folder; move an item into a folder; application theme; new theme. Rename or delete of a page/component folder: read in code, same function |
| `comments.json` | add; delete old done ones; rename of a space that a comment names. The other comment edits: read in code, same read and save |
| `ui/**/i18n/<lang>.json` | set a text; move a page (source file seen; target read in code) |
| Markdown documents | save from the editor; document moved or its folder renamed; wireframe moved; space renamed, when a link is rewritten. Diagram move: read in code |
| wireframe and diagram `.json` / `.svg` | move and redraw (both kinds); editor save and folder rename (wireframes seen, diagrams read in code) |
| `package.json`, `.gitignore`, `AGENTS.md` | `init --root`, `adopt --root`. `CLAUDE.md` and `GEMINI.md`: same loop |

**Damaged copies, not in the ticket:**
- `design.json` owner copied into `comments.json`
- space title copied into `spec/index.html`
- `package.json` name copied into the new `design/design.json` (`init --inside`)
- text of a project shape copied into the diagram's `.svg`

**Safe, no change (read in code):**
- `deliver` and `pull` copy bytes; the baseline is rebuilt, not copied.
- `migrate` moves files, only reads `design.json`, and already reads the texts it converts strictly.
- Stylesheets, component registries and typed texts are already strict.
- `skills` damaged nothing when run.

**Related defect seen**: with an invalid `comments.json`, renaming a space fails after the folder has moved. Planning first fixes it.

## Decisions
- **D1.** Reuse `readToEdit` and its error; no encoding detection. Amended in round 1: one new code, `text-damaged` (params `{ path }`, "The new text for <path> holds damaged characters (U+FFFD) and the saved one does not: reload the page, then make your changes again"), for a damaged text sent back by a screen.
- **D2.** Displaying keeps `read`: lists, opening an item, `check`, `status`, `shoot`.
- **D3.** `design.json` and `comments.json` are refused whenever the operation may write them.
- **D4.** A Markdown document is refused only if this operation would rewrite it. One old Latin-1 note without a matching link must not block the rename of a space (last sentence of CR-72).
- **D5.** An editor save over a non-UTF-8 file is refused, because the editor was given text that was already damaged. Once the file is UTF-8, the same text is still refused (`text-damaged`): a new text holding U+FFFD never replaces a value that does not (document, wireframe and diagram saves; set text against the key's value; comment edit against that comment's body; space title against that title). Order: `file-not-utf8`, then `text-damaged`, both before any folder or write. The character is never stripped.
- **D6.** `ProjectFiles` gets `readToEdit`. `FsProjectFiles` already inherits it.
- **D7.** `adopt --dry-run` does not announce the refusal, since which `package.json` is used depends on a later answer. The real run refuses before any move.

## Answers (decision-proxy, 2026-12-23)
- **Q1: A.** A name holding U+FFFD gives `owner`; ARCHITECTURE says the real name is missing, with no message, until the file is fixed and the server restarted.
- **Q2: A.** No `check` warning here; a separate Debt ticket (P2) gives one, and CR-80 and ARCHITECTURE name it.

# 2. Implementation guide

## Unit 1: core
`toolkit/tools/core/comments.mts`, `ownerOf`: a name containing `\uFFFD` gives `'owner'`. An ASCII name in a Latin-1 `design.json` is still used. Update its comment.
Tests: damaged name, ASCII name, accented valid name.

## Unit 2: app, in build order

**`app/ports.mts`**: add `readToEdit` to `ProjectFiles`; update the comments. `ToolkitFiles` is unchanged.

**`app/shared/files.mts`**
- `readDesignToEdit(files: Pick<DesignFiles, 'readToEdit'>): Promise<DesignConfig>`
- `checkUtf8(files: Pick<DesignFiles, 'readToEdit'>, path: string): Promise<void>`: reads and ignores the text; a missing file passes.
- `writeJson` reads the old line endings with `readToEdit` (backstop).

**`app/shared/texts.mts`**: `readToEdit` in the JSON branch of `planTextWrite` and in `jsonFile`. `readDictionary` and `readSpaceTexts` keep `read` for JSON. Fix the header comment.

**`app/comments`**: `readCommentsToEdit` for the six use cases that save (add, status, anchor, edit, delete, delete old). List, review and preview keep `readComments`.

**`app/themes`**: `readDesignToEdit` in `CreateThemeUseCase` and `SetApplicationThemeUseCase`. `SetThemeTokenUseCase` keeps `readDesign`.

**`app/documents`**
```ts
// null when nothing changes. Strict read first; on isNotUtf8, read() and rethrow only if `change` alters that text (D4)
planRewrite(files, from, to, change): Promise<DocumentText | null>
RelinkEmbedsUseCase.plan({ kind, moves: readonly { from: string; to: string }[] }): Promise<DocumentText[]>
RelinkPagesUseCase.plan({ rename }): Promise<DocumentText[]>
FixEmbedPathsUseCase.plan({ moves }): Promise<DocumentText[]>   // reads `from`, relinks for `to`, path = `to`
// all three:
execute({ writes }: { writes: readonly DocumentText[] }): Promise<void>
```
- `FixEmbedPathsUseCase.execute` skips a path that is no longer a file (`filesAmong`): a relative link may break when moved.
- `MoveDocumentUseCase`: existing checks, `plan`, then folder, move, `execute`.
- `WriteDocumentUseCase`: `checkUtf8` after `bodyOf`, before `makeFolder`.

**`app/wireframes`, `app/diagrams`**
- Move: add `check({ from, to })` (target free, item read strictly and normalized under its new id; for a diagram, its shapes too), which writes nothing. `execute` = the same preparation, `relinkEmbeds.plan`, move, write, `relinkEmbeds.execute`.
- Diagrams: split `saveDiagram` into prepare (shapes, `normalize`, shape check) and write, so an unknown shape is also refused before the move.
- Shape check: `checkUtf8` on `${PROJECT_SHAPES}/<id>.svg` for each project shape the diagram **uses**. The palette still lists the shape.
- Save: `checkUtf8` on the existing `.json` after `normalize`, before `makeFolder`.
- Redraw: a private `draw…(…, id)` reads strictly and returns the image. `Write…Svg` draws then writes; `Redraw…` draws all, then writes all. `Redraw…` takes the ports and its list use case instead of `write…Svg`.
- List and read one keep `read`.

**`app/folders`**
- `readDesignToEdit` in create, rename, delete and `#moveEntry`. `listFolders` keeps `readDesign`.
- `RenameFolderPorts` gets `relinkEmbeds`. `#moveCanvases`: after `#refuseUnreadableNames`, `check` every canvas, then **one** `relinkEmbeds.plan` with all the moves (result unused), then the existing loop.
- `#moveDocuments`: list the `.md` files before the move, `fixEmbedPaths.plan`, move, `execute`.

**`app/spaces`**
- `readDesignToEdit` in create, update, rename, delete, spec and move entry. `DescribeSpacesUseCase` keeps `readDesign`.
- Split `followPaths` into `planFollow` (strict `comments.json`, `rewriteCommentPages`, `relinkPages.plan`) and `applyFollow`. Rename and move call `planFollow` before their first `makeFolder`.
- `RelinkPages = Pick<RelinkPagesUseCase, 'plan' | 'execute'>`.

**`app/setup`**
- `readJson`, `ignoreFiles`, `noteForAgents`, `#forgetClonedRule` and the packaged agent file use `readToEdit`.
- `DesignInstall.refuseNotUtf8(packageFile: string)`: `checkUtf8` on `packageFile`, `.gitignore`, then each `NOTE_FILES`. Called right after `placeOf`, before `copyTemplate` or `#move`.
- `packageFile`: for `init`, the repository's `package.json`, even with `--inside` (its name is copied). For `adopt`, the repository's one, or `${path}/content/package.json` with `--inside`.

**`details/composition.mts`**: `composeCanvases` also returns `relinkEmbeds`; add it to `movers`; new `Redraw…` arguments.

### Tests (`tests/app`, run with `npm run test:app`)
Add `readToEdit` to `MemoryProjectFiles`; `MemoryDesignFiles` already has it. Change the fake `relinker` of `spaces.test.mjs` and the one in `diagrams.test.mjs` to `plan` and `execute`. Keep one test per receiver with the real class (CR-14).

Each refusal asserts code, message and params, **and** that files, folders and `writes` are unchanged:
- `design.json`: one case per writing use case (spaces 6, folders 4, themes 2).
- `comments.json`: the six edits; space rename; page move.
- JSON texts: set; page move with a bad source, then a bad target.
- Documents: save over; move and folder rename with a link to rewrite; space rename, page move and canvas move with a matching link.
- Canvases, both kinds: move, save over, redraw, and folder rename with the **second** item bad (the first has not moved).
- A used project shape: save, redraw, move. An unused bad shape blocks nothing.
- Setup: `init --root`, `init --inside`, `adopt --root`, `adopt --inside`, for each file concerned, with no template copied and nothing moved.

Must still work:
- List, open and preview each Latin-1 file.
- Rename a space beside a Latin-1 document with no matching link: its bytes are identical.
- Move a Latin-1 document whose links do not change: its bytes are identical.
- `.gitignore`, `AGENTS.md` and a document starting with a BOM keep it.
- CRLF of `design.json` is kept where it is today.

## Unit 3: details, end-to-end, docs
- `tests/details/file-ports.test.mjs`: run the two `readToEdit` suites on `PROJECT_KINDS` too, and add the fake to the link and git-folder suites (CR-27, CR-74). Fix the comment saying `ProjectFiles` has none.
- `tests/e2e/http-api.test.mjs`: 400, exact text and unchanged bytes for `/__comments`, `/__texts`, `/__documents` (PUT), `/__wireframes` (PUT, POST), `/__diagrams` (PUT), `/__folders` and `/__spaces` (rename); GET of the same document and wireframe is 200.
- `tests/e2e/setup.test.mjs`: `init` with a Latin-1 `.gitignore` exits 1, prints `dezaign: .gitignore is not UTF-8 text: save it as UTF-8 first`, and creates no `design/`.
- `docs/ARCHITECTURE.md`: `ProjectFiles` row, the new 400 texts, replace the "still damaged" limit, add D4 and D7.
- `docs/ARCHITECTURE.md`, from round 1: the 400 text of `text-damaged` (D1); line 30 (a use case injected in another may also have `plan` or `check`, which write nothing); the known limit on `--agents` checked after the design is written is gone, if listed.
- `docs/adr/0001-layers-inside-lib-and-tools.md`: D5 amendment (`plan` / `check`, only for an injected use case; a route or command calls `execute` only; no `dryRun`); D6 amendment (`ProjectFiles.readToEdit`).
- `.dev-agents/skills/dezaign-toolkit-conventions`: section 2 (`plan` / `check`, `ProjectFiles.readToEdit`), section 6 (the UTF-8 example of a known defect is no longer true); then re-import into Notion.
- `.agents/skills/design-toolkit/SKILL.md`: a design file that is not UTF-8 shows but is neither rewritten nor copied.
- `docs/ARCHITECTURE.md` shared core row and the conventions skill section 2: the new `lib/core/cut.ts`.
- `docs/CONFORMITY-RULES.md`: remove the DT-72 exception from CR-72; reword the DT-72 mention in CR-80 according to Q2. Refresh the French copy at closing.

## Traps
1. **A check placed after the move**: `RenameSpace`, `MoveSpaceEntry`, canvas moves and folder renames rewrite `comments.json` and the documents last. Plan first.
2. **BOM**: `readToEdit` keeps it. `JSON.parse` already refuses a JSON file with a BOM (seen on `design.json`) and nothing is damaged. Do not strip it here.
3. **UTF-16**: `readToEdit` refuses it before `JSON.parse`, so the message is the clear one. Test one `design.json` in UTF-16.
4. **Making `readDesign`, `readComments` or `readExisting` strict** would stop screens from opening. Add the `ToEdit` variants instead.
5. **Performance**: strict reads are not on display paths. A folder rename adds one pass over the documents, not one per canvas.
6. **Concurrency**: a document edited between plan and write is overwritten, as today, in a slightly longer window. No lock.

## Attention points for the guardians
CR-08 (input checked before the file), CR-13 (helpers in `app/shared`), CR-14, CR-16 (the fake), CR-56 (one fault per refused case), CR-60, CR-72, CR-90 (port comments).

## Out of scope (tickets to create)
- A JSON file with a BOM gives a raw `Unexpected token` error, which someone following "save it as UTF-8" may meet.
- `init` with an invalid `package.json` should fail only after the template is copied (read in code, not run).
- Automatic conversion from another encoding.

## Done
Units clean and committed, commits squashed, `npm run check:dev` and `npm run test:e2e` green, end-of-side review clean.
Manual test: save a document as Windows-1252, open it in the browser (it shows), save it (clear refusal, file unchanged), convert it to UTF-8, save again (refused: reload), reload the page, then edit and save (works).

# 3. Questions (for decision-proxy first)

**Q1. Which name signs a comment when the owner's name in `design.json` is unreadable?**
The server reads the owner once at start and writes it in each comment's history. If `design.json` is Latin-1 and the name is "Atsé", "Ats\uFFFD" is saved today.
- **A (recommended)**: use the existing default, `owner`, only when the name itself is damaged. Comments keep working and nothing damaged is written. Drawback: the real name is missing from those entries, with no message.
- **B**: refuse new comments until `design.json` is fixed. Consistent with the other refusals, but it blocks reviewing because of another file, and the server must be restarted after the fix.

With B, unit 1 disappears and the refusal goes into the comment use cases.

**Q2. Should `dezaign check` report these files too?**
After this fix, a Latin-1 `design.json`, `comments.json`, JSON text or document still displays with wrong characters, and is refused only when edited. `check` says nothing about it. CR-80 left JSON texts to this ticket.
- **A (recommended)**: not here; create a ticket for a warning. This ticket stays about damage, and no project's `check` changes just before 0.2.0. Drawback: the problem is discovered at the first edit.
- **B**: add a warning now. Found earlier, but more code, texts and tests in a P1 fix.

# 4. Read
- **Method and docs**: `planner.md`, `plan-guide`, AGENTS.md, ticket DT-72, the DT-97 plan (format). `CONFORMITY-RULES.md` and `ARCHITECTURE.md`: the relevant parts only. `docs/JURISPRUDENCE.md` does not exist yet.
- **Code**: `app/ports.mts`, `app/shared/{files,folders,texts}.mts`; the use cases of comments, documents, diagrams, wireframes, spaces, folders, themes, texts, setup and migrate; parts of deliver and check; the file adapters, both composition files, the document and canvas routes, `error-text.mts`.
- **Tests**: the in-memory fakes, `setup-world.mjs`, parts of `file-ports`, `spaces` and `http-api`.

The repository is unchanged (`git status` clean). The reproduction scripts are in the scratchpad: `C:\Users\Arnold Atsé Dev\AppData\Local\Temp\claude\s\812382848020\scratchpad\repro.mjs` and `C:\Users\Arnold Atsé Dev\AppData\Local\Temp\claude\s\812382848020\scratchpad\repro2.mjs`.
