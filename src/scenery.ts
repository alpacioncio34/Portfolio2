import * as THREE from 'three';
import { box, clamp, cyl, lamp, lerp, mat, scenic, skin, smooth, still, type Steps, type Tone, v3, type V3 } from './kit';
import { merge, moved, project } from './shapes';
import { dress, type SurfaceName } from './surfaces';

/** Repeatable chance: the same place looks the same on every visit. */
export function dice(seed: number) {
  let s = seed * 7919 + 17;
  return (a = 0, b = 1) => { s = (Math.imul(s, 48271) >>> 0) % 2147483647; return a + (s / 2147483647) * (b - a); };
}
const cell = (x: number, y: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise in the plane, 0..1 */
export function noise2(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j);
  return lerp(lerp(cell(i, j), cell(i + 1, j), u), lerp(cell(i, j + 1), cell(i + 1, j + 1), u), v);
}
export const fbm2 = (x: number, y: number, n = 4) => { let s = 0, a = 0.5; for (let i = 0; i < n; i++) { s += a * noise2(x, y); x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; a *= 0.5; } return s / (1 - 0.5 ** n); };

export interface Put { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; s?: number | [number, number, number] }
const matrix = (p: Put) => new THREE.Matrix4().compose(v3(p.x, p.y, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx, p.ry, p.rz, 'YXZ')), typeof p.s === 'object' ? v3(...p.s) : v3(p.s ?? 1, p.s ?? 1, p.s ?? 1));

/** Sort things into squares of the plane. What the camera does not see is then left out square by square. */
function squares<T>(list: T[], at: (o: T) => [number, number], wide: number) {
  const m = new Map<string, T[]>();
  for (const o of list) { const [x, z] = at(o), id = `${Math.floor(x / wide)} ${Math.floor(z / wide)}`; m.get(id)?.push(o) ?? m.set(id, [o]); }
  return [...m.values()];
}

/**
 * Collects still scenery and turns it into one mesh, whatever it is made of. Every part has its own shade of the
 * set's colour, and gets darker towards the ground, where less light arrives.
 */
