// Checks the solver against textbook beams, and checks that the answers settle as the cubes shrink.
// Run: node solver/check.js
const e = require('../app/engine.js');
const box = (x0, x1, y0, y1, z0, z1) => {
  const p = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  return Float32Array.from([[0, 2, 1], [1, 2, 3], [4, 5, 6], [5, 7, 6], [0, 1, 4], [1, 5, 4], [2, 6, 3], [3, 6, 7], [0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]].flat().flatMap(p));
};
const rod = (r, len, sides = 48) => {
  const t = [], q = (i) => [r * Math.cos(2 * Math.PI * i / sides), r * Math.sin(2 * Math.PI * i / sides)];
  for (let i = 0; i < sides; i++) { const [a, b] = q(i), [c, d] = q(i + 1); t.push(a, b, 0, c, d, 0, a, b, len, c, d, 0, c, d, len, a, b, len, 0, 0, 0, c, d, 0, a, b, 0, 0, 0, len, a, b, len, c, d, len); }
  return Float32Array.from(t);
};
let ok = true;
function beam(name, tris, half, I, area, shear, h) { // 60 mm long, held at one end, 1 kg at the other
  const L = 60, F = e.GRAVITY, m = e.setUp(tris, { at: [0, 0, L], reach: half * 1.5, h });
  m.pulled = m.pulled.filter((i) => m.spots[3 * i + 2] > L - 0.6 * h);
  const { u, steps } = e.solve(m, [0, -1, 0]), s = e.stresses(m, u);
  let sag = 0; for (const i of m.pulled) sag -= u[3 * i + 1] / m.pulled.length;
  const want = F * L ** 3 / (3 * e.PLA.stiffness * I) + F * L / (shear * area * e.PLA.stiffness / (2 * (1 + e.PLA.poisson)));
  let a = 0, b = 0;
  m.cells.forEach((c, i) => { const y = m.grid.lo[1] + (c[1] + .5) * h, z = (c[2] + .5) * h; if (z > 20 && z < 40 && m.grid.fill[c[0] + m.grid.n[0] * (c[1] + m.grid.n[1] * c[2])] > .95) { const w = F * (L - z) * y / I; a += s[6 * i + 2] * w; b += w * w; } });
  const off = 100 * (sag / want - 1), st = 100 * (a / b - 1); if (Math.abs(off) > 12 || Math.abs(st) > 8) ok = false;
  console.log(`${name.padEnd(22)} cube ${h} mm  sag ${sag.toFixed(4)} vs ${want.toFixed(4)} mm (${off.toFixed(1)}%)  bending stress ${st.toFixed(1)}%  ${steps} steps`);
}
for (const h of [2, 1.3]) beam('square 10 x 10', box(-5, 5, -5, 5, 0, 60), 5, 1e4 / 12, 100, 5 / 6, h);
for (const h of [2, 1.3]) beam('round, 10 across', rod(5, 60), 5, Math.PI * 625 / 4, Math.PI * 25, 0.9, h);
console.log(ok ? 'within limits' : 'OUTSIDE LIMITS'); process.exitCode = ok ? 0 : 1;
