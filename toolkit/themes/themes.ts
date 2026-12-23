// Themes (design: design/pages/themes, DC-001): see and edit the tokens of a theme, preview a page in it, duplicate a theme,
// preview it everywhere in this browser, make it the application's. Writes go through /__themes (tools/app/themes/).
// In a space (?space=client/web, lib/spaces.js) the values shown are those its pages get; a change gives the token this
// space's own value (in its tokens/ files), Reset removes it (the inherited value shows again).
// The `!`: an element or a data-* attribute read is the one of the markup written here (or in index.html) or of the selector
// just matched; the theme shown is one of the list (checked); a primitive's value is asked only for a name of its group;
// `saved` holds a value for every field of a token, and a name saved is one of them; the dialog's field is in its .tk-dialog.
import { readSheet, readTokens } from '/lib/tokens.js';
import { parseTokens } from '/lib/core/tokens.js';
import { tt, translateTooling } from '/lib/toolkit-i18n.js';
import { badge, button, confirmDialog, dialogField, esc, icon, promptDialog, toast } from '/lib/ui.js';
import { config, designLanguage, spaces, startShell } from '/lib/shell.js';
import { chainOf, dirOf, pagePath, spaceOf, specPath } from '/lib/spaces.js';
import type { ReadToken } from '/lib/tokens.js';
import type { CreateThemeInput, SetApplicationThemeInput, SetTokenInput } from '../tools/app/themes/use-cases.mjs';

/** The body of a request to /__themes, by method; the answer is not read, but for why it was refused. */
type ThemeRequest = { PATCH: SetTokenInput; POST: CreateThemeInput; PUT: SetApplicationThemeInput };

const themes = [{ id: 'base', title: tt('themes.base') }, ...(config.themes ?? [])];
const official = config.theme ?? 'base';
const params = new URLSearchParams(location.search);
let current = params.get('theme') ?? localStorage.getItem('design.theme') ?? official;
if (!themes.some((theme) => theme.id === current)) current = 'base';
let space = params.get('space') ?? '';
if (!spaces.some((item) => item.id === space)) space = '';
const fileOf = (id: string) => (id === 'base' ? `${dirOf(space)}tokens/tokens.css` : `${dirOf(space)}tokens/themes/${id}.css`);
const previewed = () => localStorage.getItem('design.theme') ?? official;
const $ = (selector: string) => document.querySelector<HTMLElement>(selector);
const frame = $('.tk-themes__screen iframe') as HTMLIFrameElement;

// The values: the base files of the space's chain, then the theme's own values over them (the shared theme's, then each
// space's); "mine": the tokens this space gives its own value
const groups = await readTokens(space);
async function readValues(url: string) {
  const tokens = parseTokens(await readSheet(url)).flatMap((group) => group.tokens);
  return new Map(tokens.map((token) => [token.name, token.value]));
}
const own = new Map<string, string>();
const mine = new Set<string>();
if (current === 'base') groups.flatMap((group) => group.tokens).filter((token) => space && token.from === space).forEach((token) => mine.add(token.name));
else {
  for (const level of chainOf(space)) {
    const values = await readValues(`/${dirOf(level)}tokens/themes/${current}.css`);
    values.forEach((value, name) => own.set(name, value));
    if (level && level === space) values.forEach((value, name) => mine.add(name));
  }
}
const valueOf = (token: ReadToken) => own.get(token.name) ?? token.value;

// -- sidebar: the themes, New theme, the token groups
const spaceQuery = space ? `&space=${encodeURIComponent(space)}` : '';
$('.tk-themes__side')!.innerHTML = `
  ${spaces.length > 1 ? `<p class="tk-eyebrow tk-themes__side-title">${esc(tt('spaces.label'))}</p>
  <select class="tk-input tk-input--sm tk-themes__space" data-space aria-label="${esc(tt('spaces.label'))}">${spaces.map((item) => `<option value="${esc(item.id)}"${item.id === space ? ' selected' : ''}>${'\u2003'.repeat(item.id ? item.id.split('/').length : 0)}${esc(item.title)}</option>`).join('')}</select>
  <p class="tk-text-muted tk-themes__space-hint">${esc(tt(space ? 'spaces.themes-hint' : 'spaces.themes-shared'))}</p>` : ''}
  <p class="tk-eyebrow tk-themes__side-title">${esc(tt('themes.list'))}</p>
  <ul class="tk-themes__themes">${themes.map((theme) => `<li><a class="tk-themes__theme" href="?theme=${esc(theme.id)}${spaceQuery}"${theme.id === current ? ' aria-current="true"' : ''}>${icon('themes', 'sm')}<span>${esc(theme.title)}</span>${theme.id === official ? badge(tt('themes.app-badge'), 'accent') : ''}</a></li>`).join('')}</ul>
  ${button({ label: tt('themes.new'), icon: 'plus', variant: 'ghost', size: 'sm', attrs: 'data-new' })}
  <p class="tk-eyebrow tk-themes__side-title">${esc(tt('themes.groups'))}</p>
  <nav class="tk-themes__groups" aria-label="${esc(tt('themes.groups'))}">${groups.map((group, index) => `<a href="#group-${index}">${esc(group.name)}<span>${group.tokens.length}</span></a>`).join('')}</nav>`;

