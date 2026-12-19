// The port of the documents feature beyond the shared ones (toolkit/tools/app/ports.mjs): the list of the documents shows the
// day each one was last changed, which the DesignFiles port does not tell. Types only (JSDoc).

/**
 * When the files of the design were last changed.
 *
 * @typedef {object} FileDates
 * @property {(path: string) => Promise<string>} modifiedOn the UTC day ("YYYY-MM-DD") a file of the design (path relative to the
 *   design folder, with `/`) was last changed
 */

export {};
