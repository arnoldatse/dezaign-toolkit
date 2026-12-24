// The composition root: the one place where the adapters are made and given to the use cases. `composeDesign` reads what 0.1.x
// read when its modules were loaded: the owner of the comments, from design.json (a failed read is "owner"; a design.json that is
// not JSON stops the program); `composeCanvases` reads nothing, as the commands of the wireframes, diagrams and documents did not.
// The composition of the commands that drive other programs is composition-commands.mts, the one of the
// commands that drive a browser is composition-browser.mts (the only one that imports playwright).
import { join } from 'node:path';
import { ownerOf } from '../core/comments.mjs';
import { DESIGN_BASES, LAYOUT } from '../core/layout.mjs';
import { CheckDesignUseCase } from '../app/check/use-cases.mjs';
import { AddCommentUseCase, DeleteCommentUseCase, DeleteOldDoneCommentsUseCase, EditCommentUseCase, ListCommentsUseCase, MoveCommentAnchorUseCase, PreviewOldDoneCommentsUseCase, ReviewCommentsUseCase, SetCommentStatusUseCase } from '../app/comments/use-cases.mjs';
import { DeleteDiagramUseCase, ListDiagramsUseCase, ListShapesUseCase, MoveDiagramUseCase, ReadDiagramUseCase, RedrawDiagramsUseCase, SaveDiagramUseCase } from '../app/diagrams/use-cases.mjs';
import { DeleteDocumentUseCase, FixEmbedPathsUseCase, ListDocumentsUseCase, ListEveryDocumentUseCase, MoveDocumentUseCase, ReadDocumentUseCase, RelinkEmbedsUseCase, RelinkPagesUseCase, WriteDocumentUseCase } from '../app/documents/use-cases.mjs';
import { CreateFolderUseCase, DeleteFolderUseCase, ListFoldersUseCase, MoveItemUseCase, RenameFolderUseCase } from '../app/folders/use-cases.mjs';
import { CreateSpaceSpecUseCase, CreateSpaceUseCase, DeleteSpaceUseCase, DescribeSpacesUseCase, MoveSpaceEntryUseCase, RenameSpaceUseCase, UpdateSpaceUseCase } from '../app/spaces/use-cases.mjs';
import { ReadChangesUseCase, ReadDecisionsUseCase } from '../app/journal/use-cases.mjs';
import { CompileScriptUseCase } from '../app/scripts/use-cases.mjs';
import { MigrateDesignUseCase } from '../app/migrate/use-cases.mjs';
import { ReportStatusUseCase } from '../app/status/use-cases.mjs';
import { SetStyleDeclarationUseCase } from '../app/styles/use-cases.mjs';
import { ReadDictionaryUseCase, ReadTextUseCase, SetTextUseCase } from '../app/texts/use-cases.mjs';
import { CreateThemeUseCase, SetApplicationThemeUseCase, SetThemeTokenUseCase } from '../app/themes/use-cases.mjs';
import { DeleteWireframeUseCase, ListWireframesUseCase, MoveWireframeUseCase, ReadWireframeUseCase, RedrawWireframesUseCase, SaveWireframeUseCase } from '../app/wireframes/use-cases.mjs';
import { FsDesignFiles, readOnlyFiles } from './fs/design-files.mjs';
import { FsFileTimes } from './fs/file-times.mjs';
import { makeRoutes } from './http/routes.mjs';
import { SystemClock } from './system/clock.mjs';
import { ConsoleOutput } from './system/output.mjs';
import { TypeScriptCompiler } from './typescript/compiler.mjs';
import { TypeScriptTypeChecker } from './typescript/type-checker.mjs';
import type { Output } from '../app/ports.mjs';

/** The absolute design folder and toolkit folder. */
export interface DesignFolders {
  content: string;
  toolkit: string;
}

/** The folders, and where the command writes. */
export interface DesignWiring extends DesignFolders {
  output?: Output | undefined;
}

