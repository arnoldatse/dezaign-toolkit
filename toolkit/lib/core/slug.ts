// The name of a folder, a space or a theme made from what a person typed. May be empty. markdown.slugOf is another rule.

/** Lower case, accents removed, every run of other characters one '-', none at the ends. */
export const slug = (text: string): string => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
