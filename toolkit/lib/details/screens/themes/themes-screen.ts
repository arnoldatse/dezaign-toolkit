// Themes (design: design/pages/themes, DC-001): see and edit the tokens of a theme, preview a page in it, duplicate a theme,
// preview it everywhere in this browser, make it the application's. In a space (?space=client/web, lib/core/spaces.ts) the
// values shown are those its pages get; a change gives the token this space's own value (in its tokens/ files), Reset removes
// it (the inherited value shows again). What the person does is the view model's (lib/app/themes/); this composes it, holds
// the fields and the preview, and listens.
// The `!`: an element or a data-* attribute read is the one of the markup written by themes-html.ts (or in index.html) or of
// the selector just matched; the dialog's field is in its .tk-dialog.
import { ReadTokensUseCase } from '../../../app/design/use-cases.js';
import type { ThemeAddress, ThemePage, ThemeQuestions } from '../../../app/themes/ports.js';
import { CreateThemeUseCase, ReadThemeLevelsUseCase, SetApplicationThemeUseCase, SetThemeTokenUseCase } from '../../../app/themes/use-cases.js';
import { newThemeFile, ThemesViewModel } from '../../../app/themes/view-model.js';
import { fullHex, isColor } from '../../../core/theme-values.js';
import { notifier } from '../../dom/notifier.js';
import { startShell } from '../../dom/shell.js';
import { translateTooling, tt } from '../../dom/toolkit-i18n.js';
import { confirmDialog, dialogField, esc, promptDialog } from '../../dom/ui.js';
import { HttpClient } from '../../http/http-client.js';
import { HttpDesignSource } from '../../http/http-design-source.js';
import { HttpThemeRepository } from '../../http/http-themes.js';
import { designLanguage, preferences, session, shellSource } from '../design-session.js';
import { barHtml, pageOptionsHtml, sideHtml, tokensHtml } from './themes-html.js';

const { config, spaces } = session;

const $ = (selector: string) => document.querySelector<HTMLElement>(selector);
const previewFrame = () => $('.tk-themes__screen iframe') as HTMLIFrameElement;
const fieldOf = (name: string) => $(`[data-token="${CSS.escape(name)}"]`) as HTMLInputElement;

// The resolved values and swatches, computed in the preview (the page shown in this theme)
function resolveAll(frame: HTMLIFrameElement) {
  const style = getComputedStyle(frame.contentDocument?.documentElement ?? document.documentElement);
  document.querySelectorAll<HTMLElement>('[data-resolved]').forEach((element) => {
    const name = element.dataset.resolved!;
    const value = style.getPropertyValue(name).trim();
    element.textContent = value && value !== fieldOf(name).value ? value.slice(0, 32) : '';
  });
  document.querySelectorAll<HTMLElement>('[data-swatch]').forEach((swatch) => {
    const value = style.getPropertyValue(swatch.dataset.swatch!).trim();
    swatch.hidden = !CSS.supports('color', value);
    swatch.style.setProperty('--tk-themes-swatch', value);
  });
}

function themePage(frame: HTMLIFrameElement): ThemePage {
  return {
    shows: (name, value) => fieldOf(name).value === value,
    setField: (name, value) => {
      fieldOf(name).value = value;
      const color = $(`[data-color="${CSS.escape(name)}"]`) as HTMLInputElement | null;
      if (color && isColor(value)) color.value = fullHex(value);
    },
    // no root while the preview is loading
    preview: (name, value) => frame.contentDocument?.documentElement?.style.setProperty(name, value),
    resolve: () => resolveAll(frame),
    markOwn: (name) => $(`.tk-themes__row[data-name="${CSS.escape(name)}"]`)?.classList.add('tk-themes__row--mine'),
    showPreviewing: (on) => $('[data-preview]')!.setAttribute('aria-pressed', String(on)),
  };
}

const address: ThemeAddress = {
  reload: () => location.reload(),
  open: (query) => {
    location.search = query;
  },
};

// the hint of the dialog follows the name typed: the file the new theme gets
function askName(title: string): Promise<string | null> {
  const asking = promptDialog({ heading: tt('themes.new-heading'), body: `<p class="tk-text-secondary">${esc(tt('themes.new-body', { id: title }))}</p>`, label: tt('themes.new-name'), action: tt('themes.new-create'), hint: tt('themes.new-file', { file: newThemeFile('') }) });
  const field = dialogField();
  field?.addEventListener('input', () => (field.closest('.tk-dialog')!.querySelector('[data-dialog-hint]')!.textContent = tt('themes.new-file', { file: newThemeFile(field.value) })));
  return asking;
}

