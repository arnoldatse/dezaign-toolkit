// Comment mode (toolbar: Comment, key C): review comments pinned on the design (needs `npm run serve`). Each comment of this
// page and state shows as a numbered pin next to its element (amber: open, blue: resolved by an agent, to check; green:
// done). A click on an element opens the composer next to it; the right panel lists this page's comments (every state) by
// status, and a comment's thread: its text (editable while open), where it is, its history, Mark done / Reopen with a note,
// Delete (after a confirmation). ?comment=C-003 opens that comment. Stored in comments.json (tools/app/comments/).
// Each comment keeps enough to be found by an agent: a CSS path, the nearest section marker, the component and the text key.
// Design: design/pages/comment-mode (DC-001).
// Its state and its rules are in app/comment-mode/view-model.ts; here are the page's events, the pins and the panel.
// The comments are read before the module is loaded for whoever asked.
// The `!`: an element or a data-* attribute read is one of the markup written by comment-html.ts or of the selector just
// matched; an element tested as visible is there.
import { CommentModeViewModel } from '../../../app/comment-mode/view-model.js';
import { AddCommentUseCase, DeleteCommentUseCase, EditCommentTextUseCase, ListCommentsUseCase, SetCommentStatusUseCase } from '../../../app/comments/use-cases.js';
import { numberOf } from '../../../core/review-comment.js';
import type { CommentStatus, ReviewComment } from '../../../core/review-comment.js';
import { HttpClient } from '../../http/http-client.js';
import { HttpCommentRepository } from '../../http/http-comments.js';
import { anchorOf, elementOf } from '../../dom/anchor.js';
import { notifier } from '../../dom/notifier.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { confirmDialog, esc } from '../../dom/ui.js';
import { closePanel, isTool, openPanel, panelOf, ui } from '../../dom/ui-host.js';
import { composerHtml, listHtml, threadHtml } from './comment-html.js';
import { placeBox } from './place-box.js';

const state = document.body.dataset.state ?? 'default';
const lang = document.documentElement.lang;
const comments = new HttpCommentRepository(new HttpClient((url, init) => fetch(url, init)));
const model = new CommentModeViewModel(
  { page: location.pathname, state, lang, asked: new URLSearchParams(location.search).get('comment') },
  {
    list: new ListCommentsUseCase(comments),
    add: new AddCommentUseCase(comments),
    editText: new EditCommentTextUseCase(comments),
    setStatus: new SetCommentStatusUseCase(comments),
    remove: new DeleteCommentUseCase(comments),
    questions: {
      confirmDelete: (id) => confirmDialog({ heading: tt('comment.delete-heading'), body: `<p>${esc(tt('comment.delete-confirm', { id }))}</p>`, action: tt('common.delete'), tone: 'danger' }),
    },
    notifier,
  },
);
await model.load();

const outline = document.createElement('div');
outline.className = 'tk-overlay-box tk-overlay-box--hover';
outline.hidden = true;
const pins = document.createElement('div');
pins.className = 'tk-pins';

export const setCommenting = (on: boolean) => model.setCommenting(on);

model.toggled.on(() => {
  outline.hidden = true;
  if (model.active) {
    ui.layer.append(outline, pins);
    drawPins();
    showPageComments();
    const asked = model.asked;
    if (asked) setTimeout(() => model.open(asked, location.href, true), 200);
  } else {
    outline.remove();
    pins.remove();
    ui.layer.querySelector('.tk-comment-mode__composer')?.remove();
    closePanel('right');
  }
});
model.listAsked.on(showPageComments);
model.threadAsked.on(({ comment, scroll }) => showThread(comment, scroll));
model.left.on((address) => {
  location.href = address;
});
// there is one composer at a time
model.blank.on(() => ui.layer.querySelector<HTMLTextAreaElement>('.tk-comment-mode__composer textarea')!.focus());
model.refreshed.on(() => {
  drawPins();
  if (panelOf('right')?.dataset.view === 'list') showPageComments();
});
model.pinsChanged.on(drawPins);

