// Opens a turned-around copy of the coat hook as if it were someone's own STL, taps it through, and compares the answer with the built-in hook.
// QUARTERS=2 presses "Turn it a quarter turn" that many times first.
// Needs Playwright and the page served from app/:  PAGE=http://localhost:8123/index.html node tests/own-file.js
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'), PARTS = require('../app/parts.js');
const t = PARTS.hook.make(), n = t.length / 9, stl = Buffer.alloc(84 + 50 * n); stl.writeUInt32LE(n, 80);
for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const [x, y, z] = t.slice(9 * i + 3 * k, 9 * i + 3 * k + 3); [x + 40, z - 7, 90 - y].forEach((v, a) => stl.writeFloatLE(v, 96 + 50 * i + 12 * k + 4 * a)); }
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 700, height: 700 }, reducedMotion: 'reduce' }), shot = (k) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/own-${k}.png` });
  p.on('pageerror', (e) => { console.log('PAGE ERROR', e.message); process.exitCode = 1; });
  await p.goto(process.env.PAGE || 'http://localhost:8123/index.html'); await p.waitForSelector('[data-part]');
  for (const [name, data] of [['notes.stl', Buffer.from('hello there, this is not a part '.repeat(9))], ['tiny.stl', (() => { const c = Buffer.from(stl); for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) { const o = 96 + 50 * i + 4 * k; c.writeFloatLE(c.readFloatLE(o) / 1000, o); } return c; })()]]) {
    await p.setInputFiles('#file', { name, mimeType: 'model/stl', buffer: data }); await p.waitForFunction(() => document.querySelector('#trouble').textContent); console.log(name, '->', await p.textContent('#trouble')); await shot(name);
  }
  await p.setInputFiles('#file', { name: 'hook.stl', mimeType: 'model/stl', buffer: stl }); await p.waitForSelector('[data-step=where]'); await p.click('[data-table=""]'); await p.waitForSelector('[data-step=held]'); await p.waitForTimeout(900); await shot('held');
  // Turn the part until a tap lands on its flat back, then tap where a coat would hang.
  const tap = async (x, y) => { await p.mouse.click(x, y); await p.waitForTimeout(500); return p.evaluate(() => document.querySelector('#app').dataset.step); };
  const free = await p.evaluate(() => innerHeight - document.querySelector('#card').offsetHeight); await p.focus('#view');
  for (let i = 0; i < +(process.env.TURNS ?? 8); i++) await p.keyboard.press(process.env.KEY || 'ArrowUp'); await p.waitForTimeout(500); await shot('turned');
  console.log('after tapping the held side:', await tap(350 + +(process.env.X || 0), free / 2 + +(process.env.Y || 0))); await p.waitForTimeout(500); await shot('wall');
  for (let i = 0; i < +(process.env.QUARTERS || 0); i++) { await p.click('#quarter'); await p.waitForTimeout(400); await shot('quarter' + (i + 1)); }
  console.log('after tapping the pull:', await tap(+(process.env.PX || 270), +(process.env.PY || 330))); await p.waitForTimeout(700); await shot('pull');
  if (await p.evaluate(() => document.querySelector('#app').dataset.step) === 'pull') { await p.click(`#body label:has([value=${process.env.USE || 'down'}])`); await p.click('#next'); await p.waitForSelector('.pictures'); await p.waitForTimeout(500); await shot('way'); await p.click('#next'); await p.waitForSelector('#weight.snapped', { timeout: 40000 }); await p.waitForTimeout(500); await shot('snap'); console.log(await p.textContent('#words')); await p.click('#next'); await p.waitForTimeout(700); await shot('best'); console.log((await p.textContent('.bars')).replace(/kg/g, 'kg  ')); }
  await b.close();
})();
