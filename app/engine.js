// Works out what a part holds, for each way up it could be printed.
// Runs in a Web Worker in the page and as a module in Node (see solver/). Lengths in mm, forces in N, stress in MPa.
//
// 1. Fill a grid of small cubes from the part's triangles, keeping how full each cube is.
// 2. Solve linear elasticity on those cubes (8-node bricks, conjugate gradients). Part-filled cubes are softer in proportion.
// 3. A cube fails when the pull across a layer joint beats the joint, or the pull anywhere beats the plastic.

// Printed PLA at 100% infill, Prusament PLA datasheet: 51 MPa within a layer, 17 MPa between layers.
// The datasheet has no number for squashing, so it gets the 51 too. Plastics usually take more squashing than stretching.
const PLA = { inLayer: 51, between: 17, crush: 51, stiffness: 2300, poisson: 0.35, density: 1.24e-3 };
const BLUR = 1.6; // mm. Stress is averaged this far around each cube, so one sharp corner doesn't decide the answer
const SUPPORT_FILL = 0.15; // supports are printed as a sparse lattice
const GRAVITY = 9.81;
const PULLS = { down: [0, -1, 0], out: [0, 0, 1], side: [1, 0, 0] };
const WAYS = { side: 0, stand: 1, back: 2 }; // the axis that points up on the printer
const CORNERS = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, (i >> 2) & 1]);

function volumeOf(t) {
  let v = 0;
  for (let i = 0; i < t.length; i += 9) {
    v += t[i] * (t[i + 4] * t[i + 8] - t[i + 5] * t[i + 7]) + t[i + 1] * (t[i + 5] * t[i + 6] - t[i + 3] * t[i + 8]) + t[i + 2] * (t[i + 3] * t[i + 7] - t[i + 4] * t[i + 6]);
  }
  return Math.abs(v / 6);
}

function boundsOf(t) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < t.length; i++) { const a = i % 3; if (t[i] < lo[a]) lo[a] = t[i]; if (t[i] > hi[a]) hi[a] = t[i]; }
  return { lo, hi };
}

// How full each cube is, from 3 x 3 vertical lines per cube column. Overlapping solids count once.
function fillGrid(tris, h) {
  const { lo, hi } = boundsOf(tris), n = [0, 1, 2].map((a) => Math.max(1, Math.ceil((hi[a] - lo[a]) / h - 1e-6)));
  const S = 3, d = h / S, wide = n[0] * S, deep = n[1] * S, hits = new Map();
  for (let i = 0; i < tris.length; i += 9) {
    const ax = tris[i], ay = tris[i + 1], az = tris[i + 2], bx = tris[i + 3], by = tris[i + 4], bz = tris[i + 5], cx = tris[i + 6], cy = tris[i + 7], cz = tris[i + 8];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-12) continue;
    // The tiny offsets keep lines from running exactly along an edge.
    const px = (k) => lo[0] + (k + 0.5) * d + 1.37e-5, py = (k) => lo[1] + (k + 0.5) * d + 2.11e-5;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - lo[0]) / d - 0.5)), i1 = Math.min(wide - 1, Math.ceil((Math.max(ax, bx, cx) - lo[0]) / d));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - lo[1]) / d - 0.5)), j1 = Math.min(deep - 1, Math.ceil((Math.max(ay, by, cy) - lo[1]) / d));
    for (let q = j0; q <= j1; q++) for (let p = i0; p <= i1; p++) {
      const x = px(p), y = py(q);
      const u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area, w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      const key = p + wide * q; let list = hits.get(key); if (!list) hits.set(key, list = []);
      list.push([u * az + v * bz + w * cz, area > 0 ? -1 : 1]);
    }
  }
  const fill = new Float32Array(n[0] * n[1] * n[2]); let bad = 0;
  for (const [key, list] of hits) {
    list.sort((a, b) => a[0] - b[0]);
    const i = Math.floor((key % wide) / S), j = Math.floor(Math.floor(key / wide) / S);
    if (list.reduce((s, x) => s + x[1], 0) !== 0) bad++;
    let turn = 0;
    for (let k = 0; k + 1 < list.length; k++) {
      turn += list[k][1]; if (!turn) continue;
      const a = (list[k][0] - lo[2]) / h, b = (list[k + 1][0] - lo[2]) / h;
      for (let c = Math.max(0, Math.floor(a)); c < Math.min(n[2], Math.ceil(b)); c++) fill[i + n[0] * (j + n[1] * c)] += Math.max(0, Math.min(b, c + 1) - Math.max(a, c)) / (S * S);
    }
  }
  return { fill, n, lo, h, leaky: hits.size ? bad / hits.size : 1 };
}

