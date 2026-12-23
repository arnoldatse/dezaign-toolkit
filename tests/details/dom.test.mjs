// The DOM helpers a design imports (toolkit/lib/dom.ts, served as /lib/dom.js), on a fake document (Node has none): it finds
// an element by the selector it receives (CR-81).
import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import { copy, element } from '../../dist/toolkit/lib/dom.js';

class FakeElement {}
class FakeHtmlElement extends FakeElement {}
class FakeInput extends FakeHtmlElement {}

const rootOf = (elements) => ({ querySelector: (selector) => elements[selector] ?? null });

// a clone holds the children only when it is asked deep, as in the DOM
class FakeNode {
  constructor(children = []) {
    this.children = children;
  }

  cloneNode(deep) {
    return new FakeNode(deep ? this.children.map((child) => child.cloneNode(true)) : []);
  }
}

describe('element', () => {
  const title = new FakeHtmlElement();
  const field = new FakeInput();
  const icon = new FakeElement();
  const saved = {};

  before(() => {
    for (const name of ['document', 'HTMLElement']) saved[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    globalThis.document = rootOf({ '.title': title, '.field': field, '.icon': icon });
    globalThis.HTMLElement = FakeHtmlElement;
  });

  after(() => {
    for (const [name, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });

  test('the element the selector matches, in the document by default', () => {
    assert.equal(element('.title'), title);
    assert.equal(element('.field'), field);
  });

  test('inside a root, only what the root holds is found', () => {
    const inner = new FakeHtmlElement();
    const row = rootOf({ '.name': inner });
    assert.equal(element('.name', row), inner);
    assert.throws(() => element('.title', row), { message: 'No element matches ".title"' });
  });

  test('no match is an error that names the selector', () => {
    assert.throws(() => element('.gone'), { message: 'No element matches ".gone"' });
  });

  test('an element that is not an HTMLElement is refused by default, and given when its kind is asked', () => {
    assert.throws(() => element('.icon'), { message: 'The element that matches ".icon" is not of the expected type FakeHtmlElement' });
    assert.equal(element('.icon', document, FakeElement), icon);
  });

  test('a kind is checked: the element of another one is refused', () => {
    assert.equal(element('.field', document, FakeInput), field);
    assert.throws(() => element('.title', document, FakeInput), { message: 'The element that matches ".title" is not of the expected type FakeInput' });
  });
});

describe('copy', () => {
  const source = new FakeNode([new FakeNode([new FakeNode()])]);

  test('a deep copy by default, which is another node', () => {
    const copied = copy(source);
    assert.notEqual(copied, source);
    assert.deepEqual(copied, source);
  });

  test('a shallow copy holds nothing', () => {
    assert.deepEqual(copy(source, false).children, []);
    assert.deepEqual(copy(source, true), source);
  });
});
