// The composition root: the one place where the adapters are made and given to the use cases. It reads what 0.1.x read when its
// modules were loaded: the owner of the comments, from design.json (a failed read is "owner"; a design.json that is not JSON
// stops the program).
import { ownerOf } from '../core/comments.mjs';
import { LAYOUT } from '../core/layout.mjs';
import { AddCommentUseCase, DeleteCommentUseCase, EditCommentUseCase, ListCommentsUseCase, SetCommentStatusUseCase } from '../app/comments/use-cases.mjs';
import { DeleteDiagramUseCase, ListDiagramsUseCase, ListShapesUseCase, MoveDiagramUseCase, ReadDiagramUseCase, SaveDiagramUseCase } from '../app/diagrams/use-cases.mjs';
import { DeleteDocumentUseCase, FixEmbedPathsUseCase, ListDocumentsUseCase, MoveDocumentUseCase, ReadDocumentUseCase, RelinkEmbedsUseCase, RelinkPagesUseCase, WriteDocumentUseCase } from '../app/documents/use-cases.mjs';
import { CreateFolderUseCase, DeleteFolderUseCase, ListFoldersUseCase, MoveItemUseCase, RenameFolderUseCase } from '../app/folders/use-cases.mjs';
import { CreateSpaceSpecUseCase, CreateSpaceUseCase, DeleteSpaceUseCase, DescribeSpacesUseCase, MoveSpaceEntryUseCase, RenameSpaceUseCase, UpdateSpaceUseCase } from '../app/spaces/use-cases.mjs';
import { SetStyleDeclarationUseCase } from '../app/styles/use-cases.mjs';
import { ReadTextUseCase, SetTextUseCase } from '../app/texts/use-cases.mjs';
import { CreateThemeUseCase, SetApplicationThemeUseCase, SetThemeTokenUseCase } from '../app/themes/use-cases.mjs';
import { DeleteWireframeUseCase, ListWireframesUseCase, MoveWireframeUseCase, ReadWireframeUseCase, SaveWireframeUseCase } from '../app/wireframes/use-cases.mjs';
import { FsDesignFiles, readOnlyFiles } from './fs/design-files.mjs';
import { FsFileTimes } from './fs/file-times.mjs';
import { SystemClock } from './system/clock.mjs';

/** The owner of the comments: design.json "owner", read once. */
export async function readOwner(content) {
  return ownerOf(await new FsDesignFiles(content).read(LAYOUT.designFile).catch(() => null));
}

/**
 * The use cases of the design files, wired on a design folder.
 * @param {{ content: string, toolkit: string }} folders the absolute design folder and toolkit folder
 */
export async function composeDesign({ content, toolkit }) {
  const owner = await readOwner(content);
  const files = new FsDesignFiles(content);
  const ports = { files, clock: new SystemClock(), toolkit: readOnlyFiles(toolkit), times: new FsFileTimes(content), owner };

  const relinkEmbeds = new RelinkEmbedsUseCase(ports);
  const relinkPages = new RelinkPagesUseCase(ports);
  const fixEmbedPaths = new FixEmbedPathsUseCase(ports);
  const moveDocument = new MoveDocumentUseCase({ files, fixEmbedPaths });
  const moveWireframe = new MoveWireframeUseCase({ ...ports, relinkEmbeds });
  const moveDiagram = new MoveDiagramUseCase({ ...ports, relinkEmbeds });
  const movers = { files, moveWireframe, moveDiagram, moveDocument, fixEmbedPaths };

  return {
    listComments: new ListCommentsUseCase(ports),
    addComment: new AddCommentUseCase(ports),
    editComment: new EditCommentUseCase(ports),
    setCommentStatus: new SetCommentStatusUseCase(ports),
    deleteComment: new DeleteCommentUseCase(ports),
    setStyle: new SetStyleDeclarationUseCase(ports),
    readText: new ReadTextUseCase(ports),
    setText: new SetTextUseCase(ports),
    setToken: new SetThemeTokenUseCase(ports),
    createTheme: new CreateThemeUseCase(ports),
    setApplicationTheme: new SetApplicationThemeUseCase(ports),
    listWireframes: new ListWireframesUseCase(ports),
    readWireframe: new ReadWireframeUseCase(ports),
    saveWireframe: new SaveWireframeUseCase(ports),
    moveWireframe,
    deleteWireframe: new DeleteWireframeUseCase(ports),
    listShapes: new ListShapesUseCase(ports),
    listDiagrams: new ListDiagramsUseCase(ports),
    readDiagram: new ReadDiagramUseCase(ports),
    saveDiagram: new SaveDiagramUseCase(ports),
    moveDiagram,
    deleteDiagram: new DeleteDiagramUseCase(ports),
    listDocuments: new ListDocumentsUseCase(ports),
    readDocument: new ReadDocumentUseCase(ports),
    writeDocument: new WriteDocumentUseCase(ports),
    moveDocument,
    deleteDocument: new DeleteDocumentUseCase(ports),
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
  };
}
