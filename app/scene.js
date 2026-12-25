// The workshop: a pegboard wall with the parts on it, and a bench with a printer.
const AXES = { side: [1, 0, 0], stand: [0, 1, 0], back: [0, 0, 1] };
const PULL_DIR = { top: [0, -1, 0], down: [0, -1, 0], hang: [0, -1, 0], out: [0, 0, 1], side: [1, 0, 0] };
const COLOURS = { board: '#e9a820', bench: '#c9955a', plastic: 0x1d4ed8, broken: 0xe2331f, metal: 0xb9bdc4, dark: 0x23252b };

function makeScene(canvas) {
  const T = THREE, V = (a) => new T.Vector3(...a), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const gl = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  gl.localClippingEnabled = true; gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap; gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05;
  const scene = new T.Scene(); scene.background = new T.Color(COLOURS.board); const cam = new T.PerspectiveCamera(28, 1, 10, 4000);

  // Light: a big soft window up on the left, a warm lamp, and reflections of both.
  {
    const room = new T.Scene(), glow = (c, k, w, h, p) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); room.add(m); };
    room.background = new T.Color(0x6f5a3c); glow(0xffffff, 9, 6, 5, [-6, 5, 4]); glow(0xffe2b0, 5, 3, 3, [6, 4, 3]); glow(0xffffff, 2, 10, 2, [0, -5, 5]);
    const maker = new T.PMREMGenerator(gl); scene.environment = maker.fromScene(room, 0.04).texture; maker.dispose();
  }
  const sun = new T.DirectionalLight(0xfff3dd, 3.1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 6; sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.7;
  scene.add(sun, sun.target, new T.HemisphereLight(0xffffff, 0xd9a860, 0.55));

  const paint = (w, h, fn, repeat) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); } return t; };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const standard = (color, roughness, metalness = 0, more) => new T.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const add = (to, geo, mat, x = 0, y = 0, z = 0, shadow = true) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; to.add(m); return m; };
  const block = (w, h, d, r = 1.5) => { const s = new T.Shape(), a = w / 2 - r, b = h / 2 - r; s.moveTo(-a - r, -b); s.absarc(-a, -b, r, Math.PI, 1.5 * Math.PI); s.absarc(a, -b, r, 1.5 * Math.PI, 2 * Math.PI); s.absarc(a, b, r, 0, 0.5 * Math.PI); s.absarc(-a, b, r, 0.5 * Math.PI, Math.PI); return new T.ExtrudeGeometry(s, { depth: d - 1, bevelSize: 0.5, bevelThickness: 0.5, bevelOffset: -0.5, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, -d / 2 + 0.5); };

  // Pegboard: 6 mm holes, 25.4 mm apart, drawn 8 x 8 to a tile so the scuffs don't obviously repeat.
  const HOLE = 25.4, board = new T.Mesh(new T.PlaneGeometry(HOLE * 640, HOLE * 640), standard(0xffffff, 0.62, 0, {
    map: paint(1024, 1024, (c, w) => {
      c.fillStyle = COLOURS.board; c.fillRect(0, 0, w, w);
      for (let i = 0; i < 2600; i++) { c.fillStyle = rnd() > 0.5 ? 'rgba(255,225,140,.05)' : 'rgba(110,60,0,.045)'; c.fillRect(rnd() * w, rnd() * w, 2 + rnd() * 60, 1 + rnd() * 2); }
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
        const x = 64 + 128 * i, y = 64 + 128 * j; c.beginPath(); c.arc(x + 1.5, y + 2, 16.5, 0, 7); c.fillStyle = 'rgba(255,236,176,.75)'; c.fill();
        const g = c.createLinearGradient(x, y - 15, x, y + 15); g.addColorStop(0, '#2b1a05'); g.addColorStop(1, '#6b4410'); c.beginPath(); c.arc(x, y, 15, 0, 7); c.fillStyle = g; c.fill();
      }
    }, [80, 80]),
  }));
  board.receiveShadow = true; scene.add(board);

  // Everything in `lab` has the held side at z = 0. For a part that stands on a table, the whole lab is tipped so that z points up.
  const lab = new T.Group(), holder = new T.Group(); scene.add(lab); lab.add(holder); let table = false; const TIPPED = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2);
  const upright = (x, y, z) => (table ? new T.Vector3(x, -z, y) : new T.Vector3(x, y, z)), upAxis = () => (table ? 2 : 1); // a direction in the room, as the lab sees it

  // Printer and bench. The top of the print plate is y = 0.
  let desk; const bench = new T.Group(), bed = new T.Group(), gantry = new T.Group(), head = new T.Group(); scene.add(bench); bench.add(bed, gantry); gantry.add(head);
  {
    const metal = standard(COLOURS.metal, 0.32, 0.9), dark = standard(COLOURS.dark, 0.5, 0.1), brass = standard(0xd8a441, 0.25, 1), red = standard(0xd0391f, 0.45);
    const wood = standard(0xffffff, 0.75, 0, { map: paint(1024, 512, (c, w, h) => {
      c.fillStyle = COLOURS.bench; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) { const y = rnd() * h, a = 2 + rnd() * 9; c.strokeStyle = `rgba(${rnd() > 0.4 ? '95,52,18' : '240,200,140'},${0.05 + rnd() * 0.13})`; c.lineWidth = 0.6 + rnd() * 2; c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= w; x += 64) c.lineTo(x, y + Math.sin(x / w * 6.283 + i) * a); c.stroke(); }
      c.fillStyle = 'rgba(60,30,8,.55)'; for (const y of [0, h / 2]) c.fillRect(0, y, w, 3);
    }, [3, 3]) });
    add(bench, new T.BoxGeometry(1700, 30, 560), wood, 0, -61, 60, false); desk = add(scene, new T.BoxGeometry(3400, 30, 1700), wood, 0, -15, 300, false); desk.visible = false;
    add(bench, block(250, 26, 250, 6), dark, 0, -32, 0);
    for (const x of [-60, 60]) add(bench, new T.CylinderGeometry(4, 4, 330, 16).rotateX(Math.PI / 2), metal, x, -14, 0);
    const gold = standard(0xffffff, 0.4, 0.35, { map: paint(512, 512, (c, w) => {
      c.fillStyle = '#d3a550'; c.fillRect(0, 0, w, w);
      for (let i = 0; i < 26000; i++) { c.fillStyle = rnd() > 0.5 ? 'rgba(255,232,170,.28)' : 'rgba(80,50,12,.26)'; c.fillRect(rnd() * w, rnd() * w, 1, 1); }
      c.strokeStyle = 'rgba(60,36,8,.5)'; c.lineWidth = 2; c.strokeRect(20, 20, w - 40, w - 40);
    }) });
    add(bed, new T.BoxGeometry(200, 2, 200), gold, 0, -1, 0); add(bed, new T.BoxGeometry(192, 5, 192), dark, 0, -4.6, 0);
    for (const x of [-90, 90]) for (const z of [-90, 90]) add(bed, new T.CylinderGeometry(5, 5, 6, 20), red, x, -10, z);
    for (const x of [-132, 132]) { add(bench, block(20, 330, 20, 2), metal, x, 118, -46); add(bench, new T.BoxGeometry(5, 330, 1), dark, x, 118, -35.6); }
    add(bench, block(284, 20, 20, 2), metal, 0, 292, -46);
    add(gantry, block(284, 18, 16, 2), metal, 0, 36, -46); add(gantry, new T.BoxGeometry(262, 4, 1.5), dark, 0, 36, -37); for (const x of [-132, 132]) add(gantry, block(32, 42, 30, 4), dark, x, 36, -46);
    add(head, block(38, 46, 26, 4), dark, 0, 38, -20); add(head, new T.CylinderGeometry(12.5, 12.5, 2, 32).rotateX(Math.PI / 2), red, 0, 42, -6.6); add(head, new T.CylinderGeometry(4, 4, 3, 20).rotateX(Math.PI / 2), dark, 0, 42, -5.8);
    add(head, new T.BoxGeometry(17, 9, 14), metal, 0, 9.5, 0); add(head, new T.CylinderGeometry(4, 1, 5, 6), brass, 0, 2.6, 0); add(head, block(20, 6, 26, 1), dark, 0, 17, -8);
    const spool = new T.Group(); spool.position.set(-78, 336, -46); bench.add(spool);
    for (const z of [-20, 20]) add(spool, new T.CylinderGeometry(50, 50, 3, 48).rotateX(Math.PI / 2), dark, 0, 0, z); add(spool, new T.CylinderGeometry(41, 41, 38, 48).rotateX(Math.PI / 2), standard(COLOURS.plastic, 0.4));
  }

  // The part's plastic. The shader draws printed layers, bends the part by the solved movement, and warms it as it nears breaking.
  const canFilter = !!gl.getContext().getExtension('OES_texture_float_linear');
  const blank = new T.Data3DTexture(new Float32Array(4), 1, 1, 1); blank.format = T.RGBAFormat; blank.type = T.FloatType; blank.needsUpdate = true;
  const u = { uAxis: { value: new T.Vector3(0, 0, 1) }, uLayers: { value: 0 }, uField: { value: blank }, uLo: { value: new T.Vector3() }, uSpan: { value: new T.Vector3(1, 1, 1) }, uBend: { value: 0 }, uHeat: { value: 0 } };
  const bendable = (m, look) => {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nprecision highp sampler3D; varying vec3 vPart; varying vec3 vUp; uniform sampler3D uField; uniform vec3 uAxis, uLo, uSpan; uniform float uBend;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = position; vUp = normalize(normalMatrix * uAxis); transformed += texture(uField, (position - uLo) / uSpan).xyz * uBend;');
      if (!look) return;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler3D; varying vec3 vPart; varying vec3 vUp; uniform sampler3D uField; uniform vec3 uAxis, uLo, uSpan; uniform float uLayers, uHeat;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float lay = dot(vPart, uAxis) / 1.8, seen = uLayers * (1. - smoothstep(.3, .8, fwidth(lay)));
          diffuseColor.rgb *= 1. - .5 * seen * pow(.5 - .5 * cos(6.2832 * lay), 5.);
          float near = texture(uField, (vPart - uLo) / uSpan).a * uHeat;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .42, .02), smoothstep(.3, .62, near));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .03, .01), smoothstep(.62, .95, near));`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + vUp * sin(6.2832 * lay) * .42 * seen * (1. - abs(dot(normal, vUp))));')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * .35 * smoothstep(.3, .9, near);');
    };
    return m;
  };
  const plastic = (more) => bendable(new T.MeshPhysicalMaterial({ color: COLOURS.plastic, roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 0.9, ...more }), true);
  const plain = new T.MeshPhysicalMaterial({ color: COLOURS.plastic, roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 0.9 });

  // One mesh for the whole part, two for the broken pieces. Seven planes box in the loose piece; the first is the break.
  const world = { whole: [new T.Plane(new T.Vector3(0, -1, 0), 1e5)], keep: [], lose: [] }, local = { keep: [], lose: [] };
  for (const k of ['keep', 'lose']) for (let i = 0; i < 7; i++) { world[k].push(new T.Plane()); local[k].push(new T.Plane()); }
  const pieces = new T.Group(), loose = new T.Group(), caps = {}; let whole, bare, shape = null;
  const count = (k, side, op) => bendable(new T.MeshBasicMaterial({ side, clippingPlanes: world[k], clipIntersection: k === 'keep', colorWrite: false, depthWrite: false, depthFunc: T.AlwaysDepth, stencilWrite: true, stencilFunc: T.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op }), false);
  const parts = {};
  function mesh(mat, order, cast = true) { const m = new T.Mesh(new T.BufferGeometry(), mat); m.castShadow = cast; m.receiveShadow = true; m.renderOrder = order; m.frustumCulled = false; return m; }
  whole = mesh(plastic({ clippingPlanes: world.whole, clipShadows: true }), 5);
  bare = [whole];
  for (const [k, order, to] of [['keep', 1, pieces], ['lose', 3, loose]]) {
    parts[k] = mesh(plastic({ clippingPlanes: world[k], clipIntersection: k === 'keep', clipShadows: true }), 5); to.add(parts[k]); bare.push(parts[k]);
    for (const [side, op] of [[T.BackSide, T.IncrementWrapStencilOp], [T.FrontSide, T.DecrementWrapStencilOp]]) { const c = mesh(count(k, side, op), order, false); c.receiveShadow = false; to.add(c); bare.push(c); }
    caps[k] = new T.Mesh(new T.PlaneGeometry(1, 1), standard(COLOURS.broken, 0.8, 0, { side: T.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: T.NotEqualStencilFunc, stencilFail: T.ReplaceStencilOp, stencilZFail: T.ReplaceStencilOp, stencilZPass: T.ReplaceStencilOp, emissive: COLOURS.broken, emissiveIntensity: 0.25 }));
    caps[k].renderOrder = order + 0.5; caps[k].onAfterRender = (g) => g.clearStencil(); to.add(caps[k]);
  }
  pieces.add(loose); const screws = new T.Group(), props = new T.Group(); holder.add(whole, pieces, screws, props);
  const supports = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), standard(0xf3efe4, 0.6, 0, { clippingPlanes: world.whole, transparent: true, opacity: 0.92 }), 1500); supports.castShadow = true; supports.count = 0; supports.frustumCulled = false; props.add(supports);

  const screwHead = new T.LatheGeometry([[3.8, 0], [3.4, 0.9], [1.8, 1.7], [0, 1.8]].map(([a, b]) => new T.Vector2(a, b)), 24).rotateX(Math.PI / 2), screwMat = standard(0xd9dade, 0.28, 1), slotMat = standard(0x2b2c30, 0.6);
  function putScrews(to, list = [], k = 1) { for (const [x, y, z] of list) { const s = add(to, screwHead, screwMat, x, y, z); s.scale.setScalar(Math.min(1, k)); add(s, new T.BoxGeometry(4.2, 0.9, 0.5), slotMat, 0, 0, 1.5, false).rotation.z = 0.6; add(s, new T.BoxGeometry(0.9, 4.2, 0.5), slotMat, 0, 0, 1.5, false).rotation.z = 0.6; } }

  // The luggage scale that does the pulling. Its own -y points the way it pulls.
  const scale = new T.Group(), ring = new T.Group(); lab.add(scale); let eyelet, screen, writeScreen, unit = 'lb', reading = '0';
  {
    const dark = standard(0x2a2c33, 0.4), web = standard(0xc8361f, 0.8), steel = standard(0xd5d8de, 0.25, 1);
    scale.add(ring); eyelet = add(scale.parent, new T.CylinderGeometry(1.4, 1.4, 11, 16), steel, 0, 0, 0); eyelet.visible = false; add(ring, new T.TorusGeometry(1, 0.13, 14, 48), steel);
    add(scale, new T.CylinderGeometry(1.5, 1.5, 12, 14), steel, 0, -6, 0); add(scale, block(30, 44, 13, 7), dark, 0, -32, 0);
    const c = document.createElement('canvas'); c.width = 256; c.height = 160; screen = new T.CanvasTexture(c); screen.colorSpace = T.SRGBColorSpace;
    writeScreen = (text) => { reading = text; const x = c.getContext('2d'); x.fillStyle = '#cfe0b8'; x.fillRect(0, 0, 256, 160); x.fillStyle = '#1c2616'; x.textAlign = 'right'; x.font = '700 104px "Big Shoulders Display", "Arial Narrow", sans-serif'; x.fillText(text, 188, 116, 172); x.font = '700 42px "Big Shoulders Display", "Arial Narrow", sans-serif'; x.fillText(unit, 240, 116); screen.needsUpdate = true; };
    add(scale, new T.PlaneGeometry(23, 14.4), new T.MeshStandardMaterial({ map: screen, roughness: 0.25, emissive: 0xffffff, emissiveMap: screen, emissiveIntensity: 0.25 }), 0, -25, 6.7, false);
    add(scale, new T.CylinderGeometry(3, 3, 2, 24).rotateX(Math.PI / 2), web, 0, -43, 6.8, false);
    add(scale, new T.BoxGeometry(12, 26, 2.4), web, 0, -65, 0); add(scale, new T.TorusGeometry(9, 2.2, 10, 30), web, 0, -85, 0);
  }

  // What rests on a part instead of pulling it: a shelf that fills with iron weights, or wrenches hung on a peg. They arrive one by one.
  const gear = { shelf: new T.Group(), tools: new T.Group(), weight: new T.Group() }; lab.add(gear.shelf, gear.tools, gear.weight);
  {
    const iron = standard(0x2f3138, 0.45, 0.5), hub = standard(0xb9bdc4, 0.3, 0.9), steel = standard(0xc3c7ce, 0.28, 0.9), grip = standard(0xc8361f, 0.6);
    const item = (to, arrive) => { const g = new T.Group(); g.userData = { arrive, t: 0 }; to.add(g); return g; };
    const plank = item(gear.shelf, 0); add(plank, new T.BoxGeometry(150, 8, 94), standard(0xa86f3a, 0.7), 0, 4, 48);
    for (let i = 0; i < 6; i++) {
      const g = item(gear.shelf, (i + 0.3) / 6), r = 34 - i * 1.5; g.position.set([0, 1.5, -1, 1, -1.5, 0.5][i], 8 + i * 11, 44 + [0, -1, 1, 0.5, -1, 0][i]);
      add(g, new T.LatheGeometry([[0, 0], [r - 1.5, 0], [r, 1.5], [r, 9], [r - 1.5, 10.5], [r - 7, 10.5], [r - 8, 9], [9, 9], [8, 10.5], [0, 10.5]].map(([a, b]) => new T.Vector2(a, b)), 48), iron);
      if (i === 5) add(g, new T.CylinderGeometry(5, 6, 9, 24), hub, 0, 14, 0);
    }
    for (let i = 0; i < 6; i++) { // iron plates for a part of your own, 34 mm in radius before they're scaled to fit
      const g = item(gear.weight, (i + 0.3) / 6), r = 34 - i * 1.5; g.position.set([0, 0.8, -0.6, 0.7, -0.8, 0][i], i * 11, 0);
      add(g, new T.LatheGeometry([[0, 0], [r - 1.5, 0], [r, 1.5], [r, 9], [r - 1.5, 10.5], [r - 7, 10.5], [r - 8, 9], [9, 9], [8, 10.5], [0, 10.5]].map(([a, b]) => new T.Vector2(a, b)), 48), iron); if (i === 5) add(g, new T.CylinderGeometry(5, 6, 9, 24), hub, 0, 14, 0);
    }
    const wrench = (len) => { // a ring at the top to hang by and an open jaw at the bottom
      const s = new T.Shape(), w = 4.2, R = 11; s.absarc(0, 0, R, -Math.PI / 2 + Math.asin(w / R), 1.5 * Math.PI - Math.asin(w / R), false);
      s.lineTo(-w, -len + 12); s.lineTo(-11, -len + 4); s.lineTo(-10, -len - 8); s.lineTo(-5, -len - 9); s.lineTo(-5, -len); s.lineTo(5, -len); s.lineTo(5, -len - 9); s.lineTo(10, -len - 8); s.lineTo(11, -len + 4); s.lineTo(w, -len + 12);
      const hole = new T.Path(); hole.absarc(0, 0, 6.6, 0, 2 * Math.PI, true); s.holes.push(hole);
      return new T.ExtrudeGeometry(s, { depth: 2.6, bevelEnabled: true, bevelSize: 0.7, bevelThickness: 0.7, bevelOffset: -0.7, bevelSegments: 2, curveSegments: 20 });
    };
    for (let i = 0; i < 6; i++) { const len = [92, 84, 76, 68, 60, 52][i], g = item(gear.tools, i / 6); g.position.set(0, -1.6, 8 + i * 4.7); add(g, wrench(len), steel); add(g, block(8.6, len * 0.42, 4.6, 1.5), grip, 0, -len * 0.55, 2); g.rotation.z = [0.05, -0.07, 0.03, -0.04, 0.08, -0.02][i]; }
    for (const k in gear) for (const g of gear[k].children) g.userData.home = { p: g.position.clone(), r: g.rotation.clone() };
  }
  function fitGear() { // what rests on the part grows with it
    for (const k of ['shelf', 'tools']) gear[k].scale.setScalar(spec.k);
  }
  let preview = 0; // how full to show it before the test starts
  const using = () => gear[spec?.load];
  function placeGear(dt) {
    const g = using(); if (!g) return; const own = spec.load === 'weight', leaning = pull === 'lean', fit = own ? Math.max(spec.weight.r, table ? 0 : 0.1 * size.getSize(new T.Vector3()).length()) / 34 : 1, ground = own && table ? -spec.weight.at[2] / fit : -Infinity;
    if (own) { g.scale.set(fit, leaning ? 0.5 * fit : fit, fit); g.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), V(spec.weight.normal)); if (!broke) g.position.copy(V(spec.weight.at)).addScaledVector(V(give), load * bendMost); }
    const lean = load * bendMost / Math.max(20, size.max.z);
    for (const c of g.children) {
      const d = c.userData; if (d.v && leaning) { // they fall the way things fall in the room, however the stack was tilted
        const lab = c.position.clone().multiply(g.scale).applyQuaternion(g.quaternion).add(g.position); if (lab.z < 0.92 * spec.weight.r) continue;
        d.v.z -= 620 * dt; lab.addScaledVector(d.v, dt); c.position.copy(lab.sub(g.position).applyQuaternion(g.quaternion.clone().invert()).divide(g.scale)); c.rotation.x += d.w.x * dt; dirty = true; continue;
      }
      if (d.v) { d.v.y -= 620 * dt; c.position.addScaledVector(d.v, dt); c.rotation.x += d.w.x * dt; c.rotation.z += d.w.z * dt; const floor = ground + d.home.p.y; if (c.position.y < floor) { c.position.y = floor; c.rotation.copy(d.home.r); d.v.set(0, 0, 0); d.w.set(0, 0, 0); continue; } if (c.position.y > -500) dirty = true; else c.visible = false; continue; }
      c.visible = Math.max(filled, preview) >= d.arrive; if (!c.visible) { d.t = 0; continue; } d.t = calm.matches ? 1 : Math.min(1, d.t + dt / 0.22); if (d.t < 1) dirty = true;
      const away = (1 - d.t) ** 2; c.position.copy(d.home.p); c.rotation.copy(d.home.r);
      if (own) c.position.y += away * 60; else if (spec.load === 'shelf') { c.position.y += away * 60; c.position.applyAxisAngle(new T.Vector3(1, 0, 0), lean); c.rotation.x += lean; } else { c.position.z += away * 70; c.position.y -= lean * c.position.z; }
    }
  }
  const dropGear = () => { for (const c of using()?.children || []) { if (calm.matches) { c.visible = false; continue; } c.userData.v = new T.Vector3((rnd() - 0.5) * 70, 10 + rnd() * 30, 40 + rnd() * 70); c.userData.w = new T.Vector3(1 + rnd() * 3, 0, (rnd() - 0.5) * 4);
    if (pull === 'lean') { const n = spec.weight.normal; c.userData.v.set(n[0] * 60, n[1] * 60, 0).multiplyScalar(1 + rnd()); c.userData.w.set(1, 0, 0); } else if (spec.load === 'weight' && table) { // slide off the front and land on the table, clear of the part
      const { at, r } = spec.weight, k = r / 34, v = c.userData.v, h = at[2] / k; v.x *= 0.3; v.z = ((at[1] - size.min.y) / k + 42) / ((v.y + Math.sqrt(v.y ** 2 + 1240 * h)) / 620) * (1 + rnd() * 0.1); c.userData.w.set(0.6, 0, 0);
    } } };

  const chips = new T.InstancedMesh(new T.TetrahedronGeometry(1.5), plain, 22); chips.count = 0; chips.castShadow = true; chips.frustumCulled = false; lab.add(chips); let flying = [];
  const target = new T.Mesh(new T.TorusGeometry(5, 0.9, 10, 40), new T.MeshBasicMaterial({ color: COLOURS.broken })); target.visible = false; holder.add(target);

  // Parts hanging on the board for the first screen.
  const shelf = new T.Group(), hung = {}; scene.add(shelf);
  for (const [id, p] of Object.entries(PARTS)) { const g = new T.Group(); add(g, MESH.geometry(p.make()), plain); putScrews(g, p.screws); shelf.add(g); hung[id] = g; }

  let mode = 'home', id = null, size = new T.Box3(), pull = 'down', spec = null, room = { x: 0, y: 0, w: 1, h: 1 }, dirty = true, still = false;
  let spin = 0, tilt = 0, broke = 0, breakBy = new T.Vector3(), print = 1, tall = 0, wide = 0, shake = 0, wasBad = 0, load = 0, filled = 0, bendMost = 0, give = [0, 0, 0];
  const towards = () => (pull === 'lean' ? spec.weight.normal.map((v) => -v) : table && pull === 'top' ? [0, 0, -1] : PULL_DIR[pull]);
  const look = new T.Vector3(), eye = new T.Vector3(), wantLook = new T.Vector3(), wantEye = new T.Vector3(), turn = new T.Quaternion();
  const setLocal = (hold) => { // tell both sets of planes which box of the part is coming off
    const a = hold.axis, s = hold.side, d = new T.Vector3().setComponent(a, s);
    local.lose[0].setFromNormalAndCoplanarPoint(d, V(hold.at)); let i = 1;
    for (let k = 0; k < 3; k++) { local.lose[i++].set(new T.Vector3().setComponent(k, 1), -hold.box[0][k]); local.lose[i++].set(new T.Vector3().setComponent(k, -1), hold.box[1][k]); }
    local.lose.forEach((p, k) => local.keep[k].copy(p).negate());
    const o = [0, 1, 2].filter((k) => k !== a), w = o.map((k) => hold.box[1][k] - hold.box[0][k]), m = [0, 0, 0]; m[a] = hold.at[a]; for (const k of o) m[k] = (hold.box[0][k] + hold.box[1][k]) / 2;
    for (const k in caps) { caps[k].position.set(...m); caps[k].rotation.set(a === 1 ? Math.PI / 2 : 0, a === 0 ? Math.PI / 2 : 0, 0); caps[k].scale.set(a === 0 ? w[1] : w[0], a === 1 ? w[1] : a === 0 ? w[0] : w[1], 1); }
  };
  const mend = () => { broke = 0; whole.visible = true; pieces.visible = false; loose.position.set(0, 0, 0); loose.rotation.set(0, 0, 0); chips.count = 0; flying = []; u.uBend.value = 0; u.uHeat.value = 0; load = filled = 0; for (const k in gear) for (const c of gear[k].children) { c.userData.t = 0; c.userData.v = null; } };

  // Round the bar if a ring fits there. If not, the ring hangs off a small steel peg on the surface.
  function takeHold(tris) {
    if (pull === 'lean') return;
    const d = towards(), g = MESH.grip(tris, spec.mid, d); if (g) { spec.grip = g; return; }
    const n = V(spec.out || [0, 0, 1]), r = 9, m = V(spec.at).addScaledVector(n, 7).addScaledVector(V(d), 0.87 * r - 1.5);
    eyelet.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), n);
    const along = [0, 1, 2].filter((a) => !d[a]).sort((a, b) => Math.abs(n.getComponent(b)) - Math.abs(n.getComponent(a)))[0]; spec.grip = { middle: m.toArray(), r, along, peg: V(spec.at).addScaledVector(n, 5).sub(m) };
  }
  function placeScale() {
    const d = V(towards()), y = d.clone().negate(), z = table ? new T.Vector3(0, -1, 0) : pull === 'out' ? new T.Vector3(0, 1, 0) : new T.Vector3(0, 0, 1), x = y.clone().cross(z), { r, middle, along } = spec.grip;
    scale.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z)); ring.scale.setScalar(r); ring.position.y = 0; ring.rotation.y = Math.abs(z.getComponent(along)) > 0.5 ? 0 : Math.PI / 2;
    const p = V(middle); if (broke) p.sub(V(spec.at)).applyEuler(loose.rotation).add(V(spec.at)).add(loose.position); else p.addScaledVector(d, load * bendMost);
    scale.position.copy(p).addScaledVector(d, r * 0.0); scale.children.forEach((c) => { if (c !== ring) { if (c.userData.y === undefined) c.userData.y = c.position.y; c.position.y = c.userData.y - r + 1; } });
    if (load > 0.55 && !broke && !calm.matches) scale.position.addScaledVector(x, Math.sin(performance.now() / 21) * 0.35 * (load - 0.55));
  }
  function frame(now) { // where the camera wants to be
    const fov = Math.tan(cam.fov * Math.PI / 360), H = canvas.clientHeight || 1, W = canvas.clientWidth || 1; let r, az, el;
    if (mode === 'home') {
      const two = Math.max(132 / room.w, 132 / room.h) < Math.max(268 / room.w, 78 / room.h), // whichever hangs them bigger
         spots = two ? [[-62, 62], [62, 62], [-62, -62], [62, -62]] : [[-195, 0], [-65, 0], [65, 0], [195, 0]];
      Object.keys(hung).forEach((k, i) => { const c = homeMiddle[k]; hung[k].position.set(spots[i][0] - c.x, spots[i][1] - c.y + (two ? 8 : 6), 0); });
      wantLook.set(0, 0, 10); az = 0.16 + spin * 0.4; el = 0.12 + tilt * 0.4; const across = two ? 132 : 268, up = two ? 132 : 78;
      const dist = Math.max(across / (fov * room.w / H), up / (fov * room.h / H)); put(dist, az, el); return;
    }
    const s = size.getSize(new T.Vector3());
    const around = (from) => { // turn as far as it can go without seeing past the end of the wall
      const mid = room.x + room.w / 2, end = (px) => Math.PI / 2 - Math.atan(2 * fov * px / H) - 0.1;
      spin = Math.max(-end(W - mid) - from, Math.min(Math.max(0, end(mid) - from), spin)); return from + spin;
    };
    if (mode === 'wall') { // the part and the scale pulling on it
      const b = size.clone(), g = 1.8 * room4lines(); if (spec.ready) b.expandByPoint(V([size.max.x + 1.7 * g, above() ? size.max.y + g : size.min.y - (table ? 0 : g), 0])); if (table && spec.ready) b.expandByPoint(V([size.min.x - g, size.min.y - g, 0])); if (scale.visible) b.expandByPoint(V(spec.grip.middle).addScaledVector(V(towards()), 98 + spec.grip.r)); if (spec.load === 'shelf') b.expandByPoint(V([76, 78, 95].map((v) => v * spec.k))).expandByPoint(V([-76 * spec.k, 0, 0])); if (spec.load === 'tools') b.expandByPoint(V([0, -100 * spec.k, 40 * spec.k])); if (spec.weight && using()) { const { at, r: w, normal } = spec.weight; if (pull === 'lean') b.expandByPoint(V(at).addScaledVector(V(normal), 1.2 * w)); else for (const t of [-1, 1]) b.expandByPoint(V(at).add(upright(t * w, t > 0 ? 2.4 * w : 0, t * w))); } b.getCenter(wantLook).applyQuaternion(lab.quaternion); r = b.getSize(s).length() / 2 + 6; az = around(table ? 0.5 : 0.74); el = (spec.load === 'shelf' ? 0.06 : 0.26) + tilt; }
    else if (mode === 'hand') { wantLook.set(0, 0, 0); r = s.length() / 2 + 8; az = 0.0; el = 0.0; }
    else { wantLook.set(0, tall * 0.46 + 4, 0); r = Math.max(66, tall * 0.62 + 18, wide * 0.6 + 14); az = around(0.5); el = 0.34 + tilt; }
    put(r / (fov * Math.min(room.w, room.h * 1.02) / H), az, el);
    function put(d, a, e) { wantEye.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(d).add(wantLook); }
  }
  const homeMiddle = {}; for (const k in hung) { const b = new T.Box3().setFromObject(hung[k]); homeMiddle[k] = b.getCenter(new T.Vector3()); }

  let last = 0, turned = null, drawn = null;
  function draw(now = 0) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!dirty) return; dirty = false;
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, dpr = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) { gl.setPixelRatio(dpr); gl.setSize(w, h, false); cam.aspect = w / h; }
    frame(); if (still === 'near') { look.copy(wantLook); eye.copy(wantEye).sub(wantLook).multiplyScalar(1.12).add(wantLook); still = false; } const ease = still ? 1 : 1 - Math.exp(-dt * 7); look.lerp(wantLook, ease); eye.lerp(wantEye, ease);
    if (eye.distanceTo(wantEye) > 0.3 || look.distanceTo(wantLook) > 0.1) dirty = true; still = false;
    if (print < 1) { print = Math.min(1, print + dt / 1.9); dirty = true; }
    const up = print * tall;
    if (mode === 'bench') {
      const t = now / 1000, busy = print < 1, sway = busy ? Math.sin(t * 5.1) * Math.min(26, wide * 0.3) : 0;
      bed.position.z = sway; holder.position.z = base.z + sway; world.whole[0].constant = busy ? up + 0.01 : 1e5;
      head.position.x = busy ? Math.sin(t * 13) * Math.min(44, wide * 0.42) : 74; gantry.position.y = busy ? up + 0.4 : Math.max(150, tall + 40); gantry.userData.y = gantry.userData.y ?? gantry.position.y; if (!busy) { gantry.userData.y += (gantry.position.y - gantry.userData.y) * Math.min(1, dt * 4); if (Math.abs(gantry.position.y - gantry.userData.y) > 0.5) dirty = true; gantry.position.y = gantry.userData.y; } else gantry.userData.y = gantry.position.y;
    } else world.whole[0].constant = 1e5;
    if (load > 0 && !broke) dirty = true;
    if (broke > 0) {
      const wasAt = broke; broke = Math.min(1, broke + dt / 0.5); const k = 1 + 1.6 * (broke - 1) ** 3 + 0.6 * (broke - 1) ** 2; // overshoots, then settles
      const tip = table && pull !== 'side'; loose.position.copy(breakBy).multiplyScalar((tip ? 24 : 17) * k); loose.rotation.set(pull === 'down' || pull === 'hang' || pull === 'top' ? (tip ? 0.3 : 0.2) * k : 0, pull === 'side' ? 0.2 * k : 0, 0);
      if (pull === 'lean') loose.rotation.set(-0.3 * k * breakBy.y, 0.3 * k * breakBy.x, 0);
      const pivot = V(spec.at); loose.position.add(pivot).sub(pivot.clone().applyEuler(loose.rotation)); if (wasAt < 1) dirty = true;
    }
    if (flying.length) {
      const m = new T.Matrix4(), q = new T.Quaternion(); flying.forEach((f, i) => { f.v.addScaledVector(upright(0, 1, 0), -420 * dt); f.p.addScaledVector(f.v, dt); f.a += dt * 9; q.setFromAxisAngle(f.v.clone().normalize(), f.a); chips.setMatrixAt(i, m.compose(f.p, q, V([f.s, f.s, f.s]))); }); chips.instanceMatrix.needsUpdate = true;
      if (flying.every((f) => f.p.getComponent(upAxis()) < -400)) { flying = []; chips.count = 0; } dirty = true;
    }
    shake = Math.max(0, shake - dt * 2.6); if (shake) dirty = true;
    if (mode === 'wall') placeGear(dt);
    render(w, h, shake ? Math.sin(now / 13) * shake * 2 : 0);
    if (mode === 'home') turned?.(); drawn?.(mode === 'wall' && spec ? lines(w, h) : null);
  }
  function lines(w, h) { // where the three measuring lines go on screen: along the bottom, down the side, and up the back edge
    const { min: a, max: b } = size, gap = room4lines(), y = above() ? b.y + gap : a.y - gap, at = (x, y, z) => { const p = lab.localToWorld(new T.Vector3(x, y, z)).project(cam); return [(p.x + 1) * w / 2, (1 - p.y) * h / 2]; };
    const list = table ? [[[a.x, a.y - gap, 0], [b.x, a.y - gap, 0]], [[b.x + gap, a.y, 0], [b.x + gap, b.y, 0]], [[a.x - gap, a.y, 0], [a.x - gap, a.y, b.z]]]
      : [[[a.x, y, b.z], [b.x, y, b.z]], [[b.x, y, 0], [b.x, y, b.z]], [[b.x + gap, a.y, 0], [b.x + gap, b.y, 0]]];
    const mid = at(...size.getCenter(new T.Vector3()).toArray());
    const out = list.map(([p, q]) => { const A = at(...p), B = at(...q), m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], d = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, n = [(B[1] - A[1]) / d, (A[0] - B[0]) / d], s = (m[0] - mid[0]) * n[0] + (m[1] - mid[1]) * n[1] < 0 ? -1 : 1; return { a: A, b: B, to: [m[0] + n[0] * s * (18 + 18 * Math.abs(n[0])), m[1] + n[1] * s * (18 + 18 * Math.abs(n[0]))], mm: Math.hypot(...p.map((v, i) => v - q[i])) }; });
    const [l, r] = out, near = 70 - (r.to[0] - l.to[0]); if (near > 0 && Math.abs(l.to[1] - r.to[1]) < 30) { l.to[0] -= near / 2; r.to[0] += near / 2; } // side by side, never on top of each other
    return out;
  }
  const room4lines = () => 0.11 * size.getSize(new T.Vector3()).length(), above = () => !table && (spec.load === 'tools' || (spec.load === 'scale' && pull !== 'out')); // on the side the load isn't
  function render(w, h, jolt = 0) {
    holder.updateMatrixWorld(true); for (const k of ['keep', 'lose']) local[k].forEach((p, i) => world[k][i].copy(p).applyMatrix4(k === 'lose' ? loose.matrixWorld : holder.matrixWorld));
    if (scale.visible) placeScale(); eyelet.visible = scale.visible && !!spec.grip.peg; if (eyelet.visible) eyelet.position.copy(scale.position).add(spec.grip.peg);
    cam.position.copy(eye); cam.position.y += jolt; cam.lookAt(look); cam.near = Math.max(1, eye.distanceTo(look) - 700); cam.far = eye.distanceTo(look) + 9000;
    cam.setViewOffset(w, h, w / 2 - (room.x + room.w / 2), h / 2 - (room.y + room.h / 2), w, h);
    const f = mode === 'home' ? 290 : 150; if (sun.shadow.camera.right !== f) { Object.assign(sun.shadow.camera, { left: -f, right: f, top: f, bottom: -f, near: 10, far: 900 }); sun.shadow.camera.updateProjectionMatrix(); }
    sun.target.position.copy(wantLook); sun.position.set(-150, 260, 300).add(wantLook); if (mode === 'wall' || mode === 'home') sun.position.set(-130, 210, 300).add(wantLook);
    gl.render(scene, cam);
  }
  let base = new T.Vector3(); const loop = (now) => { draw(now); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  new ResizeObserver(() => { dirty = still = true; }).observe(canvas);

  const show = (m) => {
    const fresh = mode !== m; mode = m; table = m === 'wall' && !!spec?.table; if (table) lab.quaternion.copy(TIPPED); else lab.quaternion.identity(); desk.visible = table; if (fresh) spin = tilt = 0; dirty = true;
    shelf.visible = m === 'home'; holder.visible = m !== 'home'; bench.visible = m === 'bench'; scale.visible = m === 'wall' && !!spec?.ready && !using(); for (const k in gear) gear[k].visible = m === 'wall' && !!spec?.ready && spec.load === k; screws.visible = m === 'wall'; props.visible = m === 'bench'; target.visible = false;
    board.position.z = m === 'bench' ? -230 : table ? -Math.max(230, size.max.y + 60) : m === 'hand' ? -260 : 0; if (m !== 'bench') { holder.position.set(0, 0, 0); holder.quaternion.identity(); }
    return fresh;
  };
  const jump = () => { still = true; }, arrive = () => { still = calm.matches ? true : 'near'; }; // cut to a new view, then settle in from a little further back
  function poseTurn(way, flip) {
    const q = new T.Quaternion(), s = flip ? -1 : 1;
    if (way === 'back') q.setFromAxisAngle(new T.Vector3(1, 0, 0), -s * Math.PI / 2);
    if (way === 'side') q.setFromAxisAngle(new T.Vector3(0, 0, 1), s * Math.PI / 2);
    if (way === 'stand' && flip) q.setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI);
    return q;
  }
  function layDown(way, plan) {
    turn.copy(poseTurn(way, plan.flip)); const b = new T.Box3();
    for (let i = 0; i < 8; i++) b.expandByPoint(new T.Vector3(i & 1 ? size.max.x : size.min.x, i & 2 ? size.max.y : size.min.y, i & 4 ? size.max.z : size.min.z).applyQuaternion(turn));
    const m = b.getCenter(new T.Vector3()); base.set(-m.x, -b.min.y, -m.z); holder.quaternion.copy(turn); holder.position.copy(base); tall = b.max.y - b.min.y; wide = Math.max(b.max.x - b.min.x, b.max.z - b.min.z);
    u.uAxis.value.set(...AXES[way]); u.uLayers.value = 1;
    const mat = new T.Matrix4(), step = plan.step, a = AXES[way].indexOf(1); supports.count = Math.min(1500, plan.columns.length);
    for (let i = 0; i < supports.count; i++) { const c = plan.columns[i], s = [step * 0.5, step * 0.5, step * 0.5], p = [0, 1, 2].map((k) => (c[k] + c[k + 3]) / 2); s[a] = Math.abs(c[a + 3] - c[a]) + step; supports.setMatrixAt(i, mat.compose(V(p), new T.Quaternion(), V(s))); }
    supports.instanceMatrix.needsUpdate = true;
  }

  // Dragging looks around; in the hand it turns the part over. A tap without a drag picks a spot on the part.
  let from = null, onTap = null; const ray = new T.Raycaster(), grip = new T.Quaternion();
  const drag = (dx, dy) => { if (mode === 'hand') holder.quaternion.premultiply(grip.setFromEuler(new T.Euler(dy, dx, 0))); else { spin = Math.max(-1.35, Math.min(1.35, spin - dx)); tilt = mode === 'home' ? Math.max(-1.35, Math.min(1.35, tilt + dy)) : Math.max(-0.35, Math.min(0.7, tilt + dy)); } dirty = true; };
  function tap(x, y) {
    if (!onTap) return; const r = canvas.getBoundingClientRect(); cam.updateMatrixWorld(); ray.setFromCamera(new T.Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), cam);
    const hit = ray.intersectObject(whole)[0]; onTap(hit ? { point: holder.worldToLocal(hit.point.clone()).toArray(), normal: hit.face.normal.toArray() } : null);
  }
  const letGo = () => { from = null; canvas.style.cursor = ''; };
  canvas.addEventListener('pointerdown', (e) => { if (e.button || !e.isPrimary || e.ctrlKey) return; canvas.style.cursor = 'grabbing'; from = { x: e.clientX, y: e.clientY, far: 0 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (!from) return; if (!(e.buttons & 1)) return letGo(); /* the release got lost, on a context menu for example */ const dx = e.clientX - from.x, dy = e.clientY - from.y; from.far += Math.abs(dx) + Math.abs(dy); from.x = e.clientX; from.y = e.clientY; if (from.far > 6) drag(dx / 140, dy / 140); });
  canvas.addEventListener('pointerup', (e) => { if (from && from.far <= 6) tap(e.clientX, e.clientY); letGo(); }); for (const k of ['pointercancel', 'lostpointercapture', 'contextmenu']) canvas.addEventListener(k, letGo);
  canvas.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.2], ArrowDown: [0, 0.2] }[e.key]; if (d) { e.preventDefault(); drag(...d); }
    if (e.key === 'Enter' && onTap) { const r = canvas.getBoundingClientRect(); tap(r.left + room.x + room.w / 2, r.top + room.y + room.h / 2); }
  });

  return {
    calm,
    unit(name, text) { unit = name; writeScreen(text); dirty = true; },
    whenDrawn(fn) { drawn = fn; }, whenTurned(fn) { turned = fn; }, // the home view moved, so the buttons over the parts have to follow
    room(x, y, w, h) { room = { x, y, w: Math.max(80, w), h: Math.max(80, h) }; dirty = true; },
    spots(moving) { // where each hung part sits on screen, so its button can sit on top of it
      if (!moving) { frame(); eye.copy(wantEye); look.copy(wantLook); render(canvas.clientWidth, canvas.clientHeight); } const out = {};
      for (const k in hung) { const p = hung[k].position.clone().add(homeMiddle[k]), a = p.clone().add(new T.Vector3(-58, 58, 0)).project(cam), b = p.add(new T.Vector3(58, -58, 0)).project(cam), W = canvas.clientWidth / 2, H = canvas.clientHeight / 2; out[k] = { x: (a.x + 1) * W, y: (1 - a.y) * H, w: (b.x - a.x) * W, h: (a.y - b.y) * H }; }
      return out;
    },
    home() { show('home'); onTap = null; jump(); },
    // A part on the wall, or on the table. `next` is { at, mid, out, screws, load, weight, table, ready, k }.
    load(key, tris, next) {
      spec = next; spec.tris = tris; if (key !== id) { id = key; shape?.dispose(); shape = MESH.geometry(tris); bare.forEach((m) => { m.geometry = shape; }); size.copy(shape.boundingBox); }
      screws.clear(); putScrews(screws, next.screws, next.k); mend(); fitGear(); dirty = true;
    },
    hand(fn, below) { mend(); show('hand'); holder.quaternion.setFromEuler(new T.Euler(0.5, -0.6, 0)); if (below) holder.quaternion.setFromEuler(new T.Euler(-0.75, -0.5, 0)).multiply(TIPPED); /* most files have z pointing up, so this shows the underside */ jump(); u.uLayers.value = 0; onTap = fn; },
    aimAt(fn) { mend(); show('wall'); scale.visible = false; u.uLayers.value = 0; onTap = fn; },
    onWall(dir, way) { mend(); pull = dir; const fresh = show('wall'); takeHold(spec.tris); preview = way ? 0 : 0.4; if (fresh) arrive(); onTap = null; writeScreen('0'); u.uLayers.value = way ? 1 : 0; if (way) u.uAxis.value.set(...AXES[way]); },
    onBench(way, plan) { mend(); if (show('bench')) arrive(); onTap = null; layDown(way, plan); print = calm.matches ? 1 : 0; dirty = true; },
    field(grid, data, most, moved = [0, 0, 0]) {
      give = moved;
      const t = new T.Data3DTexture(data, ...grid.n); t.format = T.RGBAFormat; t.type = T.FloatType; t.minFilter = t.magFilter = canFilter ? T.LinearFilter : T.NearestFilter; t.needsUpdate = true;
      if (u.uField.value !== blank) u.uField.value.dispose(); u.uField.value = t; u.uLo.value.set(...grid.lo); u.uSpan.value.set(...grid.n.map((v) => v * grid.h)); bendMost = size.getSize(new T.Vector3()).length() * 0.075; spec.bend = most ? bendMost / most : 0;
    },
    strain(k, text, full = k) { load = Math.max(0.001, k); filled = Math.max(0.001, full); u.uBend.value = k * spec.bend; u.uHeat.value = k; writeScreen(text); dirty = true; },
    snap(hold) {
      setLocal(hold); u.uBend.value = 0; u.uHeat.value = 0.55; whole.visible = false; pieces.visible = true; breakBy.copy(V(towards())).multiplyScalar(0.6).add(new T.Vector3().setComponent(hold.axis, hold.side)).normalize(); if (pull === 'lean') breakBy.set(towards()[0], towards()[1], 0).normalize(); else if (table && towards()[2]) breakBy.copy(upright(0.5, 0, 0.87)); else if (breakBy.y > 0) breakBy.set(0, 0.25, 0.97); // a top that comes off under a load slides forward, it doesn't float up
      broke = calm.matches ? 1 : 0.02; if (calm.matches) { dropGear(); dirty = true; return; }
      dropGear(); shake = 1; flying = Array.from({ length: 22 }, () => ({ p: V(hold.at).add(new T.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(9)), v: upright((rnd() - 0.5) * 170, rnd() * 130, 30 + rnd() * 150), a: rnd() * 6, s: 0.4 + rnd() })); chips.count = 22; dirty = true;
    },
    // Small pictures of the part each way up, for the choices.
    pictures(plans) {
      const out = {}, keep = { mode, room, spin, tilt, eye: eye.clone(), look: look.clone(), print }; spin = tilt = 0;
      gl.setPixelRatio(1); gl.setSize(360, 280, false); cam.aspect = 360 / 280; room = { x: 0, y: 0, w: 360, h: 280 }; mend(); show('bench'); gantry.visible = false; print = 1; world.whole[0].constant = 1e5; bed.position.z = 0;
      for (const way in plans) {
        layDown(way, plans[way]); const s = Math.max(tall * 0.56 + 9, wide * 0.5 + 9) / Math.tan(cam.fov * Math.PI / 360); look.set(0, tall * 0.45, 0); wantLook.copy(look); eye.set(Math.sin(0.5) * Math.cos(0.42), Math.sin(0.42), Math.cos(0.5) * Math.cos(0.42)).multiplyScalar(s).add(look);
        render(360, 280); out[way] = canvas.toDataURL('image/jpeg', 0.86);
      }
      gantry.visible = true; ({ room, spin, tilt, print } = keep); eye.copy(keep.eye); look.copy(keep.look); canvas.width = 1; show(keep.mode); dirty = true; return out; // nothing is drawn here: the next frame is the new view
    },
  };
}
