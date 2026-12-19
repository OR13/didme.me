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
const html = read('index.html', 'utf8').replace('/*BUNDLE*/', () =>
  code.replaceAll('</script', '<\\/script')
);
const license = [
  '@zxing/library',
  '@noble/post-quantum',
  '@noble/hashes',
  '@noble/curves'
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
