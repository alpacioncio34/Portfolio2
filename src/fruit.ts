import * as THREE from 'three';
import { canvasTexture, clamp, coat, lerp, skin, smooth, type Steps, v3, type V3 } from './kit';
import { dice, fbm2, leaf, noise2 } from './scenery';
import { merge, moved, project } from './shapes';
import { dress } from './surfaces';

/** The fruit of the classifier as sculptures: about a metre wide, standing on the floor, facing +z. */
export type FruitName = 'watermelon' | 'apple' | 'kiwi' | 'banana' | 'orange';

const col = (c: string) => new THREE.Color(c), mixed = (a: THREE.Color, b: THREE.Color, k: number) => a.clone().lerp(b, clamp(k, 0, 1));
type Tint = (p: V3, u: number, v: number) => THREE.Color;
/** A smooth skin. `at` says where it is for u (around) and v (along), both 0..1. `tips`: it also ends in a point at both ends of u. */
function shell(U: number, V: number, at: (u: number, v: number) => V3, tint: Tint, flip = false, tips = false) {
  const pos: number[] = [], nor: number[] = [], color: number[] = [], idx: number[] = [], e = 0.002;
  for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) {
    const u = i / U, v = j / V, w = clamp(v, e, 1 - e), q = tips ? clamp(u, e, 1 - e) : u, p = at(u, v), n = at(q + e / 2, w).sub(at(q - e / 2, w)).cross(at(q, w + e / 2).sub(at(q, w - e / 2))).normalize().multiplyScalar(flip ? -1 : 1);
    pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); tint(p, u, v).toArray(color, color.length);
    if (i < U && j < V) { const a = j * (U + 1) + i, b = a + 1, c = a + U + 1, d = c + 1; idx.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c])); }
  }
  const f = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n);
  return new THREE.BufferGeometry().setAttribute('position', f(pos, 3)).setAttribute('normal', f(nor, 3)).setAttribute('color', f(color, 3)).setAttribute('uv', f(pos.slice(0, pos.length / 3 * 2).fill(0), 2)).setIndex(idx);
}
/** One colour for a whole shape. */
function dyed(geo: THREE.BufferGeometry, c: THREE.Color, m = new THREE.Matrix4()) {
  const g = moved(geo, m), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}
