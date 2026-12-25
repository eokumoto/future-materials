{
  const $ = (id) => document.getElementById(id), app = $('app');
  const PULLS = { down: 'Down', out: 'Straight out', side: 'Sideways' }, pulls = (p) => p.pulls || PULLS;
  const OWN = { name: 'Your part', ways: { back: 'Wall side down', side: 'On its side', stand: 'Standing up' }, tableWays: { back: 'Standing up', side: 'On its side', stand: 'On its back' }, pulls: { top: 'Weight on top', down: 'Pulled down', out: 'Straight out', side: 'Sideways' }, tablePulls: { top: 'Weight on top', lean: 'Leaning on it', side: 'Pulled sideways' } };
  const LOADS = { scale: ['Pull until it snaps', 'Pulling…', ''], shelf: ['Add weight until it snaps', 'Adding weight…', ' The weight is spread evenly along the bracket. A shelf that sticks out further than its bracket breaks it sooner.'], weight: ['Add weight until it snaps', 'Adding weight…', ' The weight is spread over the patch it sits on. Squashing counts as breaking at 51 MPa too, which is a careful guess.'], tools: ['Add tools until it snaps', 'Adding tools…', ' The weight is spread evenly along the peg.'] };
  const CLOSE = 0.9, STURDY = 40, PLENTY = 500, MARGIN = 5; // MARGIN: everyday use should stay under a fifth of the breaking weight, a common rule for shelves. Within 10% counts as equally strong: the estimate isn't finer than that. Loading stops at PLENTY: nobody hangs more on a print
  const s = { step: 'home', part: null, pull: 'down', way: 'back' };
  let view, reading = 0, run = 0, raw = null, own = null, known = {}, pictures = {}, waiting = null;

  const kind = () => (s.pull === 'lean' ? 'weight' : s.pull === spec().pull ? spec().load : 'scale'), loading = () => LOADS[kind()]; // pulled any other way than usual, it's a scale that pulls
  const kg = (v) => (v >= PLENTY ? `${PLENTY}+` : v >= 200 ? String(Math.round(v / 10) * 10) : v < 2.95 ? v.toFixed(1) : String(Math.round(v)));
  // Everything is worked out in kg and compared in kg. Pounds are only for showing, from the rounded kg, so weights that tie in one also tie in the other.
  let unit = 'lb'; try { if (localStorage.getItem('unit') === 'kg') unit = 'kg'; } catch { /* private window: starts in lb */ }
  const amount = (v) => { const k = kg(v), n = parseFloat(k); if (unit === 'kg') return k; const lb = n * 2.20462; return (n < 2.95 ? lb.toFixed(1) : (lb >= 440 ? Math.round(lb / 10) * 10 : Math.round(lb)).toLocaleString('en-US')) + (k.endsWith('+') ? '+' : ''); };
  const weight = (v) => `${amount(v)}\u00a0${unit}`, about = (v) => `<span data-kg="${v}">${weight(v)}</span>`, put = (e, v) => { e.dataset.kg = v; e.textContent = weight(v); };
  const long = (mm) => { const n = +(unit === 'kg' ? mm / 10 : mm / 25.4).toFixed(1); return `${n}\u00a0${unit === 'kg' ? 'cm' : n === 1 ? 'inch' : 'inches'}`; };
  const low = (t) => t[0].toLowerCase() + t.slice(1), spec = () => (s.part === 'own' ? own : PARTS[s.part]), ways = () => (s.part === 'own' ? (own.table ? OWN.tableWays : OWN.ways) : spec().ways);
  const grams = (g) => (g < 1.5 ? 'about a gram' : `about ${Math.round(g)} g`);
  const holds = () => known.pulls[s.pull].holds, support = (w) => known.about.ways[w].support;
  const plan = (w) => ({ ...known.about.ways[w], step: known.about.grid.h });
  function best() { // strongest way up; if two show the same weight, the one that wastes the least support plastic
    const h = holds(), top = Math.max(...Object.values(h).map((x) => x.kg));
    return Object.keys(h).filter((w) => kg(h[w].kg) === kg(top)).sort((a, b) => support(a) - support(b) || h[b].kg - h[a].kg)[0];
  }

  // Changing the size. The shape stays the same and only the scale changes, for the examples and for people's own files alike.
  const SCALES = Array.from({ length: 26 }, (_, i) => 50 + 10 * i); // percent
  function resize(p, now) {
    p.now = now; const k = now / 100, by = (v) => v && v.map((x) => x * k), pad = (w) => w && { ...w, at: by(w.at), r: w.r * k }, b = (p.base ??= { ...p, tris: p.tris || p.make() });
    Object.assign(p, { tris: b.tris.map((v) => v * k), at: by(b.at), mid: by(b.mid), reach: b.reach * k, cube: b.cube && b.cube * k, weight: pad(b.weight), lean: pad(b.lean), rests: b.rests && { from: by(b.rests.from), to: by(b.rests.to) }, screws: b.screws?.map(by), key: `${b.key || b.name} ${now}`,
      grabs: b.grabs && Object.fromEntries(Object.entries(b.grabs).map(([w, g]) => [w, { at: by(g.at), mid: by(g.mid) }])) });
  }
  const scaler = (p) => `<label class="slide"><span>Scale<b>${p.now}%</b></span><input type="range" min="${SCALES[0]}" max="${SCALES.at(-1)}" step="10" value="${p.now}"></label>`;
  const span3 = (p) => [0, 1, 2].map((a) => { let lo = Infinity, hi = -Infinity; for (let i = a; i < p.tris.length; i += 3) { lo = Math.min(lo, p.tris[i]); hi = Math.max(hi, p.tris[i]); } return long(hi - lo); }).join(' by ');
  let later = 0;
  function slide(p, then) { // makes the slider on the card work; the new size gets worked out once it rests
    const e = $('body').querySelector('.slide input'), tell = () => { e.closest('label').querySelector('b').textContent = `${p.now}%`; e.setAttribute('aria-valuetext', `${p.now}%, ${span3(p)}`); };
    e.oninput = () => { resize(p, +e.value); known = { pulls: {}, old: true }; tell(); then(); clearTimeout(later); later = setTimeout(renew, 250); }; tell();
  }
  const most = (p, now) => Math.max(...Object.values(p.sizes[s.pull][now]));

  // The worker starts as soon as a part is picked, so the answer is usually ready before it's asked for.
  let worker = null, job = 0;
  function study(tris, about) {
    worker?.terminate(); worker = new Worker('engine.js'); known = { pulls: {} }; pictures = {}; const mine = ++job;
    worker.onmessage = ({ data }) => {
      if (data.job !== mine) return;
      if (data.failed) known.failed = data.failed; else if (data.about) known.about = data.about; else { known.pulls[data.pull] = data; about.sizes[data.pull] = data.sizes; }
      waiting?.();
    };
    worker.onerror = (e) => { known.failed = e.message || 'worker'; waiting?.(); };
    worker.postMessage({ job: mine, tris, at: about.at, reach: about.reach, cube: about.cube, top: about.top, scales: SCALES.map((v) => [v, v / about.now]), rests: about.rests, weight: about.weight, lean: about.lean, grabs: about.grabs, order: [s.pull, ...Object.keys(pulls(about)).filter((p) => p !== s.pull)] });
  }
  const renew = () => { if (known.old) study(spec().tris, spec()); }; // the size changed since the last answer
  function when(ready, then) { const mine = run, test = () => { if (mine !== run) return; if (known.failed) { waiting = null; return lost(); } if (ready()) { waiting = null; then(); } }; waiting = test; test(); }
  function lost() { say('This part could not be worked out.', 'The file may have gaps or loose pieces. Try repairing it in your slicer first.', '', 'Pick another part'); $('next').onclick = () => go('home'); }

  const choices = (legend, name, list, on, art) => `<fieldset class="${art ? 'pictures' : ''}"><legend class="sr">${legend}</legend>${Object.entries(list).map(([k, t]) => `<label><input type="radio" name="${name}" value="${k}" ${k === on ? 'checked' : ''}>${art ? `<img src="${art[k]}" width="360" height="280" alt="">` : ''}<span>${t}</span></label>`).join('')}</fieldset>`;
  function say(title, text, body, next) {
    text = text.replace(/(\d) g\b/g, '$1\u00a0g');
    $('title').textContent = title; $('text').innerHTML = text; $('body').innerHTML = body; $('next').hidden = !next; $('next').textContent = next || ''; $('next').disabled = false; fit();
  }
  const picked = (fn) => { $('body').onchange = (e) => { if (e.target.type === 'radio') fn(e.target.value); }; };
  function fit() { // keep the 3D view in the space the card leaves free
    const W = app.clientWidth, H = app.clientHeight, c = $('card');
    if (s.step === 'home') { const top = $('home').querySelector('header').getBoundingClientRect().bottom, end = $('own').getBoundingClientRect().top; if (H < 520 && W > H) { const side = $('home').querySelector('header').getBoundingClientRect().right; view.room(side, 0, W - side, H); } else view.room(0, top + 6, W, end - top - 12); hang(); }
    else { const top = H < 1000 ? $('leave').offsetTop + $('leave').offsetHeight : 0; /* clear of the buttons */ if (W < 820) view.room(0, top, W, H - c.offsetHeight - top); else view.room(c.offsetLeft + c.offsetWidth, top, W - c.offsetLeft - c.offsetWidth, H - top); }
  }
  function hang(moving) { const at = view.spots(moving); document.querySelectorAll('#hung button').forEach((b) => { const p = at[b.dataset.part]; Object.assign(b.style, { left: p.x + 'px', top: p.y + 'px', width: p.w + 'px', height: p.h + 'px' }); }); }
  const place = (p, ready = true) => view.load(p.key, p.tris, { at: [0, 0, 0], mid: [0, 0, 0], ...{ at: p.at, mid: p.mid, out: p.out }, ...p.grabs?.[s.pull], screws: p.screws || [], weight: s.pull === 'lean' ? p.lean : p.weight, table: p.table, load: ready ? kind() : 'scale', ready, k: (p.now || 100) / 100 });

  function load(way, count, done) { // add load until it breaks; the part is already on the wall
    const now = known.pulls[s.pull], r = now.holds[way], mine = run, time = view.calm.matches ? 0 : 2600; let start = null;
    view.field(known.about.grid, now.fields[way].slice(), now.most, now.give);
    const tick = (t) => {
      if (mine !== run) return; start ??= t; const k = time ? Math.min(1, (t - start) / time) : 1, most = Math.min(r.kg, PLENTY), v = most * k ** 1.3;
      count(v); view.strain(v / r.kg, amount(v), k ** 1.3); reading = v; if (k < 1) return requestAnimationFrame(tick);
      if (r.kg < PLENTY) view.snap(r); done();
    };
    requestAnimationFrame(tick);
  }

  const draw = () => { if (!pictures.back) pictures = view.pictures(Object.fromEntries(Object.keys(ways()).map((w) => [w, plan(w)]))); };

  const STEPS = {
    home() { view.home(); },
    where() {
      own = { key: 'raw' + job, tris: raw }; place(own, false); view.hand(() => {});
      say('Where does it go?', '', '<div class="two"><button type="button" class="main" data-table="">On a wall</button><button type="button" class="main" data-table="yes">On a table</button></div>');
      $('body').querySelectorAll('[data-table]').forEach((b) => { b.onclick = () => { s.table = !!b.dataset.table; go('held'); }; });
    },
    held() {
      own = { key: 'raw' + job, tris: raw }; place(own, false);
      say(s.table ? 'Tap the bottom.' : 'Tap the side that touches the wall.', 'Drag to turn it over.', '');
      view.hand((hit) => {
        if (!hit) return;
        const turned = STL.against(raw, hit.normal, hit.point); let near = Infinity, far = -Infinity;
        for (let i = 2; i < turned.length; i += 3) { near = Math.min(near, turned[i]); far = Math.max(far, turned[i]); }
        if (-near > 0.25 * (far - near)) { $('text').textContent = s.table ? 'The rest of it would be inside the table. Tap the side it stands on.' : 'The rest of it would be inside the wall. Tap an outer side.'; fit(); return; }
        own = { key: 'own' + ++job, tris: turned, table: s.table }; go('spot');
      }, s.table);
    },
    spot() {
      if (own.base) own = { key: own.base.key, tris: own.base.tris, table: own.table }; // back at its own size
      place(own, false); say('Now tap where the weight goes.', 'Drag to look around it.', '<button type="button" class="plain" id="quarter">Turn it a quarter turn</button>');
      $('quarter').onclick = () => { const t = own.tris.slice(); for (let i = 0; i < t.length; i += 3) { t[i] = -own.tris[i + 1]; t[i + 1] = own.tris[i]; } own = { key: 'own' + ++job, tris: t, table: s.table }; place(own, false); };
      view.aimAt((hit) => {
        if (!hit) return; const size = span(own.tris);
        if (hit.point[2] < 0.02 * size) { $('text').textContent = 'That spot is on the held side. Tap somewhere further out.'; return; }
        own.at = hit.point; own.reach = Math.max(2, size * 0.05); own.out = hit.normal; own.mid = hit.point.map((v, a) => v - hit.normal[a] * 0.6); own.pull = 'top'; own.load = 'weight'; 
        const up = s.table ? 2 : 1; seat = MESH.seat(own.tris, hit.point, hit.normal, up, !s.table) || MESH.ledge(own.tris, hit.point, up, !s.table);
        own.lean = s.table ? MESH.lean(own.tris, hit.point, hit.normal) : null;
        if (!seat && !own.lean && s.table) { $('text').textContent = 'A weight would slide off there. Tap a flatter spot.'; return fit(); }
        own.weight = seat; own.pulls = { ...(s.table ? OWN.tablePulls : OWN.pulls) }; if (!seat) delete own.pulls.top; if (!own.lean) delete own.pulls.lean;
        let high = 0; for (let i = 2; i < own.tris.length; i += 3) high = Math.max(high, own.tris[i]);
        own.low = s.table && !!own.lean && hit.point[2] < 0.25 * high; // tapped the base, where nothing can bend: a phone set down there leans on the back
        s.pull = own.lean && (own.low || hit.normal[2] < 0.5) ? 'lean' : s.table || (seat && hit.normal[1] > 0.5) ? 'top' : 'down'; s.way = 'back'; own.sizes = {}; own.now = 100; own.base = { ...own }; study(own.tris, own); go('pull');
      });
    },
    pull() {
      const p = spec(), show = () => { place(p); view.onWall(s.pull); }, resized = () => { p.start = p.now; show(); }; resized();
      const ask = () => { const title = p.pulls ? 'How will it get used?' : 'Which way will it get pulled?'; const note = () => (p.low && s.pull === 'top' ? 'This spot sits right on the table, so weight here only squashes it.' : p.note || ''); say(title, note(), choices(title, 'pull', pulls(p), s.pull) + scaler(p), 'Put it on the printer'); slide(p, resized); picked((v) => { s.pull = v; show(); $('text').innerHTML = note(); fit(); }); };
      if (s.part === 'own' || s.pull !== p.pull) return ask(); // built-in parts have an obvious use, so it's already picked
      say(p.use, p.note || '', scaler(p) + '<button type="button" class="plain" id="change">Change how it’s used</button>', 'Put it on the printer');
      slide(p, resized); $('change').onclick = () => { ask(); $('body').querySelector('input:checked').focus({ preventScroll: true }); };
    },
    way() {
      say('Getting the printer ready…', '', '');
      when(() => known.about, () => {
        if (!known.about.joined) return lost();
        draw();
        const lay = () => view.onBench(s.way, plan(s.way)); picked((v) => { s.way = v; lay(); });
        const rough = known.about.leaky > 0.02 ? 'This file has gaps in it, so treat the answer as a rough guess.' : known.about.thin > 0.25 ? 'This part has thin walls, so treat the answer as a rough guess.' : '';
        say('How would you lay it down?', rough, choices('Way up on the printer', 'way', ways(), s.way, pictures), loading()[0]); lay();
      });
    },
    snap() {
      view.onWall(s.pull, s.way); say('Working out the stress…', '', '');
      when(() => known.pulls[s.pull], () => {
        const r = holds()[s.way], w = $('weight'); $('title').textContent = loading()[1]; w.hidden = false; w.className = ''; put(w, 0); w.textContent = `0\u00a0${unit}`; fit();
        load(s.way, (v) => put(w, v), () => {
          const b = best(), top = holds()[b].kg, win = kg(r.kg) === kg(top), fine = r.kg >= PLENTY; w.className = fine ? '' : 'snapped'; if (fine) return say('It didn’t break.', `We stopped adding at ${about(PLENTY - 0.1)}.`, '', 'See how to print it');
          say(r.split ? 'It split between two layers.' : r.crushed ? 'The plastic got crushed.' : 'The plastic itself broke.', win ? 'No other way up holds more.' : `That is ${grams(known.about.grams)} of plastic in the trash. Another way up breaks at about ${about(top)}.`, '', win ? 'See how to print it' : 'Show me that way');
          $('next').focus({ preventScroll: true });
        });
      });
    },
    best() {
      if (!known.pulls[s.pull]) say('Working out the best way up…', '', '');
      when(() => known.about && (!known.about.joined || known.pulls[s.pull]), () => { if (!known.about.joined) return lost(); draw(); STEPS.answer(); });
    },
    answer() {
      const b = best(), h = holds(), top = Math.max(...Object.values(h).map((x) => x.kg)), names = ways(), g = support(b); view.onBench(b, plan(b));
      const rows = Object.keys(names).sort((x, y) => (y === b) - (x === b) || h[y].kg - h[x].kg), tie = rows.find((w) => w !== b && h[w].kg >= top * CLOSE);
      const more = tie && g - support(tie) > 0.2 ? ` ${names[tie]} holds almost as much and needs less.` : '';
      const least = Math.min(...Object.values(h).map((x) => x.kg)), all = kg(least) === kg(top), any = all ? ` It holds ${least >= PLENTY ? 'over' : 'about'} ${about(Math.min(least, PLENTY - 0.1))} every way.` : s.part === 'own' && least >= STURDY ? ' For light things, any way up is fine.' : '';
      say(all ? 'Any way up is fine.' : `Print it ${low(names[b])}.`, (g > 0.05 ? `It needs ${grams(g)} of support plastic.` : 'It needs no support plastic.') + (any || more),
        `<p>${least >= PLENTY ? 'Pick one to watch it hold.' : 'The weight that breaks it. Pick one to watch.'}</p><ul class="bars">${rows.map((w) => `<li class="${w === b ? 'best' : ''}"><button type="button" data-way="${w}" aria-pressed="false"><img src="${pictures[w]}" width="62" height="48" alt=""><span><div><span>${names[w]}${w === s.way ? ' (yours)' : ''}</span>${about(h[w].kg)}</div><i style="width:${100 * Math.min(1, h[w].kg / Math.min(top, PLENTY))}%"></i></span></button></li>`).join('')}</ul>
        <p class="small">For everyday use, stay under ${about(Math.min(top, PLENTY) / MARGIN)}. Less if it’s hollow inside.</p>
        <details><summary>How this was worked out</summary><p>Your device cut the part into ${known.about.cubes.toLocaleString('en-US')} small cubes and worked out the stress in each one. The part breaks when that passes 51 MPa within a layer, or 17 MPa between layers. Both numbers come from the <a href="https://www.matterhackers.com/r/xFvGl8">Prusament PLA datasheet</a>. ${loading()[2].trim()}${loading()[2] ? ' ' : ''}The bending on screen is exaggerated.</p><p>The everyday weight is a fifth of the breaking weight. That is a <a href="https://qidi3d.com/blogs/print-lab/3d-printed-shelf-brackets-load-capacity-design">common rule for shelves</a>, not something we tested.</p><p>This assumes solid PLA and a slow, steady load. PLA also sags over months, and sooner when it’s warm. A real print can snap sooner, so don't trust it with anything that could hurt someone.${own?.table && s.part === 'own' ? `${s.pull === 'lean' ? ' Only part of a leaning weight pushes on the slope. The rest sits on the base.' : ''} It also treats the bottom as stuck down, so it won’t tell you if the part would tip over.` : ''}</p></details>`, 'Change the size');
      const buttons = [...$('body').querySelectorAll('[data-way]')], show = (e, v) => { put(e.querySelector('[data-kg]'), v); e.querySelector('i').style.width = `${100 * Math.min(1, v / Math.min(top, PLENTY))}%`; };
      buttons.forEach((e) => { e.onclick = () => {
        run++; for (const o of buttons) { show(o, h[o.dataset.way].kg); o.setAttribute('aria-pressed', o === e); }
        view.onWall(s.pull, e.dataset.way); load(e.dataset.way, (v) => show(e, v), () => {});
      }; });
    },
    size() {
      const p = spec(), start = most(p, p.start);
      say('Change the size.', 'What breaks it, printed the strongest way.', `${scaler(p)}<p id="was"></p>`, 'See how to print it');
      const lay = () => { place(p); view.onWall(s.pull); put($('weight'), most(p, p.now)); $('was').innerHTML = p.now === p.start ? '&nbsp;' : `It was ${about(start)} at ${p.start}%.`; fit(); };
      $('weight').hidden = false; $('weight').className = ''; lay(); slide(p, lay);
    },
  };
  const NEXT = { pull: 'way', way: 'snap', snap: 'best', best: 'size', size: 'best' }, BACK = { where: 'home', held: 'where', spot: 'held', pull: 'spot', way: 'pull', snap: 'way', best: 'way', size: 'best' };
  function span(t) { let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < t.length; i++) { lo[i % 3] = Math.min(lo[i % 3], t[i]); hi[i % 3] = Math.max(hi[i % 3], t[i]); } return Math.hypot(...hi.map((v, a) => v - lo[a])); }
  function go(step, quiet) {
    run++; waiting = null; reading = 0; s.step = step; if (step !== 'home') renew(); units(); $('unit').hidden = !['pull', 'snap', 'best', 'size'].includes(step); app.dataset.step = step; $('weight').hidden = true; $('body').onchange = null; $('home').hidden = step !== 'home'; $('card').hidden = $('leave').hidden = step === 'home'; $('trouble').textContent = '';
    $('next').onclick = () => go(NEXT[s.step]); STEPS[step](); $('card').scrollTop = 0; fit(); if (!quiet) (step === 'home' ? document.querySelector('h1') : $('title')).focus({ preventScroll: true });
  }
  $('back').addEventListener('click', () => go(s.step === 'pull' && s.part !== 'own' ? 'home' : BACK[s.step]));
  const units = () => { $('unit').textContent = `Show ${s.step === 'pull' ? (unit === 'lb' ? 'cm' : 'inches') : unit === 'lb' ? 'kg' : 'lb'}`; view?.unit(unit, reading ? amount(reading) : '0'); };
  $('unit').addEventListener('click', () => {
    unit = unit === 'lb' ? 'kg' : 'lb'; try { localStorage.setItem('unit', unit); } catch { /* it just won't be remembered */ }
    document.querySelectorAll('[data-kg]').forEach((e) => { e.textContent = +e.dataset.kg ? weight(+e.dataset.kg) : `0\u00a0${unit}`; }); document.querySelectorAll('[data-mm]').forEach((e) => { e.textContent = long(+e.dataset.mm); });  units();
  });
  $('leave').addEventListener('click', () => go('home'));
  function choose(id) { s.part = id; s.pull = PARTS[id].pull; s.way = 'back'; PARTS[id].sizes = {}; resize(PARTS[id], 100); study(PARTS[id].tris, PARTS[id]); go('pull'); }

  const TROUBLE = { kind: 'That file is not an STL. Export your part as STL and try again.', empty: 'That file is empty.', size: 'That part is smaller than 5 mm or bigger than 1 meter. Check that it was exported in millimeters.', big: 'That file is too detailed. Export it with fewer triangles and try again.' };
  async function openFile(file) {
    if (!file) return; $('trouble').textContent = '';
    try { if (file.size > 60e6) throw new Error('big'); raw = STL.read(await file.arrayBuffer()); job++; s.part = 'own'; go('where'); }
    catch (e) { console.warn(e); if (s.step !== 'home') go('home'); $('trouble').textContent = TROUBLE[e.message] || 'That file could not be opened.'; fit(); }
  }
  if (matchMedia('(pointer: coarse)').matches) $('file').accept = 'model/stl,application/sla,application/octet-stream'; // iPhones gray out .stl unless plain data is allowed too. With no list at all they offer photos and the camera
  $('open').addEventListener('click', () => $('file').click()); $('file').addEventListener('change', (e) => { openFile(e.target.files[0]); e.target.value = ''; });
  addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => { e.preventDefault(); openFile(e.dataTransfer.files[0]); });

  function start(saved) {
    try { view = makeScene($('view')); } catch (e) { console.error(e); $('home').hidden = true; $('problem').hidden = false; return; }
    units(); view.whenDrawn((lines) => { // measurements drawn on the part itself, on the screens where its size can change
      const on = ['pull', 'size'].includes(s.step), box = $('sizes'); box.toggleAttribute('hidden', !on); if (!on || !lines) return; const from = app.clientWidth < 820 ? 0 : $('card').offsetLeft + $('card').offsetWidth;
      box.innerHTML = lines.map(({ a, b }) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [(b[1] - a[1]) / d * 6, -(b[0] - a[0]) / d * 6], P = (p, k) => `${(p[0] + n[0] * k).toFixed(1)} ${(p[1] + n[1] * k).toFixed(1)}`; return `<path d="M${P(a, 0)}L${P(b, 0)}M${P(a, 1)}L${P(a, -1)}M${P(b, 1)}L${P(b, -1)}"/>`; }).join('') + lines.map(({ to, mm }) => { const t = unit === 'kg' ? `${+(mm / 10).toFixed(1)} cm` : `${+(mm / 25.4).toFixed(1)} in`, w = t.length * 8.4 + 14, x = Math.max(from + w / 2 + 6, Math.min(app.clientWidth - w / 2 - 6, to[0])); return `<g transform="translate(${x.toFixed(1)} ${to[1].toFixed(1)})"><rect x="${-w / 2}" y="-13" width="${w}" height="26" rx="3"/><text y="5.5">${t}</text></g>`; }).join('');
    }); view.whenTurned(() => { if (s.step === 'home') hang(true); });
    for (const p of Object.values(PARTS)) resize(p, 100);
    $('hung').innerHTML = Object.entries(PARTS).map(([id, p]) => `<button type="button" data-part="${id}"><span>${p.name}</span></button>`).join('');
    document.querySelectorAll('[data-part]').forEach((b) => b.addEventListener('click', () => choose(b.dataset.part)));
    go('home', true); new ResizeObserver(fit).observe(app); new ResizeObserver(() => { if (s.step !== 'home') fit(); }).observe($('card')); document.fonts?.ready.then(fit);
    if (saved && PARTS[saved.part]) { choose(saved.part); Object.assign(s, { pull: saved.pull, way: saved.way }); go('pull', true); }
  }
  const hot = window.claude?.hot; hot?.snapshot?.(() => (s.step === 'home' || s.part === 'own' ? {} : { part: s.part, pull: s.pull, way: s.way }));
  hot?.ready ? hot.ready(start) : start(hot?.data);
}
