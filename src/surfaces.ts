import * as THREE from 'three';

/**
 * Real-looking surfaces, computed once in the browser. Each one starts as a tiling height field and becomes
 * a normal map, a roughness map and a wear map (a multiplier on the colour). All are laid out in metres.
 */
const N = 512;
type Field = Float32Array;
export interface Surface { normal: THREE.Texture; rough: THREE.Texture; wear: THREE.Texture; strength: number; coatStrength: number }

const mod = (a: number, n: number) => ((a % n) + n) % n;
const sat = (x: number) => Math.min(1, Math.max(0, x));
const step = (a: number, b: number, x: number) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const hash = (x: number, y: number, s: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + 11, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Tiling value noise with px by py cells, 0..1 */
function noise(px: number, py: number, seed: number): Field {
  const f = new Float32Array(N * N), grid = new Float32Array(px * py);
  for (let y = 0; y < py; y++) for (let x = 0; x < px; x++) grid[y * px + x] = hash(x, y, seed);
  for (let y = 0; y < N; y++) {
    const v = y / N * py, y0 = Math.floor(v), fy = v - y0, sy = fy * fy * (3 - 2 * fy), a = y0 % py * px, b = (y0 + 1) % py * px;
    for (let x = 0; x < N; x++) {
      const u = x / N * px, x0 = Math.floor(u), fx = u - x0, sx = fx * fx * (3 - 2 * fx), c = x0 % px, d = (x0 + 1) % px;
      const p = grid[a + c] + (grid[a + d] - grid[a + c]) * sx, q = grid[b + c] + (grid[b + d] - grid[b + c]) * sx;
      f[y * N + x] = p + (q - p) * sy;
    }
  }
  return f;
}
function fbm(px: number, py: number, octaves: number, seed: number): Field {
  const out = new Float32Array(N * N);
  let amp = 0.5, sum = 0;
  for (let o = 0; o < octaves && px << o <= N && py << o <= N; o++) { const f = noise(px << o, py << o, seed + o); for (let i = 0; i < out.length; i++) out[i] += f[i] * amp; sum += amp; amp *= 0.5; }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
/** Tiling cells: distance to the nearest point, gap to the second nearest, and a random number per cell. */
function cells(n: number, seed: number) {
  const f1 = new Float32Array(N * N), gap = new Float32Array(N * N), id = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * n, v = y / N * n, cx = Math.floor(u), cy = Math.floor(v);
    let a = 9, b = 9, k = 0;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const gx = mod(cx + i, n), gy = mod(cy + j, n), dx = cx + i + hash(gx, gy, seed) - u, dy = cy + j + hash(gx, gy, seed + 1) - v, d = Math.sqrt(dx * dx + dy * dy);
      if (d < a) { b = a; a = d; k = hash(gx, gy, seed + 2); } else if (d < b) b = d;
    }
    const i = y * N + x; f1[i] = a; gap[i] = b - a; id[i] = k;
  }
  return { f1, gap, id };
}
/** Fine hairline scratches, 0..1 */
function scratches(count: number, seed: number, long = 120): Field {
  const f = new Float32Array(N * N);
  for (let s = 0; s < count; s++) {
    let x = hash(s, 1, seed) * N, y = hash(s, 2, seed) * N, a = hash(s, 3, seed) * 6.283;
    const len = 15 + hash(s, 4, seed) * long, bend = (hash(s, 5, seed) - 0.5) * 0.012, depth = 0.25 + hash(s, 6, seed) ** 3 * 0.75;
    for (let i = 0; i < len; i++) { f[(mod(y, N) | 0) * N + (mod(x, N) | 0)] = depth * Math.sin(i / len * Math.PI); x += Math.cos(a); y += Math.sin(a); a += bend; }
  }
  return f;
}
const field = (fn: (x: number, y: number, i: number) => number): Field => { const f = new Float32Array(N * N); for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) f[i] = fn(x, y, i); return f; };

function texture(data: Uint8Array<ArrayBuffer>, tile: number) {
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / tile, 1 / tile);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
const grey = (f: Field, tile: number) => { const d = new Uint8Array(N * N * 4); for (let i = 0; i < f.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = sat(f[i]) * 255; d[i * 4 + 3] = 255; } return texture(d, tile); };
function normals(h: Field, tile: number, k: number) {
  const d = new Uint8Array(N * N * 4);
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const dx = (h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N]) * k, dy = (h[(y + 1) % N * N + x] - h[(y + N - 1) % N * N + x]) * k, l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
    d[i * 4] = 127.5 - dx * l; d[i * 4 + 1] = 127.5 - dy * l; d[i * 4 + 2] = 127.5 + l; d[i * 4 + 3] = 255;
  }
  return texture(d, tile);
}
/** tile: size in metres. bump: how deep the relief is. */
const build = (tile: number, bump: number, h: Field, rough: Field, wear: Field, strength = 1, coatStrength = 0): Surface =>
  ({ normal: normals(h, tile, bump), rough: grey(rough, tile), wear: grey(wear, tile), strength, coatStrength });

