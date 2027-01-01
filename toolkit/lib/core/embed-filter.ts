// The filter of the list of canvases a document can show (its insert dialog): every word typed is in the name or the id.

/** The text a choice is searched in: its name, then its id, in lower case. */
export const embedSearchText = (name: string, id: string): string => `${name} ${id}`.toLowerCase();

/** Whether every word typed, in any letter case, is somewhere in the text of a choice (given by embedSearchText). */
export const holdsEveryWord = (text: string, typed: string): boolean => typed.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word));
