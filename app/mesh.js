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

// Where a round weight sits: on the spot itself if that faces up, or else on top of the part right above it. `up` is the axis that points up.
// Its radius is as big as fits without running into the part or the wall.
MESH.seat = (tris, at, normal, up, onWall) => {
  const [b, c] = [0, 1, 2].filter((a) => a !== up), top = [...at], half = [b, c].map((a) => { let lo = Infinity, hi = -Infinity; for (let i = a; i < tris.length; i += 3) { lo = Math.min(lo, tris[i]); hi = Math.max(hi, tris[i]); } return (hi - lo) / 2; });
  if (normal[up] < 0.5) {
    top[b] -= normal[b] * 0.6; top[c] -= normal[c] * 0.6; const y = top[b] + 0.0131, z = top[c] + 0.0173;
    for (let i = 0; i < tris.length; i += 9) {
      const p = [0, 3, 6].map((k) => [tris[i + k + b] - y, tris[i + k + c] - z]), w = [0, 1, 2].map((k) => { const m = p[(k + 1) % 3], n = p[(k + 2) % 3]; return m[0] * n[1] - m[1] * n[0]; }), sum = w[0] + w[1] + w[2];
      if (sum && !w.some((v) => v / sum < 0)) top[up] = Math.max(top[up], (w[0] * tris[i + up] + w[1] * tris[i + 3 + up] + w[2] * tris[i + 6 + up]) / sum);
    }
  }
  let r = Math.min(34, 0.8 * Math.max(...half)); if (onWall) r = Math.min(r, top[2]); const fine = MESH.split(tris, 4);
  for (let i = 0; i < fine.length; i += 3) if (fine[i + up] > top[up] + 1.5) r = Math.min(r, Math.hypot(fine[i + b] - top[b], fine[i + c] - top[c]) - 1);
  return r < 2 ? null : { at: top, r, normal: [0, 1, 2].map((a) => (a === up ? 1 : 0)) }; // null: too steep, or no room
};

// The nearest spot to `at` that faces up and has room for a weight, for when the part is too steep where it was tapped. Null if there isn't one.
MESH.ledge = (tris, at, up, onWall) => {
  const t = MESH.split(tris, 6), found = [], normal = [0, 0, 0]; normal[up] = 1;
  for (let i = 0; i < t.length; i += 9) {
    const a = [0, 1, 2].map((k) => t[i + 3 + k] - t[i + k]), b = [0, 1, 2].map((k) => t[i + 6 + k] - t[i + k]), n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], size = Math.hypot(...n);
    if (size > 0.1 && n[up] / size > 0.95) { const p = [0, 1, 2].map((k) => (t[i + k] + t[i + 3 + k] + t[i + 6 + k]) / 3); found.push([Math.hypot(...p.map((v, k) => v - at[k])), p]); }
  }
  for (const [, p] of found.sort((a, b) => a[0] - b[0]).slice(0, 30)) { const s = MESH.seat(tris, p, normal, up, onWall); if (s) return s; }
  return null;
};

// Where something would lean on a part that stands on a table (z up): the slope that was tapped, or else the biggest flat slope. Null if there isn't one.
MESH.lean = (tris, at, normal) => {
  const slopes = (z) => z > 0.12 && z < 0.9, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < tris.length; i++) { lo[i % 3] = Math.min(lo[i % 3], tris[i]); hi[i % 3] = Math.max(hi[i % 3], tris[i]); }
  if (!slopes(normal[2])) {
    const t = MESH.split(tris, 6), flats = new Map(), [w, d, h] = hi.map((v, a) => v - lo[a]);
    for (let i = 0; i < t.length; i += 9) {
      const a = [0, 1, 2].map((k) => t[i + 3 + k] - t[i + k]), b = [0, 1, 2].map((k) => t[i + 6 + k] - t[i + k]), c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], size = Math.hypot(...c), n = c.map((v) => v / size);
      if (!(size > 1e-6) || !slopes(n[2])) continue; const p = [0, 1, 2].map((k) => (t[i + k] + t[i + 3 + k] + t[i + 6 + k]) / 3), key = [...n.map((v) => Math.round(v * 20)), Math.round((p[0] * n[0] + p[1] * n[1] + p[2] * n[2]) / 3)].join();
      const f = flats.get(key) || { n, area: 0, sum: [0, 0, 0], spots: [] }; f.area += size / 2; f.sum = f.sum.map((v, k) => v + p[k] * size / 2); f.spots.push(p); flats.set(key, f);
    }
    const best = [...flats.values()].sort((a, b) => b.area - a.area)[0]; if (!best || best.area < 0.15 * Math.max(w * d, w * h, d * h)) return null;
    const mid = best.sum.map((v) => v / best.area), far = (p) => Math.hypot(...p.map((v, k) => v - mid[k])); normal = best.n; at = best.spots.reduce((a, b) => (far(b) < far(a) ? b : a));
  }
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...normal), new THREE.Vector3(0, 0, 1)), v = new THREE.Vector3(), turned = new Float32Array(tris.length); // lay the slope flat to see how big a weight fits
  for (let i = 0; i < tris.length; i += 3) v.set(tris[i], tris[i + 1], tris[i + 2]).applyQuaternion(q).toArray(turned, i);
  const seat = MESH.seat(turned, v.set(...at).applyQuaternion(q).toArray(), [0, 0, 1], 2, false); return seat && seat.r >= 4 ? { at, r: seat.r, normal } : null;
};
