// The Comment mode: the comments of a page, those of the state shown, one comment and what the person does with it.
import { isInState } from '../../core/review-comment.js';
import type { Anchor, CommentStatus, ReviewComment } from '../../core/review-comment.js';
import type { CommentQuestions } from '../comments/ports.js';
import type { AddCommentUseCase, DeleteCommentUseCase, EditCommentTextUseCase, ListCommentsUseCase, SetCommentStatusUseCase } from '../comments/use-cases.js';
import type { Notifier } from '../shared/ports.js';
import { unlessRefused } from '../shared/refusal.js';
import { Signal } from '../shared/signal.js';

export interface CommentModeContext {
  /** the path of the page */
  page: string;
  /** the state shown */
  state: string;
  /** the language shown */
  lang: string;
  /** the comment the address asks to open */
  asked: string | null;
}

export interface CommentModeDependencies {
  list: Pick<ListCommentsUseCase, 'execute'>;
  add: Pick<AddCommentUseCase, 'execute'>;
  editText: Pick<EditCommentTextUseCase, 'execute'>;
  setStatus: Pick<SetCommentStatusUseCase, 'execute'>;
  remove: Pick<DeleteCommentUseCase, 'execute'>;
  questions: CommentQuestions;
  notifier: Notifier;
}

export class CommentModeViewModel {
  /** the mode was entered or left (`active` says which) */
  readonly toggled = new Signal<void>();
  /** the list of the comments is to be shown */
  readonly listAsked = new Signal<void>();
  /** a comment is to be shown, its element brought into view with `scroll` */
  readonly threadAsked = new Signal<{ comment: ReviewComment; scroll: boolean }>();
  /** the address to load: the comment is of another state of the page */
  readonly left = new Signal<string>();
  /** what was typed is blank: nothing is sent */
  readonly blank = new Signal<void>();
  /** a comment was added or edited: the pins are to be drawn, and the list when it is shown */
  readonly refreshed = new Signal<void>();
  /** a comment was removed or moved to another status: the pins are to be drawn */
  readonly pinsChanged = new Signal<void>();

  readonly #context: CommentModeContext;
  readonly #dependencies: CommentModeDependencies;
  #comments: ReviewComment[] = [];
  #active = false;
  #filter = 'open';

  constructor(context: CommentModeContext, dependencies: CommentModeDependencies) {
    this.#context = context;
    this.#dependencies = dependencies;
  }

  async load(): Promise<void> {
    this.#comments = await this.#dependencies.list.execute();
  }

  get active(): boolean {
    return this.#active;
  }

  get asked(): string | null {
    return this.#context.asked;
  }

  /** 'all' or a status */
  get filter(): string {
    return this.#filter;
  }

  setCommenting(on: boolean): void {
    this.#active = on;
    this.toggled.emit();
  }

  /** The comments of this page in the state shown: those that have a pin. */
  here(): ReviewComment[] {
    return this.onThisPage().filter((comment) => isInState(comment, this.#context.state));
  }

  /** The comments of this page, whatever their state. */
  onThisPage(): ReviewComment[] {
    return this.#comments.filter((comment) => comment.page === this.#context.page);
  }

  counts(): Record<CommentStatus, number> {
    const all = this.onThisPage();
    const count = (status: CommentStatus) => all.filter((comment) => comment.status === status).length;
    return { open: count('open'), resolved: count('resolved'), done: count('done') };
  }

  /** The list: the comments of this page the filter keeps, the last one first. */
  listed(): ReviewComment[] {
    return this.onThisPage().filter((comment) => this.#filter === 'all' || comment.status === this.#filter).sort((a, b) => b.id.localeCompare(a.id));
  }

  chooseFilter(filter: string): void {
    this.#filter = filter;
    this.listAsked.emit();
  }

  /** Shows a comment; one of another state loads the page in its state. An unknown id does nothing. */
  open(id: string, href: string, scroll = false): void {
    const comment = this.#comments.find((item) => item.id === id);
    if (!comment) return;
    if (isInState(comment, this.#context.state)) return this.threadAsked.emit({ comment, scroll });
    const url = new URL(href);
    url.searchParams.set('state', comment.state);
    url.searchParams.set('comment', id);
    url.searchParams.set('mode', 'comment');
    this.left.emit(url.href);
  }

  /** Adds a comment on an element of the page; `close` closes the field it was written in. Only a refusal is said. */
  async add(anchor: Anchor, body: string, close: () => void): Promise<void> {
    if (!body.trim()) return this.blank.emit();
    const { page, state, lang } = this.#context;
    const created = await this.#unlessRefused(() => this.#dependencies.add.execute({ page, state, lang, anchor, body }));
    if (!created) return;
    this.#comments.push(created.value);
    close();
    this.refreshed.emit();
    this.#dependencies.notifier.say({ key: 'comment.added', params: { id: created.value.id } });
  }

  async saveText(comment: ReviewComment, text: string): Promise<void> {
    const saved = await this.#unlessRefused(() => this.#dependencies.editText.execute(comment.id, text));
    if (!saved) return;
    Object.assign(comment, saved.value);
    this.#dependencies.notifier.say({ key: 'comment.text-saved', params: { id: comment.id } });
    this.refreshed.emit();
  }

  async setStatus(comment: ReviewComment, status: CommentStatus, note: string): Promise<void> {
    const saved = await this.#unlessRefused(() => this.#dependencies.setStatus.execute(comment.id, status, note));
    if (!saved) return;
    Object.assign(comment, saved.value);
    this.#dependencies.notifier.say({ key: status === 'done' ? 'comment.marked-done' : 'comment.reopened', params: { id: comment.id } });
    this.#redraw();
  }

  async delete(comment: ReviewComment): Promise<void> {
    if (!(await this.#dependencies.questions.confirmDelete(comment.id))) return;
    if (!(await this.#unlessRefused(() => this.#dependencies.remove.execute(comment.id)))) return;
    this.#comments = this.#comments.filter((item) => item !== comment);
    this.#dependencies.notifier.say({ key: 'comment.deleted', params: { id: comment.id } });
    this.#redraw();
  }

  #redraw() {
    this.pinsChanged.emit();
    if (this.#active) this.listAsked.emit();
  }

  #unlessRefused<Value>(write: () => Promise<Value>) {
    return unlessRefused(write, this.#dependencies.notifier, 'comment.not-saved');
  }
}
