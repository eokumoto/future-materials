// Weights show in lb first, and the button switches every one of them, also while the load is still going up. Usage: node tests/units.js <WxH>
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'), [w, h] = (process.argv[2] || '900x560').split('x').map(Number);
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: w, height: h } });
  let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', name, more); }; p.on('pageerror', (e) => check('page error', false, e.message));
  const words = () => p.evaluate(() => [...document.querySelectorAll('[data-kg]')].filter((e) => e.offsetParent).map((e) => e.textContent)), all = (list, u) => list.length && list.every((t) => t.endsWith('\u00a0' + u));
  const shot = (k) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/u-${w}-${k}.png` });
  await p.goto(process.env.PAGE || 'http://localhost:8123/index.html'); await p.click('[data-part=hook]'); await p.waitForTimeout(900); await shot('pull');
  await p.click('#unit'); check('sizes switch to cm', / cm/.test(await p.textContent('#sizes')) && !/ in/.test(await p.textContent('#sizes'))); await p.click('#unit'); check('and back to inches', / in/.test(await p.textContent('#sizes')));
  const measure = () => p.evaluate(() => { const [a, b] = ['#unit', '#leave'].map((k) => document.querySelector(k).getBoundingClientRect()); return b.left - a.right; });
  await p.click('#next'); await p.waitForSelector('.pictures'); check('no unit button on the printer', !(await p.isVisible('#unit'))); await p.click('#next'); await p.waitForFunction(() => parseFloat(document.querySelector('#weight').textContent) > 0, null, { timeout: 30000 });
  const apart = await measure(); check('buttons sit side by side', apart > 4 && apart < 20, apart.toFixed(0));
  await p.click('#unit'); check('switched while loading', all(await words(), 'kg'), await p.textContent('#weight')); await p.waitForSelector('#weight.snapped', { timeout: 40000 }); let list = await words(); check('kg after the snap', all(list, 'kg'), list.join(' | ')); await shot('kg');
  await p.click('#unit'); list = await words(); check('lb after the snap', all(list, 'lb'), list.join(' | ')); await shot('lb'); check('still on the same screen', await p.isVisible('#weight.snapped'));
  await p.click('#next'); await p.waitForTimeout(400); list = await words(); check('lb in the comparison', all(list, 'lb') && list.length === 4, list.join(' | ')); await p.click('#unit'); list = await words(); check('kg in the comparison', all(list, 'kg'), list.join(' | ')); await shot('best');
  await p.reload(); await p.waitForSelector('[data-part]'); check('kg is remembered', (await p.textContent('#unit')) === 'Show lb'); await b.close(); process.exit(bad ? 1 : 0);
})();
