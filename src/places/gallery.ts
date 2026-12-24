import * as THREE from 'three';
import { clock, reduced, type Sky, type Studio, type Tone, v3 } from '../kit';
import { fruit, type FruitName } from '../fruit';
import { dice, leaf, plantInto, type Put, Scenery, unseen } from '../scenery';

/** GhostNet's home: a courtyard with arches by the water, where the fruit stands around like sculptures. */
const SKY: Sky = { top: '#ef93ad', mid: '#f8b2bd', low: '#ffd8cb', clouds: ['#f2a3b6', '#fff1ea'], amount: 0.8 };
const BACK = -4.4, POOL = -5.7;   // the front of the wall, and where the water starts

/** Terracotta tiles, and a pool that reaches the horizon. */
const TERRACE = /* glsl */`uniform float clock;
void ground(vec2 m, inout vec3 col, inout float wet, inout vec2 n) {
  vec3 base = col, pale = mix(base, vec3(1.), .5); vec2 thin = fwidth(m) + 1e-4;
  vec4 a = cloud(m, 3.1, 0.), b = cloud(m.yx, .9, .3), e = cloud(m, 17., .4);
  vec2 g = m / .7 + .5, id = floor(g), f = .35 - abs(fract(g) - .5) * .7, seam = smoothstep(thin, -thin, f - .007) * min(vec2(1.), .02 / thin); float own = hash(id);
  vec3 stone = base * (.84 + .13 * own + (a.r - .5) * .16 + (b.g - .5) * .16 + (e.r - .5) * .1); stone *= 1. - .1 * smoothstep(.05, .0, min(f.x, f.y));
  stone = mix(stone, pale * .96, max(seam.x, seam.y) * .36);
  float water = smoothstep(thin.y, -thin.y, m.y - (${POOL.toFixed(2)})), rim = smoothstep(thin.y, -thin.y, abs(m.y - (${(POOL + 0.2).toFixed(2)})) - .2);
  stone = mix(stone, pale * (.9 + .12 * b.g), rim);
  vec2 w = m * vec2(.8, 1.5), wave = slope(w + clock * vec2(.05, .13), 2.9) + slope(w.yx - clock * vec2(.09, .04), 1.3) * .6;
  vec3 sea = base * vec3(.86, .6, .76) * (.95 + .25 * wave.y) + pale * .5 * smoothstep(.35, .62, wave.x * wave.y + .18 * a.r);
  col = mix(stone, sea, water); wet = mix(.15 + .16 * (a.r - .5), 1., water); n = mix(slope(m, 1.5) * .3, wave * .55, water);
}`;
export const GALLERY: Studio = { shadow: 0.5, reach: 7.4, envI: 0.45, mirror: 0.55, softness: 0.03, key: v3(5, 7, 6), sky: SKY, ground: TERRACE, uniforms: { clock }, far: [13, 66], pool: 13 };

const WALL = { name: 'courtyard', glsl: /* glsl */`
float ripples(vec2 p) { float c = 0.; for (int i = 0; i < 3; i++) { p += .55 * sin(p.yx * 1.9 + clock * .7 + float(i) * 2.1); c += .05 / (abs(sin(p.x) + cos(p.y)) + .06); } return c; }
void paint(vec3 at, vec3 face, inout vec3 col, inout float rough) {
  col *= mix(.82, 1., smoothstep(-.1, .7, at.y)) * (1. + .035 * sin(at.x * 1.3 + at.y * .7) * sin(at.y * 1.7 - at.x * .4));
  if (face.y < -.3) col *= vec3(1.06, .93, .9);   // light that comes back up from the floor
  if (at.z < -7. || (at.z < -4.5 && abs(face.z) < .6)) col *= 1. + .5 * ripples(vec2(at.x + at.z, at.y) * 2.4) * smoothstep(3.6, .1, at.y);   // and from the water
}` };

