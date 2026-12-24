// The ports every feature of the front-end may use.

export interface Today {
  /** AAAA-MM-JJ, in UTC (the start of toISOString()) */
  today(): string;
}

export interface Notice {
  /** the key of its text */
  key: string;
  params?: Record<string, unknown> | undefined;
  tone?: 'success' | 'info' | 'danger' | undefined;
  action?: { key: string; run: () => unknown } | undefined;
}

export interface Notifier {
  /** Shows the notice; the view writes its text. */
  say(notice: Notice): void;
}
