// The markup of the generated parts of the spec page: a token with its sample, and a component with its demo.
import { componentPath, dirOf, spaceOf } from '../../../core/spaces.js';
import { previewOf } from '../../../core/token-preview.js';
import type { DesignEntry } from '../../../core/design-config.js';

function sampleHtml(name: string, preview: string | undefined) {
  const found = previewOf(name, preview);
  if (!found) return '';
  const text = found.kind !== 'sample' ? '' : found.property === 'font-family' ? 'Aa Sample text 0123' : 'Aa Sample text';
  return `<span class="spec__${found.kind}" style="${found.property}: var(${name})">${text}</span>`;
}

const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** @param shown the value written under the sample */
export const tokenCardHtml = (name: string, shown: string, preview: string | undefined) => `
    <figure class="spec__token">
      ${sampleHtml(name, preview)}
      <figcaption><code>${name}</code><span class="spec__value">${escapeText(shown)}</span></figcaption>
    </figure>`;

/** @param language the one the demo opens in */
export function componentBlockHtml(component: DesignEntry, language: string): string {
  const { id, status } = component;
  const demo = componentPath(component);
  return `
    <article class="spec__component">
      <h3>${id} <span class="spec__status">${status}</span></h3>
      <p><a href="${demo}">demo</a> · <a href="/${dirOf(spaceOf(component))}components/${id}/${id}.md">contract (${id}.md)</a></p>
      <iframe class="spec__demo" title="${id} demo" src="${demo}?shot=1&lang=${language}"></iframe>
    </article>`;
}