let sheeted: THREE.Texture | null = null;
/** Four patterns in one picture, for the shaders that paint the ground: clouds, fine grain, scratches and the gaps between cells. */
export function sheet() {
  if (sheeted) return sheeted;
  const cloud = fbm(4, 4, 7, 2), fine = fbm(80, 80, 3, 5), s = scratches(200, 3, 240), c = cells(34, 9), d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { d[i * 4] = sat((cloud[i] - 0.5) * 1.7 + 0.5) * 255; d[i * 4 + 1] = sat((fine[i] - 0.5) * 1.6 + 0.5) * 255; d[i * 4 + 2] = s[i] * 255; d[i * 4 + 3] = sat(c.gap[i] * 1.6) * 255; }
  sheeted = texture(d, 1); sheeted.anisotropy = 16;
  return sheeted;
}

const RECIPES = {
  /** Sprayed lacquer: faint orange peel, hairline scratches, a little dust. */
  paint() {
    const peel = fbm(70, 70, 2, 1), dirt = fbm(4, 4, 6, 5), s = scratches(170, 9);
    return build(0.7, 0.45, field((_, __, i) => peel[i] - s[i] * 0.3), field((_, __, i) => 0.62 + step(0.45, 0.75, dirt[i]) * 0.3 + s[i] * 0.35), field((_, __, i) => 1 - step(0.5, 0.85, dirt[i]) * 0.16 - s[i] * 0.07), 0.3, 0.12);
  },
  /** Injection-moulded plastic: a pebbled skin that is shiny where it has been touched. */
  plastic() {
    const c = cells(74, 3), soft = fbm(5, 5, 5, 2), s = scratches(120, 4, 60);
    return build(0.28, 2.4, field((_, __, i) => step(0, 0.35, c.gap[i]) * 0.8 - s[i] * 0.4), field((_, __, i) => 0.72 + soft[i] * 0.34 - s[i] * 0.1), field((_, __, i) => 0.86 + soft[i] * 0.18 + s[i] * 0.25), 0.55);
  },
  /** Turned or brushed metal: long fine lines and dull fingerprints. */
  metal() {
    const a = noise(4, 512, 1), b = noise(9, 256, 2), c = noise(2, 128, 3), dirt = fbm(5, 5, 5, 6), s = scratches(60, 8);
    const line = field((_, __, i) => a[i] * 0.5 + b[i] * 0.3 + c[i] * 0.2);
    return build(0.35, 1.5, field((_, __, i) => line[i] - s[i] * 0.5), field((_, __, i) => 0.42 + line[i] * 0.4 + step(0.45, 0.8, dirt[i]) * 0.4), field((_, __, i) => 0.7 + line[i] * 0.32 - step(0.55, 0.85, dirt[i]) * 0.2), 0.45);
  },
  /** Tyre rubber: matt, gritty, with pale dust in the low parts. */
  rubber() {
    const f = fbm(64, 64, 4, 3), dust = fbm(5, 5, 6, 8), pits = cells(40, 5);
    return build(0.4, 3.5, field((_, __, i) => f[i] + step(0, 0.3, pits.f1[i]) * 0.25), field((_, __, i) => 0.8 + f[i] * 0.2), field((_, __, i) => 0.42 + step(0.42, 0.78, dust[i]) * 0.58), 0.8);
  },
  /** Raw blue-jeans twill: diagonal ribs, white threads showing through, worn patches. */
  denim() {
    const slub = noise(128, 12, 4), fade = fbm(3, 3, 5, 7), fuzz = noise(256, 256, 1);
    const rib = field((x, y) => 0.5 + 0.5 * Math.sin((x + y * 2) / N * Math.PI * 2 * 48)), warp = field(x => 0.5 + 0.5 * Math.sin(x / N * Math.PI * 2 * 96));
    return build(0.16, 1.6, field((_, __, i) => rib[i] * 0.6 + warp[i] * 0.25 + fuzz[i] * 0.3), field(() => 1), field((_, __, i) => 0.42 + rib[i] * 0.26 + slub[i] * 0.2 + fuzz[i] * 0.12 + step(0.3, 0.8, fade[i]) * 0.13), 1);
  },
  /** Knitted wool: rows of V-shaped stitches. */
  knit() {
    const W = 26, H = 30, fuzz = fbm(128, 128, 2, 2);
    const h = field((x, y, i) => { const u = x / N * W, c = u % 1, v = y / N * H + Math.abs(c - 0.5) * 1.5, r = v % 1; return Math.sin(Math.PI * Math.min(1, Math.abs(c - 0.5) * 2.1 + 0.08)) * 0.6 * Math.sin(Math.PI * r) ** 0.6 + step(0, 0.35, Math.abs(c - 0.5)) * step(0.5, 0.36, Math.abs(c - 0.5)) * 0.4 + fuzz[i] * 0.16; });
    return build(0.2, 4, h, field(() => 1), field((_, __, i) => 0.42 + h[i] * 0.55 + fuzz[i] * 0.12), 1);
  },
  /** Cotton: a plain weave with uneven threads. */
  cotton() {
    const s1 = noise(160, 10, 1), s2 = noise(10, 160, 2), fuzz = noise(256, 256, 3), soft = fbm(3, 3, 4, 9);
    const h = field((x, y, i) => { const a = Math.sin(x / N * Math.PI * 160), b = Math.sin(y / N * Math.PI * 160); return 0.5 + 0.25 * a * b + s1[i] * 0.3 + s2[i] * 0.3 + fuzz[i] * 0.15; });
    return build(0.14, 1.3, h, field(() => 1), field((_, __, i) => 0.62 + h[i] * 0.22 + soft[i] * 0.16), 0.9);
  },
  /** Creased leather. */
  leather() {
    const c = cells(44, 6), big = cells(9, 8), f = fbm(6, 6, 5, 3);
    const h = field((_, __, i) => step(0, 0.22, c.gap[i]) * 0.6 + step(0, 0.1, big.gap[i]) * 0.5 + f[i] * 0.3);
    return build(0.22, 3, h, field((_, __, i) => 1.05 - h[i] * 0.4), field((_, __, i) => 0.5 + h[i] * 0.36), 0.8);
  },
  /** Skin: pores and very fine creases. */
  skin() {
    const c = cells(90, 2), f = fbm(12, 12, 5, 4), tone = fbm(4, 4, 5, 6);
    return build(0.09, 1.5, field((_, __, i) => step(0, 0.4, c.gap[i]) * 0.5 + f[i] * 0.6), field((_, __, i) => 0.72 + f[i] * 0.4), field((_, __, i) => 0.88 + tone[i] * 0.16), 0.5);
  },
  /** Hair: strands along v, gathered in locks. */
  hair() {
    const a = noise(256, 3, 1), b = noise(90, 4, 2), lock = noise(22, 3, 3);
    const h = field((_, __, i) => a[i] * 0.45 + b[i] * 0.4 + lock[i] * 0.6);
    return build(0.16, 3, h, field((_, __, i) => 0.7 + a[i] * 0.3), field((_, __, i) => 0.3 + h[i] * 0.55), 1);
  },
  /** Corrugated board seen from outside: soft flutes and paper fibres. */
  card() {
    const fibre = noise(40, 256, 3), f = fbm(8, 8, 6, 5), flute = field((x) => Math.sin(x / N * Math.PI * 2 * 24));
    return build(0.3, 1, field((_, __, i) => flute[i] * 0.25 + fibre[i] * 0.35), field(() => 1), field((_, __, i) => 0.78 + fibre[i] * 0.12 + f[i] * 0.12 + flute[i] * 0.02), 0.7);
  },
  /** Tarmac: round stones of many sizes, worn flat, set in bitumen. */
  tarmac() {
    const big = cells(46, 4), mid_ = cells(78, 21), small = cells(128, 6), f = fbm(5, 5, 6, 8), fine = noise(256, 256, 2);
    const dome = (c: { f1: Field; id: Field }, i: number, few: number) => (c.id[i] < few ? 0 : step(0, 0.75, 1 - c.f1[i] / (0.26 + c.id[i] * 0.3)));
    const layer = field((_, __, i) => { const a = dome(big, i, 0.42), b = dome(mid_, i, 0.3) * 0.82, c = dome(small, i, 0.15) * 0.6; return Math.max(a, b, c); });
    const own = field((_, __, i) => (dome(big, i, 0.42) > 0.2 ? big.id[i] : dome(mid_, i, 0.3) > 0.2 ? mid_.id[i] * 0.9 : small.id[i] * 0.75));
    return build(0.62, 2.1, field((_, __, i) => layer[i] + fine[i] * 0.2), field((_, __, i) => 0.76 + layer[i] * 0.16 + f[i] * 0.1), field((_, __, i) => 0.4 + layer[i] * (0.1 + 0.34 * own[i] * own[i]) + f[i] * 0.2 + fine[i] * 0.1), 1);
  },
  /** Painted plaster: the soft orange-peel a roller leaves. */
  plaster() {
    const roll = fbm(46, 46, 3, 4), soft = fbm(3, 3, 5, 6), s = scratches(26, 2, 60);
    return build(0.9, 1.3, field((_, __, i) => roll[i] + soft[i] * 0.4 - s[i] * 0.2), field((_, __, i) => 0.84 + roll[i] * 0.16), field((_, __, i) => 0.9 + (soft[i] - 0.5) * 0.22 + (roll[i] - 0.5) * 0.08 - s[i] * 0.06), 0.55);
  },
  /** Planed wood: long grain with a few knots of colour. */
  wood() {
    const a = noise(48, 2, 3), b = noise(200, 4, 5), warp = fbm(3, 2, 4, 9), pore = noise(256, 20, 7);
    const h = field((x, _, i) => { const r = Math.sin((x / N * 14 + warp[i] * 3.2) * Math.PI * 2) * 0.5 + 0.5; return r * 0.45 + a[i] * 0.3 + b[i] * 0.25; });
    return build(0.6, 1.2, field((_, __, i) => h[i] * 0.6 + pore[i] * 0.4), field((_, __, i) => 0.7 + h[i] * 0.25), field((_, __, i) => 0.62 + h[i] * 0.36 - step(0.75, 0.95, pore[i]) * 0.16), 0.6);
  },
  /** Poured, polished floor: gentle waves, pinholes and scuffs. */
  floor() {
    const cloud = fbm(3, 3, 7, 2), c = cells(26, 9), s = scratches(150, 3, 220), fine = fbm(64, 64, 3, 5);
    const pin = field((_, __, i) => (c.id[i] > 0.8 ? 1 - step(0.03, 0.09, c.f1[i]) : 0));
    return build(2.6, 2, field((_, __, i) => cloud[i] * 1.2 - pin[i] * 0.6 + fine[i] * 0.35 - s[i] * 0.12), field((_, __, i) => 0.62 + (cloud[i] - 0.5) * 0.9 + s[i] * 0.3 + pin[i] * 0.3), field((_, __, i) => 0.84 + (cloud[i] - 0.5) * 0.4 + (fine[i] - 0.5) * 0.2 - pin[i] * 0.22 + s[i] * 0.06), 1);
  },
};
export type SurfaceName = keyof typeof RECIPES;
const made = new Map<SurfaceName, Surface>();
export function surface(name: SurfaceName): Surface {
  let s = made.get(name);
  if (!s) made.set(name, s = RECIPES[name]());
  return s;
}

