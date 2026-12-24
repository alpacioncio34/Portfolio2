import * as THREE from 'three';
import { box, canvasTexture, clamp, damp, lerp, mat, mesh, rod, skin, smooth, type Steps, v3, type V3 } from './kit';
import { type Rig, rig } from './rig';
import { surface, type SurfaceName } from './surfaces';

const ramp = (a: number, b: number, x: number) => smooth((x - a) / (b - a));
const bump = (x: number, w: number) => Math.exp(-((x / w) ** 2));

interface Ring { y: number; rx: number; rz: number; x?: number; z?: number; p?: number }
/** Cloth or limb: smooth skin through elliptical rings, texture in metres, with optional folds. */
function tube(rings: Ring[], o: { seg?: number; rows?: number; fold?: (a: number, k: number, y: number) => number; close?: boolean } = {}) {
  const seg = o.seg ?? 22, rows = o.rows ?? 20, n = rings.length - 1, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const pick = (key: 'y' | 'rx' | 'rz' | 'x' | 'z' | 'p', k: number, d = 0) => {
    const i = Math.min(Math.floor(k), n - 1), t = k - i, g = (j: number) => rings[clamp(j, 0, n)][key] ?? d, a = g(i - 1), b = g(i), c = g(i + 1), e = g(i + 2);
    return key === 'y' ? lerp(b, c, t) : 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t * t * t);
  };
  const girth = Math.max(...rings.map(r => r.rx + r.rz)) * Math.PI, down = rings[n].y < rings[0].y;
  for (let j = 0; j <= rows; j++) {
    const k = j / rows * n, y = pick('y', k), rx = pick('rx', k), rz = pick('rz', k), e = 2 / pick('p', k, 2);
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2 - Math.PI / 2, c = Math.cos(a), s = Math.sin(a), f = o.fold?.(a, j / rows, y) ?? 0;
      pos.push(pick('x', k) + Math.sign(c) * Math.abs(c) ** e * (rx + f), y, pick('z', k) + Math.sign(s) * Math.abs(s) ** e * (rz + f));
      uv.push(i / seg * girth, y);
      if (j < rows && i < seg) { const p = j * (seg + 1) + i, q = p + seg + 1; down ? idx.push(p, p + 1, q, p + 1, q + 1, q) : idx.push(p, q, p + 1, p + 1, q, q + 1); }
    }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)).setIndex(idx);
  g.computeVertexNormals();
  const nor = g.attributes.normal;   // hide the seam
  for (let j = 0; j <= rows; j++) { const a = j * (seg + 1), b = a + seg, v = v3(nor.getX(a) + nor.getX(b), nor.getY(a) + nor.getY(b), nor.getZ(a) + nor.getZ(b)).normalize(); nor.setXYZ(a, v.x, v.y, v.z); nor.setXYZ(b, v.x, v.y, v.z); }
  g.userData.metres = true;
  return g;
}

/** Some of the squares of a tube, as a shape of its own: a stripe, a pocket, one half of an open jacket. i counts around it from the middle of the back, y is the height. */
function part(g: THREE.BufferGeometry, seg: number, keep: (i: number, y: number, row: number) => boolean) {
  const all = g.index!.array, p = g.attributes.position, some: number[] = [], out = new THREE.BufferGeometry();
  for (let q = 0; q < all.length / 6; q++) { const row = Math.floor(q / seg); if (keep(q % seg, (p.getY(row * (seg + 1)) + p.getY((row + 1) * (seg + 1))) / 2, row)) for (let k = 0; k < 6; k++) some.push(all[q * 6 + k]); }
  for (const n of ['position', 'normal', 'uv']) out.setAttribute(n, g.attributes[n]);
  out.setIndex(some); out.userData.metres = true; return out;
}
/** A line that runs down a tube, for a zip or the edge of a jacket. */
function seam(g: THREE.BufferGeometry, seg: number, i: number, from: number, to: number, r: number) {
  const p = g.attributes.position, at: V3[] = []; for (let k = i; k < p.count; k += seg + 1) if (p.getY(k) > from && p.getY(k) < to && !(at.length && Math.abs(p.getY(k) - at[at.length - 1].y) < 0.012)) at.push(v3(p.getX(k), p.getY(k), p.getZ(k)));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(at), 26, r, 5);
}
/** A hood that lies on the shoulders: a roll around the neck, thick at the back. */
function hoodGeometry() {
  const g = new THREE.TorusGeometry(1, 0.5, 12, 36), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), a = Math.atan2(x, -y), out = (Math.hypot(x, y) - 1) * 2, back = ((1 + Math.cos(a)) / 2) ** 1.4, r = lerp(0.015, 0.046, back), far = lerp(0.079, 0.088, back) + out * r;
    p.setXYZ(i, Math.sin(a) * far, 1.434 + p.getZ(i) * 2 * r * 0.8 - back * 0.012, -Math.cos(a) * far * 0.94 - 0.012);
  }
  g.computeVertexNormals(); return g;
}

