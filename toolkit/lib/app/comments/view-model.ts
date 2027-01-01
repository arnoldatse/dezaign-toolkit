// The comments screen: the comments of a status and a search, the one selected, and what the person does with it.
import { groupByPage, shownComments } from '../../core/comment-filter.js';
import type { RawDesign } from '../../core/design-config.js';
import type { CommentStatus, ReviewComment } from '../../core/review-comment.js';
import { entryOfPath } from '../../core/spaces.js';
import type { Notifier } from '../shared/ports.js';
import { unlessRefused } from '../shared/refusal.js';
import { Signal } from '../shared/signal.js';
import type { CommentQuestions } from './ports.js';
import type { DeleteCommentUseCase, EditCommentTextUseCase, SetCommentStatusUseCase } from './use-cases.js';

export interface CommentsContext {
  config: Pick<RawDesign, 'pages' | 'components'>;
  specs: readonly { path: string; title: string }[];
  spaceTitle: (id: string) => string;
  /** the comments read at the arrival */
  comments: readonly ReviewComment[];
  /** the status the address asks for */
  status: string | null;
}

export interface CommentsDependencies {
  editText: Pick<EditCommentTextUseCase, 'execute'>;
  setStatus: Pick<SetCommentStatusUseCase, 'execute'>;
  remove: Pick<DeleteCommentUseCase, 'execute'>;
  questions: CommentQuestions;
  notifier: Notifier;
}

export interface CommentGroup {
  page: string;
  comments: ReviewComment[];
}

export class CommentsViewModel {
  /** `bar`: the filters and the counts; `list`: the list and the detail of the selected comment */
  readonly redraw = new Signal<'bar' | 'list'>();

  readonly #context: CommentsContext;
  readonly #dependencies: CommentsDependencies;
  #comments: ReviewComment[];
  #status: string;
  #query = '';
  #selected: ReviewComment | null = null;
  #groups: CommentGroup[] = [];

  constructor(context: CommentsContext, dependencies: CommentsDependencies) {
    this.#context = context;
    this.#dependencies = dependencies;
    this.#comments = [...context.comments];
    // the owner's job first: what agents resolved, to check
    this.#status = context.status ?? 'resolved';
  }

  /** every comment, whatever the filter */
  get comments(): readonly ReviewComment[] {
    return this.#comments;
  }

  get status(): string {
    return this.#status;
  }

  get query(): string {
    return this.#query;
  }

  /** the comments shown, by page */
  get groups(): readonly CommentGroup[] {
    return this.#groups;
  }

  get selected(): ReviewComment | null {
    return this.#selected;
  }

  count(status: CommentStatus): number {
    return this.#comments.filter((comment) => comment.status === status).length;
  }

  /** A page's title, a component's id, a spec's name; with its space when it has one. */
  titleOf(path: string): string {
    const shown = entryOfPath(this.#context.config, path);
    // `!`: a page of a valid design has a title
    const name = shown ? (shown.kind === 'page' ? shown.entry.title! : shown.entry.id) : this.#context.specs.find((spec) => spec.path === path)?.title ?? path;
    return shown?.entry.space ? `${name} · ${this.#context.spaceTitle(shown.entry.space)}` : name;
  }

  /** Draws the screen; a comment named by the address (`id`) is selected among all. */
  start(id: string): void {
    this.redraw.emit('bar');
    const asked = this.#comments.find((comment) => comment.id === id);
    if (asked) {
      this.#status = 'all';
      this.#selected = asked;
      this.redraw.emit('bar');
    }
    this.#list();
  }

  show(status: string): void {
    this.#status = status;
    this.#selected = null;
    this.#list();
  }

  search(typed: string): void {
    this.#query = typed.trim().toLowerCase();
    this.#list();
  }

  select(id: string): void {
    // `!`: a row clicked names one of the comments it was written from
    this.#selected = this.#comments.find((comment) => comment.id === id)!;
    this.#list();
  }

  /** Saves the text typed for the selected comment. */
  async saveText(text: string): Promise<void> {
    const comment = this.#selected;
    if (!comment) return;
    const saved = await this.#unlessRefused(() => this.#dependencies.editText.execute(comment.id, text));
    if (!saved) return;
    // the same object: the session holds it too
    Object.assign(comment, saved.value);
    this.#dependencies.notifier.say({ key: 'comment.text-saved', params: { id: comment.id } });
    this.#list();
  }

  /** Marks the selected comment done, or opens it again, with a note. */
  async setStatus(status: CommentStatus, note: string): Promise<void> {
    const comment = this.#selected;
    if (!comment) return;
    const saved = await this.#unlessRefused(() => this.#dependencies.setStatus.execute(comment.id, status, note));
    if (!saved) return;
    Object.assign(comment, saved.value);
    this.#dependencies.notifier.say({ key: status === 'done' ? 'comment.marked-done' : 'comment.reopened', params: { id: comment.id } });
    this.redraw.emit('bar');
    this.#list();
  }

  /** Removes the selected comment, after a question. */
  async delete(): Promise<void> {
    const comment = this.#selected;
    if (!comment) return;
    if (!(await this.#dependencies.questions.confirmDelete(comment.id))) return;
    if (!(await this.#unlessRefused(() => this.#dependencies.remove.execute(comment.id)))) return;
    this.#comments = this.#comments.filter((item) => item !== comment);
    this.#selected = null;
    this.#dependencies.notifier.say({ key: 'comment.deleted', params: { id: comment.id } });
    this.redraw.emit('bar');
    this.#list();
  }

  // the selected comment stays while it is shown; else the first one shown is
  #list() {
    const shown = shownComments(this.#comments, this.#status, this.#query, (page) => this.titleOf(page));
    if (this.#selected && !shown.includes(this.#selected)) this.#selected = null;
    this.#selected ??= shown[0] ?? null;
    this.#groups = groupByPage(shown);
    this.redraw.emit('list');
  }

  #unlessRefused<Value>(write: () => Promise<Value>) {
    return unlessRefused(write, this.#dependencies.notifier, 'comment.not-saved');
  }
}
