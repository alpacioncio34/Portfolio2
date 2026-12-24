import '@fontsource-variable/anybody/standard.css';
import '@fontsource-variable/anybody/standard-italic.css';
import '@fontsource-variable/hanken-grotesk/index.css';
import './style.css';
import * as THREE from 'three';
import { $, $$, clamp, clock, damp, FAR, lerp, NEAR, pins, reduced, setEnvironment, type Shot, smooth, v3, type World } from './kit';
import { createStage, type Quality } from './stage';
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
  document.body.dataset.open = IDS[open] ?? '';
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
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch { document.body.classList.add('flat'); document.body.classList.remove('columns'); document.body.style.removeProperty('--wd'); }

/** Let the page paint and answer clicks between two slow steps. A hidden tab does not paint, so do not wait for it. */
const breathe = () => new Promise<void>(go => { const wait = setTimeout(go, 80); requestAnimationFrame(() => { clearTimeout(wait); setTimeout(go); }); });

route(true);
if (renderer) void start(renderer);

async function start(gl: THREE.WebGLRenderer) {
  await breathe();
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.BasicShadowMap;   // plain depth: stage.ts does its own soft shadows with it
  gl.toneMapping = THREE.NeutralToneMapping;
  gl.toneMappingExposure = 1;
  gl.autoClear = false;
  setEnvironment(gl);
  const stage = createStage(gl);
  const made: World[] = [];
  for (const make of [droneWorld, arusWorld, robotWorld, ghostWorld]) { await breathe(); made.push(make()); }
  await breathe(); worlds = made;

  const cams = worlds.map(() => new THREE.PerspectiveCamera(30, 1, NEAR, FAR));
  const CLEAR = 1.6, SHARP = 4;
  const shots = worlds.map(w => ({ clear: CLEAR, sharp: SHARP, ...w.home, target: w.home.target.clone() }) as Required<Shot>), dists = [1, 1, 1, 1];
  const orbit = worlds.map(() => ({ az: 0, el: 0, zoom: 1, azT: 0, elT: 0, zoomT: 1 }));
  const weight = [1, 1, 1, 1], focus = [0, 0, 0, 0];
  const rects = worlds.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));
  const pointer = worlds.map(() => new THREE.Vector2());
  const mouse = { x: -1, y: -1, inside: false, type: 'mouse' };
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();

  // resolution follows what the machine can keep up with
  const best = Math.min(devicePixelRatio, 2), touch = matchMedia('(pointer: coarse)').matches;
  const levels: Quality[] = [
    { ratio: Math.max(best, 1.4), samples: 2, mirror: true, ao: true, soft: true, lens: true },   // ordinary screens get more pixels than they have, for finer detail
    { ratio: Math.min(Math.max(best, 1.2), 1.5), samples: 4, mirror: true, ao: true, soft: true, lens: true },
    { ratio: Math.min(best, 1.5), samples: 4, mirror: true, ao: false, soft: true, lens: false },
    { ratio: Math.min(best, 1.25), samples: 2, mirror: false, ao: false, soft: false, lens: false },
    { ratio: Math.min(best, 1), samples: 0, mirror: false, ao: false, soft: false, lens: false },
    { ratio: 0.75, samples: 0, mirror: false, ao: false, soft: false, lens: false },
  ];
  let level = touch ? 2 : 0, slow = 0, frames = 0, strikes = 0;
  let W = 0, H = 0, columns = true, introH = 0;
  function resize() {
    W = innerWidth; H = innerHeight; columns = W >= 760 && W > H * 0.95;
    document.body.classList.toggle('columns', columns);
    stage.resize(W, H, levels[level]);
    introH = intro.getBoundingClientRect().bottom;
  }
  addEventListener('resize', resize); resize();
  document.fonts.ready.then(resize);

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
    if (open < 0) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1) { moved = 0; grabbed = worlds[open].grab?.(aim(e.clientX, e.clientY)) ?? false; canvas.classList.toggle('grabbing', true); }
    else { if (grabbed) worlds[open].drop?.(); grabbed = false; spread = 0; moved = 99; }
  });
  canvas.addEventListener('pointermove', e => {
    if (open < 0) return;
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
    if (open < 0) return;
    if (grabbed) worlds[open].drop?.();
    else if (moved < 6 && e.type === 'pointerup') { const r = aim(e.clientX, e.clientY); worlds[open].hot?.(r); worlds[open].click?.(r); }
    grabbed = false;
  };
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', e => { if (open < 0) return; e.preventDefault(); const o = orbit[open]; o.zoomT = clamp(o.zoomT * Math.exp(e.deltaY * 0.0012), 0.5, 1.4); }, { passive: false });

  // ---------------------------------------------------------------- framing
  /** The part of a band that is free of text, as distances from its edges. */
  function free(i: number, f: number) {
    const r = rects[i];
    const home = columns ? { l: 0, r: 0, t: introH * 0.8, b: 170 } : { l: W * 0.4, r: 0, t: i === 0 ? introH - 24 : 8, b: 8 };
    if (f < 0.001) return home;
    const p = panels[i].hidden ? null : panels[i].getBoundingClientRect();
    const o = columns ? { l: p?.right ?? 440, r: 16, t: 72, b: 16 } : { l: 0, r: 0, t: i === 0 ? 148 : 64, b: p ? H - p.top : H * 0.46 };   // the drone needs room for its speech bubble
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

  // ---------------------------------------------------------------- loop
  const p3 = v3();
  let last = performance.now(), t = 0, live = false;
  function tick(now: number, snap = false) {
    const raw = (now - last) / 1000, dt = clamp(raw, 0.001, 0.05); last = now; t += dt; clock.value = reduced ? 0 : t;
    if (live && !snap && raw < 0.25) {   // many late frames: step down now. Some, twice in a row: step down too
      frames++; if (raw > 0.021) slow++;
      if (frames >= 90) { strikes = slow > 14 ? strikes + (slow > 45 ? 2 : 1) : 0; if (strikes > 1 && level < levels.length - 1) { level++; strikes = 0; resize(); } frames = slow = 0; }
    }

    const k = snap || reduced ? 1 : damp(5.5, dt);
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      const goal = open >= 0 ? +(i === open) : (columns ? (hover < 0 ? 1 : hover === i ? 1.55 : 0.86) : i === 0 ? 1 + introH / (H - introH) * 4 * 0.86 : 1);
      weight[i] = Math.abs(weight[i] - goal) < 0.0008 ? goal : lerp(weight[i], goal, k);
      focus[i] = Math.abs(focus[i] - +(i === open)) < 0.0008 ? +(i === open) : lerp(focus[i], +(i === open), k);
      sum += weight[i];
    }
    let at = 0;
    for (let i = 0; i < 4; i++) {
      const size = (weight[i] / sum) * (columns ? W : H), r = rects[i];
      if (columns) Object.assign(r, { x: at, y: 0, w: size, h: H }); else Object.assign(r, { x: 0, y: at, w: W, h: size });
      at += size;
      const st = bands[i].style;
      st.transform = `translate(${r.x}px, ${r.y}px)`; st.width = `${r.w}px`; st.height = `${r.h}px`;
      st.setProperty('--wd', String(clamp(columns ? 62 + (r.w - 190) * 0.21 : 90, 50, 150)));
    }

    if (!live) return;   // the page can be read and used while the sets are still being prepared
    stage.begin();
    for (let i = 0; i < 4; i++) {
      const r = rects[i];
      if (r.w < 2 || r.h < 2) continue;
      const inside = mouse.inside && mouse.type === 'mouse' && mouse.x >= r.x && mouse.x < r.x + r.w && mouse.y >= r.y && mouse.y < r.y + r.h;
      ndc.set(inside ? ((mouse.x - r.x) / r.w) * 2 - 1 : 0, inside ? 1 - ((mouse.y - r.y) / r.h) * 2 : 0);
      pointer[i].lerp(ndc, damp(8, dt));
      worlds[i].update({ t, dt, focus: focus[i], open: i === open, pointer: pointer[i], hovering: inside, ray });
      frameCamera(i, dt, snap);
      stage.draw(worlds[i].scene, cams[i], r, { dist: dists[i], clear: shots[i].clear, sharp: shots[i].sharp });
    }
    stage.finish();
    if (open >= 0 && focus[open] > 0.9) worlds[open].overlay?.(gl, H);

    for (const p of pins) {
      const i = IDS.indexOf(p.world), on = i === open && focus[i] > 0.93 && (p.visible?.() ?? true);
      if (p.el.hidden === on) p.el.hidden = !on;
      if (!on) continue;
      p3.copy(p.at()).project(cams[i]);
      const r = rects[i], hw = p.el.offsetWidth / 2 + 8, minX = columns ? panels[i].getBoundingClientRect().right + hw : hw;
      const x = clamp(r.x + (p3.x + 1) / 2 * r.w, minX, Math.max(minX, W - hw)), y = Math.max(r.y + (1 - p3.y) / 2 * r.h, p.el.offsetHeight + 66);
      p.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }
  // compile shaders before a set is opened, once for the main picture and once for drawing straight to the screen
  const probe = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  worlds.forEach((w, i) => w.prepare?.(() => {
    const now = gl.getRenderTarget();
    gl.setRenderTarget(probe); void gl.compileAsync(w.scene, cams[i]);
    gl.setRenderTarget(null); void gl.compileAsync(w.scene, cams[i]);
    gl.setRenderTarget(now);
  }));
  worlds[open]?.enter?.();
  tick(performance.now(), true);
  gl.setAnimationLoop(n => tick(n));
  // the first picture needs all shaders. Compiled side by side they take a fraction of the time
  gl.setRenderTarget(probe);
  const shaders = worlds.map((w, i) => gl.compileAsync(w.scene, cams[i]));
  gl.setRenderTarget(null);
  void Promise.all(shaders).then(() => {
    live = true;
    tick(performance.now(), true); tick(performance.now(), true);
    document.body.classList.add('ready');
  });
  if (import.meta.env.DEV) Object.assign(window, { stage: { gl, worlds, cams, levels, quality(n: number) { level = n; resize(); }, skip(s: number) { for (let i = 0; i < s * 60; i++) tick(last + 1000 / 60); } } });   // for screenshots and timing
}
