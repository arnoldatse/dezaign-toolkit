// The registry files of a space's components (toolkit/tools/core/component-registry.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as r from '../../dist/toolkit/tools/core/component-registry.mjs';

const clientScripts = "// Registers every component of this space (client). A new component adds its import here and its stylesheet in components.css.\n";
const clientStyles = "/* Every component stylesheet of this space (client). A new component adds its line here and its import in the index file beside it. */\n";

test('the starting texts name the space, or the shared one', () => {
  assert.equal(r.startScripts('client'), clientScripts);
  assert.equal(r.startStyles('client'), clientStyles);
  assert.equal(r.startScripts(''), "// Registers every component of this space (shared). A new component adds its import here and its stylesheet in components.css.\n");
  assert.equal(r.startStyles(''), "/* Every component stylesheet of this space (shared). A new component adds its line here and its import in the index file beside it. */\n");
});

test('a component adds its two lines once, with a newline added when the file lacks one', () => {
  const [scripts, styles] = r.withComponent(clientScripts, clientStyles, 'client', 'btn');
  assert.equal(scripts, `${clientScripts}import './btn/btn.js';\n`);
  assert.equal(styles, `${clientStyles}@import url('/client/components/btn/btn.css');\n`);
  assert.deepEqual(r.withComponent(scripts, styles, 'client', 'btn'), [scripts, styles]);
  assert.deepEqual(r.withComponent('a', 'b', '', 'btn'), ["a\nimport './btn/btn.js';\n", "b\n@import url('/components/btn/btn.css');\n"]);
  assert.deepEqual(r.withComponent("import './btn/btn.js';\n", 'b', 'client', 'btn'), ["import './btn/btn.js';\n", "b\n@import url('/client/components/btn/btn.css');\n"]);
});

test('a component loses its two lines, and only its own', () => {
  const scripts = "import './a/a.js';\nimport './btn/btn.js';\nimport './btn2/btn2.js';\n";
  const styles = "@import url('/client/components/a/a.css');\r\n@import url('/client/components/btn/btn.css');\n";
  assert.deepEqual(r.withoutComponent(scripts, styles, 'client', 'btn'), ["import './a/a.js';\nimport './btn2/btn2.js';\n", "@import url('/client/components/a/a.css');\r\n"]);
  assert.deepEqual(r.withoutComponent('x', 'y', 'client', 'btn'), ['x', 'y']);
});
