// The paths of the documents of a screen and the addresses of what they show (the behavior of today).
import test from 'node:test';
import assert from 'node:assert/strict';
import { areaOf, editorUrlOf, followedPath, folderWithin, imageUrlOf, moveTarget, newDocumentPath, pageUrlOf, placeOf, typedFolder } from '../../dist/toolkit/lib/core/document-path.js';

test('the area of a root and the place of a document in it', () => {
  assert.equal(areaOf('documents'), 'documents');
  assert.equal(areaOf('architecture/docs'), 'architecture-docs');
  assert.equal(placeOf('architecture/docs', 'architecture/docs/a/b.md'), 'a/b.md');
});

test('the folder proposed for a new document', () => {
  assert.equal(folderWithin('documents', 'documents/a/b/c.md'), 'a/b');
  assert.equal(folderWithin('documents', 'documents/c.md'), '');
  assert.equal(folderWithin('documents', 'documentsx/a/c.md'), '');
  assert.equal(folderWithin('documents', undefined), '');
});

test('the folder and the file of a new document', () => {
  assert.equal(typedFolder('  //a/B c//  '), 'a/B c');
  assert.equal(newDocumentPath('documents', '', 'Été: the plan_2'), 'documents/ete-the-plan_2.md');
  assert.equal(newDocumentPath('architecture/docs', 'My Folder/?', 'x'), 'architecture/docs/my-folder/section/x.md');
  assert.equal(newDocumentPath('documents', 'a//b', 'x'), 'documents/a/section/b/x.md');
});

test('the path typed to move a document', () => {
  assert.equal(moveTarget('documents', ' //a/b '), 'documents/a/b.md');
  assert.equal(moveTarget('documents', 'a/b.md'), 'documents/a/b.md');
  assert.equal(moveTarget('documents', 'a.MD/'), 'documents/a.MD/.md');
  assert.equal(moveTarget('documents', ''), 'documents/.md');
});

test('the open document follows a move of it or of a folder that holds it', () => {
  assert.equal(followedPath('documents', 'documents/a.md', { from: 'documents/a.md', to: 'documents/f/a.md' }), 'documents/f/a.md');
  assert.equal(followedPath('documents', 'documents/a.md', { from: 'documents/b.md', to: 'documents/f/b.md' }), null);
  assert.equal(followedPath('documents', 'documents/a/b/c.md', { from: 'a', to: 'z/a', folder: true }), 'documents/z/a/b/c.md');
  assert.equal(followedPath('documents', 'documents/ab/c.md', { from: 'a', to: 'z', folder: true }), null);
  assert.equal(followedPath('documents', 'documents/a/c.md', {}), null);
  assert.equal(followedPath('documents', 'documents/a/c.md', { folder: true }), null);
});

test('the addresses of a page, an editor and an image', () => {
  assert.equal(pageUrlOf('home'), '/pages/home/');
  assert.equal(pageUrlOf('client/web/home'), '/client/web/pages/home/');
  assert.equal(editorUrlOf({ kind: 'diagram', id: 'a/b c', query: '' }), '/architecture/?diagram=a%2Fb%20c');
  assert.equal(editorUrlOf({ kind: 'diagram', id: 'a/b c', query: '?state=x' }), '/architecture/?diagram=a%2Fb%20c');
  assert.equal(editorUrlOf({ kind: 'wireframe', id: 'a/b', query: '?state=x' }), '/wireframes/?id=a%2Fb');
  assert.equal(editorUrlOf({ kind: 'page', id: 'admin/home', query: '?state=empty' }), '/admin/pages/home/?state=empty');
  assert.equal(imageUrlOf('diagram', 'a/b'), '/architecture/diagrams/a/b.svg');
  assert.equal(imageUrlOf('wireframe', 'w'), '/wireframes/w.svg');
});
