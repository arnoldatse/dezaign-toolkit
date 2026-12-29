// Characterization of toolkit/lib/core/diagram.ts (behavior of 0.1.x, kept by the refactor, except what a shape may hold: DT-39): full literals observed from the code before it moved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { SHAPE_ATTRIBUTES, SHAPE_ELEMENTS } from '../../dist/toolkit/lib/core/shape-content.js';
import type { DiagramLink, DiagramNode } from '../../dist/toolkit/lib/core/diagram.js';
import { COLORS, DEFS, STYLE, normalize, parseShape, linkPoints, zonesOf, readingOrder, numbered, renderNode, renderLink, layers, markerPlace, renderSvg, describe, NEW_DIAGRAM_SIZE, sizeOfShape } from '../../dist/toolkit/lib/core/diagram.js';

// Each `!` below: the test builds or reads that element just above, so it is there.

const TODAY = '2026-12-18';
const SHAPES_SOURCE = {"box":"<svg viewBox=\"0 0 100 60\"><rect width=\"100\" height=\"60\" class=\"fill\"/></svg>","zone":"<svg viewBox=\"0 0 100 60\" data-zone=\"true\" data-label=\"Zone\" data-text=\"top\"><rect width=\"100\" height=\"60\" class=\"soft\"/></svg>","sticky":"<svg viewBox=\"0 0 100 60\" data-note=\"true\" data-fit=\"contain\" data-text=\"below\"><rect width=\"100\" height=\"60\" class=\"fill\"/></svg>"};
const shapes = new Map(Object.entries(SHAPES_SOURCE).map(([id, svg]) => [id, parseShape(id, svg)]));
const INPUT = {"id":"overview","title":"Overview","note":"General","width":900,"height":500,"nodes":[{"id":"n1","shape":"zone","x":0,"y":0,"w":400,"h":300,"label":"Backend"},{"id":"n2","shape":"box","x":20,"y":40,"w":100,"h":60,"label":"API","note":"Entry","color":"blue"},{"id":"n3","shape":"box","x":300,"y":40,"w":100,"h":60,"label":"Database","color":"zzz"},{"id":"n4","shape":"sticky","x":500,"y":40,"w":100,"h":60,"label":"Remember","note":"Sticky note"}],"links":[{"id":"l1","from":"n2","to":"n3","label":"reads","note":"Over TCP","style":"dashed","arrow":"both"},{"id":"l2","from":"n3","to":"n2","arrow":"none"},{"from":"n2","to":"n2"},{"from":"n2","to":"ghost"}]};
const diagram = normalize(INPUT, new Set(shapes.keys()), TODAY);
const byId = new Map(diagram.nodes.map((node) => [node.id, node]));

test('parseShape reads a shape svg: label, text place, fit, zone and note flags', () => {
  assert.deepEqual(shapes.get('box'), {"id":"box","label":"box","title":"box","viewBox":"0 0 100 60","text":"inside","fit":"stretch","zone":false,"note":false,"inner":"<rect width=\"100\" height=\"60\" class=\"fill\"/>"});
  assert.deepEqual(shapes.get('zone'), {"id":"zone","label":"Zone","title":"zone","viewBox":"0 0 100 60","text":"top","fit":"stretch","zone":true,"note":false,"inner":"<rect width=\"100\" height=\"60\" class=\"soft\"/>"});
  assert.deepEqual(shapes.get('sticky'), {"id":"sticky","label":"sticky","title":"sticky","viewBox":"0 0 100 60","text":"below","fit":"contain","zone":false,"note":true,"inner":"<rect width=\"100\" height=\"60\" class=\"fill\"/>"});
});

test('parseShape rejects what is not a safe shape, with the exact error', () => {
  assert.throws(() => parseShape('b', "<p/>"), { name: "Error", message: "b.svg: no <svg> element" });
  assert.throws(() => parseShape('b', "<svg><rect/></svg>"), { name: "Error", message: "b.svg: a viewBox is needed (\"0 0 160 80\")" });
  assert.throws(() => parseShape('b', "<svg viewBox=\"0 0 1 1\"><script/></svg>"), { name: "Error", message: "b.svg: no script in a shape" });
});

test('normalize cleans a diagram: ids, sizes, colors, kept links only, the date given', () => {
  assert.deepEqual(diagram, {"id":"overview","title":"Overview","note":"General","width":900,"height":500,"nodes":[{"id":"n1","shape":"zone","x":0,"y":0,"w":400,"h":300,"label":"Backend","note":"","color":"default"},{"id":"n2","shape":"box","x":20,"y":40,"w":100,"h":60,"label":"API","note":"Entry","color":"blue"},{"id":"n3","shape":"box","x":300,"y":40,"w":100,"h":60,"label":"Database","note":"","color":"default"},{"id":"n4","shape":"sticky","x":500,"y":40,"w":100,"h":60,"label":"Remember","note":"Sticky note","color":"default"}],"links":[{"id":"l1","from":"n2","to":"n3","label":"reads","note":"Over TCP","style":"dashed","arrow":"both"},{"id":"l2","from":"n3","to":"n2","label":"","note":"","style":"solid","arrow":"none"}],"updated":"2026-12-18"});
  assert.equal(normalize({ ...INPUT, updated: '2026-01-02' }, new Set(shapes.keys()), TODAY).updated, '2026-01-02');
  assert.equal(normalize({ id: 'a' }, null, TODAY).updated, TODAY);
});

test('normalize rejects bad input, with the exact error', () => {
  assert.throws(() => normalize(null, null, TODAY), { name: "Error", message: "A diagram is a JSON object" });
  assert.throws(() => normalize({ id: 'Bad Id' }, null, TODAY), { name: "Error", message: "The id must be kebab-case (letters, digits, dashes), with folders if wanted (backend/payments): Bad Id" });
  assert.throws(() => normalize({ id: 'a', nodes: [{ shape: 'nope' }] }, new Set(['box']), TODAY), { name: "Error", message: "Unknown shape: nope (one of box)" });
});

test('geometry: where a link starts and ends, the zones, the reading order', () => {
  assert.deepEqual(linkPoints(diagram.links[0]!, byId), [{"x":124,"y":70},{"x":296,"y":70}]);
  assert.deepEqual(zonesOf(byId.get('n1')!, diagram, shapes).map((node) => node.id), []);
  assert.deepEqual(zonesOf(byId.get('n2')!, diagram, shapes).map((node) => node.id), ["n1"]);
  assert.deepEqual(readingOrder([{ x: 5, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 10 }, { x: 9, y: 80 }] as DiagramNode[]).map((node) => node.x), [0,1,5,9]);
});

test('the notes are numbered, elements first then links', () => {
  assert.deepEqual(numbered(diagram, shapes).map((entry) => [entry.kind, entry.number, entry.item.id]), [["node",1,"n2"],["node",2,"n4"],["link",3,"l1"]]);
});

