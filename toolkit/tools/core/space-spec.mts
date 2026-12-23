// The spec page of a space (spec/index.html and spec/screens.json): what a space gets when its own specification is created. No I/O.
import { cut } from '../../lib/core/cut.js';

/** The spec page of a space: the generated parts of the shared spec (its tokens and its components), and room for its own rules. */
export function specPage(space: string, entryTitle: unknown) {
  // design.json may hold a title cut in the middle of an emoji
  const title = cut(String(entryTitle).replace(/[<>&"]/g, ''));
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Design specification: ${title}</title>
    <link rel="stylesheet" href="/tokens/tokens.css" />
    <link rel="stylesheet" href="/styles/base.css" />
    <link rel="stylesheet" href="/spec/spec.css" />
    <script type="module" src="/lib/runtime.js"></script>
    <script type="module" src="/spec/spec.js"></script>
  </head>
  <body data-states="default">
    <!--
      The specification of the space ${space}: what it adds to the shared specification (/spec/) or gives another value.
      Generated parts: its tokens (the shared ones with this space's values) and its own components.
      Hand-written parts: the rules of this space only (its layout, its patterns). Keep them true.
    -->
    <main class="spec">
      <header class="spec__header">
        <h1>Design specification: ${title}</h1>
        <p class="spec__lead">What the space <code>${space}</code> adds to the <a href="/spec/">shared specification</a>. Values are tokens: implement the token, never the raw value.</p>
      </header>

      <!-- [spec.colors] generated from the tokens, with this space's values -->
      <section id="colors" class="spec__section">
        <h2>Colors</h2>
        <div class="spec__grid" data-token-group="Colors" data-preview="color"></div>
      </section>

      <!-- [spec.components] generated: the components of this space -->
      <section id="components" class="spec__section">
        <h2>Components of this space</h2>
        <div data-components></div>
      </section>

      <!-- [spec.rules] hand-written: the rules of this space -->
      <section id="rules" class="spec__section">
        <h2>Rules of this space</h2>
        <p>None yet.</p>
      </section>
    </main>
  </body>
</html>
`;
}
/** The screens file of the spec page of a space. */
export const SPEC_SCREENS = '[{ "name": "spec", "viewports": ["desktop"] }]\n';
