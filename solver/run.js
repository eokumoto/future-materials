// Solve every part and pull, then work out what each print position would hold.
const fs = require('fs'), { PARTS, inside, bounds } = require('./shapes'), { solve } = require('./fem');
// Printed PLA, 100% infill, Prusament PLA datasheet: 51 MPa within a layer, 17 MPa between layers.
const IN_LAYER = 51, BETWEEN = 17, DENSITY = 1.24e-3, SUPPORT_FILL = 0.15, G = 9.81;
const PULLS = { down: [0, -1, 0], out: [0, 0, 1], side: [1, 0, 0] };
const h = +process.argv[2] || 1.25, out = {};
const mat = s => [[s[0], s[3], s[5]], [s[3], s[1], s[4]], [s[5], s[4], s[2]]];
function topPrincipal(s) { // largest eigenvalue + vector, Jacobi rotations
  const a = mat(s), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let n = 0; n < 30; n++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(a[p][q]) < 1e-14) continue;
    const t = .5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]), c = Math.cos(t), d = Math.sin(t);
    for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - d * y; a[k][q] = d * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - d * y; a[q][k] = d * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - d * y; v[k][q] = d * x + c * y; }
  }
  let m = 0; for (let k = 1; k < 3; k++) if (a[k][k] > a[m][m]) m = k;
  return { value: a[m][m], dir: v.map(r => r[m]) };
}
function support(p, axis, sign) { // empty space under anything steeper than 45 degrees, in mm3
  const b = bounds(p), s = 1.25, n = [0, 1, 2].map(i => Math.round((b[2 * i + 1] - b[2 * i]) / s)), o = [0, 1, 2].filter(i => i !== axis);
  const has = q => q.every((v, i) => v >= 0 && v < n[i]) && inside(p, ...q.map((v, i) => b[2 * i] + (v + .5) * s));
  let cells = 0;
  for (let i = 0; i < n[o[0]]; i++) for (let j = 0; j < n[o[1]]; j++) {
    let need = false;
    for (let k = n[axis] - 1; k >= 0; k--) {
      const q = [0, 0, 0]; q[o[0]] = i; q[o[1]] = j; q[axis] = sign > 0 ? k : n[axis] - 1 - k;
      if (has(q)) {
        const d = [...q]; d[axis] -= sign; need = false;
        if (k > 0 && !has(d)) { need = true; for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const e = [...d]; e[o[0]] += a; e[o[1]] += c; if (has(e)) need = false; } }
      } else if (need) cells++;
    }
  }
  return cells * s ** 3;
}
for (const [name, p] of Object.entries(PARTS)) {
  const box = bounds(p), t = Date.now();
  const r = solve({ box, h, solid: (x, y, z) => inside(p, x, y, z), fixed: q => q[2] === 0,
    loaded: q => p.pull.every((v, i) => i % 2 ? q[i >> 1] <= v : q[i >> 1] >= v), forces: Object.values(PULLS).map(f => f.map(v => v * G)) }); // 1 kg
  out[name] = { grams: +(r.centres.length * h ** 3 * DENSITY).toFixed(1), poses: {}, holds: {} };
  [['side', 0], ['stand', 1], ['back', 2]].forEach(([pose, ax]) => {
    const up = support(p, ax, 1), dn = support(p, ax, -1), best = Math.min(up, dn);
    out[name].poses[pose] = { flip: dn < up, support: +(best * DENSITY * SUPPORT_FILL).toFixed(1) };
  });
  Object.keys(PULLS).forEach((pull, f) => {
    out[name].holds[pull] = {};
    const st = r.fields[f].stress, pr = st.map(topPrincipal);
    [['side', 0], ['stand', 1], ['back', 2]].forEach(([pose, ax]) => {
      let worst = { v: 0 };
      st.forEach((s, i) => {
        const m = mat(s), n = Math.max(0, m[ax][ax]), o = [0, 1, 2].filter(k => k !== ax), sh = Math.hypot(m[ax][o[0]], m[ax][o[1]]);
        const a = Math.hypot(n, sh) / BETWEEN, b = pr[i].value / IN_LAYER;
        if (a > worst.v) worst = { v: a, at: r.centres[i], n: [0, 1, 2].map(k => +(k === ax)), layers: true };
        if (b > worst.v) worst = { v: b, at: r.centres[i], n: pr[i].dir.map(x => +x.toFixed(2)), layers: false };
      });
      out[name].holds[pull][pose] = { kg: +(1 / worst.v).toFixed(1), split: worst.layers, at: worst.at.map(x => +x.toFixed(1)), n: worst.n };
    });
  });
  console.log(name, r.centres.length, 'bricks', Date.now() - t, 'ms', out[name].grams + ' g', JSON.stringify(out[name].poses));
  for (const k in PULLS) console.log('  ', k, Object.entries(out[name].holds[k]).map(([a, b]) => `${a} ${b.kg}kg ${b.split ? 'layers' : 'solid'} @${b.at} n${b.n}`).join(' | '));
}
if (process.argv[3]) fs.writeFileSync(process.argv[3], 'const RESULTS = ' + JSON.stringify(out) + ';\n');