export class Scenery {
  private parts: THREE.BufferGeometry[] = []; private stack = [new THREE.Matrix4()];
  /** lamps are collected apart, because they are not lit but give light */
  private lights = new Map<string, THREE.BufferGeometry[]>(); private sheets: THREE.BufferGeometry[] = [];
  constructor(private tone: Tone, private o: { surface?: SurfaceName; rough?: number; metal?: number; grounded?: number; /** size of the pieces it is drawn in */ wide?: number;
    /** GLSL that paints on it: `void paint(vec3 at, vec3 face, inout vec3 col, inout float rough)`, with the place in metres and the way it faces */ paint?: { name: string; glsl: string };
    /** what is on the printed sheets */ prints?: THREE.Material } = {}) {}
  /** Everything placed inside `fn` moves together. */
  at(p: Put, fn: () => void) { this.stack.push(this.stack[this.stack.length - 1].clone().multiply(matrix(p))); fn(); this.stack.pop(); return this; }
  bring(geo: THREE.BufferGeometry, p: Put) { return moved(geo, this.stack[this.stack.length - 1].clone().multiply(matrix(p)), ['position', 'normal']); }
  /** tone: -1 almost black, 0 the colour of the set, 1 almost white. Or a colour of its own. */
  add(geo: THREE.BufferGeometry, tone: number | string, p: Put = {}) {
    const g = project(this.bring(geo, p), v3(1, 1, 1)), n = g.attributes.position.count, y = g.attributes.position, c = typeof tone === 'number' ? this.tone(tone) : new THREE.Color(tone), col = new Float32Array(n * 3), foot = this.o.grounded ?? 0.5;
    for (let i = 0; i < n; i++) { const k = foot ? lerp(0.6, 1, smooth(y.getY(i) / foot)) : 1; col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
    return this;
  }
  /** `r: 0` gives sharp edges and the fewest triangles. */
  box(w: number, h: number, d: number, tone: number | string, x = 0, y = 0, z = 0, o: Put & { r?: number } = {}) { return this.add(o.r === 0 ? new THREE.BoxGeometry(w, h, d) : box(w, h, d, o.r ?? Math.min(0.03, Math.min(w, h, d) * 0.3), 1), tone, { x, y, z, ...o }); }
  tube(r1: number, r2: number, h: number, tone: number | string, x = 0, y = 0, z = 0, o: Put & { n?: number } = {}) { return this.add(cyl(r1, r2, h, o.n ?? 16), tone, { x, y, z, ...o }); }
  /** a straight bar between two points */
  bar(a: V3, b: V3, r: number, tone: number | string, n = 6) {
    const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), b.clone().sub(a).normalize());
    return this.add(cyl(r, r, a.distanceTo(b), n).applyQuaternion(q), tone, a.clone().lerp(b, 0.5));
  }
  /** something that shines: a window, a bulb */
  glow(geo: THREE.BufferGeometry, color: string, power: number, p: Put = {}) { const id = `${color} ${power}`; this.lights.set(id, [...(this.lights.get(id) ?? []), this.bring(geo, p)]); return this; }
  /** A flat sheet with a part of the picture `prints` on it: left, bottom, right and top, 0..1. */
  print(w: number, h: number, [l, b, r, t]: [number, number, number, number], p: Put = {}, geo: THREE.BufferGeometry = new THREE.PlaneGeometry(w, h)) {
    const g = moved(geo, this.stack[this.stack.length - 1].clone().multiply(matrix(p))), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, lerp(l, r, uv.getX(i)), lerp(b, t, uv.getY(i)));
    this.sheets.push(g); return this;
  }
  *build(shadow = true): Steps<THREE.Group> {
    const g = new THREE.Group();
    if (this.parts.length) {
      const { paint } = this.o, m = scenic(skin(mat('#ffffff', { vertexColors: true, roughness: this.o.rough ?? 0.8, metalness: this.o.metal ?? 0 }), this.o.surface ?? 'plaster'), paint?.name, paint && (s => {
        s.vertexShader = `varying vec3 vAt, vFace;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vAt = position; vFace = normal;');
        s.fragmentShader = s.fragmentShader.replace('clock;\n', `clock; varying vec3 vAt, vFace;\n${paint.glsl}\n`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n paint(vAt, vFace, diffuseColor.rgb, roughnessFactor);');
      }));
      m.userData.surface = this.o.surface ?? 'plaster'; dress(m);
      const middle = (p: THREE.BufferGeometry): [number, number] => { p.computeBoundingBox(); const b = p.boundingBox!; return [(b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2]; };
      for (const some of squares(this.parts, middle, this.o.wide ?? 6)) { const o = new THREE.Mesh(merge(some), m); o.castShadow = shadow; o.receiveShadow = true; g.add(still(o)); yield; }
    }
    for (const [id, geos] of this.lights) { const [c, p] = id.split(' '); g.add(still(new THREE.Mesh(merge(geos), scenic(lamp(c, +p))))); }
    if (this.sheets.length) { const o = new THREE.Mesh(merge(this.sheets), this.o.prints); o.receiveShadow = true; g.add(still(o)); }
    this.parts = []; this.sheets = []; this.lights.clear();
    return g;
  }
}

/** Not drawn, but it casts a shadow: for things outside the picture, and as a simple stand-in for something detailed. */
export const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

/** Many copies of one shape, each with its own place and shade, drawn in squares of `wide` metres. */
export function* scatter(geo: THREE.BufferGeometry, m: THREE.Material, list: { p: Put; c?: THREE.Color }[], shadow = false, wide = 9): Steps<THREE.Group> {
  const g = new THREE.Group();
  for (const some of squares(list, l => [l.p.x ?? 0, l.p.z ?? 0], wide)) {
    const o = new THREE.InstancedMesh(geo, m, some.length);
    some.forEach(({ p, c }, i) => { o.setMatrixAt(i, matrix(p)); if (c) o.setColorAt(i, c); });
    o.castShadow = shadow; o.receiveShadow = true;
    o.computeBoundingSphere(); o.boundingSphere!.radius += 0.4;   // some of them move a little
    g.add(still(o)); yield;
  }
  return g;
}

export interface Land { mesh: THREE.Mesh; height: (x: number, z: number) => number }
/** Hills all around the set, in layers: low and dark nearby, high and pale far away. */
export function* hills(tone: Tone, o: { from: number; to: number; high: number; seed?: number; shade?: [number, number]; flat?: number }): Steps<Land> {
  const A = 300, R = 46, s = o.seed ?? 1, pos: number[] = [], col: number[] = [], idx: number[] = [], [dark, pale] = o.shade ?? [-0.45, 0];
  const height = (x: number, z: number) => {
    const r = Math.hypot(x, z), k = clamp((r - o.from) / (o.to - o.from), 0, 1); if (k <= 0) return 0;
    const ridge = 1 - Math.abs(fbm2(x * 0.045 + s * 9, z * 0.045 + 3, 5) * 2 - 1), roll = fbm2(x * 0.11 + s * 4, z * 0.11, 4);
    return smooth(k * 4) * o.high * (roll * (o.flat ?? 0.3) + ridge ** 2.2 * (0.18 + k * 1.05));
  };
  for (let j = 0; j <= R; j++, yield) for (let i = 0; i <= A; i++) {
    const r = o.from * (o.to / o.from) ** (j / R), a = i / A * Math.PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r, y = height(x, z);
    const c = tone(lerp(dark, pale, j / R) + (fbm2(x * 0.6, z * 0.6, 3) - 0.5) * 0.3 - (y < 0.4 ? 0.06 : 0));
    pos.push(x, y - 0.03, z); col.push(c.r, c.g, c.b);
    if (j < R && i < A) { const p = j * (A + 1) + i, q = p + A + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('color', new THREE.Float32BufferAttribute(col, 3)).setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal as THREE.BufferAttribute;   // no seam where the circle closes
  for (let j = 0; j <= R; j++) { const a = j * (A + 1), b = a + A; n.setXYZ(b, n.getX(a), n.getY(a), n.getZ(a)); }
  const mesh = new THREE.Mesh(g, scenic(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })));
  mesh.frustumCulled = false;
  return { mesh, height };
}

/** A fir: skirts of branches with ragged edges, darker inside. White, so that every tree can have its own shade. */
export function fir(seed = 1, n = 9) {
  const d = dice(seed), parts: THREE.BufferGeometry[] = [], L = 6;
  for (let l = 0; l < L; l++) {
    const k = l / (L - 1), r = lerp(0.3, 0.07, k ** 0.85), y = 0.16 + k * 0.66, g = new THREE.ConeGeometry(r, 0.3 - k * 0.08, n, 1, true).toNonIndexed(), p = g.attributes.position, col: number[] = [];
    const jag = Array.from({ length: n }, () => d(0.78, 1.2)), turn = d(0, 6);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), rim = Math.hypot(x, z) > 0.01, s = rim ? jag[Math.round((Math.atan2(x, z) / (Math.PI * 2) + 1) * n) % n] : 1;
      p.setXYZ(i, x * s, p.getY(i) - (rim ? (s - 1) * 0.1 : 0), z * s);
      const c = rim ? 0.72 + k * 0.28 : 0.42 + k * 0.4; col.push(c, c, c);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); g.rotateY(turn).translate(0, y + 0.13, 0); g.deleteAttribute('uv'); parts.push(g);
  }
  const trunk = new THREE.CylinderGeometry(0.022, 0.03, 0.22, 5).toNonIndexed().translate(0, 0.1, 0); trunk.deleteAttribute('uv'); trunk.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(trunk.attributes.position.count * 3).fill(0.25), 3)); parts.push(trunk);
  return merge(parts);
}
/** A leafy tree: a few clumps of leaves on a forked trunk. */
export function leafy(seed = 1, detail = 2) {
  const d = dice(seed), parts: THREE.BufferGeometry[] = [], clumps: [number, number, number, number][] = [[0, 0.68, 0, 0.27], ...Array.from({ length: 6 }, (_, i): [number, number, number, number] => { const a = i / 6 * 6.28 + d(0, 0.8); return [Math.cos(a) * d(0.14, 0.24), d(0.48, 0.78), Math.sin(a) * d(0.14, 0.24), d(0.14, 0.21)]; })];
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + d(0, 1), k = d(0.03, 0.17); clumps.push([Math.cos(a) * k, 0.02, Math.sin(a) * k, d(0.08, 0.14)]); }   // undergrowth, so that it stands in something
  for (const [x, y, z, r] of clumps) {
    const low = y < 0.1 ? 0.5 : 1, g = new THREE.IcosahedronGeometry(r, low < 1 || r < 0.2 ? 1 : detail), p = g.attributes.position, col: number[] = [], s = d(0, 40);
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / r, v = p.getY(i) / r, w = p.getZ(i) / r, k = 0.82 + 0.38 * noise2(u * 3.1 + s + w * 1.7, v * 3.1 + w * 2.3), c = clamp(0.62 + 0.38 * v + (k - 1) * 0.9, 0.28, 1.1);
      p.setXYZ(i, x + u * r * k, y + v * r * k * 0.9 * (low < 1 ? 0.75 : 1), z + w * r * k); col.push(c * low, c * low, c * low);
    }
    g.computeVertexNormals(); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); parts.push(g);
  }
  for (const [a, b, r] of [[v3(0, 0, 0), v3(0.01, 0.42, 0), 0.03], [v3(0.01, 0.34, 0), v3(0.13, 0.6, 0.05), 0.016], [v3(0.01, 0.36, 0), v3(-0.12, 0.6, -0.06), 0.016]] as const) {
    const g = new THREE.CylinderGeometry(r * 0.7, r, a.distanceTo(b), 6).toNonIndexed(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), b.clone().sub(a).normalize())); const m = a.clone().lerp(b, 0.5); g.translate(m.x, m.y, m.z);
    g.deleteAttribute('uv'); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.32), 3)); parts.push(g);
  }
  return merge(parts);
}
/** One leaf that hangs over, with a fold along the middle. Both sides are there, because it is seen from everywhere. */
export function leaf(long: number, wide: number, hang: number, S = 6) {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= S; i++) { const k = i / S, w = wide * Math.sin(Math.PI * Math.min(k * 0.94 + 0.05, 1)) ** 0.8, z = long * (k - hang * 0.18 * k * k), y = -long * hang * k * k * 0.6; for (const u of [-1, 0, 1]) pos.push(u * w, y + Math.abs(u) * w * 0.32, z); }
  for (let i = 0; i < S; i++) for (let u = 0; u < 2; u++) { const a = i * 3 + u; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(idx); g.computeVertexNormals();
  const back = g.clone(), n = back.attributes.normal, f = back.index!; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); for (let i = 0; i < f.count; i += 3) { const k = f.getX(i); f.setX(i, f.getX(i + 1)); f.setX(i + 1, k); }
  return merge([g, back]);
}
/** A plant for indoors, one metre tall and without a pot. 'bush' has broad leaves on stems, 'palm' has long fans, 'grass' long blades. Put it into a Scenery with `plantInto`. */
export function plantInto(s: Scenery, kind: 'bush' | 'palm' | 'grass', at: Put, o: { seed?: number; n?: number; shade?: [number, number]; /** how steeply the fans of a palm rise, from the lowest to the highest */ rise?: [number, number] } = {}) {
  const d = dice(o.seed ?? 1), rise = o.rise ?? [0.35, 1.25], [dark, pale] = o.shade ?? [-0.55, -0.1], many = o.n ?? (kind === 'bush' ? 26 : kind === 'palm' ? 9 : 22);
  return s.at(at, () => {
    for (let i = 0; i < many; i++) {
      const k = i / many, turn = i * 2.4 + d(-0.3, 0.3), c = lerp(dark, pale, d() * 0.6 + k * 0.4);
      if (kind === 'grass') s.add(leaf(d(0.6, 1), d(0.018, 0.03), d(0.5, 1)), c, { ry: turn, rx: -d(1, 1.45) });
      else if (kind === 'bush') {
        const y = lerp(0.18, 0.86, k), out = lerp(0.2, 0.05, k) * d(0.7, 1.2), foot = v3(Math.sin(i % 3 * 2.1) * 0.03, 0, Math.cos(i % 3 * 2.1) * 0.03), tip = v3(Math.sin(turn) * out, y, Math.cos(turn) * out);
        s.bar(foot, tip, 0.006, dark, 4).add(leaf(d(0.24, 0.36), d(0.07, 0.11), d(0.5, 1)), c, { x: tip.x, y: tip.y, z: tip.z, ry: turn, rx: -d(0.1, 0.8) });
      } else s.at({ ry: turn, rx: -lerp(...rise, k) }, () => {   // a stem that bends, with narrow leaves on both sides
        const long = d(0.75, 1), stem = (u: number) => v3(0, -0.42 * u * u * long, u * long); let last = stem(0);
        for (let j = 1; j <= 12; j++) { const u = j / 12, p = stem(u); s.bar(last, p, 0.007 * (1.2 - u), c, 4); last = p; if (u > 0.2) for (const e of [-1, 1]) s.add(leaf(0.3 * Math.sin(Math.PI * (u * 0.8 + 0.12)), 0.016, 0.7, 3), c + d(-0.06, 0.06), { x: p.x, y: p.y, z: p.z, ry: e * 0.85, rx: 0.1 }); }
      });
    }
  });
}
/** Paint for trees and other scattered things: their own light and dark, times the shade of each copy. */
export const foliage = (o: THREE.MeshStandardMaterialParameters = {}) => scenic(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, ...o }));

/** Blades of grass that bend in the wind, `tuft` of them in every spot. */
export function* grass(tone: Tone, n: number, spot: (i: number) => [number, number], o: { high?: number; wide?: number; tuft?: number; shade?: [number, number]; seed?: number; /** GLSL that can change `grown` (0..1) at `root` */ where?: { name: string; glsl: string; uniforms: Record<string, THREE.IUniform> } } = {}): Steps<THREE.Group> {
  const d = dice(o.seed ?? 5), high = o.high ?? 0.2, wide = 0.011 * (o.wide ?? 1), tuft = o.tuft ?? 1, [dark, pale] = o.shade ?? [-0.5, 0.12], S = tuft > 1 ? 2 : 3, pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let b = 0; b < tuft; b++) {
    const off = tuft > 1 ? (b / (tuft - 1) - 0.5) * 0.13 + d(-0.015, 0.015) : 0, tall = tuft > 1 ? d(0.6, 1.25) : 1, lean = tuft > 1 ? d(-0.5, 0.7) : 0.28, side = tuft > 1 ? d(-0.025, 0.025) : 0, at = pos.length / 3;
    for (let i = 0; i <= S; i++) { const k = i / S, w = wide * (1 - k ** 2.2); for (const s of [-1, 1]) { pos.push(off + s * w + side * k * k, k * tall, k * k * lean); const c = 0.35 + 0.65 * k; col.push(c, c, c); } if (i < S) { const p = at + i * 2; idx.push(p, p + 1, p + 2); if (i < S - 1) idx.push(p + 1, p + 3, p + 2); } }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('color', new THREE.Float32BufferAttribute(col, 3)).setIndex(idx);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 0.95 : i % 3 === 2 ? 0.3 : 0)), 3));   // lit like the ground it grows on
  const m = scenic(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), `grass ${o.where?.name ?? ''}`, s => {
    Object.assign(s.uniforms, o.where?.uniforms);
    s.vertexShader = (o.where ? `${Object.keys(o.where.uniforms).map(k => `uniform sampler2D ${k};`).join('')}\n` : '') + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 root = instanceMatrix[3].xyz; float grown = 1.; ${o.where?.glsl ?? ''} transformed *= grown; float blow = sin(clock * 1.3 + root.x * .7 + root.z * .5) * .6 + sin(clock * 2.9 + root.x * 1.9 - root.z * 1.3) * .3;
      transformed.z += grown * position.y * position.y * (blow * .22 + .12);`);
  });
  yield;
  return yield* scatter(g, m, Array.from({ length: n }, (_, i) => { const [x, z] = spot(i), k = noise2(x * 0.9, z * 0.9), h = high * d(0.55, 1.25) * (0.6 + k * 0.8); return { p: { x, z, ry: d(0, 6.28), rx: d(-0.2, 0.2), s: [1 + h * 2, h, h] as [number, number, number] }, c: tone(lerp(dark, pale, k * 0.6 + d(0, 0.4))) }; }), false, 3.4);
}

export type Pose = 'stand' | 'sit' | 'cheer';
/** A small person, one metre tall. `part` says what each piece is: 0 shirt, 1 skin, 2 hair, 3 trousers. */
function figure(pose: Pose) {
  const geos: THREE.BufferGeometry[] = [], hip = pose === 'sit' ? 0.04 : 0.48;
  const put = (g: THREE.BufferGeometry, part: number) => { g.deleteAttribute('uv'); g.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(part), 1)); geos.push(g); };
  const limb = (part: number, r1: number, r2: number, ...at: V3[]) => { for (let i = 1; i < at.length; i++) { const a = at[i - 1], b = at[i], l = a.distanceTo(b), k = (i - 1) / (at.length - 1), m = a.clone().lerp(b, 0.5); put(new THREE.CylinderGeometry(lerp(r1, r2, k + 1 / (at.length - 1)), lerp(r1, r2, k), l + 0.02, 6, 1, i < at.length - 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), b.clone().sub(a).normalize())).translate(m.x, m.y, m.z), part); } };
  put(new THREE.LatheGeometry(([[0.001, -0.02], [0.088, 0], [0.092, 0.1], [0.112, 0.23], [0.116, 0.29], [0.086, 0.35], [0.036, 0.38]] as const).map(p => new THREE.Vector2(...p)), 10).scale(1, 1, 0.66).translate(0, hip, 0), 0);
  put(new THREE.SphereGeometry(0.066, 9, 7).scale(0.88, 1.12, 0.98).translate(0, hip + 0.462, 0.012), 1); put(new THREE.CylinderGeometry(0.03, 0.034, 0.08, 7).translate(0, hip + 0.385, 0), 1);
  put(new THREE.SphereGeometry(0.071, 9, 4, 0, Math.PI * 2, 0, Math.PI * 0.56).rotateX(-0.42).translate(0, hip + 0.474, 0.004), 2);
  for (const s of [-1, 1]) {
    const sh = v3(s * 0.122, hip + 0.31, 0), el = pose === 'cheer' ? v3(s * 0.2, hip + 0.43, 0.04) : pose === 'sit' ? v3(s * 0.15, hip + 0.16, 0.03) : v3(s * 0.152, hip + 0.165, -0.01), hand = pose === 'cheer' ? v3(s * 0.15, hip + 0.6, 0.06) : pose === 'sit' ? v3(s * 0.06, hip + 0.09, 0.17) : v3(s * 0.15, hip + 0.02, 0.05);
    limb(0, 0.036, 0.03, sh, el); limb(1, 0.024, 0.02, el, hand); put(new THREE.IcosahedronGeometry(0.029, 0).translate(hand.x, hand.y, hand.z), 1);
    if (pose === 'sit') limb(3, 0.05, 0.036, v3(s * 0.05, hip, 0.02), v3(s * 0.062, hip + 0.015, 0.23), v3(s * 0.06, hip - 0.2, 0.25)); else limb(3, 0.052, 0.034, v3(s * 0.046, hip, 0), v3(s * 0.054, 0.26, 0.012), v3(s * 0.056, 0.05, -0.006));
    put(new THREE.BoxGeometry(0.052, 0.036, 0.12).translate(s * 0.058, pose === 'sit' ? hip - 0.235 : 0.018, pose === 'sit' ? 0.28 : 0.028), 2);
  }
  return merge(geos);
}
/** People watching. Those near `star` (x, z, how lively) jump when it comes past. */
export function* crowd(list: { p: Put; c: THREE.Color; pose: Pose }[], star: { value: THREE.Vector3 } = { value: v3() }): Steps<THREE.Group> {
  const g = new THREE.Group(), m = scenic(new THREE.MeshStandardMaterial({ roughness: 0.85 }), 'crowd', s => {
    s.uniforms.star = star;
    s.vertexShader = `uniform vec3 star; attribute float part;\n${s.vertexShader}`.replace('#include <color_vertex>', `#include <color_vertex>
      float own = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453), other = fract(own * 91.7);
      if (part > .5) vColor.rgb = part < 1.5 ? mix(vec3(.13, .055, .03), vec3(.72, .42, .3), sqrt(own)) : part < 2.5 ? mix(vec3(.018, .012, .01), vec3(.2, .1, .045), other * other) : mix(vec3(.03, .02, .024), vec3(.2, .13, .12), other);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 seat = instanceMatrix[3].xyz; float chance = fract(sin(dot(seat.xz, vec2(12.9898, 78.233))) * 43758.5453), beat = clock * (7. + chance * 3.) + chance * 40.;
      float thrill = star.z * smoothstep(3.4, .6, abs(seat.x - star.x)) * smoothstep(11., 4., abs(seat.z - star.y));
      transformed.y += thrill * max(sin(beat), 0.) * .22; transformed.x += sin(clock * (.7 + chance) + chance * 40.) * .03 * star.z * max(position.y, 0.);`);
  });
  for (const pose of ['stand', 'sit', 'cheer'] as const) { const some = list.filter(l => l.pose === pose); if (some.length) g.add(yield* scatter(figure(pose), m, some, true)); }
  return g;
}

