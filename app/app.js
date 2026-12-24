{
  const $ = (id) => document.getElementById(id), app = $('app');
  const PARTS = {
    hook: { name: 'Coat hook', poses: { back: 'Flat on its back', side: 'On its side', stand: 'Standing up' } },
    bracket: { name: 'Shelf bracket', poses: { back: 'Flat on its back', side: 'On its side', stand: 'Shelf side down' } },
    handle: { name: 'Drawer handle', poses: { back: 'Face down', side: 'On one end', stand: 'Lying flat' } },
    rack: { name: 'Tool rack', poses: { back: 'Flat on its back', side: 'On one end', stand: 'On its long edge' } },
  };
  const PULLS = { down: 'Down', out: 'Straight out', side: 'Sideways' };
  const s = { step: 'part', part: 'hook', pull: 'down', pose: 'back' };
  let view, pictures = {}, run = 0;
  const kg = (v) => v < 10 ? v.toFixed(1) : String(Math.round(v)), low = (t) => t[0].toLowerCase() + t.slice(1);
  const holds = () => RESULTS[s.part].holds[s.pull], pose = (p) => RESULTS[s.part].poses[p];
  // Strongest way up. When two are within 3%, the one that wastes less support plastic wins.
  function best() {
    const h = holds(), top = Math.max(...Object.values(h).map((x) => x.kg));
    return Object.keys(h).filter((k) => h[k].kg >= top * .97).sort((a, b) => pose(a).support - pose(b).support)[0];
  }
  const choices = (legend, name, list, on) => `<fieldset class="choices"><legend class="sr">${legend}</legend>${Object.entries(list).map(([k, t]) => `<label><input type="radio" name="${name}" value="${k}" ${k === on ? 'checked' : ''}>${t}</label>`).join('')}</fieldset>`;
  function say(title, text, body, next) {
    $('title').textContent = title; $('text').textContent = text; $('body').innerHTML = body; $('body').hidden = !body;
    $('next').hidden = !next; $('next').textContent = next || ''; $('next').disabled = false;
  }
  const picked = (fn) => $('body').onchange = (e) => fn(e.target.value);

  const STEPS = {
    part() {
      say('Which way up should you print it?', '3D prints split between their layers. Pick a part to see which way up holds the most weight.',
        `<div class="parts">${Object.entries(PARTS).map(([k, p]) => `<button type="button" data-part="${k}"><img src="${pictures[k]}" width="420" height="420" alt="">${p.name}</button>`).join('')}</div><p class="later">Opening your own file: coming soon.</p>`);
      document.querySelectorAll('[data-part]').forEach((b) => b.addEventListener('click', () => { s.part = b.dataset.part; s.pull = s.part === 'handle' ? 'out' : 'down'; s.pose = 'back'; go('pull'); }));
    },
    pull() {
      say('Which way will it get pulled?', '', choices('Direction of the pull', 'pull', PULLS, s.pull), 'Put it on the printer');
      view.onWall(s.pull); picked((v) => { s.pull = v; view.onWall(v); });
    },
    pose() {
      say('How would you lay it down?', 'The dark lines are the printed layers.', choices('Way up on the printer', 'pose', PARTS[s.part].poses, s.pose), 'Pull until it snaps');
      const show = () => view.onBed(s.pose, pose(s.pose).flip); show(); picked((v) => { s.pose = v; show(); });
    },
    snap() {
      const r = holds()[s.pose], mine = ++run, load = $('load');
      say('Pulling…', '', '', 'Pulling…'); $('next').disabled = true;
      view.onWall(s.pull, s.pose); load.hidden = false; load.className = '';
      const start = performance.now(), time = view.calm.matches ? 0 : 1500;
      const tick = (now) => {
        if (mine !== run) return;
        const t = time ? Math.min(1, Math.max(0, (now - start) / time)) : 1; load.textContent = kg(r.kg * t) + ' kg'; view.strain(t);
        if (t < 1) return requestAnimationFrame(tick);
        load.className = 'snapped'; view.snap(r.at, r.n);
        const b = best(), top = holds()[b].kg;
        const win = s.pose === b || r.kg >= top * .97;
        say(r.split ? 'It split between two layers.' : 'The plastic itself broke.',
          win ? `It took about ${kg(r.kg)} kg. No other way up holds more.` : `It took about ${kg(r.kg)} kg. Another way up holds about ${kg(top)} kg, with the same part and the same plastic.`, '', win ? 'See how to print it' : 'See the strongest way');
        $('next').focus({ preventScroll: true });
      };
      requestAnimationFrame(tick);
    },
    best() {
      const b = best(), h = holds(), top = h[b].kg, names = PARTS[s.part].poses, g = pose(b).support;
      view.onBed(b, pose(b).flip);
      const rows = Object.keys(names).sort((x, y) => (y === b) - (x === b) || h[y].kg - h[x].kg);
      const tie = rows.find((k) => k !== b && h[k].kg >= top * .97);
      say(`Print it ${low(names[b])}.`, (tie ? `${names[tie]} is just as strong but wastes a little more plastic. ` : '') + (g ? `It needs about ${g < 1 ? 'a gram' : Math.round(g) + ' g'} of support plastic.` : 'It needs no support plastic.'),
        `<ul class="bars">${rows.map((k) => `<li class="${k === b ? 'best' : ''}"><div><span>${names[k]}${k === s.pose ? ' (your pick)' : ''}</span><span>${kg(h[k].kg)} kg</span></div><i style="width:${100 * h[k].kg / top}%"></i></li>`).join('')}</ul>
        <details><summary>How this was worked out</summary><p>The part is cut into thousands of small cubes and the stress in each one is calculated. It breaks when a cube passes 51 MPa within a layer, or 17 MPa between layers. Both numbers are from the <a href="https://www.matterhackers.com/r/xFvGl8">Prusament PLA datasheet</a>.</p><p>This assumes solid PLA and a slow, steady pull. A real print can snap sooner, so don't trust it with anything that could hurt someone.</p></details>`, 'Pick another part');
    },
  };
  const NEXT = { pull: 'pose', pose: 'snap', snap: 'best', best: 'part' }, BACK = { pull: 'part', pose: 'pull', snap: 'pose', best: 'pose' };
  function go(step, quiet) {
    run++; s.step = step; app.dataset.step = step; $('load').hidden = true; $('body').onchange = null;
    if (step !== 'part') view.setPart(s.part);
    STEPS[step](); if (!quiet) { scrollTo(0, 0); $('title').focus({ preventScroll: true }); }
  }
  $('next').addEventListener('click', () => go(NEXT[s.step])); $('back').addEventListener('click', () => go(BACK[s.step]));
  function start(saved) {
    try { view = makeScene($('view')); for (const k in PARTS) pictures[k] = view.picture(k); }
    catch (e) { console.error(e); app.dataset.step = 'none'; $('problem').hidden = false; $('panel').hidden = true; return; }
    if (saved && PARTS[saved.part] && STEPS[saved.step]) Object.assign(s, saved);
    go(s.step, true);
  }
  const hot = window.claude?.hot; hot?.snapshot?.(() => ({ ...s }));
  hot?.ready ? hot.ready(start) : start(hot?.data);
}
