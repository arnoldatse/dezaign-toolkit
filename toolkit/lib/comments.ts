// Comment mode (toolbar: Comment, key C): review comments pinned on the design (needs `npm run serve`). Each comment of this
// page and state shows as a numbered pin next to its element (amber: open, blue: resolved by an agent, to check; green:
// done). A click on an element opens the composer next to it; the right panel lists this page's comments (every state) by
// status, and a comment's thread: its text (editable while open), where it is, its history, Mark done / Reopen with a note,
// Delete (after a confirmation). ?comment=C-003 opens that comment. Stored in comments.json (tools/app/comments/).
// Each comment keeps enough to be found by an agent: a CSS path, the nearest section marker, the component and the text key.
// Design: design/pages/comment-mode (DC-001).
// The `!`: an element or a data-* attribute read is one of the markup written here or of the selector just matched; an
// element tested as visible is there.
import { tt } from '/lib/toolkit-i18n.js';
import { badge, button, closeModeButton, confirmDialog, esc, formatDate, icon, segmented, toast, TONE } from '/lib/ui.js';
import { closePanel, isTool, openPanel, panelOf, ui } from '/lib/ui-host.js';
import { anchorOf, elementOf } from '/lib/anchor.js';
import type { Comment, CommentInput } from '../tools/core/comments.mjs';
import type { EditCommentInput, SetStatusInput } from '../tools/app/comments/use-cases.mjs';

/** The body of a request to /__comments/<id>: an edit, a change of status, or nothing (DELETE). */
type CommentChange = Omit<EditCommentInput, 'id'> | Omit<SetStatusInput, 'id' | 'by'> | Record<string, never>;

const params = new URLSearchParams(location.search);
const page = location.pathname;
const state = document.body.dataset.state ?? 'default';
const lang = document.documentElement.lang;
let comments: Comment[] = await fetch('/__comments').then((response) => (response.ok ? response.json() : []), () => []);
let active = false;
let filter = 'open';
const outline = document.createElement('div');
outline.className = 'tk-overlay-box tk-overlay-box--hover';
outline.hidden = true;
const pins = document.createElement('div');
pins.className = 'tk-pins';

export function setCommenting(on: boolean) {
  active = on;
  outline.hidden = true;
  if (on) {
    ui.layer.append(outline, pins);
    drawPins();
    showPageComments();
    const asked = params.get('comment');
    if (asked) setTimeout(() => openThread(asked, true), 200);
  } else {
    outline.remove();
    pins.remove();
    ui.layer.querySelector('.tk-comment-mode__composer')?.remove();
    closePanel('right');
  }
}

addEventListener('resize', () => active && drawPins());
new ResizeObserver(() => active && drawPins()).observe(document.body);

const visible = (element: Element | null) => element && element.getClientRects().length > 0 && !element.closest('[hidden]');
const here = () => comments.filter((comment) => comment.page === page && (comment.state || 'default') === state);
const onThisPage = () => comments.filter((comment) => comment.page === page);
const number = (comment: Comment) => comment.id.slice(2).replace(/^0+/, '');
const label = (status: string) => tt(`comment.status.${status}`);

// -- pins: next to the element's start, vertically centred; a comment whose element is hidden in this state is listed at the right
function drawPins() {
  pins.replaceChildren();
  let lost = 0;
  for (const comment of here()) {
    const element = elementOf(comment);
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = `tk-comment-pin tk-comment-pin--${esc(comment.status)}`;
    pin.innerHTML = `<span aria-hidden="true">${esc(number(comment))}</span><span class="tk-visually-hidden">${esc(tt(`comment.pin.${comment.status}`, { n: number(comment) }))}</span>`;
    pin.title = `${comment.id}: ${comment.body}`;
    pin.dataset.id = comment.id;
    if (visible(element)) {
      const box = element!.getBoundingClientRect();
      pin.style.left = `${Math.max(scrollX + 4, box.left + scrollX - 28)}px`;
      pin.style.top = `${box.top + scrollY + Math.min(box.height / 2, 20) - 12}px`;
    } else {
      pin.classList.add('tk-pin-lost');
      pin.style.top = `${16 + lost++ * 32}px`;
      pin.title += ` (${tt('comment.hidden')})`;
    }
    pin.addEventListener('click', (event) => {
      event.stopPropagation();
      openThread(comment.id);
    });
    pins.append(pin);
  }
}

