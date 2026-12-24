// The four built-in parts, as triangles in mm. x = left/right, y = up, z = out from the wall (the wall is z = 0).
// `at` is where a pull goes and `reach` how wide a patch it presses on. The scale's ring is drawn round the bar that has `mid` inside it.
// `grabs` moves both for one direction, where a pull that way would take hold of another spot.
// `dims` are the two measurements people can change, in mm, and `size` is what they start at. `fit` gives everything that moves with them.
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
  const PARTS = {
    hook: {
      name: 'Coat hook', cube: 1.2066, use: 'A coat pulls it down.', load: 'scale', pull: 'down', reach: 6, screws: [[0, 22, 5], [0, 3, 5]],
      ways: { back: 'Flat on its back', side: 'On its side', stand: 'Standing up' },
      size: [47, 10], dims: [['Sticks out', [37, 47, 57, 72, 87]], ['Arm width', [6, 10, 14, 18, 22]]], says: (a, b) => `It sticks out ${a} and the arm is ${b} wide.`,
      fit: ([out, wide]) => ({ at: [0, -12, out - 17], mid: [0, -17, out - 17], grabs: { out: { at: [0, -5, out - 10], mid: [0, -5, out - 5] } },
        make: () => triangles(plate(30, 62, 5, 7), acrossX([[2, -29, 0], [5, -28, 1], [9, -22, 5], [out, -22, 12], [out, 7, 4.4], [out - 10, 7, 4.4], [out - 10, -12, 6], [10, -12, 5], [5, -5, 1], [2, -4, 0]], wide, 1.5)) }),
    },
    bracket: { // measured in steps of 1.25 mm, so that the cubes line up with it at every size
      name: 'Shelf bracket', cube: 1.25, top: 26000, use: 'A full shelf sits on top.', load: 'shelf', pull: 'down', pulls: { down: 'Weight on top', hang: 'Pulled down', side: 'Sideways' }, reach: 9,
      ways: { back: 'Flat on its back', side: 'On its side', stand: 'Shelf side down' },
      size: [75, 20], dims: [['Sticks out', [50, 75, 100, 150]], ['Width', [10, 20, 30]]], says: (a, b) => `It sticks out ${a} and is ${b} wide.`,
      fit: ([out, wide]) => ({ at: [0, 0, out - 10], mid: [0, -2.5, out - 8], rests: { from: [-99, -0.8, 6], to: [99, 9, out + 23] }, screws: wide < 20 ? [[0, -62, 5]] : [[4 - wide / 2, -62, 5], [wide / 2 - 4, -62, 5]],
        make: () => triangles(acrossX([[0, 0, 2], [0, -70, 2], [5, -70, 2], [5, -5, 3], [out, -5, 2], [out, 0, 2]], wide, 0.8), acrossX([[3, -3, 0], [3, -55, 0], [7.5, -55, 3], [0.55 * out, -7.5, 4], [0.55 * out, -3, 0]], wide / 4, 0.4)) }),
    },
    handle: {
      name: 'Drawer handle', cube: 1.2331, use: 'It gets pulled straight out.', load: 'scale', pull: 'out', at: [0, 0, 26], reach: 9, mid: [0, 0, 30], screws: [],
      ways: { back: 'Face down', side: 'On one end', stand: 'Lying flat' },
      size: [104, 11], dims: [['Length', [78, 104, 130, 156, 182]], ['Thickness', [8, 11, 14, 17, 20]]], says: (a, b) => `It is ${a} long and ${b} thick.`,
      fit: ([long, wide]) => { const o = long / 2, i = o - 12; return { grabs: { side: { at: [i, 0, 16], mid: [i + 6, 0, 16] } },
        make: () => triangles(acrossY([[-o, 0, 0], [-i, 0, 0], [-i, 25, 7], [i, 25, 7], [i, 0, 0], [o, 0, 0], [o, 35, 14], [-o, 35, 14]], wide, 2)) }; },
    },
    rack: {
      name: 'Tool rack', cube: 1.4367, use: 'Tools hang on the pegs.', note: 'This tests one peg.', load: 'tools', pull: 'down', pulls: { down: 'Tools hanging', side: 'Sideways' }, reach: 7, screws: [[-44, 0, 5], [-15, 0, 5], [15, 0, 5], [44, 0, 5]],
      ways: { back: 'Flat on its back', side: 'On one end', stand: 'On its long edge' },
      size: [45, 10], dims: [['Pegs stick out', [37, 45, 60, 75, 90]], ['Peg thickness', [6, 8, 10, 12]]], says: (a, b) => `The pegs stick out ${a} and are ${b} thick.`,
      fit: ([out, wide]) => { const r = wide / 2, z = out - 9; return { at: [0, 0, z], mid: [0, 0, z], grabs: { side: { at: [30 - r, 0, z], mid: [30, 0, z] } }, rests: { from: [-r, 0.4 * r, 8], to: [r, r + 4, out - 7] },
        make: () => triangles(plate(102, 34, 5, 8), ...[-30, 0, 30].map((x) => peg(x, r, out - wide))) }; },
    },
  };
  for (const p of Object.values(PARTS)) Object.assign(p, p.fit(p.size));
  return PARTS;
})();
if (typeof module !== 'undefined') module.exports = PARTS;
