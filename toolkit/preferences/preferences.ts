// Preferences (design: design/pages/preferences, DC-001): the toolkit's language, appearance, toolbar, shortcuts.
// The `!`: an element or a data-* attribute read is the one of the markup written here (or in index.html) or of the selector
// just matched.
import { tt, translateTooling, TOOLKIT_LANGUAGES, toolkitLanguage } from '/lib/toolkit-i18n.js';
import { appearance, applyAppearance, button, esc, infoDialog, onSegmented, segmented, toast } from '/lib/ui.js';
import { PARTS, config, enabledParts, hiddenParts, startShell } from '/lib/shell.js';
import { shortcutsTable } from '/lib/toolbar-shortcuts.js';

const on = (key: string, fallback: string) => (localStorage.getItem(key) ?? fallback) === '1';
const row = (label: string, hint: string, control: string) => `<div class="tk-preferences__row"><div><p class="tk-preferences__label">${esc(label)}</p><p class="tk-text-muted">${esc(hint)}</p></div>${control}</div>`;
const toggle = (label: string, hint: string, key: string, checked: boolean) => `<label class="tk-preferences__row tk-preferences__switch-row"><span><span class="tk-preferences__label">${esc(label)}</span><span class="tk-text-muted tk-preferences__hint">${esc(hint)}</span></span><input type="checkbox" class="tk-preferences__switch" role="switch" data-setting="${key}"${checked ? ' checked' : ''}></label>`;

