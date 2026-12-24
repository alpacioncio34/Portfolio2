import * as THREE from 'three';
import { ground, lamp, lerp, reduced, scenic, type Sky, type Studio, type Tone, v3 } from '../kit';
import { dice, fir, foliage, glints, grass, hills, noise2, pool, scatter, Scenery } from '../scenery';

/** The drone's home: a small airfield at blue hour. */
const SKY: Sky = { top: '#1138ad', mid: '#1b4fd1', low: '#5b8cf0', clouds: ['#2c5fdb', '#a4c1ff'], amount: 0.8 };
const EDGE = 7.3;   // radius of the concrete
const WARM = '#ffc27a';

/** Poured concrete slabs with a landing mark, worn paint and a few puddles; wild grass around it. */
const APRON = /* glsl */`void ground(vec2 m, inout vec3 col, inout float wet, inout vec2 n) {
  float r = length(m), fine = near(m, .05), mid = near(m, .3); vec3 base = col;
  vec4 a = cloud(m, 3.3, 0.), b = cloud(m.yx, .83, .3), d = cloud(m, 19., .21);
  vec2 g = m / 2.1 + vec2(.5, .17), id = floor(g), f = abs(fract(g) - .5) * 2.1; float joint = 1.05 - max(f.x, f.y);
  vec3 stone = base * (.8 + .13 * hash(id) + (a.r - .5) * .26 + (b.g - .5) * .3 * mix(.4, 1., fine) - a.b * .1 * mid);
  stone *= 1. - .1 * smoothstep(.16, .0, joint);                          // dirt collects at the joints
  stone = mix(stone, base * .34, edge(joint - .011) * mix(.35, 1., mid));
  // landing mark
  vec2 p = m - vec2(0., -.3); float q = length(p), H = min(slab(vec2(abs(p.x) - .36, p.y), vec2(.075, .56)), slab(p, vec2(.36, .07)));
  float mark = max(edge(abs(q - 1.3) - .07), edge(H)); mark = max(mark, edge(abs(q - 1.52) - .012));
  mark = max(mark, edge(abs(r - EDGE + .55) - .04));
  float beat = abs(fract(atan(m.x, m.y) / 6.28319 * 40.) - .5); mark = max(mark, edge(abs(r - EDGE + .28) - .07) * step(beat, .25));
  float worn = smoothstep(.2, .46, b.r * .55 + a.g * .3 + b.g * .3);
  stone = mix(stone, mix(base, vec3(1.), .62) * (.8 + .25 * b.g), mark * mix(.45, .95, worn));
  // water stays in the hollows
  float water = smoothstep(.555, .62, d.r * .62 + a.r * .42 + (b.r - .5) * .06), damp = smoothstep(.47, .6, d.r * .62 + a.r * .42);
  stone *= mix(1., .74, damp); stone *= mix(1., .82, water);
  float lawn = 1. - edge(r - EDGE), turf = .5 * cloud(m, 1.3, 0.).g + .5 * cloud(m, 5., 0.).r;
  col = mix(stone, base * mix(.2, .62, turf), lawn);
  wet = mix(mix(.3, .55, damp), 1., water) * (1. - lawn);
  n = slope(m, 1.4) * (1. - water) * .45;
}`.replace(/EDGE/g, EDGE.toFixed(2));

export const AIRFIELD: Studio = { shadow: 0.5, reach: 7.5, mirror: 0.85, softness: 0.1, sky: SKY, ground: APRON, far: [17, 74], pool: 13 };

