// The id of the next item of a list whose ids are a letter and a number (e12, n3, l1).

/** The prefix, then one more than the highest number of the items (1 for none). */
export const nextId = (prefix: string, items: readonly { id: string }[]): string => `${prefix}${Math.max(0, ...items.map((item) => Number(item.id.slice(1)))) + 1}`;
