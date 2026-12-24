import * as THREE from 'three';
import { $, $$, box, canvasTexture, choose, clamp, coat, damp, el, type Frame, lerp, mat, mesh, paint, pin, reduced, studio, textured, v3, type Steps, type World } from '../kit';
import { GALLERY, gallery } from '../places/gallery';

const SET = '#f4a4b6', INK = '#3b0b25', BERRY = '#a3124a', CREAM = '#fff6ee', SUN = '#ffb81c';
const N = 16;
type RGB = Float32Array;    // N*N*3, sRGB 0..1, row 0 at the top
type Map1 = Float32Array;   // N*N

// ---------------------------------------------------------------- fruit pixels
const FRUIT: Record<string, (c: CanvasRenderingContext2D) => void> = {
  watermelon(c) {
    c.save(); c.translate(32, 18); c.rotate(-0.12);
    for (const [r, col] of [[34, '#1f7a3d'], [30.5, '#d9f2b8'], [27.5, '#ef3d4f']] as const) { c.fillStyle = col; c.beginPath(); c.arc(0, 0, r, 0, Math.PI); c.fill(); }
    c.fillStyle = '#2b1218'; for (const [x, y] of [[-15, 7], [-5, 9], [6, 8], [16, 7], [-9, 17], [2, 19], [11, 16]]) { c.beginPath(); c.ellipse(x, y, 1.9, 2.8, 0, 0, 7); c.fill(); }
    c.restore();
  },
  apple(c) {
    const g = c.createRadialGradient(24, 28, 3, 32, 38, 27); g.addColorStop(0, '#ff8a70'); g.addColorStop(0.45, '#e0262f'); g.addColorStop(1, '#8d1020');
    c.fillStyle = g; c.beginPath(); c.arc(23, 38, 17, 0, 7); c.arc(41, 38, 17, 0, 7); c.fill(); c.beginPath(); c.ellipse(32, 44, 19, 15, 0, 0, 7); c.fill();
    c.strokeStyle = '#5b3418'; c.lineWidth = 4; c.beginPath(); c.moveTo(32, 25); c.quadraticCurveTo(31, 14, 36, 8); c.stroke();
    c.fillStyle = '#4da23b'; c.beginPath(); c.ellipse(44, 14, 10, 5, -0.4, 0, 7); c.fill();
  },
  kiwi(c) {
    c.fillStyle = '#7a5530'; c.beginPath(); c.ellipse(32, 33, 28, 26, 0, 0, 7); c.fill();
    const g = c.createRadialGradient(32, 33, 4, 32, 33, 25); g.addColorStop(0, '#f4f3c0'); g.addColorStop(0.28, '#d2e878'); g.addColorStop(0.5, '#86c232'); g.addColorStop(1, '#5fa022');
    c.fillStyle = g; c.beginPath(); c.ellipse(32, 33, 24.5, 22.5, 0, 0, 7); c.fill();
    c.fillStyle = '#1e2410'; for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; c.beginPath(); c.ellipse(32 + Math.cos(a) * 12.5, 33 + Math.sin(a) * 11.5, 2.6, 1.4, a, 0, 7); c.fill(); }
  },
  banana(c) {
    c.strokeStyle = '#d99a12'; c.lineWidth = 19; c.lineCap = 'round'; c.beginPath(); c.arc(38, 12, 31, 0.85, 2.75); c.stroke();
    c.strokeStyle = '#ffd52e'; c.lineWidth = 14; c.beginPath(); c.arc(38, 11, 31, 0.85, 2.72); c.stroke();
    c.fillStyle = '#5b3a12'; c.beginPath(); c.arc(8, 20, 4.5, 0, 7); c.fill(); c.beginPath(); c.arc(60, 36, 4, 0, 7); c.fill();
  },
  orange(c) {
    const g = c.createRadialGradient(24, 26, 3, 32, 34, 27); g.addColorStop(0, '#ffc766'); g.addColorStop(0.5, '#ff9417'); g.addColorStop(1, '#cf5f05');
    c.fillStyle = g; c.beginPath(); c.arc(32, 35, 26, 0, 7); c.fill(); c.fillStyle = '#3f8f34'; c.beginPath(); c.ellipse(40, 9, 10, 4.5, -0.35, 0, 7); c.fill();
  },
};
const big = document.createElement('canvas'); big.width = big.height = 64;
const small = document.createElement('canvas'); small.width = small.height = N;
const bc = big.getContext('2d')!, sc = small.getContext('2d', { willReadFrequently: true })!;
interface Aug { rot: number; zoom: number; flip: boolean; bright: number; sat: number; hue: number; erase?: [number, number, number, number] }
function pixels(name: string, a?: Aug): RGB {
  bc.setTransform(1, 0, 0, 1, 0, 0); bc.fillStyle = '#fff'; bc.fillRect(0, 0, 64, 64);
  if (a) { bc.translate(32, 32); bc.rotate(a.rot); bc.scale(a.zoom * (a.flip ? -1 : 1), a.zoom); bc.translate(-32, -32); }
  FRUIT[name](bc);
  sc.imageSmoothingQuality = 'high'; sc.filter = 'none'; sc.drawImage(big, 0, 0, N, N);
  const d = sc.getImageData(0, 0, N, N).data, out = new Float32Array(N * N * 3);
  for (let i = 0; i < N * N; i++) {
    let [r, g, b] = [d[i * 4] / 255, d[i * 4 + 1] / 255, d[i * 4 + 2] / 255];
    if (a) {
      const y = 0.3 * r + 0.59 * g + 0.11 * b, h = a.hue;
      [r, g, b] = [r + (g - r) * Math.max(h, 0) + (b - r) * Math.max(-h, 0), g + (b - g) * Math.max(h, 0) + (r - g) * Math.max(-h, 0), b + (r - b) * Math.max(h, 0) + (g - b) * Math.max(-h, 0)]
        .map(v => clamp((y + (v - y) * a.sat) * a.bright, 0, 1));
      if (a.erase) { const [x0, y0, x1, y1] = a.erase, x = i % N, yy = Math.floor(i / N); if (x >= x0 && x < x1 && yy >= y0 && yy < y1) [r, g, b] = [0.23, 0.04, 0.15]; }   // training fills with the mean colour; a dark patch is easier to see
    }
    out.set([r, g, b], i * 3);
  }
  return out;
}