// -- bar: the theme shown, its file, search, actions
const title = themes.find((theme) => theme.id === current)!.title;
$('.tk-themes__bar')!.innerHTML = `
  <div class="tk-themes__title"><h1>${esc(title)}</h1>${current === official ? badge(tt('themes.app-badge'), 'accent', true) : ''}<span class="tk-mono tk-text-muted">${esc(fileOf(current))}</span></div>
  <div class="tk-search tk-themes__search"><span class="tk-search__icon">${icon('search', 'sm')}</span><input class="tk-input tk-input--sm" type="search" data-search placeholder="${esc(tt('themes.search'))}" aria-label="${esc(tt('themes.search'))}"></div>
  <div class="tk-themes__actions">
    ${button({ label: tt('themes.preview-everywhere'), icon: 'eye', variant: 'quiet', size: 'sm', attrs: `data-preview aria-pressed="${localStorage.getItem('design.theme') === current}"` })}
    ${button({ label: tt('themes.duplicate'), icon: 'copy', variant: 'quiet', size: 'sm', attrs: 'data-new' })}
    ${button({ label: tt('themes.official'), icon: 'check', size: 'sm', attrs: `data-official${current === official ? ' disabled' : ''}` })}
  </div>`;

// -- the tokens: one card per group; a row per token: name, value (alias or raw), resolved value
const isColor = (value: string) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value);
// The picker of a value (a list under the field): the primitives, by kind, and the spacing, radius and type tokens
const primitiveGroup = groups.find((group) => /primitive/i.test(group.name));
const primitives = (primitiveGroup?.tokens ?? []).map((token) => token.name);
const primitiveValue = (name: string) => valueOf(primitiveGroup!.tokens.find((token) => token.name === name)!);
const fullHex = (value: string) => (value.length === 4 ? `#${[...value.slice(1)].map((c) => c + c).join('')}` : value);
$('.tk-themes__main')!.innerHTML = `<div class="tk-themes__tokens">${groups.map((group, index) => `
  <details class="tk-group tk-themes__group" id="group-${index}" open>
    <summary class="tk-group__title">${icon('chevron-right', 'sm').replace('tk-icon ', 'tk-icon tk-group__chevron ')}<span>${esc(group.name)}</span><span class="tk-group__count">${group.tokens.length}</span></summary>
    <ul class="tk-themes__rows">${group.tokens.map((token) => {
      const value = valueOf(token);
      return `<li class="tk-themes__row${mine.has(token.name) ? ' tk-themes__row--mine' : ''}" data-name="${esc(token.name)}">
        <code class="tk-themes__name">${esc(token.name)}${mine.has(token.name) ? `<button type="button" class="tk-themes__reset" data-reset="${esc(token.name)}" title="${esc(tt('spaces.reset'))}">${esc(tt('spaces.own'))} ×</button>` : ''}</code>
        <span class="tk-themes__value">${isColor(value) ? `<input type="color" class="tk-themes__color" value="${esc(fullHex(value))}" data-color="${esc(token.name)}" aria-label="${esc(tt('themes.color', { name: token.name }))}">` : `<span class="tk-themes__swatch" data-swatch="${esc(token.name)}"></span>`}
          <input class="tk-input tk-input--sm tk-mono" data-token="${esc(token.name)}" value="${esc(value)}" list="tk-themes-${isColor(value) || /color|^--(gray|blue|red|green|white|black)/.test(token.name) ? 'colors' : 'sizes'}" aria-label="${esc(token.name)}"></span>
        <span class="tk-themes__resolved tk-mono tk-text-muted" data-resolved="${esc(token.name)}"></span>
      </li>`;
    }).join('')}</ul>
  </details>`).join('')}</div>
  <datalist id="tk-themes-colors">${primitives.filter((name) => isColor(primitiveValue(name))).map((name) => `<option value="var(${esc(name)})">${esc(primitiveValue(name))}</option>`).join('')}</datalist>
  <datalist id="tk-themes-sizes">${primitives.filter((name) => !isColor(primitiveValue(name))).map((name) => `<option value="var(${esc(name)})">${esc(primitiveValue(name))}</option>`).join('')}${groups.flatMap((group) => group.tokens).filter((token) => /^--(space|radius|font-size)/.test(token.name)).map((token) => `<option value="var(${esc(token.name)})">${esc(valueOf(token))}</option>`).join('')}</datalist>
  <div class="tk-empty-state" data-no-match hidden><span class="tk-empty-state__icon">${icon('search', 'lg')}</span><h2>${esc(tt('themes.no-match.title'))}</h2><p class="tk-text-secondary">${esc(tt('themes.no-match.hint'))}</p></div>`;

