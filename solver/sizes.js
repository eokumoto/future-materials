// Works out what each built-in part holds at every size people can pick, so the weight can follow the sliders at once.
// Writes one line per part and size. Usage: node solver/sizes.js <part> <first index> <second index>. solver/sizes.sh runs them all and makes app/sizes.js.
const E = require('../app/engine.js'), PARTS = require('../app/parts.js'), [id, a, b] = process.argv.slice(2), p = { ...PARTS[id] };
if (!p.dims[0][1][a] || !p.dims[1][1][b]) process.exit(); // no such size
Object.assign(p, p.fit([p.dims[0][1][a], p.dims[1][1][b]]));
const m = E.setUp(p.make(), p), out = {};
for (const pull of Object.keys(p.pulls || E.PULLS)) {
  const l = E.aim(m, p, pull), { u } = E.solve(l, E.PULLS[pull] || E.PULLS.down), h = E.judge(l, E.stresses(l, u));
  out[pull] = ['back', 'side', 'stand'].map((w) => +h[w].kg.toPrecision(4));
}
console.log(JSON.stringify([id, +a, +b, out]));
