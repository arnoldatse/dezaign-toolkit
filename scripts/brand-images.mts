// The toolkit's icon in PNG (docs/brand/logo-512.png, logo-256.png) and the repository's social preview
// (docs/brand/social-preview.png, 1280 x 640: GitHub, Settings, Social preview), drawn from docs/brand/logo.svg.
//   node scripts/brand-images.mts
// Needs Chrome or Edge (or DESIGN_BROWSER). Not part of the npm package.
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const BRAND = join(ROOT, 'docs', 'brand');
const logo = await readFile(join(BRAND, 'logo.svg'), 'utf8');

async function launch() {
  if (process.env.DESIGN_BROWSER) return chromium.launch({ executablePath: process.env.DESIGN_BROWSER });
  for (const channel of ['chrome', 'msedge']) {
    const browser = await chromium.launch({ channel }).catch(() => null);
    if (browser) return browser;
  }
  throw new Error('No Chrome or Edge found: set DESIGN_BROWSER');
}

const browser = await launch();
try {
  for (const size of [512, 256]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${logo}`);
    await page.screenshot({ path: join(BRAND, `logo-${size}.png`), omitBackground: true });
    await page.close();
  }
  const page = await browser.newPage({ viewport: { width: 1280, height: 640 } });
  await page.setContent(`<style>
    html,body{margin:0;width:1280px;height:640px;background:#13141c;font-family:'Segoe UI',system-ui,sans-serif;color:#fff}
    main{display:flex;gap:56px;align-items:center;height:100%;padding:0 110px;box-sizing:border-box;
      background:radial-gradient(circle at 18% 30%,rgba(124,92,255,.35),transparent 55%),radial-gradient(#ffffff14 1px,transparent 1px) 0 0/24px 24px}
    svg{width:240px;height:240px;flex:none;filter:drop-shadow(0 18px 40px rgba(124,92,255,.45))}
    h1{margin:0;font-size:76px;letter-spacing:-1.5px;font-weight:700}
    p{margin:18px 0 0;font-size:30px;line-height:1.35;color:#c9c6e0;max-width:760px}
    code{display:inline-block;margin-top:30px;padding:10px 18px;border-radius:12px;background:#ffffff12;font:26px Consolas,monospace;color:#b8a8ff}
  </style><main>${logo}<div><h1>Dezaign Toolkit</h1><p>Design the whole project in its repository, from the features and the architecture to the UI, with any coding agent.</p><code>npx dezaign-toolkit init</code></div></main>`);
  await page.screenshot({ path: join(BRAND, 'social-preview.png') });
  await page.close();
  console.log('docs/brand/logo-512.png, logo-256.png, social-preview.png');
} finally {
  await browser.close();
}