function strainMatrix(h) { // strain at the middle of a cube from its corner movements
  const B = Array.from({ length: 6 }, () => new Float64Array(24)), f = 1 / (4 * h);
  return strainAt(0, 0, 0, h, B, f);
}
function strainAt(r, s, t, h, B, f) {
  CORNERS.forEach((c, n) => {
    const a = 2 * c[0] - 1, b = 2 * c[1] - 1, d = 2 * c[2] - 1;
    const dx = a * (1 + b * s) * (1 + d * t) * f, dy = b * (1 + a * r) * (1 + d * t) * f, dz = d * (1 + a * r) * (1 + b * s) * f;
    B[0][3 * n] = dx; B[1][3 * n + 1] = dy; B[2][3 * n + 2] = dz;
    B[3][3 * n] = dy; B[3][3 * n + 1] = dx; B[4][3 * n + 1] = dz; B[4][3 * n + 2] = dy; B[5][3 * n] = dz; B[5][3 * n + 2] = dx;
  });
  return B;
}
function cubeStiffness(h) {
  const { stiffness: E, poisson: nu } = PLA, c = E / ((1 + nu) * (1 - 2 * nu)), D = Array.from({ length: 6 }, () => new Float64Array(6));
  for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) D[i][j] = c * (i === j ? 1 - nu : nu); D[i + 3][i + 3] = c * (1 - 2 * nu) / 2; }
  const K = new Float64Array(576), g = 1 / Math.sqrt(3), w = h * h * h / 8;
  for (const r of [-g, g]) for (const s of [-g, g]) for (const t of [-g, g]) {
    const B = strainAt(r, s, t, h, Array.from({ length: 6 }, () => new Float64Array(24)), 1 / (4 * h));
    for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) {
      let sum = 0; for (let k = 0; k < 6; k++) if (B[k][i]) for (let l = 0; l < 6; l++) sum += B[k][i] * D[k][l] * B[l][j];
      K[24 * i + j] += sum * w;
    }
  }
  return { K, D };
}

