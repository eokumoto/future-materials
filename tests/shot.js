const {chromium}=require('/tmp/w/node_modules/playwright-core');
(async()=>{const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium-1243/chrome-linux64/chrome',args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});
const run=async(tag,w,h)=>{const p=await b.newPage({viewport:{width:w,height:h}});p.on('console',m=>{if(['error','warning'].includes(m.type())&&!/GPU stall|ERR_|GL Driver/.test(m.text()))console.log(tag,m.text().slice(0,300))});p.on('pageerror',e=>console.log(tag,'PAGEERR',e.message));
await p.goto('http://localhost:8123/index.html');await p.waitForSelector('.parts img');await p.waitForTimeout(500);
const shot=async n=>{await p.waitForTimeout(1300);await p.screenshot({path:`/tmp/s/${tag}-${n}.png`});const o=await p.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,document.documentElement.scrollHeight-innerHeight]);console.log(tag,n,'overflow x,y',o.join())};
await shot('1');const part=process.argv[2]||'hook';await p.click(`[data-part=${part}]`);await shot('2');await p.click('#next');await shot('3');await p.click('#next');await p.waitForFunction(()=>document.querySelector('#load').className==='snapped'||document.querySelector('#load.snapped'),{timeout:60000});await shot('4');await p.click('#next');await shot('5');await p.close()};
await Promise.all([run('m',375,740),run('d',1280,760)]);await b.close()})();