document.querySelector('.tk-preferences')!.innerHTML = `
  <header class="tk-preferences__header"><h1>${esc(tt('preferences.title'))}</h1><p class="tk-text-secondary">${esc(tt('preferences.lead'))}</p></header>
  <section class="tk-preferences__section" aria-labelledby="pref-interface">
    <h2 id="pref-interface">${esc(tt('preferences.interface'))}</h2>
    ${row(tt('preferences.language'), tt('preferences.language.hint'), `<select class="tk-input tk-preferences__control" data-language aria-label="${esc(tt('preferences.language'))}">${Object.entries(TOOLKIT_LANGUAGES).map(([code, name]) => `<option value="${code}"${code === toolkitLanguage ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select>`)}
    ${row(tt('preferences.appearance'), tt('preferences.appearance.hint'), segmented({ label: tt('preferences.appearance'), value: appearance(), size: 'sm', attrs: 'data-appearance', options: [{ value: 'dark', label: tt('preferences.appearance.dark'), icon: 'moon' }, { value: 'light', label: tt('preferences.appearance.light'), icon: 'sun' }, { value: 'system', label: tt('preferences.appearance.system'), icon: 'desktop' }] }))}
  </section>
  <section class="tk-preferences__section" aria-labelledby="pref-parts">
    <h2 id="pref-parts">${esc(tt('preferences.parts'))}</h2>
    <p class="tk-text-muted">${esc(tt('preferences.parts.hint'))}</p>
    ${enabledParts().map((part) => `<label class="tk-preferences__row tk-preferences__switch-row"><span><span class="tk-preferences__label">${esc(tt(`preferences.part.${part}`))}</span><span class="tk-text-muted tk-preferences__hint">${esc(tt(`preferences.part.${part}.hint`))}</span></span><input type="checkbox" class="tk-preferences__switch" role="switch" data-part="${part}"${hiddenParts().includes(part) ? '' : ' checked'}></label>`).join('')}
    ${PARTS.some((part) => !enabledParts().includes(part)) ? `<p class="tk-text-muted">${esc(tt('preferences.parts.off', { parts: PARTS.filter((part) => !enabledParts().includes(part)).map((part) => tt(`preferences.part.${part}`)).join(', ') }))}</p>` : ''}
  </section>
  <section class="tk-preferences__section" aria-labelledby="pref-toolbar">
    <h2 id="pref-toolbar">${esc(tt('preferences.toolbar'))}</h2>
    ${row(tt('preferences.toolbar.position'), tt('preferences.toolbar.position.hint'), segmented({ label: tt('preferences.toolbar.position'), value: localStorage.getItem('design.toolbar-position') ?? 'bottom', size: 'sm', attrs: 'data-position', options: [{ value: 'bottom', label: tt('preferences.toolbar.bottom') }, { value: 'top', label: tt('preferences.toolbar.top') }] }))}
    ${toggle(tt('preferences.toolbar.collapsed'), tt('preferences.toolbar.collapsed.hint'), 'design.toolbar-collapsed', on('design.toolbar-collapsed', '0'))}
    ${toggle(tt('preferences.toolbar.keys'), tt('preferences.toolbar.keys.hint'), 'design.toolbar-keys', localStorage.getItem('design.toolbar-keys') !== 'off')}
    ${row(tt('preferences.shortcuts'), tt('preferences.shortcuts.hint'), button({ label: tt('preferences.shortcuts.show'), icon: 'keyboard', attrs: 'data-shortcuts' }))}
  </section>
  <section class="tk-preferences__section" aria-labelledby="pref-project">
    <h2 id="pref-project">${esc(tt('preferences.project'))}</h2>
    <dl class="tk-preferences__facts">
      <dt>${esc(tt('preferences.project.name'))}</dt><dd>${esc(config.name)}</dd>
      <dt>${esc(tt('preferences.project.owner'))}</dt><dd>${esc(config.owner ?? '—')}</dd>
      <dt>${esc(tt('preferences.project.languages'))}</dt><dd>${esc(config.languages.join(', '))}</dd>
      <dt>${esc(tt('preferences.project.theme'))}</dt><dd>${esc(config.theme ?? 'base')}</dd>
      <dt>${esc(tt('preferences.project.folder'))}</dt><dd class="tk-mono">design/content/</dd>
    </dl>
    <p class="tk-text-muted">${esc(tt('preferences.project.hint'))}</p>
  </section>`;

const saved = () => toast(tt('preferences.saved'), { tone: 'info' });
document.querySelector('[data-language]')!.addEventListener('change', (event) => {
  localStorage.setItem('design.toolkit-lang', (event.target as HTMLSelectElement).value);
  location.reload();
});
onSegmented(document.querySelector('.tk-preferences')!, (value, group) => {
  if (group.matches('[data-appearance]')) {
    localStorage.setItem('design.toolkit-appearance', value);
    applyAppearance();
  }
  if (group.matches('[data-position]')) { localStorage.setItem('design.toolbar-position', value); localStorage.removeItem('design.toolbar-place'); }
  saved();
});
document.querySelector('.tk-preferences')!.addEventListener('change', (event) => {
  const part = (event.target as Element).closest<HTMLInputElement>('[data-part]');
  if (part) {
    const hidden = new Set(hiddenParts());
    if (part.checked) hidden.delete(part.dataset.part!);
    else hidden.add(part.dataset.part!);
    // at least one part stays shown
    if (enabledParts().every((name) => hidden.has(name))) {
      part.checked = true;
      return toast(tt('preferences.parts.last'), { tone: 'info' });
    }
    localStorage.setItem('design.hidden-parts', JSON.stringify([...hidden]));
    return location.reload(); // the navigation follows
  }
  const setting = (event.target as Element).closest<HTMLInputElement>('[data-setting]');
  if (!setting) return;
  if (setting.dataset.setting === 'design.toolbar-keys') localStorage.setItem('design.toolbar-keys', setting.checked ? 'on' : 'off');
  else localStorage.setItem(setting.dataset.setting!, setting.checked ? '1' : '0');
  saved();
});
document.querySelector('[data-shortcuts]')!.addEventListener('click', () => infoDialog({ heading: tt('shortcuts.heading'), body: shortcutsTable() }));
if (new URLSearchParams(location.search).get('state') === 'shortcuts') infoDialog({ heading: tt('shortcuts.heading'), body: shortcutsTable() });

startShell();
translateTooling();
