// Characterization of toolkit/lib/core/markdown.ts (behavior of 0.1.x, kept by the refactor, except refused addresses: DT-39): full literals observed from the code before it moved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { embedLine, embedOf, renderMarkdown, slugOf, relativePath, embedSyntax, EMBED, EMBED_FILES, URL_SCHEMES, withoutClosingHashes } from '../../dist/toolkit/lib/core/markdown.js';

// Each `!` below: the test builds or reads that element just above, so it is there.

const DOCUMENT = "# Title\n\nSome **bold**, __bold2__, *it*, _it2_, ~~gone~~ and `code <b>` here.  \nnext line of the paragraph\n\n## Title\n\n### Été à Paris! ###\n\n- one\n- two with `code`\n  continued\n- [ ] open task\n- [x] done task\n\n1. first\n2) second\n   - nested\n\n> quoted **text**\n> second line\n\n```js\nconst a = \"<tag>\";\n```\n\n~~~\nplain\n~~~\n\n---\n\n| Name | Qty | Total |\n| :--- | :---: | ---: |\n| a | 1 | 2 |\n| b | 3 |\n\n[site](https://example.com \"A title\") and [local](../a.html) and [bad](javascript:alert(1)) and ![img](pic.png \"t\") and ![alt](data:text/html,x)\n\n![Diagram: Overview](../d.svg \"dezaign:diagram/overview\")\n\n[Page: Home](../p.html \"dezaign:page/client/web/home?state=empty\")\n\n<script>alert(1)</script>\n\ntext right before a list\n- item right after";

test('slugOf makes ids from titles (accents dropped, punctuation dropped, "section" when nothing is left)', () => {
  assert.equal(slugOf('Été à Paris!'), 'ete-a-paris');
  assert.equal(slugOf('  Two   words '), 'two-words');
  assert.equal(slugOf('!!!'), 'section');
});

test('a whole document renders as in 0.1.x, except refused addresses (DT-39): headings (repeated ones numbered), lists, tasks, quote, code, rule, table, links, images, embeds, raw HTML as text', () => {
  const { html, headings, embeds } = renderMarkdown(DOCUMENT);
  assert.equal(html, "<h1 id=\"title\">Title</h1>\n<p>Some <strong>bold</strong>, <strong>bold2</strong>, <em>it</em>, <em>it2</em>, <del>gone</del> and <code>code &lt;b&gt;</code> here.<br> next line of the paragraph</p>\n<h2 id=\"title-1\">Title</h2>\n<h3 id=\"ete-a-paris\">Été à Paris!</h3>\n<ul class=\"tk-md-tasks\"><li>one</li><li>two with <code>code</code><p>continued</p></li><li><input type=\"checkbox\" disabled> open task</li><li><input type=\"checkbox\" disabled checked> done task</li></ul>\n<ol><li>first</li><li>second<ul><li>nested</li></ul></li></ol>\n<blockquote><p>quoted <strong>text</strong> second line</p></blockquote>\n<pre><code class=\"language-js\">const a = &quot;&lt;tag&gt;&quot;;</code></pre>\n<pre><code>plain</code></pre>\n<hr>\n<div class=\"tk-md-table\"><table><thead><tr><th>Name</th><th style=\"text-align:center\">Qty</th><th style=\"text-align:right\">Total</th></tr></thead><tbody><tr><td>a</td><td style=\"text-align:center\">1</td><td style=\"text-align:right\">2</td></tr><tr><td>b</td><td style=\"text-align:center\">3</td><td style=\"text-align:right\"></td></tr></tbody></table></div>\n<p><a href=\"https://example.com\" target=\"_blank\" rel=\"noopener\" title=\"A title\">site</a> and <a href=\"../a.html\">local</a> and [bad](javascript:alert(1)) and <img src=\"pic.png\" alt=\"img\" title=\"t\"> and ![alt](data:text/html,x)</p>\n<span class=\"tk-md-embed\" data-embed=\"diagram/overview\" data-alt=\"Diagram: Overview\" data-src=\"../d.svg\"></span>\n<span class=\"tk-md-embed\" data-embed=\"page/client/web/home?state=empty\" data-alt=\"Page: Home\" data-src=\"../p.html\"></span>\n<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>\n<p>text right before a list</p>\n<ul><li>item right after</li></ul>");
  assert.deepEqual(headings, [{"level":1,"text":"Title","id":"title"},{"level":2,"text":"Title","id":"title-1"},{"level":3,"text":"Été à Paris!","id":"ete-a-paris"}]);
  assert.deepEqual(embeds, [{"kind":"diagram","id":"overview","query":"","alt":"Diagram: Overview"},{"kind":"page","id":"client/web/home","query":"?state=empty","alt":"Page: Home"}]);
});

