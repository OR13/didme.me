import { build } from 'esbuild';
import { readFileSync as read, writeFileSync } from 'node:fs';
const code = (
  await build({
    entryPoints: ['ui.js'],
    bundle: true,
    format: 'iife',
    minify: true,
    write: false,
    target: 'es2022'
  })
).outputFiles[0].text;
const font = (name, weight) =>
  read(
    'node_modules/@fontsource/' +
      name +
      '/files/' +
      name +
      '-latin-' +
      weight +
      '-normal.woff2'
  ).toString('base64');
const css = read('style.css', 'utf8')
  .replace('GLASSPNG', read('glass.png').toString('base64'))
  .replace('CHAKRAFONT', font('chakra-petch', 700))
  .replace('PLEXFONT', font('ibm-plex-mono', 400));
const html = read('index.html', 'utf8')
  .replace('/*STYLE*/', () => css)
  .replace('/*BUNDLE*/', () => code.replaceAll('</script', '<\\/script'));
const license = [
  '@zxing/library',
  '@noble/post-quantum',
  '@noble/hashes',
  '@noble/curves',
  '@fontsource/chakra-petch',
  '@fontsource/ibm-plex-mono'
]
  .map((pkg) => pkg + '\n' + read('node_modules/' + pkg + '/LICENSE', 'utf8'))
  .join('\n');
writeFileSync(
  '../public/studio.html',
  html +
    '\n<!-- Third party notices for bundled dependencies\n' +
    license +
    '\n-->'
);

// Portable art-only entry point for an iframe or offline preview.
const art = read('lucky.js', 'utf8').replace(
  'export function lucky',
  'function lucky'
);
writeFileSync(
  '../public/lucky-cat.html',
  `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Fortune · did:me.me</title>
<style>body{margin:0;min-height:100dvh;background:#040606;display:grid;place-items:center}
canvas{width:min(100vw,100dvh);cursor:crosshair}button{font:13px monospace;position:fixed;bottom:14px;right:14px;color:#a9dfd9;background:#030707;border:1px solid #405052;padding:12px;cursor:pointer}</style>
<canvas id="cat" role="img" aria-label="A lucky cat waves one paw and holds a gold fortune coin"></canvas>
<button id="pause">Pause motion</button>
<script>${art}
lucky(document.getElementById('cat'), document.getElementById('pause'))
</script></html>`
);
