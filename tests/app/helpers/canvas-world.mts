// A canvas ViewModel on the fakes of its ports.
import { ListFoldersUseCase } from '../../../dist/toolkit/lib/app/folders/use-cases.js';
import type { CanvasRepository } from '../../../dist/toolkit/lib/app/shared/canvas/ports.js';
import { CreateCanvasUseCase, DeleteCanvasUseCase, ListCanvasesAtStartUseCase, ListCanvasesUseCase, MoveCanvasUseCase, ReadCanvasUseCase, SaveCanvasUseCase } from '../../../dist/toolkit/lib/app/shared/canvas/use-cases.js';
import { FakeCanvasQuestions, FakeCanvasRepository, FakeAddress, FakeToday } from './canvas-fakes.mts';
import { FakeFolderRepository, FakeNotifier } from './front-fakes.mts';

export function canvasWorld<Doc extends { id: string; title: string }, New extends { id: string; title: string }, Row extends { id: string }>(row: (drawing: Doc) => Row) {
  const log: unknown[][] = [];
  const repository = new FakeCanvasRepository<Doc, New, Row>(row, log);
  const folders = new FakeFolderRepository();
  const questions = new FakeCanvasQuestions(log);
  const address = new FakeAddress(log);
  const today = new FakeToday();
  const notifier = new FakeNotifier();
  const drawings: CanvasRepository<Doc, Row, New> = repository;
  const dependencies = {
    listAtStart: new ListCanvasesAtStartUseCase(drawings),
    list: new ListCanvasesUseCase(drawings),
    read: new ReadCanvasUseCase(drawings),
    save: new SaveCanvasUseCase(drawings),
    create: new CreateCanvasUseCase(drawings),
    move: new MoveCanvasUseCase(drawings),
    remove: new DeleteCanvasUseCase(drawings),
    listFolders: new ListFoldersUseCase(folders),
    questions,
    address,
    today,
    notifier,
  };
  return { log, repository, folders, questions, address, today, notifier, dependencies };
}
