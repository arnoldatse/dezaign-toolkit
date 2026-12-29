// The stylesheets a page of a design gets (lib/runtime.ts): the shared themes, then those of each space of its chain.
import { levelStyles } from '../../../core/page-state.js';
import type { LevelSheets } from '../../../core/page-state.js';

/** Links them; gives one promise per stylesheet of a space, kept once it is loaded or has failed. */
export function linkStyles(levels: readonly LevelSheets[], themes: readonly { id: string }[]): Promise<unknown>[] {
  // Themes (/themes/): every theme stylesheet is loaded
  for (const theme of themes) document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="/tokens/themes/${theme.id}.css">`);
  const loading: Promise<unknown>[] = [];
  const linkStyle = (href: string, after?: Element | null) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    loading.push(new Promise((done) => {
      link.addEventListener('load', done, { once: true });
      link.addEventListener('error', done, { once: true });
    }));
    if (after) after.after(link);
    else document.head.append(link);
    return link;
  };
  // each space's tokens, components' styles and styles go right after the shared ones, before the page's own stylesheet;
  // its themes after the shared themes
  let anchor = document.querySelector('link[href="/styles/base.css"]') ?? document.querySelector('link[href="/tokens/tokens.css"]');
  for (const level of levels) {
    const sheets = levelStyles(level, themes);
    for (const href of sheets.styles) anchor = linkStyle(href, anchor);
    for (const href of sheets.themes) linkStyle(href);
  }
  return loading;
}
