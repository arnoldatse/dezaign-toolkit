// Where the toolkit's dialogs and toasts go, and the appearance of the toolkit (dark or light).
//   setUiRoot(root)                       where dialogs and toasts go (a shadow root on the design's pages)
//   applyAppearance(element)              dark, light or the system's, from the preferences (localStorage)

import { TOOLKIT_KEYS } from '../storage/browser-preferences.js';

export let uiRoot: HTMLElement = document.body;
export function setUiRoot(root: HTMLElement) {
  uiRoot = root;
}

// -- appearance of the toolkit: dark (default), light, or the system's; kept in this browser
export const appearance = () => localStorage.getItem(TOOLKIT_KEYS.appearance) ?? 'dark';
export function applyAppearance(element: HTMLElement = document.documentElement) {
  const chosen = appearance();
  const light = chosen === 'light' || (chosen === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
  if (light) element.dataset.tkAppearance = 'light';
  else delete element.dataset.tkAppearance;
}
