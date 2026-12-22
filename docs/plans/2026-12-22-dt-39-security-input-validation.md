# DT-39: security, validation of outside values (plan)

## 1. Plan

- **Request**: ticket DT-39 (P1 security, release 0.2.0), https://app.notion.com/p/43e81c63584b817796a4fba457a4c4ee
- **Goal**: what a design folder, a cloned repository or another web site provides can no longer reach Node, files outside the design, or another site. Existing 0.1.x designs should keep working as far as possible.
- **Branch**: `fix/DT-39-security-input-validation`, from `release/0.2.0` (8f8b639).
- **Plan file**: `docs/plans/2026-12-22-dt-39-security-input-validation.md`
- **Size**: one ticket, one PR, back-end only, three units (core, app, details). About 350 source lines plus tests (estimate). It does not need more than one PR. If the decision on links (Q1) is delayed, only that part of U3 (3b) can become a second PR.
- **Requirement IDs**: none, `docs/FEATURES.md` does not exist.

**Threat model.** A design already holds JavaScript that its owner runs in the browser. The fixes therefore target what reaches Node, other files, other sites, or another site reaching the local server. Designs, clones and documents may come from other people through git.

**Status of this plan.** I read the code but built and ran no tests. "New finding" marks what the ticket does not mention. The six questions in section 3 have defaults, and the units below are written with those defaults. The session submits them to `decision-proxy` before U1.

### Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Shapes: allow-list of elements and attributes, replacing the `<script\|\son\w+=` filter (Q3) | A deny-list missed `<rect/onload=…>`, `<a href="javascript:…">` and `foreignObject`. |
| D2 | Markdown: only `http https mailto tel` and relative addresses become links or images. A refused one stays visible as its Markdown text, no longer `href="#"` (Q4) | With `#`, the visual editor saves `#` over the author's address (`toolkit/lib/markdown-dom.js` reads `getAttribute('href')`). As text, the source is written back unchanged, with no front-end change. |
| D3 | One core function builds every page address and refuses another origin | `comments check` and `shoot` share the same defect. |
| D4 | `check` reports unsafe names of `design.json`. The file ports go on refusing them (Q6) | Throwing in `readDesign` would let one bad value stop every screen. |
| D5 | `targetOf` refuses a `..` or `.git` segment (**new finding**) | `delivery.folder: ".git"` makes `deliver` write design files into the clone's `.git` (`config`, `hooks`). git then runs there, so code can run from a `design.json`. |
| D6 | The temporary clone is always removed (Q5) | Deletes code. No message ever told the user where the clone was. |
| D7 | Host guard on every request: `localhost`, `127.0.0.1` or `[::1]`, with the server's port (Q2) | Required by the ticket. |
| D8 | A link leading out of the design or clone is "nothing there" on read and refused on write (Q1) | Reads leak too, through the server and `deliver`. |
| D9 | Atomic replace only when a regular file already exists | Error texts for a missing folder or a folder target stay those of 0.1.x. |

**DT-51 does not belong here.** It covers one-item arrays that pass the identifier patterns, `areaOf('constructor')` and `COLORS` with `in`. From my reading, nothing leaves the design and nothing runs, and the rule is one ticket per PR. Do it right after. `areaOf` is a CR-47 case.

**Flag for DT-30** (next ticket). Its fix makes the style and theme writes work. The `$'`/`$&` expansion of `String.replace` in `core/styles.mts` and `core/themes.mts` (ARCHITECTURE, Known limits) must therefore be fixed with it or before it.

### Units

| Unit | Goal | Main files | Approx. source size | Status |
|---|---|---|---|---|
| U1 core | shapes, Markdown, page address, names, delivery paths | `toolkit/lib/core/{diagram,markdown}.ts`; `toolkit/tools/core/{page-url (new),anchors,shots,comments,check-design,delivery,layout}.mts`; `types/pure-globals.d.ts` | 170 lines | done, reviewed |
| U2 app | clone always removed, names reported by `check` | `toolkit/tools/app/deliver/{errors,use-cases}.mts`, `toolkit/tools/app/check/use-cases.mts` | 20 lines, mostly deletions | done, reviewed |
| U3 details | host guard, links, atomic write, docs | `toolkit/tools/details/http/{wire,server,static}.mts`, `details/fs/{links (new),replace-file (new),design-files,project-files,file-times}.mts`, `details/composition-commands.mts`, docs | 160 lines | done, reviewed |