/** Flags on poles, all in the same wind. */
export function* flags(list: { p: Put; c: THREE.Color }[], w = 0.62, h = 0.36): Steps<THREE.Group> {
  return yield* scatter(new THREE.PlaneGeometry(w, h, 16, 4).translate(w / 2, -h / 2, 0), scenic(new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }), 'flag', s => {
    s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `float along = position.x / ${w.toFixed(2)}, turn = clock * 6.2 - along * 7. + instanceMatrix[3].x * 2.7 + position.y * 1.6;
      vec3 objectNormal = normalize(vec3(-cos(turn) * along * .9, 0., 1.));`).replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.z += sin(turn) * along * .075; transformed.y -= along * along * .05;');
  }), list, true);
}

/** Far-away lights, seen as a camera sees them: round, soft discs that keep their size on the picture. */
export function glints(list: { at: V3; r?: number; c?: string }[], power = 1) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { power: { value: power } },
    vertexShader: `varying vec2 p; varying vec3 c; void main(){ p = position.xy; c = instanceColor; vec4 v = viewMatrix * vec4(instanceMatrix[3].xyz, 1.);
      gl_Position = projectionMatrix * v; gl_Position.xy += position.xy * instanceMatrix[0][0] * vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * gl_Position.w; }`,
    fragmentShader: 'varying vec2 p; varying vec3 c; uniform float power; void main(){ float r = length(p); gl_FragColor = vec4(c * power * (.55 + .45 * smoothstep(.4, .9, r)) * smoothstep(1., .82, r), 1.); }',
  });
  const o = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), m, list.length);
  list.forEach(({ at, r = 0.0014, c = '#ffd9a3' }, i) => { o.setMatrixAt(i, matrix({ x: at.x, y: at.y, z: at.z, s: r })); o.setColorAt(i, new THREE.Color(c)); });
  o.frustumCulled = false;
  return o;
}

/** A soft patch of light on the floor. */
export function pool(color: string, w: number, d: number, p: Put, power = 0.5) {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color(color).multiplyScalar(power) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 p; uniform vec3 c; void main(){ float k = max(1. - length(p), 0.); gl_FragColor = vec4(c * k * k, 1.); }',
  }));
  o.applyMatrix4(matrix(p)); o.layers.set(1); o.renderOrder = -1;
  return o;
}
