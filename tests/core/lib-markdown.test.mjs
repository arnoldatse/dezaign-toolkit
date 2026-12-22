// Characterization of toolkit/lib/core/markdown.ts (behavior of 0.1.x, kept by the refactor): full literals observed from the code before it moved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, slugOf, relativePath, embedSyntax, EMBED, EMBED_FILES } from '../../dist/toolkit/lib/core/markdown.js';

const DOCUMENT = "# Title\n\nSome **bold**, __bold2__, *it*, _it2_, ~~gone~~ and `code <b>` here.  \nnext line of the paragraph\n\n## Title\n\n### Été à Paris! ###\n\n- one\n- two with `code`\n  continued\n- [ ] open task\n- [x] done task\n\n1. first\n2) second\n   - nested\n\n> quoted **text**\n> second line\n\n```js\nconst a = \"<tag>\";\n```\n\n~~~\nplain\n~~~\n\n---\n\n| Name | Qty | Total |\n| :--- | :---: | ---: |\n| a | 1 | 2 |\n| b | 3 |\n\n[site](https://example.com \"A title\") and [local](../a.html) and [bad](javascript:alert(1)) and ![img](pic.png \"t\") and ![alt](data:text/html,x)\n\n![Diagram: Overview](../d.svg \"dezaign:diagram/overview\")\n\n[Page: Home](../p.html \"dezaign:page/client/web/home?state=empty\")\n\n<script>alert(1)</script>\n\ntext right before a list\n- item right after";

test('slugOf makes ids from titles (accents dropped, punctuation dropped, "section" when nothing is left)', () => {
  assert.equal(slugOf('Été à Paris!'), 'ete-a-paris');
  assert.equal(slugOf('  Two   words '), 'two-words');
  assert.equal(slugOf('!!!'), 'section');
});

test('a whole document renders as in 0.1.x: headings (repeated ones numbered), lists, tasks, quote, code, rule, table, links, images, embeds, raw HTML as text', () => {
  const { html, headings, embeds } = renderMarkdown(DOCUMENT);
  assert.equal(html, "<h1 id=\"title\">Title</h1>\n<p>Some <strong>bold</strong>, <strong>bold2</strong>, <em>it</em>, <em>it2</em>, <del>gone</del> and <code>code &lt;b&gt;</code> here.<br> next line of the paragraph</p>\n<h2 id=\"title-1\">Title</h2>\n<h3 id=\"ete-a-paris\">Été à Paris!</h3>\n<ul class=\"tk-md-tasks\"><li>one</li><li>two with <code>code</code><p>continued</p></li><li><input type=\"checkbox\" disabled> open task</li><li><input type=\"checkbox\" disabled checked> done task</li></ul>\n<ol><li>first</li><li>second<ul><li>nested</li></ul></li></ol>\n<blockquote><p>quoted <strong>text</strong> second line</p></blockquote>\n<pre><code class=\"language-js\">const a = &quot;&lt;tag&gt;&quot;;</code></pre>\n<pre><code>plain</code></pre>\n<hr>\n<div class=\"tk-md-table\"><table><thead><tr><th>Name</th><th style=\"text-align:center\">Qty</th><th style=\"text-align:right\">Total</th></tr></thead><tbody><tr><td>a</td><td style=\"text-align:center\">1</td><td style=\"text-align:right\">2</td></tr><tr><td>b</td><td style=\"text-align:center\">3</td><td style=\"text-align:right\"></td></tr></tbody></table></div>\n<p><a href=\"https://example.com\" target=\"_blank\" rel=\"noopener\" title=\"A title\">site</a> and <a href=\"../a.html\">local</a> and <a href=\"#\">bad</a>) and <img src=\"pic.png\" alt=\"img\" title=\"t\"> and <img src=\"#\" alt=\"alt\"></p>\n<span class=\"tk-md-embed\" data-embed=\"diagram/overview\" data-alt=\"Diagram: Overview\" data-src=\"../d.svg\"></span>\n<span class=\"tk-md-embed\" data-embed=\"page/client/web/home?state=empty\" data-alt=\"Page: Home\" data-src=\"../p.html\"></span>\n<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>\n<p>text right before a list</p>\n<ul><li>item right after</li></ul>");
  assert.deepEqual(headings, [{"level":1,"text":"Title","id":"title"},{"level":2,"text":"Title","id":"title-1"},{"level":3,"text":"Été à Paris!","id":"ete-a-paris"}]);
  assert.deepEqual(embeds, [{"kind":"diagram","id":"overview","query":"","alt":"Diagram: Overview"},{"kind":"page","id":"client/web/home","query":"?state=empty","alt":"Page: Home"}]);
});

