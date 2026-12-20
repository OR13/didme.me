import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const fromStudio = (path) => new URL(path, import.meta.url);
const font = readFileSync(
  fromStudio(
    'node_modules/@fontsource/chakra-petch/files/chakra-petch-latin-700-normal.woff2'
  )
).toString('base64');
const homepage = readFileSync(fromStudio('index.html'), 'utf8');
const brand = homepage.match(/<div class="brand">[\s\S]*?<\/div>/)?.[0];
if (!brand) throw Error('Could not find the studio wordmark.');
const art = readFileSync(fromStudio('lucky.js'), 'utf8').replace(
  'export function lucky',
  'function lucky'
);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce'
  });
  await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8">
    <style>
      @font-face { font-family: Chakra; src: url(data:font/woff2;base64,${font}); font-weight: 700; }
      :root { color-scheme: dark; --red: #ff3434; }
      * { box-sizing: border-box; }
      body { margin: 0; background: #0b0b0b; color: #f7f7f7; }
      main { position: relative; width: 1200px; height: 630px; overflow: hidden; padding: 60px 70px; }
      .brand { display: flex; align-items: center; font: 700 39px Chakra, sans-serif; letter-spacing: -.03em; }
      .brand svg { width: 49px; height: 39px; margin-right: 13px; }
      .brand span { color: var(--red); }
      h1 { position: relative; z-index: 1; width: 520px; font: 700 124px/.87 Chakra, sans-serif; letter-spacing: -.04em; margin: 52px 0 30px; }
      h1 em { color: var(--red); font-style: normal; }
      p { position: relative; z-index: 1; width: 505px; margin: 0; color: #d3d3d3; font: 29px/1.3 system-ui, sans-serif; }
      canvas { position: absolute; width: 620px; height: 620px; right: 25px; bottom: 0; }
    </style>
    <main>${brand}<h1>Meme<br><em>stego.</em></h1>
      <p>Hide and reveal messages<br>in images or Auraspeak text.</p>
      <canvas id="cat"></canvas>
    </main></html>`);
  await page.addScriptTag({
    content: art + '\nlucky(document.getElementById("cat"));'
  });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: fileURLToPath(fromStudio('../public/social-card.png'))
  });
} finally {
  await browser.close();
}
