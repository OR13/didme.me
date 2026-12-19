import { lucky } from './lucky.js';
const cat = document.getElementById('lucky');
lucky(cat, document.getElementById('motion'));
// A single phosphor-noise tile inspired by OR13's StaticNoise.
const tile = document.createElement('canvas');
tile.width = tile.height = 256;
const ctx = tile.getContext('2d');
const pixels = ctx.createImageData(256, 256);
for (let i = 0; i < pixels.data.length; i += 4) {
  const intensity = Math.random() * 255;
  pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = intensity;
  pixels.data[i + 3] = 255;
}
ctx.putImageData(pixels, 0, 0);
document.documentElement.style.setProperty(
  '--snow',
  'url(' + tile.toDataURL() + ')'
);
document.getElementById('openLab').onclick = () =>
  document.getElementById('examples').click();
