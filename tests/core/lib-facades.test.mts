// The public addresses /lib/<name>.js of the modules kept by a façade (screens and users' pages import them): each façade gives
// every export of its module of lib/core or lib/details/dom. No build checks those imports, so this does. The façades that
// touch the browser when loaded are checked there (tests/e2e/public-addresses.test.mts).
import test from 'node:test';
import assert from 'node:assert/strict';

const FACADES = [
  ...['spaces', 'wireframe', 'diagram', 'markdown'].map((name) => [name, `core/${name}`] as const),
  ...['component', 'dom', 'anchor'].map((name) => [name, `details/dom/${name}`] as const),
];

for (const [name, target] of FACADES) {
  test(`lib/${name}.js gives every export of lib/${target}.js, the same objects`, async () => {
    const facade = await import(`../../dist/toolkit/lib/${name}.js`);
    const module = await import(`../../dist/toolkit/lib/${target}.js`);
    const names = Object.keys(module).sort();
    assert.notDeepEqual(names, []);
    assert.deepEqual(Object.keys(facade).sort(), names);
    for (const key of names) assert.equal(facade[key], module[key]);
  });
}
