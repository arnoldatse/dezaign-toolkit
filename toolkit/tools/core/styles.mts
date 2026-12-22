// Pure rules of the style edits (Edit mode): which stylesheets, selectors, properties and values are editable, and how
// one declaration of a top-level rule is set. No I/O (app/styles reads and writes the file).
import { DesignError } from './errors.mjs';
import { CSS_VALUE } from './css.mjs';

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
  // `as`: the patterns read the values as texts, they do not prove they are (an array of one text passes too, as in 0.1.x)
  if (!FILE.test((file as string | undefined) ?? '')) throw new DesignError('style-file', `Not an editable stylesheet: ${file}`, { file });
  if (!SELECTOR.test((selector as string | undefined) ?? '')) throw new DesignError('style-selector', `Only a single class selector can be edited: ${selector}`, { selector });
  if (!PROPERTY.test((property as string | undefined) ?? '')) throw new DesignError('style-property', `Not a CSS property: ${property}`, { property });
  const clean = String(value ?? '').trim();
  if (clean && !CSS_VALUE.test(clean)) throw new DesignError('style-value', `Not an acceptable value: ${value}`, { value });
  // `as`: the three matched their patterns above, read as texts
  return { file, selector, property, value: clean } as Declaration;
}

/**
 * Set (or remove, when value is empty) one declaration of the top-level rule `selector { … }` of a stylesheet; add the rule when
 * missing. Returns the new stylesheet.
 */
export function editRule(text: string, selector: string, property: string, value: string, newline = '\n') {
  const rule = findTopLevelRule(text, selector);
  if (!rule) {
    if (!value) return text;
    const gap = text.endsWith(newline) || text === '' ? '' : newline;
    return `${text}${gap}${newline}${selector} {${newline}  ${property}: ${value};${newline}}${newline}`;
  }
  const body = text.slice(rule.open + 1, rule.close);
  const lines = body.split(/\r?\n/);
  const index = lines.findIndex((line) => new RegExp(`^\\s*${property}\\s*:`).test(line));
  if (index >= 0) {
    // `!`: `index` is the line found
    if (value) lines[index] = lines[index]!.replace(/^(\s*)[^:]+:.*$/, (_line, indent: string) => `${indent}${property}: ${value};`);
    else lines.splice(index, 1);
  } else if (value) {
    const last = lines.length - 1 - [...lines].reverse().findIndex((line) => line.trim() !== '');
    lines.splice(Math.max(last + 1, 1), 0, `  ${property}: ${value};`);
  }
  return text.slice(0, rule.open + 1) + lines.join(newline) + text.slice(rule.close);
}

// The first rule written exactly `selector {` at depth 0 (not inside @media or another block).
function findTopLevelRule(text: string, selector: string) {
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2);
      if (i < 0) break;
      i += 1;
      start = i + 1;
      continue;
    }
    if (char === '{') {
      if (depth === 0 && text.slice(start, i).trim() === selector) {
        let level = 1;
        for (let j = i + 1; j < text.length; j += 1) {
          if (text[j] === '{') level += 1;
          if (text[j] === '}') level -= 1;
          if (level === 0) return { open: i, close: j };
        }
        return null;
      }
      depth += 1;
      start = i + 1;
    } else if (char === '}') {
      depth -= 1;
      start = i + 1;
    } else if (char === ';' && depth === 0) start = i + 1;
  }
  return null;
}
