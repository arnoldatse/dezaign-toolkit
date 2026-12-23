import { defineComponent } from '/lib/component.js';
import type { StringKeys } from '../../i18n/keys.js';

// The application frame: a navigation to every page, and the page content.
// <ds-app-shell current="home"> …page content… </ds-app-shell>
export interface AppShellAttributes {
  current?: string;
}

interface NavigationEntry {
  id: string;
  href: `/pages/${string}/`;
  label: StringKeys;
}

const NAVIGATION: readonly NavigationEntry[] = [
  { id: 'home', href: '/pages/home/', label: 'nav.home' },
  { id: 'settings', href: '/pages/settings/', label: 'nav.settings' },
];

defineComponent<AppShellAttributes>('ds-app-shell', ({ attrs, slots }) => {
  const links = NAVIGATION.map((item) => {
    const current = item.id === attrs.current ? ' aria-current="page"' : '';
    return `<li><a class="app-shell__link" href="${item.href}"${current} data-i18n="${item.label}"></a></li>`;
  }).join('');
  return `
    <div class="app-shell">
      <nav class="app-shell__nav" data-i18n-attr="aria-label:nav.label">
        <p class="app-shell__brand" data-i18n="app.name"></p>
        <ul class="app-shell__links">${links}</ul>
      </nav>
      <main class="app-shell__content">${slots.default}</main>
    </div>`;
});