/** A wall in the x-y plane: steps along the top as [x, height], and holes. The front is at z = 0. */
function facade(tops: [number, number][], end: number, holes: THREE.Path[], deep: number, edge = 0.02) {
  const s = new THREE.Shape(); s.moveTo(tops[0][0], -0.2); tops.forEach(([x, h], i) => { s.lineTo(x, h); s.lineTo(tops[i + 1]?.[0] ?? end, h); }); s.lineTo(end, -0.2); s.closePath(); s.holes.push(...holes);
  return new THREE.ExtrudeGeometry(s, { depth: deep - edge * 2, bevelEnabled: true, bevelThickness: edge, bevelSize: edge, bevelOffset: -edge, bevelSegments: 2, curveSegments: 26 }).translate(0, 0, edge - deep);
}
const arch = (x: number, w: number, spring: number, from = -0.1) => { const p = new THREE.Path(), r = w / 2; p.moveTo(x - r, from); p.lineTo(x + r, from); p.lineTo(x + r, spring); p.absarc(x, spring, r, 0, Math.PI, false); p.closePath(); return p; };
const round = (x: number, y: number, r: number) => { const p = new THREE.Path(); p.absarc(x, y, r, 0, Math.PI * 2, false); return p; };

export function* gallery(scene: THREE.Scene, tone: Tone) {
  const d = dice(41), w = new Scenery(tone, { rough: 0.9, grounded: 0, wide: 40, paint: WALL }), s = new Scenery(tone, { rough: 0.8, grounded: 0.35, wide: 9 });
  // --- the wall
  w.add(facade([[-8.4, 5.5], [-6.7, 4.75], [-4.7, 4.05], [-1.75, 4.7], [2.05, 4.05], [4.3, 4.75], [6.3, 5.5]], 8.4, [arch(0.15, 2.1, 2.85), arch(-2.95, 1.4, 3.05), arch(-5.35, 1.4, 3.05), arch(3.15, 1.4, 3.05), round(5.3, 3.75, 0.42)], 0.7), 0.1, { z: BACK });
  yield;
  // --- stairs up to the right, and low blocks to sit on
  for (let i = 0; i < 9; i++) w.box(0.4, 0.21 * (i + 1), 1.15, i % 2 ? 0.2 : 0.14, 4.75 + i * 0.4, 0.105 * (i + 1), BACK + 0.57, { r: 0.012 });
  w.box(1.6, 0.44, 0.52, 0.16, -4.15, 0.22, BACK + 0.27, { r: 0.02 }).box(2.6, 0.16, 0.9, 0.24, 0.15, 0.08, BACK - 0.35, { r: 0.012 });
  // side walls, for when the camera is turned
  w.add(facade([[-5.6, 5.0], [-2.4, 4.35], [2.2, 3.7], [4.6, 3.0]], 7, [arch(-0.2, 1.8, 2.3), arch(3.3, 1.2, 1.7)], 0.7), 0.02, { x: -8, z: 1.4, ry: Math.PI / 2 }).add(facade([[-7, 3.0], [-4.6, 3.7], [-2.2, 4.35], [2.4, 5.0]], 5.6, [arch(-3.3, 1.2, 1.7), arch(0.2, 1.8, 2.3)], 0.7), 0.02, { x: 8, z: 1.4, ry: -Math.PI / 2 });
  yield;
  // --- gates in the water, each smaller than the one before, like the layers of a network
  [[-9.4, 3.3, 3.5], [-12.6, 2.9, 3.15], [-16.2, 2.5, 2.8], [-20.4, 2.1, 2.45], [-25, 1.75, 2.1]].forEach(([z, wide, h], i) => w.add(facade([[-wide / 2, h]], wide / 2, [arch(0, wide * 0.56, h - wide * 0.28 - 0.42)], 0.55, 0.03), [0.3, 0.05, 0.36, 0.0, 0.3][i], { x: 0.05 - i * 0.22, z }));
  // towers beyond
  w.add(facade([[-1.5, 5.2], [-0.4, 6.3]], 1.4, [arch(-0.75, 0.62, 3.4, 2.5), round(0.6, 4.9, 0.36)], 2.2), -0.02, { x: -6.6, z: -12.5, ry: 0.3 }).add(facade([[-1.8, 3.4], [-0.6, 4.4], [0.7, 5.4]], 1.9, [arch(-1.15, 0.6, 2.2, 1.4), arch(1.3, 0.55, 4.3, 3.5)], 2.4), 0.06, { x: 6.2, z: -15.5, ry: -0.35 });
  for (let i = 0; i < 12; i++) w.box(0.34, 0.24 * (i + 1), 0.8, i % 2 ? 0.2 : 0.1, 1.6 + i * 0.34, 0.12 * (i + 1), -14.2, { r: 0 });
  yield;
  // --- palms, planted close to the wall so that their shadows fall on it
  const palm = (x: number, z: number, h: number, seed: number, lean: number) => {
    const N = 17, at = (k: number) => v3(x + lean * k * k, h * k, z + 0.1 * Math.sin(k * 3)); let last = at(0);
    for (let i = 1; i <= N; i++) { const p = at(i / N), r = 0.115 - 0.045 * (i / N), dir = p.clone().sub(last); s.add(new THREE.CylinderGeometry(r * 1.16, r * 0.92, dir.length() * 1.04, 14).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), dir.clone().normalize())), i % 2 ? -0.18 : -0.26, p.clone().lerp(last, 0.5)); last = p; }
    s.add(new THREE.SphereGeometry(0.13, 14, 10), -0.3, last); plantInto(s, 'palm', { x: last.x, y: last.y, z: last.z, s: 1.5 }, { seed, n: 15, shade: [-0.46, -0.12], rise: [-0.35, 1.15] });
    s.tube(0.5, 0.5, 0.1, 0.3, x, 0.05, z, { n: 36 }).tube(0.42, 0.42, 0.02, -0.35, x, 0.105, z, { n: 30 });
  };
  palm(-4.35, BACK + 0.75, 3.75, 3, -0.35); yield; palm(4.35, BACK + 0.7, 3.35, 8, 0.4); yield;
  // more palms stand behind the visitor. Only their shadows are seen
  const others = new Scenery(tone, { grounded: 0, wide: 40 });
  plantInto(others, 'palm', { x: 3.0, y: 5.4, z: BACK + 1.4, s: 2 }, { seed: 21, n: 13, rise: [-0.45, 0.9] }); plantInto(others, 'palm', { x: -0.6, y: 5.0, z: BACK + 1.2, s: 1.6 }, { seed: 33, n: 11, rise: [-0.5, 0.7] }); yield;
  const shade = yield* others.build(); shade.children.forEach(o => { (o as THREE.Mesh).material = unseen; o.receiveShadow = false; }); scene.add(shade); yield;
  // --- pots with plants
  const pot = (x: number, z: number, r: number, kind: 'bush' | 'grass', k: number, seed: number, t: number) => { s.tube(r, r * 0.7, r * 1.5, t, x, r * 0.75, z, { n: 36 }).add(new THREE.TorusGeometry(r, r * 0.09, 8, 36).rotateX(Math.PI / 2), t, { x, y: r * 1.5, z }).tube(r * 0.93, r * 0.93, 0.02, -0.7, x, r * 1.44, z, { n: 28 }); plantInto(s, kind, { x, y: r * 1.4, z, s: k }, { seed, n: kind === 'grass' ? 30 : 24, shade: [-0.5, -0.08] }); };
  pot(-1.72, BACK + 0.55, 0.3, 'grass', 1.0, 4, 0.55); pot(1.98, BACK + 0.5, 0.26, 'bush', 1.05, 6, 0.1); pot(-6.6, -1.4, 0.4, 'bush', 1.6, 9, 0.45); pot(6.9, -1.6, 0.4, 'grass', 1.5, 12, 0.5); pot(7, 3.6, 0.36, 'bush', 1.4, 15, 0.2);
  for (const [x, z, r, t] of [[1.42, BACK + 1.25, 0.24, 0.7], [1.86, BACK + 1.42, 0.13, 0.25], [-6.9, 0.4, 0.42, 0.6]]) s.add(new THREE.SphereGeometry(r, 36, 24), t, { x, y: r, z });
  yield;
  // --- plinths
  const plinth = (x: number, y: number, z: number, h: number, r: number, t: number) => { s.box(r * 2, h - 0.08, r * 2, t, x, y + h / 2 - 0.02, z, { r: 0.012 }).box(r * 2.2, 0.06, r * 2.2, t + 0.15, x, y + 0.03, z, { r: 0.01 }).box(r * 2.16, 0.055, r * 2.16, t + 0.2, x, y + h - 0.0275, z, { r: 0.01 }); };
  // the one in the middle is fluted
  const F = 20, ring: THREE.Vector2[] = []; for (let i = 0; i < F * 6; i++) { const a = i / (F * 6) * Math.PI * 2, r = 0.37 - 0.022 * Math.abs(Math.sin(a * F / 2)) ** 0.6; ring.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)); }
  s.add(new THREE.ExtrudeGeometry(new THREE.Shape(ring), { depth: 0.86, bevelEnabled: false }).rotateX(-Math.PI / 2), 0.42, { x: 0.15, y: 0.06, z: BACK + 1.05 }).tube(0.45, 0.47, 0.07, 0.5, 0.15, 0.035, BACK + 1.05, { n: 48 }).tube(0.45, 0.42, 0.07, 0.6, 0.15, 0.95, BACK + 1.05, { n: 48 });
  plinth(-2.95, 0, BACK - 0.35, 0.95, 0.36, 0.45); plinth(3.15, 0, BACK - 0.35, 0.95, 0.36, 0.3); plinth(-6.4, 0, -3.1, 0.7, 0.4, 0.4);
  for (let i = 0; i < 9; i++) s.add(leaf(d(0.2, 0.32), 0.025, 1), d(-0.45, -0.2), { x: d(-5.6, -3.2), y: 0.02, z: d(-3.6, -2.2), ry: d(0, 6), rx: 0.05 });   // a few leaves on the floor
  scene.add(yield* w.build(), yield* s.build());
  yield;
  // --- fruit. The first place is the plinth in the middle, for the one that is being looked at
  const PLACES: Required<Pick<Put, 'x' | 'y' | 'z' | 'ry'>>[] = [{ x: 0.15, y: 0.985, z: BACK + 1.05, ry: 0 }, { x: -2.95, y: 0.95, z: BACK - 0.35, ry: 0.35 }, { x: 3.15, y: 0.95, z: BACK - 0.35, ry: -0.4 }, { x: -3.3, y: 4.05, z: BACK - 0.35, ry: 0.25 }, { x: 6.05, y: 0.84, z: BACK + 0.57, ry: -0.5 }];
  const all = yield* fruit(), names: FruitName[] = ['watermelon', 'apple', 'kiwi', 'orange', 'banana'];
  const stand = names.map((name, i) => { const o = all[name]; scene.add(o); return { name, o, at: i, to: i, k: 1 }; });
  const place = (f: (typeof stand)[number]) => { const p = PLACES[f.at]; f.o.position.set(p.x, p.y, p.z); f.o.rotation.y = p.ry; }; stand.forEach(place);
  return {
    /** Put this fruit on the plinth in the middle. The one that was there takes its place. */
    show(name: string) { const f = stand.find(f => f.name === name), old = stand.find(f => f.to === 0); if (f && old && f !== old) [f.to, old.to] = [old.to, f.to]; },
    update(t: number, dt: number) {
      for (const f of stand) {
        if (f.at !== f.to) { f.k = reduced ? 0 : f.k - dt * 5.5; if (f.k <= 0) { f.k = 0; f.at = f.to; place(f); } } else f.k = reduced ? 1 : Math.min(1, f.k + dt * 2.6);
        const u = f.k - 1; f.o.scale.setScalar(Math.max(1 + 2.4 * u ** 3 + 1.4 * u ** 2, 1e-4) * (f.at ? 0.9 : 1.05));   // a little too big, then settles
        if (f.at === 0) f.o.rotation.y = reduced ? 0.35 : t * 0.4;
      }
    },
  };
}