// The resolved values and swatches, computed in the preview (the page shown in this theme)
function resolveAll() {
  const style = getComputedStyle(frame.contentDocument?.documentElement ?? document.documentElement);
  document.querySelectorAll<HTMLElement>('[data-resolved]').forEach((element) => {
    const name = element.dataset.resolved!;
    const value = style.getPropertyValue(name).trim();
    element.textContent = value && value !== ($(`[data-token="${CSS.escape(name)}"]`) as HTMLInputElement).value ? value.slice(0, 32) : '';
  });
  document.querySelectorAll<HTMLElement>('[data-swatch]').forEach((swatch) => {
    const value = style.getPropertyValue(swatch.dataset.swatch!).trim();
    swatch.hidden = !CSS.supports('color', value);
    swatch.style.setProperty('--tk-themes-swatch', value);
  });
}

// -- writes: one at a time, since the server rewrites the whole file; a failed one does not hold up the next
let writes: Promise<unknown> = Promise.resolve();
function inTurn<Result>(work: () => Result | PromiseLike<Result>) {
  const turn = writes.then(work);
  writes = turn.catch(() => {});
  return turn;
}

// null when the server accepted the write, else why not: its text, or why it could not be reached
async function refusalOf<Method extends keyof ThemeRequest>(method: Method, body: ThemeRequest[Method]): Promise<string | null> {
  try {
    const response = await fetch('/__themes', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return response.ok ? null : await response.text();
  } catch (error) {
    return (error as Error).message;
  }
}

// no root while the preview is loading
const preview = (name: string, value: string) => frame.contentDocument?.documentElement?.style.setProperty(name, value);
const shows = (name: string, value: string) => ($(`[data-token="${CSS.escape(name)}"]`) as HTMLInputElement).value === value;

// -- a change shows at once in the preview, and is saved into the theme's file (Undo puts the old value back)
function save(name: string, value: string, isUndo = false): Promise<void> {
  preview(name, value);
  return inTurn(async () => {
    const refusal = await refusalOf('PATCH', { theme: current, name, value, space });
    if (refusal !== null) {
      // a refused Undo: the field goes back to what the file holds
      if (isUndo && shows(name, value)) {
        setField(name, saved.get(name)!);
        preview(name, saved.get(name)!);
      }
      return toast(tt('themes.not-saved', { error: refusal }), { tone: 'danger' });
    }
    // what Undo of this change puts back: the value saved until now, never one that was refused
    const before = saved.get(name)!;
    saved.set(name, value);
    // again: a page loaded meanwhile may have read the file as it was
    if (shows(name, value)) preview(name, value);
    resolveAll();
    if (space) $(`.tk-themes__row[data-name="${CSS.escape(name)}"]`)?.classList.add('tk-themes__row--mine');
    // the shared space takes no empty value: there is nothing Undo could write
    const canUndo = !isUndo && (before !== '' || space !== '');
    toast(tt('themes.saved', { name, file: fileOf(current) }), {
      action: canUndo ? { label: tt('common.undo'), run: () => {
        setField(name, before);
        return save(name, before, true);
      } } : undefined,
    });
  });
}
const setField = (name: string, value: string) => {
  ($(`[data-token="${CSS.escape(name)}"]`) as HTMLInputElement).value = value;
  const color = $(`[data-color="${CSS.escape(name)}"]`) as HTMLInputElement | null;
  if (color && isColor(value)) color.value = fullHex(value);
};
const saved = new Map([...document.querySelectorAll<HTMLInputElement>('[data-token]')].map((field) => [field.dataset.token!, field.value]));
$('.tk-themes__main')!.addEventListener('change', (event) => {
  const field = (event.target as Element).closest<HTMLInputElement>('[data-token], [data-color]');
  if (!field) return;
  const name = field.dataset.token ?? field.dataset.color!;
  const value = field.dataset.color ? field.value : field.value.trim();
  setField(name, value);
  save(name, value);
});

// -- search by name
$('[data-search]')!.addEventListener('input', (event) => {
  const query = (event.target as HTMLInputElement).value.trim().toLowerCase();
  let shown = 0;
  document.querySelectorAll<HTMLElement>('.tk-themes__row').forEach((row) => {
    row.hidden = !row.dataset.name!.includes(query);
    shown += row.hidden ? 0 : 1;
  });
  document.querySelectorAll<HTMLElement>('.tk-themes__group').forEach((group) => (group.hidden = !group.querySelector('.tk-themes__row:not([hidden])')));
  $('[data-no-match]')!.hidden = shown > 0;
});

// -- actions
$('[data-space]')?.addEventListener('change', (event) => {
  const url = new URL(location.href);
  if ((event.target as HTMLSelectElement).value) url.searchParams.set('space', (event.target as HTMLSelectElement).value);
  else url.searchParams.delete('space');
  location.href = url.href;
});
document.addEventListener('click', async (event) => {
  const reset = (event.target as Element).closest<HTMLElement>('[data-reset]');
  if (reset) {
    // the space's own value removed: the inherited one shows again
    return inTurn(async () => {
      const refusal = await refusalOf('PATCH', { theme: current, name: reset.dataset.reset!, value: '', space });
      if (refusal !== null) return toast(tt('themes.not-saved', { error: refusal }), { tone: 'danger' });
      location.reload();
    });
  }
  if ((event.target as Element).closest('[data-preview]')) {
    const on = previewed() !== current;
    if (on) localStorage.setItem('design.theme', current);
    else localStorage.removeItem('design.theme');
    (event.target as Element).closest('[data-preview]')!.setAttribute('aria-pressed', String(on));
    return toast(tt(on ? 'themes.preview-done' : 'themes.preview-off', { id: title }), { tone: 'info' });
  }
  if ((event.target as Element).closest('[data-official]')) {
    const sure = await confirmDialog({
      heading: tt('themes.official-heading'),
      body: `<p>${esc(tt('themes.official-body', { id: title }))}</p><ul class="tk-themes__consequences"><li>${esc(tt('themes.official-json'))}</li><li>${esc(tt('themes.official-shots'))}</li><li>${esc(tt('themes.official-dev'))}</li></ul>`,
      action: tt('themes.official'),
      tone: 'warning',
    });
    if (!sure) return;
    const refusal = await inTurn(() => refusalOf('PUT', { id: current }));
    if (refusal !== null) return toast(tt('themes.not-changed', { error: refusal }), { tone: 'danger' });
    localStorage.removeItem('design.theme');
    location.search = `?theme=${current}${spaceQuery}`;
  }
  if ((event.target as Element).closest('[data-new]')) {
    const slug = (text: string) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const asking = promptDialog({ heading: tt('themes.new-heading'), body: `<p class="tk-text-secondary">${esc(tt('themes.new-body', { id: title }))}</p>`, label: tt('themes.new-name'), action: tt('themes.new-create'), hint: tt('themes.new-file', { file: 'tokens/themes/….css' }) });
    const field = dialogField();
    field?.addEventListener('input', () => (field.closest('.tk-dialog')!.querySelector('[data-dialog-hint]')!.textContent = tt('themes.new-file', { file: `tokens/themes/${slug(field.value) || '…'}.css` })));
    const name = await asking;
    if (!name) return;
    const refusal = await inTurn(() => refusalOf('POST', { id: slug(name), title: name, from: current }));
    if (refusal !== null) return toast(tt('themes.not-created', { error: refusal }), { tone: 'danger' });
    location.search = `?theme=${slug(name)}${spaceQuery}`;
  }
});

// -- the preview: a page of the design in this theme, without the toolbar
// the pages that get this space's values: its own and those of the spaces under it (every page for the shared space)
const pages = [...config.pages.filter((page) => chainOf(spaceOf(page)).includes(space)).map((page) => [pagePath(page), spaceOf(page) ? `${page.title} · ${spaceOf(page)}` : page.title]), [specPath(spaces.find((item) => item.id === space)?.files.spec ? space : ''), tt('board.spec-card')]];
$('.tk-themes__page')!.innerHTML = pages.map(([path, label]) => `<option value="${path}">${esc(label)}</option>`).join('');
function showPage() {
  const url = new URL(($('.tk-themes__page') as HTMLSelectElement).value, location.origin);
  url.searchParams.set('theme', current);
  url.searchParams.set('lang', designLanguage());
  url.searchParams.set('toolbar', 'none');
  frame.src = url.pathname + url.search;
}
$('.tk-themes__page')!.addEventListener('change', showPage);
frame.addEventListener('load', () => setTimeout(resolveAll, 100));

startShell();
translateTooling();
showPage();
