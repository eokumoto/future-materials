// Linear elastic finite elements on a voxel grid: 8-node bricks, matrix-free conjugate gradients.
function elementStiffness(E, nu, h) {
  const c = E / ((1 + nu) * (1 - 2 * nu));
  const D = [];
  for (let i = 0; i < 6; i++) { D.push(new Float64Array(6)); }
  for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) D[i][j] = c * (i === j ? 1 - nu : nu); D[i + 3][i + 3] = c * (1 - 2 * nu) / 2; }
  const K = new Float64Array(576), g = 1 / Math.sqrt(3);
  for (const a of [-g, g]) for (const b of [-g, g]) for (const d of [-g, g]) {
    const B = strainMatrix(a, b, d, h), w = h * h * h / 8;
    for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) {
      let s = 0;
      for (let k = 0; k < 6; k++) { if (!B[k][i]) continue; for (let l = 0; l < 6; l++) s += B[k][i] * D[k][l] * B[l][j]; }
      K[i * 24 + j] += s * w;
    }
  }
  return { K, D };
}
const CORNERS = []; for (let i = 0; i < 8; i++) CORNERS.push([i & 1, (i >> 1) & 1, (i >> 2) & 1]);
function strainMatrix(r, s, t, h) {
  const B = []; for (let i = 0; i < 6; i++) B.push(new Float64Array(24));
  CORNERS.forEach((c, n) => {
    const a = 2 * c[0] - 1, b = 2 * c[1] - 1, d = 2 * c[2] - 1, f = 1 / (4 * h);
    const dx = a * (1 + b * s) * (1 + d * t) * f, dy = b * (1 + a * r) * (1 + d * t) * f, dz = d * (1 + a * r) * (1 + b * s) * f;
    B[0][3 * n] = dx; B[1][3 * n + 1] = dy; B[2][3 * n + 2] = dz;
    B[3][3 * n] = dy; B[3][3 * n + 1] = dx;
    B[4][3 * n + 1] = dz; B[4][3 * n + 2] = dy;
    B[5][3 * n] = dz; B[5][3 * n + 2] = dx;
  });
  return B;
}
// solid(x,y,z): is this point material. fixed / loaded: node tests in mm. force: total newtons [fx,fy,fz].
function solve({ box, h, solid, fixed, loaded, forces, E = 2300, nu = 0.35 }) {
  const nx = Math.round((box[1] - box[0]) / h), ny = Math.round((box[3] - box[2]) / h), nz = Math.round((box[5] - box[4]) / h);
  const nid = new Int32Array((nx + 1) * (ny + 1) * (nz + 1)).fill(-1), at = (i, j, k) => i + (nx + 1) * (j + (ny + 1) * k);
  const els = [], centres = [], pos = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = [box[0] + (i + .5) * h, box[2] + (j + .5) * h, box[4] + (k + .5) * h];
    if (!solid(...c)) continue;
    const e = CORNERS.map(o => {
      const q = at(i + o[0], j + o[1], k + o[2]);
      if (nid[q] < 0) { nid[q] = pos.length; pos.push([box[0] + (i + o[0]) * h, box[2] + (j + o[1]) * h, box[4] + (k + o[2]) * h]); }
      return nid[q];
    });
    els.push(e); centres.push(c);
  }
  const N = pos.length * 3, { K, D } = elementStiffness(E, nu, h);
  const el = Int32Array.from(els.flat()), free = new Uint8Array(N).fill(1), load = [];
  pos.forEach((p, n) => { if (fixed(p)) free[3 * n] = free[3 * n + 1] = free[3 * n + 2] = 0; if (loaded(p)) load.push(n); });
  if (!load.length) throw new Error('no loaded nodes');
  const diag = new Float64Array(N);
  for (let e = 0; e < els.length; e++) for (let a = 0; a < 24; a++) diag[3 * el[8 * e + (a / 3 | 0)] + a % 3] += K[a * 25];
  const mul = (u, out) => {
    out.fill(0); const ue = new Float64Array(24);
    for (let e = 0; e < els.length; e++) {
      for (let n = 0; n < 8; n++) { const q = 3 * el[8 * e + n]; ue[3 * n] = u[q]; ue[3 * n + 1] = u[q + 1]; ue[3 * n + 2] = u[q + 2]; }
      for (let a = 0; a < 24; a++) { let s = 0; const r = a * 24; for (let b = 0; b < 24; b++) s += K[r + b] * ue[b]; out[3 * el[8 * e + (a / 3 | 0)] + a % 3] += s; }
    }
    for (let i = 0; i < N; i++) if (!free[i]) out[i] = 0;
  };
  const Bc = strainMatrix(0, 0, 0, h);
  const fields = forces.map(F => {
    const u = new Float64Array(N), r = new Float64Array(N), z = new Float64Array(N), Ap = new Float64Array(N);
    for (const n of load) for (let a = 0; a < 3; a++) if (free[3 * n + a]) r[3 * n + a] = F[a] / load.length;
    let rz = 0, r0 = 0; const p = new Float64Array(N);
    for (let i = 0; i < N; i++) { z[i] = r[i] / diag[i]; p[i] = z[i]; rz += r[i] * z[i]; r0 += r[i] * r[i]; }
    let it = 0;
    for (; it < 8000; it++) {
      mul(p, Ap); let pAp = 0; for (let i = 0; i < N; i++) pAp += p[i] * Ap[i];
      const al = rz / pAp; let rr = 0, rz2 = 0;
      for (let i = 0; i < N; i++) { u[i] += al * p[i]; r[i] -= al * Ap[i]; z[i] = r[i] / diag[i]; rr += r[i] * r[i]; rz2 += r[i] * z[i]; }
      if (rr < 1e-10 * r0) break;
      const be = rz2 / rz; rz = rz2; for (let i = 0; i < N; i++) p[i] = z[i] + be * p[i];
    }
    const stress = els.map(e => {
      const eps = new Float64Array(6), s = new Float64Array(6);
      for (let k = 0; k < 6; k++) for (let n = 0; n < 8; n++) for (let a = 0; a < 3; a++) eps[k] += Bc[k][3 * n + a] * u[3 * e[n] + a];
      for (let k = 0; k < 6; k++) for (let l = 0; l < 6; l++) s[k] += D[k][l] * eps[l];
      return s; // xx yy zz xy yz zx
    });
    let def = 0; for (const n of load) for (let a = 0; a < 3; a++) def += u[3 * n + a] * F[a] / Math.hypot(...F) / load.length;
    return { stress, deflection: def, iterations: it };
  });
  return { centres, fields };
}
module.exports = { solve };
