// What the toolkit's screens share, composed once: the adapters of this browser and of the local server, the design read
// before a screen draws, and the view models of the tree (folders, spaces). Loading it reads the design, then the comments,
// then the spaces, and on the home page may send the person to another screen. Only the toolkit's screens reach it, through
// the folder of a screen, which gives dom/shell.ts and dom/folders.ts what they use: never the runtime, the toolbar, a mode,
// interact nor the spec page, which run on the pages of a design or read it themselves
// (tests/tooling/design-session-reach.test.mts).
import { LoadDesignSessionUseCase } from '../../app/design/use-cases.js';
import { CreateFolderUseCase, DeleteFolderUseCase, ListFoldersUseCase, MoveItemUseCase, RenameFolderUseCase } from '../../app/folders/use-cases.js';
import { FoldersViewModel } from '../../app/folders/view-model.js';
import type { FoldersContext, FoldersDependencies } from '../../app/folders/view-model.js';
import { CreateSpaceSpecUseCase, CreateSpaceUseCase, DeleteSpaceUseCase, MoveEntryUseCase, RenameSpaceUseCase } from '../../app/spaces/use-cases.js';
import { SpacesViewModel } from '../../app/spaces/view-model.js';
import type { SpacesDependencies } from '../../app/spaces/view-model.js';
import type { SpaceWording } from '../../app/spaces/ports.js';
import { pickDesignLanguage } from '../../core/design-items.js';
import type { ShellSource } from '../dom/shell.js';
import { notifier } from '../dom/notifier.js';
import { tt } from '../dom/toolkit-i18n.js';
import { HttpClient } from '../http/http-client.js';
import { HttpDesignSource } from '../http/http-design-source.js';
import { HttpFolderRepository } from '../http/http-folders.js';
import { HttpSpaceRepository } from '../http/http-spaces.js';
import { BrowserPreferences } from '../storage/browser-preferences.js';
import { BrowserTabMemory } from '../storage/tab-memory.js';

export const preferences = new BrowserPreferences(localStorage);
export const tab = new BrowserTabMemory(sessionStorage);
const http = new HttpClient((url, init) => fetch(url, init));
const folderRepository = new HttpFolderRepository(http);
const spaceRepository = new HttpSpaceRepository(http);

export const session = await new LoadDesignSessionUseCase(new HttpDesignSource(http), preferences, { replace: (href) => location.replace(href) }).execute({
  path: location.pathname,
  sharedTitle: tt('spaces.shared'),
  specTitle: (space) => (space.id ? tt('spaces.spec-of', { space: space.title }) : tt('board.spec-card')),
});

export const listFoldersUseCase = new ListFoldersUseCase(folderRepository);

/** The language of the design's pages: the one of the address, else the one kept. */
export const designLanguage = () => pickDesignLanguage(session.config, new URLSearchParams(location.search).get('lang') ?? preferences.designLanguage());
export const spaceTitle = (id: string) => session.spaces.find((space) => space.id === id)?.title ?? id;

export function createFoldersViewModel(context: FoldersContext, view: Pick<FoldersDependencies, 'questions' | 'wording'>) {
  return new FoldersViewModel(context, {
    createFolder: new CreateFolderUseCase(folderRepository),
    renameFolder: new RenameFolderUseCase(folderRepository),
    deleteFolder: new DeleteFolderUseCase(folderRepository),
    moveItem: new MoveItemUseCase(folderRepository),
    preferences,
    notifier,
    ...view,
  });
}

export const moveEntry = new MoveEntryUseCase(spaceRepository);

/** The sentence of a move, said by the tree and by the board. */
export const spaceWording: SpaceWording = {
  movedNote: (key, space, n) => tt(key, { space: spaceTitle(space), n }),
};

function createSpacesViewModel(view: Pick<SpacesDependencies, 'questions'>) {
  return new SpacesViewModel({
    createSpace: new CreateSpaceUseCase(spaceRepository),
    renameSpace: new RenameSpaceUseCase(spaceRepository),
    deleteSpace: new DeleteSpaceUseCase(spaceRepository),
    createSpec: new CreateSpaceSpecUseCase(spaceRepository),
    moveEntry,
    wording: spaceWording,
    preferences,
    tab,
    notifier,
    ...view,
  });
}

/** What the frame of a screen is started with (dom/shell.ts). */
export const shellSource: ShellSource = { session, preferences, designLanguage, spaceTitle, createSpacesViewModel, createFoldersViewModel };