const SMALL = {"undefinedText":undefined,"fenceWithWords":"```js extra","empty":"","crlf":"a\r\nb\rc","unclosedFence":"```\ncode","hr":"***\n\n- - -\n___","paragraphThenQuote":"a\n> q","headingNoSpace":"#nospace","orderedNested":"1. a\n  more\n2. b","embedInList":"- ![D](x.svg \"dezaign:diagram/a/b\")","inlineEmbedInText":"see ![D](x.svg \"dezaign:diagram/a\") now","tableNoRows":"| a |\n| --- |","pageEmbed":"[P](x \"dezaign:page/home\")"};
const SMALL_OUT = {"fenceWithWords":{"html":"<p>```js extra</p>","headings":[],"embeds":[]},"empty":{"html":"","headings":[],"embeds":[]},"crlf":{"html":"<p>a b c</p>","headings":[],"embeds":[]},"undefinedText":{"html":"","headings":[],"embeds":[]},"unclosedFence":{"html":"<pre><code>code</code></pre>","headings":[],"embeds":[]},"hr":{"html":"<hr>\n<hr>\n<hr>","headings":[],"embeds":[]},"paragraphThenQuote":{"html":"<p>a</p>\n<blockquote><p>q</p></blockquote>","headings":[],"embeds":[]},"headingNoSpace":{"html":"<p>#nospace</p>","headings":[],"embeds":[]},"orderedNested":{"html":"<ol><li>a<p>more</p></li><li>b</li></ol>","headings":[],"embeds":[]},"embedInList":{"html":"<ul><li><span class=\"tk-md-embed\" data-embed=\"diagram/a/b\" data-alt=\"D\" data-src=\"x.svg\"></span></li></ul>","headings":[],"embeds":[{"kind":"diagram","id":"a/b","query":"","alt":"D"}]},"inlineEmbedInText":{"html":"<p>see <span class=\"tk-md-embed\" data-embed=\"diagram/a\" data-alt=\"D\" data-src=\"x.svg\"></span> now</p>","headings":[],"embeds":[{"kind":"diagram","id":"a","query":"","alt":"D"}]},"tableNoRows":{"html":"<div class=\"tk-md-table\"><table><thead><tr><th>a</th></tr></thead><tbody></tbody></table></div>","headings":[],"embeds":[]},"pageEmbed":{"html":"<span class=\"tk-md-embed\" data-embed=\"page/home\" data-alt=\"P\" data-src=\"x\"></span>","headings":[],"embeds":[{"kind":"page","id":"home","query":"","alt":"P"}]}};

test('small documents: empty, line ends, an unclosed fence, rules, a quote after a paragraph, embeds in a list or a text, a table without rows', () => {
  assert.deepEqual(Object.keys(SMALL).sort(), Object.keys(SMALL_OUT).sort());
  for (const [name, text] of Object.entries(SMALL)) assert.deepEqual(renderMarkdown(text), SMALL_OUT[name as keyof typeof SMALL_OUT], name);
});

