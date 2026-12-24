import * as THREE from 'three';
import { $, $$, clamp, clock, damp, FAR, lerp, NEAR, pins, reduced, setEnvironment, type Shot, smooth, type Steps, v3, type World } from './kit';
import { createStage, type Quality } from './stage';
import { prepareSurfaces, surfaceMaps } from './surfaces';
import { arusWorld } from './worlds/arus';
import { droneWorld } from './worlds/drone';
import { ghostWorld } from './worlds/ghostnet';
import { robotWorld } from './worlds/robot';

const IDS = ['drone', 'arus', 'robot', 'ghostnet'];
const COLORS = ['#1b4fd1', '#c7311a', '#0b6a50', '#f4a4b6'];
const TITLE = document.title;
const canvas = $<HTMLCanvasElement>('#stage'), bands = $$<HTMLAnchorElement>('.band'), panels = $$('.panel'), intro = $('#intro');
const about = $<HTMLDialogElement>('#about');

$('#about-open').addEventListener('click', () => about.showModal());
about.addEventListener('click', e => { if (e.target === about) about.close(); });

// ------------------------------------------------------------------ which set is open
let open = -1, hover = -1;
let worlds: World[] = [];
function route(first = false) {
  const next = IDS.indexOf(location.hash.slice(1));
  if (next === open && !first) return;
  const before = open;
  if (before >= 0) worlds[before]?.leave?.();
  open = next; hover = -1;
  document.body.dataset.open = IDS[open] ?? ''; if (open >= 0) document.body.dataset.ground = IDS[open];
  document.title = open < 0 ? TITLE : `${$('h2', panels[open]).textContent}, Bernardo Carro Roldán`;
  $('meta[name=theme-color]').setAttribute('content', COLORS[Math.max(open, 0)]);
  panels.forEach((p, i) => { p.hidden = i !== open; });
  $$('#top nav a').forEach((a, i) => (i === open ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  intro.inert = open >= 0; bands.forEach(b => { b.inert = open >= 0; });
  if (open >= 0) { panels[open].scrollTop = 0; worlds[open]?.enter?.(); if (!first) $('h2', panels[open]).focus({ preventScroll: true }); }
  else if (!first && before >= 0) bands[before].focus({ preventScroll: true });
}
addEventListener('hashchange', () => route());
addEventListener('keydown', e => { if (e.key === 'Escape' && open >= 0 && !about.open) location.hash = ''; });
bands.forEach((b, i) => {
  b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hover = i; });
  b.addEventListener('pointerleave', () => { if (hover === i) hover = -1; });
  b.addEventListener('focus', () => { if (b.matches(':focus-visible')) hover = i; });
  b.addEventListener('blur', () => { if (hover === i) hover = -1; });
});

// ------------------------------------------------------------------ renderer
let renderer: THREE.WebGLRenderer | null = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch { document.body.classList.add('flat'); document.body.classList.remove('columns'); document.body.style.removeProperty('--wd'); }

const frame = () => new Promise<void>(go => { const wait = setTimeout(go, 80); requestAnimationFrame(() => { clearTimeout(wait); setTimeout(go); }); });   // a hidden tab does not paint, so do not wait for it
/** Wait for something, but not for ever: whatever a driver or a browser does, the page has to start. After one disappointment the next waits are short. */
const within = (ms: number, what: Promise<unknown>) => { let wait = 0; return Promise.race([what, new Promise<void>(go => { wait = setTimeout(() => { patient = 0.02; go(); }, ms * patient); })]).finally(() => clearTimeout(wait)); };
let patient = 1;
const door = new MessageChannel();
/** Let clicks and pictures go first. */
const breathe = () => new Promise<void>(go => { door.port1.onmessage = () => go(); door.port2.postMessage(0); });
/** Work through slow steps without holding up the page: after `busy` milliseconds there is a pause. */
async function work<T>(steps: Steps<T>, busy = () => 9, pause = breathe) {
  for (let from = performance.now(); ;) {
    const s = steps.next(); if (s.done) return s.value;
    if (s.value) await s.value; else if (performance.now() - from > busy()) await pause(); else continue;
    from = performance.now();
  }
}

route(true);
if (renderer) { prepareSurfaces(); void start(renderer); }

