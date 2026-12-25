// The frame: its ViewModel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameViewModel } from '../../dist/toolkit/lib/app/frame/view-model.js';
import type { FrameParams, FrameState } from '../../dist/toolkit/lib/app/frame/view-model.js';
import type { DesignItem } from '../../dist/toolkit/lib/core/design-items.js';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';

const config: DesignConfig = { name: 'Shop', languages: ['en'], defaultLanguage: 'en', viewports: {}, pages: [], components: [], platform: 'mobile', breakpoints: { wide: 900, narrow: 300 } };
const home: DesignItem = { kind: 'page', id: 'home', title: 'Home', status: 'draft', folder: '', space: '', path: '/pages/home/' };
const specs = [{ space: '', title: 'Spec', path: '/spec/' }];
const AREA = { width: 596, height: 960 };

function frame(params: Partial<FrameParams> = {}, design: { config?: DesignConfig; items?: DesignItem[]; specs?: typeof specs } = {}) {
  const model = new FrameViewModel({ session: { config, items: [home], specs, ...design }, params: { page: null, device: null, w: null, h: null, ...params } });
  const events: unknown[] = [];
  model.changed.on(() => events.push({ ...model.state }));
  model.opened.on((path) => events.push(['opened', path, model.state.path]));
  const size = () => [model.state.w, model.state.h];
  // what was drawn at each signal
  const drawn = <Key extends 'w' | 'h' | 'zoom'>(...keys: Key[]) => events.map((event) => keys.map((key) => (event as FrameState)[key]));
  return { model, events, size, drawn };
}

test('the frame starts on the page and the device asked, else on the first page and the device of the platform', () => {
  assert.deepEqual(frame().model.state, { path: '/pages/home/', device: 'phone', w: 390, h: 844, zoom: 1, address: '' });
  assert.deepEqual(frame({ page: '/pages/other/', device: 'tablet', w: '500', h: '600' }).model.state, { path: '/pages/other/', device: 'tablet', w: 500, h: 600, zoom: 1, address: '' });
  assert.deepEqual(frame({ device: 'watch', w: 'wide', h: '0' }).model.state, { path: '/pages/home/', device: 'browser', w: 1440, h: 900, zoom: 1, address: '' });
  assert.equal(frame({}, { items: [], specs: [{ space: 'client', title: 'S', path: '/spec/?space=client' }] }).model.state.path, '/spec/?space=client');
  assert.equal(frame({}, { items: [], specs: [] }).model.state.path, '/spec/');
});

test('the breakpoints of the design, the narrowest first, and the one the width reaches', () => {
  const { model } = frame({ w: '900' });
  assert.deepEqual(model.breakpoints, [['narrow', 300], ['wide', 900]]);
  assert.equal(model.breakpoint(), 'wide');
  assert.equal(frame({ w: '899' }).model.breakpoint(), 'narrow');
});

test('a page loaded is said before the screen is drawn', () => {
  const { model, events } = frame();
  model.load('/pages/cart/');
  assert.deepEqual(events, [['opened', '/pages/cart/', '/pages/cart/'], { path: '/pages/cart/', device: 'phone', w: 390, h: 844, zoom: 1, address: '' }]);
});

test('a page that loaded gives its path and its address, both there when the screen is drawn', () => {
  const page = { host: 'localhost:4600', path: '/pages/cart/', title: 'Page: Cart' };
  const phone = frame();
  phone.model.frameLoaded(page);
  assert.deepEqual(phone.events, [{ path: '/pages/cart/', device: 'phone', w: 390, h: 844, zoom: 1, address: 'localhost:4600/pages/cart/' }]);
  const window = frame({ device: 'window' }).model;
  window.frameLoaded(page);
  assert.equal(window.state.address, 'Shop · Cart');
});

test('the address stays as the page loaded it when the device changes', () => {
  const { model } = frame();
  model.frameLoaded({ host: 'localhost:4600', path: '/pages/cart/', title: 'Page: Cart' });
  model.chooseDevice('window', AREA);
  assert.equal(model.state.address, 'localhost:4600/pages/cart/');
});