/** The same skin with texture coordinates in metres, for materials that have a surface. */
function grained(geo: THREE.BufferGeometry, tint: Tint) {
  const g = project(geo, v3(1, 1, 1)), p = g.attributes.position, a = new Float32Array(p.count * 3), q = v3(); for (let i = 0; i < p.count; i++) tint(q.fromBufferAttribute(p, i), 0, 0).toArray(a, i * 3);
  const uv = g.attributes.uv; g.deleteAttribute('uv'); return g.setAttribute('color', new THREE.BufferAttribute(a, 3)).setAttribute('uv', uv);
}
function stalk(points: V3[], r1: number, r2: number, c: THREE.Color) {
  const line = new THREE.CatmullRomCurve3(points), g = new THREE.TubeGeometry(line, 14, 1, 9), p = g.attributes.position, q = v3(), o = v3();
  for (let i = 0; i < p.count; i++) { const k = Math.floor(i / 10) / 14; line.getPointAt(k, o); q.fromBufferAttribute(p, i).sub(o).multiplyScalar(lerp(r1, r2, k) * (k > 0.9 ? 1.25 : 1)).add(o); p.setXYZ(i, q.x, q.y, q.z); }
  const end = new THREE.CircleGeometry(r2 * 1.25, 9), dir = line.getTangentAt(1); end.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), dir)).translate(points[points.length - 1].x, points[points.length - 1].y, points[points.length - 1].z);
  return merge([dyed(g, c), dyed(end, c.clone().multiplyScalar(1.5))]);
}
const green = (long: number, wide: number, x: number, y: number, z: number, ry: number, rx: number, c: string) => dyed(leaf(long, wide, 0.7), col(c), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')).setPosition(x, y, z));

const R = 0.56;   // of the melon
/** What is inside a melon and a kiwi, on one picture. */
function insides() {
  const S = 512, d = dice(17), t = canvasTexture(S * 2, S, c => {
    const rays = (x: number, y: number, r0: number, r1: number, n: number, k: string) => { c.strokeStyle = k; for (let i = 0; i < n; i++) { const a = d(0, 6.283), p = r0 * d(0.9, 1.3), q = lerp(p, r1, d(0.3, 1)); c.lineWidth = d(0.6, 2.6); c.beginPath(); c.moveTo(x + Math.cos(a) * p, y + Math.sin(a) * p); c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); c.stroke(); } };
    const seed = (x: number, y: number, a: number, w: number, h: number, k: string) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = 'rgba(0,0,0,.16)'; c.beginPath(); c.ellipse(1.5, 2, w * 1.25, h * 1.15, 0, 0, 7); c.fill(); c.fillStyle = k; c.beginPath(); c.moveTo(0, -h * 1.15); c.quadraticCurveTo(w * 1.5, h * 0.4, 0, h); c.quadraticCurveTo(-w * 1.5, h * 0.4, 0, -h * 1.15); c.fill(); c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.ellipse(-w * 0.28, 0, w * 0.16, h * 0.4, 0, 0, 7); c.fill(); c.restore(); };
    // melon: half a disc with its middle on the upper edge
    let g = c.createRadialGradient(256, 0, 0, 256, 0, 256); for (const [k, v] of [[0, '#ff6f69'], [0.35, '#f5454f'], [0.78, '#e52c40'], [0.85, '#f27470'], [0.88, '#ffd6c6'], [0.915, '#f4f6d2'], [0.945, '#b5d888'], [0.97, '#4b9947'], [1, '#1d6333']] as const) g.addColorStop(k, v);
    c.fillStyle = g; c.fillRect(0, 0, S, S); rays(256, 0, 24, 205, 260, 'rgba(255,190,180,.1)'); rays(256, 0, 24, 205, 160, 'rgba(150,0,30,.09)');
    for (const [r, n, off] of [[0.36, 4, 0.5], [0.56, 7, 0.35], [0.73, 9, 0.6]]) for (let i = 0; i < n; i++) { const a = (i + off + d(-0.16, 0.16)) / n * Math.PI, q = r * 256 * d(0.95, 1.06); seed(256 + Math.cos(a) * q, Math.sin(a) * q, a + Math.PI / 2, 6, 10, '#2a1115'); }
    // kiwi
    g = c.createRadialGradient(768, 256, 0, 768, 256, 254); for (const [k, v] of [[0, '#f7f4d6'], [0.2, '#eef0b6'], [0.29, '#c6de6c'], [0.48, '#88c338'], [0.8, '#6aac2a'], [0.9, '#8ac544'], [0.945, '#5d9829'], [0.965, '#6d4c2a'], [1, '#573a1f']] as const) g.addColorStop(k, v);
    c.fillStyle = g; c.fillRect(S, 0, S, S); rays(768, 256, 50, 232, 240, 'rgba(236,248,170,.2)'); rays(768, 256, 50, 232, 130, 'rgba(46,96,8,.14)');
    for (let i = 0; i < 44; i++) { const a = i / 44 * 6.283 + d(-0.05, 0.05), q = 254 * (i % 2 ? 0.37 : 0.44) * d(0.95, 1.05); seed(768 + Math.cos(a) * q, 256 + Math.sin(a) * q, a - Math.PI / 2, 4, 7.5, '#17160c'); }
  });
  t.tex.anisotropy = 4;
  return t.tex;
}

