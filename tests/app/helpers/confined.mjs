// The confinement the DesignFiles and ToolkitFiles ports promise (toolkit/tools/app/ports.mjs, ADR-0001 D6), checked by the
// in-memory fakes on every call: a path is written with `/`, has no leading slash, no empty segment, no `.`, no `..` and no
// backslash; the root is ''. Anything else is refused with a plain Error, as an adapter would refuse it.

/** The path when the ports allow it, else an Error('Path not allowed: <path>'). */
export function confined(path) {
  const allowed = path === '' || (typeof path === 'string' && !path.includes('\\') && path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..'));
  if (!allowed) throw new Error(`Path not allowed: ${String(path)}`);
  return path;
}
