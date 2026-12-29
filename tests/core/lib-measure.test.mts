// The rules of the Measure mode (the behavior of today, kept through DT-19b).
import test from 'node:test';
import assert from 'node:assert/strict';
import { colorTokenOf, cssLines, FONT_SIZES, gapBetween, hexOf, isTransparent, RADII, SPACING, tokenOf, toTenth } from '../../dist/toolkit/lib/core/measure.js';

const lengths = new Map([['8px', ['--radius-sm', '--size-sm', '--space-sm']], ['16px', ['--font-size-md']], ['0px', ['--space-none']]]);
const colors = new Map([['rgb(1, 2, 3)', ['--color-a', '--color-b']]]);

test('the token of a length is the first one of the kinds asked', () => {
  assert.equal(tokenOf(lengths, '8px', SPACING), '--size-sm');
  assert.equal(tokenOf(lengths, '8px', RADII), '--radius-sm');
  assert.equal(tokenOf(lengths, '16px', FONT_SIZES), '--font-size-md');
  assert.equal(tokenOf(lengths, '16px', SPACING), '');
  assert.equal(tokenOf(lengths, '9px', SPACING), '');
  assert.equal(tokenOf(lengths, '0px', SPACING), '');
  assert.equal(tokenOf(lengths, '', SPACING), '');
  assert.equal(colorTokenOf(colors, 'rgb(1, 2, 3)'), '--color-a');
  assert.equal(colorTokenOf(colors, 'rgb(3, 2, 1)'), undefined);
});

test('the prefixes cannot be changed', () => {
  assert.deepEqual([SPACING, FONT_SIZES, RADII], [['--space', '--layout', '--size'], ['--font-size'], ['--radius']]);
  assert.equal([SPACING, FONT_SIZES, RADII].every((list) => Object.isFrozen(list)), true);
});

test('a color as hexadecimal, the alpha left out', () => {
  assert.equal(hexOf('rgb(1, 128, 255)'), '#0180ff');
  assert.equal(hexOf('rgba(10, 20.4, 30.6, 0.5)'), '#0a141f');
  assert.equal(hexOf('transparent'), 'transparent');
});

test('only a color of no opacity written as the browser computes it is transparent', () => {
  assert.equal(isTransparent('rgba(0, 0, 0, 0)'), true);
  assert.equal(isTransparent('rgb(0, 0, 0)'), false);
});

test('a length to a tenth', () => {
  assert.equal(toTenth(12.34), 12.3);
  assert.equal(toTenth(12.35001), 12.4);
});

const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height });

test('a box above the other: the vertical gap, whichever is given first', () => {
  const upper = box(10, 20, 100, 30);
  const lower = box(40, 62.6, 50, 10);
  const expected = { axis: 'y', gap: 13, x: 65, y: 50 };
  assert.deepEqual(gapBetween(upper, lower), expected);
  assert.deepEqual(gapBetween(lower, upper), expected);
  // the narrower of the two is the first one, and boxes that touch are one above the other
  assert.deepEqual(gapBetween(box(70, 20, 20, 30), box(5, 50, 200, 10)), { axis: 'y', gap: 0, x: 80, y: 50 });
  assert.deepEqual(gapBetween(box(5, 50, 200, 10), box(70, 20, 20, 30)), { axis: 'y', gap: 0, x: 80, y: 50 });
  // at the same top, the first one given is the upper one
  assert.deepEqual(gapBetween(box(10, 20, 30, 0), box(10, 20, 30, 50)), { axis: 'y', gap: 0, x: 25, y: 20 });
});

test('boxes side by side: the horizontal gap from the left one, 0 when they overlap', () => {
  const first = box(10, 20, 30, 100);
  const second = box(52.4, 50, 20, 40);
  const expected = { axis: 'x', gap: 12, x: 40, y: 70 };
  assert.deepEqual(gapBetween(first, second), expected);
  assert.deepEqual(gapBetween(second, first), expected);
  assert.deepEqual(gapBetween(box(10, 60, 30, 20), box(20, 50, 90, 100)), { axis: 'x', gap: 0, x: 40, y: 70 });
  // at the same left, the first one given is the left one
  assert.deepEqual(gapBetween(box(10, 20, 30, 100), box(10, 50, 50, 20)), { axis: 'x', gap: 0, x: 40, y: 60 });
});

test('the declarations of Copy as CSS: each property that has a value, in its order', () => {
  const properties = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-bottom', 'gap', 'font-size', 'color', 'background-color', 'border-top-left-radius'];
  const style: Record<string, string> = Object.fromEntries(properties.map((property, index) => [property, `${index + 21}px`]));
  style.color = 'rgb(7, 8, 9)';
  style['background-color'] = 'rgb(10, 11, 12)';
  assert.deepEqual(cssLines((property) => style[property] ?? '', { lengths: new Map(), colors: new Map() }), [
    '  padding-top: 21px;', '  padding-right: 22px;', '  padding-bottom: 23px;', '  padding-left: 24px;', '  margin-top: 25px;', '  margin-bottom: 26px;', '  gap: 27px;',
    '  font-size: 28px;', '  color: #070809;', '  background-color: #0a0b0c;', '  border-radius: 31px;',
  ]);
});

test('the declarations of Copy as CSS, with the tokens where they match, nothing for no value', () => {
  const style: Record<string, string> = {
    'padding-top': '8px', 'padding-right': '5px', 'padding-bottom': '0px', 'padding-left': '', 'margin-top': '16px', 'margin-bottom': '8px', gap: '8px',
    'font-size': '16px', color: 'rgb(1, 2, 3)', 'background-color': 'rgb(4, 5, 6)', 'border-top-left-radius': '8px',
  };
  assert.deepEqual(cssLines((property) => style[property] ?? '', { lengths, colors }), [
    '  padding-top: var(--size-sm);', '  padding-right: 5px;', '  margin-top: 16px;', '  margin-bottom: var(--size-sm);', '  gap: var(--size-sm);',
    '  font-size: var(--font-size-md);', '  color: var(--color-a);', '  background-color: #040506;', '  border-radius: var(--radius-sm);',
  ]);
  assert.deepEqual(cssLines((property) => (property === 'background-color' ? 'rgba(0, 0, 0, 0)' : ''), { lengths, colors }), []);
});