test('the embed pattern: kind, an id with folders, an optional query', () => {
  assert.deepEqual('dezaign:page/client/web/home?state=empty'.match(EMBED)!.slice(1), ['page', 'client/web/home', '?state=empty']);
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

// DT-39: a document may come from someone else
const html = (text: string) => renderMarkdown(text).html;

test('only web, mail, phone and relative addresses become links or images; any other stays as its Markdown text', () => {
  assert.deepEqual([URL_SCHEMES.length, Object.isFrozen(URL_SCHEMES)], [4, true]);
  for (const url of ['javascript:x', 'JavaScript:x', 'data:text/html,x', 'vbscript:x', 'file:///etc/passwd', 'vscode://x', 'ftp://x', 'web+x:y', 'ms-x:y', 'a.b:y', 'h2:y']) {
    assert.equal(html(`[a](${url})`), `<p>[a](${url})</p>`, url);
    assert.equal(html(`![a](${url})`), `<p>![a](${url})</p>`, url);
  }
  for (const scheme of URL_SCHEMES) {
    const external = scheme.startsWith('http') ? ' target="_blank" rel="noopener"' : '';
    assert.equal(html(`[a](${scheme}:x)`), `<p><a href="${scheme}:x"${external}>a</a></p>`);
    assert.equal(html(`![a](${scheme}:x)`), `<p><img src="${scheme}:x" alt="a"></p>`);
  }
  assert.equal(html('[a](HTTPS://h/x)'), '<p><a href="HTTPS://h/x" target="_blank" rel="noopener">a</a></p>');
  for (const url of ['../a.html', 'a/b:c', '#x', '?x', '//h/x']) {
    assert.equal(html(`[a](${url})`), `<p><a href="${url}">a</a></p>`);
    assert.equal(html(`![a](${url})`), `<p><img src="${url}" alt="a"></p>`);
  }
});

test('a control character in front of a scheme does not hide it', () => {
  const codes = [...Array(32).keys()].filter((code) => ![9, 10, 13].includes(code));
  assert.equal(codes.length, 29);
  for (const code of codes) {
    const url = `${String.fromCharCode(code)}javascript:x`;
    assert.equal(html(`[a](${url})`), '<p>[a](javascript:x)</p>', String(code));
    assert.equal(html(`![a](${url})`), '<p>![a](javascript:x)</p>', String(code));
  }
});

test('a refused address is written back as it was: no formatting inside it, its code spans and title kept', () => {
  assert.equal(html('[a](javascript:__a__) **b**'), '<p>[a](javascript:__a__) <strong>b</strong></p>');
  assert.equal(html('[a](javascript:`c` "t *u*")'), '<p>[a](javascript:<code>c</code> &quot;t *u*&quot;)</p>');
  assert.equal(html('[![i](p.png)](javascript:x)'), '<p>[<img src="p.png" alt="i">](javascript:x)</p>');
  assert.equal(html('[![i](data:x)](p.html)'), '<p><a href="p.html">![i](data:x)</a></p>');
});

// no quote of a tag made earlier may end an attribute: what follows would become attributes (onerror, onmouseover…)
const attributesOf = (rendered: string) => [...rendered.matchAll(/<[a-z0-9]+((?:\s+[a-z-]+(?:="[^"]*")?)*)\s*>/g)].flatMap((tag) => [...tag[1]!.matchAll(/\s+([a-z-]+)(?:="[^"]*")?/g)].map((found) => found[1]!));

test('a link or an image built over another one never adds an attribute', () => {
  const nested = [
    '![x[](y.png)](onerror=location=name//)',
    '[a](p "![x](onmouseover=location=name//)")',
    '[a](![x](onmouseover=location=name//))',
    '[![a](onmouseover=location=name//)](p "dezaign:page/home")',
    '![![a](onmouseover=location=name//)](p "dezaign:diagram/a")',
    '![a](p "dezaign:page/home?![x](onmouseover=location=name//)")',
    '[a](p "dezaign:page/home?![x](onmouseover=location=name//)")',
    '[a](![x](onmouseover=location=name//) "dezaign:page/home")',
    '[a](p "dezaign:page/home?a=`"><img src=x onerror=alert(1)>`")',
    '![a](![x](onmouseover=location=name//) "t")',
  ];
  for (const text of nested) {
    const rendered = html(text);
    assert.deepEqual(attributesOf(rendered).filter((name) => name.startsWith('on')), [], `${text} -> ${rendered}`);
    // every `<` starts a tag that reads to its end
    assert.equal(rendered.replace(/<\/?[a-z0-9]+(?:\s+[a-z-]+(?:="[^"]*")?)*\s*>/g, '').includes('<'), false, `${text} -> ${rendered}`);
  }
});

test('a code span stays text in an attribute: the source is what an attribute holds and what is checked', () => {
  assert.equal(html('![a `b`](`p`.png "t `u`")'), '<p><img src="`p`.png" alt="a `b`" title="t `u`"></p>');
  assert.equal(html('[a `b`](`p`.html "t `u`")'), '<p><a href="`p`.html" title="t `u`">a <code>b</code></a></p>');
  const embedded = renderMarkdown('[a `<b>`](x "dezaign:page/home")');
  assert.equal(embedded.html, '<span class="tk-md-embed" data-embed="page/home" data-alt="a `&lt;b&gt;`" data-src="x"></span>');
  assert.deepEqual(embedded.embeds, [{ kind: 'page', id: 'home', query: '', alt: 'a `&lt;b&gt;`' }]);
});

test('a query with code, a tag or a placeholder is no embed: an ordinary link or image, nothing kept of it', () => {
  for (const query of ['?`a`', '?a=`">`', '?![x](y)', '?a<b', '?a>b']) {
    for (const text of [`[a](p "dezaign:page/home${query}")`, `![a](p "dezaign:page/home${query}")`]) {
      const { html: rendered, embeds } = renderMarkdown(text);
      assert.deepEqual(embeds, [], text);
      assert.equal(rendered.includes('data-embed'), false, text);
      assert.equal(rendered.includes('\u0000'), false, text);
    }
  }
  const kept = "?state=a-b_c.d~e%20+,:;@/?#!$'()*é1";
  assert.deepEqual(renderMarkdown(`[a](p "dezaign:page/home${kept}")`).embeds, [{ kind: 'page', id: 'home', query: kept, alt: 'a' }]);
});

test('an address is not changed by the formatting of the line; the label of its link is formatted', () => {
  assert.equal(html('**see** [__a__](x__y__.html "_t_") and ![b](p__q__.png)'), '<p><strong>see</strong> <a href="x__y__.html" title="_t_"><strong>a</strong></a> and <img src="p__q__.png" alt="b"></p>');
});

test('two spaces at the end of a line break it, one does not', () => {
  assert.equal(html('a  \nb \nc'), '<p>a<br> b  c</p>');
});

test('a heading line: its closing # and the spaces around them go', () => {
  for (const [line, text] of [['# Title ##', 'Title'], ['# C#', 'C'], ['# #', ''], ['#\tTitle', 'Title'], ['# ##  #', '##'], ['#  a # b  ', 'a # b']]) assert.equal(renderMarkdown(line).headings[0]!.text, text, line);
  assert.deepEqual(renderMarkdown('# a\u2028b').headings, []);
  assert.deepEqual([withoutClosingHashes('a ## '), withoutClosingHashes('##'), withoutClosingHashes('')], ['a', '', '']);
});

test('a long run of spaces is read in one pass, in a heading and in a paragraph', () => {
  const spaces = ' '.repeat(50000);
  const started = performance.now();
  assert.equal(renderMarkdown(`# a${spaces}b`).headings[0]!.text, `a${spaces}b`);
  // longer: the old pattern of the line break is only quadratic
  const many = ' '.repeat(200000);
  assert.equal(html(`a${many}b`), `<p>a${many}b</p>`);
  assert.equal(performance.now() - started < 1000, true);
});

test('a quote written in a code span never ends an attribute, in any attribute of a link, an image or an embed', () => {
  assert.equal(html('![a `"`](`"`.png "t `"`")'), '<p><img src="`&quot;`.png" alt="a `&quot;`" title="t `&quot;`"></p>');
  assert.equal(html('[a](`"`.html "t `"`")'), '<p><a href="`&quot;`.html" title="t `&quot;`">a</a></p>');
  assert.equal(html('[a `"`](`"` "dezaign:page/home")'), '<span class="tk-md-embed" data-embed="page/home" data-alt="a `&quot;`" data-src="`&quot;`"></span>');
});

test('an image in the label of an embed stays its Markdown in the text of the embed', () => {
  const { html: rendered, embeds } = renderMarkdown('[![i](p.png)](q "dezaign:page/home")');
  assert.equal(rendered, '<span class="tk-md-embed" data-embed="page/home" data-alt="![i](p.png)" data-src="q"></span>');
  assert.deepEqual(embeds, [{ kind: 'page', id: 'home', query: '', alt: '![i](p.png)' }]);
});

const quotes = (levels: number, text: string) => `${'>'.repeat(levels)} ${text}`;
const quoted = (levels: number, html: string) => `${'<blockquote>'.repeat(levels)}${html}${'</blockquote>'.repeat(levels)}`;
// four spaces a level: the renderer takes up to four off the lines under an item
const list = (levels: number, text: string) => Array.from({ length: levels }, (_, level) => `${'    '.repeat(level)}- ${level === levels - 1 ? text : 'i'}`).join('\n');
const listed = (levels: number, html: string) => `${'<ul><li>i'.repeat(levels - 1)}<ul><li>${html}</li></ul>${'</li></ul>'.repeat(levels - 1)}`;

test('quotes are read 100 levels deep, what is deeper is shown as its text (DT-51)', () => {
  assert.equal(renderMarkdown(quotes(100, 'a')).html, quoted(100, '<p>a</p>'));
  assert.equal(renderMarkdown(quotes(101, 'a')).html, quoted(100, '<p>&gt; a</p>'));
});

test('lists have the same limit, counted together with quotes (DT-51)', () => {
  assert.equal(renderMarkdown(list(100, 'a')).html, listed(100, 'a'));
  assert.equal(renderMarkdown(list(101, 'a')).html, listed(100, 'i<p>- a</p>'));
  const mixed = list(51, 'a').split('\n').map((line) => `${'>'.repeat(50)} ${line}`).join('\n');
  assert.equal(renderMarkdown(mixed).html, quoted(50, listed(50, 'i<p>- a</p>')));
});

test('very deep quotes are rendered instead of stopping the program (DT-51)', () => {
  assert.equal(renderMarkdown('>'.repeat(20000)).html, quoted(100, `<p>${'&gt;'.repeat(19900)}</p>`));
});

test('beyond the limit the lines are one paragraph, HTML stays escaped and a canvas is still found (DT-51)', () => {
  const deep = ['<b>', '', '![D](x.svg "dezaign:diagram/a")'].map((line) => quotes(100, line)).join('\n');
  const rendered = renderMarkdown(deep);
  assert.equal(rendered.html, quoted(100, '<p>&lt;b&gt; <span class="tk-md-embed" data-embed="diagram/a" data-alt="D" data-src="x.svg"></span></p>'));
  assert.deepEqual(rendered.embeds, [{ kind: 'diagram', id: 'a', query: '', alt: 'D' }]);
  assert.equal(renderMarkdown(quotes(101, '')).html, quoted(100, '<p>&gt; </p>'));
  assert.equal(renderMarkdown('>'.repeat(100)).html, quoted(100, ''));
});

test('very many canvases in a quote or under a list item are all found, in order (DT-51)', () => {
  const lines = (prefix: string) => Array.from({ length: 150000 }, (_, index) => `${prefix}![D](x.svg "dezaign:diagram/n${index}")`).join('\n');
  for (const text of [lines('> '), `- item\n${lines('  ')}`]) {
    const { embeds } = renderMarkdown(text);
    assert.equal(embeds.length, 150000);
    assert.deepEqual([embeds[0]!.id, embeds[1]!.id, embeds[149999]!.id], ['n0', 'n1', 'n149999']);
  }
});

test('the canvases under a list item come before those of its own line (DT-51)', () => {
  const rendered = renderMarkdown('- ![D](x.svg "dezaign:diagram/own")\n  ![D](x.svg "dezaign:diagram/under")');
  assert.deepEqual(rendered.embeds.map((embed) => embed.id), ['under', 'own']);
});

test('an embed of the HTML read back: its kind, its id with its folders, its query', () => {
  assert.deepEqual(embedOf('diagram/a'), { kind: 'diagram', id: 'a', query: '' });
  assert.deepEqual(embedOf('page/client/web/home?state=empty&x=a/b'), { kind: 'page', id: 'client/web/home', query: '?state=empty&x=a/b' });
  assert.deepEqual(embedOf('wireframe/w?'), { kind: 'wireframe', id: 'w', query: '' });
});

test('today: what follows a second \'?\' of an embed is lost (DT-190)', () => {
  assert.deepEqual(embedOf('page/home?a=1?b=2'), { kind: 'page', id: 'home', query: '?a=1' });
});

test('the Markdown line of an embed, the query kept for a page only', () => {
  const embed = { id: 'a/b', query: '?state=x', alt: 'Title' };
  assert.equal(embedLine({ ...embed, kind: 'page' }, '../p.html'), '[Title](../p.html "dezaign:page/a/b?state=x")');
  assert.equal(embedLine({ ...embed, kind: 'diagram' }, 'd.svg'), '![Title](d.svg "dezaign:diagram/a/b")');
  assert.equal(embedLine({ ...embed, kind: 'wireframe' }, 'w.svg'), '![Title](w.svg "dezaign:wireframe/a/b")');
});