// ---------------------------------------------------------------- heads
/** From a direction to a point on a face. +z is forward. */
function face(d: THREE.Vector3, out: THREE.Vector3, features = true) {
  const { y } = d, full = y > 0 ? (1 - Math.min(y, 0.999) ** 2.6) ** (1 / 2.6) / Math.sqrt(1 - Math.min(y, 0.999) ** 2) : 1, x = d.x * full, z = d.z * full, low = ramp(0, -0.95, y), front = ramp(0.1, 0.55, z);   // a skull is rounder on top than an egg
  out.set(x * 0.074 * (1 - 0.27 * low), y * 0.114, z * (z > 0 ? 0.092 * (1 - 0.06 * low) : 0.1 * (1 - 0.4 * low)));
  if (!features) return out;
  const ax = Math.abs(x);
  let f = 0.021 * ramp(0.3, -0.13, y) * ramp(-0.29, -0.17, y) * bump(x, 0.1 + 0.05 * ramp(0.1, -0.15, y));
  f += 0.007 * bump(ax - 0.12, 0.07) * bump(y + 0.19, 0.06);
  f -= 0.011 * bump(ax - 0.4, 0.2) * bump(y - 0.13, 0.13);
  f += 0.004 * bump(ax - 0.34, 0.26) * bump(y - 0.34, 0.09) + 0.004 * bump(ax - 0.52, 0.2) * bump(y + 0.2, 0.2);
  f += 0.0055 * bump(x, 0.21) * bump(y + 0.425, 0.045) + 0.0055 * bump(x, 0.2) * bump(y + 0.532, 0.05) - 0.003 * bump(x, 0.27) * bump(y + 0.478, 0.02);
  f += 0.008 * bump(x, 0.24) * bump(y + 0.8, 0.14);
  out.z += f * front;
  return out;
}
function headGeometry() {
  const M = 48, R = 38, g = new THREE.SphereGeometry(1, M, R), p = g.attributes.position, uv = g.attributes.uv, d = v3(), o = v3();
  for (let j = 0, i = 0; j <= R; j++) for (let k = 0; k <= M; k++, i++) {   // more points in the face, fewer at the back of the head
    const t = k / M * 2 - 0.5, side = t > 1 ? t - 2 : t, az = (Math.sign(side) * Math.abs(side) ** 1.2 + (t > 1 ? 2 : 0) + 0.5) * Math.PI, v = j / R, th = Math.PI * (v + 0.32 * Math.sin(2 * Math.PI * v) / (2 * Math.PI));
    face(d.set(-Math.cos(az) * Math.sin(th), Math.cos(th), Math.sin(az) * Math.sin(th)), o); p.setXYZ(i, o.x, o.y, o.z); uv.setXY(i, az / (2 * Math.PI), 1 - th / Math.PI);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal, w = M + 1;
  for (let j = 0; j <= R; j++) { const a = j * w, b = a + M; o.fromBufferAttribute(n, a).add(d.fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, o.x, o.y, o.z); n.setXYZ(b, o.x, o.y, o.z); }
  g.userData.metres = true;   // keeps its own layout: the face is painted on it
  return g;
}
let headGeo: THREE.BufferGeometry | null = null;
/** An ear, s = 1 for the left one: a rolled rim, the fold inside it, a hollow in the middle and a soft lobe. */
function earGeometry(s: number) {
  const S = 24, rows = [[0.02, 0], [0.24, 0], [0.42, 0], [0.55, 0], [0.67, 0], [0.79, 0], [0.9, 0], [1, 0], [0.97, 1], [0.6, 2]], pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const [v, back] of rows) for (let i = 0; i < S; i++) {
    const a = i / S * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), lobe = ramp(-0.35, -0.9, n), z = c * v * (0.0175 + 0.004 * n) + 0.003 * n * v, y = n * v * 0.031;
    const rim = 0.0068 * bump(v - 0.88, 0.1) * (1 - 0.6 * lobe), fold = 0.0052 * bump(v - 0.52, 0.11) * ramp(0.5, -0.3, c) * (1 - lobe), flap = 0.006 * bump(v - 0.5, 0.17) * bump(c - 1, 0.25);
    pos.push(s * ([0.0015 + rim + fold + flap - 0.003 * bump(v, 0.3), -0.0015, -0.011][back] - z * 0.42), y, z); uv.push(z, y);
  }
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < S; i++) { const j = (i + 1) % S, p = r * S + i, q = r * S + j; idx.push(...(s > 0 ? [p, q, p + S, q, q + S, p + S] : [p, p + S, q, q, p + S, q + S])); }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)).setIndex(idx);
  g.computeVertexNormals(); g.userData.metres = true; return g;
}

type Hair = 'short' | 'long' | 'bun' | 'curly' | 'beanie' | 'bald';
function hairGeometry(style: Hair) {
  const g = new THREE.SphereGeometry(1, 64, 40), p = g.attributes.position, uv = g.attributes.uv, d = v3(), o = v3(), hat = style === 'beanie';
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    const az = Math.atan2(d.x, d.z), side = Math.abs(az) / Math.PI;   // 0 at the face, 1 at the back
    const line = hat ? lerp(0.4, 0.12, ramp(0.1, 0.7, side)) : side < 0.5 ? lerp(0.66 - 0.05 * Math.cos(az * 5), 0.12, ramp(0.2, 0.46, side)) : lerp(0.12, -0.62, ramp(0.5, 0.66, side));
    const m = ramp(-0.03, hat ? 0.02 : 0.1, d.y - line);
    let r = hat ? 1.13 + 0.05 * bump(d.y - line - 0.13, 0.12) + 0.05 * ramp(0.7, 1, d.y) : 1.075 + 0.05 * ramp(0.1, 0.9, d.y) + Math.min(1, Math.hypot(d.x, d.z) * 2) * (0.014 * Math.sin(az * 16 + d.y * 5) + 0.006 * Math.sin(az * 25 + 1));
    if (style === 'curly') r = 1.24 + 0.05 * Math.sin(d.x * 19 + 1) * Math.sin(d.y * 21) * Math.sin(d.z * 20 + 2) + 0.045 * Math.sin(d.x * 37) * Math.sin(d.y * 41 + 1) * Math.sin(d.z * 39);
    if (style === 'short') r += 0.085 * ramp(0.5, 0.8, d.y) * ramp(-0.25, 0.4, d.z) * (1 + 0.35 * ramp(0.05, 0.35, d.z) * Math.sin(az * 4 + 1));   // a bit of a quiff
    face(d, o, false).multiplyScalar(lerp(0.9, r, m));
    p.setXYZ(i, o.x, o.y, o.z); uv.setXY(i, az * 0.09, d.y * 0.11);
  }
  g.computeVertexNormals(); g.userData.metres = true;
  return g;
}

