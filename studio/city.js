// Procedural city covers. Canvas coordinates stay independent of payload and keys.
export function city() {
  const c = document.createElement('canvas');
  c.width = c.height = 896;
  const g = c.getContext('2d'),
    rand = Math.random,
    r = (a, b) => a + (b - a) * rand();
  const rect = (x, y, w, h, color) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  const grad = (y, b, colors) => {
    const f = g.createLinearGradient(0, y, 0, b);
    colors.forEach((color, i) =>
      f.addColorStop(i / (colors.length - 1), color)
    );
    return f;
  };
  const line = (x, y, a, b, color, w = 1) => {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(a, b);
    g.stroke();
  };
  const white = '#ffffff',
    red = '#ff3030';
  rect(
    0,
    0,
    896,
    896,
    grad(0, 657, ['#141414', '#571717', '#df2222', '#ff5555'])
  );
  for (let i = 0; i < 450; i++)
    rect(rand() * 896, rand() * 350, 1.8, 1.8, '#ffffff90');
  const sunX = r(365, 531),
    sunY = r(245, 305);
  const halo = g.createRadialGradient(sunX, sunY, 130, sunX, sunY, 385);
  halo.addColorStop(0, '#ff28286b');
  halo.addColorStop(1, '#df222200');
  rect(0, 0, 896, 700, halo);
  g.save();
  g.beginPath();
  g.arc(sunX, sunY, 156, 0, Math.PI * 2);
  g.clip();
  const sun = grad(sunY - 155, sunY + 150, ['#ffffff', '#eeeeee', '#ff3434']);
  for (let i = 0; i < 315; i += 10)
    rect(0, sunY - 156 + i, 896, Math.min(11, 14 - i * 0.032), sun);
  g.restore();
  for (let i = 0; i < 145; i++)
    rect(rand() * 896, r(134, 440), r(12, 208), r(1, 3), '#ffffff24');
  const horizon = 640;
  function tower(x, y, w, b, depth) {
    const face = ['#912727', '#4a1c1c', '#343434', '#1c1c1c', '#101010'][depth];
    const lights = [red, white, '#d0d0d0', '#dd1616'];
    const neon = lights[Math.floor(rand() * 4)];
    const side = w * 0.25;
    rect(x, y, w, b - y, face);
    rect(x, y, side, b - y, '#07070745');
    rect(x + w - 2, y, 2, b - y, neon + '88');
    rect(x + w * 0.12, y - 9, w * 0.57, 9, face);
    if (rand() < 0.65) {
      const pole = x + w * 0.3;
      const top = y - r(20, 78);
      rect(pole, top, 2, y - top, face);
      rect(pole - 1, top, 4, 4, red);
      rect(pole - 5, y - 20, 10, 20, face);
    }
    const unit = 4 + depth * 1.8;
    for (let v = y + 8; v < b; v += unit * 1.4) {
      for (let u = x + side + 4; u < x + w - unit; u += unit) {
        if (rand() < 0.54)
          rect(
            u,
            v,
            unit * 0.56,
            unit * 0.6,
            lights[Math.floor(rand() * 4)] + (rand() < 0.15 ? 'cd' : '50')
          );
      }
      if (rand() < 0.135) rect(x + side, v, w - side, 2, neon);
    }
    if (depth > 2) {
      const h = r(48, 163);
      rect(x + 5, y + 15, 6, h, neon);
      rect(x + 15, y + 15, 1, h, neon);
      for (let j = 0; j < 6; j++) rect(x + w - 18, y + 10 + j * 6, 15, 2, neon);
    }
  }
  for (let d = 0; d < 4; d++) {
    for (let x = -30; x < 896;) {
      const w = r(20 + d * 12, 40 + d * 21);
      const edge = Math.abs(x + w / 2 - 448) / 448;
      const y = 415 + d * 49 - edge ** 1.55 * (178 + d * 93) + r(-48, 60);
      tower(x, y, w, horizon, d);
      x += w + r(-4, 8);
    }
  }
  // Harbor reflections
  for (let y = 640; y < 896; y++) {
    const jitter = r(-1, 1) * (3 + (y - 640) / 7);
    g.drawImage(
      c,
      0,
      Math.floor(639 - (y - 640) * 1.35),
      896,
      1,
      jitter,
      y,
      896,
      1
    );
  }
  rect(0, 640, 896, 256, grad(640, 896, ['#4f141482', '#121212ad']));
  for (let i = 0; i < 3800; i++) {
    const y = r(641, 896),
      x = r(0, 896);
    rect(
      x,
      y,
      r(2, 33),
      r(0.5, 2.5),
      Math.abs(x - sunX) < r(10, 96)
        ? '#ff252587'
        : rand() < 0.5
          ? '#eeeeee4a'
          : '#151515a8'
    );
  }
  for (let i = 0; i < 4; i++) {
    const x = rand() * 160,
      y = r(510, 595);
    line(x, y, 896, y - 32, '#101010', 4);
  }
  for (const flip of [false, true]) {
    g.save();
    if (flip) {
      g.translate(896, 0);
      g.scale(-1, 1);
    }
    tower(-22, r(20, 165), r(80, 122), 896, 4);
    tower(52, r(260, 495), r(58, 118), 896, 4);
    const x = flip ? 71 : 122,
      y = flip ? 150 : 355;
    const ink = flip ? white : red;
    rect(x - 4, y - 4, 52, 164, '#101010');
    g.strokeStyle = ink;
    g.lineWidth = 3;
    g.strokeRect(x, y, 44, 156);
    for (let i = 0; i < 8; i++) {
      const top = y + 10 + i * 18;
      rect(x + 7, top, 30, 4, ink);
      rect(x + 7 + Math.floor(rand() * 3) * 10, top, 4, 13, ink);
      rect(x + 7, top + 9, r(10, 30), 3, ink);
    }
    g.restore();
  }
  // Cables and foreground roof
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.moveTo(0, 24 + i * 29);
    g.quadraticCurveTo(385, 245 + i * 66, 896, -84 + i * 32);
    g.lineWidth = 2 + i;
    g.strokeStyle = '#101010';
    g.stroke();
  }
  rect(0, 848, 896, 48, '#0b0b0b');
  line(0, 848, 896, 848, white, 3);
  for (let x = 124; x < 850; x += 92) rect(x, 776, 6, 76, '#101010');
  for (const y of [776, 814]) rect(0, y, 896, 5, '#101010');
  for (let i = 0; i < 800; i++) {
    const x = rand() * 896,
      y = rand() * 896;
    line(x, y, x - 3, y + r(4, 22), '#dddddd30', 1);
  }
  const img = g.getImageData(0, 0, 896, 896);
  for (let j = 0; j < img.data.length; j += 4) {
    const noise = (rand() - rand()) * 16;
    for (let k = 0; k < 3; k++)
      img.data[j + k] = Math.max(9, Math.min(246, img.data[j + k] + noise));
  }
  g.putImageData(img, 0, 0);
  return c;
}