// ---------------------------------------------------------------- the maths, for real
const luma = (p: RGB): Map1 => Float32Array.from({ length: N * N }, (_, i) => 0.3 * p[i * 3] + 0.59 * p[i * 3 + 1] + 0.11 * p[i * 3 + 2]);
function conv(src: Map1, k: number[]): Map1 {
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) s += src[clamp(y + j, 0, N - 1) * N + clamp(x + i, 0, N - 1)] * k[(j + 1) * 3 + i + 1];
    out[y * N + x] = s;
  }
  return out;
}
function norm(m: Map1, abs = true): Map1 {
  const v = m.map(x => (abs ? Math.abs(x) : x)), lo = Math.min(...v), hi = Math.max(...v);
  return v.map(x => (hi - lo < 1e-5 ? 0 : (x - lo) / (hi - lo)));
}
const KERNELS: Record<string, number[]> = {
  edges: [-1, -1, -1, -1, 8, -1, -1, -1, -1], vertical: [-1, 0, 1, -2, 0, 2, -1, 0, 1], horizontal: [-1, -2, -1, 0, 0, 0, 1, 2, 1], blur: [1, 2, 1, 2, 4, 2, 1, 2, 1].map(x => x / 16),
};
const softmax = (z: number[], T: number) => { const e = z.map(v => Math.exp(v / T)), s = e.reduce((a, b) => a + b); return e.map(v => v / s); };

const heat = ['#fff1ea', '#f9b27c', '#d1274f', '#4a0a2c'].map(c => new THREE.Color(c));
const heatAt = (v: number, out: THREE.Color) => { const k = clamp(v, 0, 1) * 3, i = Math.min(2, Math.floor(k)); return out.copy(heat[i]).lerp(heat[i + 1], k - i); };

