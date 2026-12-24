// On the last screen, each way up can be picked to watch it snap. Needs Playwright and the page served from app/.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'), S = process.env.SHOTS;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const part = process.argv[2] || 'bracket', [width, height] = (process.argv[3] || '900x620').split('x').map(Number), p = await b.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  const check = (name, ok) => { console.log(ok ? 'ok  ' : 'FAIL', name); if (!ok) process.exitCode = 1; };
  p.on('pageerror', (e) => check(e.message, false));
  await p.goto(process.env.PAGE || 'http://localhost:8123/index.html'); await p.click(`[data-part=${part}]`); await p.waitForSelector('#change'); await p.click('#next'); await p.waitForSelector('.pictures'); await p.click('#next'); await p.waitForSelector('#weight.snapped', { timeout: 60000 }); await p.click('#next');
  const list = () => p.$$eval('[data-way]', (e) => e.map((x) => x.textContent).join(' | ')), was = await list(), title = await p.textContent('#title'), shot = (n) => S && p.screenshot({ path: `${S}/watch-${part}-${width}-${n}.png` });
  console.log(was); await p.waitForTimeout(300); await shot('start');
  for (const way of ['back', 'side', 'stand']) {
    await p.click(`[data-way=${way}]`); await p.waitForTimeout(900); await shot(way);
    check(`${way}: only it is marked, weights and advice unchanged`, (await p.$$eval('[aria-pressed=true]', (e) => e.map((x) => x.dataset.way).join())) === way && (await list()) === was && (await p.textContent('#title')) === title);
  }
  await p.emulateMedia({ reducedMotion: 'no-preference' }); await p.click('[data-way=back]'); await p.waitForTimeout(700); await p.click('[data-way=side]'); await p.waitForTimeout(9000); check('switching halfway settles on the right weights', (await list()) === was);
  await p.click('[data-way=back]'); await p.waitForTimeout(300); await p.click('#leave'); await p.waitForTimeout(4000); check('Home works while it is loading', (await p.getAttribute('#app', 'data-step')) === 'home' && await p.isHidden('#card'));
  await b.close();
})();