const questions: ThemeQuestions = {
  confirmOfficial: (title) => confirmDialog({
    heading: tt('themes.official-heading'),
    body: `<p>${esc(tt('themes.official-body', { id: title }))}</p><ul class="tk-themes__consequences"><li>${esc(tt('themes.official-json'))}</li><li>${esc(tt('themes.official-shots'))}</li><li>${esc(tt('themes.official-dev'))}</li></ul>`,
    action: tt('themes.official'),
    tone: 'warning',
  }),
  askName,
};

function createModel(page: ThemePage): ThemesViewModel {
  const params = new URLSearchParams(location.search);
  const http = new HttpClient((url, init) => fetch(url, init));
  const themes = new HttpThemeRepository(http);
  return new ThemesViewModel(
    { config, spaces, baseTitle: tt('themes.base'), askedTheme: params.get('theme'), askedSpace: params.get('space'), designLanguage },
    {
      tokens: new ReadTokensUseCase(new HttpDesignSource(http)),
      levels: new ReadThemeLevelsUseCase(themes),
      setToken: new SetThemeTokenUseCase(themes),
      create: new CreateThemeUseCase(themes),
      setApplication: new SetApplicationThemeUseCase(themes),
      preferences,
      page,
      address,
      questions,
      notifier,
    },
  );
}

function listenToFields(model: ThemesViewModel) {
  $('.tk-themes__main')!.addEventListener('change', (event) => {
    const field = (event.target as Element).closest<HTMLInputElement>('[data-token], [data-color]');
    if (!field) return;
    void model.change(field.dataset.token ?? field.dataset.color!, field.value, Boolean(field.dataset.color));
  });
}

// by name
function listenToSearch(model: ThemesViewModel) {
  $('[data-search]')!.addEventListener('input', (event) => {
    const matches = model.matcher((event.target as HTMLInputElement).value);
    let shown = 0;
    document.querySelectorAll<HTMLElement>('.tk-themes__row').forEach((row) => {
      row.hidden = !matches(row.dataset.name!);
      shown += row.hidden ? 0 : 1;
    });
    document.querySelectorAll<HTMLElement>('.tk-themes__group').forEach((group) => (group.hidden = !group.querySelector('.tk-themes__row:not([hidden])')));
    $('[data-no-match]')!.hidden = shown > 0;
  });
}

async function act(model: ThemesViewModel, event: Event) {
  const target = event.target as Element;
  const reset = target.closest<HTMLElement>('[data-reset]');
  if (reset) return model.reset(reset.dataset.reset!);
  if (target.closest('[data-preview]')) return model.togglePreview();
  if (target.closest('[data-official]')) return model.makeOfficial();
  if (target.closest('[data-new]')) return model.createTheme();
}

function listenToActions(model: ThemesViewModel) {
  $('[data-space]')?.addEventListener('change', (event) => {
    location.href = model.spaceAddress(location.href, (event.target as HTMLSelectElement).value);
  });
  document.addEventListener('click', (event) => act(model, event));
}

// a page of the design in this theme, without the toolbar; gives the function that shows the one chosen
function startPreview(model: ThemesViewModel, frame: HTMLIFrameElement): () => void {
  const list = $('.tk-themes__page') as HTMLSelectElement;
  const { pages, spec } = model.previewPages();
  list.innerHTML = pageOptionsHtml([...pages, { path: spec, label: tt('board.spec-card') }]);
  const showPage = () => {
    frame.src = model.previewAddress(list.value, location.origin);
  };
  list.addEventListener('change', showPage);
  frame.addEventListener('load', () => setTimeout(() => resolveAll(frame), 100));
  return showPage;
}

export async function startThemesScreen(): Promise<void> {
  const frame = previewFrame();
  const model = createModel(themePage(frame));
  await model.load();

  $('.tk-themes__side')!.innerHTML = sideHtml(model, spaces);
  $('.tk-themes__bar')!.innerHTML = barHtml(model);
  $('.tk-themes__main')!.innerHTML = tokensHtml(model);

  listenToFields(model);
  listenToSearch(model);
  listenToActions(model);
  const showPage = startPreview(model, frame);

  startShell(shellSource);
  translateTooling();
  showPage();
}
