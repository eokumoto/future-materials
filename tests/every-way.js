// Clicks through every way up for one or more parts, then checks the keyboard and small screens.
//   PAGE=http://localhost:8123/index.html node tests/every-way.js hook bracket handle rack keys
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'), PAGE = process.env.PAGE || 'http://localhost:8123/index.html', S = process.env.SHOTS;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const open = async (viewport) => {
    const p = await b.newPage({ viewport, reducedMotion: 'reduce' });
    p.on('pageerror', (e) => { console.log('PAGE ERROR', e.message); process.exitCode = 1; });
    p.on('console', (m) => { if (/THREE\.|shader error/i.test(m.text()) && !/deprecated/.test(m.text())) { console.log(m.text().slice(0, 400)); process.exitCode = 1; } });
    await p.goto(PAGE); await p.waitForSelector('[data-part]'); await p.waitForTimeout(400); return p;
  };
  for (const part of process.argv.slice(2)) {
    if (part !== 'keys') {
      const p = await open({ width: 420, height: 640 });
      for (const way of ['back', 'side', 'stand']) {
        await p.click(`[data-part=${part}]`); await p.waitForSelector('#change'); if (S && way === 'back') await p.screenshot({ path: `${S}/e-${part}-use.png` }); await p.click('#next'); await p.waitForSelector('.pictures'); await p.check(`[value=${way}]`, { force: true });
        await p.click('#next'); await p.waitForSelector('#weight.snapped', { timeout: 60000 }); await p.waitForTimeout(150); if (S) await p.screenshot({ path: `${S}/e-${part}-${way}.png` });
        const broke = await p.textContent('#words'); await p.click('#next'); await p.waitForTimeout(60); if (S && way === 'back') await p.screenshot({ path: `${S}/e-${part}-best.png` });
        console.log(part, way, '|', broke, '|', await p.textContent('#words')); await p.click('#leave');
      }
      await p.close(); continue;
    }
    const p = await open({ width: 360, height: 640 }), at = () => p.evaluate(() => `${document.querySelector('#app').dataset.step}, focus on ${document.activeElement.id || document.activeElement.name || document.activeElement.dataset.part || document.activeElement.tagName}, sideways scroll ${document.documentElement.scrollWidth - innerWidth}`);
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); console.log(await at()); await p.keyboard.press('Enter'); await p.waitForSelector('#change'); console.log(await at()); await p.focus('#change'); await p.keyboard.press('Enter'); console.log('change:', await at()); await p.keyboard.press('ArrowRight'); console.log('arrow picks', await p.inputValue('input:checked')); await p.keyboard.press('ArrowLeft'); await p.click('#next'); await p.waitForSelector('.pictures'); console.log(await at());
    await p.focus('input:checked'); await p.keyboard.press('ArrowRight'); console.log('arrow picks', await p.inputValue('input:checked'));
    await p.click('#next'); await p.click('#back'); await p.waitForTimeout(4000); console.log('back during the pull:', await at(), await p.textContent('#title'), 'weight showing', await p.isVisible('#weight'));
    await p.click('#next'); await p.waitForSelector('#weight.snapped', { timeout: 60000 }); console.log(await at()); await p.keyboard.press('Enter'); await p.click('summary'); console.log(await at(), 'notes open', await p.isVisible('details p')); if (S) await p.screenshot({ path: `${S}/keys-best.png` });
    for (const k of [1, 2, 3]) { await p.click('#back'); console.log('back', k, await at()); }
    for (const [w, h] of [[360, 640], [390, 844], [768, 1024], [844, 390], [1024, 640], [1440, 900], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(350); if (S) await p.screenshot({ path: `${S}/size-${w}x${h}-home.png` });
      const hit = await p.evaluate(() => { const r = [...document.querySelectorAll('#hung span, #home header, #own')].map((e) => [e.textContent.trim().slice(0, 14), e.getBoundingClientRect()]), out = []; r.forEach(([a, x], i) => { if (x.left < 0 || x.right > innerWidth || x.bottom > innerHeight) out.push(a + ' off screen'); r.slice(i + 1).forEach(([c, y]) => { if (x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom) out.push(`${a} over ${c}`); }); }); return out; });
      console.log(`${w} x ${h}`, hit.length ? hit.join('; ') : 'nothing overlaps');
    }
    await p.close();
  }
  await b.close();
})();