async function start(gl: THREE.WebGLRenderer) {
  await frame();
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.BasicShadowMap;   // plain depth: stage.ts does its own soft shadows with it
  gl.toneMapping = THREE.NeutralToneMapping;
  gl.toneMappingExposure = 1;
  gl.autoClear = false;
  gl.debug.checkShaderErrors = import.meta.env.DEV && location.search === '?check';   // looking for errors makes the page wait for every shader
  const stage = createStage(gl), probe = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const cams = IDS.map(() => new THREE.PerspectiveCamera(30, 1, NEAR, FAR));
  const CLEAR = 1.6, SHARP = 4;
  let shots: Required<Shot>[] = [];
  const dists = [1, 1, 1, 1], orbit = IDS.map(() => ({ az: 0, el: 0, zoom: 1, azT: 0, elT: 0, zoomT: 1 }));
  const weight = [1, 1, 1, 1], focus = [0, 0, 0, 0];
  const rects = IDS.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));
  const pointer = IDS.map(() => new THREE.Vector2());
  const mouse = { x: -1, y: -1, inside: false, type: 'mouse' };
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();

  // From fine to plain. Which one is used is decided once, before the first picture is shown; after that only the number of pixels changes
  const best = Math.min(devicePixelRatio, 2);
  const levels: Quality[] = [
    { ratio: Math.max(best, 1.4), samples: 2, map: 2048, soft: 20, mirror: true, ao: true, lens: true },   // ordinary screens get more pixels than they have, for finer detail
    { ratio: best, samples: 0, map: 1024, soft: 12, mirror: true, ao: true, lens: true },
    { ratio: Math.min(best, 1.5), samples: 0, map: 1024, soft: 8, mirror: true, ao: false, lens: false },
    { ratio: Math.min(best, 1.2), samples: 0, map: 1024, soft: 0, mirror: false, ao: false, lens: false },
  ];
  let level = 1, scale = 1;
  let W = 0, H = 0, columns = true, introH = 0;
  const text = { right: 440, top: 0, of: -1 };   // where the text of the open set is. Only asked when that can have changed
  function resize() {
    W = innerWidth; H = innerHeight; columns = W > H * 0.95 && (W >= 760 || H < 520);
    document.body.classList.toggle('columns', columns);
    stage.resize(W, H, levels[level]); stage.scale(scale);
    introH = intro.getBoundingClientRect().bottom; text.of = -1;
  }

  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

  // ---------------------------------------------------------------- pointer
  function aim(x: number, y: number) {
    const r = rects[open];
    ndc.set(((x - r.x) / r.w) * 2 - 1, -(((y - r.y) / r.h) * 2 - 1));
    ray.setFromCamera(ndc, cams[open]);
    return ray;
  }
  addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true; mouse.type = e.pointerType; });
  document.documentElement.addEventListener('pointerleave', () => { mouse.inside = false; });
  const fingers = new Map<number, { x: number; y: number }>();
  let grabbed = false, moved = 0, spread = 0;
  canvas.addEventListener('pointerdown', e => {
    if (open < 0 || !live) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1) { moved = 0; grabbed = worlds[open].grab?.(aim(e.clientX, e.clientY)) ?? false; canvas.classList.toggle('grabbing', true); }
    else { if (grabbed) worlds[open].drop?.(); grabbed = false; spread = 0; moved = 99; }
  });
  canvas.addEventListener('pointermove', e => {
    if (open < 0 || !live) return;
    const f = fingers.get(e.pointerId);
    if (!f) { if (e.pointerType === 'mouse') canvas.classList.toggle('hot', worlds[open].hot?.(aim(e.clientX, e.clientY)) ?? false); return; }
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    moved += Math.hypot(dx, dy); f.x = e.clientX; f.y = e.clientY;
    const o = orbit[open];
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (spread) o.zoomT = clamp(o.zoomT * spread / d, 0.5, 1.4);
      spread = d;
    } else if (grabbed) worlds[open].drag?.(aim(e.clientX, e.clientY));
    else {
      if (e.pointerType !== 'mouse') worlds[open].hot?.(aim(e.clientX, e.clientY));
      if (moved > 5) { o.azT -= dx * 0.006; o.elT += dy * 0.005; }
    }
  });
  const lift = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    canvas.classList.remove('grabbing');
    if (open < 0 || !live) return;
    if (grabbed) worlds[open].drop?.();
    else if (moved < 6 && e.type === 'pointerup') { const r = aim(e.clientX, e.clientY); worlds[open].hot?.(r); worlds[open].click?.(r); }
    grabbed = false;
  };
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', e => { if (open < 0 || !live) return; e.preventDefault(); const o = orbit[open]; o.zoomT = clamp(o.zoomT * Math.exp(e.deltaY * 0.0012), 0.5, 1.4); }, { passive: false });

  // ---------------------------------------------------------------- framing
  /** The part of a band that is free of text, as distances from its edges. */
  function free(i: number, f: number) {
    const r = rects[i];
    const tall = clamp((H - 400) / 220, 0, 1), home = columns ? { l: 0, r: 0, t: i ? lerp(Math.min(introH * 0.8, H * 0.2), introH * 0.8, tall) : introH * 0.8, b: lerp(H * 0.26, 170, tall) } : { l: W * 0.4, r: 0, t: i === 0 ? introH - 24 : 8, b: 8 };
    if (f < 0.001) return home;
    const p = i === open ? text : null;
    const o = columns ? { l: p?.right ?? 440, r: 16, t: i === 0 && H < 520 ? 104 : 72, b: 16 } : { l: 0, r: 0, t: i === 0 ? 148 : 64, b: p ? H - p.top : H * 0.46 };   // the drone needs room for its speech bubble
    const k = smooth(f);
    return { l: Math.min(lerp(home.l, o.l, k), r.w * 0.7), r: lerp(home.r, o.r, k), t: Math.min(lerp(home.t, o.t, k), r.h * 0.7), b: lerp(home.b, o.b, k) };
  }
  function frameCamera(i: number, dt: number, snap: boolean) {
    const w = worlds[i], c = cams[i], r = rects[i], s = shots[i], o = orbit[i], f = focus[i], k = smooth(f);
    const a = w.home, b = w.view(), d = snap ? 1 : damp(7, dt);
    s.target.lerp(v3().copy(a.target).lerp(b.target, k), d);
    s.az += wrap(a.az + wrap(b.az - a.az) * k - s.az) * d;
    for (const key of ['el', 'hw', 'hh', 'clear', 'sharp'] as const) { const rest = key === 'clear' ? CLEAR : key === 'sharp' ? SHARP : 0; s[key] = lerp(s[key], lerp(a[key] ?? rest, b[key] ?? rest, k), d); }
    if (i !== open) { o.azT = o.elT = 0; o.zoomT = 1; }
    const el = clamp(s.el + o.elT, 0.03, 1.52); o.elT = el - s.el;
    const q = damp(10, dt); o.az = lerp(o.az, o.azT, q); o.el = lerp(o.el, o.elT, q); o.zoom = lerp(o.zoom, o.zoomT, q);
    const m = free(i, f), fw = Math.max(r.w - m.l - m.r, 40), fh = Math.max(r.h - m.t - m.b, 40);
    const tan = Math.tan(THREE.MathUtils.degToRad(c.fov / 2));
    const dist = Math.max((s.hh / tan) * (r.h / fh), (s.hw / (tan * (r.w / r.h))) * (r.w / fw)) * o.zoom;
    const az = s.az + o.az, e = clamp(s.el + o.el, 0.03, 1.52); dists[i] = dist;
    c.position.set(Math.sin(az) * Math.cos(e), Math.sin(e), Math.cos(az) * Math.cos(e)).multiplyScalar(dist).add(s.target);
    c.position.y = Math.max(c.position.y, 0.12);
    c.lookAt(s.target);
    c.aspect = r.w / r.h;
    c.setViewOffset(r.w, r.h, -(m.l - m.r) / 2, -(m.t - m.b) / 2, r.w, r.h);
    c.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- keeping up
  // Everything together takes about `BUDGET` ms on the card, or fewer pixels are drawn. Open sets are cheaper than the front page, so they get more
  const BUDGET = 14, COST = [0.68, 0.94, 0.89, 0.71], LEAST = 0.55, STEP = 0.05;
  let front = 1, pace = 1000 / 60, held = false;   // pace: ms between two pictures that are good enough. More than 1/60 s only if fewer pixels do not help
  let spare = 0.7, making = true;   // pictures with fewer pixels while they fade in, and a little fewer while the rest is being made in the background
  let rush = 0;   // 0..1, how fast the bands move. Nobody sees fine detail then, and it is when there is most to draw
  let frames: number[] = [], span = 0, slips = 0, time = 0, count = 0;   // half a second of pictures; and since the last change: half seconds, late pictures, ms, pictures
  let quiet = 0, patience = 5, proven = 0, tried = false, vain = 0, before = 0, start = 1, low = 0;   // proven: the share that went well for a while
  const view = () => { let k = front; for (let i = 0; i < 4; i++) k = lerp(k, Math.min(1, front / Math.sqrt(COST[i])), focus[i]); return k; };
  const change = (to: number) => { front = clamp(to, LEAST, 1); span = slips = time = count = quiet = 0; };
  /** Too many late pictures in half a second or in five: draw fewer pixels. Quiet for a while: try a few more, and be more patient each time that does not work. */
  function keepUp(raw: number) {
    if (raw > 0.25 || rush > 0.02) frames = [];   // the tab was away, or this is not how it usually is
    frames.push(raw * 1000);
    if (!held && (frames.length > 35 || (frames.length > 11 && frames.reduce((a, b) => a + b) > 650))) {
      const all = frames.reduce((a, b) => a + b), here = all / frames.length, late = frames.filter(f => f > 25).length;
      time += all; count += frames.length; slips += late; span++; frames = [];
      const now = time / count, usual = pace > 17 && now < pace * 1.06;
      if (!usual && (late > 2 || slips > (tried ? 2 : 8))) {
        if (tried) { tried = false; proven = Math.min(proven, front - STEP); patience = clamp(patience * 2, 12, 400); change(front - STEP); }
        else if (before && (front > LEAST || vain) && now > before * 0.985 && ++vain > 2) { pace = Math.max(now, pace); vain = before = 0; change(start); }   // fewer pixels do not help: something else sets the pace, for example a browser that saves energy
        else {
          if (!before) start = front;
          before = now;
          if (front > LEAST) change(front * (here > pace * 1.35 ? 0.84 : 0.94)); else if (level < levels.length - 1 && ++low > 3) { level++; before = low = 0; change(0.8); resize(); }   // there is no way back from here, so be sure
        }
      } else if (late < 2 || usual) {
        if (++quiet > 3) { proven = Math.max(proven, front); low = 0; }
        if (front < 1 && spare === 1 && quiet > (front < proven - 0.01 ? 2 : patience)) { change(front + STEP); tried = true; }   // something else kept the card busy for a moment? Then back to what went well, and soon
      }
      if (span > 7) { if (slips < 5) vain = before = 0; if (now < pace) pace = Math.max(1000 / 60, lerp(pace, now, 0.5)); tried = false; span = slips = time = count = 0; }
    }
    if (spare < 1) spare = Math.min(making ? 0.86 : 1, spare + raw * 0.2);
    const k = view() * (level ? (1 - 0.3 * rush) * spare : 1); if (Math.abs(k - scale) > 0.012 || (k === 1 && scale !== 1)) stage.scale(scale = k);
  }

  // ---------------------------------------------------------------- loop
  const p3 = v3();
  let last = performance.now(), t = 0, live = false, away = 0, stale = false;   // away: seconds since the front page was left
  const share = [0, 0, 0, 0], whole = (v: number) => { const k = devicePixelRatio || 1; return Math.round(v * k) / k; };   // on the edge of a pixel
  /** Where every band is now. */
  function arrange(dt: number, snap: boolean) {
    const k = snap || reduced ? 1 : damp(5.5, dt);
    let sum = 0, at = 0, way = 0;
    for (let i = 0; i < 4; i++) {
      const goal = open >= 0 ? +(i === open) : (columns ? (hover < 0 ? 1 : hover === i ? 1.55 : 0.86) : i === 0 ? 1 + introH / (H - introH) * 4 * 0.86 : 1);
      weight[i] = Math.abs(weight[i] - goal) < 0.0008 ? goal : lerp(weight[i], goal, k);
      focus[i] = Math.abs(focus[i] - +(i === open)) < 0.0008 ? +(i === open) : lerp(focus[i], +(i === open), k);
      sum += weight[i];
    }
    for (let i = 0; i < 4; i++) {
      const part = weight[i] / sum, r = rects[i], from = whole(at), size = whole(at += part * (columns ? W : H)) - from, x = columns ? from : 0, y = columns ? 0 : from, w = columns ? size : W, h = columns ? H : size;
      way += Math.abs(part - share[i]); share[i] = part;
      if (r.x === x && r.y === y && r.w === w && r.h === h && !(stale && open < 0)) continue;
      Object.assign(r, { x, y, w, h });
      if (away > 0.2) { stale = true; continue; }   // their text is gone by now, so the page does not have to be laid out again
      const st = bands[i].style;
      st.transform = `translate(${x}px, ${y}px)`; st.width = `${w}px`; st.height = `${columns ? h : h + 1}px`;   // stacked, each reaches a little under the next, or the picture would shine through in between
      st.setProperty('--wd', String(Math.round(clamp(columns ? 62 + (w - 190) * 0.21 : 90, 50, 150))));
    }
    if (open < 0) stale = false;
    rush = snap ? 0 : Math.min(1, way / dt);
  }
  /** Has camera `i` stood still since the last picture? */
  const were = cams.map(() => new THREE.Matrix4());
  const steady = (i: number) => { const a = cams[i].matrixWorld.elements, b = were[i].elements, same = focus[i] === 1 && a.every((v, k) => Math.abs(v - b[k]) < 2e-4); were[i].copy(cams[i].matrixWorld); return same; };
  /** Take a picture of all sets that can be seen, or of one. */
  function picture(dt: number, snap: boolean, only = -1) {
    for (let i = 0; i < 4; i++) {
      const r = rects[i];
      if (only >= 0 ? i !== only : r.w < 2 || r.h < 2) continue;
      const inside = mouse.inside && mouse.type === 'mouse' && mouse.x >= r.x && mouse.x < r.x + r.w && mouse.y >= r.y && mouse.y < r.y + r.h;
      ndc.set(inside ? ((mouse.x - r.x) / r.w) * 2 - 1 : 0, inside ? 1 - ((mouse.y - r.y) / r.h) * 2 : 0);
      pointer[i].lerp(ndc, damp(8, dt));
      worlds[i].update({ t, dt, focus: focus[i], open: i === open, pointer: pointer[i], hovering: inside, ray });
      frameCamera(i, dt, snap);
      stage.draw(worlds[i].scene, cams[i], r, { dist: dists[i], clear: shots[i].clear, sharp: shots[i].sharp }, worlds[i].calm && (focus[i] < 0.01 || (i === open && steady(i))));
    }
    stage.finish();
    if (open >= 0 && focus[open] > 0.9) worlds[open].overlay?.(stage.inset, stage.spare());
  }
  function tick(now: number, snap = false) {
    const raw = (now - last) / 1000, dt = clamp(raw, 0.001, 0.05); last = now; t += dt; clock.value = reduced ? 0 : t;
    if (open >= 0 && text.of !== open) Object.assign(text, { right: panels[open].offsetLeft + panels[open].offsetWidth, top: panels[open].offsetTop, of: open });
    if (live && open >= 0) worlds[open].read?.();
    away = open < 0 ? 0 : away + dt; arrange(dt, snap);
    if (live && !snap) keepUp(raw);
    if (!live) return;   // the page can be read and used while the sets are still being prepared
    picture(dt, snap);
    for (const p of pins) {
      const i = IDS.indexOf(p.world), on = i === open && focus[i] > 0.93 && (p.visible?.() ?? true);
      if (p.el.hidden === on) { p.el.hidden = !on; if (on) { p.w = p.el.offsetWidth; p.h = p.el.offsetHeight; } }
      if (!on) continue;
      p3.copy(p.at()).project(cams[i]);
      const r = rects[i], hw = p.w / 2 + 8, minX = columns ? text.right + hw : hw;
      const x = clamp(r.x + (p3.x + 1) / 2 * r.w, minX, Math.max(minX, W - hw)), y = Math.max(r.y + (1 - p3.y) / 2 * r.h, p.h + 66);
      p.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }
  addEventListener('resize', resize); resize(); arrange(0, true);   // right where they belong, or the first title would slide across the text above it on a phone
  void document.fonts.ready.then(resize);
  gl.setAnimationLoop(n => tick(n));

  // ---------------------------------------------------------------- getting ready, while the page can already be used
  const mark = (n: string) => { if (import.meta.env.DEV) performance.mark(n); };
  const context = gl.getContext() as WebGL2RenderingContext;
  /** Wait until the graphics card has done all it was given. Asking it anything before that would hold up the page. */
  async function settled() {
    const sign = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0), till = performance.now() + 8000 * patient; context.flush();
    while (sign && performance.now() < till && !context.isContextLost() && context.getSyncParameter(sign, context.SYNC_STATUS) !== context.SIGNALED) await frame();
    if (performance.now() > till) patient = 0.02;
    context.deleteSync(sign);
  }
  /** Have the shaders of something compiled that belongs into set `i`. */
  const compile = (o: THREE.Object3D, i: number) => { const now = gl.getRenderTarget(); gl.setRenderTarget(probe); const done = gl.compileAsync(o, cams[i], made[i].scene); gl.setRenderTarget(now); return within(12000, done); };
  let known = 0;
  /** three.js asks about a shader when it is first used. Do that one by one. */
  function* meet(): Steps { for (const all = gl.info.programs!; known < all.length; yield) all[known++].getUniforms(); }
  const HEAP = 30, scout = new THREE.PerspectiveCamera(), sent = new WeakSet<THREE.Object3D>(); scout.layers.set(HEAP); scout.matrixAutoUpdate = scout.matrixWorldAutoUpdate = false;
  /** Draw things of set `i` for the first time, heap by heap and where nobody sees it: that sends their shapes and pictures to the graphics card. `all`: even what is hidden or not in view. */
  function* send(o: THREE.Object3D, i: number, all: boolean, size = 60000, pause?: () => Promise<void>): Steps {
    const { scene } = made[i], from = cams[i], list: THREE.Mesh[] = [];
    o[all ? 'traverse' : 'traverseVisible'](c => { if ((c as THREE.Mesh).geometry && !sent.has(c)) list.push(c as THREE.Mesh); });
    scene.updateMatrixWorld();
    while (list.length) {
      const back: (() => void)[] = []; let n = 0;
      while (list.length && n < size) {
        const c = list.pop()!, { frustumCulled, layers: { mask } } = c; n += 3000 + c.geometry.attributes.position.count + ((c as unknown as THREE.InstancedMesh).count ?? 0) * 16;
        c.layers.enable(HEAP); if (all) { c.frustumCulled = false; sent.add(c); } back.push(() => { c.layers.mask = mask; c.frustumCulled = frustumCulled; });
        for (let u: THREE.Object3D | null = c; all && u; u = u.parent) if (!u.visible) { const h = u; h.visible = true; back.push(() => { h.visible = false; }); }
      }
      scout.matrixWorld.copy(from.matrixWorld); scout.matrixWorldInverse.copy(from.matrixWorldInverse); scout.projectionMatrix.copy(from.projectionMatrix); scout.projectionMatrixInverse.copy(from.projectionMatrixInverse);
      gl.setRenderTarget(probe); gl.render(scene, scout); gl.setRenderTarget(null); back.forEach(f => f());
      yield pause?.();
    }
  }
  /** Get something new ready, so that its first appearance costs nothing. */
  const prepare = async (o: THREE.Object3D, i: number) => {
    await compile(o, i); await settled(); await work(meet(), () => 2, frame);
    const on = o.visible; o.visible = false; made[i].scene.add(o); await work(send(o, i, true, 24000, frame)); o.visible = on;
  };
  const made: World[] = [], shaders: Promise<unknown>[] = [within(12000, stage.warm())];
  if (import.meta.env.DEV) Object.assign(window, { stage: { gl, worlds: made, cams, levels, state: () => ({ front, scale, level, patience, pace }), scale: (k: number) => { front = k; held = true; stage.scale(scale = k); }, quality(n: number) { level = Math.min(n, levels.length - 1); front = scale = 1; held = true; resize(); }, skip(s: number) { for (let i = 0; i < s * 60; i++) tick(last + 1000 / 60); } } });   // for pictures and timing
  mark('begin');
  await work(setEnvironment(gl)); mark('environment');
  for (const [i, make] of [droneWorld, arusWorld, robotWorld, ghostWorld].entries()) { made.push(await work(make())); made[i].scene.traverse(l => { if (l instanceof THREE.Light) l.layers.enable(HEAP); }); shaders.push(compile(made[i].scene, i)); mark(IDS[i]); await breathe(); }
  { const at = open; if (made[at]?.more) await work(made[at].more!(o => { made[at].scene.add(o); return compile(o, at); })); }   // somebody came straight to it
  const maps = await surfaceMaps(); await settled();   // or the first picture we send would hold up the page until every shader is ready
  for (const map of maps) { gl.initTexture(map); await breathe(); }
  mark('surfaces'); await Promise.all(shaders); await settled(); await work(meet()); mark('shaders');

  worlds = made; shots = worlds.map(w => ({ clear: CLEAR, sharp: SHARP, ...w.home, target: w.home.target.clone() }) as Required<Shot>);
  resize(); worlds[open]?.enter?.();
  arrange(0, true);
  const inView = made.map((_, i) => i).filter(i => rects[i].w >= 2 && rects[i].h >= 2);
  for (const i of inView) { worlds[i].update({ t, dt: 0.016, focus: focus[i], open: i === open, pointer: pointer[i], hovering: false, ray }); frameCamera(i, 0.016, true); await work(send(made[i].scene, i, false)); }
  await settled(); picture(0.016, true); mark('pictures');
  const pixel = new Uint8Array(4);
  /** How long the card needs for one whole picture, in ms. */
  const measure = (n: number) => { const from = performance.now(); for (let i = 0; i < n; i++) { t += 0.016; picture(0.016, true); } gl.setRenderTarget(null); context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel); const r = (performance.now() - from) / n; mark(`m${n}:${r.toFixed(0)}`); return r; };
  const pick = (cost: number) => Math.sqrt(Math.max(BUDGET - cost * 0.25, 0.1) / (cost * 0.75));   // a quarter of the work does not depend on the number of pixels
  /** What this card can do: the level, and how many pixels. The first pictures also pay for what the driver had put off, so the quickest one counts. */
  async function judge() {
    level = 1; resize(); stage.scale(0.5); let cost = measure(1);
    for (let i = 0; i < 3 && cost > 40; i++) { await breathe(); cost = Math.min(cost, measure(1)); }
    if (cost < 70) { stage.scale(1); measure(2); await breathe(); cost = measure(3); await breathe(); cost = Math.min(cost, measure(3)); } else { level = levels.length - 1; resize(); cost = measure(1); }
    if (open >= 0) cost /= COST[open];
    if (cost < 4.5) level = 0; else if (level < 2 && pick(cost) < 0.62) { level = 2; cost *= 0.8; }
    front = level ? clamp(pick(cost), LEAST, 1) : 1; return cost;
  }
  const cost = await judge();
  scale = view() * (level ? spare : 1); resize(); mark(`cost ${cost.toFixed(1)} level ${level} pixels ${front.toFixed(2)}`);
  for (let i = 0; i < 2; i++) { picture(0.016, true); await frame(); }
  live = true; last = performance.now(); document.body.classList.add('ready'); mark('ready');

  // the front page does not need everything. The rest is made in the pauses between two frames, and quicker when somebody goes there
  await new Promise(go => setTimeout(go, 1100));   // not in the middle of the entrance
  for (const i of [0, 1, 2, 3].sort((a, b) => +(b === open) - +(a === open))) {
    await work((function* (): Steps { if (worlds[i].more) yield* worlds[i].more!(o => prepare(o, i)); yield* send(worlds[i].scene, i, true, 40000, () => (open === i ? breathe() : frame())); })(), () => (open === i ? 8 : 2), frame);
  }
  mark('all');
  // the start is the busiest moment. If only plain pictures seemed possible then, look again now that it is quiet
  if (level > 1 && !held) { while (rush > 0.02 || document.hidden) await frame(); await judge(); resize(); scale = view(); stage.scale(scale); mark(`again level ${level} pixels ${front.toFixed(2)}`); last = performance.now(); }
  making = false;
  if (import.meta.env.DEV) Object.assign(window, { whole: true });
}