// The part is held wherever it touches z = 0 and pulled over a patch of surface around `at`.
// `cube` is the size of cube to use, for a built-in part that has one that suits it.
function setUp(tris, { at, reach, cubes = 9000, h, cube, top = 12000 }) {
  h = h || (cube ? Math.max(cube, Math.cbrt(volumeOf(tris) / top)) : Math.max(0.3, Math.cbrt(volumeOf(tris) / cubes)));
  const grid = fillGrid(tris, h), { fill, n, lo } = grid;
  const cell = (i, j, k) => i < 0 || j < 0 || k < 0 || i >= n[0] || j >= n[1] || k >= n[2] ? -1 : i + n[0] * (j + n[1] * k);
  const nodeId = new Int32Array((n[0] + 1) * (n[1] + 1) * (n[2] + 1)).fill(-1);
  const cells = [], corners = [], spots = [];
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
    if (fill[cell(i, j, k)] < 0.12) continue;
    cells.push([i, j, k]);
    for (const c of CORNERS) {
      const q = i + c[0] + (n[0] + 1) * (j + c[1] + (n[1] + 1) * (k + c[2]));
      if (nodeId[q] < 0) { nodeId[q] = spots.length / 3; spots.push(lo[0] + (i + c[0]) * h, lo[1] + (j + c[1]) * h, lo[2] + (k + c[2]) * h); }
      corners.push(nodeId[q]);
    }
  }
  const count = spots.length / 3, held = new Uint8Array(count);
  for (let i = 0; i < count; i++) if (Math.abs(spots[3 * i + 2]) < 0.55 * h) held[i] = 1;
  // Only what is joined to the held side can carry load; loose crumbs would make the sums blow up.
  const group = new Int32Array(count).map((_, i) => i), root = (i) => { while (group[i] !== i) i = group[i] = group[group[i]]; return i; };
  for (let e = 0; e < cells.length; e++) for (let c = 1; c < 8; c++) group[root(corners[8 * e + c])] = root(corners[8 * e]);
  const anchored = new Set(); for (let i = 0; i < count; i++) if (held[i]) anchored.add(root(i));
  for (let i = 0; i < count; i++) if (!anchored.has(root(i))) held[i] = 1;
  return grab({ grid, h, cells, corners: Int32Array.from(corners), count, held, spots, loose: Uint8Array.from(held, (_, i) => !anchored.has(root(i))) }, at, reach);
}

// The same part pulled over a patch of surface around another spot.
function grab(m, at, reach) {
  const { count, held, loose, spots } = m, seen = new Uint8Array(count), pulled = []; for (const c of m.corners) seen[c]++;
  let nearest = -1, gap = Infinity;
  for (let i = 0; i < count; i++) {
    if (seen[i] === 8 || (held[i] && !loose[i])) continue; const far = Math.hypot(spots[3 * i] - at[0], spots[3 * i + 1] - at[1], spots[3 * i + 2] - at[2]);
    if (far < reach) pulled.push(i); if (far < gap) { gap = far; nearest = i; }
  }
  if (!pulled.length && nearest >= 0) pulled.push(nearest);
  return { ...m, pulled: pulled.filter((i) => !loose[i]) };
}

// The same part with the load resting on a stretch of its surface, { from, to }, instead of pulling at one spot.
function rest(m, { from, to }) {
  const near = new Uint8Array(m.count), pulled = []; for (const c of m.corners) near[c]++;
  for (let i = 0; i < m.count; i++) if (!m.held[i] && near[i] < 8 && from.every((v, a) => m.spots[3 * i + a] >= v && m.spots[3 * i + a] <= to[a])) pulled.push(i);
  return { ...m, pulled, spread: true };
}

// The same part with a round weight lying against it, { at, r, normal }: `normal` points out of the surface under the weight.
function press(m, { at, r, normal }) {
  const near = new Uint8Array(m.count), pulled = [], axis = [0, 1, 2].reduce((x, y) => (Math.abs(normal[y]) > Math.abs(normal[x]) ? y : x)); for (const c of m.corners) near[c]++;
  for (let i = 0; i < m.count; i++) {
    if (m.held[i] || near[i] > 7) continue; const d = [0, 1, 2].map((a) => m.spots[3 * i + a] - at[a]), out = d[0] * normal[0] + d[1] * normal[1] + d[2] * normal[2];
    if (Math.abs(out) < 1.1 * m.h && Math.hypot(...d.map((v, a) => v - out * normal[a])) < r) pulled.push(i);
  }
  return { ...(pulled.length ? { ...m, pulled } : grab(m, at, r)), spread: true, pressed: axis };
}

// The load that goes with one way of pulling or pressing.
const aim = (m, { reach, rests, weight, lean, grabs = {} }, pull) => (pull === 'top' ? press(m, weight) : pull === 'lean' ? press(m, lean) : rests && pull === 'down' ? rest(m, rests) : grabs[pull] ? grab(m, grabs[pull].at, reach) : m);

