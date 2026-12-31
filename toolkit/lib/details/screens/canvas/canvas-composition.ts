// What the two canvases are composed with alike: the use cases of their repository, the questions asked to the person, and
// what their view models need of this browser.
import type { CanvasQuestions, CanvasRepository } from '../../../app/shared/canvas/ports.js';
import { CreateCanvasUseCase, DeleteCanvasUseCase, ListCanvasesAtStartUseCase, ListCanvasesUseCase, MoveCanvasUseCase, ReadCanvasUseCase, SaveCanvasUseCase } from '../../../app/shared/canvas/use-cases.js';
import { askTitleAndFolder } from '../../dom/folders.js';
import { notifier } from '../../dom/notifier.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { confirmDialog, esc } from '../../dom/ui.js';
import { BrowserToday } from '../../system/browser-today.js';
import { listFoldersUseCase } from '../design-session.js';

/** The keys of the texts of a canvas's questions. */
export interface QuestionTexts {
  leaveBody: string;
  deleteHeading: string;
  deleteBody: string;
  newHeading: string;
}

/** Asks whether to leave what has changes not saved, `body` saying what. */
export function confirmLeaving(body: string): Promise<boolean> {
  return confirmDialog({ heading: tt('wireframes.leave.heading'), body: `<p>${esc(tt(body))}</p>`, action: tt('wireframes.leave.confirm') });
}

export function canvasQuestions(texts: QuestionTexts): CanvasQuestions {
  return {
    confirmLeave: () => confirmLeaving(texts.leaveBody),
    confirmDelete: (id) => confirmDialog({ heading: tt(texts.deleteHeading), body: `<p>${esc(tt(texts.deleteBody, { id }))}</p>`, action: tt('wireframes.delete.confirm'), tone: 'danger' }),
    askNew: (folders, folder) => askTitleAndFolder({ heading: tt(texts.newHeading), action: tt('wireframes.create'), folders: [...folders], folder }),
  };
}

/** The use cases of a canvas on its repository, and the adapters of this browser. */
export function canvasDependencies<Doc, Row, New>(repository: CanvasRepository<Doc, Row, New>) {
  return {
    listAtStart: new ListCanvasesAtStartUseCase(repository),
    list: new ListCanvasesUseCase(repository),
    read: new ReadCanvasUseCase(repository),
    save: new SaveCanvasUseCase(repository),
    create: new CreateCanvasUseCase(repository),
    move: new MoveCanvasUseCase(repository),
    remove: new DeleteCanvasUseCase(repository),
    listFolders: listFoldersUseCase,
    today: new BrowserToday(),
    notifier,
  };
}

/** Puts the address of the page with its query changed in place of the current one. */
export function replaceQuery(change: (query: URLSearchParams) => void): void {
  const url = new URL(location.href);
  change(url.searchParams);
  history.replaceState(null, '', url);
}
