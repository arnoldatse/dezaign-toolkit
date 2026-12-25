// What the person closed, in a tree of folders or of spaces.

/** A new set: `closed` without `id` when it is opened, with it when it is closed. */
export function withOpen(closed: ReadonlySet<string>, id: string, open: boolean): Set<string> {
  const next = new Set(closed);
  if (open) next.delete(id);
  else next.add(id);
  return next;
}
