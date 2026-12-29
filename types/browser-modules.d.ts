// What the TypeScript of the toolkit uses in a page and nothing declares. Types only, for the build project.

// The registry of a design's components, imported by the runtime by its public address: a file of the design, not of the
// toolkit. An ambient module cannot be named by a path that starts with "/", so this is a pattern; its star is at the end.
declare module '/components/index.js*' {}

// the measure overlay of toolkit/lib/details/screens/modes/measure-mode.ts, when the page has it
interface Window {
  designMeasure?: (selector: string) => unknown;
  /** what a page still loads: the screenshots wait for it */
  designPending?: Promise<unknown>[];
}
