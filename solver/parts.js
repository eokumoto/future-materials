// Prints what every built-in part holds, for each pull (and the way it really gets loaded) and each way up. Give a cube count to see how much the answer moves:
//   node solver/parts.js 9000
const e = require('../app/engine.js'), PARTS = require('../app/parts.js'), cubes = +process.argv[2] || 9000, only = process.argv[3];
for (const [id, p] of Object.entries(PARTS)) {
  if (only && only !== id) continue;
  const tris = p.make(), t = Date.now(), m = e.setUp(tris, { at: p.at, reach: p.reach, cubes }), about = e.describe(m, tris);
  console.log(`${p.name}: ${about.grams.toFixed(1)} g, ${about.cubes} cubes of ${m.h.toFixed(2)} mm, thin ${about.thin.toFixed(2)}, leaky ${about.leaky.toFixed(3)}, supports ${Object.entries(about.ways).map(([w, x]) => `${w} ${x.support.toFixed(1)} g${x.flip ? ' (flipped)' : ''}`).join(', ')}`);
  for (const [pull, dir, on] of [...Object.entries(e.PULLS).map((x) => [...x, p.grabs?.[x[0]] ? e.grab(m, p.grabs[x[0]].at, p.reach) : m]), ...(p.rests ? [['use', e.PULLS.down, e.rest(m, p.rests)]] : [])]) {
    const t1 = Date.now(), { u, steps } = e.solve(on, dir), h = e.judge(on, e.stresses(on, u));
    console.log(`  ${pull.padEnd(5)}`, Object.entries(h).map(([w, x]) => `${w} ${x.kg.toFixed(1)} kg ${x.split ? 'layers' : 'plastic'} ${'xyz'[x.axis]} @${x.at.map(Math.round)}`).join(' | '), `${steps} steps ${Date.now() - t1} ms`);
  }
}