export interface Look {
  skin: string; hair: Hair; hairColor: string; eyes?: string; lips?: string;
  top: [SurfaceName, string]; legs: [SurfaceName, string]; shoes: string;
  /** how the top is made: with a rolled collar unless something else is said. `inner` is the colour of the stripes, or of the shirt under a jacket */ cut?: 'crew' | 'stripes' | 'hoodie' | 'shirt' | 'jacket' | 'zip'; inner?: string;
  height?: number; wide?: number; slim?: boolean; stubble?: number; shades?: boolean; glasses?: boolean; bag?: string; hat?: string;
}

function* faceTexture(l: Look): Steps<THREE.Texture> {
  const W = 1024, H = 512, base = new THREE.Color(l.skin), css = (k: number, r = 0, a = 1) => { const c = base.clone().multiplyScalar(k); c.r += r * 0.6; return `rgba(${c.getStyle().slice(4, -1)},${a})`; };
  const { tex, ctx: c } = canvasTexture(W, H, () => {}); tex.wrapS = THREE.RepeatWrapping;
  {
    /** a direction on the face to a place in the picture */
    const at = (x: number, y: number): [number, number] => { const th = Math.acos(y); return [Math.acos(clamp(-x / Math.sin(th), -1, 1)) / (Math.PI * 2) * W, th / Math.PI * H]; };
    const glow = (x: number, y: number, r: number, col: string, off: string, sy = 1) => { const [px, py] = at(x, y); c.save(); c.translate(px, py); c.scale(1, sy); const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, col); g.addColorStop(1, off); c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2); c.restore(); };
    c.fillStyle = l.skin; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 5000; i++) { c.fillStyle = css(Math.random() < 0.5 ? 0.82 : 1.15, 0.02, 0.1); const r = 1 + Math.random() * 3; c.beginPath(); c.arc(Math.random() * W, Math.random() * H, r, 0, 7); c.fill(); if (i % 700 === 699) yield; }
    for (const s of [-1, 1]) {
      glow(s * 0.55, -0.18, 46, css(0.98, 0.16, 0.5), css(1, 0.1, 0));
      glow(s * 0.4, 0.13, 30, css(0.55, 0.02, 0.55), css(0.6, 0, 0), 0.7);
      glow(s * 0.07, -0.265, 6, css(0.12, 0.02, 0.95), css(0.3, 0, 0), 0.7);
      glow(s * 0.2, -0.17, 9, css(0.6, 0.04, 0.4), css(0.6, 0, 0));
    }
    yield;
    glow(0, -0.15, 20, css(1, 0.14, 0.4), css(1, 0.1, 0));
    glow(0, -0.64, 22, css(0.65, 0, 0.45), css(0.7, 0, 0), 0.35);
    if (l.stubble) for (let i = 0; i < 16000; i++) {
      const x = (Math.random() - 0.5) * 1.98, y = -0.05 - Math.random() * 0.93, ax = Math.abs(x), top = lerp(-0.5, -0.1, ramp(0.28, 0.95, ax));
      const jaw = ramp(top + 0.05, top - 0.17, y) * (1 - ramp(0.4, 0.26, ax) * bump(y + 0.48, 0.085)), lip = 0.9 * bump(y + 0.35, 0.036) * ramp(0.36, 0.2, ax) * ramp(0.005, 0.05, ax);
      if (ax > Math.sqrt(1 - y * y) || Math.random() > Math.max(jaw, lip)) continue;
      const [px, py] = at(x, y); c.fillStyle = l.hairColor; c.globalAlpha = l.stubble; c.fillRect(px, py, 1.3, 2); if (i % 1500 === 1499) yield;
    }
    c.globalAlpha = 1; yield;
    // lips: an upper bow, a fuller lower lip and the line between them
    const lip = l.lips ?? css(0.62, 0.13), path = (pts: [number, number][]) => { c.beginPath(); pts.forEach((p, i) => { const q = at(...p); i ? c.lineTo(...q) : c.moveTo(...q); }); };
    c.fillStyle = lip; c.filter = 'blur(1.2px)';
    path([[-0.28, -0.474], [-0.2, -0.442], [-0.12, -0.41], [-0.055, -0.395], [0, -0.406], [0.055, -0.395], [0.12, -0.41], [0.2, -0.442], [0.28, -0.474], [0.23, -0.522], [0.16, -0.556], [0.08, -0.573], [0, -0.577], [-0.08, -0.573], [-0.16, -0.556], [-0.23, -0.522]]); c.fill();
    c.strokeStyle = css(0.18, 0.05); c.lineWidth = 2.4; path([[-0.28, -0.472], [-0.12, -0.482], [0, -0.474], [0.12, -0.482], [0.28, -0.472]]); c.stroke();
    c.filter = 'none';
    yield;
    // eyebrows, hair by hair
    c.strokeStyle = l.hairColor; c.lineWidth = 1.3;
    for (const s of [-1, 1]) for (let i = 0; i < 170; i++) {
      const k = Math.random(), x = s * lerp(0.15, 0.62, k), y = 0.315 + 0.075 * Math.sin(k * 2.4) - k * 0.05 + (Math.random() - 0.5) * 0.055 * (1 - k * 0.7), [px, py] = at(x, y);
      c.globalAlpha = 0.75; c.beginPath(); c.moveTo(px, py); c.lineTo(px + s * (3 + k * 5), py - 4 * (1 - k * 1.3)); c.stroke();
    }
    c.globalAlpha = 1;
  }
  return tex;
}
const eyeTexture = (iris: string) => canvasTexture(128, 256, c => {   // rings around the pole, which faces forward
  c.fillStyle = '#f1ece6'; c.fillRect(0, 0, 128, 256);
  const g = c.createLinearGradient(0, 50, 0, 120); g.addColorStop(0, 'rgba(190,90,80,0)'); g.addColorStop(1, 'rgba(190,90,80,.5)'); c.fillStyle = g; c.fillRect(0, 50, 128, 206);
  c.fillStyle = iris; c.fillRect(0, 0, 128, 40);
  for (let i = 0; i < 90; i++) { c.fillStyle = i % 2 ? 'rgba(255,230,180,.22)' : 'rgba(0,0,0,.25)'; c.fillRect(Math.random() * 128, 17, 1.4, 21); }
  c.fillStyle = 'rgba(15,10,8,.75)'; c.fillRect(0, 36, 128, 5); c.fillStyle = '#050404'; c.fillRect(0, 0, 128, 17);
}).tex;

