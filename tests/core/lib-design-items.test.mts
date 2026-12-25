// The pages, components and specs the screens list (the behavior of today, kept through DT-19b).
import test from 'node:test';
import assert from 'node:assert/strict';
import { componentsIn, itemsOf, pickDesignLanguage, specsOf } from '../../dist/toolkit/lib/core/design-items.js';

test('the pages then the components, each with its space, its folder and its path', () => {
  const items = itemsOf({
    pages: [{ id: 'home', title: 'Home', status: 'draft' }, { id: 'sign-in', title: 'Sign in', status: 'review', space: 'client', folder: 'onboarding' }],
    components: [{ id: 'button', title: 'ignored', status: 'validated', space: 'client/web' }, { id: 'field', status: 'draft', folder: 'forms' }],
  });
  assert.deepEqual(items, [
    { kind: 'page', id: 'home', title: 'Home', status: 'draft', folder: '', space: '', path: '/pages/home/' },
    { kind: 'page', id: 'sign-in', title: 'Sign in', status: 'review', folder: 'onboarding', space: 'client', path: '/client/pages/sign-in/' },
    { kind: 'component', id: 'button', title: 'button', status: 'validated', folder: '', space: 'client/web', path: '/client/web/components/button/demo.html' },
    { kind: 'component', id: 'field', title: 'field', status: 'draft', folder: 'forms', space: '', path: '/components/field/demo.html' },
  ]);
});

test('the specs: the shared one even without a file, and the spaces that have theirs', () => {
  const spaces = [{ id: '', files: {} }, { id: 'admin', files: { spec: false } }, { id: 'client', files: { spec: true } }, { id: 'other', files: {} }];
  assert.deepEqual(specsOf(spaces, (space) => `Spec ${space.id}`), [
    { space: '', title: 'Spec ', path: '/spec/' },
    { space: 'client', title: 'Spec client', path: '/client/spec/' },
  ]);
});

test('the language asked when the design has it', () => {
  assert.equal(pickDesignLanguage({ languages: ['en', 'fr'], defaultLanguage: 'en' }, 'fr'), 'fr');
});

test('a design with no languages stops here, even with none asked', () => {
  // broken on purpose (CR-110): design.json is not checked, it may have no "languages"
  const broken = { defaultLanguage: 'en' } as unknown as { languages: string[]; defaultLanguage: string };
  assert.throws(() => pickDesignLanguage(broken, null), { name: 'TypeError' });
});

test('else the default language of the design', () => {
  assert.equal(pickDesignLanguage({ languages: ['en', 'fr'], defaultLanguage: 'fr' }, 'de'), 'fr');
  assert.equal(pickDesignLanguage({ languages: ['en', 'fr'], defaultLanguage: 'fr' }, ''), 'fr');
  assert.equal(pickDesignLanguage({ languages: ['en', 'fr'], defaultLanguage: 'fr' }, null), 'fr');
});

test('the components of a space, in their order: neither those above it nor those below', () => {
  const component = (id: string, space?: string) => ({ id, status: 'draft' as const, validatedOn: null, ...(space ? { space } : {}) });
  const config = { components: [component('badge', 'client'), component('button'), component('chip', 'client/web'), component('card', 'client')] };
  const ids = (space: string) => componentsIn(config, space).map((item) => item.id);
  assert.deepEqual([ids(''), ids('client'), ids('client/web'), ids('admin')], [['button'], ['badge', 'card'], ['chip'], []]);
});
