// A small design that passes the check, as the files of the in-memory design (tests/app/check.test.mts): one page, one component,
// two languages, the journal, the spec page. A test spreads it and changes what it wants to break.
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

export const SECTIONS = '# Home\n\n## How the design builds it\n\n## Implementing it\n';
export const CONFIG = {
  name: 'Shop',
  owner: 'Ana',
  target: { frontend: 'web, plain HTML' },
  languages: ['en', 'fr'],
  defaultLanguage: 'en',
  pages: [{ id: 'home', title: 'Home', status: 'draft' }],
  components: [{ id: 'button', title: 'Button', status: 'draft' }],
};

/** The files of the valid design (paths relative to the design folder). */
export const validDesign = (config: object = CONFIG): Record<string, string> => ({
  'design.json': json(config),
  'ui/DECISIONS.md': '# Decisions\n',
  'ui/changes/_TEMPLATE.md': '# Change\n\n## What changed\n\n## Why\n',
  'ui/spec/index.html': '<h1>Spec</h1>\n',
  'ui/spec/screens.json': '[]\n',
  'ui/tokens/tokens.css': ':root {\n  --color-ink: #222222;\n  --space-1: 4px;\n}\n',
  'ui/styles/base.css': 'body { color: var(--color-ink); margin: var(--space-1); }\n',
  'ui/i18n/en.json': json({ 'home.title': 'Home' }),
  'ui/i18n/fr.json': json({ 'home.title': 'Accueil' }),
  'ui/pages/home/index.html': '<h1 data-i18n="home.title">Home</h1>\n',
  'ui/pages/home/page.md': SECTIONS,
  'ui/pages/home/screens.json': '[]\n',
  'ui/components/index.js': "import './button/button.js';\n",
  'ui/components/components.css': "@import url('/components/button/button.css');\n",
  'ui/components/button/button.js': 'export {};\n',
  'ui/components/button/button.css': '.button { color: var(--color-ink); }\n',
  'ui/components/button/button.md': SECTIONS,
  'ui/components/button/demo.html': '<button class="button">Go</button>\n',
  'ui/components/button/screens.json': '[]\n',
});