function solve(m, dir) { // corner movements for a 1 kg pull
  const N = 3 * m.count, { K } = cubeStiffness(m.h), E = m.cells.length, c = m.corners, { fill, n } = m.grid;
  const full = Float64Array.from(m.cells, ([i, j, k]) => Math.min(1, fill[i + n[0] * (j + n[1] * k)])), diag = new Float64Array(N);
  for (let e = 0; e < E; e++) for (let a = 0; a < 24; a++) diag[3 * c[8 * e + ((a / 3) | 0)] + a % 3] += K[25 * a] * full[e];
  const u = new Float64Array(N), r = new Float64Array(N), z = new Float64Array(N), p = new Float64Array(N), q = new Float64Array(N), v = new Float64Array(24);
  for (const i of m.pulled) for (let a = 0; a < 3; a++) r[3 * i + a] = dir[a] * GRAVITY / m.pulled.length;
  let rz = 0, r0 = 0; for (let i = 0; i < N; i++) { z[i] = r[i] / diag[i]; p[i] = z[i]; rz += r[i] * z[i]; r0 += r[i] * r[i]; }
  let steps = 0;
  for (; steps < 6000; steps++) {
    q.fill(0);
    for (let e = 0; e < E; e++) {
      const o = 8 * e, f = full[e];
      for (let k = 0; k < 8; k++) { const b = 3 * c[o + k]; v[3 * k] = p[b]; v[3 * k + 1] = p[b + 1]; v[3 * k + 2] = p[b + 2]; }
      for (let k = 0; k < 8; k++) {
        let s0 = 0, s1 = 0, s2 = 0; const a = 72 * k;
        for (let l = 0; l < 24; l++) { const w = v[l]; s0 += K[a + l] * w; s1 += K[a + 24 + l] * w; s2 += K[a + 48 + l] * w; }
        const b = 3 * c[o + k]; q[b] += f * s0; q[b + 1] += f * s1; q[b + 2] += f * s2;
      }
    }
    for (let i = 0; i < m.count; i++) if (m.held[i]) q[3 * i] = q[3 * i + 1] = q[3 * i + 2] = 0;
    let pq = 0; for (let i = 0; i < N; i++) pq += p[i] * q[i];
    const go = rz / pq; let rr = 0, next = 0;
    for (let i = 0; i < N; i++) { u[i] += go * p[i]; r[i] -= go * q[i]; z[i] = r[i] / diag[i]; rr += r[i] * r[i]; next += r[i] * z[i]; }
    if (rr < 1e-8 * r0) break;
    const on = next / rz; rz = next; for (let i = 0; i < N; i++) p[i] = z[i] + on * p[i];
  }
  return { u, steps };
}

function stresses(m, u) {
  const { D } = cubeStiffness(m.h), B = strainMatrix(m.h), out = new Float32Array(6 * m.cells.length), eps = new Float64Array(6);
  for (let e = 0; e < m.cells.length; e++) {
    for (let k = 0; k < 6; k++) { let s = 0; for (let c = 0; c < 8; c++) { const q = 3 * m.corners[8 * e + c]; s += B[k][3 * c] * u[q] + B[k][3 * c + 1] * u[q + 1] + B[k][3 * c + 2] * u[q + 2]; } eps[k] = s; }
    for (let k = 0; k < 6; k++) { let s = 0; for (let l = 0; l < 6; l++) s += D[k][l] * eps[l]; out[6 * e + k] = s; }
  }
  return out; // xx yy zz xy yz zx
}

