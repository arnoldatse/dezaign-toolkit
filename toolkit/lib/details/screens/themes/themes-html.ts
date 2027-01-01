// The markup of the themes screen: the themes, the spaces and the token groups in the sidebar, the bar of the theme shown,
// a card per group with a row per token, and the choices of the fields.
import type { ThemeSpace, ThemesViewModel } from '../../../app/themes/view-model.js';
import { depthOf } from '../../../core/spaces.js';
import { choiceList, fullHex, isColor, pickerChoices } from '../../../core/theme-values.js';
import type { Choice } from '../../../core/theme-values.js';
import type { ReadToken, ReadTokenGroup } from '../../../core/token-levels.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { badge, button, esc, icon } from '../../dom/ui.js';

const spaceOption = (space: ThemeSpace, shown: string) => `<option value="${esc(space.id)}"${space.id === shown ? ' selected' : ''}>${'\u2003'.repeat(depthOf(space.id))}${esc(space.title)}</option>`;

export function sideHtml(model: ThemesViewModel, spaces: readonly ThemeSpace[]): string {
  return `
  ${spaces.length > 1 ? `<p class="tk-eyebrow tk-themes__side-title">${esc(tt('spaces.label'))}</p>
  <select class="tk-input tk-input--sm tk-themes__space" data-space aria-label="${esc(tt('spaces.label'))}">${spaces.map((item) => spaceOption(item, model.space)).join('')}</select>
  <p class="tk-text-muted tk-themes__space-hint">${esc(tt(model.space ? 'spaces.themes-hint' : 'spaces.themes-shared'))}</p>` : ''}
  <p class="tk-eyebrow tk-themes__side-title">${esc(tt('themes.list'))}</p>
  <ul class="tk-themes__themes">${model.themes.map((theme) => `<li><a class="tk-themes__theme" href="?theme=${esc(theme.id)}${model.spaceQuery}"${theme.id === model.current ? ' aria-current="true"' : ''}>${icon('themes', 'sm')}<span>${esc(theme.title)}</span>${theme.id === model.official ? badge(tt('themes.app-badge'), 'accent') : ''}</a></li>`).join('')}</ul>
  ${button({ label: tt('themes.new'), icon: 'plus', variant: 'ghost', size: 'sm', attrs: 'data-new' })}
  <p class="tk-eyebrow tk-themes__side-title">${esc(tt('themes.groups'))}</p>
  <nav class="tk-themes__groups" aria-label="${esc(tt('themes.groups'))}">${model.groups.map((group, index) => `<a href="#group-${index}">${esc(group.name)}<span>${group.tokens.length}</span></a>`).join('')}</nav>`;
}

export function barHtml(model: ThemesViewModel): string {
  const official = model.current === model.official;
  return `
  <div class="tk-themes__title"><h1>${esc(model.title)}</h1>${official ? badge(tt('themes.app-badge'), 'accent', true) : ''}<span class="tk-mono tk-text-muted">${esc(model.file)}</span></div>
  <div class="tk-search tk-themes__search"><span class="tk-search__icon">${icon('search', 'sm')}</span><input class="tk-input tk-input--sm" type="search" data-search placeholder="${esc(tt('themes.search'))}" aria-label="${esc(tt('themes.search'))}"></div>
  <div class="tk-themes__actions">
    ${button({ label: tt('themes.preview-everywhere'), icon: 'eye', variant: 'quiet', size: 'sm', attrs: `data-preview aria-pressed="${model.previewing}"` })}
    ${button({ label: tt('themes.duplicate'), icon: 'copy', variant: 'quiet', size: 'sm', attrs: 'data-new' })}
    ${button({ label: tt('themes.official'), icon: 'check', size: 'sm', attrs: `data-official${official ? ' disabled' : ''}` })}
  </div>`;
}

// name, value (alias or raw), resolved value
function rowHtml(model: ThemesViewModel, token: ReadToken): string {
  const value = model.valueOf(token);
  const own = model.mine.has(token.name);
  return `<li class="tk-themes__row${own ? ' tk-themes__row--mine' : ''}" data-name="${esc(token.name)}">
        <code class="tk-themes__name">${esc(token.name)}${own ? `<button type="button" class="tk-themes__reset" data-reset="${esc(token.name)}" title="${esc(tt('spaces.reset'))}">${esc(tt('spaces.own'))} ×</button>` : ''}</code>
        <span class="tk-themes__value">${isColor(value) ? `<input type="color" class="tk-themes__color" value="${esc(fullHex(value))}" data-color="${esc(token.name)}" aria-label="${esc(tt('themes.color', { name: token.name }))}">` : `<span class="tk-themes__swatch" data-swatch="${esc(token.name)}"></span>`}
          <input class="tk-input tk-input--sm tk-mono" data-token="${esc(token.name)}" value="${esc(value)}" list="tk-themes-${choiceList(token.name, value)}" aria-label="${esc(token.name)}"></span>
        <span class="tk-themes__resolved tk-mono tk-text-muted" data-resolved="${esc(token.name)}"></span>
      </li>`;
}

const groupHtml = (model: ThemesViewModel, group: ReadTokenGroup, index: number) => `
  <details class="tk-group tk-themes__group" id="group-${index}" open>
    <summary class="tk-group__title">${icon('chevron-right', 'sm').replace('tk-icon ', 'tk-icon tk-group__chevron ')}<span>${esc(group.name)}</span><span class="tk-group__count">${group.tokens.length}</span></summary>
    <ul class="tk-themes__rows">${group.tokens.map((token) => rowHtml(model, token)).join('')}</ul>
  </details>`;

const choicesHtml = (choices: Choice[]) => choices.map(({ name, value }) => `<option value="var(${esc(name)})">${esc(value)}</option>`).join('');

export function tokensHtml(model: ThemesViewModel): string {
  const choices = pickerChoices(model.groups, model.own);
  return `<div class="tk-themes__tokens">${model.groups.map((group, index) => groupHtml(model, group, index)).join('')}</div>
  <datalist id="tk-themes-colors">${choicesHtml(choices.colors)}</datalist>
  <datalist id="tk-themes-sizes">${choicesHtml(choices.sizes)}</datalist>
  <div class="tk-empty-state" data-no-match hidden><span class="tk-empty-state__icon">${icon('search', 'lg')}</span><h2>${esc(tt('themes.no-match.title'))}</h2><p class="tk-text-secondary">${esc(tt('themes.no-match.hint'))}</p></div>`;
}

export const pageOptionsHtml = (pages: readonly { path: string; label: string }[]): string => pages.map(({ path, label }) => `<option value="${path}">${esc(label)}</option>`).join('');
