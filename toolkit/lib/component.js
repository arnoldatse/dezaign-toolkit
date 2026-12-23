// defineComponent: a light-DOM custom element rendered once from its attributes and children.
// No shadow DOM, so the global tokens and styles apply and the rendered markup is plain HTML.
//
//   defineComponent('ds-button', ({ attrs, slots }) => `<button class="button button--${attrs.variant ?? 'primary'}">${slots.default}</button>`);
//
// attrs: the element's attributes. slots: the inner HTML of the children marked slot="name",
// and slots.default for the rest.

export function defineComponent(name, render) {
  customElements.define(
    name,
    class extends HTMLElement {
      connectedCallback() {
        if (this.dataset.rendered) return;
        this.dataset.rendered = 'true';
        this.innerHTML = render({ attrs: readAttributes(this), slots: readSlots(this) });
      }
    },
  );
}

function readAttributes(element) {
  return Object.fromEntries([...element.attributes].map((attribute) => [attribute.name, attribute.value]));
}

function readSlots(element) {
  const slots = { __proto__: null, default: '' };
  [...element.childNodes].forEach((node) => {
    const slot = node.nodeType === 1 ? node.getAttribute('slot') : null;
    if (slot) {
      node.removeAttribute('slot');
      slots[slot] = (slots[slot] ?? '') + node.outerHTML;
      return;
    }
    slots.default += serialize(node);
  });
  return slots;
}

function serialize(node) {
  if (node.nodeType === 1) return node.outerHTML;
  if (node.nodeType === 8) return `<!--${node.data}-->`; // keep the section markers of the page
  return escape(node.textContent);
}

function escape(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}