function average(m, s, scale = 1) {
  const blur = BLUR / scale;
  const { n, fill } = m.grid, id = new Int32Array(n[0] * n[1] * n[2]).fill(-1), out = new Float32Array(s.length), w = Math.floor(blur / m.h), near = [];
  m.cells.forEach(([i, j, k], e) => { id[i + n[0] * (j + n[1] * k)] = e; });
  for (let c = -w; c <= w; c++) for (let b = -w; b <= w; b++) for (let a = -w; a <= w; a++) if (Math.hypot(a, b, c) * m.h <= blur) near.push([a, b, c]);
  m.cells.forEach(([i, j, k], e) => {
    let sum = 0;
    for (const [a, b, c] of near) {
      const x = i + a, y = j + b, z = k + c; if (x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2]) continue;
      const q = x + n[0] * (y + n[1] * z), o = id[q]; if (o < 0) continue;
      sum += fill[q]; for (let l = 0; l < 6; l++) out[6 * e + l] += fill[q] * s[6 * o + l];
    }
    for (let l = 0; l < 6; l++) out[6 * e + l] /= sum;
  });
  return out;
}

function mostPull(a, b, c, d, e, f) { // largest principal stress, closed form for a symmetric 3 x 3
  const mean = (a + b + c) / 3, off = d * d + e * e + f * f, spread = Math.sqrt(((a - mean) ** 2 + (b - mean) ** 2 + (c - mean) ** 2 + 2 * off) / 6);
  if (spread < 1e-12) return mean;
  const A = (a - mean) / spread, G = (b - mean) / spread, C = (c - mean) / spread, x = d / spread, y = e / spread, z = f / spread;
  const det = (A * (G * C - y * y) - x * (x * C - y * z) + z * (x * y - G * z)) / 2;
  return mean + 2 * spread * Math.cos(Math.acos(Math.max(-1, Math.min(1, det))) / 3);
}

function supportFor(m, axis, up) { // cubes of air under anything steeper than 45 degrees
  const { fill, n } = m.grid, o = [0, 1, 2].filter((a) => a !== axis), columns = []; let air = 0;
  const has = (q) => q.every((v, a) => v >= 0 && v < n[a]) && fill[q[0] + n[0] * (q[1] + n[1] * q[2])] > 0.5;
  for (let i = 0; i < n[o[0]]; i++) for (let j = 0; j < n[o[1]]; j++) {
    let need = false, run = null;
    for (let k = n[axis] - 1; k >= 0; k--) {
      const q = [0, 0, 0]; q[o[0]] = i; q[o[1]] = j; q[axis] = up ? k : n[axis] - 1 - k;
      if (has(q)) {
        need = false; run = null; const below = [...q]; below[axis] -= up ? 1 : -1;
        if (k > 0 && !has(below)) { need = true; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = [...below]; t[o[0]] += a; t[o[1]] += b; if (has(t)) need = false; } }
      } else if (need) { air++; if (!run) columns.push(run = { i, j, from: q[axis], to: q[axis] }); run.to = q[axis]; }
    }
  }
  return { air, columns };
}

function layOut(m, axis) { // on the printer: the better of the two ways round, and its supports
  const both = [true, false].map((up) => ({ up, ...supportFor(m, axis, up) })), pick = both[1].air < both[0].air ? both[1] : both[0], { lo } = m.grid;
  const mid = (a, v) => +(lo[a] + (v + 0.5) * m.h).toFixed(2), o = [0, 1, 2].filter((a) => a !== axis);
  return {
    flip: !pick.up, support: pick.air * m.h ** 3 * PLA.density * SUPPORT_FILL,
    columns: pick.columns.filter((c) => (c.i + c.j) % 2 === 0).map((c) => { const a = [0, 0, 0], b = [0, 0, 0]; a[o[0]] = b[o[0]] = mid(o[0], c.i); a[o[1]] = b[o[1]] = mid(o[1], c.j); a[axis] = mid(axis, c.from); b[axis] = mid(axis, c.to); return [...a, ...b]; }),
  };
}

