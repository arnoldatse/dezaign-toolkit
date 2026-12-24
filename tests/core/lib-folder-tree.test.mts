// The folders of the toolkit's lists (the behavior of today, kept through DT-19b).
import test from 'node:test';
import assert from 'node:assert/strict';
import { allFolders, cleanFolder, cleanId, followedId, folderOf, freeId, isIgnoredDrop, joinFolder, nameOf } from '../../dist/toolkit/lib/core/folder-tree.js';

test('the folder and the name of an id', () => {
  assert.equal(folderOf('mobile/onboarding/sign-in'), 'mobile/onboarding');
  assert.equal(folderOf('sign-in'), '');
  assert.equal(nameOf('mobile/onboarding/sign-in'), 'sign-in');
  assert.equal(nameOf('sign-in'), 'sign-in');
  assert.equal(nameOf(''), '');
});

test('cleanId makes each segment a slug and drops the slashes at the ends', () => {
  assert.equal(cleanId('  //Mobile/Sign In// '), 'mobile/sign-in');
  assert.equal(cleanId(12), '12');
});

test('cleanId refuses an empty id and an empty segment', () => {
  assert.equal(cleanId(''), null);
  assert.equal(cleanId('///'), null);
  assert.equal(cleanId('a//b'), null);
  assert.equal(cleanId('a/!!!'), null);
});

test('cleanFolder makes each segment a slug and drops the empty ones', () => {
  assert.equal(cleanFolder('A B//!!!/C'), 'a-b/c');
  assert.equal(cleanFolder('/a/'), 'a');
  assert.equal(cleanFolder(''), '');
});

test('joinFolder puts a name in a folder, or at the root', () => {
  assert.equal(joinFolder('', 'x'), 'x');
  assert.equal(joinFolder('a/b', 'x'), 'a/b/x');
});

test('allFolders gives each folder once with those above it, in the order they come', () => {
  assert.deepEqual(allFolders(['b/c', '', 'a', 'b', 'b/c/d']), ['b', 'b/c', 'a', 'b/c/d']);
  assert.deepEqual(allFolders([]), []);
});

test('a drop on the folder itself or inside it is ignored', () => {
  assert.equal(isIgnoredDrop('a/b', 'a/b'), true);
  assert.equal(isIgnoredDrop('a/b/c/b', 'a/b'), true);
  assert.equal(isIgnoredDrop('a/bc', 'a/b'), false);
  assert.equal(isIgnoredDrop('b', 'a/b'), false);
});

test('followedId follows the open item that moved', () => {
  assert.equal(followedId('a/x', { from: 'a/x', to: 'b/x' }), 'b/x');
});

test('followedId follows the open item of a folder that moved', () => {
  assert.equal(followedId('a/b/x', { from: 'a', to: 'z', folder: true }), 'z/b/x');
});

test('followedId gives null when the open item has not moved', () => {
  assert.equal(followedId('a/x', { from: 'a/y', to: 'b/y' }), null);
  assert.equal(followedId('ab/x', { from: 'a', to: 'z', folder: true }), null);
  // an item of the folder's own name is not inside it
  assert.equal(followedId('a', { from: 'a', to: 'z', folder: true }), null);
  assert.equal(followedId('a/x', { from: 'a', to: 'z' }), null);
  assert.equal(followedId(undefined, { from: 'a', to: 'z' }), null);
  assert.equal(followedId('a', {}), null);
  assert.equal(followedId(undefined, { from: 'a', to: 'z', folder: true }), null);
  assert.equal(followedId('a', { from: 'a' }), null);
});

test('freeId numbers from 2 until the id is free', () => {
  assert.equal(freeId('home', []), 'home');
  assert.equal(freeId('home', ['other']), 'home');
  assert.equal(freeId('home', ['home']), 'home-2');
  assert.equal(freeId('a/home', ['a/home-2', 'a/home', 'a/home-3']), 'a/home-4');
});
