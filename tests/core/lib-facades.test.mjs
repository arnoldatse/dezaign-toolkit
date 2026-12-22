// The public addresses /lib/<name>.js of the shared modules (screens and users' pages import them): each façade gives every
// export of its module of lib/core. No build checks those imports, so this does.
import test from 'node:test';
import assert from 'node:assert/strict';

for (const name of ['spaces', 'wireframe', 'diagram', 'markdown']) {
  test(`lib/${name}.js gives every export of lib/core/${name}.js, the same objects`, async () => {
    const facade = await import(`../../dist/toolkit/lib/${name}.js`);
    const core = await import(`../../dist/toolkit/lib/core/${name}.js`);
    const names = Object.keys(core).sort();
    assert.notDeepEqual(names, []);
    assert.deepEqual(Object.keys(facade).sort(), names);
    for (const key of names) assert.equal(facade[key], core[key]);
  });
}
