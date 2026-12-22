// The layout of the design folder as pure knowledge: the names of its areas and files, written once (CR-18). Paths are relative to
// the base each object names and written with `/`. No I/O (the adapters resolve them, the use cases and the check read them from here).

const UI = 'ui';
const ARCHITECTURE = 'architecture';
const SCREENSHOTS = 'screenshots';
const TOKENS = 'tokens';

/** The names inside the UI design (`ui/`): paths relative to `ui/`. */
export const UI_LAYOUT = Object.freeze({
  pages: 'pages',
  components: 'components',
  spec: 'spec',
  styles: 'styles',
  /** The base theme (inside `tokens/` of the shared space or of a space), and the other themes. */
  tokensFile: `${TOKENS}/tokens.css`,
  themes: `${TOKENS}/themes`,
  i18n: 'i18n',
  /** The UI screenshots (not committed). */
  screenshots: SCREENSHOTS,
  /** The wireframes of the owner. */
  wireframes: 'wireframes',
  /** The journal: the changes (`changes/DC-*.md`, their template) and the decisions (`DECISIONS.md`). */
  changes: 'changes',
  changeTemplate: '_TEMPLATE.md',
  decisionsFile: 'DECISIONS.md',
  /** The scenarios of a page, a component or a spec (`screens.json`), and the page of a spec or a page folder (`index.html`). */
  screensFile: 'screens.json',
  indexPage: 'index.html',
  /** The registry of a space's components: the scripts that import them and the stylesheet that imports theirs. */
  componentsIndex: 'index.js',
  componentsStyles: 'components.css',
});

/** The names inside the architecture (`architecture/`): paths relative to `architecture/`. */
export const ARCHITECTURE_LAYOUT = Object.freeze({
  diagrams: 'diagrams',
  /** The diagram screenshots (not committed). */
  screenshots: SCREENSHOTS,
});

/** The names at the root of the design folder: paths relative to it. */
export const LAYOUT = Object.freeze({
  /** The design's configuration. */
  designFile: 'design.json',
  /** The comments of the design. */
  commentsFile: 'comments.json',
  /** The UI design (pages, components, tokens, texts, wireframes, changes, screenshots), and the spaces under it. */
  ui: UI,
  /** The architecture (diagrams, shapes, documents). */
  architecture: ARCHITECTURE,
  /** The documents of the project. */
  documents: 'documents',
  /** The wireframes of the owner, under `ui/`. */
  wireframes: `${UI}/${UI_LAYOUT.wireframes}`,
  diagrams: `${ARCHITECTURE}/${ARCHITECTURE_LAYOUT.diagrams}`,
  /** The shapes of the project itself, and the documents of the architecture. */
  shapes: `${ARCHITECTURE}/shapes`,
  architectureDocs: `${ARCHITECTURE}/docs`,
  /** The shapes of the toolkit itself, the base ones (a folder of the toolkit, not of the design). */
  baseShapes: 'shapes',
  /** What the delivery keeps (the last state sent or pulled, per part): never delivered itself. */
  delivery: '.delivery',
});

/** Where the pictures of each kind of target go, from the design folder (the kind is the first word of a `shoot` target). */
export const SHOT_FOLDERS = Object.freeze({
  [UI_LAYOUT.pages]: `${UI}/${SCREENSHOTS}`,
  [UI_LAYOUT.components]: `${UI}/${SCREENSHOTS}`,
  [UI_LAYOUT.spec]: `${UI}/${SCREENSHOTS}`,
  [UI_LAYOUT.wireframes]: `${UI}/${SCREENSHOTS}`,
  [ARCHITECTURE_LAYOUT.diagrams]: `${ARCHITECTURE}/${SCREENSHOTS}`,
});

/** The parts of the design the delivery sends (`design.json` "delivery.paths"). */
export const DELIVERY_PARTS = Object.freeze([UI, ARCHITECTURE, LAYOUT.documents] as const);

/** The parts a project may turn off (`design.json` "features"). */
export const FEATURE_PARTS = Object.freeze([UI, UI_LAYOUT.wireframes, ARCHITECTURE, LAYOUT.documents] as const);

/** The parts that hold folders in `design.json` (the folders of the pages and of the components), and that move into a space. */
export const FOLDER_PARTS = Object.freeze([UI_LAYOUT.pages, UI_LAYOUT.components] as const);
/** 'pages' or 'components'. */
export type FolderPart = (typeof FOLDER_PARTS)[number];

/** A path written with `/` without its empty and `.` segments (`./client//web/` is `client/web`); `..` is kept, to be refused. */
export const cleanSegments = (path: string) => path.split('/').filter((segment) => segment !== '' && segment !== '.').join('/');

/** Whether a path is of the form the file ports accept: `/` as separator, no leading slash, no empty segment, no `.`, no `..`, no backslash ('' is the root). */
export const isPortPath = (path: string) => path === '' || (!path.includes('\\') && path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..'));

/** A path made of the parts that are not empty, joined with `/` (an empty part is the root, a shared space). */
export const joinPath = (...parts: string[]) => parts.filter((part) => part !== '').join('/');

/** A path in the UI design: `ui/<parts>`, an empty part left out. */
export const uiPath = (...parts: string[]) => joinPath(LAYOUT.ui, ...parts);
