// The layout of the design folder as pure knowledge: the names of its areas and files, written once (CR-18). Paths are relative to
// the base each object names and written with `/`. No I/O (the adapters resolve them, the use cases and the check read them from here).

const UI = 'ui';
const ARCHITECTURE = 'architecture';
const SCREENSHOTS = 'screenshots';
const TOKENS = 'tokens';
// how the name of every private local file starts
const PRIVATE_PREFIX = '.dezaign-';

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
  /** In a space's `i18n/`: the list of the keys of its typed texts. A space that has it is typed, else JSON. */
  textKeys: 'keys.ts',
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
  /** The same registry in TypeScript, read when there is no index.js; an empty design is made with it, and a space with no registry takes the name of the shared space's. Its imports still name the .js files. */
  componentsIndexTyped: 'index.ts',
  componentsStyles: 'components.css',
});

/** How the texts of a space are kept. */
export type TextFormat = 'json' | 'typed';

/** The name of the texts of a language, in `i18n/`. */
export const textFile = (lang: string, format: TextFormat) => `${lang}.${format === 'typed' ? 'ts' : 'json'}`;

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
  /** What a design imports as /lib/… (a folder of the toolkit, not of the design). */
  toolkitLibrary: 'lib',
  /** What the delivery keeps (the last state sent or pulled, per part): never delivered itself. */
  delivery: '.delivery',
  /** The credentials the person chose to keep for the delivery: a private file. */
  credentials: `${PRIVATE_PREFIX}credentials`,
});

/** The private local files of the toolkit, as a .gitignore names them: never committed, delivered, packaged nor served. */
export const PRIVATE_FILES = `${PRIVATE_PREFIX}*`;

// the characters the file system of macOS (HFS+) leaves out of a name
const IGNORED_BY_HFS = /[\u200c-\u200f\u202a-\u202e\u206a-\u206f\ufeff]/g;

/**
 * Whether a name is one of a private file, in any case, also with the characters HFS+ leaves out. A short name of Windows
 * (`DEZAIG~1`) is not told, its number being unsure: only the real name of the file (`realpath`) protects from it.
 */
export const isPrivateName = (name: string) => name.replace(IGNORED_BY_HFS, '').toLowerCase().startsWith(PRIVATE_PREFIX);

/** Whether a path, written with `/`, is a private file or in a private folder. */
export const isPrivatePath = (path: string) => path.split('/').some(isPrivateName);

/**
 * The folders of the design a script of its own is looked up in, in order, after the toolkit's own files: by the server (which
 * serves it) and by the compiler of its TypeScript. The type checker reads the first only, the UI design.
 */
export const DESIGN_BASES = Object.freeze([LAYOUT.ui, ''] as const);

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

/** What the design is made of at the root of its folder (the rest of the folder is not the design's: a toolkit, packages). */
export const DESIGN_ENTRIES = Object.freeze([LAYOUT.designFile, LAYOUT.commentsFile, ...DELIVERY_PARTS] as const);

/** The parts a project may turn off (`design.json` "features"). */
export const FEATURE_PARTS = Object.freeze([UI, UI_LAYOUT.wireframes, ARCHITECTURE, LAYOUT.documents] as const);

/** The parts that hold folders in `design.json` (the folders of the pages and of the components), and that move into a space. */
export const FOLDER_PARTS = Object.freeze([UI_LAYOUT.pages, UI_LAYOUT.components] as const);
/** 'pages' or 'components'. */
export type FolderPart = (typeof FOLDER_PARTS)[number];

/** A path written with `/` without its empty and `.` segments (`./client//web/` is `client/web`); `..` is kept, to be refused. */
export const cleanSegments = (path: string) => path.split('/').filter((segment) => segment !== '' && segment !== '.').join('/');

/** The most characters of a path of the file ports: a longer one would be resolved segment after segment for seconds. */
export const MAX_PORT_PATH = 4096;

/**
 * Whether a path is of the form the file ports accept: `/` as separator, no leading slash, no empty segment, no `.`, no `..`,
 * no backslash, at most MAX_PORT_PATH characters ('' is the root).
 */
export const isPortPath = (path: string) => path === '' || (path.length <= MAX_PORT_PATH && !path.includes('\\') && path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..'));

// the start of a file's name kept in its temporary one, which stays under the longest name of a file system
const NAME_KEPT = 50;

/** The name of the temporary file a write makes beside a file before it takes its name. */
export const temporaryName = (name: string, uuid: string) => `.${name.slice(0, NAME_KEPT)}.${uuid}.tmp`;

/** Whether a name is one of `temporaryName`: a file a killed write left. */
export const isTemporaryName = (name: string) => /^\..*\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.tmp$/s.test(name);

/** Whether the file system can be asked about a path: of the ports' form, without the NUL character (Node refuses it). */
export const isReadablePath = (path: string) => isPortPath(path) && !path.includes('\0');

/**
 * Whether a segment names git's own folder, in any case: also its short name on Windows, and with the endings Windows drops
 * (dots, spaces, an NTFS stream).
 */
export const isGitFolder = (segment: string) => /^(\.git|git~1)[. ]*(:.*)?$/i.test(segment.replace(IGNORED_BY_HFS, ''));

/** A path made of the parts that are not empty, joined with `/` (an empty part is the root, a shared space). */
export const joinPath = (...parts: string[]) => parts.filter((part) => part !== '').join('/');

/** A path in the UI design: `ui/<parts>`, an empty part left out. */
export const uiPath = (...parts: string[]) => joinPath(LAYOUT.ui, ...parts);
