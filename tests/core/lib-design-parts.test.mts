// The parts of the toolkit and its navigation (the behavior of today, kept through DT-19b).
import test from 'node:test';
import assert from 'node:assert/strict';
import { NAV, PARTS, enabledParts, homeRedirect, shownParts, visibleNav } from '../../dist/toolkit/lib/core/design-parts.js';
import { FEATURE_PARTS } from '../../dist/toolkit/tools/core/layout.mjs';

test('the parts, frozen', () => {
  assert.deepEqual([...PARTS], ['ui', 'wireframes', 'architecture', 'documents']);
  assert.equal(Object.isFrozen(PARTS), true);
  assert.equal(Object.isFrozen(NAV), true);
  assert.deepEqual(NAV.map((entry) => Object.isFrozen(entry)), [true, true, true, true, true, true, true, true]);
});

test('the parts of the screens are those design.json may turn off', () => {
  assert.deepEqual([...PARTS], [...FEATURE_PARTS]);
});

test('the navigation in its order', () => {
  assert.deepEqual(NAV.map(({ id, href, icon, label, part }) => [id, href, icon, label, part]), [
    ['board', '/', 'board', 'nav.board', 'ui'],
    ['frame', '/frame/', 'frame', 'nav.frame', 'ui'],
    ['themes', '/themes/', 'themes', 'nav.themes', 'ui'],
    ['spec', '/spec/', 'spec', 'nav.spec', 'ui'],
    ['wireframes', '/wireframes/', 'wireframe', 'nav.wireframes', 'wireframes'],
    ['architecture', '/architecture/', 'diagram', 'nav.architecture', 'architecture'],
    ['documents', '/documents/', 'document', 'nav.documents', 'documents'],
    ['comments', '/comments/', 'comment', 'nav.comments', 'ui'],
  ]);
});

test('a part set to false is not enabled, an absent one is', () => {
  assert.deepEqual(enabledParts({}), ['ui', 'wireframes', 'architecture', 'documents']);
  assert.deepEqual(enabledParts({ features: { architecture: false, documents: true } }), ['ui', 'wireframes', 'documents']);
});

test('the hidden parts are not shown', () => {
  assert.deepEqual(shownParts({ features: { documents: false } }, ['wireframes', 'unknown']), ['ui', 'architecture']);
});

test('when every enabled part is hidden, all the enabled ones show', () => {
  assert.deepEqual(shownParts({ features: { ui: false } }, ['wireframes', 'architecture', 'documents']), ['wireframes', 'architecture', 'documents']);
});

test('the navigation keeps the screens of the parts shown', () => {
  assert.deepEqual(visibleNav({}, ['ui']).map((entry) => entry.id), ['wireframes', 'architecture', 'documents']);
});

test('without the UI design, the home is the first screen shown', () => {
  assert.equal(homeRedirect({ features: { ui: false } }, [], '/'), '/wireframes/');
  assert.equal(homeRedirect({}, ['ui', 'wireframes'], '/'), '/architecture/');
});

test('no redirect with the UI design, away from the home, or with no screen at all', () => {
  assert.equal(homeRedirect({}, [], '/'), null);
  assert.equal(homeRedirect({ features: { ui: false } }, [], '/frame/'), null);
  assert.equal(homeRedirect({ features: { ui: false, wireframes: false, architecture: false, documents: false } }, [], '/'), null);
});
