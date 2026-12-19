// Solid maneki-neko. +y points down, +z faces the viewer.
export function lucky(canvas, toggle) {
  const ctx = canvas.getContext('2d');
  const S = (canvas.width = canvas.height = 880);
  const image = ctx.createImageData(S, S),
    buf = new Uint32Array(image.data.buffer);
  const depth = new Float32Array(buf.length);
  const { sin, cos, abs, max, min, PI, hypot } = Math;
  const parts = [];
  const shell = [255, 188, 55],
    cream = [255, 246, 210],
    soot = [41, 29, 29],
    scarlet = [230, 31, 25],
    gold = [255, 216, 95],
    jade = [29, 137, 113];
  const segments = 96;
  function surface(paint) {
    const part = { vertices: [], paint };
    parts.push(part);
    return part;
  }
  const cx = -32;
  // Sample an elliptical loft. Rows give height, center x and z, radii x and z.
  // Monotone cubic tangents round each shoulder without overshooting the profile.
  function loft(rows, paint) {
    const part = surface(paint);
    const tangents = rows.map((row, i) =>
      row.map((val, k) => {
        const a = rows[i - 1],
          b = rows[i + 1];
        if (!a || !b)
          return k >= 3
            ? (1.6 * ((b || a)[k] - val)) / ((b || a)[0] - row[0])
            : 0;
        const l = (val - a[k]) / (row[0] - a[0]),
          r = (b[k] - val) / (b[0] - row[0]);
        return l * r > 0 ? (2 * l * r) / (l + r) : 0;
      })
    );

    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i],
        dy = b[0] - a[0];
      const steps = Math.ceil(hypot(...b.map((v, k) => v - a[k])) / 6);
      for (let j = 0; j < steps + (i === rows.length - 1 ? 1 : 0); j++) {
        const t = j / steps,
          u = 1 - t,
          y = a[0] + dy * t;
        const v = [],
          s = [];
        for (let k = 1; k < 5; k++) {
          const m = tangents[i - 1][k],
            n = tangents[i][k];
          v[k] =
            a[k] +
            (b[k] - a[k]) * t * t * (3 - 2 * t) +
            dy * t * u * (m * u - n * t);
          s[k] =
            (6 * t * u * (b[k] - a[k])) / dy +
            m * u * (1 - 3 * t) +
            n * t * (3 * t - 2);
        }
        for (let h = 0; h <= segments; h++) {
          const theta = (h / segments - 0.5) * 2 * PI;
          const x = sin(theta),
            z = cos(theta);
          let X = v[1] + v[3] * x,
            Y = y,
            Z = v[2] + v[4] * z;

          let nx = x * v[4],
            nz = z * v[3],
            ny = -nx * (s[1] + x * s[3]) - nz * (s[2] + z * s[4]);
          if (!v[3] || !v[4]) ny = i === 1 ? -1 : 1;
          const len = hypot(nx, ny, nz) || 1;
          part.vertices.push({
            X,
            Y,
            Z,
            right: nx / len,
            down: ny / len,
            front: nz / len,
            u: X,
            v: Y
          });
        }
      }
    }
    return part;
  }
  function oval(x, y, z, w, h, d, paint) {
    const rows = [];
    for (let i = 0; i <= 18; i++) {
      const t = (i * PI) / 18;
      rows.push([y - h * cos(t), x, z, w * sin(t), d * sin(t)]);
    }
    return loft(rows, paint);
  }
  // Carve two tapered grooves in the front of each paw. Adjust the
  // surface normals with the same profile used to displace the mesh.
  function paw(rows, start, end, spacing, center) {
    const groove = (x, y) => abs(x - center(y)) - spacing;
    const part = loft(rows, (x, y) =>
      y > start && y < end && abs(groove(x, y)) < 1.8 ? soot : shell
    );
    for (const p of part.vertices) {
      const { X, Y, front } = p;
      if (front <= 0 || Y < start - 20 || Y > end + 10) continue;
      const d = groove(X, Y);
      const strength = min(1, (Y - start + 20) / 35, (end + 10 - Y) / 15);
      const cut = 9 * strength * Math.exp((-d * d) / 110);
      p.Z -= cut * front;
      p.right -= (Math.sign(X - center(Y)) * cut * d * front * front) / 55;
      const len = hypot(p.right, p.down, front);
      p.right /= len;
      p.down /= len;
      p.front /= len;
    }
    return part;
  }
  // Shallow red battery compartment under the feet.
  const base = [121, 21, 15];
  loft(
    [
      [354, cx, 12, 0, 0],
      [361, cx, 12, 216, 186],
      [374, cx, 12, 226, 195],
      [395, cx, 12, 225, 194],
      [400, cx, 12, 214, 185],
      [401, cx, 12, 0, 0]
    ],
    (x, y) => (y > 390 ? base : y < 378 ? gold : scarlet)
  );
  // Squat haunches, flattened base and paired front toes.
  loft(
    [
      [-19, cx, 0, 91, 84],
      [14, cx, 0, 161, 131],
      [52, cx, 7, 193, 148],
      [95, cx, 9, 204, 153],
      [162, cx, 3, 197, 163],
      [257, cx, -21, 221, 180],
      [330, cx, -21, 211, 163],
      [363, cx, -21, 189, 145],
      [368, cx, -21, 0, 0]
    ],
    shell
  );
  for (const side of [-1, 1]) {
    const foot = cx + side * 129;
    paw(
      [
        [260, foot, 89, 2, 5],
        [293, foot, 105, 65, 60],
        [332, foot, 124, 80, 84],
        [361, foot, 124, 79, 79],
        [372, foot, 124, 65, 61],
        [374, foot, 124, 0, 0]
      ],
      319,
      367,
      25,
      () => foot
    );
  }
  // The moving arm pivots around the centre of its rounded lower end.
  const pinY = 69,
    pinZ = 34;
  // Revolve the fixed shoulder around the pin axis, from the collar
  // toward the arm. Its outside face stays still through the whole wave.
  const seam = [177, 106, 24];
  const socket = loft(
    [
      [46, 0, 0, 0, 0],
      [80, 0, 0, 63, 63],
      [118, 0, 0, 74, 82],
      [149, 0, 0, 73, 80],
      [167, 0, 0, 70, 74],
      [172, 0, 0, 66, 66],
      [174, 0, 0, 0, 0]
    ],
    (x, y) => (y > 166 ? seam : shell)
  );
  for (const p of socket.vertices) {
    [p.X, p.Y, p.Z] = [p.Y, pinY - p.X, pinZ + p.Z];
    [p.right, p.down] = [p.down, -p.right];
  }
  const pawX = 259;
  const arm = paw(
    [
      [-256, pawX, 117, 0, 0],
      [-249, pawX, 117, 35, 34],
      [-224, pawX, 118, 59, 62],
      [-191, pawX, 122, 66, 75],
      [-152, pawX, 125, 64, 79],
      [-103, 256, 95, 58, 63],
      [-10, 235, 49, 62, 69],
      [49, 215, 35, 66, 76],
      [86, 201, 34, 66, 76],
      [118, 188, 34, 55, 60],
      [140, 181, 34, 31, 32],
      [147, 180, 34, 0, 0]
    ],
    -193,
    -135,
    20,
    () => pawX
  );
  // Flat inner face seats against the end of the socket.
  for (const p of arm.vertices) {
    if (p.Y < -114) continue;
    const delta = p.X - 168;
    const radius = hypot(delta, 8);
    p.X = 168 + (delta + radius) / 2;
    const scale = (1 + delta / radius) / 2;
    const length = hypot(p.right, p.down * scale, p.front * scale);
    p.right /= length;
    p.down *= scale / length;
    p.front *= scale / length;
  }
  // Low, outward-leaning ears. The inner bowl follows the curved rim
  // and disappears behind the cheek at the base.
  for (const side of [-1, 1]) {
    const ear = (y, x, z, w, d) => [y, cx + side * x, z, w, d];
    const inset = (x, y) => {
      const h = (y + 339) / 104;
      if (h <= 0 || h >= 1) return 0;
      const width = 48 * Math.pow(h, 0.62) * Math.pow(1 - h, 0.25);
      const u = (side * (x - cx) - 162 + 39 * h) / width;
      return Math.max(0, 1 - u * u) * 4 * h * (1 - h);
    };
    const part = loft(
      [
        ear(-359, 161, 18, 0, 0),
        ear(-355, 161, 18, 15, 12),
        ear(-339, 153, 19, 32, 26),
        ear(-306, 133, 25, 55, 42),
        ear(-265, 117, 28, 71, 53),
        ear(-218, 107, 27, 76, 55),
        ear(-175, 94, 16, 56, 36),
        ear(-148, 88, 12, 0, 0)
      ],
      (x, y) => (inset(x, y) > 0.035 ? scarlet : shell)
    );
    for (const p of part.vertices) {
      if (p.front <= 0) continue;
      const { X, Y } = p;
      p.Z -= 18 * inset(X, Y);
      p.right += 9 * p.front * (inset(X + 1, Y) - inset(X - 1, Y));
      p.down += 9 * p.front * (inset(X, Y + 1) - inset(X, Y - 1));
      const length = hypot(p.right, p.down, p.front);
      p.right /= length;
      p.down /= length;
      p.front /= length;
    }
  }
  // Two mirrored halves of a screen-printed face, in head coordinates.
  const stripe = [179, 76, 18],
    palette = [soot, scarlet, cream, stripe];
  const decal = document.createElement('canvas');
  decal.width = 440;
  decal.height = 360;
  const pen = decal.getContext('2d');
  pen.translate(220, 320);
  for (const side of [-1, 1]) {
    pen.save();
    pen.scale(side, 1);
    function mark(path, color = soot, width = 0) {
      pen.fillStyle = pen.strokeStyle =
        'rgb(' + (palette.indexOf(color) + 1) * 50 + ',0,0)';
      pen.lineWidth = width || 1;
      pen.lineCap = 'round';
      if (width) pen.stroke(new Path2D(path));
      else pen.fill(new Path2D(path));
    }
    mark('M0 -126 C95 -149 107 -36 0 -40 Z', cream);
    mark('M0 -96 Q29 -63 57 -98', soot, 6);
    mark('M0 -108 V-96', soot, 6);
    mark(
      'M36 -144 Q74 -208 129 -158 Q137 -152 144 -155 Q135 -140 120 -149 Q80 -178 36 -144'
    );
    mark('M56 -203 Q74 -224 105 -202 Q81 -208 56 -197', scarlet);
    mark(
      'M0 -314 L14 -314 Q12 -260 0 -239 Z M36 -310 L65 -306 Q58 -270 31 -251Z',
      stripe
    );
    mark(
      'M112 -125 C112 -140 156 -140 156 -125 C156 -110 112 -110 112 -125',
      scarlet
    );
    for (let k = -1; k <= 1; k++)
      mark(
        'M95 ' +
          (-85 + k * 11) +
          ' Q139 ' +
          (-88 + k * 20) +
          ' 176 ' +
          (-95 + k * 30),
        soot,
        4
      );
    pen.restore();
  }
  const colors = pen.getImageData(0, 0, 440, 360).data;

  const face = Array.from({ length: 440 * 360 }, (_, i) =>
    colors[i * 4 + 3] > 120
      ? palette[Math.round(colors[i * 4] / 50) - 1] || shell
      : shell
  );
  loft(
    [
      [-305, cx, 5, 0, 0],
      [-300, cx, 5, 67, 57],
      [-274, cx, 8, 139, 115],
      [-213, cx, 12, 183, 148],
      [-125, cx, 15, 207, 176],
      [-80, cx, 11, 200, 168],
      [-34, cx, 9, 167, 139],
      [-11, cx, 7, 120, 118],
      [6, cx, 5, 0, 0]
    ],
    (x, y) => face[Math.floor(y + 320) * 440 + Math.floor(x - cx + 220)]
  );
  loft(
    [
      [-131, cx, 187, 0, 0],
      [-126, cx, 191, 21, 10],
      [-117, cx, 194, 17, 12],
      [-105, cx, 190, 0, 0]
    ],
    scarlet
  );
  // Lacquered collar and a small slotted bell, above a jade bib.
  oval(cx, 76, 131, 147, 89, 46, (x, y) => {
    const dx = abs(x - cx);
    if (hypot(dx / 147, (y - 76) / 89) > 0.9) return gold;
    const r = hypot(dx - 83, y - 80);
    if (r < 6) return scarlet;
    if (r < 18 + 5 * cos(5 * Math.atan2(y - 80, dx - 83))) return cream;
    if (abs(hypot(dx - 83, y - 80) - 32) < 2) return gold;
    return jade;
  });
  const darkRed = [157, 24, 16];
  oval(cx, 0, 10, 171, 26, 173, (x, y) => (abs(y) > 18 ? darkRed : scarlet));
  oval(cx, 24, 184, 16, 18, 13, gold);
  oval(cx, 61, 197, 43, 43, 38, (X, Y) =>
    (Y > 70 && abs(X - cx) < 3) || (X - cx) ** 2 + (Y - 75) ** 2 < 52
      ? soot
      : gold
  );
  oval(cx, 54, 197, 46, 6, 41, shell);
  // A flat-faced koban with a rolled lip. Draw the stamp once so its strokes
  // stay consistent on machines without CJK fonts.
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 128;
  const g = stamp.getContext('2d');
  g.lineWidth = 9;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke(
    new Path2D(
      'M19 11L30 21 M9 34H42Q33 57 6 76 M26 56V116 M28 59L44 75 M55 13H117 M61 30H111V50H61Z M55 66H117V114H55Z M86 67V113 M56 90H116'
    )
  );
  const ink = g.getImageData(0, 0, 128, 128).data;
  const bronze = [125, 64, 16],
    edge = [255, 216, 114];
  const tilt = -0.22;
  const coin = surface((x, y) => {
    const r = hypot(x / 97, y / 123);
    if (r > 0.92) return edge;
    if (r > 0.87) return bronze;
    const u = Math.floor(x + 64),
      v = Math.floor(y + 60);
    if (
      u >= 0 &&
      u < 128 &&
      v >= 0 &&
      v < 128 &&
      ink[(128 * v + u) * 4 + 3] > 100
    )
      return scarlet;
    if (abs(y) > 73 && abs(y) < 94 && abs(y) % 9 < 3.6 && abs(x) < 38)
      return bronze;
    return gold;
  });
  // Cross section of the recessed face, rolled border and outside wall.
  for (const [r, Z, bend] of [
    [0, 222, 0],
    [0.87, 222, 0],
    [0.91, 225, -0.65],
    [0.94, 229, 0],
    [0.98, 227, 0.78],
    [1, 222, PI / 2],
    [1, 198, PI / 2],
    [0.94, 192, PI]
  ]) {
    for (let i = 0; i <= segments; i++) {
      const a = (-i * 2 * PI) / segments,
        u = 97 * r * sin(a),
        v = -123 * r * cos(a);
      coin.vertices.push({
        X: cx + 12 + u * cos(tilt) - v * sin(tilt),
        Y: 241 + u * sin(tilt) + v * cos(tilt),
        Z,
        right: sin(a + tilt) * sin(bend),
        down: -cos(a + tilt) * sin(bend),
        front: cos(bend),
        u,
        v
      });
    }
  }
  // The supporting paw curls over the upper left rim without covering the stamp.
  paw(
    [
      [0, -160, 35, 0, 0],
      [21, -175, 51, 39, 52],
      [53, -188, 74, 58, 74],
      [87, -193, 101, 66, 89],
      [115, -187, 134, 69, 97],
      [142, -170, 171, 73, 85],
      [165, -149, 202, 67, 66],
      [190, -134, 221, 55, 49],
      [207, -130, 227, 37, 33],
      [214, -129, 228, 0, 0]
    ],
    165,
    211,
    18,
    (y) => -137 + (y - 187) * 0.39
  );
  let yaw = 0,
    aim = 0,
    visible = true,
    frame = 0,
    elapsed = 0,
    last = -100;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches;
  // Orthographic software rasterizer. Interpolate depth, diffuse light and
  // local paint coordinates so the markings stay attached during the wave.
  function triangle(a, b, c, paint) {
    const bx = b.x - a.x,
      by = b.y - a.y,
      cx = c.x - a.x,
      cy = c.y - a.y;
    const det = bx * cy - by * cx;
    if (det <= 0.00001) return;
    const left = max(0, Math.ceil(min(a.x, b.x, c.x))),
      right = min(S - 1, max(a.x, b.x, c.x));
    const top = max(0, Math.ceil(min(a.y, b.y, c.y))),
      bottom = min(S - 1, max(a.y, b.y, c.y));
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const f = ((x - a.x) * cy - (y - a.y) * cx) / det,
          g = ((y - a.y) * bx - (x - a.x) * by) / det,
          h = 1 - f - g;
        if (min(f, g, h) < -1e-7) continue;
        const j = x + S * y,
          z = h * a.z + f * b.z + g * c.z;
        if (z < depth[j]) continue;
        depth[j] = z;
        const col =
          typeof paint === 'function'
            ? paint(h * a.u + f * b.u + g * c.u, h * a.v + f * b.v + g * c.v)
            : paint;
        const l = h * a.l + f * b.l + g * c.l;
        buf[j] =
          0xff000000 |
          (col[0] * l) |
          ((col[1] * l) << 8) |
          ((col[2] * l) << 16);
      }
    }
  }
  function render(t) {
    const turn = yaw - 0.02,
      ca = cos(turn),
      sa = sin(turn);
    const wave = 0.25 - 0.38 * cos(PI * t),
      cw = cos(wave),
      sw = sin(wave);
    buf.fill(0);
    depth.fill(-1000);
    for (const part of parts) {
      const { vertices, paint } = part;
      for (const p of vertices) {
        let { X, Y, Z, right, down, front } = p;
        if (part === arm) {
          const dy = Y - pinY,
            dz = Z - pinZ;
          Y = pinY + dy * cw + dz * sw;
          Z = pinZ + dz * cw - dy * sw;
          const normal = down;
          down = normal * cw + front * sw;
          front = front * cw - normal * sw;
        }
        p.x = 423 + X * ca + Z * sa;
        p.z = Z * ca - X * sa;
        p.y = 418 + Y + 0.035 * p.z;
        p.l =
          0.66 +
          0.34 *
            max(
              0,
              0.72 * (front * ca - right * sa) -
                0.42 * (right * ca + front * sa) -
                0.55 * down
            );
      }
      const stride = segments + 1;
      for (let i = stride + 1; i < vertices.length; i++) {
        if (i % stride === 0) continue;
        const a = vertices[i - stride - 1],
          b = vertices[i - stride],
          c = vertices[i - 1],
          d = vertices[i];
        triangle(a, b, c, paint);
        triangle(c, b, d, paint);
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  function loop(ts) {
    if (!visible || paused) return;
    if (ts - last > 40) {
      yaw += (aim - yaw) * 0.13;
      if (last >= 0) elapsed += (ts - last) * 0.001;
      render(elapsed);
      last = ts;
    }
    frame = requestAnimationFrame(loop);
  }
  function resume() {
    cancelAnimationFrame(frame);
    last = -100;
    if (!paused && visible) frame = requestAnimationFrame(loop);
    toggle.textContent = paused ? 'Play motion' : 'Pause motion';
  }
  canvas.addEventListener('pointermove', (e) => {
    aim = (e.offsetX / canvas.clientWidth - 0.5) * 0.32;
  });
  canvas.addEventListener('pointerleave', () => (aim = 0));
  toggle.onclick = () => {
    paused = !paused;
    resume();
  };
  reduced.onchange = () => {
    paused = reduced.matches;
    resume();
  };
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    resume();
  }).observe(canvas);
  render(0);
  resume();
}