test('a node, a link, the marker place and the layers draw as in 0.1.x', () => {
  assert.equal(renderNode(byId.get('n2')!, shapes.get('box')), "<svg x=\"20\" y=\"40\" width=\"100\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#1d4ed8\" class=\"dz-shape\" style=\"color:#1d4ed8\"><g class=\"dz-blue\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg><text x=\"70\" y=\"78.5\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#1d4ed8\" text-anchor=\"middle\"><tspan x=\"70\" dy=\"0\">API</tspan></text>");
  assert.equal(renderNode(byId.get('n1')!, shapes.get('zone')), "<svg x=\"0\" y=\"0\" width=\"400\" height=\"300\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"soft\"/></g></svg><text x=\"12\" y=\"21.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"12\" dy=\"0\">Backend</tspan></text>");
  assert.equal(renderNode(byId.get('n4')!, shapes.get('sticky')), "<svg x=\"500\" y=\"40\" width=\"100\" height=\"36\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"xMidYMid meet\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg><text x=\"550\" y=\"91.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#5c4a00\" text-anchor=\"middle\"><tspan x=\"550\" dy=\"0\">Remember</tspan></text>");
  assert.equal(renderLink(diagram.links[0]!, byId), "<line x1=\"124.0\" y1=\"70.0\" x2=\"296.0\" y2=\"70.0\" stroke=\"#4b5563\" stroke-width=\"1.75\" stroke-dasharray=\"7 5\" marker-end=\"url(#dz-arrow)\" marker-start=\"url(#dz-arrow-start)\"/><rect x=\"187.5\" y=\"59.0\" width=\"45.0\" height=\"22\" rx=\"4\" fill=\"#ffffff\" fill-opacity=\"0.92\"/><text x=\"210\" y=\"77.8\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"12\" font-weight=\"400\" fill=\"#374151\" text-anchor=\"middle\"><tspan x=\"210\" dy=\"0\">reads</tspan></text>");
  assert.equal(renderLink(diagram.links[1]!, byId), "<line x1=\"296.0\" y1=\"70.0\" x2=\"124.0\" y2=\"70.0\" stroke=\"#4b5563\" stroke-width=\"1.75\"/>");
  assert.deepEqual(Object.fromEntries(Object.entries(layers(diagram, shapes)).map(([name, list]) => [name, list.map((node) => node.id)])), {"zones":["n1"],"others":["n2","n3","n4"]});
  assert.deepEqual(numbered(diagram, shapes).map((entry) => markerPlace(entry, byId)), [{"x":120,"y":40},{"x":600,"y":40},{"x":224,"y":56}]);
});

