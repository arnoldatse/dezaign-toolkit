// Fills the generated parts of the spec page: token groups from tokens/tokens.css, component demos from design.json.
// A space's spec (/client/web/spec/) shows the tokens with that space's values and its own components (lib/core/spaces).
// Nothing imported here awaits, so the page is announced as pending before the runtime looks. It never reaches
// screens/design-session: the page reads design.json itself.
// The `!`: finished is set by the promise made just before it is read; [data-components] is in every spec page; a frame that
// loaded has a document.
import { ReadDesignConfigUseCase, ReadTokensUseCase } from '../../../app/design/use-cases.js';
import type { DesignConfig } from '../../../core/design-config.js';
import { componentsIn } from '../../../core/design-items.js';
import { spaceOfPath } from '../../../core/spaces.js';
import type { ReadToken, ReadTokenGroup } from '../../../core/token-levels.js';
import { shownValue } from '../../../core/token-preview.js';
import { resolveToken, tokenKind } from '../../dom/tokens.js';
import { HttpClient } from '../../http/http-client.js';
import { HttpDesignSource } from '../../http/http-design-source.js';
import { componentBlockHtml, tokenCardHtml } from './spec-html.js';

function tokenCard({ name, value }: ReadToken, preview: string | undefined) {
  const resolved = resolveToken(name);
  return tokenCardHtml(name, shownValue(value, tokenKind(name), resolved.width, preview), preview);
}

function fillTokenGroups(groups: readonly ReadTokenGroup[]) {
  document.querySelectorAll<HTMLElement>('[data-token-group]').forEach((container) => {
    const group = groups.find((candidate) => candidate.name === container.dataset.tokenGroup);
    if (!group) {
      container.textContent = `No group "${container.dataset.tokenGroup}" in tokens/tokens.css`;
      return;
    }
    container.innerHTML = group.tokens.map((token) => tokenCard(token, container.dataset.preview)).join('');
  });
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

// the demos of the components of the space, each one as high as its page once it says it is ready
function showComponents(config: DesignConfig, space: string, language: string) {
  document.querySelector('[data-components]')!.innerHTML = componentsIn(config, space).map((component) => componentBlockHtml(component, language)).join('');
  const frames = [...document.querySelectorAll<HTMLIFrameElement>('.spec__demo')];
  return Promise.all(frames.map((frame) => new Promise((resolve) => frame.addEventListener('load', () => fitFrame(frame, resolve)))));
}

export async function startSpecScreen(): Promise<void> {
  let finished: (value: unknown) => void;
  (window.designPending ??= []).push(new Promise((resolve) => (finished = resolve))); // the runtime waits for it
  const language = new URLSearchParams(location.search).get('lang') ?? '';
  const source = new HttpDesignSource(new HttpClient((url, init) => fetch(url, init)));
  const space = spaceOfPath(location.pathname) ?? '';

  const groups = await new ReadTokensUseCase(source).execute(space);
  // parsed, not checked: design.json is served as written
  const config = await new ReadDesignConfigUseCase(source).execute();

  fillTokenGroups(groups);
  void showComponents(config, space, language).then(finished!);
}
