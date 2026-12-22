// Pure rules of the commands that drive a browser (shoot, anchors): the error when none is found. No I/O (the Browser adapter
// launches it: details/browser/playwright.mjs).
import { DesignError } from './errors.mjs';

/** The error when no Chromium-based browser can be launched (the wording is the user-facing text of 0.1.x). */
export const noBrowserError = () => new DesignError('browser-missing', 'No Chrome or Edge found: set DESIGN_BROWSER to the path of a Chromium-based browser');
