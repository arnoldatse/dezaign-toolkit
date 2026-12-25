// The frame's devices, breakpoints, size limits and fitting zoom (the behavior of today).
import test from 'node:test';
import assert from 'node:assert/strict';
import { BREAKPOINTS, DEVICES, FIELD_KEYS, FRAME_ZOOM_LIMITS, HANDLE_KEYS, SIZE_LIMITS, addressLabel, breakpointOf, breakpointsOf, buttonZoom, clampSize, deviceOf, fitScale, steppedSize } from '../../dist/toolkit/lib/core/frame-size.js';

test('the constants of the frame, frozen', () => {
  assert.deepEqual(DEVICES, { phone: { w: 390, h: 844, icon: 'phone' }, tablet: { w: 820, h: 1180, icon: 'tablet' }, window: { w: 1280, h: 800, icon: 'window' }, browser: { w: 1440, h: 900, icon: 'browser' } });
  assert.deepEqual(BREAKPOINTS, { xs: 375, sm: 576, md: 768, lg: 1024, xl: 1280, xxl: 1536, fhd: 1920, qhd: 2560, uhd: 3840 });
  assert.deepEqual(SIZE_LIMITS, { w: [240, 3840], h: [240, 2160] });
  assert.deepEqual(FRAME_ZOOM_LIMITS, { min: 0.1, max: 2 });
  assert.deepEqual(FIELD_KEYS, { ArrowUp: 1, ArrowDown: -1, PageUp: 100, PageDown: -100 });
  assert.deepEqual(HANDLE_KEYS, { ArrowRight: [10, 0], ArrowLeft: [-10, 0], ArrowDown: [0, 10], ArrowUp: [0, -10] });
  for (const constant of [DEVICES, ...Object.values(DEVICES), BREAKPOINTS, SIZE_LIMITS, ...Object.values(SIZE_LIMITS), FRAME_ZOOM_LIMITS, FIELD_KEYS, HANDLE_KEYS, ...Object.values(HANDLE_KEYS)]) {
    assert.equal(Object.isFrozen(constant), true);
  }
});

test('the device asked, else the one of the platform, web by default', () => {
  assert.equal(deviceOf('tablet', 'mobile'), 'tablet');
  assert.equal(deviceOf(null, 'mobile'), 'phone');
  assert.equal(deviceOf(null, 'desktop'), 'window');
  assert.equal(deviceOf(null, 'web'), 'browser');
  assert.equal(deviceOf(null, undefined), 'browser');
});

test('a device that does not exist gives the browser', () => {
  assert.equal(deviceOf('watch', 'mobile'), 'browser');
  assert.equal(deviceOf('', 'mobile'), 'browser');
  assert.equal(deviceOf('toString', 'mobile'), 'browser');
});

test('the breakpoints of the design, the narrowest first, else the usual ones', () => {
  assert.deepEqual(breakpointsOf({ wide: 800, small: 400 }), [['small', 400], ['wide', 800]]);
  assert.deepEqual(breakpointsOf(undefined), [['xs', 375], ['sm', 576], ['md', 768], ['lg', 1024], ['xl', 1280], ['xxl', 1536], ['fhd', 1920], ['qhd', 2560], ['uhd', 3840]]);
  assert.deepEqual(breakpointsOf({}), []);
});

test('the widest breakpoint reached, the narrowest below all of them', () => {
  const breakpoints = breakpointsOf(undefined);
  assert.equal(breakpointOf(breakpoints, 100), 'xs');
  assert.equal(breakpointOf(breakpoints, 767), 'sm');
  assert.equal(breakpointOf(breakpoints, 768), 'md');
  assert.equal(breakpointOf(breakpoints, 5000), 'uhd');
  assert.throws(() => breakpointOf([], 800), TypeError);
});

test('a size is held within the limits of its axis, not rounded', () => {
  assert.equal(clampSize('w', 239), 240);
  assert.equal(clampSize('w', 3841), 3840);
  assert.equal(clampSize('h', 239), 240);
  assert.equal(clampSize('h', 2161), 2160);
  assert.equal(clampSize('w', 500.5), 500.5);
});

test('a key steps the typed size, else the current one; Shift makes one pixel ten, not a hundred', () => {
  assert.equal(steppedSize(500, 390, 1, false), 501);
  assert.equal(steppedSize(500, 390, -100, true), 400);
  assert.equal(steppedSize(0, 390, -1, true), 380);
  assert.equal(steppedSize(-5, 390, 1, false), 391);
  assert.equal(steppedSize(NaN, 390, 100, false), 490);
  assert.equal(steppedSize(Infinity, 390, 1, false), 391);
});

test('a zoom button multiplies or divides by 1.2, between 10 % and 200 %', () => {
  assert.equal(buttonZoom(1, 1), 1.2);
  assert.equal(buttonZoom(1, -1), 0.8333333333333334);
  assert.equal(buttonZoom(1.9, 1), 2);
  assert.equal(buttonZoom(0.11, -1), 0.1);
});

test('fit leaves the margins and the bezel of a phone or a tablet, never above 100 %', () => {
  assert.equal(fitScale('phone', { width: 390, height: 844 }, { width: 323, height: 1100 }), 0.5);
  assert.equal(fitScale('tablet', { width: 820, height: 1180 }, { width: 538, height: 750 }), 0.5);
  assert.equal(fitScale('phone', { width: 390, height: 844 }, { width: 2000, height: 2000 }), 1);
});

test('fit leaves the title bar of a window or a browser, by the narrower side', () => {
  assert.equal(fitScale('browser', { width: 1440, height: 900 }, { width: 844, height: 2000 }), 0.5);
  assert.equal(fitScale('window', { width: 1440, height: 900 }, { width: 2000, height: 367 }), 0.25);
});

test('the address bar says the title without its kind in a window, else the host and the path', () => {
  const page = { host: 'localhost:4600', path: '/pages/cart/', title: 'Page: Cart' };
  assert.equal(addressLabel('window', 'Shop', page), 'Shop · Cart');
  assert.equal(addressLabel('window', 'Shop', { ...page, title: 'Component: Badge' }), 'Shop · Badge');
  assert.equal(addressLabel('window', 'Shop', { ...page, title: 'The Page: Cart' }), 'Shop · The Page: Cart');
  assert.equal(addressLabel('phone', 'Shop', page), 'localhost:4600/pages/cart/');
  assert.equal(addressLabel('browser', 'Shop', page), 'localhost:4600/pages/cart/');
});
