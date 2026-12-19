// Original procedural covers. The artwork is independent of the message and key.
const palettes = [
  [
    '#18315c',
    '#ab7197',
    '#ffb470',
    '#ffe9ac',
    '#a6687b',
    '#764e70',
    '#47385c',
    '#262946',
    '#192338'
  ],
  [
    '#276d85',
    '#90c8b8',
    '#f3e5b3',
    '#fff4cd',
    '#86a8a0',
    '#538682',
    '#36656c',
    '#204652',
    '#17303d'
  ],
  [
    '#161e44',
    '#394f91',
    '#bc98d2',
    '#feefda',
    '#736da4',
    '#53518d',
    '#393964',
    '#28294e',
    '#161d37'
  ]
];
export function landscape(theme) {
  const c = document.createElement('canvas');
  c.width = c.height = 896;
  const g = c.getContext('2d'),
    p = palettes[theme];
  const rand = Math.random,
    range = (a, b) => a + rand() * (b - a);
  function gradient(y, end, colors) {
    const grad = g.createLinearGradient(0, y, 0, end);
    colors.forEach((color, i) =>
      grad.addColorStop(i / (colors.length - 1), color)
    );
    return grad;
  }
  function disk(x, y, r, color) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, 2 * Math.PI);
    g.fill();
  }
  function shape(points, color) {
    g.fillStyle = color;
    g.beginPath();
    for (const [x, y] of points) g.lineTo(x, y);
    g.closePath();
    g.fill();
  }
  const sx = range(230, 666),
    sy = range(200, 315),
    radius = range(74, 122);
  g.fillStyle = gradient(0, 505, p.slice(0, 3));
  g.fillRect(0, 0, 896, 896);
  for (let i = 0; i < (theme === 2 ? 650 : 90); i++)
    disk(rand() * 896, rand() * 360, rand() ** 4 * 1.7 + 0.4, p[3] + 'ab');
  const halo = g.createRadialGradient(
    sx,
    sy,
    radius * 0.9,
    sx,
    sy,
    radius * 2.8
  );
  halo.addColorStop(0, p[3] + '55');
  halo.addColorStop(1, p[3] + '00');
  disk(sx, sy, radius * 2.8, halo);
  disk(sx, sy, radius, p[3]);
  for (let i = 0; i < 23; i++) {
    const x = range(-60, 910),
      y = range(135, 408);
    for (let j = 0; j < 10; j++) {
      g.fillStyle = p[3] + '1c';
      g.fillRect(
        x + range(-95, 70),
        y + range(-6, 6),
        range(40, 155),
        range(1, 4)
      );
    }
  }
  function ridge(y, scale, tilt) {
    const heights = new Float32Array(1025);
    heights[0] = y + tilt;
    heights[1024] = y - tilt;
    function split(l, r, amp) {
      if (r - l <= 1) return;
      const m = (l + r) / 2;
      heights[m] = (heights[l] + heights[r]) / 2 + range(-amp, amp);
      split(l, m, amp * 0.58);
      split(m, r, amp * 0.58);
    }
    split(0, 1024, scale);
    return heights;
  }
  function tree(x, y, h, color) {
    g.fillStyle = color;
    g.fillRect(x - h * 0.013, y - h, h * 0.026, h + 1);
    for (let i = 0; i < 10; i++) {
      const dy = y - h * (1 - i * 0.087),
        w = h * (0.04 + 0.013 * i);
      shape(
        [
          [x, dy],
          [x - w * range(0.7, 1.15), dy + h * 0.18],
          [x, dy + h * 0.15],
          [x + w * range(0.7, 1.15), dy + h * 0.18]
        ],
        color
      );
    }
  }
  const shore = 594;
  for (let i = 0; i < 4; i++) {
    const line = ridge(
      365 + i * 69,
      72 - i * 11,
      (i % 2 ? 1 : -1) * range(42, 104)
    );
    for (let x = 0; x < 896; x++)
      line[x] = Math.min(shore, line[x] + Math.sin((x / 896) * Math.PI) * 55);
    shape(
      [
        [0, shore],
        ...Array.from({ length: 896 }, (_, x) => [x, line[x]]),
        [896, shore]
      ],
      p[i + 4]
    );
    if (i > 1)
      for (let x = 0; x < 896; x += 2)
        tree(x, line[x], range(4, 10 + i * 6), p[i + 4]);
  }
  const lake = gradient(shore, 896, [p[2], p[5], p[7]]);
  g.fillStyle = lake;
  g.fillRect(0, shore, 896, 896 - shore);
  for (let i = 0; i < 5500; i++) {
    const y = range(shore, 896),
      depth = (y - shore) / 302;
    const x = rand() * 896;
    g.fillStyle = (rand() < 0.45 ? p[3] : p[7]) + '35';
    g.fillRect(x, y, range(1, 25) * (depth + 0.4), range(0.5, 2));
    if (i < 800) {
      g.fillStyle = p[3] + '72';
      g.fillRect(
        sx + (rand() - rand()) * (50 + depth * 114),
        y,
        range(2, 32),
        range(0.6, 2)
      );
    }
  }
  for (const side of [0, 1]) {
    const width = range(245, 445);
    const heights = ridge(770, 30, -30);
    for (let x = 0; x < width; x++) {
      const y = heights[x] + (x / width) ** 1.4 * 205,
        px = side ? 895 - x : x;
      g.fillStyle = p[8];
      g.fillRect(px, y, 1, 896 - y);
      if (x % 9 === 0) tree(px, y, range(36, 310) * (1 - x / width) + 16, p[8]);
    }
  }
  const img = g.getImageData(0, 0, 896, 896);
  for (let i = 0; i < img.data.length; i += 4) {
    const grain = Math.round((rand() - rand()) * 19);
    for (let k = 0; k < 3; k++)
      img.data[i + k] = Math.max(10, Math.min(245, img.data[i + k] + grain));
  }
  g.putImageData(img, 0, 0);
  return c;
}
