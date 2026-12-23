// The browser modules of the toolkit that the end-to-end tests import inside a page, by their public address: only what the
// tests use. Types only: toolkit/lib is not converted yet (DT-19b removes each declaration when it converts its module). Kept
// out of types/, which the build of the package reads.

declare module '/lib/toolkit-i18n.js*' {
  export function tt(key: string, args?: Record<string, unknown>): string;
}

declare module '/lib/component.js*' {
  // slots has no prototype: "constructor" is a slot like any other name
  type Slots = { readonly constructor: string; readonly [name: string]: string };
  export function defineComponent(name: string, render: (view: { slots: Slots }) => string): void;
}

declare module '/lib/ui.js*' {
  // TONE has no prototype: "constructor" is a status it does not have
  export const TONE: { readonly constructor?: string; readonly [status: string]: string | undefined };
  export function badge(text: string, tone?: string): string;
}
