// The address of a page of the design on the local server. A path comes from a file of the design (a comment, a space, a
// scenario): it must not lead to another site (`//host`, `/\host`). Pure.
import { DesignError } from './errors.mjs';

/** The error of a path that leads out of the design. */
export const pageOutsideError = (path: string) => new DesignError('page-outside', `Not a page of this design: ${path}`, { path });

// the address of `path` on `origin`, or null when it cannot be read or is not below the origin itself (another site, a
// `blob:` address, a user name in front of the host)
function addressOn(origin: string, path: string): URL | null {
  // outside the `try`: an origin that cannot be read is a defect, not a page outside the design
  const site = new URL(origin).origin;
  let url: URL;
  try {
    url = new URL(path, origin);
  } catch {
    return null;
  }
  return url.href.startsWith(`${site}/`) ? url : null;
}

// two made-up sites: a path that names one of them leaves the other
const ANY_SITES = Object.freeze(['http://page.invalid', 'http://other.invalid']);
/** Whether a path stays on the site it is opened on, whatever that site is. */
export const staysOnSite = (path: string) => ANY_SITES.every((site) => addressOn(site, path) !== null);

/** The address of a page on `origin` (the server's); throws `pageOutsideError` when the path leads elsewhere. */
export function pageUrl(origin: string, path: string): URL {
  const url = addressOn(origin, path);
  if (!url) throw pageOutsideError(path);
  return url;
}
