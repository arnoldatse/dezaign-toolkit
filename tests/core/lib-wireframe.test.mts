// Characterization of toolkit/lib/core/wireframe.ts (behavior of 0.1.x, kept by the refactor): full literals observed from the code before it moved.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Point, WireframeElement } from '../../dist/toolkit/lib/core/wireframe.js';
import { isStroke, normalize, numbered, renderSvg, renderElement, strokeToElement, readingOrder, TYPES, SIZES, DEFAULT_SIZE } from '../../dist/toolkit/lib/core/wireframe.js';

// Each `!` below: the test builds or reads that element just above, so it is there.

const TODAY = '2026-12-18';
const base = { id: 'home', title: 'Home', width: 375, height: 812, elements: [{ type: 'button', x: 10, y: 20, w: 100, h: 40, text: 'Go', note: 'Starts' }] };

test('normalize fills the defaults and takes the date given when the wireframe has none', () => {
  assert.deepEqual(normalize(base, TODAY), {"id":"home","title":"Home","page":null,"width":375,"height":812,"note":"","elements":[{"id":"e1","type":"button","x":10,"y":20,"w":100,"h":40,"text":"Go","note":"Starts"}],"updated":"2026-12-18"});
  assert.equal(normalize({ ...base, updated: '2026-01-02' }, TODAY).updated, '2026-01-02');
  assert.equal(normalize({ ...base, updated: 'yesterday' }, TODAY).updated, TODAY);
});

test('normalize clamps the board and the elements to it', () => {
  assert.deepEqual(normalize({ id: 'a', width: 1, height: 1, elements: [{ type: 'box', x: 9999, y: 9999, w: 9999, h: 9999 }] }, TODAY), {"id":"a","title":"a","page":null,"width":240,"height":240,"note":"","elements":[{"id":"e1","type":"box","x":0,"y":0,"w":240,"h":240,"text":"","note":""}],"updated":"2026-12-18"});
});

test('normalize rejects bad input, with the exact error', () => {
  assert.throws(() => normalize(null, TODAY), { name: "Error", message: "A wireframe is a JSON object" });
  assert.throws(() => normalize({ id: 'Bad Id' }, TODAY), { name: "Error", message: "The id must be kebab-case (letters, digits, dashes), with folders if wanted (mobile/onboarding): Bad Id" });
  assert.throws(() => normalize({ id: 'a', elements: [{ type: 'nope' }] }, TODAY), { name: "Error", message: "Unknown element type: nope (one of box, heading, text, button, input, image, list, icon, line, note, sketch)" });
  assert.throws(() => normalize({ id: 'a', elements: [{ type: 'sketch', points: [[1, 1]] }] }, TODAY), { name: "Error", message: "A sketch needs at least two points (e1)" });
  assert.throws(() => normalize({ id: 'a', elements: [{ type: 'sketch' }] }, TODAY), { name: "Error", message: "A sketch needs at least two points (e1)" });
});

test('duplicate element ids are renumbered to the first free one', () => {
  assert.deepEqual(normalize({ id: 'a', elements: [{ type: 'box', id: 'e1' }, { type: 'box', id: 'e1' }, { type: 'box', id: 'e2' }] }, TODAY).elements.map((e) => e.id), ["e1","e2","e3"]);
});

