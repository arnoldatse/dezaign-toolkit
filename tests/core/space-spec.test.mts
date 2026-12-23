// The spec page of a space (toolkit/tools/core/space-spec.mts): the whole page, as 0.1.x wrote it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { specPage, SPEC_SCREENS } from '../../dist/toolkit/tools/core/space-spec.mjs';

test('the page names the space, and the title loses < > & "', () => {
  assert.equal(specPage('client/web', 'A<b>"&'), `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Design specification: Ab</title>
    <link rel="stylesheet" href="/tokens/tokens.css" />
    <link rel="stylesheet" href="/styles/base.css" />
    <link rel="stylesheet" href="/spec/spec.css" />
    <script type="module" src="/lib/runtime.js"></script>
    <script type="module" src="/spec/spec.js"></script>
  </head>
  <body data-states="default">
    <!--
      The specification of the space client/web: what it adds to the shared specification (/spec/) or gives another value.
      Generated parts: its tokens (the shared ones with this space's values) and its own components.
      Hand-written parts: the rules of this space only (its layout, its patterns). Keep them true.
    -->
    <main class="spec">
      <header class="spec__header">
        <h1>Design specification: Ab</h1>
        <p class="spec__lead">What the space <code>client/web</code> adds to the <a href="/spec/">shared specification</a>. Values are tokens: implement the token, never the raw value.</p>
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
`);
});

test('its screens file', () => {
  assert.equal(SPEC_SCREENS, '[{ "name": "spec", "viewports": ["desktop"] }]\n');
});

test('a title that design.json holds half cut (the first half of an emoji alone) is written without it; a whole emoji stays', () => {
  const page = specPage('web', 'Shop \uD83D');
  assert.deepEqual([page.includes('<h1>Design specification: Shop </h1>'), page.isWellFormed()], [true, true]);
  assert.equal(specPage('web', 'Shop \u{1F600}').includes('<h1>Design specification: Shop \u{1F600}</h1>'), true);
});