addEventListener('resize', () => model.active && drawPins());
new ResizeObserver(() => model.active && drawPins()).observe(document.body);

const visible = (element: Element | null) => element && element.getClientRects().length > 0 && !element.closest('[hidden]');

// -- pins: next to the element's start, vertically centred; a comment whose element is hidden in this state is listed at the right
function drawPins() {
  pins.replaceChildren();
  let lost = 0;
  for (const comment of model.here()) {
    const element = elementOf(comment);
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = `tk-comment-pin tk-comment-pin--${esc(comment.status)}`;
    pin.innerHTML = `<span aria-hidden="true">${esc(numberOf(comment))}</span><span class="tk-visually-hidden">${esc(tt(`comment.pin.${comment.status}`, { n: numberOf(comment) }))}</span>`;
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
      model.open(comment.id, location.href);
    });
    pins.append(pin);
  }
}

// -- the mode: hover outline, click an element to write
document.addEventListener('mouseover', (event) => {
  if (!model.active || isTool(event.target) || !(event.target instanceof HTMLElement)) return;
  placeBox(outline, event.target);
});

document.addEventListener('click', (event) => {
  if (!model.active || isTool(event.target)) return;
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
  card.innerHTML = composerHtml(anchor, state, lang);
  ui.layer.append(card);
  // kept inside the page area: between the panels, under the element (above it when there is no room below)
  const docked = document.documentElement.classList.contains('tk-dock-right') && innerWidth >= 1024 ? 320 : 0;
  const right = scrollX + innerWidth - docked - 8;
  card.style.left = `${Math.max(scrollX + 8, Math.min(box.left + scrollX, right - card.offsetWidth))}px`;
  const below = box.bottom + 8 + card.offsetHeight < innerHeight - (innerWidth < 1024 ? innerHeight * 0.45 : 0);
  card.style.top = `${below ? box.bottom + scrollY + 8 : Math.max(scrollY + 8, box.top + scrollY - card.offsetHeight - 8)}px`;
  const text = card.querySelector('textarea')!;
  text.focus();
  const send = () => model.add(anchor, text.value, () => card.remove());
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

// -- the panel: this page's comments by status
export function showPageComments() {
  const panel = document.createElement('div');
  panel.dataset.view = 'list';
  panel.innerHTML = listHtml({ total: model.onThisPage().length, counts: model.counts(), filter: model.filter, shown: model.listed() });
  panel.addEventListener('click', (event) => {
    const option = (event.target as Element).closest<HTMLElement>('.tk-segmented__option');
    if (option) return model.chooseFilter(option.dataset.value!);
    const row = (event.target as Element).closest<HTMLElement>('[data-open]');
    if (!row) return;
    event.preventDefault();
    model.open(row.dataset.open!, location.href, true);
  });
  openPanel('right', panel);
}

// -- one comment of this state (one of another state loads the page in it: the view model says so)
function showThread(comment: ReviewComment, scroll: boolean) {
  const element = elementOf(comment);
  if (visible(element)) {
    if (scroll) element!.scrollIntoView({ block: 'center' });
    placeBox(outline, element!);
  }
  pins.querySelectorAll<HTMLElement>('.tk-comment-pin').forEach((pin) => pin.setAttribute('aria-pressed', String(pin.dataset.id === comment.id)));
  const panel = document.createElement('div');
  panel.dataset.view = 'thread';
  panel.innerHTML = threadHtml(comment, Boolean(visible(element)));
  panel.addEventListener('click', (event) => {
    if ((event.target as Element).closest('[data-back]')) return showPageComments();
    if ((event.target as Element).closest('[data-save-text]')) return model.saveText(comment, panel.querySelector<HTMLTextAreaElement>('[data-body]')!.value);
    if ((event.target as Element).closest('[data-delete]')) return model.delete(comment);
    const status = (event.target as Element).closest<HTMLElement>('[data-status]');
    // `as`: the buttons of the thread name a status
    if (status) return model.setStatus(comment, status.dataset.status as CommentStatus, panel.querySelector<HTMLTextAreaElement>('[data-note]')?.value ?? '');
  });
  openPanel('right', panel);
}