// `scale` answers for the same part printed that many times bigger: the stress drops with its square, and only the averaging has to be redone.
function judge(m, raw, scale = 1) { // what each way up holds, where it breaks, and how close every cube is to breaking
  const { n, lo, fill } = m.grid, E = m.cells.length, nearPull = new Uint8Array(E), isPulled = new Uint8Array(m.count), out = {}, s = average(m, raw, scale);
  for (const i of m.pulled) isPulled[i] = 1;
  for (let e = 0; e < 8 * E; e++) if (isPulled[m.corners[e]]) nearPull[(e / 8) | 0] = 1; // the hand pressing on the surface, not the part failing
  const index = ([i, j, k]) => i + n[0] * (j + n[1] * k);
  for (const [way, axis] of Object.entries(WAYS)) {
    const near = new Float32Array(E); let worst = { v: 1e-9, e: 0, split: false, crushed: false };
    for (let e = 0; e < E; e++) {
      const a = s[6 * e], b = s[6 * e + 1], c = s[6 * e + 2], d = s[6 * e + 3], f = s[6 * e + 4], g = s[6 * e + 5];
      const [across, s1, s2] = axis === 0 ? [a, d, g] : axis === 1 ? [b, d, f] : [c, f, g];
      const joint = Math.hypot(Math.max(0, across), s1, s2) / PLA.between, plastic = mostPull(a, b, c, d, f, g) / PLA.inLayer, crush = m.pressed === undefined ? 0 : mostPull(-a, -b, -c, -d, -f, -g) / PLA.crush;
      near[e] = Math.max(joint, plastic, crush);
      if (near[e] > worst.v && (m.spread || !nearPull[e]) && fill[index(m.cells[e])] > 0.5) worst = { v: near[e], e, split: joint > plastic && joint > crush, crushed: crush > joint && crush > plastic };
    }
    // Where to draw the break: along the layer, or across the direction the plastic is stretched most.
    const q = 6 * worst.e, along = worst.split ? axis : worst.crushed ? m.pressed : [0, 1, 2].reduce((x, y) => (s[q + y] > s[q + x] ? y : x)), at = m.cells[worst.e];
    out[way] = { kg: scale ** 2 / worst.v, split: worst.split, crushed: worst.crushed, axis: along, ...breakAway(m, along, at), near: near.map((v) => v / worst.v) };
  }
  return out;

  function breakAway(mod, along, spot) { // the piece that comes off: everything still joined to the pull, on its side of the break
    const start = mod.cells.filter((_, e) => nearPull[e]), mean = start.reduce((t, c) => t + c[along], 0) / start.length, side = (mod.spread && along === 2) || mean >= spot[along] ? 1 : -1; // a load spread both sides of the break: the piece away from the wall comes off
    const ok = new Set(mod.cells.filter((c) => (c[along] - spot[along]) * side >= 0).map(index)), todo = start.filter((c) => ok.has(index(c))), min = [...n], max = [0, 0, 0];
    todo.forEach((c) => ok.delete(index(c)));
    while (todo.length) {
      const c = todo.pop(); c.forEach((v, a) => { min[a] = Math.min(min[a], v); max[a] = Math.max(max[a], v); });
      for (let a = 0; a < 3; a++) for (const t of [-1, 1]) { const w = [...c]; w[a] += t; if (w[a] >= 0 && w[a] < n[a] && ok.delete(index(w))) todo.push(w); }
    }
    const pad = 0.6;
    return { side, at: lo.map((v, a) => v + (spot[a] + 0.5) * mod.h), box: [min.map((v, a) => lo[a] + (v - pad) * mod.h), max.map((v, a) => lo[a] + (v + 1 + pad) * mod.h)] };
  }
}

