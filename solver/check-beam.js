// Check the solver against the textbook cantilever: 10 x 10 x 60 mm, 10 N at the tip.
const { solve } = require('./fem');
for (const h of [2.5, 1.25]) {
  const r = solve({ box: [0, 10, 0, 10, 0, 60], h, solid: () => true, fixed: p => p[2] === 0, loaded: p => p[2] === 60, forces: [[0, -10, 0]] });
  const I = 1e4 / 12, tip = 10 * 60 ** 3 / (3 * 2300 * I) + 10 * 60 * 6 / 5 / (2300 / 2.7 * 100);
  let worst = 0; r.centres.forEach((c, i) => { if (Math.abs(c[2] - 30) < h) { const M = 10 * (60 - c[2]), want = M * (c[1] - 5) / I, got = r.fields[0].stress[i][2]; if (Math.abs(c[1] - 5) > 4 - h / 2) worst = Math.max(worst, Math.abs(got / want - 1)); } });
  console.log(`h=${h} mm  tip deflection ${r.fields[0].deflection.toFixed(4)} vs ${tip.toFixed(4)} mm;  bending stress error mid-beam ${(100 * worst).toFixed(1)}%`);
}
