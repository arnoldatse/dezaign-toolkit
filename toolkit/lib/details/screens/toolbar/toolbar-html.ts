// The markup of the floating toolbar and of the card that introduces it.
// The `!`: the name of a language has a first letter.
import { esc, icon } from '../../dom/ui.js';
import { TOOLKIT_LANGUAGES, toolkitLanguage, tt } from '../../dom/toolkit-i18n.js';
import { MODES } from '../../../core/toolbar-mode.js';
import { BASE_THEME } from '../../../core/page-state.js';
import type { DesignConfig, Theme } from '../../../core/design-config.js';

export interface ToolbarContent {
  config: DesignConfig;
  language: string;
  states: string[];
  state: string | undefined;
  themes: Theme[];
  shownTheme: string;
  pagePath: string;
  /** what the page is called in the toolbar */
  name: string | undefined;
  /** the icon of what the page shows */
  kindIcon: 'component' | 'page';
  /** how many comments of the page are open */
  open: number;
  top: boolean;
}

const option = (value: string, label: string, selected: string | undefined) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`;

// A design language by its own name (fr: Français), else its code
function languageName(code: string) {
  try {
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code);
    return name ? name[0]!.toUpperCase() + name.slice(1) : code;
  } catch {
    return code;
  }
}

export function toolbarHtml({ config, language, states, state, themes, shownTheme, pagePath, name, kindIcon, open, top }: ToolbarContent): string {
  return `
    <button type="button" class="tk-floating-toolbar__restore" data-toolbar-toggle aria-label="${esc(tt('toolbar.expand'))}" title="${esc(tt('toolbar.expand'))}">${icon('logo', 'lg')}</button>
    <div class="tk-floating-toolbar__body">
      <button type="button" class="tk-floating-toolbar__grip" data-toolbar-grip aria-label="${esc(tt('toolbar.move'))}" title="${esc(tt('toolbar.move'))}">${icon('grip', 'sm')}</button>
      <div class="tk-floating-toolbar__group tk-floating-toolbar__context">
        <a class="tk-floating-toolbar__page" href="/?lang=${esc(language)}" title="${esc(tt('toolbar.back-to-board'))}">${icon(kindIcon, 'sm')}<span>${esc(name)}</span></a>
        <label class="tk-floating-toolbar__state">${icon('layers', 'sm')}<span class="tk-visually-hidden">${esc(tt('toolbar.state'))}</span>
          <select class="tk-floating-toolbar__select" data-state-select>${states.map((value) => option(value, value, state)).join('')}</select>
        </label>
      </div>
      <span class="tk-floating-toolbar__divider"></span>
      <div class="tk-floating-toolbar__modes" role="group" aria-label="${esc(tt('toolbar.modes'))}">${MODES.map((item) => `<button type="button" class="tk-floating-toolbar__mode" data-mode="${item.id}" aria-pressed="${item.id === 'preview'}" title="${esc(tt(item.label))} (${item.key})">${icon(item.icon)}<span class="tk-floating-toolbar__mode-label">${esc(tt(item.label))}</span><kbd class="tk-floating-toolbar__key">${item.key}</kbd></button>`).join('')}</div>
      <span class="tk-floating-toolbar__divider tk-floating-toolbar__save-divider"></span>
      <div class="tk-floating-toolbar__group tk-floating-toolbar__save" data-unsaved="0" hidden>
        <span class="tk-floating-toolbar__pending">${esc(tt('toolbar.unsaved.other', { n: 0 }))}</span>
        <button type="button" class="tk-button tk-button--ghost tk-button--sm" data-toolbar-discard disabled><span>${esc(tt('common.discard'))}</span></button>
        <button type="button" class="tk-button tk-button--primary tk-button--sm" data-toolbar-save disabled>${icon('check', 'sm')}<span>${esc(tt('common.save'))}</span></button>
      </div>
      <span class="tk-floating-toolbar__divider"></span>
      <div class="tk-floating-toolbar__group">
        <a class="tk-floating-toolbar__icon" href="/frame/?page=${encodeURIComponent(pagePath)}" aria-label="${esc(tt('toolbar.frame'))}" title="${esc(tt('toolbar.frame'))}">${icon('frame')}</a>
        <button type="button" class="tk-floating-toolbar__icon" data-page-comments aria-label="${esc(tt('toolbar.page-comments', { n: open }))}" title="${esc(tt('toolbar.page-comments', { n: open }))}">${icon('comment')}${open ? `<span class="tk-floating-toolbar__badge">${open}</span>` : ''}</button>
        <div class="tk-floating-toolbar__menu-host">
          <button type="button" class="tk-floating-toolbar__icon" data-toolbar-menu aria-expanded="false" aria-haspopup="dialog" aria-label="${esc(tt('toolbar.view'))}" title="${esc(tt('toolbar.view'))}">${icon('settings')}</button>
          <div class="tk-floating-toolbar__menu" role="dialog" aria-label="${esc(tt('toolbar.view'))}" hidden>
            <p class="tk-eyebrow">${esc(tt('toolbar.view'))}</p>
            <label class="tk-floating-toolbar__menu-row">${icon('globe', 'sm')}<span>${esc(tt('toolbar.design-language'))}</span><select class="tk-floating-toolbar__select" data-design-lang>${config.languages.map((code) => option(code, languageName(code), language)).join('')}</select></label>
            ${themes.length > 1 ? `<label class="tk-floating-toolbar__menu-row">${icon('themes', 'sm')}<span>${esc(tt('toolbar.theme'))}</span><select class="tk-floating-toolbar__select" data-theme-preview>${themes.map((theme) => option(theme.id, theme.id === (config.theme ?? BASE_THEME) ? `${theme.title} · ${tt('toolbar.theme.app')}` : theme.title, shownTheme)).join('')}</select></label>` : ''}
            <label class="tk-floating-toolbar__menu-row">${icon('settings', 'sm')}<span>${esc(tt('toolbar.toolkit-language'))}</span><select class="tk-floating-toolbar__select" data-toolkit-lang-select>${Object.entries(TOOLKIT_LANGUAGES).map(([code, label]) => option(code, label, toolkitLanguage)).join('')}</select></label>
            <hr class="tk-floating-toolbar__rule">
            <a class="tk-floating-toolbar__menu-row tk-floating-toolbar__menu-link" href="/preferences/">${icon('settings', 'sm')}<span>${esc(tt('toolbar.preferences'))}</span></a>
            <button type="button" class="tk-floating-toolbar__menu-row tk-floating-toolbar__menu-link" data-shortcuts>${icon('keyboard', 'sm')}<span>${esc(tt('toolbar.shortcuts'))}</span><kbd class="tk-kbd">?</kbd></button>
          </div>
        </div>
        <button type="button" class="tk-floating-toolbar__icon" data-toolbar-toggle aria-label="${esc(tt('toolbar.collapse'))}" title="${esc(tt('toolbar.collapse'))} (.)">${icon(top ? 'expand' : 'collapse')}</button>
      </div>
    </div>`;
}

export const coachHtml = (): string => `<p class="tk-eyebrow">${esc(tt('coach.eyebrow'))}</p><h2>${esc(tt('coach.title'))}</h2>
    <ul class="tk-coach__list">
      <li>${MODES.map(({ key }) => `<kbd class="tk-kbd">${key}</kbd>`).join('')}<span>${esc(tt('coach.modes'))}</span></li>
      <li><kbd class="tk-kbd">.</kbd><span>${esc(tt('coach.collapse'))}</span></li>
      <li><kbd class="tk-kbd">?</kbd><span>${esc(tt('coach.shortcuts'))}</span></li>
    </ul>
    <button type="button" class="tk-button tk-button--primary tk-button--sm" data-coach-ok><span>${esc(tt('coach.ok'))}</span></button>`;
