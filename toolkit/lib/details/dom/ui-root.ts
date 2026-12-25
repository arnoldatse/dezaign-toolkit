// Where the toolkit's dialogs and toasts go, and the appearance of the toolkit (dark or light).
//   setUiRoot(root)                       where dialogs and toasts go (a shadow root on the design's pages)
//   applyAppearance(element)              dark, light or the system's, from the preferences (localStorage)

export let uiRoot: HTMLElement = document.body;
export function setUiRoot(root: HTMLElement) {
  uiRoot = root;
}

// -- appearance of the toolkit: dark (default), light, or the system's; kept in this browser
// the key is that of details/storage/browser-preferences.ts, written here too: this module also loads on the pages of a design
// (ADR-0001, amendment DT-19b)
export const appearance = () => localStorage.getItem('design.toolkit-appearance') ?? 'dark';
export function applyAppearance(element: HTMLElement = document.documentElement) {
  const chosen = appearance();
  const light = chosen === 'light' || (chosen === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
  if (light) element.dataset.tkAppearance = 'light';
  else delete element.dataset.tkAppearance;
}
