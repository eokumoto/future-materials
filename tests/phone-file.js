// The file picker must allow plain data on touch screens: iPhones gray out .stl otherwise, and offer photos if there is no list, and a phone upload must open. Usage: node tests/phone-file.js <part.stl>
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); let bad = 0;
  for (const [name, look, want] of [['iPhone', devices['iPhone 13'], 'model/stl,application/sla,application/octet-stream'], ['computer', { viewport: { width: 1200, height: 800 } }, '.stl,model/stl']]) {
    const p = await (await b.newContext(look)).newPage(); await p.goto(process.env.PAGE || 'http://localhost:8123/index.html'); await p.waitForSelector('[data-part]');
    const got = await p.getAttribute('#file', 'accept'), chooser = p.waitForEvent('filechooser'); await p.click('#open'); await (await chooser).setFiles(process.argv[2]); await p.waitForSelector('[data-step=where]');
    const ok = got === want; if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', name, 'filter:', got, '| file opened');
    if (name === 'iPhone') { await p.tap('#leave'); await p.setInputFiles('#file', { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(900, 7) }); await p.waitForFunction(() => document.querySelector('#trouble').textContent); console.log('     a photo says:', await p.textContent('#trouble')); }
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
