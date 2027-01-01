// The markup of the comments screen: the filters and the counts, the comments by page, the one selected.
import type { CommentsViewModel } from '../../../app/comments/view-model.js';
import { commentLink } from '../../../core/comment-filter.js';
import { numberOf, whereOf } from '../../../core/review-comment.js';
import type { ReviewComment } from '../../../core/review-comment.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { badge, button, esc, formatDate, icon, segmented, TONE } from '../../dom/ui.js';

export function barHtml(model: CommentsViewModel): string {
  return `
    <h1 class="tk-comments__title">${esc(tt('comments.title'))}</h1>
    ${segmented({ label: tt('comments.show'), value: model.status, size: 'sm', options: [
      { value: 'resolved', label: `${tt('comments.filter.resolved')} ${model.count('resolved')}` },
      { value: 'open', label: `${tt('comments.filter.open')} ${model.count('open')}` },
      { value: 'done', label: `${tt('comments.filter.done')} ${model.count('done')}` },
      { value: 'all', label: tt('comments.filter.all') },
    ] })}
    <div class="tk-search tk-comments__search"><span class="tk-search__icon">${icon('search', 'sm')}</span><input class="tk-input tk-input--sm" type="search" data-search value="${esc(model.query)}" placeholder="${esc(tt('comments.search'))}" aria-label="${esc(tt('comments.search'))}"></div>
    <p class="tk-comments__summary-line tk-text-secondary">${esc(tt('comments.count', { open: model.count('open'), resolved: model.count('resolved'), done: model.count('done') }))}</p>`;
}

export function listHtml(model: CommentsViewModel): string {
  const { groups, selected, status } = model;
  return groups.length
    ? groups.map(({ page, comments }) => `<section class="tk-comments__group"><h2 class="tk-comments__page">${icon(/(^|\/)components\//.test(page) ? 'component' : 'page', 'sm')}<span>${esc(model.titleOf(page))}</span><span class="tk-text-muted tk-comments__count">${comments.length}</span></h2>
        <ul class="tk-comments__list">${comments.map((comment) => `<li class="tk-comments__item"><a class="tk-comments__link" href="#${esc(comment.id)}" data-id="${esc(comment.id)}"${comment === selected ? ' aria-current="true"' : ''}>
          <span class="tk-comment-pin tk-comment-pin--${esc(comment.status)}" aria-hidden="true">${esc(numberOf(comment))}</span>
          <span class="tk-comments__summary"><span>${esc(comment.body)}</span><span class="tk-comments__where"><span class="tk-mono">${esc(whereOf(comment.anchor))}</span><span class="tk-text-muted">${esc(comment.state)} · ${esc(comment.lang)} · ${esc(formatDate(comment.createdOn))}</span></span></span>
          <span class="tk-comments__id tk-mono tk-text-muted">${esc(comment.id)}</span></a></li>`).join('')}</ul></section>`).join('')
    : `<div class="tk-empty-state"><span class="tk-empty-state__icon">${icon(status === 'resolved' ? 'check' : 'comment', 'lg')}</span><h2>${esc(tt(status === 'resolved' ? 'comments.clear.title' : 'comments.none'))}</h2><p class="tk-text-secondary">${esc(tt(status === 'resolved' ? 'comments.clear.hint' : 'comments.lead'))}</p></div>`;
}

const noneSelectedHtml = () => `<section class="tk-panel" aria-label="${esc(tt('comments.detail'))}"><header class="tk-panel__header"><div class="tk-panel__titles"><h2 class="tk-panel__heading">${esc(tt('comments.detail'))}</h2></div></header>
      <div class="tk-panel__body"><div class="tk-empty-state"><span class="tk-empty-state__icon">${icon('comment', 'lg')}</span><h3>${esc(tt('comments.none-selected'))}</h3><p class="tk-text-secondary">${esc(tt('comments.none-selected-hint'))}</p></div></div></section>`;

export function detailHtml(comment: ReviewComment | null, titleOf: (page: string) => string): string {
  if (!comment) return noneSelectedHtml();
  const history = comment.history.map((entry) => `<li><span class="tk-comments__event tk-comments__event--${esc(entry.status)}"></span><span><strong>${esc(entry.by)}</strong> ${esc(tt(`comment.history.${entry.status}`))}${entry.note ? `<q class="tk-comments__note">${esc(entry.note)}</q>` : ''}</span><span class="tk-text-muted">${esc(formatDate(entry.on))}</span></li>`).join('');
  return `<section class="tk-panel" aria-label="${esc(tt('comments.detail'))}">
    <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(tt(comment.status === 'resolved' ? 'comments.waiting' : 'comments.detail'))}</p><h2 class="tk-panel__heading tk-mono">${esc(comment.id)}</h2></div></header>
    <div class="tk-panel__body"><div class="tk-comments__detail">
      <div class="tk-comments__detail-head">${badge(tt(`comment.status.${comment.status}`), TONE[comment.status], true)}</div>
      ${comment.status === 'open'
        ? `<label class="tk-field"><span class="tk-field__label">${esc(tt('comment.text'))}</span><textarea class="tk-input tk-comments__textarea" rows="3" data-body>${esc(comment.body)}</textarea></label>`
        : `<p class="tk-comments__quote">${esc(comment.body)}</p>`}
      <dl class="tk-comments__anchor">
        <dt>${esc(tt('comment.page'))}</dt><dd>${esc(titleOf(comment.page))}</dd>
        <dt>${esc(tt('comment.element'))}</dt><dd class="tk-mono" title="${esc(comment.anchor.selector)}">${esc(whereOf(comment.anchor))}</dd>
        ${comment.anchor.i18n ? `<dt>${esc(tt('comment.key'))}</dt><dd class="tk-mono">${esc(comment.anchor.i18n)}</dd>` : ''}
        ${comment.anchor.text ? `<dt>${esc(tt('comment.text-shown'))}</dt><dd>“${esc(comment.anchor.text.slice(0, 80))}”</dd>` : ''}
        <dt>${esc(tt('comment.where'))}</dt><dd>${esc(comment.state)} · ${esc(comment.lang)}</dd>
        ${comment.origin ? `<dt>${esc(tt('comment.origin'))}</dt><dd class="tk-mono" title="${esc(comment.origin.selector)}">${esc(whereOf(comment.origin))}${comment.origin.text ? ` “${esc(comment.origin.text.slice(0, 40))}”` : ''}</dd>` : ''}
      </dl>
      <h3 class="tk-eyebrow">${esc(tt('comment.history'))}</h3>
      <ol class="tk-comments__history">${history}</ol>
      <label class="tk-field"><span class="tk-field__label">${esc(tt('comment.note'))}</span><textarea class="tk-input" rows="2" placeholder="${esc(tt('comment.note-placeholder'))}" data-note></textarea></label>
    </div></div>
    <footer class="tk-panel__footer"><div>
      ${button({ label: tt('common.delete'), icon: 'trash', variant: 'ghost', attrs: 'data-delete' })}
      ${button({ label: tt('comments.go'), icon: 'external', href: commentLink(comment) })}
      ${comment.status === 'open' ? button({ label: tt('comment.save-text'), attrs: 'data-save-text' }) : ''}
      ${comment.status !== 'open' ? button({ label: tt('comment.reopen'), icon: 'reopen', attrs: 'data-status="open"' }) : ''}
      ${comment.status !== 'done' ? button({ label: tt('comment.mark-done'), icon: 'check', variant: comment.status === 'resolved' ? 'primary' : 'secondary', attrs: 'data-status="done"' }) : ''}
    </div></footer>
  </section>`;
}
