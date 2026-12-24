// Draws the part, turns it over on the printer bed, and breaks it where the solver says it breaks.
const SHAPES = {
  // Boxes are [x0,x1,y0,y1,z0,z1] in mm. An outline is drawn flat and given a thickness along one axis.
  // `moves` is the one piece that can come away; without it the whole part can split.
  hook: { boxes: [[-15, 15, -30, 30, 0, 5]], outline: { along: 'x', from: -5, to: 5, points: [[4, -20], [45, -20], [45, 5], [35, 5], [35, -10], [4, -10]] }, pull: [0, -10, 30] },
  bracket: { boxes: [], outline: { along: 'x', from: -10, to: 10, points: [[0, -70], [5, -70], [5, -5], [75, -5], [75, 0], [0, 0]] }, rib: [[-4, 4], [-60, 4], [-4, 61]], pull: [0, 0, 67] },
  handle: { boxes: [], outline: { along: 'y', from: -5, to: 5, points: [[-50, 0], [-40, 0], [-40, 25], [40, 25], [40, 0], [50, 0], [50, 35], [-50, 35]] }, pull: [0, 0, 30] },
  rack: { boxes: [[-50, 50, -20, 20, 0, 5], [-35, -25, -5, 5, 4, 45], [25, 35, -5, 5, 4, 45], [-5, 5, -5, 5, 4, 45]], pull: [0, 5, 36], moves: 3 },
};
const AXES = { side: [1, 0, 0], stand: [0, 1, 0], back: [0, 0, 1] };
const PULL_DIR = { down: [0, -1, 0], out: [0, 0, 1], side: [1, 0, 0] };

