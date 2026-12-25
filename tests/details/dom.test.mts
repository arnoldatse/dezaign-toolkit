// The DOM helpers a design imports (toolkit/lib/details/dom/dom.ts, served as /lib/dom.js), on a fake document (Node has none): it finds
// an element by the selector it receives (CR-81).
import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import { copy, element } from '../../dist/toolkit/lib/dom.js';

class FakeElement {}
class FakeHtmlElement extends FakeElement {}
class FakeInput extends FakeHtmlElement {}
// the fakes hold only what the helpers ask of them: here, one stands for a class of the DOM
type ElementKind = new () => Element;

// a root that holds only what the helpers ask of it
const rootOf = (elements: Record<string, object>) => ({ querySelector: (selector: string) => elements[selector] ?? null }) as ParentNode;

// a clone holds the children only when it is asked deep, as in the DOM
class FakeNode {
  declare children: FakeNode[];

  constructor(children: FakeNode[] = []) {
    this.children = children;
  }

  cloneNode(deep?: boolean): FakeNode {
    return new FakeNode(deep ? this.children.map((child) => child.cloneNode(true)) : []);
  }
}

describe('element', () => {
  const title = new FakeHtmlElement();
  const field = new FakeInput();
  const icon = new FakeElement();
  const saved: Record<string, PropertyDescriptor | undefined> = {};

  before(() => {
    for (const name of ['document', 'HTMLElement']) saved[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    // the root of the fake stands for the document: the helpers only query it
    globalThis.document = rootOf({ '.title': title, '.field': field, '.icon': icon }) as Document;
    // the fake stands for the class the helpers compare with
    globalThis.HTMLElement = FakeHtmlElement as typeof HTMLElement;
  });

  after(() => {
    for (const [name, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete (globalThis as Record<string, unknown>)[name];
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
    assert.equal(element('.icon', document, FakeElement as ElementKind), icon);
  });

  test('a kind is checked: the element of another one is refused', () => {
    assert.equal(element('.field', document, FakeInput as ElementKind), field);
    assert.throws(() => element('.title', document, FakeInput as ElementKind), { message: 'The element that matches ".title" is not of the expected type FakeInput' });
  });
});

describe('copy', () => {
  // the fake holds only what `copy` asks of a node
  const source = new FakeNode([new FakeNode([new FakeNode()])]) as FakeNode & Node;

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
