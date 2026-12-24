import * as THREE from 'three';
import { canvasTexture, ground, lerp, reduced, scenic, type Sky, smooth, type Studio, type Tone, v3, type V3 } from '../kit';
import { crowd, dice, fir, flags, foliage, grass, hills, leafy, noise2, pool, type Pose, type Put, scatter, Scenery, unseen } from '../scenery';
import { merge } from '../shapes';

/** The race car's home: a small circuit on a red evening. */
const SKY: Sky = { top: '#8c1f10', mid: '#c7311a', low: '#ee7850', clouds: ['#b93a22', '#ffb394'], amount: 0.85 };
const X = 7.4, Z = 5.8, R = 2.3;   // the barrier is a rounded rectangle

/** How far every spot is from the edge of the road (below zero on it), and on which side. Made again whenever the track changes. */
const FW = 160, FH = 120, AREA = [20, 15];
const field = new Uint16Array(FW * FH * 2), track = { value: new THREE.DataTexture(field, FW, FH, THREE.RGFormat, THREE.HalfFloatType) };
track.value.magFilter = track.value.minFilter = THREE.LinearFilter;
function measure(edges: { p: V3; out: V3; inner: number }[]) {
  const best = new Int16Array(FW * FH).fill(-1), n = edges.length, ex = new Float32Array(n), ez = new Float32Array(n), dx = AREA[0] / FW, dz = AREA[1] / FH;
  const gap = (x: number, y: number, k: number) => ((x + 0.5) * dx - AREA[0] / 2 - ex[k]) ** 2 + ((y + 0.5) * dz - AREA[1] / 2 - ez[k]) ** 2;
  const offer = (x: number, y: number, k: number) => { if (k < 0 || x < 0 || y < 0 || x >= FW || y >= FH) return; const i = y * FW + x; if (best[i] < 0 || gap(x, y, k) < gap(x, y, best[i])) best[i] = k; };
  const look = (x: number, y: number, a: number, b: number) => { const u = x + a, v = y + b; if (u >= 0 && v >= 0 && u < FW && v < FH) offer(x, y, best[v * FW + u]); };
  edges.forEach(({ p }, k) => { ex[k] = p.x; ez[k] = p.z; const x = Math.floor((p.x + AREA[0] / 2) / dx), y = Math.floor((p.z + AREA[1] / 2) / dz); for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) offer(x + i, y + j, k); });
  // the nearest edge spreads from neighbour to neighbour: once down, once up
  for (let y = 0; y < FH; y++) { for (let x = 0; x < FW; x++) { look(x, y, -1, 0); look(x, y, 0, -1); look(x, y, -1, -1); look(x, y, 1, -1); } for (let x = FW - 1; x >= 0; x--) look(x, y, 1, 0); }
  for (let y = FH - 1; y >= 0; y--) { for (let x = FW - 1; x >= 0; x--) { look(x, y, 1, 0); look(x, y, 0, 1); look(x, y, 1, 1); look(x, y, -1, 1); } for (let x = 0; x < FW; x++) look(x, y, -1, 0); }
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const i = y * FW + x, k = best[i], e = edges[k], side = ((x + 0.5) * dx - AREA[0] / 2 - ex[k]) * e.out.x + ((y + 0.5) * dz - AREA[1] / 2 - ez[k]) * e.out.z;
    field[i * 2] = THREE.DataUtils.toHalfFloat(Math.sqrt(gap(x, y, k)) * (side < 0 ? -1 : 1)); field[i * 2 + 1] = THREE.DataUtils.toHalfFloat(e.inner);
  }
  track.value.needsUpdate = true;
}

