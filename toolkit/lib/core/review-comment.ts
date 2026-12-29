// A review comment as the toolkit's screens read it, and what they say of one.

export type CommentStatus = 'open' | 'resolved' | 'done';

/** What finds the element of a comment again on its page. */
export interface Anchor {
  selector: string;
  marker: string;
  component: string;
  i18n: string;
  text: string;
  tag: string;
}

export interface ReviewComment {
  id: string;
  status: CommentStatus;
  page: string;
  state: string;
  lang: string;
  anchor: Anchor;
  /** the first anchor of a comment that moved, and when it was made */
  origin?: Anchor & { on: string };
  body: string;
  createdOn: string;
  history: { on: string; by: string; status: CommentStatus; note: string }[];
}

/** The number of its pin: 'C-007' gives '7'. */
export const numberOf = (comment: Pick<ReviewComment, 'id'>): string => comment.id.slice(2).replace(/^0+/, '');

/** Where its element is: its section marker, its component and its tag, those it has. */
export const whereOf = (anchor: Pick<Anchor, 'marker' | 'component' | 'tag'>): string => [anchor.marker && `[${anchor.marker}]`, anchor.component, anchor.tag].filter(Boolean).join(' · ');

/** Whether a comment is of this state of its page; one that names none is of "default". */
export const isInState = (comment: Pick<ReviewComment, 'state'>, state: string): boolean => (comment.state || 'default') === state;

export const isOpen = (comment: Pick<ReviewComment, 'status'>): boolean => comment.status === 'open';

/** The open comments of a page. */
export const openCount = (comments: readonly Pick<ReviewComment, 'page' | 'status'>[], path: string): number => comments.filter((comment) => comment.page === path && isOpen(comment)).length;
