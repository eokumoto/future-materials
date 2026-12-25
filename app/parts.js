// The four built-in parts, as triangles in mm. x = left/right, y = up, z = out from the wall (the wall is z = 0).
// `at` is where a pull goes and `reach` how wide a patch it presses on. The scale's ring is drawn round the bar that has `mid` inside it.
// `grabs` moves both for one direction, where a pull that way would take hold of another spot.
// `load` is how the part gets used: a scale pulling at `at`, or a shelf or tools resting on the surface inside `rests`.
const PARTS = (() => {
  const T = typeof THREE === 'undefined' ? require('./three.min.js') : THREE;
  // A closed outline from [a, b, corner radius] points.
  function outline(points) {
    const s = new T.Shape(), n = points.length;
    points.forEach(([a, b, r = 0], i) => {
      const from = points[(i + n - 1) % n], to = points[(i + 1) % n], step = (p) => { const d = Math.hypot(p[0] - a, p[1] - b); return [a + (p[0] - a) * r / d, b + (p[1] - b) * r / d]; };
      const start = r ? step(from) : [a, b]; if (i) s.lineTo(...start); else s.moveTo(...start);
      if (r) s.quadraticCurveTo(a, b, ...step(to));
    });
    s.closePath(); return s;
  }
  const thick = (shape, depth, edge = 1) => new T.ExtrudeGeometry(shape, { depth: depth - 2 * edge, bevelEnabled: true, bevelSize: edge, bevelOffset: -edge, bevelThickness: edge, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, edge);
  const plate = (w, h, d, r, y = 0) => thick(outline([[-w / 2, y - h / 2, r], [w / 2, y - h / 2, r], [w / 2, y + h / 2, r], [-w / 2, y + h / 2, r]]), d);
  const acrossX = (points, width, edge) => thick(outline(points), width, edge).translate(0, 0, -width / 2).rotateY(-Math.PI / 2); // points are [z, y]
  const acrossY = (points, width, edge) => thick(outline(points), width, edge).translate(0, 0, -width / 2).rotateX(Math.PI / 2); // points are [x, z]
  const peg = (x, r, len) => new T.CapsuleGeometry(r, len, 6, 24).rotateX(Math.PI / 2).translate(x, 0, r + len / 2);
  const triangles = (...list) => {
    const flat = list.map((g) => (g.index ? g.toNonIndexed() : g).attributes.position.array), out = new Float32Array(flat.reduce((s, a) => s + a.length, 0));
    let at = 0; for (const a of flat) { out.set(a, at); at += a.length; } return out;
  };
  return {
    hook: {
      name: 'Coat hook', cube: 1.2066, use: 'A coat pulls it down.', load: 'scale', pull: 'down', reach: 6, screws: [[0, 22, 5], [0, 3, 5]],
      ways: { back: 'Flat on its back', side: 'On its side', stand: 'Standing up' },
      at: [0, -12, 30], mid: [0, -17, 30], grabs: { out: { at: [0, -5, 37], mid: [0, -5, 42] } },
      make: () => triangles(plate(30, 62, 5, 7), acrossX([[2, -29, 0], [5, -28, 1], [9, -22, 5], [47, -22, 12], [47, 7, 4.4], [37, 7, 4.4], [37, -12, 6], [10, -12, 5], [5, -5, 1], [2, -4, 0]], 10, 1.5)),
    },
    bracket: { // measured in steps of 1.25 mm, so that the cubes line up with it
      name: 'Shelf bracket', cube: 1.25, top: 26000, use: 'A full shelf sits on top.', load: 'shelf', pull: 'down', pulls: { down: 'Weight on top', hang: 'Pulled down', side: 'Sideways' }, reach: 9,
      ways: { back: 'Flat on its back', side: 'On its side', stand: 'Shelf side down' },
      at: [0, 0, 65], mid: [0, -2.5, 67], rests: { from: [-99, -0.8, 6], to: [99, 9, 98] }, screws: [[-6, -62, 5], [6, -62, 5]],
      make: () => triangles(acrossX([[0, 0, 2], [0, -70, 2], [5, -70, 2], [5, -5, 3], [75, -5, 2], [75, 0, 2]], 20, 0.8), acrossX([[3, -3, 0], [3, -55, 0], [7.5, -55, 3], [41.25, -7.5, 4], [41.25, -3, 0]], 5, 0.4)),
    },
    handle: {
      name: 'Drawer handle', cube: 1.2331, use: 'It gets pulled straight out.', load: 'scale', pull: 'out', at: [0, 0, 26], reach: 9, mid: [0, 0, 30], screws: [],
      ways: { back: 'Face down', side: 'On one end', stand: 'Lying flat' },
      grabs: { side: { at: [40, 0, 16], mid: [46, 0, 16] } },
      make: () => triangles(acrossY([[-52, 0, 0], [-40, 0, 0], [-40, 25, 7], [40, 25, 7], [40, 0, 0], [52, 0, 0], [52, 35, 14], [-52, 35, 14]], 11, 2)),
    },
    rack: {
      name: 'Tool rack', cube: 1.4367, use: 'Tools hang on the pegs.', note: 'This tests one peg.', load: 'tools', pull: 'down', pulls: { down: 'Tools hanging', side: 'Sideways' }, reach: 7, screws: [[-44, 0, 5], [-15, 0, 5], [15, 0, 5], [44, 0, 5]],
      ways: { back: 'Flat on its back', side: 'On one end', stand: 'On its long edge' },
      at: [0, 0, 36], mid: [0, 0, 36], grabs: { side: { at: [25, 0, 36], mid: [30, 0, 36] } }, rests: { from: [-5, 2, 8], to: [5, 9, 38] },
      make: () => triangles(plate(102, 34, 5, 8), peg(-30, 5, 35), peg(0, 5, 35), peg(30, 5, 35)),
    },
  };
})();
if (typeof module !== 'undefined') module.exports = PARTS;
