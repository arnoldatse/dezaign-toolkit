// defineComponent: a light-DOM custom element rendered once from its attributes and children.
// No shadow DOM, so the global tokens and styles apply and the rendered markup is plain HTML.
//
//   defineComponent('ds-button', ({ attrs, slots }) => `<button class="button button--${attrs.variant ?? 'primary'}">${slots.default}</button>`);
//
// attrs: the element's attributes. slots: the inner HTML of the children marked slot="name",
// and slots.default for the rest.

/** The keys of the texts that have an `.other` plural form, without it: `CountedKey<StringKeys>`. */
export type CountedKey<Key extends string> = Key extends `${infer Stem}.other` ? Stem : never;

type Slots = { default: string; [name: string]: string | undefined };

/**
 * A light-DOM custom element rendered once from its attributes and children. `attrs`: the element's attributes; `slots`: the
 * inner HTML of the children marked slot="name", and `slots.default` for the rest. An attribute is a text or is not there, and
 * so is a named slot.
 */
export function defineComponent<Attributes extends { [Name in keyof Attributes]?: string } = Partial<Record<string, string>>>(
  name: string,
  render: (input: { attrs: Attributes; slots: Slots }) => string,
): void {
  customElements.define(
    name,
    class extends HTMLElement {
      connectedCallback() {
        if (this.dataset.rendered) return;
        this.dataset.rendered = 'true';
        this.innerHTML = render({ attrs: readAttributes(this) as Attributes, slots: readSlots(this) });
      }
    },
  );
}

function readAttributes(element: Element) {
  return Object.fromEntries([...element.attributes].map((attribute) => [attribute.name, attribute.value]));
}

function readSlots(element: Element) {
  const slots: Slots = { __proto__: null!, default: '' }; // null!: the prototype, not a slot the type would hold
  [...element.childNodes].forEach((node) => {
    const slot = node.nodeType === 1 ? (node as Element).getAttribute('slot') : null;
    if (slot) {
      (node as Element).removeAttribute('slot');
      slots[slot] = (slots[slot] ?? '') + (node as Element).outerHTML;
      return;
    }
    slots.default += serialize(node);
  });
  return slots;
}

function serialize(node: ChildNode) {
  if (node.nodeType === 1) return (node as Element).outerHTML;
  if (node.nodeType === 8) return `<!--${(node as Comment).data}-->`; // keep the section markers of the page
  return escape(node.textContent!); // !: a node that is no element nor comment is a text, which has one
}

function escape(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}