const ELEMENTS = {
  box: {"type":"box","x":10,"y":20,"w":100,"h":60,"text":"Card title that is long enough to wrap onto lines"},
  boxEmpty: {"type":"box","x":10,"y":20,"w":100,"h":60},
  heading: {"type":"heading","x":0,"y":0,"w":200,"h":40,"text":"Welcome"},
  headingEmpty: {"type":"heading","x":0,"y":0,"w":200,"h":40},
  text: {"type":"text","x":0,"y":0,"w":200,"h":60,"text":"Some body text"},
  textEmpty: {"type":"text","x":0,"y":0,"w":200,"h":60},
  button: {"type":"button","x":0,"y":0,"w":100,"h":40,"text":"Go"},
  buttonEmpty: {"type":"button","x":0,"y":0,"w":100,"h":40},
  input: {"type":"input","x":0,"y":0,"w":200,"h":40,"text":"Email"},
  inputEmpty: {"type":"input","x":0,"y":0,"w":200,"h":40},
  image: {"type":"image","x":0,"y":0,"w":100,"h":80,"text":"Hero"},
  imageEmpty: {"type":"image","x":0,"y":0,"w":100,"h":80},
  list: {"type":"list","x":0,"y":0,"w":200,"h":80,"text":"One\nTwo"},
  listEmpty: {"type":"list","x":0,"y":0,"w":200,"h":120},
  icon: {"type":"icon","x":0,"y":0,"w":24,"h":24,"text":"abc"},
  iconEmpty: {"type":"icon","x":0,"y":0,"w":24,"h":24},
  lineH: {"type":"line","x":0,"y":0,"w":100,"h":8},
  lineV: {"type":"line","x":0,"y":0,"w":8,"h":100},
  sketch: {"type":"sketch","x":0,"y":0,"w":100,"h":50,"points":[[0,0],[500,1000],[1000,0]]},
  note: {"type":"note","x":0,"y":0,"w":120,"h":60,"text":"Remember"},
  noteEmpty: {"type":"note","x":0,"y":0,"w":120,"h":60},
  unknown: {"type":"zzz","x":0,"y":0,"w":1,"h":1},
};
const RENDERED = {
  box: "<rect x=\"10.5\" y=\"20.5\" width=\"99\" height=\"59\" rx=\"8\" fill=\"none\" stroke=\"#8a8f98\" stroke-width=\"1.5\"/><text x=\"20\" y=\"38\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"12\" font-weight=\"400\" fill=\"#6b7280\" text-anchor=\"start\"><tspan x=\"20\" dy=\"0\">Card title</tspan><tspan x=\"20\" dy=\"16\">that is long</tspan></text>",
  boxEmpty: "<rect x=\"10.5\" y=\"20.5\" width=\"99\" height=\"59\" rx=\"8\" fill=\"none\" stroke=\"#8a8f98\" stroke-width=\"1.5\"/>",
  heading: "<text x=\"0\" y=\"29.6\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"24\" font-weight=\"700\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"0\" dy=\"0\">Welcome</tspan></text>",
  headingEmpty: "<rect x=\"0\" y=\"10\" width=\"140\" height=\"20\" rx=\"4\" fill=\"#8a8f98\"/>",
  text: "<text x=\"0\" y=\"14\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"14\" font-weight=\"400\" fill=\"#6b7280\" text-anchor=\"start\"><tspan x=\"0\" dy=\"0\">Some body text</tspan></text>",
  textEmpty: "<rect x=\"0\" y=\"4\" width=\"200\" height=\"8\" rx=\"4\" fill=\"#eef0f3\"/><rect x=\"0\" y=\"20\" width=\"200\" height=\"8\" rx=\"4\" fill=\"#eef0f3\"/><rect x=\"0\" y=\"36\" width=\"120\" height=\"8\" rx=\"4\" fill=\"#eef0f3\"/>",
  button: "<rect x=\"0\" y=\"0\" width=\"100\" height=\"40\" rx=\"6\" fill=\"#2b2f36\"/><text x=\"50\" y=\"25.6\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"14\" font-weight=\"600\" fill=\"#ffffff\" text-anchor=\"middle\"><tspan x=\"50\" dy=\"0\">Go</tspan></text>",
  buttonEmpty: "<rect x=\"0\" y=\"0\" width=\"100\" height=\"40\" rx=\"6\" fill=\"#2b2f36\"/><text x=\"50\" y=\"25.6\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"14\" font-weight=\"600\" fill=\"#ffffff\" text-anchor=\"middle\"><tspan x=\"50\" dy=\"0\">Button</tspan></text>",
  input: "<rect x=\"0.5\" y=\"0.5\" width=\"199\" height=\"39\" rx=\"6\" fill=\"#ffffff\" stroke=\"#8a8f98\" stroke-width=\"1.5\"/><text x=\"12\" y=\"25.6\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"14\" font-weight=\"400\" fill=\"#6b7280\" text-anchor=\"start\"><tspan x=\"12\" dy=\"0\">Email</tspan></text>",
  inputEmpty: "<rect x=\"0.5\" y=\"0.5\" width=\"199\" height=\"39\" rx=\"6\" fill=\"#ffffff\" stroke=\"#8a8f98\" stroke-width=\"1.5\"/><text x=\"12\" y=\"25.6\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"14\" font-weight=\"400\" fill=\"#6b7280\" text-anchor=\"start\"><tspan x=\"12\" dy=\"0\">…</tspan></text>",
  image: "<rect x=\"0.5\" y=\"0.5\" width=\"99\" height=\"79\" rx=\"6\" fill=\"#eef0f3\" stroke=\"#8a8f98\"/><path d=\"M0 0L100 80M100 0L0 80\" stroke=\"#8a8f98\"/><text x=\"50\" y=\"43\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"12\" font-weight=\"400\" fill=\"#6b7280\" text-anchor=\"middle\"><tspan x=\"50\" dy=\"0\">Hero</tspan></text>",
  imageEmpty: "<rect x=\"0.5\" y=\"0.5\" width=\"99\" height=\"79\" rx=\"6\" fill=\"#eef0f3\" stroke=\"#8a8f98\"/><path d=\"M0 0L100 80M100 0L0 80\" stroke=\"#8a8f98\"/>",
  list: "<circle cx=\"12\" cy=\"20\" r=\"5\" fill=\"#8a8f98\"/><text x=\"26\" y=\"25\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"14\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"26\" dy=\"0\">One</tspan></text><line x1=\"0\" y1=\"40\" x2=\"200\" y2=\"40\" stroke=\"#eef0f3\" stroke-width=\"1.5\"/><circle cx=\"12\" cy=\"60\" r=\"5\" fill=\"#8a8f98\"/><text x=\"26\" y=\"65\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"14\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"26\" dy=\"0\">Two</tspan></text>",
  listEmpty: "<circle cx=\"12\" cy=\"20\" r=\"5\" fill=\"#8a8f98\"/><rect x=\"26\" y=\"16\" width=\"118.99999999999999\" height=\"8\" rx=\"4\" fill=\"#eef0f3\"/><line x1=\"0\" y1=\"40\" x2=\"200\" y2=\"40\" stroke=\"#eef0f3\" stroke-width=\"1.5\"/><circle cx=\"12\" cy=\"60\" r=\"5\" fill=\"#8a8f98\"/><rect x=\"26\" y=\"56\" width=\"118.99999999999999\" height=\"8\" rx=\"4\" fill=\"#eef0f3\"/><line x1=\"0\" y1=\"80\" x2=\"200\" y2=\"80\" stroke=\"#eef0f3\" stroke-width=\"1.5\"/><circle cx=\"12\" cy=\"100\" r=\"5\" fill=\"#8a8f98\"/><rect x=\"26\" y=\"96\" width=\"118.99999999999999\" height=\"8\" rx=\"4\" fill=\"#eef0f3\"/>",
  icon: "<circle cx=\"12\" cy=\"12\" r=\"11\" fill=\"none\" stroke=\"#8a8f98\" stroke-width=\"1.5\"/><text x=\"12\" y=\"16\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"11\" font-weight=\"400\" fill=\"#6b7280\" text-anchor=\"middle\"><tspan x=\"12\" dy=\"0\">ab</tspan></text>",
  iconEmpty: "<circle cx=\"12\" cy=\"12\" r=\"11\" fill=\"none\" stroke=\"#8a8f98\" stroke-width=\"1.5\"/>",
  lineH: "<line x1=\"0\" y1=\"4\" x2=\"100\" y2=\"4\" stroke=\"#8a8f98\" stroke-width=\"1.5\"/>",
  lineV: "<line x1=\"4\" y1=\"0\" x2=\"4\" y2=\"100\" stroke=\"#8a8f98\" stroke-width=\"1.5\"/>",
  sketch: "<path d=\"M0.0 0.0L50.0 50.0L100.0 0.0\" fill=\"none\" stroke=\"#2b2f36\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>",
  note: "<rect x=\"0\" y=\"0\" width=\"120\" height=\"60\" rx=\"4\" fill=\"#fff4bf\" stroke=\"#e0c25a\"/><text x=\"10\" y=\"21\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#5c4a00\" text-anchor=\"start\"><tspan x=\"10\" dy=\"0\">Remember</tspan></text>",
  noteEmpty: "<rect x=\"0\" y=\"0\" width=\"120\" height=\"60\" rx=\"4\" fill=\"#fff4bf\" stroke=\"#e0c25a\"/><text x=\"10\" y=\"21\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#5c4a00\" text-anchor=\"start\"><tspan x=\"10\" dy=\"0\">Note</tspan></text>",
  unknown: "",
};

