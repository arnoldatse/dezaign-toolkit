// Rules of the commands that drive a browser (toolkit/tools/core/browser.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import { noBrowserError } from '../../dist/toolkit/tools/core/browser.mjs';
import { designError } from './helpers/refused.mts';

test('no browser found: the text of 0.1.x', () => {
  designError(noBrowserError(), 'browser-missing', 'No Chrome or Edge found: set DESIGN_BROWSER to the path of a Chromium-based browser');
});
