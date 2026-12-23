// The comments page (design: design/pages/comments, DC-001): every review comment, filtered by status (To check first: the
// owner's job), grouped by page, searchable; the selected one at the right. Writes through /__comments.
// The `!`: an element or a data-* attribute read is the one of the markup written here (or in index.html) or of the selector
// just matched; a row clicked names one of the comments it was written from.
import { tt, translateTooling } from '/lib/toolkit-i18n.js';
import { badge, button, confirmDialog, esc, formatDate, icon, onSegmented, segmented, toast, TONE } from '/lib/ui.js';
import { comments as loaded, config, specs, spaceTitle, startShell } from '/lib/shell.js';
import { entryOfPath } from '/lib/spaces.js';
import type { Comment } from '../tools/core/comments.mjs';
import type { EditCommentInput, SetStatusInput } from '../tools/app/comments/use-cases.mjs';

/** The body of a request to /__comments/<id>, by method (the id is in the path). */
type CommentRequest = { PATCH: Omit<EditCommentInput, 'id'> | Omit<SetStatusInput, 'id' | 'by'>; DELETE: Record<string, never> };

let comments = [...loaded];
const params = new URLSearchParams(location.search);
let status = params.get('status') ?? 'resolved'; // the owner's job first: what agents resolved, to check
let query = '';
let selected: Comment | null = null;
const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
// a page's title, a component's id, a spec's name; with its space when it has one
const titleOf = (path: string) => {
  const shown = entryOfPath(config, path);
  const name = shown ? (shown.kind === 'page' ? shown.entry.title : shown.entry.id) : specs.find((spec) => spec.path === path)?.title ?? path;
  return shown?.entry.space ? `${name} · ${spaceTitle(shown.entry.space)}` : name;
};
const number = (comment: Comment) => comment.id.slice(2).replace(/^0+/, '');
const link = (comment: Comment) => `${comment.page}?state=${encodeURIComponent(comment.state)}&lang=${encodeURIComponent(comment.lang)}&comment=${comment.id}&mode=comment`;
const where = (comment: Comment) => [comment.anchor.marker && `[${comment.anchor.marker}]`, comment.anchor.component, comment.anchor.tag].filter(Boolean).join(' · ');

function renderBar() {
  const by = (value: Comment['status']) => comments.filter((comment) => comment.status === value).length;
  $('.tk-comments__bar').innerHTML = `
    <h1 class="tk-comments__title">${esc(tt('comments.title'))}</h1>
    ${segmented({ label: tt('comments.show'), value: status, size: 'sm', options: [
      { value: 'resolved', label: `${tt('comments.filter.resolved')} ${by('resolved')}` },
      { value: 'open', label: `${tt('comments.filter.open')} ${by('open')}` },
      { value: 'done', label: `${tt('comments.filter.done')} ${by('done')}` },
      { value: 'all', label: tt('comments.filter.all') },
    ] })}
    <div class="tk-search tk-comments__search"><span class="tk-search__icon">${icon('search', 'sm')}</span><input class="tk-input tk-input--sm" type="search" data-search value="${esc(query)}" placeholder="${esc(tt('comments.search'))}" aria-label="${esc(tt('comments.search'))}"></div>
    <p class="tk-comments__summary-line tk-text-secondary">${esc(tt('comments.count', { open: by('open'), resolved: by('resolved'), done: by('done') }))}</p>`;
}

