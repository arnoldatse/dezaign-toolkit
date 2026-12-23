import { defineComponent } from '/lib/component.js';

// <ds-button variant="primary|ghost|danger" label="key" [href="/pages/x/"]></ds-button>
defineComponent('ds-button', ({ attrs }) => {
  const className = `button button--${attrs.variant ?? 'primary'}`;
  const label = `<span data-i18n="${attrs.label}"></span>`;
  if (attrs.href) return `<a class="${className}" href="${attrs.href}">${label}</a>`;
  return `<button type="button" class="${className}">${label}</button>`;
});
