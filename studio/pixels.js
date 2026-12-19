// Three low-frequency AC coefficients per 8x8 block in luminance.
// Quantize to one of two interleaved lattices. Repeat projection to
// compensate for clipping near black and white.
const basis = [
  [1, 1],
  [2, 0],
  [0, 2]
].map(([v, u]) =>
  Float64Array.from({ length: 64 }, (_, i) => {
    const f = (k, x) =>
      Math.cos(((2 * x + 1) * Math.PI * k) / 16) * (k ? 0.5 : Math.SQRT1_2 / 2);
    return f(v, i >> 3) * f(u, i % 8);
  })
);
export function dimensions(w, h) {
  if (w / h > 1.92) return [1280, 640];
  if (h / w > 1.92) return [640, 1280];
  if (w / h > 1.46) return [1152, 704];
  if (h / w > 1.46) return [704, 1152];
  if (w / h > 1.13) return [1024, 800];
  if (h / w > 1.13) return [800, 1024];
  return [896, 896];
}
export function raster(image, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, w, h);
  const scale = Math.max(w / image.width, h / image.height);
  ctx.drawImage(
    image,
    (w - image.width * scale) / 2,
    (h - image.height * scale) / 2,
    image.width * scale,
    image.height * scale
  );
  return canvas;
}
export function transform(image, step, input) {
  const { width: w, height: h, data: p } = image;
  const result = new Uint8Array((w * h * 3) / 64);
  const index = new Int32Array(64),
    goal = new Float64Array(3),
    d = new Float64Array(3);
  let pos = 0;
  for (let y = 0; y < h; y += 8)
    for (let x = 0; x < w; x += 8) {
      for (let i = 0; i < 64; i++)
        index[i] = 4 * ((y + (i >> 3)) * w + x + (i % 8));
      for (let round = 0; round < (input ? 3 : 1); round++) {
        d.fill(0);
        for (let i = 0; i < 64; i++) {
          const j = index[i],
            luma = 0.299 * p[j] + 0.587 * p[j + 1] + 0.114 * p[j + 2];
          for (let k = 0; k < 3; k++) d[k] += basis[k][i] * luma;
        }
        for (let k = 0; k < 3; k++) {
          if (!input) {
            result[pos + k] = Math.round(d[k] / step) & 1;
            continue;
          }
          const bit = input[pos + k];
          if (!round)
            goal[k] = (2 * Math.round((d[k] / step - bit) / 2) + bit) * step;
          d[k] = goal[k] - d[k];
        }
        if (input)
          for (let i = 0; i < 64; i++) {
            const j = index[i],
              off =
                d[0] * basis[0][i] + d[1] * basis[1][i] + d[2] * basis[2][i];
            for (let k = 0; k < 3; k++) p[j + k] += off;
          }
      }
      pos += 3;
    }
  return result;
}