/** The wiring of `migrate`: also where its refusal goes. */
export interface MigrationWiring extends DesignWiring {
  errors?: Output;
}

/** The use cases of `composeCanvases`. */
export type CanvasUseCases = ReturnType<typeof composeCanvases>;

/** The use cases of `composeDesign`. */
export type UseCases = Awaited<ReturnType<typeof composeDesign>>;

/** What the routes of the server call. */
export type ServerUseCases = UseCases & { compileScript: CompileScriptUseCase };

/** The owner of the comments: design.json "owner", read once. */
export async function readOwner(content: string): Promise<string> {
  return ownerOf(await new FsDesignFiles(content).read(LAYOUT.designFile).catch(() => null));
}

// the ports of the files of a design; none of them reads anything when made
const designPorts = ({ content, toolkit }: DesignFolders) => ({ files: new FsDesignFiles(content), clock: new SystemClock(), toolkit: readOnlyFiles(toolkit), times: new FsFileTimes(content) });

/** Where a command says a refusal: the output given, else the standard error. */
export const errorOutput = (errors?: Output): Output => errors ?? new ConsoleOutput(process.stderr);

/**
 * The use cases of the wireframes, the diagrams, the shapes and the documents: none of them needs design.json, which is not read
 * here, so a design.json being repaired does not stop the commands that only use them. `output` is given back for the command
 * that writes.
 */
export function composeCanvases({ content, toolkit, output = new ConsoleOutput() }: DesignWiring) {
  const ports = designPorts({ content, toolkit });
  const { files } = ports;
  const relinkEmbeds = new RelinkEmbedsUseCase(ports);
  const fixEmbedPaths = new FixEmbedPathsUseCase(ports);
  const listWireframes = new ListWireframesUseCase(ports);
  const listDiagrams = new ListDiagramsUseCase(ports);
  const listDocuments = new ListDocumentsUseCase(ports);
  const readDocument = new ReadDocumentUseCase(ports);

  return {
    output,
    fixEmbedPaths,
    relinkEmbeds,
    listWireframes,
    readWireframe: new ReadWireframeUseCase(ports),
    saveWireframe: new SaveWireframeUseCase(ports),
    redrawWireframes: new RedrawWireframesUseCase({ ...ports, listWireframes }),
    moveWireframe: new MoveWireframeUseCase({ ...ports, relinkEmbeds }),
    deleteWireframe: new DeleteWireframeUseCase(ports),
    listShapes: new ListShapesUseCase(ports),
    listDiagrams,
    readDiagram: new ReadDiagramUseCase(ports),
    saveDiagram: new SaveDiagramUseCase(ports),
    redrawDiagrams: new RedrawDiagramsUseCase({ ...ports, listDiagrams }),
    moveDiagram: new MoveDiagramUseCase({ ...ports, relinkEmbeds }),
    deleteDiagram: new DeleteDiagramUseCase(ports),
    listDocuments,
    readDocument,
    listEveryDocument: new ListEveryDocumentUseCase({ listDocuments, readDocument }),
    writeDocument: new WriteDocumentUseCase(ports),
    moveDocument: new MoveDocumentUseCase({ files, fixEmbedPaths }),
    deleteDocument: new DeleteDocumentUseCase(ports),
  };
}

/**
 * The use cases of the design files, wired on a design folder: those of `composeCanvases` and the ones that need the owner of the
 * comments, read from design.json. `output` is where `reportStatus` writes, and is given back for the command that writes.
 * `closeChecker` stops the type checker of `checkDesign`: whoever runs the check calls it (nothing to stop when no type was checked).
 */