function renderList() {
  const shown = comments
    .filter((comment) => (status === 'all' || comment.status === status) && `${comment.id} ${comment.body} ${where(comment)} ${titleOf(comment.page)}`.toLowerCase().includes(query))
    .sort((a, b) => b.id.localeCompare(a.id));
  if (selected && !shown.includes(selected)) selected = null;
  selected ??= shown[0] ?? null;
  const pages = [...new Set(shown.map((comment) => comment.page))];
  $('.tk-comments__main').innerHTML = shown.length
    ? pages.map((page) => {
      const list = shown.filter((comment) => comment.page === page);
      return `<section class="tk-comments__group"><h2 class="tk-comments__page">${icon(/(^|\/)components\//.test(page) ? 'component' : 'page', 'sm')}<span>${esc(titleOf(page))}</span><span class="tk-text-muted tk-comments__count">${list.length}</span></h2>
        <ul class="tk-comments__list">${list.map((comment) => `<li class="tk-comments__item"><a class="tk-comments__link" href="#${esc(comment.id)}" data-id="${esc(comment.id)}"${comment === selected ? ' aria-current="true"' : ''}>
          <span class="tk-comment-pin tk-comment-pin--${esc(comment.status)}" aria-hidden="true">${esc(number(comment))}</span>
          <span class="tk-comments__summary"><span>${esc(comment.body)}</span><span class="tk-comments__where"><span class="tk-mono">${esc(where(comment))}</span><span class="tk-text-muted">${esc(comment.state)} · ${esc(comment.lang)} · ${esc(formatDate(comment.createdOn))}</span></span></span>
          <span class="tk-comments__id tk-mono tk-text-muted">${esc(comment.id)}</span></a></li>`).join('')}</ul></section>`;
    }).join('')
    : `<div class="tk-empty-state"><span class="tk-empty-state__icon">${icon(status === 'resolved' ? 'check' : 'comment', 'lg')}</span><h2>${esc(tt(status === 'resolved' ? 'comments.clear.title' : 'comments.none'))}</h2><p class="tk-text-secondary">${esc(tt(status === 'resolved' ? 'comments.clear.hint' : 'comments.lead'))}</p></div>`;
  renderDetail();
}

function renderDetail() {
  const host = $('.tk-comments__detail-host');
  if (!selected) {
    host.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('comments.detail'))}"><header class="tk-panel__header"><div class="tk-panel__titles"><h2 class="tk-panel__heading">${esc(tt('comments.detail'))}</h2></div></header>
      <div class="tk-panel__body"><div class="tk-empty-state"><span class="tk-empty-state__icon">${icon('comment', 'lg')}</span><h3>${esc(tt('comments.none-selected'))}</h3><p class="tk-text-secondary">${esc(tt('comments.none-selected-hint'))}</p></div></div></section>`;
    return;
  }
  const comment = selected;
  const history = comment.history.map((entry) => `<li><span class="tk-comments__event tk-comments__event--${esc(entry.status)}"></span><span><strong>${esc(entry.by)}</strong> ${esc(tt(`comment.history.${entry.status}`))}${entry.note ? `<q class="tk-comments__note">${esc(entry.note)}</q>` : ''}</span><span class="tk-text-muted">${esc(formatDate(entry.on))}</span></li>`).join('');
  host.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('comments.detail'))}">
    <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt(comment.status === 'resolved' ? 'comments.waiting' : 'comments.detail'))}</p><h2 class="tk-panel__heading tk-mono">${esc(comment.id)}</h2></div></header>
    <div class="tk-panel__body"><div class="tk-comments__detail">
      <div class="tk-comments__detail-head">${badge(tt(`comment.status.${comment.status}`), TONE[comment.status], true)}</div>
      ${comment.status === 'open'
        ? `<label class="tk-field"><span class="tk-field__label">${esc(tt('comment.text'))}</span><textarea class="tk-input tk-comments__textarea" rows="3" data-body>${esc(comment.body)}</textarea></label>`
        : `<p class="tk-comments__quote">${esc(comment.body)}</p>`}
      <dl class="tk-comments__anchor">
        <dt>${esc(tt('comment.page'))}</dt><dd>${esc(titleOf(comment.page))}</dd>
        <dt>${esc(tt('comment.element'))}</dt><dd class="tk-mono" title="${esc(comment.anchor.selector)}">${esc(where(comment))}</dd>
        ${comment.anchor.i18n ? `<dt>${esc(tt('comment.key'))}</dt><dd class="tk-mono">${esc(comment.anchor.i18n)}</dd>` : ''}
        ${comment.anchor.text ? `<dt>${esc(tt('comment.text-shown'))}</dt><dd>“${esc(comment.anchor.text.slice(0, 80))}”</dd>` : ''}
        <dt>${esc(tt('comment.where'))}</dt><dd>${esc(comment.state)} · ${esc(comment.lang)}</dd>
        ${comment.origin ? `<dt>${esc(tt('comment.origin'))}</dt><dd class="tk-mono" title="${esc(comment.origin.selector)}">${esc([comment.origin.marker && `[${comment.origin.marker}]`, comment.origin.component, comment.origin.tag].filter(Boolean).join(' · '))}${comment.origin.text ? ` “${esc(comment.origin.text.slice(0, 40))}”` : ''}</dd>` : ''}
      </dl>
      <h3 class="tk-eyebrow">${esc(tt('comment.history'))}</h3>
      <ol class="tk-comments__history">${history}</ol>
      <label class="tk-field"><span class="tk-field__label">${esc(tt('comment.note'))}</span><textarea class="tk-input" rows="2" placeholder="${esc(tt('comment.note-placeholder'))}" data-note></textarea></label>
    </div></div>
    <footer class="tk-panel__footer"><div>
      ${button({ label: tt('common.delete'), icon: 'trash', variant: 'ghost', attrs: 'data-delete' })}
      ${button({ label: tt('comments.go'), icon: 'external', href: link(comment) })}
      ${comment.status === 'open' ? button({ label: tt('comment.save-text'), attrs: 'data-save-text' }) : ''}
      ${comment.status !== 'open' ? button({ label: tt('comment.reopen'), icon: 'reopen', attrs: 'data-status="open"' }) : ''}
      ${comment.status !== 'done' ? button({ label: tt('comment.mark-done'), icon: 'check', variant: comment.status === 'resolved' ? 'primary' : 'secondary', attrs: 'data-status="done"' }) : ''}
    </div></footer>
  </section>`;
}

