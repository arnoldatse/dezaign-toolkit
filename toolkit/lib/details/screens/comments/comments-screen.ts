// The comments page (design: design/pages/comments, DC-001): every review comment, filtered by status (To check first: the
// owner's job), grouped by page, searchable; the selected one at the right. What the person does is the view model's
// (lib/app/comments/); this composes it, draws what it says and listens.
// The `!`: an element or a data-* attribute read is the one of the markup written by comments-html.ts (or in index.html) or
// of the selector just matched.
import type { CommentQuestions } from '../../../app/comments/ports.js';
import { DeleteCommentUseCase, EditCommentTextUseCase, SetCommentStatusUseCase } from '../../../app/comments/use-cases.js';
import { CommentsViewModel } from '../../../app/comments/view-model.js';
import type { CommentStatus } from '../../../core/review-comment.js';
import { notifier } from '../../dom/notifier.js';
import { startShell } from '../../dom/shell.js';
import { translateTooling, tt } from '../../dom/toolkit-i18n.js';
import { confirmDialog, esc, onSegmented } from '../../dom/ui.js';
import { HttpClient } from '../../http/http-client.js';
import { HttpCommentRepository } from '../../http/http-comments.js';
import { session, shellSource, spaceTitle } from '../design-session.js';
import { barHtml, detailHtml, listHtml } from './comments-html.js';

const { comments, config, specs } = session;

const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;

const questions: CommentQuestions = {
  confirmDelete: (id) => confirmDialog({ heading: tt('comment.delete-heading'), body: `<p>${esc(tt('comment.delete-confirm', { id }))}</p>`, action: tt('common.delete'), tone: 'danger' }),
};

function createModel(): CommentsViewModel {
  const repository = new HttpCommentRepository(new HttpClient((url, init) => fetch(url, init)));
  return new CommentsViewModel(
    { config, specs, spaceTitle, comments, status: new URLSearchParams(location.search).get('status') },
    {
      editText: new EditCommentTextUseCase(repository),
      setStatus: new SetCommentStatusUseCase(repository),
      remove: new DeleteCommentUseCase(repository),
      questions,
      notifier,
    },
  );
}

function draw(model: CommentsViewModel, part: 'bar' | 'list') {
  if (part === 'bar') {
    $('.tk-comments__bar').innerHTML = barHtml(model);
    return;
  }
  $('.tk-comments__main').innerHTML = listHtml(model);
  $('.tk-comments__detail-host').innerHTML = detailHtml(model.selected, (page) => model.titleOf(page));
}

async function act(model: CommentsViewModel, event: Event) {
  const target = event.target as Element;
  const row = target.closest<HTMLElement>('.tk-comments__link');
  if (row) {
    event.preventDefault();
    return model.select(row.dataset.id!);
  }
  if (!model.selected) return;
  if (target.closest('[data-save-text]')) return model.saveText(($('[data-body]') as HTMLTextAreaElement).value);
  if (target.closest('[data-delete]')) return model.delete();
  const change = target.closest<HTMLElement>('[data-status]');
  // `as`: the data-status of the markup is a status
  if (change) return model.setStatus(change.dataset.status as CommentStatus, ($('[data-note]') as HTMLTextAreaElement).value);
}

export function startCommentsScreen(): void {
  const model = createModel();
  model.redraw.on((part) => draw(model, part));
  document.addEventListener('click', (event) => act(model, event));
  onSegmented($('.tk-comments__bar'), (value) => model.show(value));
  $('.tk-comments__bar').addEventListener('input', (event) => {
    if (!(event.target as Element).matches('[data-search]')) return;
    model.search((event.target as HTMLInputElement).value);
  });

  startShell(shellSource);
  translateTooling();
  model.start(location.hash.slice(1));
}
