// Preferences (design: design/pages/preferences, DC-001): the toolkit's language, appearance, toolbar, shortcuts.
// The `!`: an element or a data-* attribute read is the one of the markup written here (or in index.html) or of the selector
// just matched.
import { tt, translateTooling } from '../../dom/toolkit-i18n.js';
import { applyAppearance, infoDialog, onSegmented } from '../../dom/ui.js';
import { startShell } from '../../dom/shell.js';
import { shortcutsTable } from '../../dom/toolbar-shortcuts.js';
import { PreferencesViewModel } from '../../../app/preferences/view-model.js';
import type { Part } from '../../../core/design-parts.js';
import { notifier } from '../../dom/notifier.js';
import { TOOLBAR_SWITCH_KEYS } from '../../storage/browser-preferences.js';
import { preferences, session, shellSource } from '../design-session.js';
import { preferencesHtml } from './preferences-html.js';

const showShortcuts = () => infoDialog({ heading: tt('shortcuts.heading'), body: shortcutsTable() });

function listenToChoices(model: PreferencesViewModel, page: HTMLElement) {
  page.querySelector('[data-language]')!.addEventListener('change', (event) => model.chooseLanguage((event.target as HTMLSelectElement).value));
  onSegmented(page, (value, group) => {
    if (group.matches('[data-appearance]')) model.chooseAppearance(value);
    if (group.matches('[data-position]')) model.choosePosition(value);
  });
}

function listenToSwitches(model: PreferencesViewModel, page: HTMLElement) {
  page.addEventListener('change', (event) => {
    const part = (event.target as Element).closest<HTMLInputElement>('[data-part]');
    if (part) {
      // `as`: the data-part of the markup is a part
      if (!model.setPartShown(part.dataset.part as Part, part.checked)) part.checked = true;
      return;
    }
    const setting = (event.target as Element).closest<HTMLInputElement>('[data-setting]');
    if (!setting) return;
    if (setting.dataset.setting === TOOLBAR_SWITCH_KEYS.keys) model.setKeys(setting.checked);
    else model.setCollapsed(setting.checked);
  });
}

export function startPreferencesScreen(): void {
  const model = new PreferencesViewModel(session.config, { preferences, notifier });
  const page = document.querySelector<HTMLElement>('.tk-preferences')!;
  page.innerHTML = preferencesHtml({
    parts: model.parts(),
    offParts: model.offParts(),
    toolbarPosition: model.toolbarPosition(),
    toolbarCollapsed: model.toolbarCollapsed(),
    toolbarKeys: model.toolbarKeys(),
  }, session.config);
  model.reload.on(() => location.reload()); // the language, or the navigation that follows the parts
  model.appearanceChanged.on(() => applyAppearance());
  listenToChoices(model, page);
  listenToSwitches(model, page);
  page.querySelector('[data-shortcuts]')!.addEventListener('click', showShortcuts);
  if (new URLSearchParams(location.search).get('state') === 'shortcuts') showShortcuts();

  startShell(shellSource);
  translateTooling();
}