End-of-side review (2026-12-22, `feature-guardian-lite` and `conformity-guardian`): findings applied, verification to do.

**Contract for the front-end**
- No route, DTO or success answer changes.
- New answer: 403 `Forbidden` for any request whose Host is not local.
- New refusal texts are listed in the guide.
- `renderMarkdown` keeps its signature.

**Loop of each unit**
1. Code, L1 (`npm run check:dev`), then the layer's tests.
2. Leave the changes uncommitted. Run `git add -N .`; the guardians read `git diff HEAD`.
3. Round 1: `clean-architecture-guardian-lite`, `conformity-guardian` without its feature lens, `reliability-guardian`, `test-guardian`. Then verification rounds until no Blocking or To fix is open.
4. Real tests of the layer and its dependents, then the unit's single commit. No WIP commit.

**End of the side**
1. Squash, then `npm run test:e2e`.
2. End-of-side review: `feature-guardian-lite`, and `conformity-guardian` with its feature and technical architecture lenses.
3. Docs, then the PR into `release/0.2.0`. No Claude co-author or "Generated with" line (AGENTS section 5). Approval steps stay as AGENTS section 3 defines them.

## 2. Implementation guide

### U1, core

**1a. `parseShape(id, svgText)` in `toolkit/lib/core/diagram.ts`**
- After taking `inner` and removing `<title>`, remove XML comments (`<!--…-->`), then trim. Validate the result and return **that same string**.
- The whole string must be a sequence of three things: text without `<`; `</name>`; `<name attr="value" …>` or `/>`, with quoted values and whitespace before each attribute. Anything else is refused: `<!`, `<?`, unquoted values, `<rect/onload=…>`.
- Use a hand-written loop with a sticky regex per token, not one nested regex, to avoid catastrophic backtracking.
- Allowed elements (frozen list, compared in lower case): `g path rect circle ellipse line polyline polygon text tspan title desc defs linearGradient radialGradient stop clipPath mask pattern symbol use`. Refusing `svg` also stops a `</svg>` breakout.
- Allowed attributes:
  - general: `id class style transform role xml:space data-* aria-*`
  - geometry: `x y x1 y1 x2 y2 dx dy cx cy r rx ry fx fy d points width height viewBox preserveAspectRatio pathLength offset rotate textLength lengthAdjust`
  - paint: `fill* stroke* opacity color display visibility vector-effect paint-order stop-color stop-opacity clip-path clip-rule mask`
  - text: `font-* text-anchor dominant-baseline alignment-baseline baseline-shift letter-spacing word-spacing text-decoration`
  - units: `gradientUnits gradientTransform spreadMethod patternUnits patternContentUnits patternTransform clipPathUnits maskUnits maskContentUnits`
  - `href` and `xlink:href`
