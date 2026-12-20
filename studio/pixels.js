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
const grids = [
  [
    [896, 896],
    [1024, 800],
    [1152, 704],
    [1280, 640]
  ],
  [
    [1280, 1280],
    [1440, 1120],
    [1568, 1024],
    [1792, 896]
  ]
];
export function dimensions(w, h, large) {
  const wide = Math.max(w, h),
    short = Math.min(w, h);
  // A received file carries the grid size in its pixel dimensions.
  if (large === undefined)
    large = grids[1].some(([x, y]) => wide === x && short === y);
  const ratio = wide / short;
  const index = ratio > 1.92 ? 3 : ratio > 1.46 ? 2 : ratio > 1.13 ? 1 : 0;
  const [x, y] = grids[large ? 1 : 0][index];
  return w >= h ? [x, y] : [y, x];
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