const WHERE = `m / vec2(${AREA.map(a => a.toFixed(1))}) + .5`;
/** Run-off painted in stripes that follow the road, mown lawns, and concrete behind the barrier. */
const RUNOFF = /* glsl */`uniform sampler2D track;
float tri(float x, float p) { return abs(mod(x, p) - p * .5); }
void ground(vec2 m, inout vec3 col, inout float wet, inout vec2 n) {
  vec2 q = abs(m) - vec2(${(X - R).toFixed(2)}, ${(Z - R).toFixed(2)}); float rail = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - ${R.toFixed(2)}, r = length(m);
  vec2 f = texture2D(track, clamp(${WHERE}, .004, .996)).rg; float d = f.r, reach = mix(1.16, .56, smoothstep(.3, .7, f.g));
  vec4 a = cloud(m, 2.9, 0.), b = cloud(m.yx, .77, .3), e = cloud(m, 15., .4);
  float fine = near(m, .05), mid = near(m, .3); vec3 base = col, pale = mix(base, vec3(1.), .62);
  float grit = .92 + (a.r - .5) * .16 + (b.g - .5) * .26 * mix(.2, 1., fine) - a.b * .08 * mid;
  // lawn, mown in squares
  vec2 u = vec2(m.x * .94 + m.y * .34, m.y * .94 - m.x * .34);
  vec3 lawn = base * (.27 + .07 * edge(tri(u.x, 1.3) - .325) + .05 * edge(tri(u.y, 1.3) - .325) + (a.r - .5) * .14 + (b.g - .5) * .3 * mix(.3, 1., fine));
  // stripes: dark, red, dark, pale, dark, red...
  vec3 paint = mix(base * .5, base * .98, edge(tri(d + .09, .36) - .09)); paint = mix(paint, pale * .86, edge(tri(d + .09, 1.08) - .09));
  paint = mix(base * .42, paint, 1. - .3 * smoothstep(.56, .8, b.r * .7 + b.g * .3) * mix(.4, 1., mid)) * grit;
  col = mix(lawn, paint, edge(d - reach)); col = mix(col, pale * grit, edge(abs(d - reach) - .022) * .9);
  // concrete slabs around the barrier
  vec2 g = m / 1.9 + .31, id = floor(g), h = abs(fract(g) - .5) * 1.9; float joint = .95 - max(h.x, h.y);
  vec3 stone = base * (.56 + .1 * hash(id) + (e.r - .5) * .2) * grit; stone = mix(stone, base * .2, edge(joint - .012) * mix(.4, 1., mid));
  float path = 1. - edge(rail + .42), meadow = smoothstep(11.6, 12., r + (a.r - .5) * .9); col = mix(col, stone, path); col = mix(col, pale * grit, edge(abs(rail + .5) - .03) * .8);
  col = mix(col, base * mix(.16, .44, .5 * b.g + .5 * e.r), meadow);
  float road = step(d, 0.) * (1. - path);
  wet = mix(mix(0., .42, edge(d - reach)), .4, path); wet = mix(wet, mix(.6, 1., smoothstep(.42, .62, e.r)), road) * (1. - meadow);
  n = mix(slope(m, .6) * .9, slope(m, 1.4) * .32, max(edge(d - reach), path));
}`;

export const CIRCUIT: Studio = { shadow: 0.5, reach: 8.6, mirror: 0.55, softness: 0.1, sky: SKY, ground: RUNOFF, uniforms: { track }, far: [17, 74], pool: 14 };

