// The home view turns only while the mouse button is held down. Needs Playwright and the page served from app/.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 620, height: 420 } }); await p.goto(process.env.PAGE || 'http://localhost:8123/index.html'); await p.waitForSelector('[data-part]'); await p.waitForTimeout(800);
  const spot = () => p.evaluate(() => { const r = document.querySelector('[data-part=hook]').getBoundingClientRect(); return [r.x, r.y].map(Math.round).join(); });
  const check = async (name, moves, act) => { const was = await spot(); await act(); await p.waitForTimeout(moves ? 6000 : 2500); const now = await spot(), ok = (now !== was) === moves; console.log(ok ? 'ok  ' : 'FAIL', name, was, '->', now); if (!ok) process.exitCode = 1; };
  const wander = async () => { for (const [x, y] of [[500, 380], [300, 395], [560, 370], [350, 400]]) await p.mouse.move(x, y, { steps: 4 }); };
  await check('moving the mouse', false, wander);
  await check('one click, then moving', false, async () => { await p.mouse.click(420, 385); await wander(); });
  await check('right click, then moving', false, async () => { await p.mouse.click(420, 385, { button: 'right' }); await wander(); });
  await check('release that never arrives, then moving', false, async () => { await p.evaluate(() => document.querySelector('#view').dispatchEvent(new PointerEvent('pointerdown', { clientX: 600, clientY: 520, pointerId: 1, isPrimary: true, buttons: 1 }))).catch(() => {}); await wander(); });
  await check('holding and dragging sideways', true, async () => { await p.mouse.move(420, 385); await p.mouse.down(); await p.mouse.move(520, 385, { steps: 4 }); await p.mouse.up(); });
  await check('holding and dragging up', true, async () => { await p.mouse.move(420, 395); await p.mouse.down(); await p.mouse.move(420, 295, { steps: 4 }); await p.mouse.up(); });
  await check('moving after letting go', false, wander);
  await b.close();
})();