// ---------------------------------------------------------------- a feature map made of tiles
const tile = box(0.92, 0.92, 1, 0.15, 1); tile.setIndex([...tile.index!.array].slice(0, -54));   // without the back, which is the last side: it is inside the frame
class Grid {
  group = new THREE.Group();
  inst: THREE.InstancedMesh;
  private col = Float32Array.from({ length: N * N * 3 }, (_, i) => heat[0].toArray()[i % 3]); private goal = this.col.slice();   // empty tiles, until they are filled in
  private z = new Float32Array(N * N).fill(0.2); private zGoal = this.z.slice();
  size: number; back: THREE.Mesh; material: THREE.MeshStandardMaterial;
  constructor(public cell: number, opacity = 1, frame = CREAM) {
    this.size = cell * N;
    this.material = coat('#fff', { roughness: 0.4, clearcoatRoughness: 0.05, transparent: opacity < 1, opacity });
    this.inst = new THREE.InstancedMesh(textured(tile, this.material, 0.2), this.material, N * N);
    // glazed tiles: each one shows a different part of the texture
    this.material.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_NORMALMAP
        vNormalMapUv += instanceMatrix[3].xy * 3.7;
      #endif`); };
    this.inst.castShadow = opacity === 1; this.inst.receiveShadow = opacity === 1; this.inst.frustumCulled = false;
    this.back = mesh(box(this.size + cell * 0.9, this.size + cell * 0.9, cell * 0.5, cell * 0.24), coat(frame, { transparent: opacity < 1, opacity: opacity < 1 ? opacity * 0.75 : 1 }), 0, 0, -cell * 0.35, opacity === 1);
    this.group.add(this.back, this.inst);
    for (let i = 0; i < N * N; i++) this.inst.setColorAt(i, tmpC.set('#fff'));
  }
  rgb(p: RGB) { for (let i = 0; i < N * N; i++) { tmpC.setRGB(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], THREE.SRGBColorSpace).toArray(this.goal, i * 3); this.zGoal[i] = 0.35 + 0.9 * (1 - Math.min(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])); } return this; }
  /** upto: only the first cells are filled in, the rest is still empty */
  map(m: Map1, upto = N * N) { for (let i = 0; i < N * N; i++) { heatAt(i < upto ? m[i] : 0, tmpC).toArray(this.goal, i * 3); this.zGoal[i] = i < upto ? 0.35 + m[i] * 1.5 : 0.2; } return this; }
  local(x: number, y: number, z = 0) { return v3((x - (N - 1) / 2) * this.cell, ((N - 1) / 2 - y) * this.cell, z); }
  world(x: number, y: number, z = 0) { return this.group.localToWorld(this.local(x, y, z)); }
  update(dt: number, wave = 0, t = 0) {
    const k = damp(11, dt), c = this.cell;
    for (let i = 0; i < N * N; i++) {
      for (let j = 0; j < 3; j++) this.col[i * 3 + j] = lerp(this.col[i * 3 + j], this.goal[i * 3 + j], k);
      this.z[i] = lerp(this.z[i], this.zGoal[i], k);
      const x = i % N, y = Math.floor(i / N), h = this.z[i] * c * 1.4 + wave * c * 0.5 * (1 + Math.sin(t * 2 - (x + y) * 0.45));
      tmpM.makeScale(c, c, Math.max(h, 0.001)).setPosition((x - (N - 1) / 2) * c, ((N - 1) / 2 - y) * c, h / 2);
      this.inst.setMatrixAt(i, tmpM);
      this.inst.setColorAt(i, tmpC.fromArray(this.col, i * 3));
    }
    this.inst.instanceMatrix.needsUpdate = true; this.inst.instanceColor!.needsUpdate = true;
  }
}
const tmpM = new THREE.Matrix4(), tmpC = new THREE.Color();

function frame3(w: number, m: THREE.Material, r = 0.02) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) g.add(mesh(box(w + r, r, r * 2.4, r * 0.4), m, 0, s * w / 2, 0), mesh(box(r, w + r, r * 2.4, r * 0.4), m, s * w / 2, 0, 0));
  return g;
}

type Tech = 'conv' | 'pointwise' | 'ghost' | 'distill' | 'regular';

