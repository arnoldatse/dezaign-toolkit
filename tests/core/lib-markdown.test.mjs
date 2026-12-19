// Characterization of toolkit/lib/core/markdown.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, slugOf, relativePath, embedSyntax, EMBED } from '../../toolkit/lib/core/markdown.js';

test('slugOf makes ids from titles', () => {
  assert.equal(slugOf('Été à Paris!'), 'ete-a-paris');
  assert.equal(slugOf('!!!'), 'section');
});

test('renders headings, emphasis, code and lists', () => {
  const { html, headings } = renderMarkdown('# Title\n\nSome **bold** and *it* and `code`.\n\n- one\n- two\n');
  assert.match(html, /<h1[^>]*>Title<\/h1>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>it<\/em>/);
  assert.match(html, /<code>code<\/code>/);
  assert.match(html, /<ul>[\s\S]*<li>one<\/li>/);
  assert.deepEqual(headings.map((h) => [h.level, h.text, h.id]), [[1, 'Title', 'title']]);
});

test('raw HTML is shown as text and dangerous urls are neutralized', () => {
  const { html } = renderMarkdown('<script>alert(1)</script>\n\n[x](javascript:alert(1))');
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /href="#"/);
});

test('embeds are collected', () => {
  const { embeds } = renderMarkdown('![Diagram: Overview](../d.svg "dezaign:diagram/overview")');
  assert.deepEqual(embeds, [{ kind: 'diagram', id: 'overview', query: '', alt: 'Diagram: Overview' }]);
  assert.match('dezaign:page/client/web/home?state=empty', EMBED);
});

test('relativePath goes up from the document folder', () => {
  assert.equal(relativePath('documents', 'ui/pages/home/index.html'), '../ui/pages/home/index.html');
  assert.equal(relativePath('ui', 'ui/a.html'), 'a.html');
  assert.equal(relativePath('', 'a.html'), 'a.html');
});

test('embedSyntax writes the Markdown line that embeds a canvas', () => {
  const line = embedSyntax('diagram', 'overview', 'Overview', 'documents');
  assert.match(line, /dezaign:diagram\/overview/);
  assert.match(line, /^!\[/);
});
