// The markup of the board: the space select, the filter chips, the zoom bar, the blocks of the plane with their cards, and
// the question of a move to another space.
// The `!`: a space's id given to `spaceTitle` or `depthOf` is one of the tree.
import type { BoardBlock } from '../../../app/board/view-model.js';
import { ALL_CARDS, ALL_SPACES } from '../../../core/board-filter.js';
import type { FilterCounts } from '../../../core/board-filter.js';
import type { DesignItem, SpecItem } from '../../../core/design-items.js';
import { depthOf } from '../../../core/spaces.js';
import type { ShellSpace } from '../../../app/design/ports.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { badge, button, esc, icon, TONE } from '../../dom/ui.js';

/** What the cards of the plane take from the screen. */
export interface CardContext {
  /** the language of the design the previews and links open in */
  lang: string;
  openCount: (path: string) => number;
  /** more than one space: a card can be moved to another */
  movable: boolean;
}

type Card = DesignItem & { inherited?: boolean };

const option = (space: ShellSpace, selected: string) => `<option value="${esc(space.id)}"${space.id === selected ? ' selected' : ''}>${'\u2003'.repeat(depthOf(space.id))}${esc(space.title)}</option>`;

export const spacePickerHtml = (spaces: readonly ShellSpace[], shown: string) => `<label class="tk-board__space-pick"><span class="tk-visually-hidden">${esc(tt('spaces.label'))}</span>${icon('layers', 'sm')}<select class="tk-input tk-input--sm" data-board-space aria-label="${esc(tt('spaces.label'))}">
    <option value="${ALL_SPACES}"${shown === ALL_SPACES ? ' selected' : ''}>${esc(tt('spaces.all'))}</option>
    ${spaces.map((space) => option(space, shown)).join('')}</select></label>`;

/** The filters: All, each status, With open comments; `counts` are those of the whole design. */
export function filtersHtml(counts: FilterCounts, chosen: string): string {
  const chip = (value: string, label: string, n: number, iconName?: string) => `<button type="button" class="tk-chip" data-filter="${value}" aria-pressed="${value === chosen}">${iconName ? icon(iconName, 'sm') : ''}<span>${esc(label)}</span><span class="tk-chip__count">${n}</span></button>`;
  return [
    chip(ALL_CARDS, tt('board.filter.all'), counts.all),
    ...(['draft', 'review', 'validated'] as const).map((status) => chip(status, tt(`status.${status}`), counts[status])),
    chip('open', tt('board.filter.open'), counts.open, 'comment'),
  ].join('');
}

export const zoomBarHtml = () => `${button({ label: tt('zoom.out'), icon: 'minus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="-1"' })}<output class="tk-board__zoom-value tk-mono">100%</output>${button({ label: tt('zoom.in'), icon: 'plus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="1"' })}${button({ label: tt('zoom.fit'), icon: 'fit', variant: 'quiet', size: 'sm', attrs: 'data-zoom="0"' })}`;

const frameLink = (path: string) => `/frame/?page=${encodeURIComponent(path)}`;

function cardHtml(item: Card, { lang, openCount, movable }: CardContext) {
  const open = openCount(item.path);
  const href = `${item.path}?lang=${lang}`;
  const frame = frameLink(item.path);
  return `<article class="tk-board__card" data-status="${esc(item.status)}" data-open="${open}" data-name="${esc(item.title.toLowerCase())}">
    <a class="tk-board__preview" href="${href}" tabindex="-1" aria-hidden="true"><iframe data-src="${item.path}?lang=${lang}&shot=1" title="${esc(item.title)}" tabindex="-1" loading="lazy"></iframe></a>
    <div class="tk-board__meta">
      <a class="tk-board__name" href="${href}">${esc(item.title)}</a>
      ${open ? `<a class="tk-board__comments" href="${href}&mode=comment" title="${esc(tt('board.open-comments', { n: open }))}">${icon('comment', 'sm')}${open}</a>` : ''}
      ${badge(tt(`status.${item.status}`), TONE[item.status], true)}
    </div>
    ${item.kind === 'page' ? `<span class="tk-board__states tk-text-muted" data-states-of="${item.path}"></span>` : ''}
    <div class="tk-board__quick">
      ${movable && !item.inherited ? button({ label: tt('spaces.move'), icon: 'layers', variant: 'ghost', size: 'sm', iconOnly: true, attrs: `data-move-space="${esc(`${item.kind}s|${item.id}|${item.space}`)}"` }) : ''}
      ${button({ label: tt('board.open-frame'), icon: 'frame', variant: 'ghost', size: 'sm', iconOnly: true, href: frame })}
      ${button({ label: tt('board.page-comments'), icon: 'comment', variant: 'ghost', size: 'sm', iconOnly: true, href: `${href}&mode=comment&panel=comments` })}
    </div>
  </article>`;
}