test('a drawing that fails still has the address, and the failure reaches the caller', () => {
  const { model } = frame({}, { config: { ...config, breakpoints: {} } });
  model.changed.on(() => model.breakpoint());
  assert.throws(() => model.frameLoaded({ host: 'localhost:4600', path: '/pages/cart/', title: 'Page: Cart' }), TypeError);
  assert.equal(model.state.address, 'localhost:4600/pages/cart/');
});

test('the device fits the area: asked, at another device, at a breakpoint and rotated', () => {
  const { model, drawn } = frame({ w: '936', h: '360' });
  model.fit(AREA);
  model.chooseDevice('tablet', AREA);
  assert.equal(model.state.device, 'tablet');
  model.chooseWidth(4000, AREA);
  model.rotate(AREA);
  assert.deepEqual(drawn('w', 'h', 'zoom'), [[936, 360, 0.5], [820, 1180, 500 / 884], [4000, 1180, 500 / 4064], [1180, 4000, 832 / 4064]]);
});

test('a device with a title bar fits with its title bar', () => {
  const { model, drawn } = frame({ device: 'window', w: '944', h: '360' });
  model.fit(AREA);
  assert.deepEqual(drawn('zoom'), [[0.5]]);
});

test('the zoom buttons zoom by their factor, and 0 fits', () => {
  const { model, drawn } = frame({ w: '936', h: '360' });
  model.fit(AREA);
  model.zoomButton(1, AREA);
  model.zoomButton(-1, AREA);
  model.zoomButton(-1, AREA);
  model.zoomButton(0, AREA);
  assert.deepEqual(drawn('zoom'), [[0.5], [0.6], [0.5], [0.5 / 1.2], [0.5]]);
});

test('a typed size is rounded and held within its limits; what is not a number leaves it', () => {
  const { model, drawn } = frame({ w: '500', h: '600' });
  model.typeSize('w', 700.6);
  model.typeSize('h', 5000);
  model.typeSize('w', Number.NaN);
  model.typeSize('h', 0);
  model.typeSize('w', 5);
  assert.deepEqual(drawn('w', 'h'), [[701, 600], [701, 2160], [701, 2160], [701, 2160], [240, 2160]]);
});

test('the keys of a size field step from what is typed, Shift makes one pixel ten, another key does nothing', () => {
  const { model, drawn } = frame({ w: '500', h: '600' });
  model.stepKey('w', 'ArrowUp', 700, false);
  model.stepKey('h', 'PageDown', Number.NaN, false);
  model.stepKey('w', 'ArrowDown', -3, true);
  model.stepKey('w', 'Enter', 800, false);
  assert.deepEqual(drawn('w', 'h'), [[701, 600], [701, 500], [691, 500]]);
});

test('an arrow held steps by one pixel, ten with Shift; a click of the keyboard by one', () => {
  const { model, drawn } = frame({ w: '500', h: '600' });
  model.pressArrow('w', 1, false);
  model.pressArrow('h', -1, true);
  model.clickArrow('w', -1);
  model.clickArrow('h', 1);
  assert.deepEqual(drawn('w', 'h'), [[501, 600], [501, 590], [500, 590], [500, 591]]);
});

test('the arrows on the handle resize by ten, within the limits', () => {
  const { model, drawn } = frame({ w: '245', h: '600' });
  model.handleKey('ArrowLeft');
  model.handleKey('ArrowDown');
  model.handleKey('a');
  assert.deepEqual(drawn('w', 'h'), [[240, 600], [240, 610]]);
});

test('the handle dragged resizes by the distance at the size of the page, and draws once per move', () => {
  const { model, events, drawn, size } = frame({ w: '936', h: '360' });
  model.fit(AREA);
  events.length = 0;
  model.resizeTo(900, 900);
  assert.deepEqual(events, []);
  model.startResize(100, 200);
  model.resizeTo(150.3, 190);
  model.resizeTo(90, 200);
  model.resizeTo(-10000, 10000);
  model.endResize();
  model.resizeTo(100, 200);
  assert.deepEqual([drawn('w', 'h'), size()], [[[1037, 340], [916, 360], [240, 2160]], [240, 2160]]);
});