// what people are made of
const cloth = ([name, color]: [SurfaceName, string]) => {
  const shiny = name === 'leather', m = new THREE.MeshPhysicalMaterial({ color, roughness: shiny ? 0.5 : 0.95, side: THREE.DoubleSide });
  if (!shiny) { m.sheen = name === 'knit' ? 0.7 : 0.35; m.sheenRoughness = 0.6; m.sheenColor = new THREE.Color(color).lerp(new THREE.Color('#fff'), 0.4); }
  return skin(m, name);
};
const blood = (l: Look) => new THREE.Color(l.skin).multiply(new THREE.Color(0.075, 0.02, 0.012));   // some light goes through skin, so it stays warm in the shade
const fleshOf = (l: Look) => skin(new THREE.MeshPhysicalMaterial({ emissive: blood(l), color: l.skin, roughness: 0.5, sheen: 0.3, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ff9a7a') }), 'skin');
let pores: THREE.Texture | undefined;
const faceOf = (l: Look, map: THREE.Texture) => {
  if (!pores) { pores = surface('skin').clone(); pores.repeat.set(7, 4); }
  const m = new THREE.MeshPhysicalMaterial({ emissive: blood(l), map, normalMap: pores, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.6, sheen: 0.3, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ff9a7a') }); m.defines = { ...m.defines, SURFACE: '' };
  return m;
};
const hairOf = (l: Look) => skin(new THREE.MeshPhysicalMaterial({ color: l.hairColor, roughness: 0.55, sheen: 0.4, sheenRoughness: 0.35, sheenColor: new THREE.Color(l.hairColor).lerp(new THREE.Color('#fff'), 0.35), side: THREE.DoubleSide }), 'hair');
const liningOf = (l: Look) => skin(mat(l.inner ?? '#f1ebe0', { roughness: 0.92, side: THREE.DoubleSide }), 'cotton');
const shoeOf = (l: Look) => skin(new THREE.MeshPhysicalMaterial({ color: l.shoes, roughness: 0.6 }), 'leather');
const dark = () => new THREE.MeshPhysicalMaterial({ color: '#0b0c10', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02 });
const eyeball = (map: THREE.Texture) => new THREE.MeshPhysicalMaterial({ map, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.02 });
const screen = () => new THREE.MeshBasicMaterial({ color: '#b9d2ff' });

/** One of everything people wear, on next to nothing. While it is in the scene, the shaders are made together with all the others, long before there are people. Later each of them would hold up the page. */
export function* wardrobe(): Steps<Rig> {
  const look = CAST[0], root = new THREE.Bone(), bit = new THREE.BoxGeometry(0.01, 0.01, 0.01), any = new THREE.DataTexture(new Uint8Array(4).fill(255), 1, 1); any.needsUpdate = true;
  for (const m of [fleshOf(look), faceOf(look, any), hairOf(look), cloth(look.legs), cloth(['leather', look.shoes]), liningOf(look), shoeOf(look), dark(), eyeball(any), screen(), mat(look.shoes)]) root.add(mesh(bit, m));
  return yield* rig(root, []);
}

export type Pose = 'idle' | 'wave' | 'phone' | 'film' | 'talk';
export interface Acting { bodyYaw: number; gazeYaw: number; gazePitch: number; speed: number; pose: Pose }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Person {
  /** What is drawn. */
  drawn!: Rig;
  /** The joints. They are not part of the scene. */
  root: THREE.Bone;
  height: number;
  /** where the eyes really point, in the world */
  yaw = 0; pitch = 0; bodyYaw = 0;
  private bones: THREE.Bone[] = [];
  private headYaw = 0; private stride = 0; private pace = 0;
  private spine: THREE.Bone; private head: THREE.Bone; private phone!: THREE.Bone; private screen!: THREE.Object3D;
  private eyes: THREE.Bone[] = []; private lids: THREE.Bone[] = [];
  private arms: { s: number; up: THREE.Bone; low: THREE.Bone }[] = []; private legs: { s: number; up: THREE.Bone; low: THREE.Bone; foot: THREE.Bone }[] = [];

  constructor(public look: Look, private seed: number) {
    this.height = 1.72 * (look.height ?? 1);
    this.root = this.joint(); this.spine = this.joint(this.root); this.head = this.joint(this.spine, 0, 1.585, 0.012);
  }
  private joint(on?: THREE.Object3D, x = 0, y = 0, z = 0) { const j = new THREE.Bone(); j.position.set(x, y, z); on?.add(j); this.bones.push(j); return j; }

  /** A person is a lot of work, so they are made limb by limb. Everybody shares the materials in `paints`. */
  *build(paints: Map<string, THREE.Material>): Steps {
    const { look, seed } = this, wide = look.wide ?? 1, flesh = fleshOf(look); yield;
    const faceMat = faceOf(look, yield* faceTexture(look)); yield;
    const top = cloth(look.top), legs = cloth(look.legs), hairMat = hairOf(look), shoe = shoeOf(look), sole = mat('#e9e4da', { roughness: 0.85 }), black = mat('#111318', { roughness: 0.35 });
    const w = (r: number) => r * wide, folds = (k: number, n: number) => (a: number, t: number, y: number) => k * (Math.sin(y * n + Math.sin(a * 2 + seed) * 2.2 + seed) * 0.6 + Math.sin(y * n * 1.9 + a * 3 + seed * 2) * 0.4) * Math.sin(Math.PI * clamp(t, 0.04, 0.96));

    // trunk: hips, garment with a ribbed hem and collar, neck
    const slim = look.slim ? 0.9 : 1;
    this.spine.add(mesh(tube([{ y: 0.79, rx: w(0.03), rz: w(0.05) }, { y: 0.812, rx: w(0.08), rz: w(0.078) }, { y: 0.87, rx: w(0.135), rz: w(0.1) }, { y: 1.0, rx: w(0.14), rz: w(0.1) }], { rows: 12 }), legs));
    const { cut } = look, S = 36, F = S / 2, open = cut === 'jacket', collar = open || cut === 'shirt' || cut === 'zip', inner = liningOf(look);
    /** the garment, `grow` metres wider */
    const trunk = (grow = 0) => tube(([
      [0.862, 0.158, 0.114], [0.87, 0.168, 0.125], [0.9, 0.169, 0.127], [0.93, 0.174, 0.13], [1.05, 0.158 * slim, 0.118], [1.2, 0.17 * slim, 0.122, 0.004], [1.31, 0.185 * slim, 0.118, 0.002], [1.365, 0.184 * slim, 0.1, -0.006], [1.4, 0.15 * slim, 0.084, -0.01],
      ...(cut ? [[1.424, 0.105 / wide, 0.077 / wide, -0.012], [1.44, 0.083 / wide, 0.071 / wide, -0.009], [1.448, 0.079 / wide, 0.069 / wide, -0.008], [1.446, 0.072 / wide, 0.063 / wide, -0.008], [1.43, 0.07 / wide, 0.061 / wide, -0.008]] : [[1.428, 0.1 / wide, 0.074 / wide, -0.012], [1.45, 0.07 / wide, 0.066 / wide, -0.01], [1.475, 0.064 / wide, 0.062 / wide, -0.006], [1.47, 0.056 / wide, 0.055 / wide, -0.006]]),
    ] as [number, number, number, number?][]).map(([y, rx, rz, z = 0]) => ({ y, rx: w(rx) + grow, rz: w(rz) + grow, z })), { seg: S, rows: 46, fold: (a, t, y) => folds(0.005, 34)(a, t, y) * (1 - ramp(1.15, 1.35, y)) }), body = trunk(), ahead = (i: number, k: number) => i >= F - k && i < F + k;
    this.spine.add(mesh(open ? part(body, S, i => !ahead(i, 2)) : body, top)); yield;
    if (cut === 'stripes') this.spine.add(mesh(part(tube([0.92, 0.985, 1.05, 1.115, 1.18, 1.245, 1.31].map((y, i) => ({ y, rx: w([0.1735, 0.167, 0.158, 0.162, 0.168, 0.176, 0.185][i] * (i > 1 ? slim : 1)) + 0.0045, rz: w([0.13, 0.125, 0.118, 0.1195, 0.1215, 0.1215, 0.118][i]) + 0.0045, z: i > 3 ? 0.003 : 0 })), { seg: S, rows: 24, fold: (a, t, y) => folds(0.005, 34)(a, t, y) * (1 - ramp(1.15, 1.35, y)) }), S, (_, __, row) => row % 4 < 2), inner));
    if (cut === 'hoodie') {
      this.spine.add(mesh(hoodGeometry(), top), mesh(part(trunk(0.006), S, (i, y) => ahead(i, 5) && y > 0.945 && y < 1.1), top));   // with a pocket across the belly
      for (const e of [-1, 1]) this.spine.add(rod(v3(e * 0.026, 1.428, 0.079), v3(e * 0.03, 1.38, w(0.105)), 0.003, inner), rod(v3(e * 0.03, 1.38, w(0.105)), v3(e * 0.033, 1.29 - e * 0.012, w(0.131)), 0.003, inner));
    }
    if (open) {
      this.spine.add(mesh(part(trunk(-0.007), S, i => ahead(i, 4)), inner));
      for (const i of [F - 2, F + 2]) this.spine.add(mesh(seam(body, S, i, 0.868, 1.42, 0.0045), top));
    }
    if (cut === 'zip') this.spine.add(mesh(seam(body, S, F, 0.868, 1.43, 0.0035), mat('#c9ced8', { metalness: 0.9, roughness: 0.3 })));
    if (cut === 'shirt') { const p = body.attributes.position; for (let y = 0.92, k = F; k < p.count && y < 1.42; k += S + 1) if (p.getY(k) > y) { this.spine.add(mesh(new THREE.SphereGeometry(0.0055, 8, 6).scale(1, 1, 0.5), inner, p.getX(k), p.getY(k), p.getZ(k) + 0.002, false)); y = p.getY(k) + 0.075; } }
    if (collar) this.spine.add(mesh(part(tube([{ y: 1.43, rx: 0.079, rz: 0.069, z: -0.008 }, { y: 1.462, rx: 0.071, rz: 0.066, z: -0.008 }, { y: 1.476, rx: 0.073, rz: 0.069, z: -0.01 }, { y: 1.466, rx: 0.083, rz: 0.079, z: -0.01 }, { y: 1.434, rx: 0.1, rz: 0.09, z: -0.01 }], { seg: S, rows: 14 }), S, i => !ahead(i, open ? 3 : 1)), top));
    yield;
    // the neck, wide enough at its base to fill an open collar
    this.spine.add(mesh(tube(cut ? [{ y: 1.4, rx: 0.1, rz: 0.075, z: -0.012 }, { y: 1.424, rx: 0.08, rz: 0.066, z: -0.012 }, { y: 1.45, rx: 0.06, rz: 0.058, z: -0.011 }, { y: 1.49, rx: 0.051, rz: 0.053, z: -0.007 }, { y: 1.56, rx: 0.052, rz: 0.056 }] : [{ y: 1.4, rx: 0.056, rz: 0.056, z: -0.012 }, { y: 1.47, rx: 0.05, rz: 0.053, z: -0.008 }, { y: 1.56, rx: 0.052, rz: 0.056, z: 0 }]), flesh));
    if (look.bag) {
      const bag = skin(mat(look.bag, { roughness: 0.9 }), 'cotton'), at = -0.12 * wide - 0.055;
      this.spine.add(mesh(box(0.27, 0.4, 0.13, 0.05), bag, 0, 1.17, at), mesh(box(0.21, 0.17, 0.05, 0.022), bag, 0, 1.08, at - 0.07), rod(v3(-0.09, 1.165, at - 0.098), v3(0.09, 1.165, at - 0.098), 0.004, black));
      for (const s of [-1, 1]) this.spine.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3(s * 0.1, 1.36, at + 0.04), v3(s * 0.105, 1.425, -0.02), v3(s * 0.115, 1.37, w(0.105)), v3(s * 0.125, 1.2, w(0.13)), v3(s * 0.15, 1.04, w(0.08)), v3(s * 0.13, 1.0, at + 0.03)]), 40, 0.013, 8), bag));
    }

    for (const s of [-1, 1]) {
      const up = this.joint(this.spine, s * w(0.172) * slim, 1.345, -0.008), low = this.joint(up, 0, -0.265), hand = new THREE.Group();
      up.add(mesh(tube([{ y: 0.026, rx: 0.006, rz: 0.008 }, { y: 0.019, rx: 0.026, rz: 0.034 }, { y: -0.004, rx: w(0.043), rz: w(0.05) }, { y: -0.042, rx: w(0.05), rz: w(0.056) }, { y: -0.09, rx: w(0.053), rz: w(0.057) }, { y: -0.2, rx: w(0.047), rz: w(0.049) }, { y: -0.29, rx: w(0.042), rz: w(0.043) }], { rows: 26, fold: folds(0.004, 48) }), top));
      yield; low.add(mesh(tube([{ y: 0.03, rx: w(0.041), rz: w(0.043) }, { y: -0.05, rx: w(0.043), rz: w(0.045) }, { y: -0.16, rx: 0.037, rz: 0.037 }, { y: -0.2, rx: 0.036, rz: 0.037 }, { y: -0.205, rx: 0.031, rz: 0.032 }, { y: -0.235, rx: 0.031, rz: 0.032 }, { y: -0.236, rx: 0.025, rz: 0.025 }], { rows: 30, fold: folds(0.0035, 60) }), top));
      // hand: palm, four curled fingers and a thumb
      hand.position.y = -0.225;
      hand.add(mesh(tube([{ y: 0.02, rx: 0.02, rz: 0.024 }, { y: -0.03, rx: 0.019, rz: 0.03 }, { y: -0.075, rx: 0.017, rz: 0.041 }, { y: -0.1, rx: 0.013, rz: 0.038 }, { y: -0.108, rx: 0.004, rz: 0.03 }], { seg: 14, rows: 10 }), flesh));
      for (let i = 0; i < 4; i++) { const z = (i - 1.5) * 0.0195, len = [0.92, 1, 0.95, 0.75][i], a = v3(0, -0.096, z), b = v3(-s * 0.008, -0.096 - 0.036 * len, z * 1.02), c = v3(-s * 0.024, -0.096 - 0.064 * len, z); for (const [p, q, r] of [[a, b, 0.0092], [b, c, 0.0082]] as const) { hand.add(rod(p, q, r, flesh), mesh(new THREE.SphereGeometry(r, 8, 6), flesh, q.x, q.y, q.z)); } }
      const t0 = v3(-s * 0.004, -0.035, 0.026), t1 = v3(-s * 0.014, -0.072, 0.05), t2 = v3(-s * 0.022, -0.1, 0.054);
      for (const [p, q, r] of [[t0, t1, 0.0115], [t1, t2, 0.0095]] as const) hand.add(rod(p, q, r, flesh), mesh(new THREE.SphereGeometry(r, 8, 6), flesh, q.x, q.y, q.z));
      low.add(hand);
      this.arms.push({ s, up, low }); yield;

      const leg = this.joint(this.root, s * w(0.078), 0.88), shin = this.joint(leg, 0, -0.41), foot = this.joint(shin, 0, -0.405);
      leg.add(mesh(tube([{ y: 0.045, rx: w(0.045), rz: w(0.05) }, { y: 0.01, rx: w(0.067), rz: w(0.078) }, { y: -0.06, rx: w(0.079), rz: w(0.092) }, { y: -0.25, rx: w(0.066), rz: w(0.074) }, { y: -0.4, rx: w(0.056), rz: w(0.06) }, { y: -0.45, rx: w(0.05), rz: w(0.054) }], { rows: 28, fold: folds(0.0045, 40) }), legs));
      yield; shin.add(mesh(tube([{ y: 0.05, rx: w(0.05), rz: w(0.054) }, { y: 0, rx: w(0.056), rz: w(0.06) }, { y: -0.12, rx: w(0.056), rz: w(0.062), z: -0.006 }, { y: -0.3, rx: w(0.05), rz: w(0.056) }, { y: -0.395, rx: w(0.055), rz: w(0.068), z: 0.011 }, { y: -0.4, rx: w(0.052), rz: w(0.064), z: 0.011 }], { rows: 34, fold: (a, t, y) => folds(0.005, 46)(a, t, y) + 0.006 * ramp(-0.28, -0.38, y) * Math.sin(y * 150 + Math.sin(a) * 2) }), legs));
      // shoe: upper, toe cap, laces and a thick sole
      foot.add(mesh(tube([{ y: 0.06, rx: 0.035, rz: 0.038, z: -0.012 }, { y: 0.035, rx: 0.037, rz: 0.045, z: -0.005 }, { y: 0.012, rx: 0.041, rz: 0.064, z: 0.012 }, { y: -0.012, rx: 0.046, rz: 0.108, z: 0.047, p: 2.2 }, { y: -0.028, rx: 0.046, rz: 0.123, z: 0.052, p: 2.3 }, { y: -0.045, rx: 0.045, rz: 0.125, z: 0.052, p: 2.3 }], { rows: 14 }), shoe));
      foot.add(mesh(tube([{ y: -0.036, rx: 0.047, rz: 0.128, z: 0.052, p: 2.4 }, { y: -0.04, rx: 0.051, rz: 0.133, z: 0.052, p: 2.4 }, { y: -0.062, rx: 0.051, rz: 0.133, z: 0.052, p: 2.4 }, { y: -0.065, rx: 0.046, rz: 0.127, z: 0.052, p: 2.4 }, { y: -0.065, rx: 0.001, rz: 0.001, z: 0.052 }], { rows: 10 }), sole));
      for (let i = 0; i < 4; i++) foot.add(rod(v3(-0.02, 0.0105 - i * 0.0055, 0.087 + i * 0.018), v3(0.02, 0.0105 - i * 0.0055, 0.087 + i * 0.018), 0.0032, sole));
      this.legs.push({ s, up: leg, low: shin, foot }); yield;
    }

    // head
    this.head.scale.setScalar(1.13);
    headGeo ??= headGeometry();
    this.head.add(mesh(headGeo, faceMat)); yield;
    for (const s of [-1, 1]) this.head.add(mesh(earGeometry(s), flesh, s * 0.0755, 0.002, -0.008));
    yield; if (look.hair !== 'bald') this.head.add(mesh(hairGeometry(look.hair), look.hair === 'beanie' ? cloth(['knit', look.hat ?? '#c8442e']) : hairMat));
    yield; if (look.hair === 'long') this.head.add(mesh(tube([{ y: 0.05, rx: 0.075, rz: 0.05, z: -0.045 }, { y: -0.03, rx: 0.088, rz: 0.056, z: -0.05 }, { y: -0.12, rx: 0.088, rz: 0.045, z: -0.058 }, { y: -0.2, rx: 0.076, rz: 0.032, z: -0.07 }, { y: -0.235, rx: 0.05, rz: 0.012, z: -0.075 }], { seg: 56, fold: a => 0.0035 * Math.sin(a * 13) + 0.002 * Math.sin(a * 29) }), hairMat));
    if (look.hair === 'bun') { const b = mesh(new THREE.SphereGeometry(0.045, 32, 24), hairMat, 0, 0.1, -0.082); b.scale.set(1, 0.9, 0.9); this.head.add(b); }
    if (look.shades || look.glasses) {
      const rim = mat('#17181c', { roughness: 0.3 }), glass = look.shades ? dark() : null;
      for (const s of [-1, 1]) {
        const r = mesh(new THREE.TorusGeometry(0.0215, 0.0024, 6, 28), rim, s * 0.032, 0.011, 0.0935); r.scale.y = 0.88; r.rotation.y = s * 0.12; this.head.add(r);
        if (glass) { const g = mesh(new THREE.SphereGeometry(0.0215, 32, 16), glass, s * 0.032, 0.011, 0.0925); g.scale.set(1, 0.88, 0.16); g.rotation.y = s * 0.12; this.head.add(g); }
        this.head.add(rod(v3(s * 0.053, 0.016, 0.089), v3(s * 0.08, 0.014, -0.004), 0.0022, rim));
      }
      this.head.add(rod(v3(-0.011, 0.015, 0.095), v3(0.011, 0.015, 0.095), 0.0024, rim));
    }
    yield; const ball = new THREE.SphereGeometry(0.0145, 20, 14).rotateX(Math.PI / 2), white = eyeball(eyeTexture(look.eyes ?? '#5a3a22'));
    for (const s of [-1, 1]) {
      const eye = this.joint(this.head, s * 0.0305, 0.0145, 0.0655), lid = this.joint(this.head, s * 0.0305, 0.0145, 0.0655);
      eye.add(mesh(ball, white, 0, 0, 0, false));
      const lash = mesh(new THREE.TorusGeometry(0.0157, 0.0009, 6, 28, Math.PI), black, 0, 0.0035, 0, false); lash.rotation.x = Math.PI / 2;
      const lower = mesh(new THREE.SphereGeometry(0.0154, 18, 7, 0, Math.PI * 2, Math.PI * 0.68, Math.PI * 0.32), flesh, eye.position.x, eye.position.y, eye.position.z);
      lid.add(mesh(new THREE.SphereGeometry(0.0158, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.43), flesh), lash);
      this.head.add(lower); this.eyes.push(eye); this.lids.push(lid);
    }
    // phone, held in the right hand
    this.phone = this.joint(this.arms[0].low, 0.032, -0.3, 0.022);
    this.phone.add(mesh(box(0.012, 0.15, 0.074, 0.006), mat('#22252d', { roughness: 0.4 })), mesh(box(0.004, 0.142, 0.067, 0.0015), screen(), 0.0055, 0, 0, false));
    yield; this.drawn = yield* rig(this.root, this.bones.slice(1), paints); this.screen = this.drawn.children.find(c => (c as THREE.Mesh).material instanceof THREE.MeshBasicMaterial)!;
    this.root.scale.setScalar(look.height ?? 1);
  }

  /** Jump straight to a pose, without easing into it. */
  snap(a: Acting) { this.bodyYaw = a.bodyYaw; this.headYaw = this.yaw = a.gazeYaw; this.pitch = a.gazePitch; this.act(a, 0, 1); }

  act(a: Acting, t: number, dt: number) {
    const k = damp(6, dt), slow = damp(4, dt), time = t + this.seed * 7.3;
    this.bodyYaw += wrap(a.bodyYaw - this.bodyYaw) * slow;
    // the eyes jump first, the head follows, the neck has its limits
    this.yaw += wrap(a.gazeYaw - this.yaw) * damp(14, dt); this.pitch = lerp(this.pitch, a.gazePitch, damp(12, dt));
    const neck = clamp(wrap(this.yaw - this.bodyYaw), -1.25, 1.25);
    this.headYaw = lerp(this.headYaw, neck * 0.92, damp(7, dt));
    this.head.rotation.order = 'YXZ'; this.head.rotation.set(this.pitch * 0.75, this.headYaw, Math.sin(time * 0.6) * 0.025);
    const ex = clamp(neck - this.headYaw, -0.5, 0.5), shut = time % 3.7 < 0.13 ? 1 : 0;
    for (const e of this.eyes) e.rotation.set(clamp(this.pitch * 0.4, -0.3, 0.35), ex, 0);
    for (const l of this.lids) l.rotation.x = lerp(l.rotation.x, shut ? 1.0 : -0.2 + (this.seed % 3) * 0.05 + Math.max(this.pitch, 0) * 0.75, damp(40, dt));

    this.pace = lerp(this.pace, a.speed, k); this.stride += this.pace * dt * 4.6;
    const swing = Math.min(this.pace, 1.2) * 0.52, sway = Math.sin(time * 0.9) * 0.012;
    this.root.rotation.y = this.bodyYaw;
    this.spine.position.y = this.pace > 0.05 ? -0.012 + 0.012 * Math.cos(this.stride * 2) : Math.sin(time * 1.6) * 0.0025;
    this.spine.rotation.set(swing * 0.05, -Math.sin(this.stride) * swing * 0.16, sway * (1 - Math.min(this.pace * 2, 1)));
    for (const l of this.legs) {
      const ph = this.stride + (l.s > 0 ? Math.PI : 0), hip = -Math.sin(ph) * swing, knee = Math.max(0, Math.cos(ph)) * swing * 1.5 + 0.03;
      l.up.rotation.x = hip; l.low.rotation.x = knee; l.foot.rotation.x = -hip - knee + Math.max(0, -Math.sin(ph)) * swing * 0.35; l.up.rotation.z = l.s * 0.035;
    }
    const film = a.pose === 'film';
    this.screen.visible = a.pose === 'phone' || film; this.phone.scale.setScalar(this.screen.visible ? 1 : 1e-4);
    this.phone.rotation.z = film ? Math.PI / 2 : 0; this.phone.position.set(film ? 0 : 0.032, film ? -0.335 : -0.3, 0.022);
    for (const m of this.arms) {
      const ph = this.stride + (m.s > 0 ? 0 : Math.PI), right = m.s < 0;
      let x = -Math.sin(ph) * swing * 0.8, z = m.s * 0.13, ex2 = -0.18 - swing * 0.4, ez = 0, y = 0;
      if (a.pose === 'phone' && right) { x = -0.5; z = m.s * 0.1; ex2 = -1.75; y = 0.45; }
      if (a.pose === 'film' && right) { x = -1.2; z = m.s * 0.05; ex2 = -0.6; y = 0.3; }
      if (a.pose === 'wave' && right) { x = -0.25; z = m.s * 2.05; ex2 = 0; ez = m.s * (0.75 + Math.sin(time * 9) * 0.38); }
      if (a.pose === 'talk') { x = -0.35 - 0.2 * Math.sin(time * 1.7 + m.s); ex2 = -1.1 - 0.35 * Math.sin(time * 2.3 + m.s * 2); y = -m.s * 0.25; }
      m.up.rotation.order = 'YXZ';
      m.up.rotation.set(lerp(m.up.rotation.x, x, k), lerp(m.up.rotation.y, y, k), lerp(m.up.rotation.z, z, k));
      m.low.rotation.set(lerp(m.low.rotation.x, ex2, k), 0, lerp(m.low.rotation.z, ez, damp(20, dt)));
    }
  }
}

