// Reads an STL file (binary or text) into triangles, and turns it so the held side sits against the wall.
const STL = {
  MOST: 400000,
  read(buffer) {
    const view = new DataView(buffer), size = buffer.byteLength;
    if (size < 84) throw new Error('empty');
    const n = view.getUint32(80, true);
    if (84 + 50 * n === size) {
      if (n > STL.MOST) throw new Error('big');
      const out = new Float32Array(9 * n);
      for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) out[9 * i + k] = view.getFloat32(96 + 50 * i + 4 * k, true);
      return STL.check(out);
    }
    const text = new TextDecoder().decode(buffer), out = [], find = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g; let hit;
    if (!/^\s*solid/.test(text)) throw new Error('kind');
    while ((hit = find.exec(text))) { out.push(+hit[1], +hit[2], +hit[3]); if (out.length > 9 * STL.MOST) throw new Error('big'); }
    return STL.check(Float32Array.from(out));
  },
  check(t) {
    if (!t.length || t.length % 9 || !t.every(Number.isFinite)) throw new Error('kind');
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < t.length; i++) { lo[i % 3] = Math.min(lo[i % 3], t[i]); hi[i % 3] = Math.max(hi[i % 3], t[i]); }
    const long = Math.max(...hi.map((v, a) => v - lo[a]));
    if (long < 5 || long > 1000) throw new Error('size');
    const mid = hi.map((v, a) => (v + lo[a]) / 2); for (let i = 0; i < t.length; i++) t[i] -= mid[i % 3];
    return t;
  },
  // `normal` points out of the held side and `spot` lies on it. Afterwards that side is z = 0 and the part reaches towards +z.
  against(t, normal, spot) {
    const len = Math.hypot(...normal), z = normal.map((v) => -v / len), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const pick = [[0, 0, 1], [0, 1, 0], [1, 0, 0]].find((a) => Math.abs(dot(a, z)) < 0.75), y0 = pick.map((v, a) => v - dot(pick, z) * z[a]), yl = Math.hypot(...y0), y = y0.map((v) => v / yl);
    const x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]], out = new Float32Array(t.length), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], base = dot(spot, z);
    for (let i = 0; i < t.length; i += 3) {
      const p = [t[i], t[i + 1], t[i + 2]]; out[i] = dot(p, x); out[i + 1] = dot(p, y); out[i + 2] = dot(p, z) - base;
      for (let a = 0; a < 2; a++) { lo[a] = Math.min(lo[a], out[i + a]); hi[a] = Math.max(hi[a], out[i + a]); }
    }
    for (let i = 0; i < out.length; i += 3) { out[i] -= (lo[0] + hi[0]) / 2; out[i + 1] -= (lo[1] + hi[1]) / 2; if (Math.abs(out[i + 2]) < 1e-3) out[i + 2] = 0; }
    return out;
  },
};
if (typeof module !== 'undefined') module.exports = STL;
