// Pure rules of the style edits (Edit mode): which stylesheets, selectors, properties and values are editable, and how
// one declaration of a top-level rule is set. No I/O (app/styles reads and writes the file).
import { DesignError } from './errors.mjs';
import { isCssValue } from './css.mjs';
import { preludeOf, rulesIn } from './css-reader.mjs';
import { appendRule, removeDeclarations, setDeclaration } from './css-writer.mjs';

/** One declaration of a stylesheet of the design, checked. */
export interface Declaration {
  file: string;
  selector: string;
  property: string;
  /** '' removes the declaration */
  value: string;
}

// a stylesheet of the shared space, or of a space (client/web/pages/home/page.css)
const FILE = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*(pages\/[\w-]+\/page\.css|components\/[\w-]+\/[\w-]+\.css|styles\/[\w-]+\.css)$/;
const SELECTOR = /^\.[A-Za-z][\w-]*$/;
const PROPERTY = /^-?[a-z][a-z-]*$/;

/** Checks a declaration request and returns it cleaned. */
export function checkDeclaration({ file, selector, property, value }: { file?: unknown; selector?: unknown; property?: unknown; value?: unknown }): Declaration {
  // the type first: a pattern reads an array of one text as this text, and the names are then compared as texts
  if (typeof file !== 'string' || !FILE.test(file)) throw new DesignError('style-file', `Not an editable stylesheet: ${file}`, { file });
  if (typeof selector !== 'string' || !SELECTOR.test(selector)) throw new DesignError('style-selector', `Only a single class selector can be edited: ${selector}`, { selector });
  if (typeof property !== 'string' || !PROPERTY.test(property)) throw new DesignError('style-property', `Not a CSS property: ${property}`, { property });
  const clean = String(value ?? '').trim();
  if (clean && !isCssValue(clean)) throw new DesignError('style-value', `Not an acceptable value: ${value}`, { value });
  return { file, selector, property, value: clean };
}

/**
 * Set (or remove, when value is empty) one declaration of the first top-level rule `selector { … }` of a stylesheet (not one
 * inside @media or another block); add the rule when missing. Returns the new stylesheet; `path` words the refusal of a
 * stylesheet that cannot be read safely.
 */
export function editRule(text: string, path: string, { selector, property, value }: Pick<Declaration, 'selector' | 'property' | 'value'>) {
  const sheet = { path, text };
  const rule = rulesIn(sheet).find((item) => preludeOf(sheet, item) === selector);
  if (!rule) return value ? appendRule(sheet, selector, property, value) : text;
  return value ? setDeclaration(sheet, rule, property, value) : removeDeclarations(sheet, [rule], property);
}
