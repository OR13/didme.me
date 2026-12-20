import { seal, open } from './codec.js';
import { dimensions, raster, transform } from './pixels.js';
import { encode } from './trials.js';
export function unpack(canvas, secret) {
  const { width: w, height: h } = canvas;
  const pixels = canvas.getContext('2d').getImageData(0, 0, w, h);
  return open(secret, transform(pixels, 26));
}
export async function recoverImage(blob, secret) {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = raster(bitmap, ...dimensions(bitmap.width, bitmap.height));
    return { canvas, ...(await unpack(canvas, secret)) };
  } finally {
    bitmap.close();
  }
}
export async function embed(canvas, secret, type, data) {
  const { width: w, height: h } = canvas;
  const bits = await seal(secret, type, data, (w * h * 3) / 64);

  const ctx = canvas.getContext('2d'),
    pixels = ctx.getImageData(0, 0, w, h);
  transform(pixels, 26, bits);
  ctx.putImageData(pixels, 0, 0);
  const png = await encode(canvas, 'image/png');
  if (!png) throw Error('PNG export failed.');
  async function verified(blob, testKey = secret) {
    if (!blob) return false;
    const recovered = await recoverImage(blob, testKey).catch(() => null);
    return (
      recovered &&
      recovered.type === type &&
      recovered.data.length === data.length &&
      data.every((v, i) => v === recovered.data[i])
    );
  }
  return { png, verified };
}