function makeScene(canvas) {
  const T = THREE, V = (a) => new T.Vector3(...a), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  gl.localClippingEnabled = true; gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, 10, 2000);
  scene.add(new T.HemisphereLight(0xffffff, 0xffd970, 1.9));
  const sun = new T.DirectionalLight(0xffffff, 2.6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 5; sun.shadow.bias = -0.002; sun.shadow.normalBias = 0.6;
  Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 10, far: 500 }); scene.add(sun, sun.target);
  const wall = new T.Mesh(new T.PlaneGeometry(900, 900), new T.ShadowMaterial({ opacity: .22 })); wall.receiveShadow = true; scene.add(wall);
  const bed = new T.Mesh(new T.BoxGeometry(150, 5, 150), new T.MeshStandardMaterial({ color: 0x3a3d46, roughness: .9 })); bed.position.y = -2.5; bed.receiveShadow = true; scene.add(bed);

  const holder = new T.Group(); scene.add(holder);
  const layers = { axis: { value: new T.Vector3(0, 0, 1) }, show: { value: 0 } };
  const planes = { keep: new T.Plane(), lose: new T.Plane() };
  const plastic = (clip) => {
    const m = new T.MeshStandardMaterial({ color: 0x2f55e0, roughness: .55, clippingPlanes: clip, clipShadows: true });
    m.onBeforeCompile = (s) => {
      s.uniforms.uAxis = layers.axis; s.uniforms.uShow = layers.show;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPart;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPart; uniform vec3 uAxis; uniform float uShow;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float at = dot(vPart, uAxis) / 2.5, wide = fwidth(at);
          float gap = abs(fract(at) - .5) * 2.;
          float line = smoothstep(.72 - wide, .72 + wide, gap) * (1. - smoothstep(.5, 1.2, wide));
          diffuseColor.rgb *= 1. - .62 * line * uShow;`);
    };
    return m;
  };
  // The broken face: count how many solids the cut passes through in the stencil, then paint the plane red there.
  const counter = (clip, side, op) => new T.MeshBasicMaterial({ side, clippingPlanes: clip, colorWrite: false, depthWrite: false, depthFunc: T.AlwaysDepth, stencilWrite: true, stencilFunc: T.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op });
  const caps = {};
  for (const [k, order] of [['keep', 1], ['lose', 3]]) {
    const m = new T.MeshBasicMaterial({ color: 0xcf2318, side: T.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: T.NotEqualStencilFunc, stencilFail: T.ReplaceStencilOp, stencilZFail: T.ReplaceStencilOp, stencilZPass: T.ReplaceStencilOp });
    caps[k] = new T.Mesh(new T.PlaneGeometry(400, 400), m); caps[k].renderOrder = order + .5; caps[k].onAfterRender = (g) => g.clearStencil(); caps[k].visible = false;
  }
  const box = (b) => { // a box with a small chamfer, so edges catch the light
    const c = .7, w = b[1] - b[0], h = b[3] - b[2], s = new T.Shape();
    s.moveTo(b[0] + c, b[2] + c); s.lineTo(b[1] - c, b[2] + c); s.lineTo(b[1] - c, b[3] - c); s.lineTo(b[0] + c, b[3] - c); s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: b[5] - b[4] - 2 * c, bevelEnabled: true, bevelSize: c, bevelThickness: c, bevelSegments: 1 });
    g.translate(0, 0, b[4] + c); return g;
  };
  const outline = (o) => {
    const c = .7, s = new T.Shape(), pts = o.points, n = pts.length;
    const area = pts.reduce((a, p, i) => a + p[0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * p[1], 0), way = area > 0 ? 1 : -1;
    pts.forEach((p, i) => { // pull each corner in by the chamfer, which the bevel then adds back
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], u = [Math.sign(p[0] - a[0]), Math.sign(p[1] - a[1])], v = [Math.sign(b[0] - p[0]), Math.sign(b[1] - p[1])];
      const q = [p[0] - way * c * (u[1] + v[1]), p[1] + way * c * (u[0] + v[0])]; i ? s.lineTo(...q) : s.moveTo(...q);
    });
    s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: o.to - o.from - 2 * c, bevelEnabled: true, bevelSize: c, bevelThickness: c, bevelSegments: 1 });
    g.translate(0, 0, o.from + c);
    if (o.along === 'x') g.rotateY(-Math.PI / 2); else g.rotateX(Math.PI / 2);
    return g;
  };
  const rib = (p) => { // triangle in the y-z plane, extruded across x
    const s = new T.Shape(); p.forEach(([y, z], i) => i ? s.lineTo(z, y) : s.moveTo(z, y)); s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: 5, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(2.5, 0, 0); return g;
  };
  let part = null, size = null, lose = null;
  function build(name) {
    holder.clear(); part = name;
    const s = SHAPES[name], keep = new T.Group(); lose = new T.Group(); size = new T.Box3();
    const geos = s.boxes.map(box); if (s.outline) geos.push(outline(s.outline)); if (s.rib) geos.push(rib(s.rib));
    geos.forEach((g, i) => {
      g.computeBoundingBox(); size.union(g.boundingBox);
      const loose = s.moves === undefined || s.moves === i;
      for (const [grp, clip, on] of [[keep, loose ? [planes.keep] : [], true], [lose, [planes.lose], loose]]) {
        if (!on) continue;
        const a = new T.Mesh(g, plastic(clip)); a.castShadow = a.receiveShadow = true; grp.add(a);
        a.renderOrder = 5;
        if (clip.length) for (const [side, op] of [[T.BackSide, T.IncrementWrapStencilOp], [T.FrontSide, T.DecrementWrapStencilOp]]) {
          const c = new T.Mesh(g, counter(clip, side, op)); c.renderOrder = grp === keep ? 1 : 3; c.visible = false; c.userData.count = true; grp.add(c);
        }
      }
    });
    keep.add(caps.keep); lose.add(caps.lose); holder.add(keep, lose); mend();
  }
  const local = { keep: new T.Plane(), lose: new T.Plane() };
  const showCuts = (on) => holder.traverse((o) => { if (o.userData.count || o === caps.keep || o === caps.lose) o.visible = on; });
  function mend() { broken = 0; showCuts(false); local.keep.set(new T.Vector3(1, 0, 0), 1e4); local.lose.set(new T.Vector3(1, 0, 0), -1e4); lose.position.set(0, 0, 0); lose.quaternion.identity(); }

  const arrow = new T.Group(), red = new T.MeshBasicMaterial({ color: 0x17181c });
  const shaft = new T.Mesh(new T.CylinderGeometry(1.7, 1.7, 1, 20), red), head = new T.Mesh(new T.ConeGeometry(5.5, 11, 28), red); arrow.add(shaft, head); scene.add(arrow);
  let pull = 'down', reach = 24;
  function drawArrow() {
    const d = V(PULL_DIR[pull]), s = SHAPES[part], p = V(s.pull), start = p.clone();
    // begin at the surface of the part, on the side it is pulled towards
    if (pull === 'down') start.y = part === 'hook' ? -20 : -5; if (pull === 'out') start.z = part === 'handle' ? 35 : part === 'bracket' ? 75 : 45; if (pull === 'side') start.x = part === 'bracket' ? 10 : 5;
    if (part === 'hook' && pull === 'out') start.y = -3; if (part === 'bracket' && pull !== 'down') start.y = -2.5; if (part === 'handle' && pull !== 'out') start.z = 30; if (part === 'handle' && pull === 'side') start.x = 50; if (part === 'rack' && pull !== 'down') start.y = 0;
    arrow.position.copy(start).addScaledVector(d, 2); arrow.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d);
    shaft.scale.y = reach; shaft.position.y = reach / 2; head.position.y = reach + 5;
  }

  const turn = new T.Quaternion(), want = new T.Quaternion(), place = new T.Vector3(), wantPlace = new T.Vector3();
  let mode = 'wall', tall = 0, spin = 0, broken = 0, breakDir = new T.Vector3(), hop = 1, dirty = true;
  const eye = new T.Vector3(), look = new T.Vector3();
  function poseTurn(pose, flip) {
    const q = new T.Quaternion(), s = flip ? -1 : 1;
    if (pose === 'back') q.setFromAxisAngle(new T.Vector3(1, 0, 0), -s * Math.PI / 2);
    if (pose === 'side') q.setFromAxisAngle(new T.Vector3(0, 0, 1), s * Math.PI / 2);
    if (pose === 'stand' && flip) q.setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI);
    return q;
  }
  function aim() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, asp = w / h;
    if (cam.aspect !== asp || gl.domElement.width !== Math.round(w * gl.getPixelRatio())) { gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.setSize(w, h, false); cam.aspect = asp; }
    const onWall = mode === 'wall', b = size.clone();
    const span = b.getSize(new T.Vector3());
    if (onWall) b.getCenter(look).add(new T.Vector3(3, -6, 4)); else look.set(0, Math.max(14, tall * .44), 0);
    const r = onWall ? span.length() / 2 + 20 : Math.max(66, tall * .82), half = Math.tan(cam.fov * Math.PI / 360) * Math.min(1, asp * .95), dist = r / half * .92;
    const az = (onWall ? .72 : .6) + spin, el = onWall ? .32 : .5;
    eye.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist).add(look);
    cam.position.copy(eye); cam.lookAt(look); cam.updateProjectionMatrix();
    sun.position.set(-70, 150, 130).add(look); sun.target.position.copy(look);
  }
  function draw(now = 0) {
    const dt = Math.min(.05, (now - (draw.t || now)) / 1000); draw.t = now;
    if (hop < 1) { hop = Math.min(1, hop + dt / .55); dirty = true; }
    if (dirty && size) {
      const e = 1 - (1 - hop) ** 3;
      holder.quaternion.copy(turn).slerp(want, e); holder.position.copy(place).lerp(wantPlace, e); holder.position.y += Math.sin(Math.PI * e) * (mode === 'bed' ? 22 : 0);
      if (broken) { const k = broken; lose.position.copy(breakDir).multiplyScalar(13 * k); lose.rotation.set(pull === 'down' ? .22 * k : 0, pull === 'side' ? .22 * k : 0, 0); }
      holder.updateMatrixWorld(true);
      planes.keep.copy(local.keep).applyMatrix4(holder.matrixWorld); planes.lose.copy(local.lose).applyMatrix4(lose.matrixWorld);
      if (arrow.visible) drawArrow();
      aim(); gl.render(scene, cam); dirty = false;
    }
    if (broken > 0 && broken < 1) { broken = Math.min(1, broken + dt / .35); dirty = true; }
  }
  (function loop(now) { draw(now); requestAnimationFrame(loop); })();
  new ResizeObserver(() => { dirty = true; }).observe(canvas);
  document.fonts?.ready.then(() => { dirty = true; });

  let from = null;
  canvas.addEventListener('pointerdown', (e) => { from = [e.clientX, spin]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (from) { spin = Math.max(-1.3, Math.min(1.3, from[1] - (e.clientX - from[0]) / 160)); dirty = true; } });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { from = null; });
  canvas.addEventListener('keydown', (e) => { const d = { ArrowLeft: .2, ArrowRight: -.2 }[e.key]; if (d) { e.preventDefault(); spin = Math.max(-1.3, Math.min(1.3, spin + d)); dirty = true; } });

  return {
    setPart(name) { if (part !== name) build(name); dirty = true; },
    onWall(dir, axis) { // as it is used; `axis` draws the print layers
      mode = 'wall'; pull = dir; mend(); wall.visible = arrow.visible = true; bed.visible = false; reach = 24; spin = 0;
      layers.show.value = axis ? 1 : 0; if (axis) layers.axis.value.set(...AXES[axis]);
      want.identity(); wantPlace.set(0, 0, 0); hop = 1; dirty = true;
    },
    onBed(pose, flip) {
      const fresh = mode !== 'bed'; mode = 'bed'; mend(); wall.visible = arrow.visible = false; bed.visible = true; if (fresh) spin = 0;
      layers.show.value = 1; layers.axis.value.set(...AXES[pose]);
      turn.copy(holder.quaternion); place.copy(holder.position);
      want.copy(poseTurn(pose, flip));
      const b = new T.Box3(), c = size.clone(); for (let i = 0; i < 8; i++) b.expandByPoint(new T.Vector3(i & 1 ? c.max.x : c.min.x, i & 2 ? c.max.y : c.min.y, i & 4 ? c.max.z : c.min.z).applyQuaternion(want));
      tall = b.max.y - b.min.y; const m = b.getCenter(new T.Vector3()); wantPlace.set(-m.x, -b.min.y, -m.z);
      hop = fresh || calm.matches ? 1 : 0; dirty = true;
    },
    strain(k) { reach = 24 + 14 * k; dirty = true; },
    snap(at, n) { // drawn as a straight cut along the nearest axis
      const big = Math.max(...n.map(Math.abs)); n = n.map((x) => +(Math.abs(x) === big));
      const d = V(n).normalize(), p = V(at), side = V(SHAPES[part].pull).sub(p).dot(d) >= 0 ? 1 : -1; d.multiplyScalar(side);
      local.lose.setFromNormalAndCoplanarPoint(d, p); local.keep.setFromNormalAndCoplanarPoint(d.clone().negate(), p);
      for (const k in caps) { caps[k].position.copy(p); caps[k].quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), d); } showCuts(true);
      breakDir.copy(V(PULL_DIR[pull])).multiplyScalar(.5).add(d).normalize(); broken = calm.matches ? 1 : .01; dirty = true;
    },
    picture(name) {
      build(name); mode = 'wall'; wall.visible = true; bed.visible = arrow.visible = false; layers.show.value = 0; holder.quaternion.identity(); holder.position.set(0, 0, 0); holder.updateMatrixWorld(true);
      planes.keep.copy(local.keep); planes.lose.copy(local.lose);
      gl.setPixelRatio(1); gl.setSize(420, 420, false); cam.aspect = 1; const s = size.getSize(new T.Vector3()).length() / 2 + 4; size.getCenter(look);
      cam.position.set(Math.sin(.72) * Math.cos(.32), Math.sin(.32), Math.cos(.72) * Math.cos(.32)).multiplyScalar(s / Math.tan(cam.fov * Math.PI / 360)).add(look); cam.lookAt(look); cam.updateProjectionMatrix();
      sun.position.set(-70, 150, 130).add(look); sun.target.position.copy(look); gl.render(scene, cam); return canvas.toDataURL('image/png');
    },
    calm,
  };
}