export async function composeDesign({ content, toolkit, output = new ConsoleOutput() }: DesignWiring) {
  const owner = await readOwner(content);
  const canvases = composeCanvases({ content, toolkit, output });
  const ports = { ...designPorts({ content, toolkit }), owner };
  const { files } = ports;
  const { fixEmbedPaths, relinkEmbeds, moveWireframe, moveDiagram, moveDocument, listShapes, listDocuments, readDocument } = canvases;

  const relinkPages = new RelinkPagesUseCase(ports);
  const movers = { files, moveWireframe, moveDiagram, moveDocument, fixEmbedPaths, relinkEmbeds };
  const listComments = new ListCommentsUseCase(ports);
  const readChanges = new ReadChangesUseCase(ports);
  const readDecisions = new ReadDecisionsUseCase(ports);
  const checker = new TypeScriptTypeChecker({ cwd: toolkit });

  return {
    ...canvases,
    listComments,
    reviewComments: new ReviewCommentsUseCase(ports),
    previewOldDoneComments: new PreviewOldDoneCommentsUseCase(ports),
    moveCommentAnchor: new MoveCommentAnchorUseCase(ports),
    deleteOldDoneComments: new DeleteOldDoneCommentsUseCase(ports),
    addComment: new AddCommentUseCase(ports),
    editComment: new EditCommentUseCase(ports),
    setCommentStatus: new SetCommentStatusUseCase(ports),
    deleteComment: new DeleteCommentUseCase(ports),
    setStyle: new SetStyleDeclarationUseCase(ports),
    readText: new ReadTextUseCase(ports),
    readDictionary: new ReadDictionaryUseCase(ports),
    setText: new SetTextUseCase(ports),
    setToken: new SetThemeTokenUseCase(ports),
    createTheme: new CreateThemeUseCase(ports),
    setApplicationTheme: new SetApplicationThemeUseCase(ports),
    listFolders: new ListFoldersUseCase(ports),
    createFolder: new CreateFolderUseCase(ports),
    renameFolder: new RenameFolderUseCase(movers),
    deleteFolder: new DeleteFolderUseCase(ports),
    moveItem: new MoveItemUseCase(movers),
    describeSpaces: new DescribeSpacesUseCase(ports),
    createSpace: new CreateSpaceUseCase(ports),
    updateSpace: new UpdateSpaceUseCase(ports),
    renameSpace: new RenameSpaceUseCase({ files, relinkPages }),
    deleteSpace: new DeleteSpaceUseCase(ports),
    createSpaceSpec: new CreateSpaceSpecUseCase(ports),
    moveSpaceEntry: new MoveSpaceEntryUseCase({ files, relinkPages }),
    readChanges,
    readDecisions,
    checkDesign: new CheckDesignUseCase({ ...ports, listShapes, listDocuments, readDocument, readChanges, readDecisions, checker }),
    closeChecker: () => checker.close(),
    reportStatus: new ReportStatusUseCase({ readChanges, readDecisions, listComments, clock: ports.clock, output }),
  };
}

/**
 * What `npm run migrate` is given: its use case and where it writes its lines and its refusal. It only needs the files:
 * the use case reads design.json itself, and a damaged one does not stop the moves.
 */
export function composeMigration({ content, toolkit, output = new ConsoleOutput(), errors = new ConsoleOutput(process.stderr) }: MigrationWiring) {
  return { migrateDesign: new MigrateDesignUseCase(designPorts({ content, toolkit })), output, errors };
}

/**
 * The design's server: its use cases, and `openAnswer`, which gives each server session the answer of its routes (the files of
 * toolkit/, ui/ and the design are served, and the TypeScript scripts of the design compiled) with a compiler of its own, and
 * `close`, which stops that compiler for good (nothing to stop when no script was asked).
 */
export async function composeServer({ content, toolkit }: DesignFolders) {
  const useCases = await composeDesign({ content, toolkit });
  const folders = { content, toolkit, bases: [toolkit, ...DESIGN_BASES.map((base) => (base ? join(content, base) : content))], roots: [toolkit, content] };
  const openAnswer = () => {
    const compiler = new TypeScriptCompiler({ cwd: toolkit });
    const compileScript = new CompileScriptUseCase({ files: new FsDesignFiles(content), compiler });
    return { answer: makeRoutes({ ...useCases, compileScript }, folders), close: () => compiler.close() };
  };
  return { useCases, openAnswer };
}