/** All five, made one after the other. */
export function* fruit(): Steps<Record<FruitName, THREE.Group>> {
  const gloss = coat('#ffffff', { vertexColors: true, roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.12 }), peel = skin(coat('#ffffff', { vertexColors: true, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3 }), 'plastic', 1.7), cut = coat('#ffffff', { map: insides(), roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.16 });
  dress(peel); yield;
  /** Set it on the floor and make meshes of it. */
  const whole = (parts: [THREE.Material, THREE.BufferGeometry][], tilt = 0) => {
    const g = new THREE.Group(), inner = new THREE.Group(), box = new THREE.Box3(); inner.rotation.x = tilt; g.add(inner);
    for (const [m, geo] of parts) { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; inner.add(o); }
    g.updateMatrixWorld(true); box.setFromObject(g, true); inner.position.y = -box.min.y - 0.012;
    return g;
  };
  const stem = col('#5b3a1c');

  // --- apple: a dimple above, five bumps below, yellow around the stem
  const red = col('#b30d1e'), bright = col('#e8392b'), honey = col('#d8b04a'), A = 0.44;
  const apple = shell(56, 40, (u, v) => {
    const f = (v - 0.5) * Math.PI, a = u * Math.PI * 2, s = Math.sin(f), r = Math.cos(f) ** 0.92 * (1 + 0.1 * s) * (1 + 0.055 * smooth((-0.15 - s) / 0.85) * Math.cos(5 * a));
    return v3(Math.sin(a) * r, 0.9 * s + (s > 0 ? -0.38 * Math.exp(-((r / 0.3) ** 2)) : 0.2 * Math.exp(-((r / 0.24) ** 2))), Math.cos(a) * r).multiplyScalar(A);
  }, (p, u, v) => {
    const r = Math.hypot(p.x, p.z) / A, a = Math.abs(u - 0.5) * 60, c = mixed(red, bright, fbm2(a, v * 2.2, 3) * 1.7 - 0.35);
    return mixed(c, honey, p.y > 0 ? smooth((0.62 - r) / 0.5) * (0.45 + 0.7 * noise2(a * 1.3, v * 5)) : smooth((0.3 - r) / 0.3) * 0.6);
  });
  yield;
  const appleAll = whole([[gloss, merge([apple, stalk([v3(0, 0.2, 0), v3(0.01, 0.34, 0.005), v3(0.055, 0.5, 0.01)], 0.017, 0.022, stem), green(0.36, 0.085, 0.02, 0.37, 0, 1.3, -0.55, '#4b9c37')])]]);
  yield;

  // --- orange: a peel with pores
  const deep = col('#f57408'), light = col('#ffa02b'), O = 0.45, ball = shell(48, 34, (u, v) => { const f = (v - 0.5) * Math.PI, a = u * Math.PI * 2, r = Math.cos(f); return v3(Math.sin(a) * r, 0.94 * Math.sin(f) - (f > 0 ? 0.09 * Math.exp(-((r / 0.17) ** 2)) : 0), Math.cos(a) * r).multiplyScalar(O); }, () => deep);
  const orange = grained(ball, p => mixed(mixed(deep, light, noise2(p.x * 5 + 9, p.y * 5 + p.z * 4) * 0.8), col('#b9a62c'), smooth((p.y / O - 0.8) / 0.2) * 0.5));
  yield;
  const star = merge([0, 1, 2, 3, 4].map(i => dyed(leaf(0.075, 0.022, 0.5), col('#3f7d2e'), new THREE.Matrix4().makeRotationY(i * 1.257).setPosition(0, 0.385, 0))));
  const orangeAll = whole([[peel, orange], [gloss, merge([star, stalk([v3(0, 0.375, 0), v3(0, 0.41, 0.004), v3(0.008, 0.45, 0.01)], 0.017, 0.013, col('#6b7a35')), green(0.34, 0.095, 0.01, 0.41, 0, 1.15, -0.4, '#3f8f34'), green(0.26, 0.07, -0.01, 0.41, 0, -2.1, -0.5, '#4f9e3d')])]]);
  yield;

  // --- banana: three of them, joined at the stem
  const yellow = col('#ffcf24'), ripe = col('#f2b014'), lime = col('#c4c638'), brown = col('#4d3012'), arc = 0.5, a0 = -1.42, a1 = 1.02;
  const one = (k: number) => shell(20, 40, (u, v) => {
    const a = lerp(a0, a1, v), f = -u * Math.PI * 2, r = 0.118 * (0.27 + 0.73 * smooth((v - 0.07) / 0.2)) * (1 - 0.74 * smooth((v - 0.86) / 0.12)) * (v > 0.999 ? 0.02 : 1) * (1 + 0.055 * Math.cos(5 * f)), n = Math.cos(f) * r;
    return v3(Math.sin(a) * (arc + n), -Math.cos(a) * (arc + n), Math.sin(f) * r);
  }, (_, u, v) => mixed(mixed(mixed(mixed(yellow, ripe, 0.5 + 0.5 * Math.cos(10 * Math.PI * u)), lime, smooth((0.24 - v) / 0.17)), brown, noise2(u * 26 + k * 9, v * 44) > 0.83 ? 0.55 : 0), brown, smooth((v - 0.955) / 0.02) + smooth((0.02 - v) / 0.02)));
  const root = v3(Math.sin(a0) * arc, -Math.cos(a0) * arc, 0), axis = v3(Math.cos(a0), Math.sin(a0), 0), bunch: THREE.BufferGeometry[] = [];
  for (const [k, turn, grow] of [[0, 0, 1], [1, 0.52, 0.94], [2, -0.5, 0.97]]) { bunch.push(moved(one(k), new THREE.Matrix4().makeTranslation(root.x, root.y, root.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, turn)).multiply(new THREE.Matrix4().makeScale(grow, grow, grow)).multiply(new THREE.Matrix4().makeTranslation(-root.x, -root.y, -root.z)), ['position', 'normal', 'color', 'uv'])); yield; }
  const bananaAll = whole([[gloss, merge([...bunch, stalk([root.clone().add(v3(0.02, -0.06, 0)), root, root.clone().add(v3(-0.012, 0.09, 0))], 0.045, 0.036, col('#7a5a1e'))])]]);
  yield;

  // --- kiwi: one half, the cut to the front
  const fur = col('#7d5a34'), dark = col('#5a3d20'), [kx, ky, kz] = [0.45, 0.415, 0.42];
  const back = grained(shell(28, 28, (u, v) => { const a = lerp(Math.PI / 2, Math.PI * 1.5, u), f = (v - 0.5) * Math.PI; return v3(Math.sin(a) * Math.cos(f) * kx, Math.sin(f) * ky, Math.cos(a) * Math.cos(f) * kz); }, () => fur), p => mixed(dark, fur, noise2(p.x * 19, p.y * 19 + p.z * 23) * 1.3));
  const face = shell(56, 8, (u, v) => v3(Math.sin(u * Math.PI * 2) * kx * v, Math.cos(u * Math.PI * 2) * ky * v, 0.03 * (1 - v ** 4)), () => col('#fff')), fp = face.attributes.position, fu = face.attributes.uv;
  for (let i = 0; i < fp.count; i++) fu.setXY(i, 0.75 + fp.getX(i) / kx * 0.248, 0.5 + fp.getY(i) / ky * 0.496); face.deleteAttribute('color');
  const kiwiAll = whole([[peel, back], [cut, face]], -0.1);
  yield;

  // --- watermelon: a slice with the rind below
  const W = 0.6, rindDark = col('#175a2b'), rindPale = col('#86c46e');
  const rind = shell(48, 26, (u, v) => { const a = u * Math.PI, f = lerp(-W, W, v); return v3(Math.cos(a), -Math.sin(a) * Math.cos(f), Math.sin(a) * Math.sin(f)).multiplyScalar(R); }, (_, u, v) => mixed(rindDark, rindPale, smooth((Math.abs(((v * 4.4 + (fbm2(u * 9, v * 3, 3) - 0.5) * 0.75) % 1 + 1) % 1 - 0.5) - 0.17) / 0.13)), true, true);
  const side = (f: number, flip: boolean) => { const g = shell(48, 10, (u, v) => { const a = u * Math.PI; return v3(Math.cos(a) * v, -Math.sin(a) * v * Math.cos(f), Math.sin(a) * v * Math.sin(f)).multiplyScalar(R); }, () => col('#fff'), flip), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, 0.25 + p.getX(i) / R * 0.248, 1 - Math.hypot(p.getY(i), p.getZ(i)) / R * 0.496); g.deleteAttribute('color'); return g; };
  const melonAll = whole([[gloss, rind], [cut, merge([side(W, false), side(-W, true)])]]);
  return { watermelon: melonAll, apple: appleAll, kiwi: kiwiAll, banana: bananaAll, orange: orangeAll };
}