export function* ghostWorld(): Steps<World> {
  const { scene, tone } = studio(SET, GALLERY);
  yield; const court = yield* gallery(scene, tone); yield;
  let fruit = 'watermelon', px = pixels(fruit), L = luma(px);
  const inkFlat = paint(INK), sun = coat(SUN, { roughness: 0.35, emissive: SUN, emissiveIntensity: 0.35 });
  const stages = {} as Record<Tech | 'home', { g: THREE.Group; k: number; tick: (f: Frame) => void; refresh: () => void }>;
  let tech: Tech = 'conv';
  let hoverCell: { grid: Grid; x: number; y: number } | null = null, hoverAt = 0;
  const pickable: Partial<Record<Tech, Grid[]>> = {};
  const stage = (id: Tech | 'home', tick: (f: Frame) => void, refresh: () => void, ...objs: THREE.Object3D[]) => {
    const g = new THREE.Group(); g.add(...objs); scene.add(g); stages[id] = { g, k: id === 'home' ? 1 : 0, tick, refresh };
  };
  const scan = (t: number, per: number) => (reduced ? Math.floor(N * N * 0.6) : Math.floor(((t % per) / per) * (N * N + 20)));
  const caption = (id: Tech, text: string, at: () => THREE.Vector3) => pin('ghostnet', el('div', 'note', text), at, () => tech === id && stages[id].k > 0.8);

  // --- front page: a fruit and the maps behind it
  {
    const a = new Grid(0.16), b = new Grid(0.16, 0.55), c = new Grid(0.16, 0.35);
    const g = new THREE.Group(); g.position.set(0, 1.75, 0);
    b.group.position.set(0.38, 0.32, -0.75); c.group.position.set(0.76, 0.64, -1.5);
    g.add(a.group, b.group, c.group);
    const names = Object.keys(FRUIT); let shown = 0, next = 4;
    const set = () => { const p = pixels(names[shown]), l = luma(p); a.rgb(p); b.map(norm(conv(l, KERNELS.edges))); c.map(norm(conv(l, KERNELS.vertical))); };
    stage('home', ({ t, dt, pointer }) => {
      if (!reduced && t > next) { next = t + 4; shown = (shown + 1) % names.length; set(); }
      g.rotation.y = lerp(g.rotation.y, -0.3 + pointer.x * 0.35 + (reduced ? 0 : Math.sin(t * 0.6) * 0.1), damp(5, dt));
      g.rotation.x = lerp(g.rotation.x, -pointer.y * 0.15, damp(5, dt));
      a.update(dt, reduced ? 0 : 1, t); b.update(dt); c.update(dt);
    }, set, g);
    set();
  }

  // --- convolution
  {
    const a = new Grid(0.17), b = new Grid(0.17), g = new THREE.Group();
    a.group.position.set(-1.95, 1.7, 0); a.group.rotation.y = 0.3; b.group.position.set(1.95, 1.7, 0); b.group.rotation.y = -0.3;
    const win = frame3(0.51, sun, 0.035), dot = frame3(0.17, sun, 0.03);
    a.group.add(win); b.group.add(dot);
    const beams = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(24), 3)), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.6 }));
    beams.frustumCulled = false;
    const cast = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(24), 3)).setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6, 5, 7, 6, 6, 7, 0, 7, 1, 0]), new THREE.MeshBasicMaterial({ color: SUN, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }));
    cast.frustumCulled = false;
    let kernel = 'edges', out = norm(conv(L, KERNELS.edges)), start = 0, now = 0;
    const refresh = () => { out = norm(conv(L, KERNELS[kernel]), kernel !== 'blur'); if (kernel === 'blur') out = out.map(v => 1 - v); a.rgb(px); start = now; };
    const btns = $$<HTMLButtonElement>('#kernels button');
    btns.forEach(btn => btn.addEventListener('click', () => { kernel = btn.dataset.kernel!; choose(btns, btn); refresh(); }));
    g.add(a.group, b.group, beams, cast); pickable.conv = [a, b];
    stage('conv', ({ t, dt }) => {
      now = t;
      const i = scan(t - start, 9), h = hoverCell && t - hoverAt < 2.5 ? hoverCell : null;
      const x = h ? h.x : Math.min(i, N * N - 1) % N, y = h ? h.y : Math.floor(Math.min(i, N * N - 1) / N);
      b.map(out, h ? N * N : i);
      win.position.lerp(a.local(x, y, 0.3), damp(h ? 20 : 40, dt)); dot.position.lerp(b.local(x, y, 0.3), damp(h ? 20 : 40, dt));
      const p = beams.geometry.attributes.position as THREE.BufferAttribute;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy], k) => {
        const from = a.group.localToWorld(win.position.clone().add(v3(sx * 0.255, sy * 0.255, 0))), to = b.group.localToWorld(dot.position.clone().add(v3(sx * 0.085, sy * 0.085, 0)));
        g.worldToLocal(from); g.worldToLocal(to);
        p.setXYZ(k * 2, from.x, from.y, from.z); p.setXYZ(k * 2 + 1, to.x, to.y, to.z);
      });
      p.needsUpdate = true; (cast.geometry.attributes.position as THREE.BufferAttribute).copy(p).needsUpdate = true;
      a.update(dt); b.update(dt);
    }, refresh, g);
    refresh();
    caption('conv', 'Fruit pixels', () => a.group.position.clone().setY(3.3)); caption('conv', 'Feature map', () => b.group.position.clone().setY(3.3));
  }

  // --- pointwise
  {
    const g = new THREE.Group(), stack = new THREE.Group();
    const chans = Array.from({ length: 4 }, () => new Grid(0.12)), out = new Grid(0.165);
    chans.forEach((c, i) => { c.group.position.set(0, 0, (1.5 - i) * 0.72); stack.add(c.group); });
    stack.position.set(-1.75, 1.6, 0); stack.rotation.y = 0.98;
    out.group.position.set(2.0, 1.65, 0); out.group.rotation.y = -0.28;
    const needle = mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.3, 16).rotateX(Math.PI / 2), sun), dot = frame3(0.165, sun, 0.03);
    stack.add(needle); const marks = chans.map(c => { const m = frame3(0.12, sun, 0.03); c.group.add(m); return m; }); out.group.add(dot);
    const drop = mesh(new THREE.SphereGeometry(0.09, 24, 16), sun);
    let w = [0.9, -0.5, 0.7, 0.35], maps: Map1[] = [], mix = L;
    const remix = () => { mix = norm(Float32Array.from({ length: N * N }, (_, i) => maps.reduce((s, m, k) => s + m[i] * w[k], 0)), false); out.map(mix); };
    const refresh = () => { maps = [KERNELS.edges, KERNELS.vertical, KERNELS.horizontal].map(k => norm(conv(L, k))).concat([norm(L.map(v => 1 - v), false)]); maps.forEach((m, i) => chans[i].map(m)); remix(); };
    $('#remix').addEventListener('click', () => { w = w.map(() => Math.random() * 2 - 1); remix(); });
    g.add(stack, out.group, drop); pickable.pointwise = [chans[0], out];
    stage('pointwise', ({ t, dt }) => {
      const h = hoverCell && t - hoverAt < 2.5 ? hoverCell : null, s = reduced ? 1 : t * 0.7;
      const x = h ? h.x : Math.round(7.5 + Math.cos(s) * 4.5), y = h ? h.y : Math.round(8 + Math.sin(s * 1.3) * 4);
      const to = chans[0].local(x, y); needle.position.lerp(to.setZ(0), damp(10, dt)); dot.position.lerp(out.local(x, y, 0.3), damp(10, dt)); for (const m of marks) m.position.copy(needle.position).setZ(0.24);
      const from = g.worldToLocal(stack.localToWorld(needle.position.clone().setZ(1.65))), end = g.worldToLocal(out.group.localToWorld(dot.position.clone()));
      const k = reduced ? 1 : (t * 0.9) % 1;
      drop.position.copy(from).lerp(end, k); drop.position.y += Math.sin(k * Math.PI) * 0.35;
      for (const c of chans) c.update(dt);
      out.update(dt);
    }, refresh, g);
    refresh();
    caption('pointwise', 'Channels', () => v3(-1.75, 3.0, 0)); caption('pointwise', 'One mixed map', () => v3(2, 3.25, 0));
  }

  // --- ghost module
  {
    const g = new THREE.Group(), input = new Grid(0.115);
    input.group.position.set(-2.85, 1.95, 0); input.group.rotation.y = 0.35;
    const real = [0, 1, 2].map(() => new Grid(0.072)), ghosts = [0, 1, 2].map(() => new Grid(0.072, 0.72));
    const rowY = (i: number) => 3.3 - i * 1.35;
    const wins = real.map((r, i) => { const f = frame3(0.216, sun, 0.02); r.group.add(f); r.group.position.set(-0.2, rowY(i), 0); return f; });
    const eyes = ghosts.map(o => { const e = new THREE.Group(); for (const s of [-1, 1]) e.add(mesh(new THREE.SphereGeometry(0.05, 16, 12), inkFlat, s * 0.11, 0, 0, false)); e.position.set(0, 0.2, 0.17); o.group.add(e); return e; });
    let from = 0, now = 0;
    const refresh = () => {
      input.rgb(px);
      const mixes = [[0.9, -0.6, -0.2], [-0.5, 0.9, -0.3], [-0.4, -0.5, 1]].map(w => norm(Float32Array.from({ length: N * N }, (_, i) => px[i * 3] * w[0] + px[i * 3 + 1] * w[1] + px[i * 3 + 2] * w[2]), false));
      mixes.forEach((m, i) => { real[i].map(m); ghosts[i].map(norm(conv(m, [KERNELS.edges, KERNELS.vertical, KERNELS.horizontal][i]))); });
      from = now;
    };
    $('#haunt').addEventListener('click', () => { from = now; });
    g.add(input.group, ...real.map(r => r.group), ...ghosts.map(r => r.group));
    stage('ghost', ({ t, dt }) => {
      now = t; if (from === 0) from = t;
      const s = reduced ? 9 : t - from;
      ghosts.forEach((o, i) => {
        const k = clamp((s - 0.7 - i * 0.45) / 1.1, 0, 1), e = 1 - (1 - k) ** 4;
        o.group.visible = k > 0.01;
        o.group.position.set(lerp(-0.2, 1.95, e), rowY(i) + (reduced ? 0 : Math.sin(t * 1.5 + i) * 0.05 * e), lerp(-0.12, 0.1, e));
        o.group.rotation.y = -0.22 * e + (reduced ? 0 : Math.sin(t * 0.9 + i) * 0.06);
        eyes[i].scale.y = Math.sin(t * 1.3 + i * 2) > 0.985 ? 0.15 : 1;
        const j = Math.floor(clamp((s - 0.4 - i * 0.45) / 1.4, 0, 0.999) * 14) , c = real[i].local(1 + j, 8, 0.14);
        wins[i].position.lerp(c, damp(20, dt)); wins[i].visible = s > 0.2 && s < 4;
        o.update(dt); real[i].update(dt);
      });
      input.update(dt);
    }, refresh, g);
    refresh();
    caption('ghost', 'Input', () => v3(-2.85, 3.05, 0)); caption('ghost', 'Pointwise half', () => v3(-0.2, 4.02, 0)); caption('ghost', 'Ghost half', () => v3(1.95, 4.02, 0));
  }

  // --- distillation
  {
    const g = new THREE.Group();
    const names = ['apple', 'avocado', 'banana', 'cherry', 'kiwi', 'mango', 'orange', 'pineapple', 'strawberry', 'watermelon'];
    const colors = ['#d5202f', '#3f6b2a', '#ffcf22', '#8f0d2b', '#7cb52c', '#ff9d2e', '#ff7f11', '#e0a90f', '#f0384e', '#1f7a3d'];
    const LOGITS: Record<string, number[]> = {   // hand-written for the demo, not measured
      apple: [9, 1.5, 0, 6.2, 0.5, 4.4, 3.5, 0, 5.6, 2.4], watermelon: [3.2, 3.6, 0, 2.4, 5.4, 1.5, 0.4, 1, 4.6, 9], kiwi: [1.4, 6.3, 0.4, 0, 9, 2.8, 1, 2, 0.4, 4.7],
      banana: [0.5, 1, 9, 0, 0.6, 5.8, 3.4, 5, 0, 0.4], orange: [4, 0.5, 2.6, 1.2, 0.6, 6.4, 9, 3.6, 1.4, 0],
    };
    const net = (sizes: number[], color: string, gap: number) => {
      const n = new THREE.Group(); let x = 0;
      for (const s of sizes) { n.add(mesh(box(gap * 0.55, s, s, 0.05), coat(color), x, 0, 0)); x += gap; }
      n.children.forEach(c => { c.position.x -= (x - gap) / 2; }); return n;
    };
    const teacher = net([2.0, 1.8, 1.6, 1.35, 1.1, 0.85, 0.6], INK, 0.4), student = net([0.62, 0.5, 0.38], BERRY, 0.26);
    teacher.position.set(-1.75, 2.75, -0.9); student.position.set(1.7, 2.05, -0.9); g.add(teacher, student);
    const row = (x0: number) => names.map((_, i) => { const b = mesh(box(0.23, 1, 0.23, 0.04), coat(colors[i])); b.position.set(x0 + (i - 4.5) * 0.31, 0, 0.7); g.add(b); return b; });
    const tb = row(-1.85), sb = row(1.85), hs = Array(10).fill(0), ht = Array(10).fill(0);
    const plate = (x: number) => { const p = mesh(box(3.3, 0.05, 1.5, 0.02), mat('#efe0d4'), x, 0.0, 1.15); g.add(p); const tx = canvasTexture(1320, 420, c => {
      c.clearRect(0, 0, 1320, 420); c.fillStyle = c.strokeStyle = INK; c.lineWidth = 5; c.lineJoin = 'round'; c.font = '700 54px "Hanken Grotesk Variable", sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle';
      names.forEach((n, i) => { c.save(); c.translate(660 + (i - 4.5) * 124, 24); c.rotate(-Math.PI / 2.35); c.strokeText(n, 0, 0); c.fillText(n, 0, 0); c.restore(); }); });
      document.fonts.load('700 54px "Hanken Grotesk Variable"').then(tx.redraw).catch(() => {});
      const l = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.05), new THREE.MeshBasicMaterial({ map: tx.tex, transparent: true, toneMapped: false })); l.rotation.x = -Math.PI / 2; l.position.set(x, 0.032, 1.4); l.renderOrder = 2; g.add(l); };
    plate(-1.85); plate(1.85);
    const motes = names.map((_, i) => { const m = mesh(new THREE.SphereGeometry(0.07, 16, 12), coat(colors[i])); g.add(m); return m; });
    let T = 4; const slider = $<HTMLInputElement>('#temp'), out = $('#temp-out');
    const word = () => { out.textContent = T < 1.6 ? 'hard, one answer' : T < 3.2 ? 'softer' : T < 6 ? 'soft, look-alikes show' : 'nearly flat'; };
    slider.addEventListener('input', () => { T = +slider.value; word(); }); word();
    stage('distill', ({ t, dt }) => {
      const p = softmax(LOGITS[fruit], T);
      tb.forEach((b, i) => {
        ht[i] = lerp(ht[i], p[i], damp(8, dt)); hs[i] = lerp(hs[i], ht[i], damp(1.5, dt));
        for (const [bar, h] of [[b, ht[i]], [sb[i], hs[i]]] as const) { const y = 0.03 + h * 2.3; bar.scale.y = y; bar.position.y = y / 2 + 0.02; }
        const k = reduced ? 0.5 : (t * 0.4 + i * 0.1) % 1;
        motes[i].position.set(lerp(b.position.x, sb[i].position.x, k), lerp(ht[i] * 2.3, hs[i] * 2.3, k) + Math.sin(k * Math.PI) * 0.9 + 0.1, 0.7);
        motes[i].scale.setScalar(Math.sin(k * Math.PI) * (0.4 + Math.sqrt(p[i]) * 1.3));
      });
      teacher.rotation.y = 0.35 + (reduced ? 0 : Math.sin(t * 0.5) * 0.12); student.rotation.y = -0.3 + (reduced ? 0 : Math.sin(t * 0.6) * 0.15);
    }, () => {}, g);
    caption('distill', 'Teacher', () => v3(-1.75, 4.0, -0.9)); caption('distill', 'Student', () => v3(1.7, 2.62, -0.9));
  }

  // --- regularization
  {
    const g = new THREE.Group(), modes: Record<string, { g: THREE.Group; tick: (f: Frame) => void }> = {};
    let mode = 'augment';
    const btns = $$<HTMLButtonElement>('#regs button'), text = $('#reg-text');
    const show = (b: HTMLButtonElement) => { mode = b.dataset.reg!; choose(btns, b); text.textContent = b.dataset.text!; };
    btns.forEach(b => b.addEventListener('click', () => show(b)));
    // augmentation and erasing share the pictures: the original and what training sees
    const a = new Grid(0.17), b = new Grid(0.17), pics = new THREE.Group(); let next = 0;
    a.group.position.set(-1.95, 1.7, 0); a.group.rotation.y = 0.3; b.group.position.set(1.95, 1.7, 0); b.group.rotation.y = -0.3; pics.add(a.group, b.group);
    const picture = (f: Frame) => {
      if (f.t > next) {
        next = f.t + (reduced ? 4 : 1.5); const r = (x: number, y: number) => x + Math.random() * (y - x), er = mode === 'erase';
        const w = r(3, 6), h = r(3, 6), x = r(2, 13 - w), y = r(2, 13 - h);
        b.rgb(pixels(fruit, { rot: er ? 0 : r(-0.52, 0.52), zoom: er ? 1 : r(0.65, 1.35), flip: !er && Math.random() < 0.5, bright: er ? 1 : r(0.65, 1.3), sat: er ? 1 : r(0.5, 1.4), hue: er ? 0 : r(-0.22, 0.22), erase: er ? [x, y, x + w, y + h] : undefined }));
      }
      a.update(f.dt); b.update(f.dt);
    };
    modes.augment = modes.erase = { g: pics, tick: picture };
    // dropout: the 44 features before the last layer
    const drop = new THREE.Group(), balls: THREE.Mesh[] = [], on: number[] = [], lines: THREE.Line[] = []; let nextDrop = 0;
    const hub = mesh(new THREE.SphereGeometry(0.34, 40, 24), coat(BERRY), 0, 0.5, 1.5); drop.add(hub);
    for (let i = 0; i < 44; i++) {
      const p = v3((i % 11 - 5) * 0.52, 3.35 - Math.floor(i / 11) * 0.52, -0.3), s = mesh(new THREE.SphereGeometry(0.17, 24, 16), coat(CREAM), p.x, p.y, p.z);
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p, hub.position]), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.35 }));
      balls.push(s); on.push(1); lines.push(l); drop.add(s, l);
    }
    const cInk = new THREE.Color(SET).multiplyScalar(0.75), cOn = new THREE.Color(CREAM);
    modes.dropout = { g: drop, tick: ({ t, dt }) => {
      if (t > nextDrop) { nextDrop = t + 1.1; on.forEach((_, i) => { on[i] = Math.random() < 0.1 ? 0 : 1; }); }
      balls.forEach((s, i) => { const k = damp(10, dt); s.scale.setScalar(lerp(s.scale.x, on[i] ? 1 : 0.35, k)); (s.material as THREE.MeshStandardMaterial).color.lerp(on[i] ? cOn : cInk, k); lines[i].visible = !!on[i]; });
    } };
    // EMA: jittery live weights, calm average
    const ema = new THREE.Group(), P = 150, ys = new Float32Array(P), es = new Float32Array(P); let walk = 1.4, avg = 1.4, acc = 0;
    const pathGeo = () => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(P * 6), 3)).setIndex(Array.from({ length: P - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
    const rA = new THREE.Mesh(pathGeo(), paint(CREAM, { side: THREE.DoubleSide })), rB = new THREE.Mesh(pathGeo(), paint(BERRY, { side: THREE.DoubleSide }));
    rA.frustumCulled = rB.frustumCulled = false; rB.position.z = 0.25;
    const hA = mesh(new THREE.SphereGeometry(0.15, 32, 20), coat(CREAM)), hB = mesh(new THREE.SphereGeometry(0.22, 32, 20), coat(BERRY)); ema.add(rA, rB, hA, hB);
    const stepEma = () => { walk += (1.75 - walk) * 0.05 + (Math.random() - 0.5) * 0.75; walk = clamp(walk, 0.3, 3.3); avg = lerp(avg, walk, 0.06); ys.copyWithin(0, 1); es.copyWithin(0, 1); ys[P - 1] = walk; es[P - 1] = avg; };
    ys.fill(1.75); es.fill(1.75); for (let i = 0; i < P; i++) stepEma();
    modes.ema = { g: ema, tick: ({ dt }) => {
      acc += reduced ? 0 : dt; while (acc > 0.05) { acc -= 0.05; stepEma(); }
      for (const [r, v, w] of [[rA, ys, 0.028], [rB, es, 0.05]] as const) { const p = r.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P; i++) { const x = -3.4 + i / (P - 1) * 6.4; p.setXYZ(i * 2, x, v[i] + w, 0); p.setXYZ(i * 2 + 1, x, v[i] - w, 0); } p.needsUpdate = true; }
      const k = damp(18, dt); hA.position.set(3, lerp(hA.position.y, ys[P - 1], k), 0); hB.position.set(3, lerp(hB.position.y, es[P - 1], k), 0.25);
    } };
    for (const m of new Set(Object.values(modes))) g.add(m.g);
    btns.forEach(btn => btn.addEventListener('click', () => { next = 0; }));
    stage('regular', f => { for (const m of new Set(Object.values(modes))) m.g.visible = m === modes[mode]; modes[mode].tick(f); }, () => { a.rgb(px); next = 0; }, g);
    a.rgb(px);
    const cap = (m: string[], s: string, at: THREE.Vector3) => pin('ghostnet', el('div', 'note', s), () => at, () => tech === 'regular' && stages.regular.k > 0.8 && m.includes(mode));
    cap(['augment', 'erase'], 'Original', v3(-1.95, 3.3, 0)); cap(['augment', 'erase'], 'What training sees', v3(1.95, 3.3, 0));
    cap(['dropout'], 'Features', v3(0, 3.8, -0.3)); cap(['dropout'], 'Classifier', v3(0.95, 0.5, 1.5));
    cap(['ema'], 'Live weights jump around, the average stays calm', v3(0, 3.75, 0));
  }

  // --- shared controls
  const tabs = $$<HTMLButtonElement>('#techs button'), notes = $$('[data-tech-text]');
  const setTech = (id: Tech) => {
    tech = id; choose(tabs, tabs.find(b => b.dataset.tech === id)!); hoverCell = null;
    for (const n of notes) n.hidden = n.dataset.techText !== id;
  };
  tabs.forEach(b => b.addEventListener('click', () => { setTech(b.dataset.tech as Tech); stages[tech].refresh(); }));
  setTech('conv');
  const fruits = $$<HTMLButtonElement>('#fruits button');
  fruits.forEach(b => b.addEventListener('click', () => { fruit = b.dataset.fruit!; choose(fruits, b); px = pixels(fruit); L = luma(px); court.show(fruit); for (const s of ['conv', 'pointwise', 'ghost', 'regular'] as const) stages[s].refresh(); }));

  let clock = 0;
  const SHOTS: Record<Tech, [number, number, number]> = { conv: [3.75, 2.15, 1.75], pointwise: [3.75, 2.15, 1.65], ghost: [4.05, 2.6, 2.05], distill: [4.0, 2.6, 1.85], regular: [3.75, 2.3, 1.8] };
  return {
    id: 'ghostnet', calm: true, scene,
    home: { target: v3(0.2, 1.9, -0.2), az: 0.25, el: 0.1, hw: 1.75, hh: 2.35, sharp: 0.6 },
    view: () => { const [hw, hh, y] = SHOTS[tech]; return { target: v3(0, y, 0), az: 0.05, el: tech === 'distill' ? 0.3 : 0.12, hw, hh, sharp: 6 }; },
    enter() { stages[tech].refresh(); },
    hot(ray) {
      for (const grid of pickable[tech] ?? []) {
        const h = ray.intersectObject(grid.back)[0]; if (!h) continue;
        const p = grid.group.worldToLocal(h.point.clone());
        hoverCell = { grid, x: clamp(Math.round(p.x / grid.cell + (N - 1) / 2), 0, N - 1), y: clamp(Math.round((N - 1) / 2 - p.y / grid.cell), 0, N - 1) }; hoverAt = clock;
        return true;
      }
      return false;
    },
    update(f) {
      clock = f.t; court.update(f.t, f.dt);
      // one after the other: what is there shrinks into the middle, then the next thing grows out of it
      const showing = f.focus > 0.45 ? tech : 'home', all = Object.entries(stages), busy = all.some(([id, s]) => id !== showing && s.g.visible);
      for (const [id, s] of all) {
        s.k = reduced ? +(id === showing) : clamp(s.k + f.dt * (id !== showing ? -6.5 : busy ? 0 : 1.9), 0, 1);
        const u = s.k - 1, size = 1 + 2.2 * u ** 3 + 1.2 * u ** 2; s.g.visible = s.k > 0;
        s.g.scale.setScalar(Math.max(size, 1e-3)); s.g.position.y = (1 - size) * 1.75;
        if (s.g.visible) s.tick(f);
      }
    },
  };
}
