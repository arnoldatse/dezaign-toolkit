// The preferences screen: its ViewModel on fakes of its ports.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PreferencesViewModel } from '../../dist/toolkit/lib/app/preferences/view-model.js';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';
import { FakeNotifier, FakePreferences } from './helpers/front-fakes.mts';

const SAVED = { key: 'preferences.saved', tone: 'info' };

function screen(features: DesignConfig['features'] = { architecture: false }) {
  const preferences = new FakePreferences();
  const notifier = new FakeNotifier();
  const model = new PreferencesViewModel({ features }, { preferences, notifier });
  const events: string[] = [];
  // what is kept when the screen is asked to load again
  model.reload.on(() => events.push(`reload ${preferences.toolkitLanguage()} ${preferences.hiddenParts()}`));
  // what is kept and said when the appearance is applied
  model.appearanceChanged.on(() => events.push(`appearance ${preferences.toolkitAppearance()} ${notifier.notices.length}`));
  return { model, preferences, notifier, events };
}

test('the parts of the project are shown unless hidden; those the project turns off are listed apart', () => {
  const { model, preferences } = screen();
  preferences.setHiddenParts(['wireframes']);
  assert.deepEqual(model.parts(), [{ part: 'ui', shown: true }, { part: 'wireframes', shown: false }, { part: 'documents', shown: true }]);
  assert.deepEqual(model.offParts(), ['architecture']);
  assert.deepEqual(screen({}).model.offParts(), []);
});

test('the toolbar settings are those kept, else the bottom, not collapsed, with its keys', () => {
  const { model, preferences } = screen();
  assert.deepEqual([model.toolbarPosition(), model.toolbarCollapsed(), model.toolbarKeys()], ['bottom', false, true]);
  preferences.setToolbarPosition('top');
  preferences.setToolbarCollapsed(true);
  preferences.setToolbarKeys(false);
  assert.deepEqual([model.toolbarPosition(), model.toolbarCollapsed(), model.toolbarKeys()], ['top', true, false]);
});

test('a language is kept and the screen loaded again, with nothing said', () => {
  const { model, preferences, notifier, events } = screen();
  model.chooseLanguage('fr');
  assert.deepEqual([preferences.toolkitLanguage(), events, notifier.notices], ['fr', ['reload fr '], []]);
});

test('an appearance is kept, applied, then said saved', () => {
  const { model, events, notifier } = screen();
  model.chooseAppearance('light');
  assert.deepEqual([events, notifier.notices], [['appearance light 0'], [SAVED]]);
});

test('a new position forgets the place of the toolbar', () => {
  const { model, preferences, notifier } = screen();
  preferences.setToolbarPlace({ x: 3, y: 4 });
  model.choosePosition('top');
  assert.deepEqual([preferences.toolbarPosition(), preferences.toolbarPlace(), notifier.notices], ['top', null, [SAVED]]);
});

test('the switches of the toolbar are kept and said saved', () => {
  const { model, preferences, notifier, events } = screen();
  model.setCollapsed(true);
  model.setKeys(false);
  assert.deepEqual([preferences.toolbarCollapsed(), preferences.toolbarKeys()], [true, false]);
  model.setCollapsed(false);
  model.setKeys(true);
  assert.deepEqual([preferences.toolbarCollapsed(), preferences.toolbarKeys()], [false, true]);
  assert.deepEqual([notifier.notices, events], [[SAVED, SAVED, SAVED, SAVED], []]);
});

test('a part hidden or shown again is kept and the screen loaded again', () => {
  const { model, preferences, notifier, events } = screen();
  assert.equal(model.setPartShown('wireframes', false), true);
  assert.equal(model.setPartShown('ui', false), true);
  assert.deepEqual(preferences.hiddenParts(), ['wireframes', 'ui']);
  assert.equal(model.setPartShown('wireframes', true), true);
  assert.deepEqual([preferences.hiddenParts(), events, notifier.notices], [['ui'], ['reload null wireframes', 'reload null wireframes,ui', 'reload null ui'], []]);
});

test('the last part shown cannot be hidden, whatever the project turns off', () => {
  const { model, preferences, notifier, events } = screen();
  preferences.setHiddenParts(['ui', 'wireframes']);
  assert.equal(model.setPartShown('documents', false), false);
  assert.deepEqual([preferences.hiddenParts(), events], [['ui', 'wireframes'], []]);
  assert.deepEqual(notifier.notices, [{ key: 'preferences.parts.last', tone: 'info' }]);
});

test('kept hidden parts that are no list fail under the name they had', () => {
  const { model, preferences } = screen();
  preferences.values.set('hidden', 5);
  assert.throws(() => model.parts(), new TypeError('hiddenParts(...).includes is not a function'));
});
