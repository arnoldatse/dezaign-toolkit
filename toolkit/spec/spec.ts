// Fills the generated parts of the spec page: token groups from tokens/tokens.css, component demos from design.json.
// A space's spec (/client/web/spec/) shows the tokens with that space's values and its own components (lib/spaces.js).
// The `!`: finished is set by the promise made just before it is read; [data-components] is in every spec page; a frame that
// loaded has a document.
import { readTokens, resolveToken, tokenKind } from '/lib/tokens.js';
import { componentPath, dirOf, spaceOf, spaceOfPath } from '/lib/spaces.js';
import type { DesignConfig, DesignEntry } from '/lib/core/design-config.js';
import type { ReadToken } from '/lib/tokens.js';

let finished: (value: unknown) => void;
(window.designPending ??= []).push(new Promise((resolve) => (finished = resolve))); // the runtime waits for it
const language = new URLSearchParams(location.search).get('lang') ?? '';

const groups = await readTokens();
// parsed, not checked: design.json is served as written
const config: DesignConfig = await fetch('/design.json').then((response) => response.json());

document.querySelectorAll<HTMLElement>('[data-token-group]').forEach((container) => {
  const group = groups.find((candidate) => candidate.name === container.dataset.tokenGroup);
  if (!group) {
    container.textContent = `No group "${container.dataset.tokenGroup}" in tokens/tokens.css`;
    return;
  }
  container.innerHTML = group.tokens.map((token) => tokenCard(token, container.dataset.preview)).join('');
});

const space = spaceOfPath(location.pathname) ?? '';
document.querySelector('[data-components]')!.innerHTML = config.components.filter((component) => spaceOf(component) === space).map(componentBlock).join('');
const frames = [...document.querySelectorAll<HTMLIFrameElement>('.spec__demo')];
Promise.all(frames.map((frame) => new Promise((resolve) => frame.addEventListener('load', () => fitFrame(frame, resolve))))).then(finished!);

function tokenCard({ name, value }: ReadToken, preview: string | undefined) {
  const resolved = resolveToken(name);
  const converted = tokenKind(name) === 'length' && resolved.width !== value;
  const shown = preview !== 'color' && converted ? `${value} = ${resolved.width}` : value;
  return `
    <figure class="spec__token">
      ${previewOf(name, preview)}
      <figcaption><code>${name}</code><span class="spec__value">${escape(shown)}</span></figcaption>
    </figure>`;
}

function previewOf(name: string, preview: string | undefined) {
  if (preview === 'color') return `<span class="spec__swatch" style="background: var(${name})"></span>`;
  if (preview === 'space') return `<span class="spec__bar" style="width: var(${name})"></span>`;
  if (preview === 'type' && name.startsWith('--font-size')) return `<span class="spec__sample" style="font-size: var(${name})">Aa Sample text</span>`;
  if (preview === 'type' && name.startsWith('--font-weight')) return `<span class="spec__sample" style="font-weight: var(${name})">Aa Sample text</span>`;
  if (preview === 'type' && name.startsWith('--font-family')) return `<span class="spec__sample" style="font-family: var(${name})">Aa Sample text 0123</span>`;
  if (preview === 'shape' && name.startsWith('--radius')) return `<span class="spec__shape" style="border-radius: var(${name})"></span>`;
  if (preview === 'shape' && name.startsWith('--shadow')) return `<span class="spec__shape" style="box-shadow: var(${name})"></span>`;
  return '';
}

function componentBlock(component: DesignEntry) {
  const { id, status } = component;
  const demo = componentPath(component);
  return `
    <article class="spec__component">
      <h3>${id} <span class="spec__status">${status}</span></h3>
      <p><a href="${demo}">demo</a> · <a href="/${dirOf(spaceOf(component))}components/${id}/${id}.md">contract (${id}.md)</a></p>
      <iframe class="spec__demo" title="${id} demo" src="${demo}?shot=1&lang=${language}"></iframe>
    </article>`;
}

function fitFrame(frame: HTMLIFrameElement, done: (value?: unknown) => void) {
  const ready = () => frame.contentDocument!.documentElement.dataset.ready === 'true';
  const resize = () => {
    frame.style.height = `${frame.contentDocument!.documentElement.scrollHeight}px`;
    done();
  };
  const wait = () => (ready() ? resize() : setTimeout(wait, 50));
  wait();
}

function escape(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}
