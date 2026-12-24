// Part shapes in millimetres. x = left/right, y = up, z = out from the wall (z = 0 is the wall).
// Each solid is a box [x0,x1,y0,y1,z0,z1] or a triangular rib. `pull` is where the load is applied.
const PARTS = {
  hook: {
    boxes: [[-15, 15, -30, 30, 0, 5], [-5, 5, -20, -10, 5, 45], [-5, 5, -10, 5, 35, 45]],
    pull: [-5, 5, -10.1, -9.9, 25, 35],
  },
  bracket: {
    boxes: [[-10, 10, -70, 0, 0, 5], [-10, 10, -5, 0, 5, 75]],
    rib: { x0: -2.5, x1: 2.5, yTop: -5, yBottom: -60, z0: 5, z1: 60 },
    pull: [-10, 10, -0.1, 0.1, 60, 75],
  },
  handle: {
    boxes: [[-50, -40, -5, 5, 0, 25], [40, 50, -5, 5, 0, 25], [-50, 50, -5, 5, 25, 35]],
    pull: [-15, 15, -5, 5, 24.9, 25.1],
  },
  rack: {
    boxes: [[-50, 50, -20, 20, 0, 5], [-35, -25, -5, 5, 5, 45], [-5, 5, -5, 5, 5, 45], [25, 35, -5, 5, 5, 45]],
    pull: [-5, 5, 4.9, 5.1, 30, 42.5],
  },
};
function inside(p, x, y, z) {
  for (const b of p.boxes) if (x > b[0] && x < b[1] && y > b[2] && y < b[3] && z > b[4] && z < b[5]) return true;
  const r = p.rib;
  if (r && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 && y < r.yTop) {
    return y > r.yBottom + (r.yTop - r.yBottom) * (z - r.z0) / (r.z1 - r.z0);
  }
  return false;
}
function bounds(p) {
  const b = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9];
  for (const q of p.boxes) for (let i = 0; i < 3; i++) { b[2 * i] = Math.min(b[2 * i], q[2 * i]); b[2 * i + 1] = Math.max(b[2 * i + 1], q[2 * i + 1]); }
  return b;
}
module.exports = { PARTS, inside, bounds };
