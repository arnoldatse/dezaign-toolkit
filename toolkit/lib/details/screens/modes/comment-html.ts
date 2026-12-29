// The markup of the Comment mode (comment-mode.ts): the composer, the list of the comments of the page and the thread of one.
import { numberOf, whereOf } from '../../../core/review-comment.js';
import type { Anchor, CommentStatus, ReviewComment } from '../../../core/review-comment.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { badge, button, closeModeButton, esc, formatDate, icon, segmented, TONE } from '../../dom/ui.js';

const statusName = (status: string) => tt(`comment.status.${status}`);

export function composerHtml(anchor: Anchor, state: string, lang: string) {
  return `<p class="tk-comment-mode__composer-target tk-mono">${esc(anchor.marker ? `[${anchor.marker}] ` : '')}${esc(anchor.component || anchor.tag)}${anchor.text ? ` · “${esc(anchor.text.slice(0, 40))}”` : ''}</p>
    <textarea class="tk-input tk-comment-mode__textarea" rows="3" aria-label="${esc(tt('comment.new'))}" placeholder="${esc(tt('comment.placeholder'))}"></textarea>
    <div class="tk-comment-mode__composer-foot"><span class="tk-text-muted tk-comment-mode__composer-context">${esc(tt('comment.context', { state, lang }))}</span>
      ${button({ label: tt('common.cancel'), size: 'sm', attrs: 'data-cancel' })}${button({ label: tt('comment.send'), variant: 'primary', size: 'sm', shortcut: 'Ctrl ↵', attrs: 'data-send' })}</div>`;
}

export interface CommentList {
  /** the comments of the page, whatever their status */
  total: number;
  counts: Record<CommentStatus, number>;
  filter: string;
  shown: readonly ReviewComment[];
}

export function listHtml({ total, counts, filter, shown }: CommentList) {
  return `<section class="tk-panel" aria-label="${esc(tt('comment.panel'))}">
    <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('comment.this-page'))}</p><h2 class="tk-panel__heading">${esc(tt('comment.panel'))}</h2></div>
      <div class="tk-panel__actions"><div>${button({ label: tt('nav.all-comments'), icon: 'external', variant: 'ghost', size: 'sm', iconOnly: true, href: '/comments/' })}${closeModeButton()}</div></div></header>
    <div class="tk-panel__body">
      ${total ? `<div class="tk-comment-mode__filters">${segmented({ label: tt('comments.filter'), value: filter, size: 'sm', options: [
        { value: 'open', label: `${tt('comment.status.open')} ${counts.open}` },
        { value: 'resolved', label: `${tt('comment.status.resolved')} ${counts.resolved}` },
        { value: 'done', label: `${tt('comment.status.done')} ${counts.done}` },
        { value: 'all', label: tt('comments.filter.all') },
      ] })}</div>` : ''}
      ${shown.length ? `<ul class="tk-comment-mode__list">${shown.map((comment) => `<li><a class="tk-comment-mode__link" href="#" data-open="${esc(comment.id)}">
        <span class="tk-comment-pin tk-comment-pin--${esc(comment.status)}" aria-hidden="true">${esc(numberOf(comment))}</span>
        <span class="tk-comment-mode__summary"><span class="tk-comment-mode__body">${esc(comment.body)}</span>
          <span class="tk-comment-mode__where tk-mono">${esc(comment.anchor.marker ? `[${comment.anchor.marker}]` : comment.anchor.component || comment.anchor.tag)}</span>
          <span class="tk-comment-mode__meta tk-text-muted">${esc(comment.state)} · ${esc(comment.lang)} · ${esc(formatDate(comment.createdOn))}</span></span>
        ${badge(statusName(comment.status), TONE[comment.status])}</a></li>`).join('')}</ul>`
        : `<div class="tk-empty-state"><span class="tk-empty-state__icon">${icon('comment', 'lg')}</span><h3>${esc(tt(total ? 'comment.none-status' : 'comment.empty.title'))}</h3><p class="tk-text-secondary">${esc(tt('comment.empty.hint'))}</p></div>`}
      ${shown.length ? `<p class="tk-comment-mode__tip tk-text-muted">${icon('info', 'sm')}<span>${esc(tt('comment.tip'))}</span></p>` : ''}
    </div>
  </section>`;
}

/** `elementShown`: whether the element of the comment is shown in this state. */
export function threadHtml(comment: ReviewComment, elementShown: boolean) {
  const history = comment.history.map((entry) => `<li><span class="tk-comment-mode__event tk-comment-mode__event--${esc(entry.status)}"></span><span><strong>${esc(entry.by)}</strong> ${esc(tt(`comment.history.${entry.status}`))}${entry.note ? `<q class="tk-comment-mode__note">${esc(entry.note)}</q>` : ''}</span><span class="tk-text-muted">${esc(formatDate(entry.on))}</span></li>`).join('');
  return `<section class="tk-panel" aria-label="${esc(tt('comment.thread'))}">
    <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt('comment.thread'))}</p><h2 class="tk-panel__heading tk-mono">${esc(comment.id)}</h2></div>
      <div class="tk-panel__actions"><div>${button({ label: tt('comment.back'), icon: 'chevron-left', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-back' })}${closeModeButton()}</div></div></header>
    <div class="tk-panel__body"><div class="tk-comment-mode__thread">
      <div class="tk-comment-mode__thread-head">${badge(statusName(comment.status), TONE[comment.status], true)}${elementShown ? '' : `<span class="tk-text-muted">${esc(tt('comment.hidden'))}</span>`}</div>
      ${comment.status === 'open'
        ? `<label class="tk-comment-mode__edit"><span class="tk-field__label">${esc(tt('comment.text'))}</span><textarea class="tk-input tk-comment-mode__textarea" rows="3" data-body>${esc(comment.body)}</textarea></label>`
        : `<p class="tk-comment-mode__quote">${esc(comment.body)}</p>`}
      <dl class="tk-comment-mode__anchor">
        <dt>${esc(tt('comment.element'))}</dt><dd class="tk-mono" title="${esc(comment.anchor.selector)}">${esc(whereOf(comment.anchor))}</dd>
        ${comment.anchor.text ? `<dt>${esc(tt('comment.text-shown'))}</dt><dd>“${esc(comment.anchor.text.slice(0, 80))}”</dd>` : ''}
        <dt>${esc(tt('comment.where'))}</dt><dd>${esc(comment.state)} · ${esc(comment.lang)}</dd>
        ${comment.origin ? `<dt>${esc(tt('comment.origin'))}</dt><dd class="tk-mono" title="${esc(comment.origin.selector)}">${esc(whereOf(comment.origin))}${comment.origin.text ? ` “${esc(comment.origin.text.slice(0, 40))}”` : ''}</dd>` : ''}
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
}
