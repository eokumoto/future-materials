// Turns plain triangles into a mesh the page can light, bend and cut.
const MESH = {
  // Splits long edges so the part can bend smoothly on screen.
  split(tris, most = 5, limit = 90000) {
    let list = tris;
    for (let round = 0; round < 7 && list.length / 9 < limit; round++) {
      const out = []; let cut = false;
      for (let i = 0; i < list.length; i += 9) {
        const p = [0, 3, 6].map((o) => [list[i + o], list[i + o + 1], list[i + o + 2]]), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        const d = [far(p[0], p[1]), far(p[1], p[2]), far(p[2], p[0])], k = d.indexOf(Math.max(...d));
        if (d[k] <= most) { out.push(...p[0], ...p[1], ...p[2]); continue; }
        const a = p[k], b = p[(k + 1) % 3], c = p[(k + 2) % 3], m = a.map((v, j) => (v + b[j]) / 2); cut = true;
        out.push(...a, ...m, ...c, ...m, ...b, ...c);
      }
      list = out; if (!cut) break;
    }
    return list instanceof Float32Array ? list : Float32Array.from(list);
  },
  // Smooth shading across gentle curves, crisp across real edges.
  normals(t, crease = 0.72) {
    const n = t.length / 9, face = new Float32Array(3 * n), out = new Float32Array(t.length), at = new Map(), smooth = n < 150000;
    for (let i = 0; i < n; i++) {
      const o = 9 * i, a = t[o + 3] - t[o], b = t[o + 4] - t[o + 1], c = t[o + 5] - t[o + 2], d = t[o + 6] - t[o], e = t[o + 7] - t[o + 1], f = t[o + 8] - t[o + 2];
      face[3 * i] = b * f - c * e; face[3 * i + 1] = c * d - a * f; face[3 * i + 2] = a * e - b * d;
      if (smooth) for (let k = 0; k < 3; k++) { const key = `${Math.round(t[o + 3 * k] * 500)},${Math.round(t[o + 3 * k + 1] * 500)},${Math.round(t[o + 3 * k + 2] * 500)}`, l = at.get(key); if (l) l.push(i); else at.set(key, [i]); }
    }
    for (let i = 0; i < n; i++) {
      const u = [face[3 * i], face[3 * i + 1], face[3 * i + 2]], ul = Math.hypot(...u) || 1;
      for (let k = 0; k < 3; k++) {
        const o = 9 * i + 3 * k, s = [0, 0, 0], l = smooth ? at.get(`${Math.round(t[o] * 500)},${Math.round(t[o + 1] * 500)},${Math.round(t[o + 2] * 500)}`) : [i];
        for (const j of l) { const v = [face[3 * j], face[3 * j + 1], face[3 * j + 2]], vl = Math.hypot(...v) || 1; if ((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (ul * vl) > crease) { s[0] += v[0]; s[1] += v[1]; s[2] += v[2]; } }
        const sl = Math.hypot(...s) || 1; out[o] = s[0] / sl; out[o + 1] = s[1] / sl; out[o + 2] = s[2] / sl;
      }
    }
    return out;
  },
  geometry(tris) {
    const g = new THREE.BufferGeometry(), t = MESH.split(tris);
    g.setAttribute('position', new THREE.BufferAttribute(t, 3)); g.setAttribute('normal', new THREE.BufferAttribute(MESH.normals(t), 3)); g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  },
};

// Where the scale's ring goes round the part, so that it's pulled tight along `dir`. `mid` is a point inside the bar it grabs.
// Returns the ring's middle, its size and which way the bar runs, or null if the part is too thick there for a ring.
MESH.grip = (tris, mid, dir) => {
  const wall = (a) => { // how far the plastic goes from `mid` along axis a, both ways
    const b = (a + 1) % 3, c = (a + 2) % 3, out = [Infinity, Infinity], y = mid[b] + 0.0131, z = mid[c] + 0.0173; // a hair off, to miss the triangles' edges
    for (let i = 0; i < tris.length; i += 9) {
      const p = [0, 3, 6].map((k) => [tris[i + k + b] - y, tris[i + k + c] - z]), w = [0, 1, 2].map((k) => { const m = p[(k + 1) % 3], n = p[(k + 2) % 3]; return m[0] * n[1] - m[1] * n[0]; }), sum = w[0] + w[1] + w[2];
      if (!sum || w.some((v) => v / sum < 0)) continue;
      const d = (w[0] * tris[i + a] + w[1] * tris[i + 3 + a] + w[2] * tris[i + 6 + a]) / sum - mid[a], side = d > 0 ? 1 : 0; out[side] = Math.min(out[side], Math.abs(d));
    }
    return out;
  };
  const d = dir.findIndex((v) => v), [e, f] = [0, 1, 2].filter((a) => a !== d), size = [0, 1, 2].map(wall), across = size.map((s) => s[0] + s[1]);
  const along = across[e] > across[f] ? e : f, other = along === e ? f : e, thick = across[d], wide = across[other];
  const r = Math.max(4, (Math.hypot(thick, wide) / 2 + 0.4) / 0.87); if (!(r < 32)) return null;
  const middle = [...mid]; for (const a of [d, other]) middle[a] += (size[a][1] - size[a][0]) / 2; middle[d] += dir[d] * (0.87 * r - thick / 2 - 0.2);
  return { middle, r, along };
};