/** Boards along the track. Every word on them is also in the text of the page. */
const RED = '#c7311a', DEEP = '#4d0f06', PAPER = '#fff1e6';
const SIGNS: [string, string, string][] = [['ROS2', PAPER, RED], ['C++', RED, PAPER], ['DRIVERLESS', PAPER, DEEP], ['ROSBAG', RED, PAPER], ['ARUS', PAPER, RED], ['>', DEEP, PAPER], ['>', PAPER, DEEP], ['', RED, PAPER]];
function signs() {
  const w = 1024, h = 256, t = canvasTexture(w * 2, h * 4, c => SIGNS.forEach(([text, ink, paper], i) => {
    const x = i % 2 * w, y = Math.floor(i / 2) * h;
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.fillStyle = paper; c.fillRect(x, y, w, h); c.fillStyle = ink;
    if (text === '>') for (let k = -1; k < 9; k++) { const a = x + k * 128; c.beginPath(); c.moveTo(a, y); c.lineTo(a + 62, y); c.lineTo(a + 126, y + h / 2); c.lineTo(a + 62, y + h); c.lineTo(a, y + h); c.lineTo(a + 64, y + h / 2); c.fill(); }
    else if (!text) for (let k = 0; k < 16; k++) c.fillRect(x + k * 64, y + (k % 2) * h / 2, 64, h / 2);
    else { c.font = `${text === 'ARUS' ? 'italic ' : ''}900 176px "Anybody Variable", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x + w / 2, y + h / 2 + 12, w - 90); }
    for (let k = 0; k < 260; k++) { c.fillStyle = `rgba(40,8,4,${0.02 + (k * 37 % 10) * 0.006})`; c.fillRect(x + (k * 7919) % w, y + (k * 104729) % h, 2 + k % 30, 1); }   // dust and small scratches
    c.restore();
  }));
  t.tex.anisotropy = 16;
  document.fonts.load('900 176px "Anybody Variable"').then(() => document.fonts.load('italic 900 176px "Anybody Variable"')).then(t.redraw).catch(() => {});
  return t.tex;
}
/** A plane that shows one of the signs. */
function sign(i: number, w: number, h: number, p: Put) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, x = i % 2 / 2, y = 1 - (Math.floor(i / 2) + 1) / 4;
  for (let k = 0; k < 4; k++) uv.setXY(k, x + uv.getX(k) / 2, y + uv.getY(k) / 4);
  return g.applyMatrix4(new THREE.Matrix4().compose(v3(p.x, p.y, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx, p.ry, p.rz, 'YXZ')), v3(1, 1, 1)));
}

export function* circuit(scene: THREE.Scene, tone: Tone) {
  const d = dice(11), land = yield* hills(tone, { from: 15.5, to: 78, high: 6.6, seed: 5.1, shade: [-0.76, -0.34] }), atlas = signs(), paper = scenic(new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.55 }));
  scene.add(ground(land.mesh));
  yield;
  // --- trees behind the stands, then woods on the hills
  const firs: Parameters<typeof scatter>[2] = [], broad: Parameters<typeof scatter>[2] = [];
  for (let i = 0; i < 4200 && firs.length < 900; i++) {
    const a = d(0, 6.283), r = 13.6 + d() ** 1.5 * 36, x = Math.sin(a) * r, z = Math.cos(a) * r, k = noise2(x * 0.13 + 9, z * 0.13 + 2);
    if (k < 0.5 - (r > 26 ? 0.06 : 0)) continue;
    if (r < 22 && k < 0.66 && broad.length < 170) broad.push({ p: { x, y: land.height(x, z) - 0.05, z, ry: d(0, 6), s: d(2, 3.3) }, c: tone(d(-0.66, -0.3)) });
    else firs.push({ p: { x, y: land.height(x, z) - 0.08, z, ry: d(0, 6), s: [d(0.9, 1.6), d(1.2, 2.5), d(0.9, 1.6)] }, c: tone(d(-0.74, -0.44)) });
  }
  scene.add(ground(yield* scatter(fir(4), foliage(), firs)), ground(yield* scatter(leafy(3), foliage(), broad)));
  yield;
  // --- lawns between the stripes. The blades know where the road is, and make room when it moves
  const where = { name: 'track', uniforms: { track }, glsl: `vec2 m = root.xz; vec2 f = texture2D(track, clamp(${WHERE}, .004, .996)).rg; grown = smoothstep(0., .12, f.r - mix(1.2, .6, step(.5, f.g)));` };
  scene.add(ground(yield* grass(tone, 13000, () => { for (;;) { const x = d(-X, X), z = d(-Z, Z), q = Math.hypot(Math.max(Math.abs(x) - X + R, 0), Math.max(Math.abs(z) - Z + R, 0)); if (q < R - 0.56) return [x, z]; } }, { high: 0.05, wide: 0.42, tuft: 6, shade: [-0.7, -0.26], where })));
  scene.add(yield* grass(tone, 6000, () => { const a = d(0, 6.283), r = 11.9 + d() ** 1.6 * 5; return [Math.sin(a) * r, Math.cos(a) * r]; }, { high: 0.2, wide: 0.8, shade: [-0.72, -0.16], seed: 8 }));

  const s = new Scenery(tone, { surface: 'plaster', grounded: 0.7 }), people: Parameters<typeof crowd>[0] = [], cloth: Parameters<typeof flags>[0] = [], pictures: THREE.BufferGeometry[] = [];
  const shirt = () => tone(d() < 0.17 ? d(0.6, 0.95) : d(-0.88, 0.22));
  const put = (x: number, z: number, ry: number, lx: number, lz: number): [number, number] => [x + Math.cos(ry) * lx + Math.sin(ry) * lz, z - Math.sin(ry) * lx + Math.cos(ry) * lz];
  const person = (x: number, y: number, z: number, ry: number, pose: Pose) => people.push({ p: { x, y, z, ry, s: 0.93 * d(0.92, 1.06) }, c: shirt(), pose });
  yield;
  // --- barrier: advertising boards on the straights, tyres in the corners
  const board = (x: number, z: number, ry: number, i: number, w: number) => {
    s.at({ x, z, ry }, () => { s.box(w - 0.02, 0.44, 0.035, -0.35, 0, 0.27, 0).box(w, 0.035, 0.06, 0.3, 0, 0.5, 0); for (const e of [-1, 1]) s.box(0.05, 0.05, 0.4, -0.5, e * w * 0.36, 0.025, -0.12).bar(v3(e * w * 0.36, 0.44, -0.02), v3(e * w * 0.36, 0.04, -0.3), 0.012, -0.2); });
    const [a, b] = put(x, z, ry, 0, 0.02); pictures.push(sign(i, w - 0.05, 0.4, { x: a, y: 0.272, z: b, ry }));
  };
  const order = [0, 5, 1, 2, 7, 3, 4, 6];
  for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 1.7; board(x, -Z, 0, order[i], 1.7); board(-x, Z, Math.PI, order[(i + 4) % 8], 1.7); }
  for (let i = 0; i < 4; i++) { const z = (i - 1.5) * 1.75; board(X, z, -Math.PI / 2, order[(i + 2) % 8], 1.75); board(-X, -z, Math.PI / 2, [3, 4, 6, 7][i], 1.75); }   // no words behind the start gate, which has its own
  const stack: THREE.Vector2[] = [new THREE.Vector2(0.085, 0.33)]; for (let i = 2; i >= 0; i--) for (const [r, y] of [[0.1, 0.108], [0.15, 0.106], [0.168, 0.085], [0.17, 0.055], [0.168, 0.025], [0.15, 0.003]]) stack.push(new THREE.Vector2(r, y + i * 0.11));
  const tyres: Parameters<typeof scatter>[2] = [];
  for (const [cx, cz, a0] of [[1, 1, 0], [1, -1, 1], [-1, -1, 2], [-1, 1, 3]]) for (let i = 0; i < 11; i++) for (let row = 0; row < 2; row++) {
    const a = (a0 + (i + 0.5 + row * 0.5) / 11) * Math.PI / 2; if (row && i === 10) continue;
    tyres.push({ p: { x: cx * (X - R) + Math.sin(a) * (R + row * 0.3), z: cz * (Z - R) + Math.cos(a) * (R + row * 0.3), ry: d(0, 6), rx: d(-0.02, 0.02) }, c: row ? tone(-0.88) : tone(Math.floor(i / 2) % 2 ? 0.92 : -0.1) });
  }
  scene.add(yield* scatter(new THREE.LatheGeometry(stack.reverse(), 16), scenic(new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide })), tyres), yield* scatter(new THREE.CylinderGeometry(0.165, 0.165, 0.33, 12).translate(0, 0.165, 0), unseen, tyres.map(({ p }) => ({ p })), true));
  yield;
  // --- grandstand with a roof, and a small open one opposite
  const stand = (x: number, z: number, ry: number, w: number, rows: number, roof: boolean) => {
    const deep = rows * 0.42, top = 0.36 + rows * 0.23;
    s.at({ x, z, ry }, () => {
      s.box(w, 0.44, 0.06, -0.2, 0, 0.22, 0).box(w + 0.04, 0.035, 0.09, 0.4, 0, 0.45, 0);
      for (let i = 0; i * 0.5 < w - 0.1; i++) s.tube(0.009, 0.009, 0.24, 0.4, -w / 2 + 0.05 + i * 0.5, 0.58, 0, { n: 5 }); s.box(w, 0.022, 0.022, 0.5, 0, 0.7, 0);
      for (let r = 0; r < rows; r++) { const y = 0.36 + r * 0.23, k = -0.3 - r * 0.42; s.box(w, 0.045, 0.43, -0.12, 0, y, k).box(w, 0.2, 0.025, -0.42, 0, y - 0.12, k + 0.2).box(w - 0.04, 0.035, 0.15, 0.42, 0, y + 0.19, k - 0.06); for (let i = 0; i <= w / 1.2; i++) s.box(0.03, 0.17, 0.1, -0.3, -w / 2 + 0.1 + i * 1.2, y + 0.1, k - 0.06); }
      const side = new THREE.Shape([[0.02, 0], [0.02, 0.44], [-0.1, 0.5], [-deep - 0.12, top + 0.42], [-deep - 0.12, 0]].map(p => new THREE.Vector2(...p as [number, number])));
      for (const e of [-1, 1]) s.add(new THREE.ExtrudeGeometry(side, { depth: 0.05, bevelEnabled: false }).rotateY(-Math.PI / 2), -0.28, { x: e * (w / 2 + 0.03) + 0.025 }).bar(v3(e * (w / 2 + 0.03), 0.72, 0), v3(e * (w / 2 + 0.03), top + 0.72, -deep - 0.1), 0.014, 0.5);
      s.box(w + 0.1, 1, 0.05, -0.36, 0, top + 0.1, -deep - 0.14);
      if (!roof) return;
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6 - 0.5) * (w - 0.2), h = top + 1.5;
        s.bar(v3(a, 0, -deep - 0.22), v3(a, h, -deep - 0.22), 0.035, 0.3, 8).bar(v3(a, h, -deep - 0.22), v3(a, h + 0.34, 0.5), 0.03, 0.3).bar(v3(a, h - 0.32, -deep - 0.22), v3(a, h + 0.2, -0.6), 0.016, 0.2);
        for (let k = 0; k < 5; k++) { const p = k / 5, q = (k + 0.5) / 5; s.bar(v3(a, h + 0.34 * p, lerp(-deep - 0.22, 0.5, p)), v3(a, h - 0.32 + 0.52 * q, lerp(-deep - 0.22, -0.6, q)), 0.01, 0.2, 4); }
        cloth.push({ p: { x: put(x, z, ry, a, 0.45)[0], y: h + 0.98, z: put(x, z, ry, a, 0.45)[1], ry: ry + 0.35 }, c: i % 2 ? tone(0.95) : tone(-0.5) }); s.bar(v3(a, h + 0.3, 0.45), v3(a, h + 1.02, 0.45), 0.011, 0.6);
      }
      const h = top + 1.5; s.at({ y: h + 0.2, z: (0.55 - deep - 0.4) / 2, rx: -Math.atan(0.34 / (deep + 0.72)) }, () => { s.box(w + 0.5, 0.05, deep + 1.15, 0.5, 0, 0.05, 0); for (let i = 0; i <= (w + 0.4) / 0.2; i++) s.box(0.022, 0.03, deep + 1.12, 0.36, -w / 2 - 0.2 + i * 0.2, 0.09, 0); });
      s.box(w + 0.52, 0.3, 0.05, 0.86, 0, h + 0.36, 0.62); for (let i = 0; i < 9; i++) s.box(0.34, 0.05, 0.12, -0.5, (i - 4) * w / 9.4, h + 0.2, 0.36).glow(new THREE.PlaneGeometry(0.28, 0.08).rotateX(Math.PI / 2), '#ffe6c8', 3.4, { x: (i - 4) * w / 9.4, y: h + 0.172, z: 0.36 });
    });
    if (roof) for (const [i, k] of [[0, -3.2], [2, 0], [4, 3.2]]) { const [a, b] = put(x, z, ry, k, 0.648); pictures.push(sign(i, 1.1, 0.27, { x: a, y: top + 1.86, z: b, ry })); }
    for (let r = 0; r < rows; r++) for (let i = 0; i * 0.31 < w - 0.4; i++) {
      const lx = -w / 2 + 0.22 + i * 0.31; if (Math.abs(Math.abs(lx) - w * 0.22) < 0.2 || d() < 0.13) continue;   // stairs and empty seats
      const pose: Pose = d() < 0.2 ? 'cheer' : 'sit', [a, b] = put(x, z, ry, lx + d(-0.04, 0.04), -0.36 - r * 0.42 + (pose === 'cheer' ? 0.17 : 0)); person(a, 0.36 + r * 0.23 + (pose === 'cheer' ? 0.02 : 0.17), b, ry + d(-0.3, 0.3), pose);
    }
  };
  stand(1.5, -6.75, 0, 9, 7, true); stand(-2.4, 6.8, Math.PI, 5.4, 4, false);
  yield;
  // --- debris fence in front of the big stand
  for (let i = 0; i <= 8; i++) { const x = -5.1 + i * 1.275; s.bar(v3(x, 0, -Z - 0.34), v3(x, 1, -Z - 0.34), 0.016, 0.1).bar(v3(x, 1, -Z - 0.34), v3(x, 1.16, -Z - 0.2), 0.014, 0.1); } for (const y of [0.66, 0.82, 0.98]) s.bar(v3(-5.1, y, -Z - 0.34), v3(5.1, y, -Z - 0.34), 0.005, 0.2, 4);
  yield;
  // --- floodlights
  for (const [x, z] of [[8.9, -6.6], [-8.6, -4.6], [8.6, 7.4], [-8.4, 7.2]]) s.at({ x, z, ry: Math.atan2(-x, -z) }, () => {
    s.box(0.6, 0.2, 0.6, -0.2, 0, 0.1).tube(0.035, 0.075, 5.4, 0.2, 0, 2.8, 0).box(1.5, 0.04, 0.04, 0.1, 0, 5.05, 0.05).box(1.5, 0.04, 0.04, 0.1, 0, 5.4, 0.05).box(0.04, 0.6, 0.04, 0.1, -0.5, 5.22, 0.05).box(0.04, 0.6, 0.04, 0.1, 0.5, 5.22, 0.05);
    for (let k = 0; k < 8; k++) s.at({ x: (k % 4 - 1.5) * 0.36, y: k < 4 ? 5.05 : 5.4, z: 0.12, rx: 0.52 }, () => s.box(0.3, 0.26, 0.12, -0.6, 0, 0, 0).glow(new THREE.PlaneGeometry(0.25, 0.21), '#ffe9d2', 5.5, { z: 0.064 }));
    for (let k = 0; k < 14; k++) s.bar(v3(0.07, 0.7 + k * 0.3, 0), v3(0.17, 0.7 + k * 0.3, 0), 0.007, 0.3, 4); s.bar(v3(0.17, 0.6, 0), v3(0.17, 4.8, 0), 0.008, 0.3, 4);
  });
  yield;
  // --- paddock on the right: tents with benches, tool chests and spare wheels, and the truck
  const tent = (x: number, z: number, ry: number, shade: number) => s.at({ x, z, ry }, () => {
    for (const a of [-0.92, 0.92]) for (const b of [-0.92, 0.92]) s.tube(0.022, 0.022, 1.32, 0.5, a, 0.66, b, { n: 8 }).box(0.14, 0.03, 0.14, -0.4, a, 0.015, b);
    s.add(new THREE.ConeGeometry(1.36, 0.52, 4, 5).rotateY(Math.PI / 4), shade, { y: 1.6 }); for (const e of [-1, 1]) s.box(1.94, 0.17, 0.014, shade - 0.12, 0, 1.27, e * 0.96).box(0.014, 0.17, 1.94, shade - 0.12, e * 0.96, 1.27, 0); s.tube(0.02, 0.03, 0.12, 0.6, 0, 1.9, 0);
    s.box(1.9, 0.9, 0.012, shade - 0.2, 0, 0.75, -0.95);
    s.box(1.2, 0.035, 0.44, 0.6, -0.2, 0.42, -0.6); for (const a of [-0.74, 0.34]) for (const b of [-0.78, -0.42]) s.bar(v3(a, 0, b), v3(a, 0.41, b), 0.011, 0.3); s.box(0.3, 0.012, 0.2, -0.7, -0.4, 0.445, -0.56).box(0.3, 0.19, 0.012, -0.7, -0.4, 0.54, -0.67, { rx: -0.2 }).glow(new THREE.PlaneGeometry(0.27, 0.16), '#ffd9c2', 1.5, { x: -0.4, y: 0.54, z: -0.661, rx: -0.2 }).box(0.16, 0.12, 0.12, -0.2, 0.1, 0.5, -0.62).tube(0.03, 0.03, 0.12, 0.8, 0.26, 0.5, -0.55, { n: 12 });
    s.at({ x: 0.66, z: -0.55 }, () => { s.box(0.36, 0.44, 0.28, -0.05, 0, 0.29, 0); for (let i = 0; i < 4; i++) s.box(0.32, 0.075, 0.02, 0.18, 0, 0.13 + i * 0.1, 0.145).box(0.2, 0.012, 0.02, 0.8, 0, 0.145 + i * 0.1, 0.16); s.box(0.38, 0.03, 0.3, -0.6, 0, 0.525, 0); });
    for (let i = 0; i < 3; i++) s.at({ x: -0.72, y: 0.06 + i * 0.115, z: 0.42 }, () => s.add(new THREE.TorusGeometry(0.095, 0.05, 8, 20).rotateX(Math.PI / 2), -0.86).tube(0.06, 0.06, 0.05, 0.5, 0, 0, 0));
    s.glow(new THREE.BoxGeometry(0.05, 0.03, 1.1), '#ffe0bd', 3, { y: 1.36 });
  });
  tent(9.3, -3.1, -Math.PI / 2 + 0.06, 0.8); tent(9.35, -0.9, -Math.PI / 2 - 0.05, 0.05); tent(9.3, 1.4, -Math.PI / 2 + 0.04, 0.8); tent(-9.2, 3.2, Math.PI / 2, 0.05);
  s.at({ x: 9.7, z: 4.5, ry: -Math.PI / 2 - 0.25 }, () => {
    s.box(3.1, 1.36, 1.24, 0.92, -0.5, 1.02, 0, { r: 0.05 }).box(3.12, 0.16, 1.26, -0.1, -0.5, 0.62, 0).box(3.3, 0.12, 1.1, -0.7, -0.4, 0.3, 0).box(0.86, 1.02, 1.16, 0.86, 1.56, 0.78, 0, { r: 0.12 }).box(0.42, 0.42, 1.18, -0.82, 1.8, 0.96, 0, { r: 0.08 }).box(0.06, 0.16, 1, -0.5, 1.99, 0.42, 0);
    for (const a of [-1.5, 1.42]) for (const e of [-1, 1]) s.tube(0.24, 0.24, 0.18, -0.9, a, 0.24, e * 0.52, { rx: Math.PI / 2, n: 28 }).tube(0.12, 0.12, 0.19, 0.5, a, 0.24, e * 0.525, { rx: Math.PI / 2, n: 20 });
    for (const e of [-1, 1]) s.glow(new THREE.SphereGeometry(0.06, 12, 8), '#ffe9d2', 3, { x: 1.985, y: 0.46, z: e * 0.42 });
  });
  for (const [x, z, ry] of [[8.5, -2.6, -1.5], [8.75, -3.4, -1.2], [8.45, -0.7, -1.7], [8.9, -1.5, 0.4], [8.4, 1.1, -1.5], [8.5, 1.8, -1.9], [8.6, 3.3, -1.4], [8.1, -4.6, -1], [-8.2, 0.7, 1.5], [-8.3, 1.2, 1.7], [-8.1, 2.4, 1.4], [-8.5, 3.6, 1.6], [2.2, 6.7, 3.1], [2.7, 6.5, 3.3], [3.4, 6.8, 2.9], [4.4, 6.6, 3.2], [-6.9, 6.3, 2.4], [6.6, 6.2, -2.3]]) person(x, 0, z, ry, d() < 0.15 ? 'cheer' : 'stand');
  for (const [x, z] of [[8.6, -2.9], [8.6, 1.3], [-8.4, 3.2]]) scene.add(pool('#ffc9a0', 3.2, 3.2, { x, y: 0.012, z }, 0.4));
  yield;
  // --- the big screen shows the track as it is now, and where the car is
  const star = { value: v3(0, 0, reduced ? 0 : 1) };
  s.at({ x: -5.9, z: -8.1, ry: 0.42 }, () => {
    for (const a of [-1.25, 1.25]) s.box(0.12, 1.5, 0.12, 0, a, 0.75, -0.1).bar(v3(a, 1.6, -0.2), v3(a, 0, -1.1), 0.03, 0).box(0.5, 0.1, 1.5, -0.4, a, 0.05, -0.5);
    s.box(3.5, 2.05, 0.2, -0.86, 0, 2.3, 0, { r: 0.04 }).box(3.52, 0.05, 0.3, 0.3, 0, 3.36, 0).box(1.8, 0.9, 0.05, -0.5, 0, 0.62, -0.14);
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.86), scenic(new THREE.MeshBasicMaterial(), 'screen', m => {
    Object.assign(m.uniforms, { track, star });
    m.vertexShader = `varying vec2 at;\n${m.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n at = uv - .5;');
    m.fragmentShader = `varying vec2 at; uniform sampler2D track; uniform vec3 star;\n${m.fragmentShader}`.replace('#include <color_fragment>', `
      vec2 m = at * vec2(17.8, -10.03); float d = texture2D(track, ${WHERE}).r, e = fwidth(d) + .03, car = length(m - star.xy);
      vec3 c = mix(vec3(.1, .013, .008), vec3(.38, .05, .025), smoothstep(e, -e, d)); c += vec3(1.05, .9, .82) * smoothstep(.075 + e, .075 - e, abs(d));
      c = mix(c, vec3(1.7, .95, .06), smoothstep(.46, .36, car)); c += vec3(.8, .45, .03) * smoothstep(.09, 0., abs(car - .46 - fract(clock * .9) * 1.2)) * (1. - fract(clock * .9)) * star.z;
      vec2 led = abs(fract(at * vec2(176., 99.)) - .5) * 2.; float close = 1. - smoothstep(.25, .8, fwidth(at.x) * 176.);
      diffuseColor.rgb = c * mix(1., 1.35 * smoothstep(1., .55, max(led.x, led.y)), close);`);
  }));
  screen.position.set(-5.9 + Math.sin(0.42) * 0.105, 2.3, -8.1 + Math.cos(0.42) * 0.105); screen.rotation.y = 0.42; scene.add(screen);

  scene.add(yield* s.build(), ground(yield* crowd(people, star)), ground(yield* flags(cloth))); scene.add(new THREE.Mesh(merge(pictures), paper));
  yield;
  // --- the start gate stands over the road, wherever the road goes
  const gate = new THREE.Group(), g = new Scenery(tone, { surface: 'plaster', grounded: 0.5 }), faces: THREE.BufferGeometry[] = [];
  for (const e of [-1, 1]) {
    g.box(0.42, 0.05, 0.34, -0.6, 0, 0.025, e * 1.3);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.bar(v3(a * 0.09, 0, e * 1.3 + b * 0.07), v3(a * 0.09, 1.86, e * 1.3 + b * 0.07), 0.013, 0.7);
    for (let i = 0; i < 9; i++) { const y = i * 0.2 + 0.05, f = i % 2 ? 1 : -1; for (const b of [-1, 1]) g.bar(v3(-0.09 * f, y, e * 1.3 + b * 0.07), v3(0.09 * f, y + 0.2, e * 1.3 + b * 0.07), 0.007, 0.6, 4); for (const a of [-1, 1]) g.bar(v3(a * 0.09, y, e * 1.3 - 0.07 * f), v3(a * 0.09, y + 0.2, e * 1.3 + 0.07 * f), 0.007, 0.6, 4); }
  }
  for (const a of [-1, 1]) for (const y of [1.56, 1.86]) g.bar(v3(a * 0.09, y, -1.37), v3(a * 0.09, y, 1.37), 0.013, 0.7);
  for (let i = 0; i < 13; i++) { const z = -1.3 + i * 0.2, f = i % 2; if (i > 2 && i < 10) continue; g.bar(v3(-0.09, 1.86, z), v3(0.09, 1.86, z + 0.2), 0.007, 0.6, 4); for (const a of [-1, 1]) g.bar(v3(a * 0.09, f ? 1.56 : 1.86, z), v3(a * 0.09, f ? 1.86 : 1.56, z + 0.2), 0.007, 0.6, 4); }
  g.box(0.226, 0.35, 1.7, -0.75, 0, 1.71, 0, { r: 0.02 }); for (const a of [-1, 1]) faces.push(sign(a > 0 ? 2 : 4, 1.62, 0.3, { x: a * 0.1145, y: 1.71, ry: a * Math.PI / 2 }));   // around the bars, so that none of them crosses the letters
  g.box(0.1, 0.11, 0.86, -0.9, 0, 1.47, 0, { r: 0.02 }); for (let i = 0; i < 5; i++) for (const a of [-1, 1]) g.glow(new THREE.CircleGeometry(0.036, 18), '#ff4a30', 4, { x: a * 0.052, y: 1.47, z: (i - 2) * 0.155, ry: a * Math.PI / 2 });
  gate.add(yield* g.build(), new THREE.Mesh(merge(faces), paper)); scene.add(gate);
  yield;
  // --- kerbs grow on the inside of the bends
  const band = canvasTexture(64, 8, c => { c.fillStyle = '#f6ebe2'; c.fillRect(0, 0, 64, 8); c.fillStyle = '#b8220e'; c.fillRect(0, 0, 32, 8); }).tex; band.wrapS = THREE.RepeatWrapping; band.anisotropy = 16;
  const kerbs = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map: band, roughness: 0.5, side: THREE.DoubleSide })); kerbs.receiveShadow = true; kerbs.frustumCulled = false; scene.add(kerbs);
  const ACROSS = [[0, 0.002], [0.12, 0.017], [0.82, 0.026], [1, 0.001]];
  return {
    /** the two edges of the road, point by point. The first pair is where a lap starts. */
    follow(left: V3[], right: V3[]) {
      const n = left.length, edges: Parameters<typeof measure>[0] = [], pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (const [line, other, inner] of [[left, right, 0], [right, left, 1]] as const) {
        const out = line.map((p, i) => p.clone().sub(other[i]).setY(0).normalize()), at = (i: number) => line[(i + n) % n];
        line.forEach((p, i) => edges.push({ p, out: out[i], inner }));
        const bend = line.map((_, i) => { const a = at(i).clone().sub(at(i - 6)), b = at(i + 6).clone().sub(at(i)), l = (a.length() + b.length()) / 2; return b.normalize().sub(a.normalize()).dot(out[i]) / Math.max(l, 0.05); });   // how sharply the road turns to this side
        const wide = bend.map((_, i) => { let k = 0; for (let j = -7; j <= 7; j++) k += bend[(i + j + n) % n]; return smooth((k / 15 - 0.3) / 0.16); });
        let s = 0;
        for (let i = 0; i <= n; i++) {
          const p = at(i), o = out[i % n], w = 0.19 * wide[i % n], row = pos.length / 3; if (i) s += p.distanceTo(at(i - 1));
          ACROSS.forEach(([u, y]) => { pos.push(p.x + o.x * u * w, y * Math.min(1, w * 9), p.z + o.z * u * w); uv.push(s / 0.3, u); });
          if (i && wide[i % n] + wide[(i - 1 + n) % n] > 0.03) for (let k = 0; k < 3; k++) { const a = row - 4 + k, b = row + k; idx.push(...(inner ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1])); }
        }
      }
      kerbs.geometry.dispose(); kerbs.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)).setIndex(idx); kerbs.geometry.computeVertexNormals();
      measure(edges);
      const over = left[0].clone().sub(right[0]); gate.position.copy(left[0]).lerp(right[0], 0.5); gate.rotation.y = Math.atan2(over.x, over.z); gate.scale.z = (over.length() + 0.62) / 2.6;
    },
    update(x: number, z: number) { star.value.x = x; star.value.y = z; },
  };
}
