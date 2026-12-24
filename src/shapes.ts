import * as THREE from 'three';

/*
 * Every set is put together from thousands of small parts. These helpers do that quickly, and they keep corners that
 * several triangles share only once: a graphics card without memory of its own spends most of its time fetching them.
 */

type Numbers = Float32Array | Uint16Array | Uint32Array;
const numbers = (geo: THREE.BufferGeometry, name: string) => geo.attributes[name].array as Float32Array;

/** A copy of a shape, moved, turned and scaled. It keeps the attributes in `names`; missing ones are zero. */
export function moved(geo: THREE.BufferGeometry, m: THREE.Matrix4, names = ['position', 'normal', 'uv']) {
  const out = new THREE.BufferGeometry(), n = geo.attributes.position.count, e = m.elements, k = new THREE.Matrix3().getNormalMatrix(m).elements;
  for (const name of names) {
    const size = name === 'uv' ? 2 : 3, a = geo.attributes[name] ? numbers(geo, name).slice() : new Float32Array(n * size);
    if (name === 'position') for (let i = 0; i < a.length; i += 3) {
      const x = a[i], y = a[i + 1], z = a[i + 2];
      a[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; a[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; a[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    } else if (name === 'normal') for (let i = 0; i < a.length; i += 3) {
      const x = a[i], y = a[i + 1], z = a[i + 2], u = k[0] * x + k[3] * y + k[6] * z, v = k[1] * x + k[4] * y + k[7] * z, w = k[2] * x + k[5] * y + k[8] * z, l = 1 / (Math.sqrt(u * u + v * v + w * w) || 1);
      a[i] = u * l; a[i + 1] = v * l; a[i + 2] = w * l;
    }
    out.setAttribute(name, new THREE.BufferAttribute(a, size));
  }
  return out.setIndex(geo.index);
}

/** Box-projected texture coordinates in metres, so every part of a model shows the same size of grain. Gives a new shape. */
export function project(geo: THREE.BufferGeometry, scale: THREE.Vector3) {
  const p = numbers(geo, 'position'), n = numbers(geo, 'normal'), src = geo.index?.array, count = src ? src.length : p.length / 3, { x: sx, y: sy, z: sz } = scale;
  const seen = new Int32Array(p.length).fill(-1), from = new Uint32Array(Math.min(count, p.length)), idx = new Uint32Array(count), side = new Uint8Array(from.length), t = [0, 0, 0];
  let used = 0;
  for (let i = 0; i + 2 < count; i += 3) {
    for (let j = 0; j < 3; j++) t[j] = (src ? src[i + j] : i + j) * 3;
    const [a, b, c] = t, ux = (p[b] - p[a]) * sx, uy = (p[b + 1] - p[a + 1]) * sy, uz = (p[b + 2] - p[a + 2]) * sz, vx = (p[c] - p[a]) * sx, vy = (p[c + 1] - p[a + 1]) * sy, vz = (p[c + 2] - p[a + 2]) * sz;
    const x = Math.abs(uy * vz - uz * vy), y = Math.abs(uz * vx - ux * vz), z = Math.abs(ux * vy - uy * vx), k = x > y && x > z ? 0 : y > z ? 1 : 2;   // the direction this triangle faces
    for (let j = 0; j < 3; j++) { let at = seen[t[j] + k]; if (at < 0) { at = seen[t[j] + k] = used; from[used] = t[j]; side[used++] = k; } idx[i + j] = at; }
  }
  const pos = new Float32Array(used * 3), nor = new Float32Array(used * 3), uv = new Float32Array(used * 2);
  for (let i = 0; i < used; i++) {
    const f = from[i], k = side[i], x = p[f], y = p[f + 1], z = p[f + 2];
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; nor[i * 3] = n[f]; nor[i * 3 + 1] = n[f + 1]; nor[i * 3 + 2] = n[f + 2];
    uv[i * 2] = k === 0 ? z * sz : x * sx; uv[i * 2 + 1] = k === 1 ? z * sz : y * sy;
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('normal', new THREE.BufferAttribute(nor, 3)).setAttribute('uv', new THREE.BufferAttribute(uv, 2)).setIndex(new THREE.BufferAttribute(idx, 1));
}

/** Many shapes as one. All need the same attributes. */
export function merge(geos: THREE.BufferGeometry[]) {
  let corners = 0, total = 0, at = 0, base = 0;
  for (const g of geos) { const n = g.attributes.position.count; corners += n; total += g.index?.count ?? n; }
  const out = new THREE.BufferGeometry(), idx: Numbers = corners > 65535 ? new Uint32Array(total) : new Uint16Array(total);
  for (const [name, { itemSize }] of Object.entries(geos[0].attributes)) {
    const all = new Float32Array(corners * itemSize); let to = 0;
    for (const g of geos) { const a = numbers(g, name); all.set(a, to); to += a.length; }
    out.setAttribute(name, new THREE.BufferAttribute(all, itemSize));
  }
  for (const g of geos) { const n = g.attributes.position.count, own = g.index?.array; if (own) for (let i = 0; i < own.length; i++) idx[at++] = own[i] + base; else for (let i = 0; i < n; i++) idx[at++] = base + i; base += n; }
  return out.setIndex(new THREE.BufferAttribute(idx, 1));
}
