// Turns the lines from sizes.js into the table the page reads.
const all = {}; for (const line of require('fs').readFileSync(0, 'utf8').trim().split('\n')) { const [id, a, b, pulls] = JSON.parse(line); for (const k in pulls) (((all[id] ??= {})[k] ??= [])[a] ??= [])[b] = pulls[k]; }
console.log(`// What each built-in part holds in kg at every size, for [flat on its back, on its side, standing up]. Worked out by engine.js, see solver/sizes.sh.\nconst SIZES = ${JSON.stringify(all)};`);