test('every element type draws as it did in 0.1.x (with and without text), an unknown one draws nothing', () => {
  assert.deepEqual(Object.keys(ELEMENTS).sort(), Object.keys(RENDERED).sort());
  for (const [name, element] of Object.entries(ELEMENTS)) assert.equal(renderElement(element as WireframeElement), RENDERED[name as keyof typeof RENDERED], name);
});

const NOTED = {"id":"home","title":"Home","page":"welcome","note":"General note","width":375,"height":300,"elements":[{"type":"button","x":10,"y":20,"w":100,"h":40,"text":"Go","note":"Starts"},{"type":"note","x":200,"y":200,"w":120,"h":60,"text":"Free note"},{"type":"box","x":10,"y":100,"w":100,"h":40}]};

test('the notes are numbered in reading order, the free notes after the elements', () => {
  assert.deepEqual(numbered(normalize(NOTED, TODAY)), [{"number":1,"element":{"id":"e1","type":"button","x":10,"y":20,"w":100,"h":40,"text":"Go","note":"Starts"}},{"number":2,"element":{"id":"e2","type":"note","x":200,"y":200,"w":120,"h":60,"text":"Free note","note":""}}]);
  assert.deepEqual(numbered(normalize({ id: 'a', elements: [{ type: 'box' }] }, TODAY)), []);
});

