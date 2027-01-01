// The markup of the preferences: the toolkit's language and appearance, the parts, the toolbar and what design.json says of
// the project.
import type { DesignConfig } from '../../../core/design-config.js';
import type { Part } from '../../../core/design-parts.js';
import { BASE_THEME } from '../../../core/page-state.js';
import { TOOLKIT_LANGUAGES, toolkitLanguage, tt } from '../../dom/toolkit-i18n.js';
import { appearance, button, esc, segmented } from '../../dom/ui.js';
import { TOOLBAR_SWITCH_KEYS } from '../../storage/browser-preferences.js';

/** What the page shows of the person's preferences. */
export interface PreferencesShown {
  parts: { part: Part; shown: boolean }[];
  /** the parts the project turns off */
  offParts: Part[];
  toolbarPosition: string;
  toolbarCollapsed: boolean;
  toolbarKeys: boolean;
}

const row = (label: string, hint: string, control: string) => `<div class="tk-preferences__row"><div><p class="tk-preferences__label">${esc(label)}</p><p class="tk-text-muted">${esc(hint)}</p></div>${control}</div>`;
const toggle = (label: string, hint: string, key: string, checked: boolean) => `<label class="tk-preferences__row tk-preferences__switch-row"><span><span class="tk-preferences__label">${esc(label)}</span><span class="tk-text-muted tk-preferences__hint">${esc(hint)}</span></span><input type="checkbox" class="tk-preferences__switch" role="switch" data-setting="${key}"${checked ? ' checked' : ''}></label>`;

const interfaceHtml = () => `<section class="tk-preferences__section" aria-labelledby="pref-interface">
    <h2 id="pref-interface">${esc(tt('preferences.interface'))}</h2>
    ${row(tt('preferences.language'), tt('preferences.language.hint'), `<select class="tk-input tk-preferences__control" data-language aria-label="${esc(tt('preferences.language'))}">${Object.entries(TOOLKIT_LANGUAGES).map(([code, name]) => `<option value="${code}"${code === toolkitLanguage ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select>`)}
    ${row(tt('preferences.appearance'), tt('preferences.appearance.hint'), segmented({ label: tt('preferences.appearance'), value: appearance(), size: 'sm', attrs: 'data-appearance', options: [{ value: 'dark', label: tt('preferences.appearance.dark'), icon: 'moon' }, { value: 'light', label: tt('preferences.appearance.light'), icon: 'sun' }, { value: 'system', label: tt('preferences.appearance.system'), icon: 'desktop' }] }))}
  </section>`;

const partHtml = ({ part, shown }: { part: Part; shown: boolean }) => `<label class="tk-preferences__row tk-preferences__switch-row"><span><span class="tk-preferences__label">${esc(tt(`preferences.part.${part}`))}</span><span class="tk-text-muted tk-preferences__hint">${esc(tt(`preferences.part.${part}.hint`))}</span></span><input type="checkbox" class="tk-preferences__switch" role="switch" data-part="${part}"${shown ? ' checked' : ''}></label>`;

const partsHtml = ({ parts, offParts }: PreferencesShown) => `<section class="tk-preferences__section" aria-labelledby="pref-parts">
    <h2 id="pref-parts">${esc(tt('preferences.parts'))}</h2>
    <p class="tk-text-muted">${esc(tt('preferences.parts.hint'))}</p>
    ${parts.map(partHtml).join('')}
    ${offParts.length ? `<p class="tk-text-muted">${esc(tt('preferences.parts.off', { parts: offParts.map((part) => tt(`preferences.part.${part}`)).join(', ') }))}</p>` : ''}
  </section>`;

const toolbarHtml = ({ toolbarPosition, toolbarCollapsed, toolbarKeys }: PreferencesShown) => `<section class="tk-preferences__section" aria-labelledby="pref-toolbar">
    <h2 id="pref-toolbar">${esc(tt('preferences.toolbar'))}</h2>
    ${row(tt('preferences.toolbar.position'), tt('preferences.toolbar.position.hint'), segmented({ label: tt('preferences.toolbar.position'), value: toolbarPosition, size: 'sm', attrs: 'data-position', options: [{ value: 'bottom', label: tt('preferences.toolbar.bottom') }, { value: 'top', label: tt('preferences.toolbar.top') }] }))}
    ${toggle(tt('preferences.toolbar.collapsed'), tt('preferences.toolbar.collapsed.hint'), TOOLBAR_SWITCH_KEYS.collapsed, toolbarCollapsed)}
    ${toggle(tt('preferences.toolbar.keys'), tt('preferences.toolbar.keys.hint'), TOOLBAR_SWITCH_KEYS.keys, toolbarKeys)}
    ${row(tt('preferences.shortcuts'), tt('preferences.shortcuts.hint'), button({ label: tt('preferences.shortcuts.show'), icon: 'keyboard', attrs: 'data-shortcuts' }))}
  </section>`;

const projectHtml = (config: DesignConfig) => `<section class="tk-preferences__section" aria-labelledby="pref-project">
    <h2 id="pref-project">${esc(tt('preferences.project'))}</h2>
    <dl class="tk-preferences__facts">
      <dt>${esc(tt('preferences.project.name'))}</dt><dd>${esc(config.name)}</dd>
      <dt>${esc(tt('preferences.project.owner'))}</dt><dd>${esc(config.owner ?? '—')}</dd>
      <dt>${esc(tt('preferences.project.languages'))}</dt><dd>${esc(config.languages.join(', '))}</dd>
      <dt>${esc(tt('preferences.project.theme'))}</dt><dd>${esc(config.theme ?? BASE_THEME)}</dd>
      <dt>${esc(tt('preferences.project.folder'))}</dt><dd class="tk-mono">design/content/</dd>
    </dl>
    <p class="tk-text-muted">${esc(tt('preferences.project.hint'))}</p>
  </section>`;

export const preferencesHtml = (shown: PreferencesShown, config: DesignConfig) => `
  <header class="tk-preferences__header"><h1>${esc(tt('preferences.title'))}</h1><p class="tk-text-secondary">${esc(tt('preferences.lead'))}</p></header>
  ${interfaceHtml()}
  ${partsHtml(shown)}
  ${toolbarHtml(shown)}
  ${projectHtml(config)}`;
