// Particle maneki-neko. +y points down, +z faces the viewer.
export function lucky(canvas, toggle) {
  const ctx = canvas.getContext('2d');
  const S = (canvas.width = canvas.height = 880);
  const image = ctx.createImageData(S, S),
    buf = new Uint32Array(image.data.buffer);
  const depth = new Float32Array(buf.length);
  const { sin, cos, abs, max, min, PI, hypot } = Math;
  const parts = [];
  const shell = [246, 246, 246],
    white = [255, 255, 255],
    soot = [26, 26, 26],
    scarlet = [233, 30, 30],
    silver = [219, 219, 219],
    charcoal = [61, 61, 61];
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
    const part = loft(rows, (x, y, front) =>
      front > 0 && y > start && y < end && abs(groove(x, y)) < 1.8
        ? soot
        : shell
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
  const base = [117, 14, 14];
  loft(
    [
      [354, cx, 12, 0, 0],
      [361, cx, 12, 216, 186],
      [374, cx, 12, 226, 195],
      [395, cx, 12, 225, 194],
      [400, cx, 12, 214, 185],
      [401, cx, 12, 0, 0]
    ],
    (x, y) => (y > 390 ? base : y < 378 ? silver : scarlet)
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
  const seam = [132, 132, 132];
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
      (x, y, front) => (front > 0 && inset(x, y) > 0.035 ? scarlet : shell)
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
  const stripe = [121, 121, 121],
    palette = [soot, scarlet, white, stripe];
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
    mark('M0 -126 C95 -149 107 -36 0 -40 Z', white);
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
    (x, y, front) =>
      front <= 0
        ? shell
        : face[Math.floor(y + 320) * 440 + Math.floor(x - cx + 220)]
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
  // Lacquered collar and a small slotted bell, above a charcoal bib.
  oval(cx, 76, 131, 147, 89, 46, (x, y) => {
    const dx = abs(x - cx);
    if (hypot(dx / 147, (y - 76) / 89) > 0.9) return silver;
    const r = hypot(dx - 83, y - 80);
    if (r < 6) return scarlet;
    if (r < 18 + 5 * cos(5 * Math.atan2(y - 80, dx - 83))) return white;
    if (abs(hypot(dx - 83, y - 80) - 32) < 2) return silver;
    return charcoal;
  });
  const darkRed = [157, 20, 20];
  oval(cx, 0, 10, 171, 26, 173, (x, y) => (abs(y) > 18 ? darkRed : scarlet));
  oval(cx, 24, 184, 16, 18, 13, silver);
  oval(cx, 61, 197, 43, 43, 38, (X, Y) =>
    (Y > 70 && abs(X - cx) < 3) || (X - cx) ** 2 + (Y - 75) ** 2 < 52
      ? soot
      : silver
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
  const graphite = [87, 87, 87],
    edge = [255, 255, 255];
  const tilt = -0.22;
  const coin = surface((x, y, front) => {
    if (front < -0.8) return silver;
    const r = hypot(x / 97, y / 123);
    if (r > 0.92) return edge;
    if (r > 0.87) return graphite;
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
      return graphite;
    return silver;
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
    [0.94, 192, PI],
    [0, 192, PI]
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
  // Sample both sides of the model once, in proportion to triangle area.
  // Each particle keeps its material, normal and position on the rigid part.
  let seed = 1327;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const fields = 11;
  function sample(part) {
    const { vertices: v, paint } = part;
    const stride = segments + 1;
    function triangles(visit) {
      for (let i = stride + 1; i < v.length; i++) {
        if (i % stride === 0) continue;
        visit(v[i - stride - 1], v[i - stride], v[i - 1]);
        visit(v[i - 1], v[i - stride], v[i]);
      }
    }
    function area(a, b, c) {
      const x = b.X - a.X,
        y = b.Y - a.Y,
        z = b.Z - a.Z,
        u = c.X - a.X,
        w = c.Y - a.Y,
        k = c.Z - a.Z;
      return hypot(y * k - z * w, z * u - x * k, x * w - y * u) / 2;
    }
    let total = 0;
    triangles((a, b, c) => {
      total += area(a, b, c);
    });
    const density = 0.235;
    const points = new Float32Array(fields * Math.ceil(total * density));
    let offset = 0,
      carry = 0;
    triangles((a, b, c) => {
      carry += area(a, b, c) * density;
      for (; carry >= 1; carry--) {
        const r = Math.sqrt(random()),
          f = r * random(),
          g = r - f,
          h = 1 - r;
        const x = a.X * h + b.X * f + c.X * g,
          y = a.Y * h + b.Y * f + c.Y * g,
          z = a.Z * h + b.Z * f + c.Z * g;
        const front = a.front * h + b.front * f + c.front * g;
        const col =
          typeof paint === 'function'
            ? paint(
                a.u * h + b.u * f + c.u * g,
                a.v * h + b.v * f + c.v * g,
                front
              )
            : paint;
        points[offset++] = x;
        points[offset++] = y;
        points[offset++] = z;
        points[offset++] = a.right * h + b.right * f + c.right * g;
        points[offset++] = a.down * h + b.down * f + c.down * g;
        points[offset++] = front;
        points[offset++] = col[0];
        points[offset++] = col[1];
        points[offset++] = random();
        points[offset++] = random();
        points[offset++] = a.delay * h + b.delay * f + c.delay * g;
      }
    });
    part.points = points.subarray(0, offset);
    for (const p of v) p.x = p.y = p.z = p.light = p.gloss = 0;
  }

  // Sample the curl of a periodic vector potential on a small 3D lattice.
  // Interpolate it in object space so noise moves with the waving arm.
  const side = 32,
    mask = side - 1;
  const cell = (x, y, z) =>
    ((x & mask) + side * ((y & mask) + side * (z & mask))) * 3;
  function curlVolume() {
    const potential = Float32Array.from(
      { length: side ** 3 * 3 },
      () => random() - 0.5
    );
    const field = new Float32Array(potential.length);
    for (let z = 0; z < side; z++)
      for (let y = 0; y < side; y++)
        for (let x = 0; x < side; x++) {
          const i = cell(x, y, z);
          const xp = cell(x + 1, y, z),
            xm = cell(x - 1, y, z),
            yp = cell(x, y + 1, z),
            ym = cell(x, y - 1, z),
            zp = cell(x, y, z + 1),
            zm = cell(x, y, z - 1);
          const v = potential;
          const dx = v[yp + 2] - v[ym + 2] - v[zp + 1] + v[zm + 1];
          const dy = v[zp] - v[zm] - v[xp + 2] + v[xm + 2];
          const dz = v[xp + 1] - v[xm + 1] - v[yp] + v[ym];
          const norm = hypot(dx, dy, dz) || 1;
          field[i] = dx / norm;
          field[i + 1] = dy / norm;
          field[i + 2] = dz / norm;
        }
    return field;
  }
  const curl = curlVolume(),
    flow = new Float32Array(3);
  function addCurl(x, y, z, scale) {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      iz = Math.floor(z);
    const u = x - ix,
      v = y - iy,
      w = z - iz;
    const a = cell(ix, iy, iz),
      b = cell(ix + 1, iy, iz),
      c = cell(ix, iy + 1, iz),
      d = cell(ix + 1, iy + 1, iz);
    const stepZ = cell(ix, iy, iz + 1) - a;
    for (let k = 0; k < 3; k++) {
      const l = k + stepZ;
      const near =
        (curl[a + k] * (1 - u) + curl[b + k] * u) * (1 - v) +
        (curl[c + k] * (1 - u) + curl[d + k] * u) * v;
      const far =
        (curl[a + l] * (1 - u) + curl[b + l] * u) * (1 - v) +
        (curl[c + l] * (1 - u) + curl[d + l] * u) * v;
      flow[k] += scale * (near * (1 - w) + far * w);
    }
  }

  // Share an irregular dissolve time between the shell and the points
  // sampled on each triangle. This stays attached as the paw and cat turn.
  for (const part of parts) {
    for (const p of part.vertices) {
      flow.fill(0);
      addCurl(p.X / 82, p.Y / 82, p.Z / 82, 1);
      addCurl(p.X / 31, p.Y / 31, p.Z / 31, 0.45);
      p.delay = min(0.58, max(0, 0.29 + 0.44 * flow[0]));
      p.opacity = 255;
    }
    sample(part);
  }

  // Like the OR13 globe, accumulate pointer velocity in a decaying 2D
  // flow map. Interpolate the samples so the displacement stays continuous.
  const block = 16,
    grid = S / block + 1;
  const forces = new Float32Array(2 * grid * grid);
  const offsets = new Float32Array(forces.length);
  const original = new Uint32Array(buf.length);
  let intensity = 0;
  function pull(e) {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * (grid - 1)) / rect.width;
    const y = ((e.clientY - rect.top) * (grid - 1)) / rect.height;
    const dx = ((e.clientX - drag.lastX) * S) / rect.width;
    const dy = ((e.clientY - drag.lastY) * S) / rect.height;
    drag.lastX = e.clientX;
    if (paused || (!dx && !dy)) return;
    for (let j = 0; j < grid; j++)
      for (let i = 0; i < grid; i++) {
        const falloff = max(0, 1 - ((i - x) ** 2 + (j - y) ** 2) / 210);
        if (!falloff) continue;
        const k = 2 * (j * grid + i),
          gain = 0.016 * falloff * falloff;
        forces[k] = min(1, max(-1, forces[k] + dx * gain));
        forces[k + 1] = min(1, max(-1, forces[k + 1] + dy * gain));
        intensity = max(intensity, abs(forces[k]), abs(forces[k + 1]));
      }
  }
  function chromaticFlow(t, dt, strength) {
    if (!intensity && !strength) return;
    original.set(buf);
    const decay = Math.exp(-dt * 5.6);
    for (let j = 0; j < grid; j++)
      for (let i = 0; i < grid; i++) {
        const k = 2 * (j * grid + i);
        flow[0] = flow[1] = flow[2] = 0;
        if (strength) addCurl(i / 12, j / 12, t * 0.85, strength);
        offsets[k] = forces[k] + flow[0];
        offsets[k + 1] = forces[k + 1] + flow[1];
        forces[k] *= decay;
        forces[k + 1] *= decay;
      }
    intensity *= decay;
    if (intensity < 0.008) {
      intensity = 0;
      forces.fill(0);
    }
    for (let y = 0; y < S; y++) {
      const v = (y % block) / block,
        row = Math.floor(y / block) * grid * 2;
      for (let i = 0; i < grid - 1; i++) {
        const k = row + 2 * i,
          b = k + grid * 2;
        let fx = offsets[k] * (1 - v) + offsets[b] * v,
          fy = offsets[k + 1] * (1 - v) + offsets[b + 1] * v;
        const endX = offsets[k + 2] * (1 - v) + offsets[b + 2] * v,
          endY = offsets[k + 3] * (1 - v) + offsets[b + 3] * v;
        if (!fx && !fy && !endX && !endY) continue;
        const dx = (endX - fx) / block,
          dy = (endY - fy) / block;
        for (let x = i * block; x < (i + 1) * block; x++, fx += dx, fy += dy) {
          const sx = x - Math.round(fx * 23),
            sy = y - Math.round(fy * 23);
          const split = Math.round(26 * fx + 9 * fy);
          const dest = y * S + x;
          if (sy < 0 || sy >= S) {
            buf[dest] = 0;
            continue;
          }
          const src = sy * S + sx;
          const g = sx >= 0 && sx < S ? original[src] : 0;
          if (!split) {
            buf[dest] = g;
            continue;
          }
          const r =
            sx + split >= 0 && sx + split < S ? original[src + split] : 0;
          const b =
            sx - split >= 0 && sx - split < S ? original[src - split] : 0;
          // Each channel samples its own alpha on the transparent canvas.
          const ar = r >>> 24,
            ag = g >>> 24,
            ab = b >>> 24,
            a = max(ar, ag, ab);
          buf[dest] = a
            ? (a << 24) |
              (((((b >>> 16) & 255) * ab) / a) << 16) |
              (((((g >>> 8) & 255) * ag) / a) << 8) |
              (((r & 255) * ar) / a)
            : 0;
        }
      }
    }
  }
  function smooth(x) {
    x = min(1, max(0, x));
    return x * x * (3 - 2 * x);
  }
  let yaw = 0,
    pitch = 0,
    roll = 0,
    elapsed = 0;
  const surfaceDepth = new Float32Array(buf.length);
  // Compose the paw hinge with the same camera transform for both passes.
  function camera(moving, t) {
    const cy = cos(yaw - 0.02),
      sy = sin(yaw - 0.02),
      cp = cos(pitch - 0.035),
      sp = sin(pitch - 0.035),
      cr = cos(roll),
      sr = sin(roll);
    const angle = moving ? 0.25 - 0.38 * cos(PI * t) : 0,
      cw = cos(angle),
      sw = sin(angle);
    const dy = pinY * (1 - cw) - pinZ * sw,
      dz = pinZ * (1 - cw) + pinY * sw;
    function row(a, b, c) {
      return [a, b * cw - c * sw, b * sw + c * cw, b * dy + c * dz];
    }
    return [
      ...row(cr * cy - sr * sp * sy, -sr * cp, cr * sy + sr * sp * cy),
      ...row(sr * cy + cr * sp * sy, cr * cp, sr * sy - cr * sp * cy),
      ...row(-cp * sy, sp, cp * cy)
    ];
  }

  // Rasterize the closed mesh even during a full glitch. The depth buffer
  // must include the spaces between particles, including unpainted areas.
  function triangle(a, b, c, paint, opacity) {
    const bx = b.x - a.x,
      by = b.y - a.y,
      cx = c.x - a.x,
      cy = c.y - a.y;
    const area = bx * cy - by * cx;
    if (area <= 0.00001) return;
    const left = max(0, Math.ceil(min(a.x, b.x, c.x))),
      right = min(S - 1, Math.floor(max(a.x, b.x, c.x)));
    const top = max(0, Math.ceil(min(a.y, b.y, c.y))),
      bottom = min(S - 1, Math.floor(max(a.y, b.y, c.y)));
    const du = cy / area,
      dv = -by / area;
    for (let y = top; y <= bottom; y++) {
      let u = (left - a.x) * du - ((y - a.y) * cx) / area,
        v = (left - a.x) * dv + ((y - a.y) * bx) / area;
      for (let x = left; x <= right; x++, u += du, v += dv) {
        const w = 1 - u - v;
        if (u < -0.00001 || v < -0.00001 || w < -0.00001) continue;
        const j = y * S + x,
          z = a.z * w + b.z * u + c.z * v;
        if (z <= surfaceDepth[j]) continue;
        surfaceDepth[j] = z;
        if (!opacity) continue;
        const col =
          typeof paint === 'function'
            ? paint(
                a.u * w + b.u * u + c.u * v,
                a.v * w + b.v * u + c.v * v,
                a.front * w + b.front * u + c.front * v
              )
            : paint;
        const light = a.light * w + b.light * u + c.light * v;
        const gloss = a.gloss * w + b.gloss * u + c.gloss * v;
        const red = min(255, col[0] * light + gloss) | 0,
          gray = min(255, col[1] * light + gloss) | 0;
        const alpha =
          opacity === 255
            ? 255
            : Math.round(a.opacity * w + b.opacity * u + c.opacity * v);
        buf[j] = (alpha << 24) | (gray << 16) | (gray << 8) | red;
      }
    }
  }
  function render(t, dt = 0) {
    // Dissolve the plastic into fine grains before increasing the curl.
    const phase = (t % 12.6) - 4.6;
    const trace = smooth(phase / 0.95) * smooth((5.6 - phase) / 0.7),
      buildup = trace * smooth(phase / 4.9),
      opacity = 255 * (1 - trace);
    const body = camera(false, t),
      wave = camera(true, t);
    buf.fill(0);
    surfaceDepth.fill(-1000);
    // Leave clearance for the ears and base when rolled diagonally.
    let extent = 410;
    for (const part of parts) {
      const m = part === arm ? wave : body;
      for (const p of part.vertices) {
        const { X, Y, Z, right: nx, down: ny, front: nz } = p;
        p.x = m[0] * X + m[1] * Y + m[2] * Z + m[3];
        p.y = m[4] * X + m[5] * Y + m[6] * Z + m[7];
        p.z = m[8] * X + m[9] * Y + m[10] * Z + m[11];
        extent = max(extent, abs(p.x - 17), abs(p.y - 22));
        if (!opacity) continue;
        if (trace) p.opacity = 255 * (1 - smooth((trace - p.delay) / 0.42));
        const x = m[0] * nx + m[1] * ny + m[2] * nz,
          y = m[4] * nx + m[5] * ny + m[6] * nz,
          z = m[8] * nx + m[9] * ny + m[10] * nz;
        // Broad key, narrow softbox reflection, and grazing rim on molded plastic.
        const diffuse = max(0, 0.68 * z - 0.44 * x - 0.58 * y);
        const rim = 1 - max(0, z);
        p.light = 0.48 + 0.44 * diffuse + 0.09 * max(0, x) + 0.085 * rim * rim;
        const highlight = max(0, 0.731 * z - 0.429 * x - 0.531 * y);
        const h4 = highlight ** 4,
          h16 = h4 * h4 * h4 * h4;
        const strip = max(0, 1 - 38 * (x - 0.75) ** 2 - 2.4 * (y + 0.18) ** 2);
        p.gloss = 28 * h16 + 98 * h16 ** 7 + 65 * strip * strip + 56 * rim ** 4;
      }
    }
    const scale = 410 / extent,
      ox = S / 2 - 17 * scale,
      oy = S / 2 - 22 * scale;
    const stride = segments + 1;
    for (const { vertices: v, paint } of parts) {
      for (let i = 0; i < v.length; i++) {
        const p = v[i];
        p.x = ox + p.x * scale;
        p.y = oy + p.y * scale;
        if (i <= stride || i % stride === 0) continue;
        triangle(v[i - stride - 1], v[i - stride], v[i - 1], paint, opacity);
        triangle(v[i - 1], v[i - stride], p, paint, opacity);
      }
    }
    if (trace > 0) {
      // Blend each nearest grain over the fading shell, never over a
      // previously drawn point. The flow pass reuses this buffer later.
      if (opacity) original.set(buf);
      depth.fill(-1000);
      const clock = t * 0.39;
      for (const part of parts) {
        const p = part.points,
          m = part === arm ? wave : body;
        for (let i = 0; i < p.length; i += fields) {
          const face = m[8] * p[i + 3] + m[9] * p[i + 4] + m[10] * p[i + 5];
          if (face <= 0) continue;
          const px = p[i],
            py = p[i + 1],
            pz = p[i + 2],
            weight = p[i + 8],
            ink = p[i + 6] !== p[i + 7];
          const grain = p[i + 9],
            delay = p[i + 10];
          if (trace <= delay) continue;
          const dissolve = smooth((trace - delay) / 0.42);
          const rim = 1 - min(1, face * 3);
          const detail = ink || p[i + 6] < 160;
          const density = detail
            ? 1
            : min(1, 0.32 + 0.72 * rim + 0.38 * (delay - 0.29));
          if (grain > density) continue;
          const sx = ox + scale * (m[0] * px + m[1] * py + m[2] * pz + m[3]);
          const sy = oy + scale * (m[4] * px + m[5] * py + m[6] * pz + m[7]);
          const z = m[8] * px + m[9] * py + m[10] * pz + m[11];
          // Reject buried samples before applying noise. Allow one pixel
          // of projected depth error on near-tangent surfaces.
          if (
            (surfaceDepth[Math.round(sy) * S + Math.round(sx)] - z) * face >
            1
          )
            continue;
          flow[0] = flow[1] = flow[2] = 0;
          const u = px / 76 + clock,
            v = py / 76 - clock * 0.7,
            w = pz / 76 + clock * 0.5;
          addCurl(u, v, w, 1);
          addCurl(u * 2, w * 2, v * 2, 0.5);
          addCurl(u * 4, v * 4, w * 4, 0.25);
          addCurl(u * 8, v * 8, w * 8, 0.125);
          const drift =
            scale *
            dissolve *
            (6 + 61 * buildup + weight ** 6 * (19 + 45 * buildup));
          const x = Math.round(
            sx + drift * (m[0] * flow[0] + m[1] * flow[1] + m[2] * flow[2])
          );
          const y = Math.round(
            sy + drift * (m[4] * flow[0] + m[5] * flow[1] + m[6] * flow[2])
          );
          if (x < 2 || y < 2 || x >= S - 2 || y >= S - 2) continue;
          const glow = min(
            1,
            0.52 + grain * 0.68 + rim * 0.34 + (detail ? 0.23 : 0)
          );
          const alpha = Math.round(255 * dissolve * glow);
          if (!alpha) continue;
          const gray = ink ? 30 : p[i + 6] < 160 ? 65 : 244;
          const red = ink ? 255 : gray;
          const color = (alpha << 24) | (gray << 16) | (gray << 8) | red;
          const radius = grain > 0.15 ? 1 : 0;
          for (let row = -radius; row <= radius; row++) {
            const span = radius - abs(row),
              j = (y + row) * S + x;
            for (let k = j - span; k <= j + span; k++) {
              if (z <= depth[k]) continue;
              depth[k] = z;
              const shell = opacity && original[k];
              if (!shell || alpha === 255) {
                buf[k] = color;
                continue;
              }
              const behind = (shell >>> 24) * (1 - alpha / 255);
              const total = alpha + behind;
              const r = (red * alpha + (shell & 255) * behind) / total;
              const g = (gray * alpha + ((shell >>> 8) & 255) * behind) / total;
              buf[k] = (Math.round(total) << 24) | (g << 16) | (g << 8) | r;
            }
          }
        }
      }
    }
    chromaticFlow(t, dt, 1.1 * buildup);
    ctx.putImageData(image, 0, 0);
  }

  // Ease between independent orientations. Alternate shorter glances
  // with full turns that settle near the front of the figure.
  let orbit = null,
    nextTurn = 1.1,
    turns = 0,
    drag = null;
  function rotate() {
    if (drag || elapsed < nextTurn) return;
    if (!orbit) {
      const direction = Math.random() < 0.5 ? -1 : 1;
      const full = ++turns % 3 === 0;
      const target =
        direction *
        (full
          ? 2 * PI + Math.random() * 0.35 - 0.175
          : 0.4 + Math.random() * 0.78);
      orbit = {
        from: yaw,
        pitch,
        roll,
        to: target,
        start: elapsed,
        duration: 2.4 + abs(target - yaw) * 1.18 + Math.random()
      };
    }
    const t = min(1, (elapsed - orbit.start) / orbit.duration);
    const ease = 0.5 - 0.5 * cos(PI * t);
    yaw = orbit.from + (orbit.to - orbit.from) * ease;
    pitch = orbit.pitch * (1 - ease);
    roll = orbit.roll * (1 - ease);
    if (t === 1) {
      yaw = Math.atan2(sin(yaw), cos(yaw));
      orbit = null;
      nextTurn = elapsed + 0.6 + Math.random() * 1.7;
    }
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches,
    visible = true,
    frame = 0,
    last = null;
  function loop(ts) {
    if (!visible || paused) return;
    if (last === null || ts - last >= 30) {
      const dt = last === null ? 0 : min(0.1, (ts - last) / 1000);
      elapsed += dt;
      last = ts;
      rotate();
      render(elapsed, dt);
    }
    frame = requestAnimationFrame(loop);
  }
  function resume() {
    cancelAnimationFrame(frame);
    last = null;
    if (!paused && visible) frame = requestAnimationFrame(loop);
    if (!toggle) return;
    toggle.setAttribute('aria-pressed', String(!paused));
    toggle.setAttribute('aria-label', paused ? 'Play motion' : 'Pause motion');
    toggle.innerHTML =
      '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" style="fill:currentColor;stroke:none"><path d="' +
      (paused ? 'M6 3L21 12L6 21Z' : 'M5 4H10V20H5ZM14 4H19V20H14Z') +
      '"/></svg>';
  }
  function hold() {
    pitch = Math.atan2(sin(pitch), cos(pitch));
    roll = Math.atan2(sin(roll), cos(roll));
    yaw = Math.atan2(sin(yaw), cos(yaw));
    orbit = null;
    nextTurn = elapsed + 3;
  }
  const pointers = new Map();
  function beginGesture() {
    hold();
    const [a, b] = pointers.values();
    drag = a
      ? {
          lastX: a.clientX,
          lastY: a.clientY,
          twist: b
            ? Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX)
            : null
        }
      : null;
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || pointers.size >= 2) return;
    pointers.set(e.pointerId, e);
    canvas.setPointerCapture(e.pointerId);
    beginGesture();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, e);
    const [a, b] = pointers.values();
    const unit = (2 * PI) / canvas.clientWidth;
    if (b) {
      const twist = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX);
      roll += twist - drag.twist;
      drag.twist = twist;
    } else {
      const dx = e.clientX - drag.lastX,
        dy = e.clientY - drag.lastY;
      if (e.shiftKey) roll += dx * unit;
      else {
        yaw += dx * unit;
        pitch -= dy * unit;
      }
      pull(e);
      drag.lastY = e.clientY;
    }
    if (paused) render(elapsed);
  });
  canvas.addEventListener('lostpointercapture', (e) => {
    if (pointers.delete(e.pointerId)) beginGesture();
  });
  canvas.addEventListener('keydown', (e) => {
    const step = PI / 12;
    switch (e.key) {
      case 'Home':
        yaw = pitch = roll = 0;
        forces.fill(0);
        intensity = 0;
        break;
      case 'ArrowLeft':
      case 'ArrowRight': {
        const delta = e.key === 'ArrowLeft' ? -step : step;
        if (e.shiftKey) roll += delta;
        else yaw += delta;
        break;
      }
      case 'ArrowUp':
        pitch += step;
        break;
      case 'ArrowDown':
        pitch -= step;
        break;
      default:
        return;
    }
    e.preventDefault();
    hold();
    if (paused) render(elapsed);
  });
  if (toggle) {
    toggle.onclick = () => {
      paused = !paused;
      resume();
    };
  }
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