test('the whole image: artboard, markers and legend', () => {
  assert.equal(renderSvg(normalize(NOTED, TODAY)), "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"375\" height=\"462\" viewBox=\"0 0 375 462\">\n<title>Wireframe: Home</title>\n<rect width=\"375\" height=\"462\" fill=\"#f6f7f9\"/>\n<rect width=\"375\" height=\"300\" fill=\"#ffffff\" stroke=\"#d5d8de\"/>\n<g data-id=\"e1\" data-type=\"button\"><rect x=\"10\" y=\"20\" width=\"100\" height=\"40\" rx=\"6\" fill=\"#2b2f36\"/><text x=\"60\" y=\"45.6\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"14\" font-weight=\"600\" fill=\"#ffffff\" text-anchor=\"middle\"><tspan x=\"60\" dy=\"0\">Go</tspan></text></g><g data-id=\"e2\" data-type=\"note\"><rect x=\"200\" y=\"200\" width=\"120\" height=\"60\" rx=\"4\" fill=\"#fff4bf\" stroke=\"#e0c25a\"/><text x=\"210\" y=\"221\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#5c4a00\" text-anchor=\"start\"><tspan x=\"210\" dy=\"0\">Free note</tspan></text></g><g data-id=\"e3\" data-type=\"box\"><rect x=\"10.5\" y=\"100.5\" width=\"99\" height=\"39\" rx=\"8\" fill=\"none\" stroke=\"#8a8f98\" stroke-width=\"1.5\"/></g>\n<circle cx=\"110\" cy=\"20\" r=\"10\" fill=\"#6d4aff\"/><text x=\"110\" y=\"24\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"11\" font-weight=\"700\" fill=\"#ffffff\" text-anchor=\"middle\">1</text><circle cx=\"200\" cy=\"200\" r=\"10\" fill=\"#6d4aff\"/><text x=\"200\" y=\"204\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"11\" font-weight=\"700\" fill=\"#ffffff\" text-anchor=\"middle\">2</text>\n<line x1=\"0\" y1=\"308\" x2=\"375\" y2=\"308\" stroke=\"#d5d8de\"/>\n<text x=\"24\" y=\"339\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"15\" font-weight=\"700\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">Home · page: welcome · 375 × 300</tspan></text><text x=\"24\" y=\"367\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">General note</tspan></text><text x=\"24\" y=\"395\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">1. [button “Go”] Starts</tspan></text><text x=\"24\" y=\"423\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">2. [note] Free note</tspan></text>\n</svg>\n");
  assert.equal(renderSvg(normalize(base, TODAY)), "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"375\" height=\"918\" viewBox=\"0 0 375 918\">\n<title>Wireframe: Home</title>\n<rect width=\"375\" height=\"918\" fill=\"#f6f7f9\"/>\n<rect width=\"375\" height=\"812\" fill=\"#ffffff\" stroke=\"#d5d8de\"/>\n<g data-id=\"e1\" data-type=\"button\"><rect x=\"10\" y=\"20\" width=\"100\" height=\"40\" rx=\"6\" fill=\"#2b2f36\"/><text x=\"60\" y=\"45.6\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"14\" font-weight=\"600\" fill=\"#ffffff\" text-anchor=\"middle\"><tspan x=\"60\" dy=\"0\">Go</tspan></text></g>\n<circle cx=\"110\" cy=\"20\" r=\"10\" fill=\"#6d4aff\"/><text x=\"110\" y=\"24\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"11\" font-weight=\"700\" fill=\"#ffffff\" text-anchor=\"middle\">1</text>\n<line x1=\"0\" y1=\"820\" x2=\"375\" y2=\"820\" stroke=\"#d5d8de\"/>\n<text x=\"24\" y=\"851\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"15\" font-weight=\"700\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">Home · 375 × 812</tspan></text><text x=\"24\" y=\"879\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">1. [button “Go”] Starts</tspan></text>\n</svg>\n");
});

test('the types, and the reading order (a row first, left to right, within 8 points)', () => {
  assert.deepEqual(TYPES, ["box","heading","text","button","input","image","list","icon","line","note","sketch"]);
  assert.deepEqual(readingOrder([{ x: 5, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 7 }, { x: 9, y: 30 }] as WireframeElement[]).map((e) => e.x), [0,1,5,9]);
});

const STROKES = {"closed":[[0,0],[100,0],[100,60],[0,60],[0,0]],"vertical":[[0,0],[2,100]],"circle":[[90,50],[89,60],[85,70],[78,78],[70,85],[60,89],[50,90],[40,89],[30,85],[22,78],[15,70],[11,60],[10,50],[11,40],[15,30],[22,22],[30,15],[40,11],[50,10],[60,11],[70,15],[78,22],[85,30],[89,40],[90,50]],"blob":[[0,0],[50,10],[100,0],[60,80],[0,100]],"rounded":[[0,0],[100,0],[100,100],[0,100],[0,5]],"line":[[0,0],[100,2]]} as Record<'closed' | 'vertical' | 'circle' | 'blob' | 'rounded' | 'line', Point[]>;

test('strokeToElement recognises a box, a line (either way) or a round shape when asked, else keeps a sketch', () => {
  assert.deepEqual(strokeToElement(STROKES.closed, { recognise: true }), {"type":"box","x":0,"y":0,"w":104,"h":64});
  assert.deepEqual(strokeToElement(STROKES.line, { recognise: true }), {"type":"line","x":0,"y":-4,"w":104,"h":8});
  assert.deepEqual(strokeToElement(STROKES.vertical, { recognise: true }), {"type":"line","x":-4,"y":0,"w":8,"h":104});
  assert.deepEqual(strokeToElement(STROKES.circle, { recognise: true }), {"type":"icon","x":8,"y":8,"w":80,"h":80});
  assert.deepEqual(strokeToElement(STROKES.rounded, { recognise: true }), {"type":"box","x":0,"y":0,"w":104,"h":104});
  assert.deepEqual(strokeToElement(STROKES.blob, { recognise: true }), {"type":"sketch","x":0,"y":0,"w":104,"h":104,"points":[[0,0],[481,96],[962,0],[577,769],[0,962]]});
  assert.deepEqual(strokeToElement(STROKES.line), {"type":"sketch","x":0,"y":0,"w":104,"h":6,"points":[[0,0],[962,333]]});
  assert.deepEqual(strokeToElement(STROKES.closed, { recognise: true, grid: 10 }), {"type":"box","x":0,"y":0,"w":100,"h":60});
});

test('normalize accepts 400 elements and refuses 401', () => {
  const element = { type: 'box', x: 0, y: 0, w: 10, h: 10 };
  assert.equal(normalize({ id: 'a', elements: Array.from({ length: 400 }, () => element) }, TODAY).elements.length, 400);
  assert.throws(() => normalize({ id: 'a', elements: Array.from({ length: 401 }, () => element) }, TODAY), { name: 'Error', message: 'At most 400 elements' });
});

test('normalize clamps the points of a sketch to 0..1000 and keeps 2000 of them', () => {
  const points = [[-5, 2000], [10, 20], ...Array.from({ length: 1999 }, (_, index) => [index % 1001, 5])];
  const sketch = normalize({ id: 'a', elements: [{ type: 'sketch', x: 0, y: 0, w: 50, h: 50, points }] }, TODAY).elements[0]!;
  assert.equal(sketch.points!.length, 2000);
  assert.deepEqual(sketch.points![0], [0, 1000]);
  assert.deepEqual(sketch.points![1], [10, 20]);
  assert.deepEqual(sketch.points![1999], [996, 5]);
  assert.throws(() => normalize({ id: 'a', elements: [{ type: 'sketch', points: [[1, 1]] }] }, TODAY), { name: 'Error', message: 'A sketch needs at least two points (e1)' });
});

test('normalize numbers again an element id that is taken', () => {
  assert.deepEqual(normalize({ id: 'a', elements: [{ type: 'box', id: 'e2' }, { type: 'box' }] }, TODAY).elements.map((element) => element.id), ['e2', 'e3']);
});

test('normalize drops a page that is not an id, clips every text and drops control characters but tab and newline', () => {
  assert.equal(normalize({ id: 'a', page: 'Bad Page' }, TODAY).page, null);
  assert.equal(normalize({ id: 'a', page: 'good-page' }, TODAY).page, 'good-page');
  const long = normalize({ id: 'a', title: 'x'.repeat(121), note: 'y'.repeat(4001), elements: [{ type: 'text', text: 'a\u0001b\tc\nd' }, { type: 'text', text: 't'.repeat(2001), note: 'n'.repeat(2001) }] }, TODAY);
  assert.equal(long.title, 'x'.repeat(120));
  assert.equal(long.note, 'y'.repeat(4000));
  assert.equal(long.elements[0]!.text, 'ab\tc\nd');
  assert.equal(long.elements[1]!.text, 't'.repeat(2000));
  assert.equal(long.elements[1]!.note, 'n'.repeat(2000));
});

test('normalize refuses a missing id and takes an elements field that is not a list as no elements', () => {
  assert.throws(() => normalize({}, TODAY), { name: 'Error', message: 'The id must be kebab-case (letters, digits, dashes), with folders if wanted (mobile/onboarding): ' });
  // @ts-expect-error: elements that are a text
  assert.deepEqual(normalize({ id: 'a', elements: 'nope' }, TODAY).elements, []);
});

test('a stroke through the four corners of a square is a box, not an icon', () => {
  assert.deepEqual(strokeToElement([[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]], { recognise: true }), {"type":"box","x":0,"y":0,"w":104,"h":104});
});

test('the element types and the sizes cannot be changed by an importer, rows included', () => {
  assert.deepEqual([Object.isFrozen(TYPES), Object.isFrozen(SIZES), Object.isFrozen(DEFAULT_SIZE)], [true, true, true]);
  assert.deepEqual(Object.values(SIZES).map((row) => Object.isFrozen(row)), [true, true, true]);
  assert.deepEqual(Object.values(DEFAULT_SIZE).map((row) => Object.isFrozen(row)), [true, true, true, true, true, true, true, true, true, true, true]);
});

test('a closed wavy stroke along the edges of a wide box, without corners, is a box', () => {
  assert.deepEqual(strokeToElement([[0, 50], [200, 0], [200, 18], [200, 0], [400, 50], [200, 100], [200, 82], [200, 100], [0, 50]], { recognise: true }), {"type":"box","x":0,"y":0,"w":400,"h":104});
});

test('the sizes of the boards and of a new element are those of 0.1.x', () => {
  assert.deepEqual(SIZES, {"phone":[375,812],"tablet":[768,1024],"desktop":[1440,900]});
  assert.deepEqual(DEFAULT_SIZE, {"box":[240,160],"heading":[240,40],"text":[280,64],"button":[120,40],"input":[240,40],"image":[240,160],"list":[280,160],"icon":[32,32],"line":[240,8],"note":[200,96],"sketch":[120,80]});
});

test('a closed stroke is a box when more than 80 % of its points are near the edges, else it stays a sketch', () => {
  const exactly: Point[] = [[0, 50], [200, 0], [200, 18], [200, 50], [200, 0], [400, 50], [300, 50], [200, 100], [200, 100], [0, 50]];
  const over: Point[] = [[0, 50], [200, 0], [200, 18], [200, 50], [200, 0], [400, 50], [300, 50], [200, 100], [200, 82], [200, 100], [0, 50]];
  const far: Point[] = [[0, 50], [200, 0], [200, 18], [200, 50], [250, 50], [200, 0], [400, 50], [300, 50], [200, 100], [200, 100], [0, 50]];
  assert.deepEqual(strokeToElement(exactly, { recognise: true }), {"type":"sketch","x":0,"y":0,"w":404,"h":104,"points":[[0,481],[495,0],[495,173],[495,481],[495,0],[990,481],[743,481],[495,962],[495,962],[0,481]]});
  assert.deepEqual(strokeToElement(over, { recognise: true }), {"type":"box","x":0,"y":0,"w":400,"h":104});
  assert.deepEqual(strokeToElement(far, { recognise: true }), {"type":"sketch","x":0,"y":0,"w":404,"h":104,"points":[[0,481],[495,0],[495,173],[495,481],[619,481],[495,0],[990,481],[743,481],[495,962],[495,962],[0,481]]});
});

// an emoji is two units of UTF-16: a cut never keeps the first one alone, which UTF-8 would write as U+FFFD (DT-72)
test('a text cut by the limits of a wireframe keeps whole characters: the letters of an icon, a title, the text quoted in the legend', () => {
  assert.equal(renderElement({ type: 'icon', x: 0, y: 0, w: 24, h: 24, text: 'A\u{1F600}b' } as WireframeElement).includes('<tspan x="12" dy="0">A\u{1F600}</tspan>'), true);
  // the limit of a title is 120 units: the pair that straddles it goes, the pair that ends on it stays
  assert.equal(normalize({ id: 'a', title: `${'x'.repeat(119)}\u{1F600}` }, TODAY).title, 'x'.repeat(119));
  assert.equal(normalize({ id: 'a', title: `${'x'.repeat(118)}\u{1F600}y` }, TODAY).title, `${'x'.repeat(118)}\u{1F600}`);
  const image = renderSvg(normalize({ id: 'a', elements: [{ type: 'box', x: 0, y: 0, w: 100, h: 40, text: `${'x'.repeat(39)}\u{1F600}`, note: 'n' }] }, TODAY));
  assert.deepEqual([image.includes(`“${'x'.repeat(39)}”`), image.isWellFormed()], [true, true]);
});

test('an array of one date counts as a missing date (DT-51)', () => {
  assert.equal(normalize({ ...base, updated: ['2026-01-02'] }, TODAY).updated, '2026-12-18');
});

test('a stroke is an element from two points spread over 4 units, one way or the other', () => {
  assert.equal(isStroke([[0, 0]]), false);
  assert.equal(isStroke([[0, 0], [3.9, 3.9]]), false);
  assert.equal(isStroke([[0, 0], [4, 0]]), true);
  assert.equal(isStroke([[0, 4], [0, 0]]), true);
});