// -- the mode: hover outline, click an element to write
document.addEventListener('mouseover', (event) => {
  if (!active || isTool(event.target) || !(event.target instanceof HTMLElement)) return;
  const box = event.target.getBoundingClientRect();
  Object.assign(outline.style, { left: `${box.left + scrollX}px`, top: `${box.top + scrollY}px`, width: `${box.width}px`, height: `${box.height}px` });
  outline.hidden = false;
});

document.addEventListener('click', (event) => {
  if (!active || isTool(event.target)) return;
  event.preventDefault();
  event.stopPropagation();
  compose(event.target as Element);
}, true);

function compose(element: Element) {
  ui.layer.querySelector('.tk-comment-mode__composer')?.remove();
  const anchor = anchorOf(element);
  const box = element.getBoundingClientRect();
  const card = document.createElement('form');
  card.className = 'tk-comment-mode__composer';
  card.setAttribute('aria-label', tt('comment.new'));
  card.innerHTML = `<p class="tk-comment-mode__composer-target tk-mono">${esc(anchor.marker ? `[${anchor.marker}] ` : '')}${esc(anchor.component || anchor.tag)}${anchor.text ? ` · “${esc(anchor.text.slice(0, 40))}”` : ''}</p>
    <textarea class="tk-input tk-comment-mode__textarea" rows="3" aria-label="${esc(tt('comment.new'))}" placeholder="${esc(tt('comment.placeholder'))}"></textarea>
    <div class="tk-comment-mode__composer-foot"><span class="tk-text-muted tk-comment-mode__composer-context">${esc(tt('comment.context', { state, lang }))}</span>
      ${button({ label: tt('common.cancel'), size: 'sm', attrs: 'data-cancel' })}${button({ label: tt('comment.send'), variant: 'primary', size: 'sm', shortcut: 'Ctrl ↵', attrs: 'data-send' })}</div>`;
  ui.layer.append(card);
  // kept inside the page area: between the panels, under the element (above it when there is no room below)
  const docked = document.documentElement.classList.contains('tk-dock-right') && innerWidth >= 1024 ? 320 : 0;
  const right = scrollX + innerWidth - docked - 8;
  card.style.left = `${Math.max(scrollX + 8, Math.min(box.left + scrollX, right - card.offsetWidth))}px`;
  const below = box.bottom + 8 + card.offsetHeight < innerHeight - (innerWidth < 1024 ? innerHeight * 0.45 : 0);
  card.style.top = `${below ? box.bottom + scrollY + 8 : Math.max(scrollY + 8, box.top + scrollY - card.offsetHeight - 8)}px`;
  const text = card.querySelector('textarea')!;
  text.focus();
  const send = async () => {
    if (!text.value.trim()) return text.focus();
    const response = await fetch('/__comments', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page, state, lang, anchor, body: text.value } satisfies CommentInput) });
    if (!response.ok) return toast(tt('comment.not-saved', { error: await response.text() }), { tone: 'danger' });
    const created: Comment = await response.json();
    comments.push(created);
    card.remove();
    refresh();
    toast(tt('comment.added', { id: created.id }));
  };
  card.addEventListener('click', (event) => {
    if ((event.target as Element).closest('[data-cancel]')) card.remove();
    if ((event.target as Element).closest('[data-send]')) send();
  });
  card.addEventListener('submit', (event) => event.preventDefault());
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') card.remove();
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) send();
  });
}

function refresh() {
  drawPins();
  if (panelOf('right')?.dataset.view === 'list') showPageComments();
}

