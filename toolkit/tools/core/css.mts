// The CSS value that the Edit mode and the themes page accept: one to 300 characters, none of ; { } < > \ nor NUL (it could not close a
// declaration, open a rule or a tag, or escape), and every quote, comment and bracket closed (it could not swallow what
// follows it). Each rule keeps its own error code. No I/O.
import { isSelfContained } from './css-reader.mjs';

// one to 300 characters, none of those above
const CSS_VALUE = /^[^;{}<>\\\0]{1,300}$/;

/** Whether a value (already trimmed) is acceptable: it can be written in a stylesheet. */
export const isCssValue = (value: string) => CSS_VALUE.test(value) && isSelfContained(value);
