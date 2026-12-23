// A text cut to a number of UTF-16 units, without keeping the first half of a pair (an emoji) alone at the end: written in UTF-8
// it would be U+FFFD (DT-72). With no `max`, only such a half already at the end of the text goes.
export const cut = (text: string, max: number = text.length) => text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '');
