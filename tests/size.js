// Changing the size changes the weight at once, and the last screen agrees with it. Usage: node tests/size.js <part or .stl file> <WxH>. For a file, TAPS="x y x y" says where to tap the bottom and the spot. FIRST=0 picks another size before printing.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'), part = process.argv[2] || 'bracket', [w, h] = (process.argv[3] || '900x560').split('x').map(Number);
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: w, height: h }, reducedMotion: 'reduce' });
  let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', name, more); }; p.on('pageerror', (e) => check('page error', false, e.message));
  const text = (q) => p.textContent(q), num = (t) => parseFloat(t.replace(',', '')), shot = (k) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/s-${part.replace(/.*\/|\.stl/g, '')}-${w}-${k}.png` });
  const fits = async (k) => check(`${k}: nothing off the side`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#card *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)));
  const slide = async (i, to) => { await p.evaluate(([i, to]) => { const e = document.querySelectorAll('.slide input')[i]; e.value = to === 'most' ? e.max : to; e.dispatchEvent(new Event('input', { bubbles: true })); }, [i, to]); };
  await p.goto(process.env.PAGE || 'http://localhost:8123/index.html');
  if (part.endsWith('.stl')) {
    await p.setInputFiles('#file', part); await p.click('[data-table=yes]'); const at = (process.env.TAPS || '640 340 640 150').split(' ').map(Number); await p.waitForTimeout(400); await p.mouse.click(at[0], at[1]); await p.waitForSelector('#app[data-step=spot]'); await p.waitForTimeout(700); await p.mouse.click(at[2], at[3]);
  } else await p.click(`[data-part=${part}]`);
  await p.waitForSelector('#app[data-step=pull]'); await p.waitForTimeout(500); check('says how big it is', /inch/.test(await text('#card')), await text('#body')); await fits('first'); check('main button on screen', await p.evaluate(() => document.querySelector('#next').getBoundingClientRect().bottom <= innerHeight)); await shot('1');
  const pickSize = process.env.FIRST; if (pickSize) { await slide(0, pickSize); await p.waitForTimeout(500); await shot('1b'); }
  await p.click('#next'); await p.waitForSelector('.pictures', { timeout: 60000 }); await p.click('#next'); await p.waitForFunction(() => !document.querySelector('#next').hidden && document.querySelector('#app').dataset.step === 'snap', null, { timeout: 90000 }); await p.click('#next');
  const top = () => p.evaluate(() => Math.max(...[...document.querySelectorAll('.bars [data-kg]')].map((e) => +e.dataset.kg))), shown = () => p.evaluate(() => +document.querySelector('#weight').dataset.kg), close = (a, c) => Math.abs(a - c) < 0.011 * c;
  await p.waitForSelector('.bars', { timeout: 60000 }); const start = await top(); await shot('2'); await p.click('#next'); await p.waitForSelector('.slide'); await p.waitForTimeout(400); check('starts at the same weight', close(await shown(), start), `${await shown()} ${start}`); await shot('3'); await fits('size');
  if (pickSize) check('kept the size picked first', (await p.inputValue('.slide input')) === pickSize);
  await slide(0, 'most'); const far = await shown(); check(part.endsWith('.stl') ? 'bigger holds more' : 'longer holds less', part.endsWith('.stl') ? far > start : far < start, `${await text('#weight')} | ${await text('#was')}`); await p.waitForTimeout(700); await shot('4'); await fits('changed');
  await p.click('#unit'); check('kg and cm', /kg$/.test(await text('#weight')) && !/inch|lb/.test(await text('#card')), (await text('.slide')) + ' ' + (await text('#was'))); await p.click('#unit');
  await p.click('#next'); await p.waitForSelector('.bars', { timeout: 100000 }); check('the last screen agrees', close(await top(), far), `${await top()} ${far}`); await shot('5');
  await p.click('#next'); await p.waitForSelector('.slide'); await slide(0, 0); await p.click('#back'); await p.click('#leave'); check('home while it works', await p.isVisible('#home'));
  if (!part.endsWith('.stl')) { await p.click(`[data-part=${part}]`); await p.click('#next'); await p.waitForSelector('.pictures', { timeout: 60000 }); await p.click('#next'); await p.waitForFunction(() => !document.querySelector('#next').hidden && document.querySelector('#app').dataset.step === 'snap', null, { timeout: 90000 }); await p.click('#next'); await p.waitForSelector('.bars'); check('starts over at the first size', !!pickSize !== close(await top(), start), `${await top()} ${start}`); }
  await b.close(); process.exit(bad ? 1 : 0);
})();
