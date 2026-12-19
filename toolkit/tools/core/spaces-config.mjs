// Pure rules of the spaces of the UI design as design.json keeps them (lib/core/spaces.js says what a space is): making,
// changing, renaming and deleting a space, moving a page or a component into another, the lines that register a component, the
// texts that follow a moved page, the spec page of a space. Functions that take the design change it in place, as 0.1.x did.
// No I/O (spaces-store.mjs reads and writes the files).
import { DesignError } from './errors.mjs';
import { chainOf, dirOf, spaceOf } from '../../lib/core/spaces.js';

export const PLATFORMS = ['web', 'mobile', 'desktop'];

/** Whether a path is the space or under it. */
export const inside = (path, space) => path === space || path.startsWith(`${space}/`);
/** Whether the id is the shared space or a space listed in the design. */
export const knownSpace = (design, id) => id === '' || (design.spaces ?? []).some((space) => space.id === id);

/** The title of a space: the one given (60 characters), else made from the last part of its id. */
export function cleanTitle(title, id) {
  return String(title ?? '').trim().slice(0, 60) || id.split('/').pop().replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

/** An error unless the platform is one of the platforms. */
export function checkPlatform(platform) {
  if (!PLATFORMS.includes(platform)) throw new DesignError('space-platform', `A platform is ${PLATFORMS.join(', ')}`, { platform });
}

/** An error when the space is already declared. */
export function checkNewSpace(design, space) {
  if (knownSpace(design, space)) throw new DesignError('space-exists', `The space ${space} already exists`, { space });
}

/** An error when the folder of a new space already holds a design. */
export function holdsDesign(space) {
  return new DesignError('space-holds-design', `content/ui/${space}/ already holds a design: declare it in design.json instead`, { space });
}

/** Adds the space, with the spaces above it that are missing, sorted. */
export function addSpace(design, space, title, platform) {
  design.spaces ??= [];
  for (const level of chainOf(space).slice(1, -1)) if (!knownSpace(design, level)) design.spaces.push({ id: level, title: cleanTitle('', level) });
  design.spaces.push({ id: space, title: cleanTitle(title, space), ...(platform ? { platform } : {}) });
  design.spaces.sort((a, b) => a.id.localeCompare(b.id));
}

/** Changes the title or the platform of a listed space (an empty platform removes it); returns the space. */
export function changeSpace(design, id, { title, platform }) {
  const space = (design.spaces ?? []).find((item) => item.id === id);
  if (!space) throw new DesignError('space-unknown', `No space ${id}`, { space: id });
  if (title !== undefined) space.title = cleanTitle(title, id);
  if (platform !== undefined) {
    if (platform) checkPlatform(platform);
    if (platform) space.platform = platform;
    else delete space.platform;
  }
  return space;
}

/** The checks before a rename: not into itself, the source is known, the target is free in the design. */
export function checkRename(design, source, target) {
  if (inside(target, source)) throw new DesignError('space-into-itself', `A space cannot go into itself: ${source} → ${target}`, { source, target });
  if (!knownSpace(design, source)) throw new DesignError('space-unknown', `No space ${source}`, { space: source });
}
export const targetTaken = (target) => new DesignError('space-exists', `The space ${target} already exists`, { space: target });

/** The new id of a space or reference once `source` becomes `target`. */
export const movedSpace = (space, source, target) => (inside(space, source) ? target + space.slice(source.length) : space);

/** Renames a space and everything under it in the design: the spaces, the spaces above the target, the pages and components. */
export function renameInDesign(design, source, target) {
  for (const space of design.spaces) space.id = movedSpace(space.id, source, target);
  for (const level of chainOf(target).slice(1, -1)) if (!knownSpace(design, level)) design.spaces.push({ id: level, title: cleanTitle('', level) });
  design.spaces.sort((a, b) => a.id.localeCompare(b.id));
  for (const entry of [...design.pages, ...design.components]) if (entry.space && inside(entry.space, source)) entry.space = movedSpace(entry.space, source, target);
}

/** The checks before a delete: known, no child space, no page or component. */
export function checkDelete(design, space) {
  if (!knownSpace(design, space)) throw new DesignError('space-unknown', `No space ${space}`, { space });
  const children = design.spaces.filter((item) => item.id.startsWith(`${space}/`));
  if (children.length) throw new DesignError('space-has-spaces', `The space ${space} holds other spaces: ${children.map((item) => item.id).join(', ')}`, { space });
  const entries = [...design.pages, ...design.components].filter((entry) => spaceOf(entry) === space);
  if (entries.length) throw new DesignError('space-not-empty', `The space ${space} is not empty: ${entries.map((entry) => entry.id).join(', ')}`, { space });
}
export const holdsFiles = (space, count) => new DesignError('space-has-files', `content/ui/${space}/ still holds ${count} file(s) (tokens, styles, texts or spec): move or delete them first`, { space, count });

/** The listed space that gets a spec, or an error. */
export function specSpace(design, space) {
  const entry = (design.spaces ?? []).find((item) => item.id === space);
  if (!entry) throw new DesignError('space-unknown', `No space ${space}`, { space });
  return entry;
}
export const specExists = (space) => new DesignError('space-spec-exists', `The space ${space} already has its spec`, { space });

/** The spec page of a space: the generated parts of the shared spec (its tokens and its components), and room for its own rules. */
export function specPage(space, entryTitle) {
  const title = String(entryTitle).replace(/[<>&"]/g, '');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Design specification: ${title}</title>
    <link rel="stylesheet" href="/tokens/tokens.css" />
    <link rel="stylesheet" href="/styles/base.css" />
    <link rel="stylesheet" href="/spec/spec.css" />
    <script type="module" src="/lib/runtime.js"></script>
    <script type="module" src="/spec/spec.js"></script>
  </head>
  <body data-states="default">
    <!--
      The specification of the space ${space}: what it adds to the shared specification (/spec/) or gives another value.
      Generated parts: its tokens (the shared ones with this space's values) and its own components.
      Hand-written parts: the rules of this space only (its layout, its patterns). Keep them true.
    -->
    <main class="spec">
      <header class="spec__header">
        <h1>Design specification: ${title}</h1>
        <p class="spec__lead">What the space <code>${space}</code> adds to the <a href="/spec/">shared specification</a>. Values are tokens: implement the token, never the raw value.</p>
      </header>

      <!-- [spec.colors] generated from the tokens, with this space's values -->
      <section id="colors" class="spec__section">
        <h2>Colors</h2>
        <div class="spec__grid" data-token-group="Colors" data-preview="color"></div>
      </section>

      <!-- [spec.components] generated: the components of this space -->
      <section id="components" class="spec__section">
        <h2>Components of this space</h2>
        <div data-components></div>
      </section>

      <!-- [spec.rules] hand-written: the rules of this space -->
      <section id="rules" class="spec__section">
        <h2>Rules of this space</h2>
        <p>None yet.</p>
      </section>
    </main>
  </body>
</html>
`;
}
/** The screens file of the spec page of a space. */
export const SPEC_SCREENS = '[{ "name": "spec", "viewports": ["desktop"] }]\n';

// -- moving a page or a component into another space
const IMPORT_LINE = (id) => new RegExp(`^import '\\./${id}/${id}\\.js';\\r?\\n?`, 'm');
const STYLE_LINE = (dir, id) => new RegExp(`^@import url\\('/${dir.replace(/[/]/g, '\\/')}components/${id}/${id}\\.css'\\);\\r?\\n?`, 'm');

/** The scripts (index.js) and styles (components.css) of a space without the lines of a component. */
export const withoutComponent = (scripts, styles, space, id) => [scripts.replace(IMPORT_LINE(id), ''), styles.replace(STYLE_LINE(dirOf(space), id), '')];
/** The starting texts of the registry files of a space. */
export const startScripts = (space) => `// Registers every component of this space (${space || 'shared'}). A new component adds its import here and its stylesheet in components.css.\n`;
export const startStyles = (space) => `/* Every component stylesheet of this space (${space || 'shared'}). A new component adds its line here and its import in index.js. */\n`;
/** The scripts and styles of a space with the lines of a component added when missing. */
export function withComponent(scripts, styles, space, id) {
  const end = (text) => (text.endsWith('\n') ? text : `${text}\n`);
  return [
    IMPORT_LINE(id).test(scripts) ? scripts : `${end(scripts)}import './${id}/${id}.js';\n`,
    STYLE_LINE(dirOf(space), id).test(styles) ? styles : `${end(styles)}@import url('/${dirOf(space)}components/${id}/${id}.css');\n`,
  ];
}

/**
 * Which texts of a moved page or component go with it. They are the keys that start with its id, in every language; a key the
 * new space already has (in any language) keeps its value there and the old one stays where it was.
 * @returns {{ free: string[], kept: string[] }}
 */
export function planTextMove(id, sources, targets, languages) {
  const mine = [...new Set(languages.flatMap((lang) => Object.keys(sources[lang]).filter((key) => key.startsWith(`${id}.`))))];
  const free = mine.filter((key) => !languages.some((lang) => targets[lang][key] !== undefined));
  return { free, kept: mine.filter((key) => !free.includes(key)) };
}
/** A dictionary with its keys in alphabetical order. */
export const sortedKeys = (value) => Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));

/** The checks before a move and the entry that moves; the target is '' for the shared space. */
export function checkMove(design, { kind, id, from, target }) {
  if (!['pages', 'components'].includes(kind)) throw new DesignError('move-kind', 'Only a page or a component moves into another space', { kind });
  if (!knownSpace(design, target)) throw new DesignError('space-unknown', `No space ${target}`, { space: target });
  const entry = design[kind].find((item) => item.id === id && spaceOf(item) === from);
  if (!entry) throw new DesignError('move-missing', `No ${kind.slice(0, -1)} ${id} in ${from || 'the shared space'}`, { kind, id, from });
  return entry;
}
/** An error when moving a page where a page of that id already is. */
export function checkPageFree(design, id, target) {
  if (design.pages.some((page) => page.id === id && spaceOf(page) === target)) throw new DesignError('move-exists', `The space ${target || 'shared'} already has a page ${id}`, { id, space: target });
}
export const moveTaken = (target, kind, id) => new DesignError('move-taken', `content/ui/${dirOf(target)}${kind}/${id} already exists`, { target, kind, id });

/** The entry in its new space (the folder of a page is a folder of its space: it starts again at the root of the new one). */
export function placeEntry(entry, target) {
  if (target) entry.space = target;
  else delete entry.space;
  delete entry.folder;
}

/** The comments with their page path rewritten; whether any changed. */
export function rewriteCommentPages(comments, rewritePath) {
  let changed = false;
  for (const comment of comments.comments ?? []) {
    const next = rewritePath(comment.page);
    if (next !== comment.page) {
      comment.page = next;
      changed = true;
    }
  }
  return changed;
}