export const CAST: Look[] = [
  { skin: '#c98d68', hair: 'long', hairColor: '#4a2c1c', top: ['knit', '#f2b632'], legs: ['denim', '#6a82a8'], shoes: '#f3efe6', height: 0.97, wide: 0.93, slim: true, lips: '#a8483f' },
  { skin: '#7c4e33', hair: 'short', hairColor: '#16110f', top: ['cotton', '#f4efe4'], cut: 'stripes', inner: '#2f5b8f', legs: ['cotton', '#4a5a45'], shoes: '#2d2a2a', height: 1.05, wide: 1.05, stubble: 0.35, bag: '#d8593a' },
  { skin: '#e3b292', hair: 'beanie', hairColor: '#8a5a34', eyes: '#4d7390', top: ['denim', '#8ba3c4'], cut: 'jacket', legs: ['cotton', '#c8ab7c'], shoes: '#7b4a2c', height: 1.03, stubble: 0.3, hat: '#e0523a' },
  { skin: '#5c3826', hair: 'curly', hairColor: '#1c1411', top: ['cotton', '#4fa89c'], cut: 'hoodie', legs: ['denim', '#39465e'], shoes: '#e6d9c2', height: 0.98, wide: 0.95, slim: true },
  { skin: '#d9a27e', hair: 'short', hairColor: '#b9b4ac', eyes: '#5b7a6a', top: ['leather', '#7a4527'], cut: 'jacket', inner: '#e6dcc8', legs: ['cotton', '#3b4256'], shoes: '#3a241a', height: 1.02, wide: 1.1, glasses: true },
  { skin: '#e8bfa2', hair: 'bun', hairColor: '#a5542a', eyes: '#4f7d58', top: ['cotton', '#d6758b'], cut: 'crew', legs: ['denim', '#7f97b8'], shoes: '#f3efe6', height: 0.95, wide: 0.92, slim: true, bag: '#3d5a86' },
  { skin: '#a86f4b', hair: 'bald', hairColor: '#231813', top: ['knit', '#8d96a8'], legs: ['denim', '#566c8e'], shoes: '#c9c2b4', height: 1.06, wide: 1.1, stubble: 0.75 },
  { skin: '#d6a17a', hair: 'long', hairColor: '#17120f', top: ['cotton', '#6c5bb0'], cut: 'shirt', legs: ['cotton', '#d8cdb8'], shoes: '#22242c', height: 0.96, wide: 0.93, slim: true, glasses: true },
  { skin: '#c48a62', hair: 'short', hairColor: '#2a1b12', top: ['leather', '#33343b'], cut: 'zip', legs: ['denim', '#4e6284'], shoes: '#efe9dd', height: 1.03, shades: true, stubble: 0.45 },
];