export function* airfield(scene: THREE.Scene, tone: Tone) {
  const d = dice(3), land = yield* hills(tone, { from: 15, to: 78, high: 7.2, seed: 2.3, shade: [-0.6, -0.12] });
  scene.add(ground(land.mesh));
  yield;
  // --- woods on the slopes, thick in some places and open in others
  const trees: Parameters<typeof scatter>[2] = [];
  for (let i = 0; i < 5200 && trees.length < 1500; i++) {
    const a = d(0, 6.283), r = 14.5 + d() ** 1.5 * 40, x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (noise2(x * 0.13 + 4, z * 0.13) < 0.5 - (r > 26 ? 0.08 : 0)) continue;
    trees.push({ p: { x, y: land.height(x, z) - 0.08, z, ry: d(0, 6), s: [d(0.9, 1.6), d(1.1, 2.3), d(0.9, 1.6)] }, c: tone(d(-0.72, -0.42)) });
  }
  scene.add(ground(yield* scatter(fir(2), foliage(), trees)));   // too far away to be seen in the wet concrete
  yield;
  // --- grass that has found its way to the concrete
  scene.add(yield* grass(tone, 11000, () => { const a = d(0, 6.283), r = EDGE + 0.04 + d() ** 1.7 * 6.5; return [Math.sin(a) * r, Math.cos(a) * r]; }, { high: 0.24, shade: [-0.62, 0.02] }));

  const s = new Scenery(tone, { surface: 'plaster', grounded: 0.9 });
  yield;
  // --- control cabin: corrugated box with a lit window, steps, cooling unit and antennas
  s.at({ x: -5.3, z: -9.9, ry: 0.42 }, () => {
    s.box(3.7, 0.16, 2.3, -0.55, 0, 0.08).box(3.4, 1.8, 2, 0.16, 0, 1.08).box(3.52, 0.1, 2.12, -0.3, 0, 2.02).box(3.52, 0.07, 2.12, -0.35, 0, 0.21);
    for (let i = 0; i < 34; i++) { const x = -1.62 + i * 0.098; if (x > -0.98 && x < 0.5) continue; if (x > 0.72 && x < 1.44) continue; s.box(0.05, 1.68, 0.05, 0.08, x, 1.08, 1.0); }
    for (let i = 0; i < 15; i++) s.box(1.46, 0.045, 0.05, 0.08, -0.25, 1.62 + (i > 3 ? -1.28 : 0) + (i > 3 ? i - 4 : i) * 0.09, 1.0);
    for (const e of [-1, 1]) for (let i = 0; i < 19; i++) s.box(0.05, 1.68, 0.05, 0.02, e * 1.7, 1.08, -0.9 + i * 0.1);
    s.box(1.62, 0.7, 0.07, -0.45, -0.25, 1.25, 1.02).glow(new THREE.PlaneGeometry(1.46, 0.55), WARM, 2.1, { x: -0.25, y: 1.25, z: 1.062 });
    for (const x of [-0.62, 0.12]) s.box(0.035, 0.58, 0.05, -0.45, x, 1.25, 1.07);
    s.box(1.75, 0.04, 0.16, -0.4, -0.25, 0.88, 1.08);
    for (const [x, h] of [[-0.8, 0.13], [-0.45, 0.2], [0.3, 0.1]]) s.box(0.17, h, 0.03, -0.7, x, 0.98 + h / 2, 1.075);   // things on the window sill
    s.box(0.74, 1.5, 0.08, -0.4, 1.08, 1.0, 1.0).box(0.62, 1.38, 0.06, -0.12, 1.08, 1.0, 1.03).tube(0.022, 0.022, 0.12, 0.6, 1.3, 0.98, 1.09).glow(new THREE.CircleGeometry(0.13, 24), WARM, 1.9, { x: 1.08, y: 1.4, z: 1.066 });
    for (let i = 0; i < 3; i++) s.box(0.95, 0.09, 0.28, -0.2 - i * 0.05, 1.08, 0.05 + (2 - i) * 0.09, 1.28 + i * 0.27);
    for (const x of [0.62, 1.54]) s.bar(v3(x, 0.1, 1.95), v3(x, 0.95, 1.95), 0.018, 0.45).bar(v3(x, 0.95, 1.95), v3(x, 1.15, 1.12), 0.018, 0.45);
    s.box(0.34, 0.07, 0.2, -0.4, 1.08, 1.9, 1.1).glow(new THREE.SphereGeometry(0.05, 12, 8), '#ffe2b0', 4, { x: 1.08, y: 1.85, z: 1.13 });
    // roof
    s.box(0.95, 0.42, 0.75, 0.3, -0.95, 2.28, -0.2).tube(0.25, 0.25, 0.06, -0.35, -0.95, 2.51, -0.2, { n: 28 }); for (let i = 0; i < 6; i++) s.box(0.8, 0.025, 0.02, -0.3, -0.95, 2.14 + i * 0.05, 0.18);
    s.at({ x: 0.55, y: 2.07, z: -0.35, ry: -0.5 }, () => {
      s.tube(0.035, 0.05, 0.42, 0.3, 0, 0.21, 0);
      const dish = new THREE.SphereGeometry(0.46, 32, 10, 0, Math.PI * 2, 0, 0.95); dish.translate(0, -0.46, 0).scale(1, -1, 1); const p = dish.index!; for (let i = 0; i < p.count; i += 3) { const k = p.getX(i); p.setX(i, p.getX(i + 1)); p.setX(i + 1, k); }
      s.add(dish.clone(), 0.62, { y: 0.55, rx: 0.95 }).add(new THREE.SphereGeometry(0.465, 32, 10, 0, Math.PI * 2, 0, 0.95).translate(0, -0.465, 0).rotateX(Math.PI), 0.2, { y: 0.55, rx: 0.95 }).bar(v3(0, 0.55, 0), v3(0, 0.85, 0.42), 0.012, 0.5);
    });
    for (const [x, h] of [[1.35, 1.7], [1.5, 1.15]]) s.tube(0.008, 0.016, h, 0.4, x, 2.05 + h / 2, -0.7);
    for (const [x, z, k, h] of [[-2.25, 0.5, 0.42, 0.42], [-2.2, 0.5, 0.36, 1.13], [-2.75, 0.2, 0.5, 0.25]]) s.box(k * 1.4, h > 1 ? 0.36 : h * 2, k * 1.2, h > 1 ? 0.2 : -0.1, x, h > 1 ? 1.03 : h, z, { ry: x * 3 });
  });
  yield;
  // --- hangar: ribbed arch, sliding doors half open, light on the concrete
  s.at({ x: 6.1, z: -11.2, ry: -0.42 }, () => {
    const R = 2.7, L = 5.4, roof = new THREE.CylinderGeometry(R, R, L, 40, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2);
    s.add(roof, 0.02, { z: -L / 2 });
    for (let i = 0; i < 19; i++) s.add(new THREE.TorusGeometry(R + 0.01, 0.045, 5, 36, Math.PI), i % 6 ? 0.1 : -0.25, { z: -i * 0.3 });
    const wall = new THREE.Shape(); wall.absarc(0, 0, R, 0, Math.PI, false); const door = new THREE.Path(); door.moveTo(-1.5, 0); door.lineTo(1.5, 0); door.lineTo(1.5, 1.7); door.lineTo(-1.5, 1.7); wall.holes.push(door);
    s.add(new THREE.ExtrudeGeometry(wall, { depth: 0.12, bevelEnabled: false, curveSegments: 40 }), 0.12, { z: -0.06 });
    s.add(new THREE.TorusGeometry(R, 0.08, 8, 48, Math.PI), 0.42, { z: 0.06 }).box(4.7, 0.1, 0.16, -0.35, 0, 1.76, 0.12);
    for (const [x, t] of [[-1.62, 0.3], [1.95, 0.3]]) { s.box(1.5, 1.68, 0.07, t, x, 0.86, 0.13); for (let i = 0; i < 9; i++) s.box(0.03, 1.6, 0.03, 0.08, x - 0.66 + i * 0.165, 0.86, 0.175); s.box(1.5, 0.05, 0.03, 0.05, x, 0.86, 0.18); }
    for (let i = 0; i < 5; i++) s.box(0.62, 0.025, 0.03, -0.3, 0, 2.0 + i * 0.08, 0.08);
    // inside
    s.glow(new THREE.PlaneGeometry(4.6, 1.72), '#e08a4a', 0.62, { y: 0.86, z: -3.4 }).box(5, 0.02, 3.5, -0.2, 0, 0.012, -1.7);
    for (const x of [-0.7, 0.55]) s.glow(new THREE.BoxGeometry(0.09, 0.05, 1.8), '#ffdca8', 3.6, { x, y: 1.68, z: -1.3 });
    s.box(1.3, 0.06, 0.6, 0.1, 0.35, 0.62, -2.1).box(0.06, 0.6, 0.5, -0.3, -0.24, 0.31, -2.1).box(0.06, 0.6, 0.5, -0.3, 0.94, 0.31, -2.1).box(0.4, 0.28, 0.3, -0.4, 0.1, 0.79, -2.1).box(0.22, 0.4, 0.24, 0.3, 0.7, 0.85, -2.1).box(0.7, 1.3, 0.4, -0.5, -0.95, 0.65, -2.8);
    // a small drone waits its turn
    s.at({ x: -0.55, y: 0.34, z: -0.75, ry: 0.5, s: 0.55 }, () => { s.add(new THREE.SphereGeometry(0.42, 24, 14), 0.55, { s: [1, 0.55, 1.1] }); for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) s.bar(v3(0, 0, 0), v3(x * 0.75, 0.08, z * 0.7), 0.035, -0.5).tube(0.09, 0.09, 0.14, 0.4, x * 0.75, 0.13, z * 0.7).tube(0.42, 0.42, 0.008, 0.2, x * 0.75, 0.22, z * 0.7, { n: 24 }).bar(v3(x * 0.2, -0.1, z * 0.2), v3(x * 0.32, -0.5, z * 0.32), 0.025, -0.4); });
    s.tube(0.05, 0.05, 0.12, 0.3, 0, 2.35, 0.16, { rx: Math.PI / 2 }).glow(new THREE.SphereGeometry(0.075, 14, 10), '#ffe2b0', 4.2, { y: 2.33, z: 0.24 });
    for (const [x, z, t] of [[-2.6, 0.75, -0.1], [-2.95, 0.5, 0.15], [-2.72, 0.35, -0.3]]) { s.tube(0.17, 0.17, 0.5, t, x, 0.25, z, { n: 20 }); for (const y of [0.09, 0.25, 0.41]) s.add(new THREE.TorusGeometry(0.172, 0.012, 5, 20).rotateX(Math.PI / 2), t - 0.15, { x, y, z }); }
  });
  yield;
  // --- radio mast: three legs, cross bracing, dishes and guy wires
  s.at({ x: 0.9, z: -15.5 }, () => {
    const H = 10.5, leg = (i: number, y: number) => { const r = lerp(0.42, 0.13, y / H), a = i / 3 * Math.PI * 2 + 0.4; return v3(Math.sin(a) * r, y, Math.cos(a) * r); };
    s.box(1.5, 0.3, 1.5, -0.2, 0, 0.15);
    for (let i = 0; i < 3; i++) { s.bar(leg(i, 0), leg(i, H), 0.032, 0.2); for (let k = 0; k < 15; k++) { const y = k * 0.7, y1 = y + 0.7; s.bar(leg(i, y), leg((i + 1) % 3, y1), 0.013, 0.1, 4).bar(leg(i, y1), leg((i + 1) % 3, y1), 0.013, 0.1, 4); } s.bar(leg(i, H * 0.8), v3(Math.sin(i * 2.094 + 0.4) * 5, 0, Math.cos(i * 2.094 + 0.4) * 5), 0.009, 0, 4); }
    for (const [y, a, r] of [[8.4, 0.3, 0.42], [7.5, -0.7, 0.32], [9.3, 0.9, 0.24]]) s.at({ y, ry: a }, () => s.tube(r, r * 0.92, 0.16, 0.5, 0, 0, 0.42, { rx: Math.PI / 2, n: 28 }).bar(v3(0, 0, 0), v3(0, 0, 0.4), 0.03, 0));
    s.tube(0.012, 0.02, 1.6, 0.3, 0, H + 0.7, 0);
  });
  yield;
  // --- fence, lamps along the edge, crates and a ladder by the pad
  const F = 13.4, P = 74;
  for (let i = 0; i < P; i++) { const a = i / P * Math.PI * 2; s.tube(0.022, 0.026, 1, -0.35, Math.sin(a) * F, 0.5, Math.cos(a) * F, { n: 5 }); }
  for (const y of [0.32, 0.62, 0.92]) s.add(new THREE.TorusGeometry(F, 0.007, 3, 150).rotateX(Math.PI / 2), -0.25, { y });
  for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2 + 0.05, x = Math.sin(a) * (EDGE - 0.28), z = Math.cos(a) * (EDGE - 0.28); s.tube(0.07, 0.085, 0.06, -0.5, x, 0.03, z).glow(new THREE.SphereGeometry(0.045, 12, 8), i % 7 ? '#bcd2ff' : WARM, 3.2, { x, y: 0.075, z }); }
  s.at({ x: -5.1, z: -3.9, ry: 0.7 }, () => { s.box(0.95, 0.42, 0.6, -0.3, 0, 0.21, 0).box(0.97, 0.05, 0.62, 0.15, 0, 0.43, 0).box(0.7, 0.34, 0.5, -0.05, 0.05, 0.63, 0).box(0.72, 0.045, 0.52, 0.3, 0.05, 0.81, 0); for (const x of [-0.3, 0.3]) s.box(0.09, 0.07, 0.03, 0.7, x, 0.4, 0.31).box(0.07, 0.06, 0.03, 0.7, x * 0.7 + 0.05, 0.78, 0.26); s.box(0.55, 0.3, 0.45, 0.05, 1.05, 0.15, 0.25, { ry: 0.4 }); });
  s.at({ x: 5.35, z: -4.3, ry: -0.6 }, () => { s.box(0.62, 0.5, 0.9, 0.05, 0, 0.37, 0).box(0.66, 0.06, 0.94, -0.4, 0, 0.1, 0).box(0.5, 0.22, 0.03, -0.55, 0, 0.42, 0.455).tube(0.045, 0.045, 0.3, -0.45, 0.18, 0.72, -0.25); for (const z of [-0.3, 0.3]) for (const x of [-0.33, 0.33]) s.tube(0.12, 0.12, 0.07, -0.8, x, 0.12, z, { rz: Math.PI / 2, n: 20 }); s.bar(v3(0, 0.12, 0.45), v3(0, 0.3, 1.15), 0.02, 0.3).bar(v3(-0.13, 0.3, 1.15), v3(0.13, 0.3, 1.15), 0.02, 0.3).glow(new THREE.SphereGeometry(0.025, 10, 8), '#6dffa8', 3, { x: 0.15, y: 0.48, z: 0.475 }); });
  s.add(new THREE.TorusGeometry(EDGE + 0.05, 0.05, 6, 160).rotateX(Math.PI / 2).scale(1, 0.8, 1), 0.1);
  scene.add(yield* s.build());
  yield;
  // --- light that falls out of doors and windows
  scene.add(pool(WARM, 5.5, 4.4, { x: 5.4, y: 0.012, z: -9.3, ry: -0.42 }, 0.8), pool(WARM, 4.2, 2.6, { x: -4.7, y: 0.012, z: -8.1, ry: 0.42 }, 0.5));
  yield;
  // --- a village in the distance
  const far: Parameters<typeof glints>[0] = [], lights = ['#ffcf94', '#ffb469', '#fff0d8', '#ffd9a3'];
  for (let i = 0; i < 70; i++) { const c = i % 3, a = [2.75, 3.45, 3.95][c] + d(-0.13, 0.13) + d(-0.1, 0.1), r = 36 + c * 6 + d(-4, 5), x = Math.sin(a) * r, z = Math.cos(a) * r; far.push({ at: v3(x, land.height(x, z) + d(0.1, 0.4), z), r: d(0.0014, 0.0034), c: lights[i % 4] }); }
  for (let i = 0; i < 30; i++) { const a = d(0, 6.283), r = d(28, 55), x = Math.sin(a) * r, z = Math.cos(a) * r; far.push({ at: v3(x, land.height(x, z) + 0.2, z), r: d(0.0014, 0.003), c: lights[i % 4] }); }
  scene.add(glints(far, 0.75));
  yield;
  // --- windsock: the wind you see in the grass fills it
  const sock = new THREE.CylinderGeometry(0.17, 0.1, 1.35, 28, 30, true).rotateZ(Math.PI / 2).translate(0.675, 0, 0), sp = sock.attributes.position, sc: number[] = [], white = new THREE.Color('#fff4e4'), orange = new THREE.Color('#ff8a1f');
  for (let i = 0; i < sp.count; i++) (Math.floor(sp.getX(i) / 0.2701) % 2 ? white : orange).toArray(sc, i * 3);
  sock.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  const cloth = new THREE.Mesh(sock, scenic(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), 'sock', m => {
    m.vertexShader = m.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float k = position.x / 1.35; transformed.y += -k * k * .34 + sin(clock * 6.5 - k * 6.) * .05 * k; transformed.z += sin(clock * 4.7 - k * 4.4) * .09 * k;`);
  }));
  const pole = new Scenery(tone, { grounded: 0.4 }); pole.tube(0.2, 0.24, 0.12, -0.2, 0, 0.06, 0).tube(0.028, 0.045, 3.1, 0.5, 0, 1.6, 0).add(new THREE.TorusGeometry(0.175, 0.012, 6, 28).rotateY(Math.PI / 2), 0.4, { x: 0.1, y: 3.02 }).bar(v3(0, 3.02, 0), v3(0.1, 3.18, 0), 0.01, 0.4).bar(v3(0, 3.02, 0), v3(0.1, 2.86, 0), 0.01, 0.4).glow(new THREE.SphereGeometry(0.045, 12, 8), '#ff4a3a', 3.5, { y: 3.2 });
  const mast = new THREE.Group(); mast.position.set(3.7, 0, -6); cloth.position.set(0.1, 3.02, 0); cloth.castShadow = true;
  const turning = new THREE.Group(); turning.add(cloth); mast.add(yield* pole.build(), turning); scene.add(mast);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), scenic(lamp('#ff3a2c', 5))); beacon.position.set(0.9, 12.1, -15.5); scene.add(beacon);
  const red = (beacon.material as THREE.MeshBasicMaterial).color.clone();
  return {
    update(t: number) {
      turning.rotation.y = 0.25 + (reduced ? 0 : Math.sin(t * 0.37) * 0.3 + Math.sin(t * 0.9) * 0.08);
      (beacon.material as THREE.MeshBasicMaterial).color.copy(red).multiplyScalar(reduced ? 1 : 0.12 + 0.88 * Math.max(0, Math.sin(t * 2.2)) ** 3);
    },
  };
}