async function send<Method extends keyof CommentRequest>(url: string, method: Method, body: CommentRequest[Method]): Promise<Comment | null> {
  const response = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) {
    toast(tt('comment.not-saved', { error: await response.text() }), { tone: 'danger' });
    return null;
  }
  return response.json();
}

document.addEventListener('click', async (event) => {
  const row = (event.target as Element).closest<HTMLElement>('.tk-comments__link');
  if (row) {
    event.preventDefault();
    selected = comments.find((comment) => comment.id === row.dataset.id)!;
    return renderList();
  }
  if (!selected) return;
  const comment = selected;
  if ((event.target as Element).closest('[data-save-text]')) {
    const saved = await send(`/__comments/${comment.id}`, 'PATCH', { body: ($('[data-body]') as HTMLTextAreaElement).value });
    if (!saved) return;
    Object.assign(comment, saved);
    toast(tt('comment.text-saved', { id: comment.id }));
    return renderList();
  }
  if ((event.target as Element).closest('[data-delete]')) {
    const sure = await confirmDialog({ heading: tt('comment.delete-heading'), body: `<p>${esc(tt('comment.delete-confirm', { id: comment.id }))}</p>`, action: tt('common.delete'), tone: 'danger' });
    if (!sure || !(await send(`/__comments/${comment.id}`, 'DELETE', {}))) return;
    comments = comments.filter((item) => item !== comment);
    selected = null;
    toast(tt('comment.deleted', { id: comment.id }));
    renderBar();
    return renderList();
  }
  const change = (event.target as Element).closest<HTMLElement>('[data-status]');
  if (change) {
    const saved = await send(`/__comments/${comment.id}`, 'PATCH', { status: change.dataset.status!, note: ($('[data-note]') as HTMLTextAreaElement).value });
    if (!saved) return;
    Object.assign(comment, saved);
    toast(tt(change.dataset.status === 'done' ? 'comment.marked-done' : 'comment.reopened', { id: comment.id }));
    renderBar();
    renderList();
  }
});
onSegmented($('.tk-comments__bar'), (value) => {
  status = value;
  selected = null;
  renderList();
});
$('.tk-comments__bar').addEventListener('input', (event) => {
  if (!(event.target as Element).matches('[data-search]')) return;
  query = (event.target as HTMLInputElement).value.trim().toLowerCase();
  renderList();
});

startShell();
translateTooling();
renderBar();
const asked = comments.find((comment) => comment.id === location.hash.slice(1));
if (asked) {
  status = 'all';
  selected = asked;
  renderBar();
}
renderList();
