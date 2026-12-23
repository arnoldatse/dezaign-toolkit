// The address of a page on the local server (toolkit/tools/core/page-url.mts), DT-39.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageUrl, staysOnSite } from '../../dist/toolkit/tools/core/page-url.mjs';
import { refused } from './helpers/refused.mts';

const ORIGIN = 'http://localhost:4300';

test('a path of the design gives its address on the server', () => {
  for (const [path, href] of [['/pages/home/', `${ORIGIN}/pages/home/`], ['/a//b', `${ORIGIN}/a//b`], ['/a/../../b?x=1', `${ORIGIN}/b?x=1`]] as [string, string][]) {
    assert.equal(pageUrl(ORIGIN, path).href, href);
    assert.equal(staysOnSite(path), true, path);
  }
});

test('a path that leads to another site, or cannot be read, is refused', () => {
  for (const path of ['//h/x', '/\\h/x', '/\t/h/x', '/\n/h/x', '//', '///h', '\\\\h/x', 'http://h/x', 'javascript:x', '//page.invalid/x', '//other.invalid/x']) {
    refused(() => pageUrl(ORIGIN, path), 'page-outside', `Not a page of this design: ${path}`, { path });
    assert.equal(staysOnSite(path), false, path);
  }
});

test('only an address below the origin itself is a page: no blob address, no user name', () => {
  for (const path of [`blob:${ORIGIN}/x`, 'http://u:p@localhost:4300/x', '//localhost:43001/x', '//localhost/x']) refused(() => pageUrl(ORIGIN, path), 'page-outside', `Not a page of this design: ${path}`, { path });
});

test('an origin that cannot be read is a defect, not a page outside the design', () => {
  assert.throws(() => pageUrl('x', '/a'), { name: 'TypeError' });
});
