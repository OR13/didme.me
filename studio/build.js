import { build } from 'esbuild';
import { mkdirSync, readFileSync as read, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const worker = (
  await build({
    entryPoints: ['auraspeak/model.worker.js'],
    format: 'iife',
    define: { 'import.meta.url': 'self.location.href' },
    bundle: true,
    minify: true,
    write: false,
    target: 'es2022',
    plugins: [
      {
        name: 'inline-wasm-glue',
        setup(ctx) {
          ctx.onLoad(
            { filter: /ort-wasm-simd-threaded\.asyncify\.mjs$/ },
            ({ path }) => ({ contents: read(path, 'utf8'), loader: 'text' })
          );
        }
      }
    ]
  })
).outputFiles[0].text;
const bundle = async (entry) =>
  (
    await build({
      entryPoints: [entry],
      define: { __AURA_WORKER__: JSON.stringify(worker) },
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
  .replace(
    'MONOSCOPEPNG',
    read('indian-head-test-pattern.png').toString('base64')
  )
  .replace('CHAKRAFONT', font('chakra-petch', 700))
  .replace('PLEXFONT', font('ibm-plex-mono', 400));
const code = await bundle('auraspeak/demo.js');
const homepage = read('index.html', 'utf8').replace('/*STYLE*/', () => css);
const html = homepage.replace('/*BUNDLE*/', () => code.replaceAll('</script', '<\\/script'));
const auraNotices = [
  'Auraspeak · OR13/or13.io c46d05a',
  read('auraspeak/apache-2.0.txt', 'utf8'),
  'fflate',
  read('node_modules/fflate/LICENSE', 'utf8')
].join('\n');
const license = [
  '@zxing/library',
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
    auraNotices +
    '\n-->'
);

// Keep the hosted response small enough for clients that read all preview HTML.
// The separate studio.html file remains self-contained for offline use.
const revision = createHash('sha256').update(code).digest('hex').slice(0, 16);
writeFileSync('../public/studio-home.js', code);
writeFileSync(
  '../public/home.html',
  homepage
    .replace("script-src 'unsafe-inline'", "script-src 'self'")
    .replace(
      /<script>\s*\/\*BUNDLE\*\/\s*<\/script>/,
      '<script src="/studio-home.js?v=' + revision + '" referrerpolicy="no-referrer"></script>'
    ) +
    '\n<!-- Third party notices for bundled dependencies\n' +
    license +
    auraNotices +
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
<style>body{margin:0;min-height:100dvh;background:#090909;display:grid;place-items:center}
canvas{width:min(100vw,100dvh);cursor:grab;touch-action:none}canvas:active{cursor:grabbing}button{font:13px monospace;position:fixed;bottom:14px;right:14px;color:#eee;background:#101010;border:1px solid #555;padding:8px;cursor:pointer;display:grid}</style>
<canvas id="cat" role="img" tabindex="0" aria-label="A lucky cat waves one paw and holds a silver fortune coin. Drag or use arrows to turn and tilt. Shift with horizontal drag or left and right arrows rolls the cat. Twist with two fingers to roll. Home faces forward."></canvas>
<button id="pause" aria-label="Pause motion"></button>
<script>${art}
lucky(document.getElementById('cat'), document.getElementById('pause'))
</script></html>`
);

const runtimeNotices = [
  'node_modules/@scure/bip39/LICENSE',
  ...['asn1js', 'pvutils', 'pvtsutils'].map(
    (pkg) => 'node_modules/' + pkg + '/LICENSE'
  ),
  'node_modules/tslib/LICENSE.txt',
  'auraspeak/onnxruntime.txt',
  'auraspeak/onnxruntime-third-party.txt',
  ...['transformers', 'tokenizers', 'jinja'].map(
    (pkg) => 'node_modules/@huggingface/' + pkg + '/LICENSE'
  )
]
  .map((path) => read(path, 'utf8'))
  .join('\n')
  .replaceAll('-->', '-- >');
const vault = await bundle('vault.js');
const header = html
  .slice(html.indexOf('<header>'), html.indexOf('</header>') + 9)
  .replace(
    /<nav[\s\S]*?<\/nav>/,
    '<button id="menu" aria-controls="rail" aria-expanded="false" aria-label="Navigation">☰</button><b class="breadcrumb">Vault</b><span class="local"><svg aria-hidden="true"><use href="#lock"/></svg>This browser</span>'
  );
const vaultCSS = css + read('vault.css', 'utf8');
const symbols = html.slice(html.indexOf('<svg'), html.indexOf('</svg>') + 6);
writeFileSync(
  '../public/vault.html',
  read('vault.html', 'utf8')
    .replace('<!--HEADER-->', () => header)
    .replace('<!--SYMBOLS-->', () => symbols)
    .replace('/*STYLE*/', () => vaultCSS)
    .replace('/*BUNDLE*/', () => vault.replaceAll('</script', '<\\/script')) +
    '\n<!-- Third party notices\n' +
    license +
    runtimeNotices +
    auraNotices +
    '\n-->'
);

const specStyle = read('spec.css', 'utf8')
  .replace('CHAKRAFONT', font('chakra-petch', 700))
  .replace('PLEXFONT', font('ibm-plex-mono', 400));
for (const page of ['method', 'stego'])
  writeFileSync(
    '../public/' + page + '.html',
    read(page + '.html', 'utf8').replace('/*SPEC_STYLE*/', () => specStyle)
  );

const vectorDir = '../public/stego-v1';
mkdirSync(vectorDir, { recursive: true });
const vectors = JSON.parse(read('demos.json', 'utf8'))
  .images.slice(0, 2)
  .map((fixture) => {
    const carrier = fixture.file.replace(/\.p7b$/, '.jpg');
    const image = Buffer.from(fixture.src.split(',')[1], 'base64');
    const payload = Buffer.from(fixture.body, 'base64');
    writeFileSync(vectorDir + '/' + carrier, image);
    writeFileSync(vectorDir + '/' + fixture.file, payload);
    const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
    return {
      carrier,
      carrierSha256: sha256(image),
      passphrase: fixture.secret,
      label: 4,
      payload: fixture.file,
      bytes: payload.length,
      payloadSha256: sha256(payload)
    };
  });
writeFileSync(
  vectorDir + '/vectors.json',
  JSON.stringify({ version: 1, vectors }, null, 2) + '\n'
);

writeFileSync(
  '../public/method-v1.js',
  (await bundle('method.js')) +
    '\n/* JSON-LD processor license\n' +
    read('node_modules/jsonld/LICENSE', 'utf8').replaceAll('*/', '* /') +
    '\n*/\n'
);