test('the whole image and the description', () => {
  assert.equal(renderSvg(diagram, shapes), "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"900\" height=\"686\" viewBox=\"0 0 900 686\">\n<title>Diagram: Overview</title>\n<style>.dz-shape *{vector-effect:non-scaling-stroke}.dz-default .fill{fill:#ffffff}.dz-default .soft{fill:#eef0f3}.dz-blue .fill{fill:#eff4ff}.dz-blue .soft{fill:#dbe6ff}.dz-green .fill{fill:#ecfdf3}.dz-green .soft{fill:#d3f5e0}.dz-orange .fill{fill:#fff4ec}.dz-orange .soft{fill:#ffe2cf}.dz-red .fill{fill:#fef1f1}.dz-red .soft{fill:#fdd9d9}.dz-purple .fill{fill:#f5f0ff}.dz-purple .soft{fill:#e6dbff}.dz-gray .fill{fill:#f6f7f9}.dz-gray .soft{fill:#e5e7eb}</style><defs><marker id=\"dz-arrow\" viewBox=\"0 0 10 10\" refX=\"9\" refY=\"5\" markerWidth=\"8\" markerHeight=\"8\" orient=\"auto-start-reverse\"><path d=\"M0 0 10 5 0 10z\" fill=\"#4b5563\"/></marker><marker id=\"dz-arrow-start\" viewBox=\"0 0 10 10\" refX=\"9\" refY=\"5\" markerWidth=\"8\" markerHeight=\"8\" orient=\"auto-start-reverse\"><path d=\"M0 0 10 5 0 10z\" fill=\"#4b5563\"/></marker></defs>\n<rect width=\"900\" height=\"686\" fill=\"#f6f7f9\"/>\n<rect width=\"900\" height=\"500\" fill=\"#ffffff\" stroke=\"#d5d8de\"/>\n<g data-id=\"n1\"><svg x=\"0\" y=\"0\" width=\"400\" height=\"300\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"soft\"/></g></svg><text x=\"12\" y=\"21.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"12\" dy=\"0\">Backend</tspan></text></g>\n<g data-id=\"l1\"><line x1=\"124.0\" y1=\"70.0\" x2=\"296.0\" y2=\"70.0\" stroke=\"#4b5563\" stroke-width=\"1.75\" stroke-dasharray=\"7 5\" marker-end=\"url(#dz-arrow)\" marker-start=\"url(#dz-arrow-start)\"/><rect x=\"187.5\" y=\"59.0\" width=\"45.0\" height=\"22\" rx=\"4\" fill=\"#ffffff\" fill-opacity=\"0.92\"/><text x=\"210\" y=\"77.8\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"12\" font-weight=\"400\" fill=\"#374151\" text-anchor=\"middle\"><tspan x=\"210\" dy=\"0\">reads</tspan></text></g><g data-id=\"l2\"><line x1=\"296.0\" y1=\"70.0\" x2=\"124.0\" y2=\"70.0\" stroke=\"#4b5563\" stroke-width=\"1.75\"/></g>\n<g data-id=\"n2\"><svg x=\"20\" y=\"40\" width=\"100\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#1d4ed8\" class=\"dz-shape\" style=\"color:#1d4ed8\"><g class=\"dz-blue\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg><text x=\"70\" y=\"78.5\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#1d4ed8\" text-anchor=\"middle\"><tspan x=\"70\" dy=\"0\">API</tspan></text></g><g data-id=\"n3\"><svg x=\"300\" y=\"40\" width=\"100\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg><text x=\"350\" y=\"78.5\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#2b2f36\" text-anchor=\"middle\"><tspan x=\"350\" dy=\"0\">Database</tspan></text></g><g data-id=\"n4\"><svg x=\"500\" y=\"40\" width=\"100\" height=\"36\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"xMidYMid meet\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg><text x=\"550\" y=\"91.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#5c4a00\" text-anchor=\"middle\"><tspan x=\"550\" dy=\"0\">Remember</tspan></text></g>\n<circle cx=\"120.0\" cy=\"40.0\" r=\"10\" fill=\"#6d4aff\"/><text x=\"120.0\" y=\"44.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"11\" font-weight=\"700\" fill=\"#ffffff\" text-anchor=\"middle\">1</text><circle cx=\"600.0\" cy=\"40.0\" r=\"10\" fill=\"#6d4aff\"/><text x=\"600.0\" y=\"44.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"11\" font-weight=\"700\" fill=\"#ffffff\" text-anchor=\"middle\">2</text><circle cx=\"224.0\" cy=\"56.0\" r=\"10\" fill=\"#6d4aff\"/><text x=\"224.0\" y=\"60.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"11\" font-weight=\"700\" fill=\"#ffffff\" text-anchor=\"middle\">3</text>\n<line x1=\"0\" y1=\"508\" x2=\"900\" y2=\"508\" stroke=\"#d5d8de\"/>\n<text x=\"24\" y=\"539.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"15\" font-weight=\"700\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">Overview · 4 elements, 2 links</tspan></text><text x=\"24\" y=\"567.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">General</tspan></text><text x=\"24\" y=\"594.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">1. [box “API”] Entry</tspan></text><text x=\"24\" y=\"621.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">2. [sticky] Remember</tspan></text><text x=\"24\" y=\"648.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">3. [link API → Database] Over TCP</tspan></text>\n</svg>\n");
  assert.equal(describe(diagram, shapes), "Diagram overview: \"Overview\"  4 element(s), 2 link(s)  (2026-12-18)\nThe architect says: General\n\nElements, top to bottom:\n  n1 \"Backend\" (Zone)\n  [1] n2 \"API\" (box)  in Backend  NOTE: Entry\n  n3 \"Database\" (box)  in Backend\n  [2] n4 \"Remember\" (sticky)  NOTE: Sticky note\n\nLinks:\n  [3] \"API\" (box) ↔ \"Database\" (box): reads (dashed)  NOTE: Over TCP\n  \"Database\" (box) — \"API\" (box)");
  assert.deepEqual(Object.keys(COLORS), ["default","blue","green","orange","red","purple","gray"]);
  assert.equal(DEFS, "<defs><marker id=\"dz-arrow\" viewBox=\"0 0 10 10\" refX=\"9\" refY=\"5\" markerWidth=\"8\" markerHeight=\"8\" orient=\"auto-start-reverse\"><path d=\"M0 0 10 5 0 10z\" fill=\"#4b5563\"/></marker><marker id=\"dz-arrow-start\" viewBox=\"0 0 10 10\" refX=\"9\" refY=\"5\" markerWidth=\"8\" markerHeight=\"8\" orient=\"auto-start-reverse\"><path d=\"M0 0 10 5 0 10z\" fill=\"#4b5563\"/></marker></defs>");
  assert.equal(STYLE, "<style>.dz-shape *{vector-effect:non-scaling-stroke}.dz-default .fill{fill:#ffffff}.dz-default .soft{fill:#eef0f3}.dz-blue .fill{fill:#eff4ff}.dz-blue .soft{fill:#dbe6ff}.dz-green .fill{fill:#ecfdf3}.dz-green .soft{fill:#d3f5e0}.dz-orange .fill{fill:#fff4ec}.dz-orange .soft{fill:#ffe2cf}.dz-red .fill{fill:#fef1f1}.dz-red .soft{fill:#fdd9d9}.dz-purple .fill{fill:#f5f0ff}.dz-purple .soft{fill:#e6dbff}.dz-gray .fill{fill:#f6f7f9}.dz-gray .soft{fill:#e5e7eb}</style>");
});

const INPUT2 = {"id":"second","width":700,"height":400,"note":"","nodes":[{"id":"n1","shape":"zone","x":0,"y":0,"w":400,"h":300,"label":""},{"id":"n1","shape":"box","x":20,"y":40,"w":150,"h":60,"label":"A label that is long enough to wrap over several lines in the box"},{"shape":"box","x":20,"y":40,"w":150,"h":60},{"id":"n9","shape":"sticky","x":450,"y":40,"w":100,"h":60,"label":""},{"id":"n10","shape":"ghost","x":450,"y":200,"w":100,"h":60,"label":"Missing"}],"links":[{"id":"l1","from":"n2","to":"n3","label":"A long link label that wraps over several lines in the middle of the arrow"},{"id":"l1","from":"n3","to":"n2","style":"zigzag","arrow":"weird","note":"Back"},{"from":"n2","to":"n3","label":"same"}]};
const diagram2 = normalize(INPUT2, null, TODAY);
const byId2 = new Map(diagram2.nodes.map((node) => [node.id, node]));

test('normalize renumbers duplicate and missing ids, bad styles and arrows fall back, an unknown shape is kept when the shapes are not given', () => {
  assert.deepEqual(diagram2, {"id":"second","title":"second","note":"","width":700,"height":400,"nodes":[{"id":"n1","shape":"zone","x":0,"y":0,"w":400,"h":300,"label":"","note":"","color":"default"},{"id":"n2","shape":"box","x":20,"y":40,"w":150,"h":60,"label":"A label that is long enough to wrap over several lines in the box","note":"","color":"default"},{"id":"n3","shape":"box","x":20,"y":40,"w":150,"h":60,"label":"","note":"","color":"default"},{"id":"n9","shape":"sticky","x":450,"y":40,"w":100,"h":60,"label":"","note":"","color":"default"},{"id":"n10","shape":"ghost","x":450,"y":200,"w":100,"h":60,"label":"Missing","note":"","color":"default"}],"links":[{"id":"l1","from":"n2","to":"n3","label":"A long link label that wraps over several lines in the middle of the arrow","note":"","style":"solid","arrow":"end"},{"id":"l2","from":"n3","to":"n2","label":"","note":"Back","style":"solid","arrow":"end"},{"id":"l3","from":"n2","to":"n3","label":"same","note":"","style":"solid","arrow":"end"}],"updated":"2026-12-18"});
});

test('a shape with a title takes it as its title', () => {
  assert.deepEqual(parseShape('plain', '<svg viewBox="0 0 10 10"><title> Titled </title></svg>'), {"id":"plain","label":"plain","title":"Titled","viewBox":"0 0 10 10","text":"inside","fit":"stretch","zone":false,"note":false,"inner":""});
});

test('an unknown shape draws a dashed red placeholder; a zone holds what sits inside; wrapped labels; two links between the same elements', () => {
  assert.equal(renderNode(byId2.get('n10')!, undefined), "<rect x=\"450\" y=\"200\" width=\"100\" height=\"60\" fill=\"#fff\" stroke=\"#b91c1c\" stroke-dasharray=\"4 3\"/><text x=\"500\" y=\"237.8\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"12\" font-weight=\"400\" fill=\"#b91c1c\" text-anchor=\"middle\"><tspan x=\"500\" dy=\"0\">? ghost</tspan></text>");
  assert.equal(renderNode(byId2.get('n2')!, shapes.get('box')), "<svg x=\"20\" y=\"40\" width=\"150\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg><text x=\"95\" y=\"61.5\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#2b2f36\" text-anchor=\"middle\"><tspan x=\"95\" dy=\"0\">A label that is</tspan><tspan x=\"95\" dy=\"17\">long enough to wrap</tspan><tspan x=\"95\" dy=\"17\">over several lines</tspan></text>");
  assert.equal(renderNode(byId2.get('n9')!, shapes.get('sticky')), "<svg x=\"450\" y=\"40\" width=\"100\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"xMidYMid meet\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg>");
  assert.equal(renderNode(byId2.get('n1')!, shapes.get('zone')), "<svg x=\"0\" y=\"0\" width=\"400\" height=\"300\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"soft\"/></g></svg>");
  assert.deepEqual(zonesOf(byId2.get('n2')!, diagram2, shapes).map((node) => node.id), ["n1"]);
  assert.deepEqual(linkPoints({ from: 'n2', to: 'n3' } as DiagramLink, byId2), [{"x":95,"y":70},{"x":95,"y":70}]);
  assert.equal(renderLink(diagram2.links[0]!, byId2), "<line x1=\"95.0\" y1=\"70.0\" x2=\"95.0\" y2=\"70.0\" stroke=\"#4b5563\" stroke-width=\"1.75\" marker-end=\"url(#dz-arrow)\"/><rect x=\"10.0\" y=\"35.0\" width=\"170.0\" height=\"70\" rx=\"4\" fill=\"#ffffff\" fill-opacity=\"0.92\"/><text x=\"95\" y=\"53.8\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"12\" font-weight=\"400\" fill=\"#374151\" text-anchor=\"middle\"><tspan x=\"95\" dy=\"0\">A long link label that</tspan><tspan x=\"95\" dy=\"16\">wraps over several lines</tspan><tspan x=\"95\" dy=\"16\">in the middle of the</tspan><tspan x=\"95\" dy=\"16\">arrow</tspan></text>");
  assert.equal(renderLink(diagram2.links[1]!, byId2), "<line x1=\"95.0\" y1=\"70.0\" x2=\"95.0\" y2=\"70.0\" stroke=\"#4b5563\" stroke-width=\"1.75\" marker-end=\"url(#dz-arrow)\"/>");
});

test('the image and the words for a diagram with a zone, a free note, an unknown shape and every arrow', () => {
  assert.equal(renderSvg(diagram2, shapes), "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"700\" height=\"505\" viewBox=\"0 0 700 505\">\n<title>Diagram: second</title>\n<style>.dz-shape *{vector-effect:non-scaling-stroke}.dz-default .fill{fill:#ffffff}.dz-default .soft{fill:#eef0f3}.dz-blue .fill{fill:#eff4ff}.dz-blue .soft{fill:#dbe6ff}.dz-green .fill{fill:#ecfdf3}.dz-green .soft{fill:#d3f5e0}.dz-orange .fill{fill:#fff4ec}.dz-orange .soft{fill:#ffe2cf}.dz-red .fill{fill:#fef1f1}.dz-red .soft{fill:#fdd9d9}.dz-purple .fill{fill:#f5f0ff}.dz-purple .soft{fill:#e6dbff}.dz-gray .fill{fill:#f6f7f9}.dz-gray .soft{fill:#e5e7eb}</style><defs><marker id=\"dz-arrow\" viewBox=\"0 0 10 10\" refX=\"9\" refY=\"5\" markerWidth=\"8\" markerHeight=\"8\" orient=\"auto-start-reverse\"><path d=\"M0 0 10 5 0 10z\" fill=\"#4b5563\"/></marker><marker id=\"dz-arrow-start\" viewBox=\"0 0 10 10\" refX=\"9\" refY=\"5\" markerWidth=\"8\" markerHeight=\"8\" orient=\"auto-start-reverse\"><path d=\"M0 0 10 5 0 10z\" fill=\"#4b5563\"/></marker></defs>\n<rect width=\"700\" height=\"505\" fill=\"#f6f7f9\"/>\n<rect width=\"700\" height=\"400\" fill=\"#ffffff\" stroke=\"#d5d8de\"/>\n<g data-id=\"n1\"><svg x=\"0\" y=\"0\" width=\"400\" height=\"300\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"soft\"/></g></svg></g>\n<g data-id=\"l1\"><line x1=\"95.0\" y1=\"70.0\" x2=\"95.0\" y2=\"70.0\" stroke=\"#4b5563\" stroke-width=\"1.75\" marker-end=\"url(#dz-arrow)\"/><rect x=\"10.0\" y=\"35.0\" width=\"170.0\" height=\"70\" rx=\"4\" fill=\"#ffffff\" fill-opacity=\"0.92\"/><text x=\"95\" y=\"53.8\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"12\" font-weight=\"400\" fill=\"#374151\" text-anchor=\"middle\"><tspan x=\"95\" dy=\"0\">A long link label that</tspan><tspan x=\"95\" dy=\"16\">wraps over several lines</tspan><tspan x=\"95\" dy=\"16\">in the middle of the</tspan><tspan x=\"95\" dy=\"16\">arrow</tspan></text></g><g data-id=\"l2\"><line x1=\"95.0\" y1=\"70.0\" x2=\"95.0\" y2=\"70.0\" stroke=\"#4b5563\" stroke-width=\"1.75\" marker-end=\"url(#dz-arrow)\"/></g><g data-id=\"l3\"><line x1=\"95.0\" y1=\"70.0\" x2=\"95.0\" y2=\"70.0\" stroke=\"#4b5563\" stroke-width=\"1.75\" marker-end=\"url(#dz-arrow)\"/><rect x=\"75.8\" y=\"59.0\" width=\"38.4\" height=\"22\" rx=\"4\" fill=\"#ffffff\" fill-opacity=\"0.92\"/><text x=\"95\" y=\"77.8\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"12\" font-weight=\"400\" fill=\"#374151\" text-anchor=\"middle\"><tspan x=\"95\" dy=\"0\">same</tspan></text></g>\n<g data-id=\"n2\"><svg x=\"20\" y=\"40\" width=\"150\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg><text x=\"95\" y=\"61.5\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#2b2f36\" text-anchor=\"middle\"><tspan x=\"95\" dy=\"0\">A label that is</tspan><tspan x=\"95\" dy=\"17\">long enough to wrap</tspan><tspan x=\"95\" dy=\"17\">over several lines</tspan></text></g><g data-id=\"n3\"><svg x=\"20\" y=\"40\" width=\"150\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg></g><g data-id=\"n9\"><svg x=\"450\" y=\"40\" width=\"100\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"xMidYMid meet\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg></g><g data-id=\"n10\"><rect x=\"450\" y=\"200\" width=\"100\" height=\"60\" fill=\"#fff\" stroke=\"#b91c1c\" stroke-dasharray=\"4 3\"/><text x=\"500\" y=\"237.8\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"12\" font-weight=\"400\" fill=\"#b91c1c\" text-anchor=\"middle\"><tspan x=\"500\" dy=\"0\">? ghost</tspan></text></g>\n<circle cx=\"109.0\" cy=\"56.0\" r=\"10\" fill=\"#6d4aff\"/><text x=\"109.0\" y=\"60.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"11\" font-weight=\"700\" fill=\"#ffffff\" text-anchor=\"middle\">1</text>\n<line x1=\"0\" y1=\"408\" x2=\"700\" y2=\"408\" stroke=\"#d5d8de\"/>\n<text x=\"24\" y=\"439.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"15\" font-weight=\"700\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">second · 5 elements, 3 links</tspan></text><text x=\"24\" y=\"467.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">1. [link n3 → A label that is long enough to wrap over several lines in the box] Back</tspan></text>\n</svg>\n");
  assert.equal(describe(diagram2, shapes), "Diagram second: \"second\"  5 element(s), 3 link(s)  (2026-12-18)\n\nElements, top to bottom:\n  n1 n1 (Zone)\n  n2 \"A label that is long enough to wrap over several lines in the box\" (box)  in n1\n  n3 n3 (box)  in n1\n  n9 n9 (sticky)\n  n10 \"Missing\" (ghost)\n\nLinks:\n  \"A label that is long enough to wrap over several lines in the box\" (box) → n3 (box): A long link label that wraps over several lines in the middle of the arrow\n  [1] n3 (box) → \"A label that is long enough to wrap over several lines in the box\" (box)  NOTE: Back\n  \"A label that is long enough to wrap over several lines in the box\" (box) → n3 (box): same");
  assert.deepEqual(numbered(diagram2, shapes).map((entry) => [entry.kind, entry.number, entry.item.id]), [["link",1,"l2"]]);
});

test('the arrows of the description: both ways, none, one way', () => {
  const both = normalize({ id: 'a', nodes: [{ id: 'n1', shape: 'box', label: 'A' }, { id: 'n2', shape: 'box', label: 'B' }], links: [{ from: 'n1', to: 'n2', arrow: 'both' }, { from: 'n1', to: 'n2', arrow: 'none' }, { from: 'n1', to: 'n2' }] }, null, TODAY);
  assert.equal(describe(both, shapes), "Diagram a: \"a\"  2 element(s), 3 link(s)  (2026-12-18)\n\nElements, top to bottom:\n  n1 \"A\" (box)\n  n2 \"B\" (box)\n\nLinks:\n  \"A\" (box) ↔ \"B\" (box)\n  \"A\" (box) — \"B\" (box)\n  \"A\" (box) → \"B\" (box)");
});


const ZONES = {"id":"zones","width":700,"height":500,"nodes":[{"id":"n1","shape":"zone","x":10,"y":10,"w":100,"h":100,"label":"Zone"},{"id":"n2","shape":"box","x":10,"y":10,"w":10,"h":10,"label":"top-left"},{"id":"n3","shape":"box","x":100,"y":100,"w":10,"h":10,"label":"bottom-right"},{"id":"n4","shape":"box","x":9,"y":20,"w":10,"h":10,"label":"left-out"},{"id":"n5","shape":"box","x":20,"y":9,"w":10,"h":10,"label":"top-out"},{"id":"n6","shape":"box","x":101,"y":20,"w":10,"h":10,"label":"right-out"},{"id":"n7","shape":"box","x":20,"y":101,"w":10,"h":10,"label":"bottom-out"}]};
const dz = normalize(ZONES, null, TODAY);
const bz = new Map(dz.nodes.map((node) => [node.id, node]));

test('a zone holds the elements whose four edges are inside or on its edge, never itself', () => {
  assert.deepEqual(zonesOf(bz.get('n1')!, dz, shapes).map((node) => node.id), []);
  assert.deepEqual(zonesOf(bz.get('n2')!, dz, shapes).map((node) => node.id), ["n1"]);
  assert.deepEqual(zonesOf(bz.get('n3')!, dz, shapes).map((node) => node.id), ["n1"]);
  assert.deepEqual(zonesOf(bz.get('n4')!, dz, shapes).map((node) => node.id), []);
  assert.deepEqual(zonesOf(bz.get('n5')!, dz, shapes).map((node) => node.id), []);
  assert.deepEqual(zonesOf(bz.get('n6')!, dz, shapes).map((node) => node.id), []);
  assert.deepEqual(zonesOf(bz.get('n7')!, dz, shapes).map((node) => node.id), []);
});

const NESTED = {"id":"nested","width":700,"height":500,"nodes":[{"id":"n1","shape":"zone","x":0,"y":0,"w":600,"h":400,"label":"Backend"},{"id":"n2","shape":"zone","x":50,"y":50,"w":300,"h":200,"label":"Payments"},{"id":"n3","shape":"box","x":60,"y":60,"w":100,"h":60,"label":"Ledger"},{"id":"n4","shape":"box","x":400,"y":300,"w":100,"h":60,"label":"Cache"},{"id":"n5","shape":"sticky","x":620,"y":20,"w":60,"h":40,"label":"Todo"},{"id":"n6","shape":"sticky","x":620,"y":100,"w":60,"h":40,"label":"","note":"Loose"}]};
const dn = normalize(NESTED, null, TODAY);
const bn = new Map(dn.nodes.map((node) => [node.id, node]));

test('nested zones, a sticky numbered by its label alone, the layers, the legend and the words', () => {
  assert.deepEqual(zonesOf(bn.get('n3')!, dn, shapes).map((node) => node.id), ["n1","n2"]);
  assert.deepEqual(zonesOf(bn.get('n2')!, dn, shapes).map((node) => node.id), ["n1"]);
  assert.deepEqual(numbered(dn, shapes).map((entry) => [entry.kind, entry.number, entry.item.id]), [["node",1,"n5"],["node",2,"n6"]]);
  assert.deepEqual(Object.fromEntries(Object.entries(layers(dn, shapes)).map(([name, list]) => [name, list.map((node) => node.id)])), {"zones":["n1","n2"],"others":["n3","n4","n5","n6"]});
  assert.equal(renderSvg(dn, shapes), "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"700\" height=\"632\" viewBox=\"0 0 700 632\">\n<title>Diagram: nested</title>\n<style>.dz-shape *{vector-effect:non-scaling-stroke}.dz-default .fill{fill:#ffffff}.dz-default .soft{fill:#eef0f3}.dz-blue .fill{fill:#eff4ff}.dz-blue .soft{fill:#dbe6ff}.dz-green .fill{fill:#ecfdf3}.dz-green .soft{fill:#d3f5e0}.dz-orange .fill{fill:#fff4ec}.dz-orange .soft{fill:#ffe2cf}.dz-red .fill{fill:#fef1f1}.dz-red .soft{fill:#fdd9d9}.dz-purple .fill{fill:#f5f0ff}.dz-purple .soft{fill:#e6dbff}.dz-gray .fill{fill:#f6f7f9}.dz-gray .soft{fill:#e5e7eb}</style><defs><marker id=\"dz-arrow\" viewBox=\"0 0 10 10\" refX=\"9\" refY=\"5\" markerWidth=\"8\" markerHeight=\"8\" orient=\"auto-start-reverse\"><path d=\"M0 0 10 5 0 10z\" fill=\"#4b5563\"/></marker><marker id=\"dz-arrow-start\" viewBox=\"0 0 10 10\" refX=\"9\" refY=\"5\" markerWidth=\"8\" markerHeight=\"8\" orient=\"auto-start-reverse\"><path d=\"M0 0 10 5 0 10z\" fill=\"#4b5563\"/></marker></defs>\n<rect width=\"700\" height=\"632\" fill=\"#f6f7f9\"/>\n<rect width=\"700\" height=\"500\" fill=\"#ffffff\" stroke=\"#d5d8de\"/>\n<g data-id=\"n1\"><svg x=\"0\" y=\"0\" width=\"600\" height=\"400\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"soft\"/></g></svg><text x=\"12\" y=\"21.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"12\" dy=\"0\">Backend</tspan></text></g><g data-id=\"n2\"><svg x=\"50\" y=\"50\" width=\"300\" height=\"200\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"soft\"/></g></svg><text x=\"62\" y=\"71.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"62\" dy=\"0\">Payments</tspan></text></g>\n\n<g data-id=\"n3\"><svg x=\"60\" y=\"60\" width=\"100\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg><text x=\"110\" y=\"98.5\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#2b2f36\" text-anchor=\"middle\"><tspan x=\"110\" dy=\"0\">Ledger</tspan></text></g><g data-id=\"n4\"><svg x=\"400\" y=\"300\" width=\"100\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg><text x=\"450\" y=\"338.4\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#2b2f36\" text-anchor=\"middle\"><tspan x=\"450\" dy=\"0\">Cache</tspan></text></g><g data-id=\"n5\"><svg x=\"620\" y=\"20\" width=\"60\" height=\"24\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"xMidYMid meet\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg><text x=\"650\" y=\"59.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#5c4a00\" text-anchor=\"middle\"><tspan x=\"650\" dy=\"0\">Todo</tspan></text></g><g data-id=\"n6\"><svg x=\"620\" y=\"100\" width=\"60\" height=\"40\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"xMidYMid meet\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg></g>\n<circle cx=\"680.0\" cy=\"20.0\" r=\"10\" fill=\"#6d4aff\"/><text x=\"680.0\" y=\"24.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"11\" font-weight=\"700\" fill=\"#ffffff\" text-anchor=\"middle\">1</text><circle cx=\"680.0\" cy=\"100.0\" r=\"10\" fill=\"#6d4aff\"/><text x=\"680.0\" y=\"104.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"11\" font-weight=\"700\" fill=\"#ffffff\" text-anchor=\"middle\">2</text>\n<line x1=\"0\" y1=\"508\" x2=\"700\" y2=\"508\" stroke=\"#d5d8de\"/>\n<text x=\"24\" y=\"539.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"15\" font-weight=\"700\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">nested · 6 elements, 0 links</tspan></text><text x=\"24\" y=\"567.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">1. [sticky] Todo</tspan></text><text x=\"24\" y=\"594.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">2. [sticky]</tspan></text>\n</svg>\n");
  assert.equal(describe(dn, shapes), "Diagram nested: \"nested\"  6 element(s), 0 link(s)  (2026-12-18)\n\nElements, top to bottom:\n  n1 \"Backend\" (Zone)\n  [1] n5 \"Todo\" (sticky)\n  n2 \"Payments\" (Zone)  in Backend\n  n3 \"Ledger\" (box)  in Backend › Payments\n  [2] n6 n6 (sticky)  NOTE: Loose\n  n4 \"Cache\" (box)  in Backend");
});

test('the example design diagrams normalize', async () => {
  const text = await readFile(new URL('../../content/architecture/diagrams/overview.json', import.meta.url), 'utf8');
  assert.equal(normalize(JSON.parse(text), null, TODAY).id, 'overview');
});


test('normalize keeps 600 elements and 1200 links, clips every text and drops control characters but tab and newline', () => {
  const nodes = Array.from({ length: 601 }, (_, index) => ({ id: `n${index + 1}`, shape: 'box', x: 0, y: 0, w: 10, h: 10 }));
  const links = Array.from({ length: 1201 }, () => ({ from: 'n1', to: 'n2' }));
  const big = normalize({ id: 'big', nodes, links }, null, TODAY);
  assert.equal(big.nodes.length, 600);
  assert.equal(big.nodes[599]!.id, 'n600');
  assert.equal(big.links.length, 1200);
  assert.equal(big.links[1199]!.id, 'l1200');
  const long = normalize({ id: 'long', title: 'x'.repeat(121), note: 'y'.repeat(4001), nodes: [{ shape: 'box', label: 'a\u0001b\tc\nd', note: 'n'.repeat(2001) }, { shape: 'box', label: 'l'.repeat(301) }], links: [{ from: 'n1', to: 'n2', label: 'k'.repeat(301), note: 'm'.repeat(2001) }] }, null, TODAY);
  assert.equal(long.title, 'x'.repeat(120));
  assert.equal(long.note, 'y'.repeat(4000));
  assert.equal(long.nodes[0]!.label, 'ab\tc\nd');
  assert.equal(long.nodes[0]!.note, 'n'.repeat(2000));
  assert.equal(long.nodes[1]!.label, 'l'.repeat(300));
  assert.equal(long.links[0]!.label, 'k'.repeat(300));
  assert.equal(long.links[0]!.note, 'm'.repeat(2000));
});

test('normalize numbers again an id that is taken, for nodes and for links', () => {
  const taken = normalize({ id: 'a', nodes: [{ id: 'n2', shape: 'box' }, { shape: 'box' }], links: [{ id: 'l2', from: 'n2', to: 'n3' }, { from: 'n2', to: 'n3' }] }, null, TODAY);
  assert.deepEqual(taken.nodes.map((node) => node.id), ['n2', 'n3']);
  assert.deepEqual(taken.links.map((link) => link.id), ['l2', 'l3']);
});

test('normalize refuses a missing id and an unknown shape when the shapes are not given', () => {
  assert.throws(() => normalize({}, null, TODAY), { name: 'Error', message: 'The id must be kebab-case (letters, digits, dashes), with folders if wanted (backend/payments): ' });
  assert.throws(() => normalize({ id: 'a', nodes: [{ shape: 'Bad' }] }, null, TODAY), { name: 'Error', message: 'Unknown shape: Bad' });
});

const plainBox = shapes.get('box')!; // one of the sources above
const nodeOf = (extra: object) => ({ id: 'n1', shape: 'box', x: 10, y: 20, w: 100, h: 60, label: '', note: '', color: 'default', ...extra }) as DiagramNode;

test('normalize refuses a null entry in the nodes, as an unknown shape without a name', () => {
  // @ts-expect-error: a hole in the nodes
  assert.throws(() => normalize({ id: 'a', nodes: [null] }, null, TODAY), { name: 'Error', message: 'Unknown shape: ' });
});

test('a node with an unknown color keeps its class but takes the default ink', () => {
  assert.equal(renderNode(nodeOf({ color: 'nope', label: 'X' }), plainBox), "<svg x=\"10\" y=\"20\" width=\"100\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-nope\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg><text x=\"60\" y=\"58.5\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#2b2f36\" text-anchor=\"middle\"><tspan x=\"60\" dy=\"0\">X</tspan></text>");
});

test('a note shape without a text place writes its label in the note ink, regular weight', () => {
  const memo = parseShape('memo', '<svg viewBox="0 0 100 60" data-note="true"><rect width="100" height="60" class="fill"/></svg>');
  assert.equal(renderNode(nodeOf({ shape: 'memo', label: 'Memo' }), memo), "<svg x=\"10\" y=\"20\" width=\"100\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg><text x=\"60\" y=\"58.5\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#5c4a00\" text-anchor=\"middle\"><tspan x=\"60\" dy=\"0\">Memo</tspan></text>");
});

test('the legend: an unlabeled element with a note reads [box], a noted link names an element by its id when it has no label', () => {
  const legend = normalize({ id: 'legend', width: 400, height: 200, nodes: [{ id: 'n1', shape: 'box', x: 10, y: 20, w: 100, h: 60, label: 'A' }, { id: 'n2', shape: 'box', x: 250, y: 20, w: 100, h: 60, label: '', note: 'Plain' }], links: [{ from: 'n1', to: 'n2', note: 'Via' }] }, null, TODAY);
  assert.equal(renderSvg(legend, new Map([['box', plainBox]])), "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"480\" height=\"372\" viewBox=\"0 0 480 372\">\n<title>Diagram: legend</title>\n<style>.dz-shape *{vector-effect:non-scaling-stroke}.dz-default .fill{fill:#ffffff}.dz-default .soft{fill:#eef0f3}.dz-blue .fill{fill:#eff4ff}.dz-blue .soft{fill:#dbe6ff}.dz-green .fill{fill:#ecfdf3}.dz-green .soft{fill:#d3f5e0}.dz-orange .fill{fill:#fff4ec}.dz-orange .soft{fill:#ffe2cf}.dz-red .fill{fill:#fef1f1}.dz-red .soft{fill:#fdd9d9}.dz-purple .fill{fill:#f5f0ff}.dz-purple .soft{fill:#e6dbff}.dz-gray .fill{fill:#f6f7f9}.dz-gray .soft{fill:#e5e7eb}</style><defs><marker id=\"dz-arrow\" viewBox=\"0 0 10 10\" refX=\"9\" refY=\"5\" markerWidth=\"8\" markerHeight=\"8\" orient=\"auto-start-reverse\"><path d=\"M0 0 10 5 0 10z\" fill=\"#4b5563\"/></marker><marker id=\"dz-arrow-start\" viewBox=\"0 0 10 10\" refX=\"9\" refY=\"5\" markerWidth=\"8\" markerHeight=\"8\" orient=\"auto-start-reverse\"><path d=\"M0 0 10 5 0 10z\" fill=\"#4b5563\"/></marker></defs>\n<rect width=\"480\" height=\"372\" fill=\"#f6f7f9\"/>\n<rect width=\"400\" height=\"240\" fill=\"#ffffff\" stroke=\"#d5d8de\"/>\n\n<g data-id=\"l1\"><line x1=\"114.0\" y1=\"50.0\" x2=\"246.0\" y2=\"50.0\" stroke=\"#4b5563\" stroke-width=\"1.75\" marker-end=\"url(#dz-arrow)\"/></g>\n<g data-id=\"n1\"><svg x=\"10\" y=\"20\" width=\"100\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg><text x=\"60\" y=\"58.5\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"600\" fill=\"#2b2f36\" text-anchor=\"middle\"><tspan x=\"60\" dy=\"0\">A</tspan></text></g><g data-id=\"n2\"><svg x=\"250\" y=\"20\" width=\"100\" height=\"60\" viewBox=\"0 0 100 60\" preserveAspectRatio=\"none\" overflow=\"visible\" color=\"#2b2f36\" class=\"dz-shape\" style=\"color:#2b2f36\"><g class=\"dz-default\"><rect width=\"100\" height=\"60\" class=\"fill\"/></g></svg></g>\n<circle cx=\"350.0\" cy=\"20.0\" r=\"10\" fill=\"#6d4aff\"/><text x=\"350.0\" y=\"24.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"11\" font-weight=\"700\" fill=\"#ffffff\" text-anchor=\"middle\">1</text><circle cx=\"194.0\" cy=\"36.0\" r=\"10\" fill=\"#6d4aff\"/><text x=\"194.0\" y=\"40.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"11\" font-weight=\"700\" fill=\"#ffffff\" text-anchor=\"middle\">2</text>\n<line x1=\"0\" y1=\"248\" x2=\"480\" y2=\"248\" stroke=\"#d5d8de\"/>\n<text x=\"24\" y=\"279.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"15\" font-weight=\"700\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">legend · 2 elements, 1 links</tspan></text><text x=\"24\" y=\"307.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">1. [box] Plain</tspan></text><text x=\"24\" y=\"334.0\" font-family=\"system-ui, -apple-system, Segoe UI, Roboto, sans-serif\" font-size=\"13\" font-weight=\"400\" fill=\"#2b2f36\" text-anchor=\"start\"><tspan x=\"24\" dy=\"0\">2. [link A → n2] Via</tspan></text>\n</svg>\n");
});

// DT-39: a shape comes with the design and is inserted into the page as it is
const shapeOf = (inner: string) => parseShape('b', `<svg viewBox="0 0 1 1">${inner}</svg>`);
const refusedAs = (inner: string, what: string) => assert.throws(() => shapeOf(inner), { name: 'Error', message: `b.svg: not allowed in a shape: ${what}` }, inner);
const refusedAsScript = (inner: string) => assert.throws(() => shapeOf(inner), { name: 'Error', message: 'b.svg: no script in a shape' }, inner);

test('a shape that could run a script is refused as such', () => {
  for (const inner of ['<script/>', '<SCRIPT/>', '<script>a<b</script>', '</script>', '<rect onload="x"/>', '<rect onload ="x"/>', '<rect ONLOAD = "x"/>', '<rect fill="javascript:x"/>', '<use href="javascript:x"/>']) refusedAsScript(inner);
});

// one reason per case: what would be accepted but for the thing tried
test('markup that is not a tag with quoted attributes is refused', () => {
  const refused = [
    '<rect/x="1">', '<rect x=1>', '<rect width="1"height="1"/>', '<rect "x"/>', '<rect', 'a < b', '</ g>', '<!DOCTYPE x>', '<![CDATA[x]]>', '<?x?>', '<!-- not closed', '<!<!---->-- x',
    '<rect id="<x"/>', "<rect id='<x'/>",
  ];
  for (const inner of refused) assert.throws(() => shapeOf(inner), { message: /^b\.svg: not allowed in a shape: / }, inner);
  refusedAs('<!DOCTYPE x>', '<!DOCTYPE x>');
});

test('an attribute name is made of the characters listed: another one would separate two names in the page', () => {
  for (const character of ['\f', '\v', '\u00a0', '\u0000']) {
    for (const name of ['data-name', 'aria-label']) {
      for (const second of ['onclick', 'style', 'href']) assert.throws(() => shapeOf(`<rect ${name}${character}${second} ="#a"/>`), { message: /^b\.svg: not allowed in a shape: / }, `${name} ${character.charCodeAt(0)} ${second}`);
    }
  }
  // the name stops at the character not listed: the attribute is read as none
  refusedAs('<rect data-name\f="#a"/>', ' data-name\f="#a"/>');
});

test('an element or an attribute not listed is refused', () => {
  for (const name of ['foreignObject', 'style', 'image', 'a', 'animate', 'img', 'svg', 'p', 'br']) refusedAs(`<${name}/>`, `<${name}>`);
  refusedAs('<a href="javascript:x">a</a>', '<a>');
  for (const name of ['xmlns', 'filter', 'fontx', 'fill-', 'data-x', 'data-delete', 'data-node', 'data-link', 'aria-', 'xlink:title']) refusedAs(`<rect ${name}="1"/>`, name);
});

test('a value that leaves the shape or loads something is refused', () => {
  const styles = [
    'a:url(https://h/x)', "a:url( '//h/x')", 'a:URL(data:x)', "a:src('x')", "a:image('x')", "a:image-set('#a' 1x, 'https://h/x' 2x)",
    "a:-webkit-cross-fade(url(#a), 'https://h/x')", 'a:u\\72l(//h/x)', 'a:url&#40;//h/x)',
  ];
  for (const style of styles) refusedAs(`<rect style="${style}"/>`, `style="${style.slice(0, 40)}"`);
  for (const value of ['other.svg#a', 'https://h/x', '']) {
    refusedAs(`<use href="${value}"/>`, `href="${value}"`);
    refusedAs(`<use xlink:href="${value}"/>`, `xlink:href="${value}"`);
  }
});

test('the refusal quotes 40 characters of a value or of the rest', () => {
  refusedAs(`<rect fill="${'&'.repeat(40)}"/>`, `fill="${'&'.repeat(40)}"`);
  refusedAs(`<rect fill="${'&'.repeat(40)}x"/>`, `fill="${'&'.repeat(40)}"`);
  refusedAs(`<!${'y'.repeat(38)}`, `<!${'y'.repeat(38)}`);
  refusedAs(`<!${'y'.repeat(39)}`, `<!${'y'.repeat(38)}`);
});

test('the tags are properly nested, and the text elements hold text only', () => {
  refusedAs('<g></rect></g>', '</rect>');
  refusedAs('</g>', '</g>');
  refusedAs('<g><g/></g></g>', '</g>');
  for (const [inner, left] of [['<g>', 'g'], ['<g><rect/>', 'g'], ['<desc>', 'desc'], ['<g></g><g><G>', 'g']] as [string, string][]) {
    refusedAs(inner, `<${left}> without its end tag`);
  }
  for (const inner of ['<g/>', '<g></g>']) assert.equal(shapeOf(inner).inner, inner);
  // the page reads what a <desc> or a <title> holds as HTML, where a <title> swallows what follows as text
  // the first title is the shape's own: it is taken out
  refusedAs('<title>own</title><desc><title></title></desc>', '<title> in <desc>');
  refusedAs('<title>own</title><title><g/></title>', '<g> in <title>');
  refusedAs('<g id="a"><desc><title/></desc></g>', '<title> in <desc>');
});

test('a <use> cannot be repeated: none in an element with an id, or below one', () => {
  for (const inner of ['<use href="#a"/>', '<use id="b" href="#a"/>', '<g><use href="#a"/></g>', '<g id="a"/><use href="#a"/>', '<g id="a"></g><use href="#a"/>']) assert.equal(shapeOf(inner).inner, inner);
  for (const inner of ['<g id="b"><use href="#a"/></g>', '<g ID="b"><g><use href="#a"/></g></g>', '<symbol id="b"><use href="#a"/><use href="#a"/></symbol>', "<g id='b'><rect/><use/></g>"]) refusedAs(inner, '<use> in an element with an id');
});

test('a mask, a clip or a pattern cannot use another one', () => {
  const accepted = [
    '<mask id="m"><rect fill="url(#g)" stroke="url(#g)"/></mask>', '<clipPath id="c"><path d="M0 0"/></clipPath>',
    '<pattern id="p"><rect fill="red"/></pattern>', '<g mask="url(#m)" clip-path="url(#c)" style="fill:url(#p)"/>',
    '<mask id="m"/><g mask="url(#m)"/>', '<mask><rect style="fill:red"/></mask>', '<clipPath><rect style="fill:red"/></clipPath>', '<pattern id="p"></pattern><rect fill="url(#p)"/>',
  ];
  for (const inner of accepted) assert.equal(shapeOf(inner).inner, inner);
  for (const outer of ['mask', 'clipPath']) {
    for (const attribute of ['mask="url(#a)"', 'clip-path="url(#a)"', 'style="mask:url(#a)"', 'style="mask:URL(#a)"']) {
      refusedAs(`<${outer}><rect ${attribute}/></${outer}>`, attribute);
      refusedAs(`<${outer}><g><rect ${attribute}/></g></${outer}>`, attribute);
      refusedAs(`<${outer} ${attribute}/>`, attribute);
    }
  }
  for (const attribute of ['fill="url(#a)"', 'stroke="url(#a)"', 'style="fill:url(#a)"', 'mask="url(#a)"', 'fill="URL(#a)"']) {
    refusedAs(`<pattern><rect ${attribute}/></pattern>`, attribute);
    refusedAs(`<pattern><g><rect ${attribute}/></g></pattern>`, attribute);
    refusedAs(`<pattern ${attribute}/>`, attribute);
  }
});

test('every element and attribute listed is accepted, kept as written', () => {
  assert.deepEqual([SHAPE_ELEMENTS.length, SHAPE_ATTRIBUTES.length, Object.isFrozen(SHAPE_ELEMENTS), Object.isFrozen(SHAPE_ATTRIBUTES)], [21, 61, true, true]);
  for (const name of SHAPE_ELEMENTS) assert.equal(shapeOf(`<title>own</title><${name}>x &amp; y</${name}>`).inner, `<${name}>x &amp; y</${name}>`);
  for (const name of SHAPE_ATTRIBUTES) {
    const inner = `<rect ${name}="${name.endsWith('href') ? '#a' : '1'}"/>`;
    assert.equal(shapeOf(inner).inner, inner);
  }
  const families = ['fill', 'fill-opacity', 'stroke', 'stroke-dasharray', 'font', 'font-size', 'data-name', 'aria-label', 'aria-hidden'];
  const written = `<linearGradient gradientUnits='a' viewBox="0 0 1 1" ${families.map((name) => `${name} = "url(x) javascript:&amp;\\"`).join(' ')} />`;
  // only data-name and aria-* take any value
  const free = written.replace(/(fill|stroke|font)([a-z-]*) = "[^"]*"/g, '$1$2 = "1"');
  assert.equal(shapeOf(free).inner, free);
  const local = `<rect style="fill:url(#a);clip-path:url( '#b' )" xml:space="preserve"/>`;
  assert.equal(shapeOf(local).inner, local);
});

test('comments are removed, and the first title', () => {
  assert.equal(shapeOf('<!-- <script> onload="x" -->\n<rect/>\n<!---->').inner, '<rect/>');
  assert.equal(shapeOf('<TITLE>a</Title><title>b</title>').inner, '<title>b</title>');
  assert.equal(shapeOf('<text fill="red"> onx=1 </text>').inner, '<text fill="red"> onx=1 </text>');
});

test('a long damaged file is read in one pass', () => {
  const started = performance.now();
  assert.throws(() => parseShape('b', '<svg'.repeat(200000)), { message: 'b.svg: no <svg> element' });
  assert.throws(() => shapeOf('<title>'.repeat(100000)), { message: 'b.svg: not allowed in a shape: <title> in <title>' });
  assert.equal(performance.now() - started < 2000, true);
});

test('every shape of the toolkit is accepted, its inside unchanged', async () => {
  const folder = new URL('../../toolkit/shapes/', import.meta.url);
  const names = (await readdir(folder)).filter((name) => name.endsWith('.svg'));
  assert.equal(names.length, 15);
  for (const name of names) {
    const source = await readFile(new URL(name, folder), 'utf8');
    let inner = source.slice(source.indexOf('>', source.indexOf('<svg')) + 1, source.lastIndexOf('</svg>'));
    const title = inner.indexOf('<title>');
    if (title >= 0) inner = inner.slice(0, title) + inner.slice(inner.indexOf('</title>') + '</title>'.length);
    assert.equal(parseShape(name.slice(0, -4), source).inner, inner.trim(), name);
  }
});

test('a shape using xlink:href declares the prefix in the saved picture, the others do not', () => {
  const node = { id: 'n1', shape: 's', x: 0, y: 0, w: 10, h: 10, color: 'default' } as DiagramNode;
  const declaration = '<svg xmlns:xlink="http://www.w3.org/1999/xlink" x="0"';
  assert.ok(renderNode(node, shapeOf('<use xlink:href="#a"/>')).includes(declaration));
  assert.ok(!renderNode(node, shapeOf('<rect/>')).includes('xmlns:xlink'));
});

// DT-72: written in UTF-8, the first half of a pair alone would be U+FFFD
test('a text cut by a limit of a diagram keeps whole characters', () => {
  assert.equal(normalize({ id: 'a', title: `${'x'.repeat(119)}\u{1F600}` }, null, TODAY).title, 'x'.repeat(119));
});

const nodesOf = (...nodes: object[]) => normalize({ id: 'a', nodes: nodes.map((node) => ({ shape: 'box', ...node })) }, null, TODAY);

test('a color that is a name every object has, or an array, is the default color, and the image is drawn (DT-51)', () => {
  for (const color of ['constructor', 'toString', '__proto__', 'hasOwnProperty', ['blue']]) {
    const cleaned = nodesOf({ color });
    assert.equal(cleaned.nodes[0]!.color, 'default');
    assert.match(renderSvg(cleaned, shapes), /<g class="dz-default">/);
  }
});

test('each of the seven colors is kept (DT-51, CR-19)', () => {
  const colors = Object.keys(COLORS);
  assert.equal(colors.length, 7);
  assert.deepEqual(nodesOf(...colors.map((color) => ({ color }))).nodes.map((node) => node.color), ['default', 'blue', 'green', 'orange', 'red', 'purple', 'gray']);
});

test('an array of one id or one date counts as a missing value (DT-51)', () => {
  assert.deepEqual(nodesOf({ id: ['n5'] }, { id: 'n6' }, { id: ['n6'] }).nodes.map((node) => node.id), ['n1', 'n6', 'n3']);
  const links = [{ id: ['l5'] }, { id: 'l6' }, { id: ['l6'] }].map((link) => ({ from: 'n1', to: 'n2', ...link }));
  assert.deepEqual(normalize({ id: 'a', nodes: [{ shape: 'box' }, { shape: 'box' }], links }, null, TODAY).links.map((link) => link.id), ['l1', 'l6', 'l3']);
  assert.equal(normalize({ id: 'a', updated: ['2026-01-02'] }, null, TODAY).updated, '2026-12-18');
  assert.equal(normalize({ id: 'a', updated: '2026-01-02' }, null, TODAY).updated, '2026-01-02');
});

test('a new diagram is 1280 by 800', () => {
  assert.deepEqual(NEW_DIAGRAM_SIZE, { width: 1280, height: 800 });
});

test('a shape drawn by a click takes its viewBox on the grid, with room for a label below it', () => {
  assert.deepEqual(sizeOfShape({ viewBox: '0 0 63 65', text: 'inside' }), [64, 64]);
  assert.deepEqual(sizeOfShape({ viewBox: '0,0,160,80', text: 'below' }), [160, 112]);
  assert.deepEqual(sizeOfShape({ viewBox: '0 0 160 80', text: 'top' }), [160, 80]);
});
