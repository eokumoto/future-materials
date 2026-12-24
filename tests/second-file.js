// Opening a second file must show the second file, wherever the first one was left. Usage: node tests/second-file.js <first.stl> <second.stl>
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const [, , first, second] = process.argv;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const fresh = async () => { const p = await browser.newPage({ viewport: { width: 900, height: 560 }, reducedMotion: 'reduce' }); p.setDefaultTimeout(40000); await p.goto(process.env.URL || 'http://localhost:8123/index.html'); await p.waitForSelector('[data-part]'); return p; };
  const open = async (p, f) => { await p.setInputFiles('#file', f); await p.waitForSelector('#app[data-step=where]'); await p.click('[data-table=""]'); await p.waitForTimeout(1200); };
  const look = (p) => p.screenshot({ clip: { x: 400, y: 90, width: 500, height: 470 } });
  const p = await fresh(); await open(p, second); const want = await look(p); await p.close();
  let bad = 0;
  for (const left of ['home button', 'straight over it', 'after tapping']) {
    const q = await fresh(); await open(q, first);
    if (left === 'after tapping') { await q.mouse.click(640, 330); await q.waitForTimeout(800); }
    if (left !== 'straight over it') await q.click('#leave');
    await open(q, second); const got = await look(q), ok = got.equals(want); if (!ok) { bad++; await q.screenshot({ path: '/tmp/s/st/second.png' }); }
    console.log(`${left}: ${ok ? 'shows the second file' : 'WRONG PART'}`); await q.close();
  }
  await browser.close(); process.exit(bad ? 1 : 0);
})();