- Values:
  - `href` and `xlink:href` must start with `#`.
  - Except in `data-*` and `aria-*`, a value holds no `&` and no `\` (they hide a `url(`), and no `url( src( image( image-set( cross-fade(` unless the argument starts with `#`.
- Errors are plain `Error`, as the file does today. Keep `<id>.svg: no script in a shape` for `script`, `on*` and `javascript:`. Everything else gives `<id>.svg: not allowed in a shape: <what>`.

**1b. `toolkit/lib/core/markdown.ts`**
- In `renderMarkdown`, remove `[\u0000-\u0008\u000b\u000c\u000e-\u001f]` from the input. This closes the U+0001 bypass. It also fixes a document holding NUL, which shows `undefined` today.
- Replace `safeUrl` with `isAllowedUrl(url)`: no scheme (`/^([a-z][a-z0-9+.-]*):/i`), or a scheme in the frozen list `http https mailto tel`.
- In both replacers, test the address after the embed case. If refused, return `![alt]` or `[label]` followed by a placeholder that holds the rest of the match (`(url "title")`, already escaped). The placeholder keeps the later bold and italic replacements out of the address.
- The rest may itself contain a code placeholder, so the final restore must be recursive. Each entry only refers to earlier ones, so it terminates.
- Do **not** use `data-md`: `markdown-dom.js` treats any element with it as a block, so an inline link would split its paragraph.

**1c. New `toolkit/tools/core/page-url.mts`**
- `pageUrl(origin: string, path: string): URL` builds the address. It throws `pageOutsideError(path)` when the address cannot be parsed or its `origin` differs.
- Code `page-outside`, params `{ path }`, message `Not a page of this design: <path>`.
- Add `readonly origin: string` to `URL` in `types/pure-globals.d.ts`, otherwise `tsconfig.pure.json` fails.
- `anchorPageUrl` and `shotUrl` use it. `shotUrl` leaves the origin when a space or path starts with `/` or `\`.
- `checkCommentPage` in `core/comments.mts` also refuses such a page, with its existing code and message (`comment-page`, `A comment needs the page path`). Use a fixed dummy origin there.

**1d. `unsafeNameErrors(config): string[]` in `toolkit/tools/core/check-design.mts`**
- Covers page and component ids, languages, theme ids and viewport names. String values only.
- Unsafe: `!isPortPath(cleanSegments(value))`, or a control character.
- Text: `design.json: "<value>" is not a name that can be used in a path (<what>)`.
- `./zz`, `a//b`, missing ids and number ids stay as pinned today. Space ids already have `checkSpaceId`.

**1e. Delivery**
- `isGitFolder(segment)` in `core/layout.mts`: case-insensitive `.git` or `git~1`, also when followed by dots, spaces or `:…`. `.github` and `.gitignore` are accepted.
- `targetOf` in `core/delivery.mts` checks `path`, `folder` and the design folder. On a `..` or git segment it throws the new `deliveryPathUnsafeError(part, path)`, code `delivery-path-unsafe`.

**Tests: `npm run test:core`, then `test:from-core`**
- `lib-diagram`:
  - every bypass above is refused;
  - each allowed element is accepted;
  - all 15 files of `toolkit/shapes/` parse with an unchanged `inner`;
  - the existing `<script/>` test stays green.
- `lib-markdown`:
  - U+0001 before `javascript:`, mixed case, `data:`, `vbscript:`;
  - a refused link with `__a__`, with inline code, and around an image;
  - http, mailto, tel, relative, `#x`, `?x`;
  - the pinned `DOCUMENT` result changes on purpose if its `javascript` link gave `#`.
- New `page-url` test, plus `anchors`, `shots` and `comments`: `//h/x`, `/\h/x`, `/<tab>/h/x`, `//`, `///h`. Normal pages and `/a//b` are unchanged.
- `check-design` and `delivery`: `..`, `.git`, `.GIT/hooks`, `git~1`, `.git.`, `.github` accepted.

### U2, app
- Delete `KEEPS_CLONE` (`errors.mts`) and `keepsClone` (`use-cases.mts`). The cleanup of `inClones` becomes `() => work.remove()`. Fix the header comments and unused imports.
- `CheckDesignUseCase.#configurationChecks` pushes `unsafeNameErrors(run.config)`.
- **Tests: `npm run test:app`, then `test:from-app`**
  - `deliver.test.mjs` l.410 and l.629-668: the six scenarios stay, now expecting `removed: [true]`.
  - In the "cannot be removed" test, the kept-clone case becomes an `AggregateError` whose first error is the refusal.
  - `tests/app/helpers/check-scenarios.mjs` l.340 gains errors for `../home` and `../fr`, not for `a//b`.
  - `comments check` with a stored `//host/x`, and `shoot` with a space `/host`, stop with `page-outside` and open no page.

### U3, details

**3a. Host guard**
- `isLocalHost(request)` in `http/wire.mts`: Host is one of the three names, case-insensitive, with `request.socket.localPort`. No port is accepted only when the port is 80. A missing Host is refused.
- Called first in `listen` (`http/server.mts`), so it covers reads, writes, static files and the preview server. Otherwise `send(response, 403, 'Forbidden')`. `sameOrigin` stays as it is.

**3b. Links: new `details/fs/links.mts`**
- `realPathOf(path): Promise<string | null>`: `realpath`, or for a path that does not exist, its nearest existing ancestor plus the rest. Null for a broken link (`lstat` finds it, `realpath` does not).
- `leadsOutside(root, path): Promise<boolean>`: compares with `relative()`, not `startsWith`. The root is resolved too, so a linked design folder, npm link, pnpm and the macOS temp folder keep working.
- In `FsDesignFiles` and `FsProjectFiles`:

| Methods | When the link leads outside |
|---|---|
| `read`, `readBytes`, `kind`, `list`, `FsFileTimes.modifiedAt` | same answer as nothing there (`null` or `[]`) |
| `write`, `writeBytes`, `makeFolder` | `Path not allowed: <path>`; a broken link is refused too |
| `removeFile`, `removeFolder`, `move` | act on the link itself, so only the parent folder is checked; skip the check for `''` |

- Writes also refuse a real path with an `isGitFolder` segment below the root. A link committed in the developers' repository could otherwise point to the clone's `.git`.
- Constructor option `{ followLinks: true }`, passed only to `project` in the setup part of `composition-commands.mts` (l.85). `init`, `adopt` and `skills` work on the user's own repository.
- `http/static.mts`: a file whose real path is outside **all** the bases is a 404. Checking against all bases allows a link from `ui/` to elsewhere in the design, and the signature does not change. Check the resolved `index.html` too.

**3c. Atomic write: new `details/fs/replace-file.mts`**
- `replaceFile(path, text)` is used by `FsDesignFiles.write`.
- Use the direct `writeFile` of 0.1.x when the target is missing, is not a regular file, has `nlink > 1`, or is not writable (`access` with `W_OK`). A read-only file then still fails with its usual error.
- Otherwise write `.<name>.<uuid>.tmp` in the folder of the real target, give it the target's mode, and `rename` it over the real target.
- On `EPERM`, `EBUSY` or `EACCES`, retry a few times over about 200 ms, then fall back to the direct write. Always remove the temporary file. Other errors such as `ENOSPC` are thrown and leave the original intact.
- No `fsync`. Lost updates between two simultaneous writes remain ("No locking").

**Tests: `npm run test:details`, then `npm run test:e2e`**
- `http.test.mjs`:
  - refused: a foreign name, a wrong port, no Host. Accepted: the three names.
  - l.220 must send the real host instead of `Host: x`.
  - static: a link leading outside is 404; a link inside is served.
- `file-ports.test.mjs`:
  - each path method with a junction to an outside folder whose target file exists (CR-26, CR-27);
  - a broken link on write, a linked root, a link to `.git`, `followLinks`;
  - existing junction and broken-link tests stay green.
- Replace: content and mode kept, no `.tmp` left, a failed rename falls back, a read-only file is refused, a link inside stays a link. Writing over a folder still gives `EISDIR` and into a missing folder `ENOENT`.
- `tests/e2e/http-api.test.mjs` l.284: Host and Origin `evil.test` becomes 403.
- `tests/e2e/deliver.test.mjs` l.189-190: no clone left (`[]`).
- Add the new files to `tests/coverage-scope.json`, then `npm run coverage`.

**Docs, in U3**
- `docs/ARCHITECTURE.md`: HTTP section and the Known limits on the guard, lexical paths, the clone, comment pages, shoot names and links.
- The D6 note of ADR-0001, and the port comments of `app/ports.mts`.
- `.agents/skills/design-toolkit/references/structure.md`, "A shape": allowed elements. This is a shipped file, so say it in the PR.
- Added by the U1 review (shipped skill files: say so in the PR; copy the conventions skill to Notion):
  - `docs/ARCHITECTURE.md`, "Layers", "back-end core" and "shared core" rows, and the same rows of the skill `dezaign-toolkit-conventions`: `page-url`, `shape-content`.
  - `docs/ARCHITECTURE.md`, Known limits: `check` reports unsafe names (after U2 wires it); a delivery `folder` or path with `..` or `.git` is refused (`delivery-path-unsafe`); the Markdown link and image patterns are quadratic on `![` or `[a](` repeated.
  - `structure.md`, "A shape": inside a shape only `data-name` and `aria-*` (no other `data-*`), properly nested tags, text only in `<desc>` and `<title>`, no `<use>` in an element with an id, no chain of masks, clips or patterns.
  - `structure.md`, "Documents": only `http`, `https`, `mailto`, `tel` and relative addresses become links or images; the characters a `dezaign:` query may hold.
  - `.agents/skills/design-toolkit/SKILL.md`, `delivery`: `folder` and `paths` take neither `..` nor `.git`.

### What existing designs could stop doing (for the PR, "Breaking changes")

| Fix | May stop working |
|---|---|
| Shapes | project shapes with `<style>`, `<image>`, links, animations or drawing-tool attributes; `data-*` attributes other than `data-name`; tags not closed or badly nested; elements inside `<desc>` or `<title>`; an attribute value with `&` or `\` (`font-family="&quot;Segoe UI&quot;"`: write `font-family="'Segoe UI'"`) or with a `url(` other than `url(#…)`; a `<use>` in an element with an id; a `mask` or `clip-path` inside a `<mask>` or `<clipPath>` (or `url(` in a `style` there), any `url(` inside a `<pattern>`. The shape is left out and `check` names the reason. I found no project shape in `content/` or `design/`. |
| Links | `vscode:`, `figma:`, `file:`, `ftp:` addresses show as text; a `dezaign:` query with a character not listed is no embed; a code span in an address, a title or an alt stays as written |
| Host | port forwarding to another port, tunnels, proxies, hosts-file aliases, `*.localhost` |
| Symbolic links | files or folders of a design linked from outside it, `comments.json` included (`ui/` too, for the server). `deliver` says `No such file` for such a file, and for a file of the developers' copy that is a link leading outside their repository (both `deliver` and `pull`). |
| Document titles | a title made only of spaces gives the file name |
| Unreadable entries | a broken link (after U3 also a link leading outside) is no longer listed among the documents and the changes, and the links of such a document are not made again; `check` warns instead of stopping |
| Delivery | a folder or path containing `..` or `.git`; `deliver` and `pull` stop (`delivery-part-unreachable`) when a part's folder, or one above it, is in the developers' repository a file, a broken link or a link leading outside, also named in another letter case; the `.git` of a nested repository (a submodule's `.git` file included) and files named like the temporary file of a write are no longer sent |
| Folders | renaming a wireframes or diagrams folder that holds a name with a backslash (Linux, macOS), or a path too long, is refused (`folder-unreadable-name`) |
| Paths | more than 4096 characters is refused |
| Atomic write | a replaced file keeps its mode, not its owner, access lists or extended attributes |
| `check` output | control characters in its messages are written as `\uXXXX` |
| Names | `check` now reports `..` or a backslash in names the ports already refuse |
| Pages, clone | nothing legitimate that I know of |

### Problems to expect

| Problem | Solution | Check |
|---|---|---|
| Windows refuses `rename` while an editor or antivirus holds the file | retries, then direct write | test with an injected failing rename |
| `realpath` can fail on unusual drives (some RAM disks) | let the error through and note it as a known limit | not testable here |
| Two `realpath` calls per operation | no cache in this ticket | compare `npm run check` time before and after |
| A link can change between check and use | accepted: it needs local write access | documented |

### Attention points per guardian
- **Clean architecture**: no `node:` in core; `isGitFolder` lives in core and is reused by details.
- **Conformity**: frozen lists (CR-09), one factory per code (CR-07), output extensions in imports (CR-40), no needless `as` or `!` (CR-49).
- **Reliability**: regex cost in `parseShape`; the temporary file removed on every path; no path method forgotten.
- **Test**: each bypass has a test that fails on the old code; the changed characterization tests are listed in the PR.

### Out of scope, to record as discoveries
- DT-51, DT-30, and the Markdown recursion depth.
- `.delivery/<part>.json` keeps the repository address as written, credential included.
- A `deliver` killed by Ctrl-C may still leave its clone.
- Front-end screens show `comment.page` links from a hand-written `comments.json` (DT-19b).
- `Origin: null` answers 500.
- Bold and italic replacement also alters accepted addresses that contain `__`.

### Done when
Every item of the ticket has a test that proves it, L1 and e2e are green, no Blocking or To fix is open, the docs are updated and the discoveries are in the Kanban.

## 3. Questions for Arnold (to `decision-proxy` first)

**Q1. Links that lead out of the design.** A design folder can contain a symbolic link to a folder elsewhere on the machine. Today the toolkit reads and writes through it, so a design received from someone else can expose or change other files.
- A. Refuse reading and writing. Closes the hole; a design that links shared assets from outside stops showing them.
- B. Refuse writing, and everything in the delivery's clone. Keeps shared assets; private files can still be read and served.
- **Recommended: A.**

**Q2. Addresses the local server accepts.** A malicious site can point its own name at your machine and read the design through the browser.
- A. Accept only `localhost`, `127.0.0.1` and `[::1]` with the server's exact port. This is what the ticket asks; forwarding to a different port stops working.
- B. Check the name only. Also stops the attack and allows port forwarding, but is looser than the ticket.
- **Recommended: A.**

**Q3. What a diagram shape may contain.** Shapes are SVG files inserted into the page, and the current filter can be bypassed.
- A. Drawing elements only, without `<style>` or `<image>`. Simple and safe; some Inkscape or Illustrator exports need cleaning.
- B. Also allow `<style>` and `<image>`. More exports pass, but styles can affect the whole page and images can call other sites.
- **Recommended: A.**

**Q4. Links in documents.** Some disguised `javascript:` links get through today.
- A. Allow web, email, phone and relative links, and show the others as text. No loss of content; `vscode:` or `figma:` links are no longer clickable.
- B. Block only the known dangerous kinds. More links work, but a forgotten kind gets through.
- **Recommended: A.**

**Q5. The temporary copy left by a refused delivery.** It can contain a repository address with a password, and the user is never told where it is.
- A. Always delete it. Simplest; nothing is left to inspect after a failure.
- B. Keep it with the password removed. Useful for debugging, but more code and files that pile up.
- **Recommended: A.**

**Q6. Dangerous names in `design.json`.** Names containing `..` are already blocked when a file is accessed.
- A. List them in `check` and keep that block. One bad name does not stop the other screens.
- B. Refuse to open the design. Stricter, but one mistake stops everything.
- **Recommended: A.**

## 4. Read
- **Instructions**: `.dev-agents/agents/planner.md`, the `plan-guide` skill, `AGENTS.md`, the `dezaign-toolkit-conventions` skill.
- **Notion**: DT-39, DT-30, DT-51, DT-54, DT-40.
- **Docs**: `docs/ARCHITECTURE.md`, `docs/CONFORMITY-RULES.md`, `docs/adr/0001`, the DT-19 and DT-42 plans, `structure.md` of the shipped skill.
- **Sources**:
  - `toolkit/lib/core/{diagram,markdown}.ts`, `toolkit/lib/markdown-dom.js`; parts of `documents-panel.js` and `architecture.js`
  - the `tools/core`, `tools/app` and `tools/details` files named above
- **Tests**: the files named above, partly through targeted searches.
- **Missing**: `docs/JURISPRUDENCE.md` and `docs/FEATURES.md` do not exist.
- **Repository state**: `git status --short` was empty at the start and at the end. I changed nothing in the repository or in Notion.

## Amendments (decision proxy, 2026-12-22: Q1 to Q6 decided, option A each time)

- **A1 (Q1, U2).** `check` gives one **warning** per entry that is listed but cannot be reached (a link leading outside, or a broken link), naming the path and the fix (copy the file into the design). Verify that `list` plus `kind === null` detects it without a port change. No opt-out setting. Links inside the design and a linked design folder keep working.
- **A2 (Q2, U3).** The new 403 says what to do: open `http://localhost:<port>/`. The same-origin 403 keeps its text.
- **A3 (Q4, U3 end).** Try once in the browser: a document with a refused link, saved in the visual editor, keeps its source unchanged.
- **A4 (Q6, U1/U2).** Unsafe names are `check` errors. Include the scenario names of `screens.json` if `check` already reads that file; otherwise the port refusal is enough, documented in ARCHITECTURE.
- **A5 (scope).** One back-end PR, three units. DT-51 keeps the one-item arrays, `areaOf` and the Markdown recursion; DT-30 keeps the style and theme writes and the `String.replace` expansion. The other discoveries become Kanban tickets, including the credential kept in `.delivery/<part>.json`.

## Discoveries

### U1 (core)

Fixed in U1, beyond the guide (first pass and review round 1):

- Shapes: `<` refused in a quoted value; `src(`, `image(`, `image-set(`, `cross-fade(` refused even with a `#` argument.
- Shapes: end tags must match, and `<desc>` / `<title>` hold text only. Their content is read as HTML, where `<title/>` swallows the closing tags that follow, so a `<use>` could end up inside an element with an id in the page and not for the check.
- Markdown (XSS in 0.1.x): a link or image built over another one added attributes; a code span in an embed query reached `data-embed`. An attribute now holds the escaped Markdown source, never a tag, and an embed query is made of listed characters.
- Markdown: the tag of a link is kept aside, so bold or italic no longer changes an accepted address (was listed out of scope). A code span in an address, title or alt stays written as in the source.
- Markdown: a refused image is kept aside whole, so a link around it still works.
- Delivery: paths are also split on `\`.

Not fixed, to consider (Kanban):

- **Front-end**: `toolkit/lib/documents-panel.js` writes `editorOf(embed)` into `href="..."` without escaping (the two lines that build the embed links).
- `parseShape` returns `viewBox` with only a four-part count: no breakout, but the saved `.svg` can be invalid.
- Shapes: `style` can still lay a shape over the page (`position: fixed`).
- Shapes and Markdown refusals are plain `Error`s without a code (keyed answers, 0.2.0 debt).
- Markdown link and image patterns are quadratic on `![` or `[a](` repeated (as in 0.1.x); forbidding `[` in a label would change what renders.
- The Markdown table separator pattern is quadratic on a long run of spaces (2.9 s for 100,000, as in 0.1.x).
- A4: `check` does not read the scenario names of `screens.json`; the port refusal stays the only guard (document in U3).

- Round 3 (decision proxy, option B): only the `xlink` declaration is fixed here. A shape accepted as in 0.1.x can still make a diagram's saved `.svg` unreadable (bare `&`, repeated attribute, end tag in another case, characters XML forbids, `viewBox`, `XLINK:HREF`): ticket https://app.notion.com/p/43e81c63584b818e9377f676ee0ec388

### U2 (app)

Done beyond the guide (A1, and what it needs):

- `check` gives one warning per listed entry that cannot be reached, among `design.json`, `comments.json`, `ui/`, `architecture/` and `documents/` (`unreachablePaths`, `check/reads.mts`; text in `core/check-upkeep.mts`). `list` plus `kind === null` is enough: no port change.
- So that the check reaches its report, and after the guardians' round 1: a list of files to be read keeps only what is a file (`filesAmong`, `app/shared/files.mts`: `filesWith`, documents, changes, uses of a text key, `#filesOfKind`). A real folder named like a change still stops, as before. `deliver` still stops.
- A required file hidden by a link (decision D1, proxy, 2026-12-22: option A): `check` reports the links and one `No such file` per hidden file, exit 1 (`blockedFileErrors`, `core/check-upkeep.mts`). A required file that is simply absent stops as before.
- A NUL character in a name of `design.json` no longer stops `check` (`isReadablePath`); the report escapes control characters.
- A wireframe, a diagram or a shape that cannot be read keeps its error besides the warning.
- The e2e test of the clone left after a refusal is changed here (`tests/e2e/deliver.test.mjs`), and the Known limit of ARCHITECTURE that named `KEEPS_CLONE`.

- A rename of a wireframes or diagrams folder is refused when the folder holds a name with a backslash (`folder-unreadable-name`, CR-61). The other removals that follow a list in `app/` were read: deleting a folder or a space counts every file (`countFiles`), `adopt`, `migrate`, `shoot` and the delivery take unfiltered lists and stop on such a name.

To consider (Kanban, Debt):

- `foldersUnder` (the folder operations) still stops with `Path not allowed` on a folder whose name holds a backslash (Linux and macOS).

To do in U3:

- Once `kind` answers null for a link leading outside: check the warnings and D1 with real links, and run the link cases of the fake (`tests/app/helpers/linked-design-files.mjs`) in the contract suite of the adapters.
- `details/fs/temp-folders.mts`: remove the clone with `maxRetries: 10, retryDelay: 100` (an antivirus may hold a file of it), with a test on a folder that is not empty.
- A link that loops (`ELOOP`) is a broken link for `realPathOf`, `kind`, `read`, `readBytes` and `modifiedAt` (null on read, refused on write), with a test on every method; decide `EACCES` / `EPERM` of an unreadable outside target, whose message would show a path outside the design.

### U3 (details)

Done beyond the guide or differently:

- `links.mts` exposes `realPathOf`, `segmentsBetween`, `leadsOutside` and `mayReach` (the git folder rule in one place, for reading and writing).
- `EACCES` / `EPERM` on the way: resolved through the folder above; a link that cannot be followed is nothing there (null on read, refused on write), so its target is never named. No test makes a real refused access.
- The direct write is also used when the temporary file cannot be made (a folder that cannot be written to, a file system without modes).
- A3 tried in Chrome on a copy of the example design: refused links typed around and saved in the visual editor are kept byte for byte.
- Cost of following links: `dezaign check` on the example design, median of 9 runs, about 95 ms without and 137 ms with.

To consider (Kanban):

- Node 26 on Windows fails to make a new folder through a junction (`EEXIST` / `ENOENT`, seen on the system drive, not on another one), as in 0.1.x; making it at the real path would avoid it.
- A design whose folder is the repository root serves `/.git/config` (as in 0.1.x).
- `removeFolder('.git')` named directly is not refused (only its parent folder is checked); no caller builds such a path from outside values.
- A replaced file takes the current user as owner and loses its access lists and extended attributes; a killed write can leave a `.tmp`.

Review round 1 of U3 (all findings applied). Beyond the guide of U3:

- Each repository of a delivery is cloned in a temporary folder of its own (changes `app/deliver`, committed in U2); git's folder is nothing there to read; a delivery leaves out git's folder of a nested repository and the temporary file of a killed write (`core/delivery.mts`), and a folder that holds only git's folder is not empty.
- A port path is at most 4096 characters (`core/layout.mts`).

To consider (Kanban), not fixed here:

- A Windows link to a network share (UNC) is followed by `realpath` or `stat` before it is refused, which may open a connection with the Windows identity (not tried).
- `writeBytes` is not atomic: an interrupted `deliver pull` can leave a file of the design cut short.
- `removeFolder('.git')` named directly is accepted; a design at the root of a repository serves `/.git/config`.
- A delivery through a link that stays inside the developers' clone writes where the link leads, outside the folder delivered.
- `scripts/dev/build.mjs` and `tests/details/process-runner.test.mjs` use `rmSync` with `maxRetries`, which also multiplies per level.
- Renaming a wireframes or diagrams folder that holds a nested git repository deletes its `.git` with the old folder, as 0.1.x did (`app/folders`, `#moveCanvases`; near CR-61).
- The question of a `pull` says that files differ, never that files will be removed, and `--yes` passes it; a folder the developers do not have empties the part here (0.1.x): a ticket.