// -- the panel: this page's comments by status
export function showPageComments() {
  const all = onThisPage();
  const counts = Object.fromEntries(['open', 'resolved', 'done'].map((status) => [status, all.filter((comment) => comment.status === status).length]));
  const shown = all.filter((comment) => filter === 'all' || comment.status === filter).sort((a, b) => b.id.localeCompare(a.id));
  const panel = document.createElement('div');
  panel.dataset.view = 'list';
  panel.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('comment.panel'))}">
    <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('comment.this-page'))}</p><h2 class="tk-panel__heading">${esc(tt('comment.panel'))}</h2></div>
      <div class="tk-panel__actions"><div>${button({ label: tt('nav.all-comments'), icon: 'external', variant: 'ghost', size: 'sm', iconOnly: true, href: '/comments/' })}${closeModeButton()}</div></div></header>
    <div class="tk-panel__body">
      ${all.length ? `<div class="tk-comment-mode__filters">${segmented({ label: tt('comments.filter'), value: filter, size: 'sm', options: [
        { value: 'open', label: `${tt('comment.status.open')} ${counts.open}` },
        { value: 'resolved', label: `${tt('comment.status.resolved')} ${counts.resolved}` },
        { value: 'done', label: `${tt('comment.status.done')} ${counts.done}` },
        { value: 'all', label: tt('comments.filter.all') },
      ] })}</div>` : ''}
      ${shown.length ? `<ul class="tk-comment-mode__list">${shown.map((comment) => `<li><a class="tk-comment-mode__link" href="#" data-open="${esc(comment.id)}">
        <span class="tk-comment-pin tk-comment-pin--${esc(comment.status)}" aria-hidden="true">${esc(number(comment))}</span>
        <span class="tk-comment-mode__summary"><span class="tk-comment-mode__body">${esc(comment.body)}</span>
          <span class="tk-comment-mode__where tk-mono">${esc(comment.anchor.marker ? `[${comment.anchor.marker}]` : comment.anchor.component || comment.anchor.tag)}</span>
          <span class="tk-comment-mode__meta tk-text-muted">${esc(comment.state)} · ${esc(comment.lang)} · ${esc(formatDate(comment.createdOn))}</span></span>
        ${badge(label(comment.status), TONE[comment.status])}</a></li>`).join('')}</ul>`
        : `<div class="tk-empty-state"><span class="tk-empty-state__icon">${icon('comment', 'lg')}</span><h3>${esc(tt(all.length ? 'comment.none-status' : 'comment.empty.title'))}</h3><p class="tk-text-secondary">${esc(tt('comment.empty.hint'))}</p></div>`}
      ${shown.length ? `<p class="tk-comment-mode__tip tk-text-muted">${icon('info', 'sm')}<span>${esc(tt('comment.tip'))}</span></p>` : ''}
    </div>
  </section>`;
  panel.addEventListener('click', (event) => {
    const option = (event.target as Element).closest<HTMLElement>('.tk-segmented__option');
    if (option) {
      filter = option.dataset.value!;
      return showPageComments();
    }
    const row = (event.target as Element).closest<HTMLElement>('[data-open]');
    if (!row) return;
    event.preventDefault();
    openThread(row.dataset.open!, true);
  });
  openPanel('right', panel);
}

// -- one comment: in this state, else the page reloads in its state with the comment open
function openThread(id: string, scroll = false) {
  const comment = comments.find((item) => item.id === id);
  if (!comment) return;
  if ((comment.state || 'default') !== state) {
    const url = new URL(location.href);
    url.searchParams.set('state', comment.state);
    url.searchParams.set('comment', id);
    url.searchParams.set('mode', 'comment');
    location.href = url.href;
    return;
  }
  const element = elementOf(comment);
  if (visible(element)) {
    if (scroll) element!.scrollIntoView({ block: 'center' });
    const box = element!.getBoundingClientRect();
    Object.assign(outline.style, { left: `${box.left + scrollX}px`, top: `${box.top + scrollY}px`, width: `${box.width}px`, height: `${box.height}px` });
    outline.hidden = false;
  }
  pins.querySelectorAll<HTMLElement>('.tk-comment-pin').forEach((pin) => pin.setAttribute('aria-pressed', String(pin.dataset.id === id)));
  const history = comment.history.map((entry) => `<li><span class="tk-comment-mode__event tk-comment-mode__event--${esc(entry.status)}"></span><span><strong>${esc(entry.by)}</strong> ${esc(tt(`comment.history.${entry.status}`))}${entry.note ? `<q class="tk-comment-mode__note">${esc(entry.note)}</q>` : ''}</span><span class="tk-text-muted">${esc(formatDate(entry.on))}</span></li>`).join('');
  const panel = document.createElement('div');
  panel.dataset.view = 'thread';
  panel.innerHTML = `<section class="tk-panel" aria-label="${esc(tt('comment.thread'))}">
    <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('comment.thread'))}</p><h2 class="tk-panel__heading tk-mono">${esc(comment.id)}</h2></div>
      <div class="tk-panel__actions"><div>${button({ label: tt('comment.back'), icon: 'chevron-left', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-back' })}${closeModeButton()}</div></div></header>
    <div class="tk-panel__body"><div class="tk-comment-mode__thread">
      <div class="tk-comment-mode__thread-head">${badge(label(comment.status), TONE[comment.status], true)}${visible(element) ? '' : `<span class="tk-text-muted">${esc(tt('comment.hidden'))}</span>`}</div>
      ${comment.status === 'open'
        ? `<label class="tk-comment-mode__edit"><span class="tk-field__label">${esc(tt('comment.text'))}</span><textarea class="tk-input tk-comment-mode__textarea" rows="3" data-body>${esc(comment.body)}</textarea></label>`
        : `<p class="tk-comment-mode__quote">${esc(comment.body)}</p>`}
      <dl class="tk-comment-mode__anchor">
        <dt>${esc(tt('comment.element'))}</dt><dd class="tk-mono" title="${esc(comment.anchor.selector)}">${esc([comment.anchor.marker && `[${comment.anchor.marker}]`, comment.anchor.component, comment.anchor.tag].filter(Boolean).join(' · '))}</dd>
        ${comment.anchor.text ? `<dt>${esc(tt('comment.text-shown'))}</dt><dd>“${esc(comment.anchor.text.slice(0, 80))}”</dd>` : ''}
        <dt>${esc(tt('comment.where'))}</dt><dd>${esc(comment.state)} · ${esc(comment.lang)}</dd>
        ${comment.origin ? `<dt>${esc(tt('comment.origin'))}</dt><dd class="tk-mono" title="${esc(comment.origin.selector)}">${esc([comment.origin.marker && `[${comment.origin.marker}]`, comment.origin.component, comment.origin.tag].filter(Boolean).join(' · '))}${comment.origin.text ? ` “${esc(comment.origin.text.slice(0, 40))}”` : ''}</dd>` : ''}
      </dl>
      <h3 class="tk-eyebrow">${esc(tt('comment.history'))}</h3>
      <ol class="tk-comment-mode__history">${history}</ol>
      <label class="tk-comment-mode__edit"><span class="tk-field__label">${esc(tt('comment.note'))}</span><textarea class="tk-input" rows="2" placeholder="${esc(tt('comment.note-placeholder'))}" data-note></textarea></label>
    </div></div>
    <footer class="tk-panel__footer"><div>
      ${button({ label: tt('common.delete'), icon: 'trash', variant: 'ghost', attrs: 'data-delete' })}
      ${comment.status === 'open' ? button({ label: tt('comment.save-text'), attrs: 'data-save-text' }) : ''}
      ${comment.status !== 'open' ? button({ label: tt('comment.reopen'), icon: 'reopen', attrs: 'data-status="open"' }) : ''}
      ${comment.status !== 'done' ? button({ label: tt('comment.mark-done'), icon: 'check', variant: comment.status === 'resolved' ? 'primary' : 'secondary', attrs: 'data-status="done"' }) : ''}
    </div></footer>
  </section>`;
  const send = async (url: string, method: string, body: CommentChange): Promise<Comment | null> => {
    const response = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) {
      toast(tt('comment.not-saved', { error: await response.text() }), { tone: 'danger' });
      return null;
    }
    return response.json();
  };
  panel.addEventListener('click', async (event) => {
    if ((event.target as Element).closest('[data-back]')) return showPageComments();
    if ((event.target as Element).closest('[data-save-text]')) {
      const saved = await send(`/__comments/${comment.id}`, 'PATCH', { body: panel.querySelector<HTMLTextAreaElement>('[data-body]')!.value });
      if (!saved) return;
      Object.assign(comment, saved);
      toast(tt('comment.text-saved', { id: comment.id }));
      return refresh();
    }
    if ((event.target as Element).closest('[data-delete]')) {
      const sure = await confirmDialog({ heading: tt('comment.delete-heading'), body: `<p>${esc(tt('comment.delete-confirm', { id: comment.id }))}</p>`, action: tt('common.delete'), tone: 'danger' });
      if (!sure || !(await send(`/__comments/${comment.id}`, 'DELETE', {}))) return;
      comments = comments.filter((item) => item !== comment);
      toast(tt('comment.deleted', { id: comment.id }));
      drawPins();
      return active && showPageComments();
    }
    const status = (event.target as Element).closest<HTMLElement>('[data-status]');
    if (status) {
      const saved = await send(`/__comments/${comment.id}`, 'PATCH', { status: status.dataset.status!, note: panel.querySelector<HTMLTextAreaElement>('[data-note]')?.value ?? '' });
      if (!saved) return;
      Object.assign(comment, saved);
      toast(tt(status.dataset.status === 'done' ? 'comment.marked-done' : 'comment.reopened', { id: comment.id }));
      drawPins();
      if (active) showPageComments();
    }
  });
  openPanel('right', panel);
}
