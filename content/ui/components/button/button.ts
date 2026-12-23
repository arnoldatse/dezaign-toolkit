import { defineComponent } from '/lib/component.js';
import type { StringKeys } from '../../i18n/keys.js';

// <ds-button variant="…" label="key" [href="/pages/x/"]></ds-button>
export type ButtonVariant = 'primary' | 'ghost' | 'danger';

export interface ButtonAttributes {
  variant?: ButtonVariant;
  label: StringKeys;
  href?: `/pages/${string}/`;
}

defineComponent<ButtonAttributes>('ds-button', ({ attrs }) => {
  const className = `button button--${attrs.variant ?? 'primary'}`;
  const label = `<span data-i18n="${attrs.label}"></span>`;
  if (attrs.href) return `<a class="${className}" href="${attrs.href}">${label}</a>`;
  return `<button type="button" class="${className}">${label}</button>`;
});
