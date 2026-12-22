// The confinement the DesignFiles and ToolkitFiles ports promise (toolkit/tools/app/ports.mjs, ADR-0001 D6), checked by the
// in-memory fakes on every call: a path is written with `/`, has no leading slash, no empty segment, no `.`, no `..` and no
// backslash; the root is ''. Anything else is refused with a plain Error, as an adapter would refuse it.
import { isPortPath } from '../../../dist/toolkit/tools/core/layout.mjs';

/** The path when the ports allow it, else an Error('Path not allowed: <path>'). */
export function confined(path) {
  if (typeof path !== 'string' || !isPortPath(path)) throw new Error(`Path not allowed: ${String(path)}`);
  return path;
}