const SMALL = {"undefinedText":undefined,"fenceWithWords":"```js extra","empty":"","crlf":"a\r\nb\rc","unclosedFence":"```\ncode","hr":"***\n\n- - -\n___","paragraphThenQuote":"a\n> q","headingNoSpace":"#nospace","orderedNested":"1. a\n  more\n2. b","embedInList":"- ![D](x.svg \"dezaign:diagram/a/b\")","inlineEmbedInText":"see ![D](x.svg \"dezaign:diagram/a\") now","tableNoRows":"| a |\n| --- |","pageEmbed":"[P](x \"dezaign:page/home\")"};
const SMALL_OUT = {"fenceWithWords":{"html":"<p>```js extra</p>","headings":[],"embeds":[]},"empty":{"html":"","headings":[],"embeds":[]},"crlf":{"html":"<p>a b c</p>","headings":[],"embeds":[]},"undefinedText":{"html":"","headings":[],"embeds":[]},"unclosedFence":{"html":"<pre><code>code</code></pre>","headings":[],"embeds":[]},"hr":{"html":"<hr>\n<hr>\n<hr>","headings":[],"embeds":[]},"paragraphThenQuote":{"html":"<p>a</p>\n<blockquote><p>q</p></blockquote>","headings":[],"embeds":[]},"headingNoSpace":{"html":"<p>#nospace</p>","headings":[],"embeds":[]},"orderedNested":{"html":"<ol><li>a<p>more</p></li><li>b</li></ol>","headings":[],"embeds":[]},"embedInList":{"html":"<ul><li><span class=\"tk-md-embed\" data-embed=\"diagram/a/b\" data-alt=\"D\" data-src=\"x.svg\"></span></li></ul>","headings":[],"embeds":[{"kind":"diagram","id":"a/b","query":"","alt":"D"}]},"inlineEmbedInText":{"html":"<p>see <span class=\"tk-md-embed\" data-embed=\"diagram/a\" data-alt=\"D\" data-src=\"x.svg\"></span> now</p>","headings":[],"embeds":[{"kind":"diagram","id":"a","query":"","alt":"D"}]},"tableNoRows":{"html":"<div class=\"tk-md-table\"><table><thead><tr><th>a</th></tr></thead><tbody></tbody></table></div>","headings":[],"embeds":[]},"pageEmbed":{"html":"<span class=\"tk-md-embed\" data-embed=\"page/home\" data-alt=\"P\" data-src=\"x\"></span>","headings":[],"embeds":[{"kind":"page","id":"home","query":"","alt":"P"}]}};

test('small documents: empty, line ends, an unclosed fence, rules, a quote after a paragraph, embeds in a list or a text, a table without rows', () => {
  assert.deepEqual(Object.keys(SMALL).sort(), Object.keys(SMALL_OUT).sort());
  for (const [name, text] of Object.entries(SMALL)) assert.deepEqual(renderMarkdown(text), SMALL_OUT[name], name);
});

test('the embed pattern: kind, an id with folders, an optional query', () => {
  assert.deepEqual('dezaign:page/client/web/home?state=empty'.match(EMBED).slice(1), ['page', 'client/web/home', '?state=empty']);
  assert.equal(EMBED.test('dezaign:diagram/Overview'), false);
  assert.equal(EMBED.test('dezaign:other/a'), false);
  assert.equal(EMBED.test('dezaign:diagram/a b'), false);
});

test('relativePath goes up from the document folder', () => {
  assert.equal(relativePath('documents', 'ui/pages/home/index.html'), '../ui/pages/home/index.html');
  assert.equal(relativePath('documents/a/b', 'documents/a/c.svg'), '../c.svg');
  assert.equal(relativePath('ui', 'ui/a.html'), 'a.html');
  assert.equal(relativePath('', 'a.html'), 'a.html');
  assert.equal(relativePath('a', 'a'), '.');
});

test('the file of each kind of embed', () => {
  assert.deepEqual([EMBED_FILES.diagram('a/b'), EMBED_FILES.wireframe('m/w'), EMBED_FILES.page('home'), EMBED_FILES.page('client/web/home')], ["architecture/diagrams/a/b.svg","ui/wireframes/m/w.svg","ui/pages/home/index.html","ui/client/web/pages/home/index.html"]);
});

test('embedSyntax writes the Markdown line that embeds a canvas, a link for a page, brackets dropped from the label', () => {
  assert.equal(embedSyntax('diagram', 'overview', 'Overview', 'documents'), "![Diagram: Overview](../architecture/diagrams/overview.svg \"dezaign:diagram/overview\")");
  assert.equal(embedSyntax('wireframe', 'm/home', 'Home [v2]', 'documents/a'), "![Wireframe: Home v2](../../ui/wireframes/m/home.svg \"dezaign:wireframe/m/home\")");
  assert.equal(embedSyntax('page', 'client/web/home', 'Home', 'documents', '?state=empty'), "[Page: Home](../ui/client/web/pages/home/index.html \"dezaign:page/client/web/home?state=empty\")");
  assert.equal(embedSyntax('page', 'home', 'Home', 'documents'), "[Page: Home](../ui/pages/home/index.html \"dezaign:page/home\")");
});

test('the embed files table cannot be changed by an importer', () => {
  assert.equal(Object.isFrozen(EMBED_FILES), true);
});