// Per-cube values as a dense block the graphics card can sample: movement x, y, z and closeness to breaking.
function picture(m, u, near) {
  const { n } = m.grid, size = n[0] * n[1] * n[2], out = new Float32Array(4 * size), known = new Uint8Array(size);
  m.cells.forEach(([i, j, k], e) => {
    const q = i + n[0] * (j + n[1] * k); known[q] = 1; out[4 * q + 3] = near[e];
    for (let c = 0; c < 8; c++) for (let a = 0; a < 3; a++) out[4 * q + a] += u[3 * m.corners[8 * e + c] + a] / 8;
  });
  for (let pass = 0; pass < 2; pass++) { // carry values one cube past the surface so edges don't fade
    const was = known.slice();
    for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
      const q = i + n[0] * (j + n[1] * k); if (was[q]) continue; let hits = 0; const sum = [0, 0, 0, 0];
      for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const x = i + a, y = j + b, z = k + c; if (x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2]) continue;
        const w = x + n[0] * (y + n[1] * z); if (was[w]) { hits++; for (let l = 0; l < 4; l++) sum[l] += out[4 * w + l]; }
      }
      if (hits) { known[q] = 1; for (let l = 0; l < 4; l++) out[4 * q + l] = sum[l] / hits; }
    }
  }
  return out;
}

function describe(m, tris) {
  const { fill, n } = m.grid; let thin = 0, whole = 0; // cubes with air on both sides: a wall one cube thick
  for (const [i, j, k] of m.cells) {
    const at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2] ? 0 : fill[x + n[0] * (y + n[1] * z)]);
    if (at(i, j, k) < 0.5) continue; whole++;
    if ((at(i - 1, j, k) < 0.5 && at(i + 1, j, k) < 0.5) || (at(i, j - 1, k) < 0.5 && at(i, j + 1, k) < 0.5) || (at(i, j, k - 1) < 0.5 && at(i, j, k + 1) < 0.5)) thin++;
  }
  const ways = {}; for (const [way, axis] of Object.entries(WAYS)) ways[way] = layOut(m, axis);
  return { grams: volumeOf(tris) * PLA.density, ways, thin: whole ? thin / whole : 1, leaky: m.grid.leaky, cubes: m.cells.length, joined: m.pulled.length > 0, grid: { n, lo: m.grid.lo, h: m.h } };
}

if (typeof module !== 'undefined') module.exports = { PLA, PULLS, WAYS, GRAVITY, volumeOf, boundsOf, setUp, grab, rest, press, aim, solve, stresses, judge, describe, picture };
else {
  self.onmessage = ({ data }) => {
    const { job, tris, weight, lean, order, scales = [] } = data; // scales: [name, times bigger] for each other size of your own part
    try {
      const m = setUp(tris, data), about = describe(m, tris);
      self.postMessage({ job, about });
      if (!about.joined) return;
      for (const pull of order) {
        const load = aim(m, data, pull), { u } = solve(load, pull === 'top' ? weight.normal.map((v) => -v) : pull === 'lean' ? lean.normal.map((v) => -v * lean.normal[2]) /* only this much of a leaning weight pushes on the slope */ : PULLS[pull] || PULLS.down), raw = stresses(m, u), holds = judge(load, raw), fields = {}, sizes = {}; let most = 0;
        const done = {}; // scales that average over the same cubes share one answer
        for (const [name, k] of scales) { const near = Array.from({ length: 400 }, (_, d) => Math.sqrt(d) * m.h <= BLUR / k).lastIndexOf(true), h = (done[near] ??= { k, holds: judge(load, raw, k) }); sizes[name] = Object.fromEntries(Object.keys(h.holds).map((w) => [w, h.holds[w].kg * (k / h.k) ** 2])); }
        for (let i = 0; i < u.length; i += 3) most = Math.max(most, Math.hypot(u[i], u[i + 1], u[i + 2]));
        const give = [0, 1, 2].map((a) => load.pulled.reduce((t, i) => t + u[3 * i + a], 0) / load.pulled.length / most); // how far the loaded spot moves, next to the spot that moves most
        for (const way in holds) { fields[way] = picture(m, u, holds[way].near); delete holds[way].near; }
        self.postMessage({ job, pull, sizes, holds, fields, most, give }, Object.values(fields).map((f) => f.buffer));
      }
    } catch (e) { self.postMessage({ job, failed: String(e.message || e) }); }
  };
}