/** Give a material its surface. Leaves alone anything that already has its own picture on it. */
export function dress(m: THREE.Material) {
  const name = m.userData.surface as SurfaceName | undefined;
  if (!name || m.userData.dressed || !(m instanceof THREE.MeshStandardMaterial)) return;
  m.userData.dressed = true;
  const s = surface(name);
  m.normalMap = s.normal; m.normalScale.setScalar(s.strength * (m.userData.relief ?? 1));
  m.roughnessMap = s.rough; m.roughness = Math.min(1, m.roughness * 1.3);
  m.map = s.wear;
  if (s.coatStrength && m instanceof THREE.MeshPhysicalMaterial && m.clearcoat) { m.clearcoatNormalMap = s.normal; m.clearcoatNormalScale.setScalar(s.coatStrength); m.clearcoatRoughnessMap = s.rough; m.clearcoatRoughness *= 1.4; }
  m.needsUpdate = true;
}

/** Box-projected texture coordinates in metres, so every part of a model shows the same size of grain. */
export function project(geo: THREE.BufferGeometry, scale: THREE.Vector3) {
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i + 2 < p.count; i += 3) {
    a.fromBufferAttribute(p, i).multiply(scale); b.fromBufferAttribute(p, i + 1).multiply(scale); c.fromBufferAttribute(p, i + 2).multiply(scale);
    n.copy(b).sub(a).cross(c.clone().sub(a));
    const x = Math.abs(n.x), y = Math.abs(n.y), z = Math.abs(n.z);
    [a, b, c].forEach((v, k) => { const j = (i + k) * 2; if (x > y && x > z) { uv[j] = v.z; uv[j + 1] = v.y; } else if (y > z) { uv[j] = v.x; uv[j + 1] = v.z; } else { uv[j] = v.x; uv[j + 1] = v.y; } });
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