function sectionHtml(title: string, list: readonly Card[], context: CardContext, { parts = false, inherited = false } = {}) {
  return list.length ? `<section class="tk-board__section${inherited ? ' tk-board__section--inherited' : ''}" data-section><h2 class="tk-board__heading"><span>${esc(title)}</span><span class="tk-text-muted">${list.length}</span></h2><div class="tk-board__grid${parts ? ' tk-board__grid--parts' : ''}">${list.map((item) => cardHtml(item, context)).join('')}</div></section>` : '';
}

const specCardHtml = (spec: SpecItem, lang: string) => `<article class="tk-board__card" data-status="spec" data-open="0" data-name="${esc(spec.title.toLowerCase())}">
  <a class="tk-board__preview" href="${spec.path}?lang=${lang}" tabindex="-1" aria-hidden="true"><iframe data-src="${spec.path}?lang=${lang}&shot=1" title="${esc(spec.title)}" tabindex="-1" loading="lazy"></iframe></a>
  <div class="tk-board__meta"><a class="tk-board__name" href="${spec.path}?lang=${lang}">${esc(spec.title)}</a></div></article>`;

// one section per folder (design.json "folder"), the pages and components without folder first; the space's spec after them,
// then, one space shown, the components it gets from the spaces above it, dimmed
function blockBodyHtml({ sections, spec, inherited }: BoardBlock, context: CardContext, spaceTitle: (id: string) => string) {
  const titles = { page: tt('board.pages'), component: tt('board.components') };
  const folders = sections
    .map(({ kind, folder, items }) => sectionHtml(folder ? `${titles[kind]} · ${folder}` : titles[kind], items, context, { parts: kind === 'component' })).join('');
  const above = inherited.map((level) => sectionHtml(tt('spaces.inherited', { space: spaceTitle(level.space) }), level.items, context, { parts: true, inherited: true })).join('');
  return `${folders}${spec ? `<section class="tk-board__section" data-section><h2 class="tk-board__heading"><span>${esc(tt('board.spec'))}</span></h2><div class="tk-board__grid">${specCardHtml(spec, context.lang)}</div></section>` : ''}${above}`;
}

function blockHtml(block: BoardBlock, context: CardContext, spaceTitle: (id: string) => string) {
  const body = blockBodyHtml(block, context, spaceTitle);
  // movable: there is more than one space, so each one has its block and title
  if (!context.movable) return body;
  const { space } = block;
  return `<div class="tk-board__space" data-space-block><h2 class="tk-board__space-title">${icon(space.id ? 'layers' : 'globe')}<span>${esc(space.title)}</span>${space.id ? `<span class="tk-mono tk-text-muted">${esc(space.id)}</span>` : ''}</h2>${body || `<p class="tk-text-muted tk-board__space-empty">${esc(tt('spaces.empty'))}</p>`}</div>`;
}

export const emptyBoardHtml = () => `<div class="tk-empty-state tk-board__empty"><span class="tk-empty-state__icon">${icon('board', 'lg')}</span><h2>${esc(tt('board.empty.title'))}</h2><p class="tk-text-secondary">${esc(tt('board.empty.hint'))}</p><code class="tk-board__prompt">${esc(tt('board.empty.prompt'))}</code>${button({ label: tt('board.empty.copy'), icon: 'copy', variant: 'quiet', attrs: 'data-copy-prompt' })}</div>`;

export function planeHtml(blocks: readonly BoardBlock[], context: CardContext, spaceTitle: (id: string) => string): string {
  return `${blocks.map((block) => blockHtml(block, context, spaceTitle)).join('')}
    <div class="tk-empty-state tk-board__no-match" hidden><span class="tk-empty-state__icon">${icon('filter', 'lg')}</span><h2>${esc(tt('board.no-match.title'))}</h2><p class="tk-text-secondary">${esc(tt('board.no-match.hint'))}</p>${button({ label: tt('board.no-match.reset'), attrs: 'data-reset-filters' })}</div>`;
}

export const moveQuestionHtml = (spaces: readonly ShellSpace[], from: string) => `<p class="tk-text-secondary">${esc(tt('spaces.move-body'))}</p><label class="tk-field"><span class="tk-field__label">${esc(tt('spaces.label'))}</span><select class="tk-input" data-move-to>${spaces.map((space) => option(space, from)).join('')}</select></label>`;
