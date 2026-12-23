// The types of component.js, for the TypeScript of a design: `import { defineComponent } from '/lib/component.js'`.

/**
 * A light-DOM custom element rendered once from its attributes and children. `attrs`: the element's attributes; `slots`: the
 * inner HTML of the children marked slot="name", and `slots.default` for the rest. An attribute is a text or is not there, and
 * so is a named slot.
 */
export declare function defineComponent<Attributes extends { [Name in keyof Attributes]?: string } = Partial<Record<string, string>>>(
  name: string,
  render: (input: { attrs: Attributes; slots: { default: string; [name: string]: string | undefined } }) => string,
): void;

/** The keys of the texts that have an `.other` plural form, without it: `CountedKey<StringKeys>`. */
export type CountedKey<Key extends string> = Key extends `${infer Stem}.other` ? Stem : never;
