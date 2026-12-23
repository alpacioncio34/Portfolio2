import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dress, project, surface, type SurfaceName } from './surfaces';

export type V3 = THREE.Vector3;
export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Where the camera looks, from which angle, and how much of the set must stay in frame. */
export interface Shot { target: V3; az: number; el: number; hw: number; hh: number }

export interface Frame {
  t: number;
  dt: number;
  /** 0 = narrow band on the front page, 1 = full screen */
  focus: number;
  open: boolean;
  /** pointer in the band, -1..1, y up. Eases to 0,0 when the pointer leaves. */
  pointer: THREE.Vector2;
  hovering: boolean;
  ray: THREE.Raycaster;
}

export interface World {
  id: string;
  scene: THREE.Scene;
  home: Shot;
  view: () => Shot;
  update(f: Frame): void;
  enter?(): void;
  leave?(): void;
  /** Get slow things ready in idle moments. Call `compile` when everything is in the scene. */
  prepare?(compile: () => void): void;
  /** Return true to take the drag, otherwise it orbits the camera. */
  grab?(ray: THREE.Raycaster): boolean;
  drag?(ray: THREE.Raycaster): void;
  drop?(): void;
  click?(ray: THREE.Raycaster): void;
  /** true when the pointer is over something that can be used */
  hot?(ray: THREE.Raycaster): boolean;
  /** Draw something extra after the main view (the robot's own camera). */
  overlay?(renderer: THREE.WebGLRenderer, canvasHeight: number): void;
}

export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const $ = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document) => root.querySelector(s) as T;
export const $$ = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document) => [...root.querySelectorAll(s)] as T[];
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Frame-rate independent smoothing factor. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

export function mat(color: THREE.ColorRepresentation, o: THREE.MeshStandardMaterialParameters = {}) {
  return skin(new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...o }), (o.metalness ?? 0) > 0.5 ? 'metal' : 'plastic');
}
/** Say what a material is made of. bake() then gives it the matching texture, unless it has a picture of its own. */
export function skin<T extends THREE.MeshStandardMaterial>(m: T, name: SurfaceName, relief = 1): T {
  if (!m.map && !m.bumpMap && !m.transparent) Object.assign(m.userData, { surface: name, relief });
  return m;
}

/** Lacquered: a coloured base under a clear, glossy coat. */
export function coat(color: THREE.ColorRepresentation, o: THREE.MeshPhysicalMaterialParameters = {}) {
  return skin(new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.07, ...o }), 'paint');
}
/** A lamp. Brighter than white, so it glows. */
export const lamp = (color: THREE.ColorRepresentation, power = 2.4) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });

export function mesh(geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = shadow;
  return o;
}

export const box = (w: number, h: number, d: number, r = 0.04) =>
  new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const cyl = (r1: number, r2: number, h: number, s = 40) => new THREE.CylinderGeometry(r1, r2, h, s);

/** Thin rod between two points. */
export function rod(a: V3, b: V3, r: number, m: THREE.Material) {
  const o = mesh(cyl(r, r, a.distanceTo(b), 12), m);
  o.position.copy(a).lerp(b, 0.5);
  o.quaternion.setFromUnitVectors(v3(0, 1, 0), b.clone().sub(a).normalize());
  return o;
}

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, ctx, redraw: () => { draw(ctx); tex.needsUpdate = true; } };
}

/** The same, but tiling. Not a colour unless asked. */
export function tiled(size: number, rx: number, ry: number, draw: (c: CanvasRenderingContext2D, n: number) => void, color = false) {
  const { tex } = canvasTexture(size, size, c => draw(c, size));
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(rx, ry);
  if (!color) tex.colorSpace = THREE.NoColorSpace;
  return tex;
}
/** Woven carbon fibre under lacquer: 2x2 twill, every tow made of single fibres. */
export function carbon(rx = 6, ry = 6, color: THREE.ColorRepresentation = '#ffffff') {
  const map = tiled(256, rx, ry, (c, n) => {
    const s = n / 4;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const over = (x + y) % 4 < 2, g = over ? c.createLinearGradient(x * s, 0, (x + 1) * s, 0) : c.createLinearGradient(0, y * s, 0, (y + 1) * s);
      const [a, b] = over ? ['#1b1d23', '#4a4e59'] : ['#0b0c10', '#24262d'];
      g.addColorStop(0, a); g.addColorStop(0.5, b); g.addColorStop(1, a); c.fillStyle = g; c.fillRect(x * s, y * s, s, s);
      for (let i = 0; i < 22; i++) { const k = Math.random() * s, l = Math.random(); c.fillStyle = l > 0.5 ? `rgba(190,200,220,${0.03 + l * 0.08})` : 'rgba(0,0,0,.2)'; over ? c.fillRect(x * s, y * s + k, s, 1) : c.fillRect(x * s + k, y * s, 1, s); }
    }
  }, true);
  return coat(color, { map, roughness: 0.42, metalness: 0.45, clearcoatRoughness: 0.035 });
}
/** Fine random grain, for bumps and roughness. */
export const grain = (rx: number, ry: number, lo = 120, hi = 255, size = 256) => tiled(size, rx, ry, (c, n) => {
  const d = c.createImageData(n, n);
  for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = lo + Math.random() * (hi - lo); d.data[i + 3] = 255; }
  c.putImageData(d, 0, 0);
});

/** Merge the still parts of a model by material, so a detailed model costs only a few draw calls. */
export function bake(g: THREE.Object3D, keep: THREE.Object3D[] = []) {
  g.updateWorldMatrix(true, true);
  const inv = g.matrixWorld.clone().invert(), sets = new Map<string, { m: THREE.Mesh; geos: THREE.BufferGeometry[] }>(), old: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (keep.includes(o)) return;
    if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.children.length === 0) {
      const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()) as THREE.BufferGeometry;
      for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
      dress(o.material as THREE.Material);
      if ((o.material as THREE.Material).userData.dressed && !o.geometry.userData.metres) project(geo, o.getWorldScale(v3()));
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      geo.applyMatrix4(inv.clone().multiply(o.matrixWorld));
      const id = `${(o.material as THREE.Material).uuid}${o.castShadow}`;
      if (!sets.has(id)) sets.set(id, { m: o, geos: [] });
      sets.get(id)!.geos.push(geo); old.push(o);
    }
    o.children.forEach(walk);
  };
  walk(g);
  for (const o of old) o.removeFromParent();
  for (const { m, geos } of sets.values()) { const o = new THREE.Mesh(mergeGeometries(geos), m.material); o.castShadow = m.castShadow; o.receiveShadow = m.receiveShadow; g.add(o); }
  return g;
}

/** For instanced parts, which bake() does not touch: texture coordinates in metres and the material's surface. */
export function textured(geo: THREE.BufferGeometry, m: THREE.Material, scale = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  dress(m); project(g, v3(scale, scale, scale));
  return g;
}

let makeEnv: ((color: string) => THREE.Texture) | null = null;
/** Each set gets its own light room: big softboxes to reflect, and its own colour bouncing off the walls. */
export function setEnvironment(gl: THREE.WebGLRenderer) {
  const pm = new THREE.PMREMGenerator(gl);
  makeEnv = color => {
    const room = new THREE.Scene(), c = new THREE.Color(color);
    room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: { c: { value: c } },
      vertexShader: 'varying float y; void main(){ y = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float y; uniform vec3 c; void main(){ gl_FragColor = vec4(mix(c * .75, mix(c, vec3(1.), .55) * .8, smoothstep(-.25, .75, y)), 1.); }',
    })));
    const light = (w: number, h: number, x: number, y: number, z: number, power: number, tint = '#ffffff') => {
      const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
      o.position.set(x, y, z); o.lookAt(0, 0, 0); room.add(o);
    };
    light(9, 6, 3, 11, 4, 7, '#fff6ea'); light(2.2, 11, 11, 4, 3, 6); light(1.6, 10, -11, 3.5, 5, 5, '#eaf2ff'); light(10, 1.4, 0, 5, -12, 6, '#eaf2ff');
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(5, 9), new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(0.06), side: THREE.DoubleSide }));   // a black flag gives glossy edges something dark to reflect
    flag.position.set(-7, 1, 9); flag.lookAt(0, 0, 0); room.add(flag);
    return pm.fromScene(room, 0.012).texture;
  };
}

/** Layers: floor parts are not in the reflection, and the reflection itself is only in the main view. */
export const FLOOR = 1, MIRROR = 2;
export const mirrorUniforms = { map: { value: null as THREE.Texture | null }, rect: { value: new THREE.Vector4() }, size: { value: new THREE.Vector2() }, on: { value: 1 } };

/** A photo-studio set: one colour everywhere, a big soft key light, a pool of light and a polished floor. */
export function studio(color: string, o: { shadow?: number; reach?: number; key?: V3; envI?: number; mirror?: number } = {}) {
  const scene = new THREE.Scene(), base = new THREE.Color(color);
  scene.environment = makeEnv?.(color) ?? null;
  scene.environmentIntensity = o.envI ?? 0.6;
  const reach = o.reach ?? 6;
  scene.add(new THREE.HemisphereLight(0xffffff, new THREE.Color(color).lerp(new THREE.Color('#fff'), 0.35), 0.95));
  const key = new THREE.DirectionalLight(0xfff1de, 2.7);
  key.position.copy(o.key ?? v3(4.5, 9, 5));
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 30 });
  key.shadow.radius = 4;
  key.shadow.normalBias = 0.025;
  const rim = new THREE.DirectionalLight(0xe4eeff, 1.5);
  rim.position.set(-5, 5, -7);
  scene.add(key, key.target, rim);

  const floor = new THREE.Group(), worn = surface('floor');
  scene.add(floor);
  const flat = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, order: number, layer: number) => {
    const p = new THREE.Mesh(geo, m);
    p.rotation.x = -Math.PI / 2; p.position.y = y; p.renderOrder = order; p.layers.set(layer);
    floor.add(p);
    return p;
  };
  // backdrop: the set colour, lit from the middle
  const back = flat(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { c: { value: base } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: 'varying vec2 p; uniform vec3 c; void main(){ float d = length(p * vec2(.75, .9) - vec2(.12, .05)); gl_FragColor = vec4(c * mix(1.16, .74, smoothstep(.1, 1.25, d)), 1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  }), 0, -100, FLOOR);
  back.frustumCulled = false;
  flat(new THREE.CircleGeometry(reach * 1.5, 64), new THREE.ShaderMaterial({
    uniforms: { c: { value: base.clone().multiplyScalar(1.28) }, wear: { value: worn.wear } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 p, m; void main(){ p = uv * 2. - 1.; m = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 p, m; uniform vec3 c; uniform sampler2D wear; void main(){ float k = max(1. - length(p), 0.); float w = texture2D(wear, m / 2.6).r + (texture2D(wear, m.yx / 7.1).r - .5) * .7; gl_FragColor = vec4(c * (.55 + .9 * w), smoothstep(0., .8, k) * .85); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  }), -0.012, -3, FLOOR);
  flat(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: o.shadow ?? 0.3, color: base.clone().multiplyScalar(0.12) }), 0, -2, FLOOR).receiveShadow = true;
  flat(new THREE.PlaneGeometry(80, 80), new THREE.ShaderMaterial({
    uniforms: { ...mirrorUniforms, wear: { value: worn.rough }, relief: { value: worn.normal }, power: { value: o.mirror ?? 0.5 } }, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 w; uniform sampler2D map; uniform vec4 rect; uniform vec2 size; uniform float power, on; uniform sampler2D wear, relief;
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      void main(){
        if (on < .5) discard;
        vec2 f = gl_FragCoord.xy; f.x = 2. * rect.x + rect.z - f.x;
        float dull = texture2D(wear, w.xz / 2.6).r;
        f += (texture2D(relief, w.xz / 2.6).xy - .5) * size.y * .03;   // the floor is not perfectly flat
        float turn = ign(gl_FragCoord.xy) * 6.2832; vec4 s = vec4(0.);
        for (int i = 0; i < 12; i++) {
          float a = float(i) * 2.39996 + turn, r = sqrt((float(i) + .5) / 12.) * size.y * mix(.003, .012, dull);
          s += min(texture2D(map, clamp(f + vec2(cos(a), sin(a)) * r, rect.xy + 1., rect.xy + rect.zw - 1.) / size), vec4(6.));
        }
        float facing = normalize(cameraPosition - w).y;
        gl_FragColor = s / 12. * power * mix(1.25, .6, dull) * mix(1., .3, smoothstep(.05, .8, facing)) * smoothstep(.02, .2, (gl_FragCoord.y - rect.y) / rect.w);   // fades out below, where the labels are
      }`,
  }), 0.003, -1, MIRROR);
  return { scene, key, floor };
}

/** Flat paint on the floor: exact colour, never lit. */
export const paint = (color: THREE.ColorRepresentation, o: THREE.MeshBasicMaterialParameters = {}) =>
  new THREE.MeshBasicMaterial({ color, toneMapped: false, ...o });
/** Keep something out of the floor reflection. */
export const ground = <T extends THREE.Object3D>(o: T) => { o.traverse(c => c.layers.set(FLOOR)); return o; };

const plane = new THREE.Plane(v3(0, 1, 0), 0);
export function floorPoint(ray: THREE.Raycaster, y = 0) {
  plane.constant = -y;
  return ray.ray.intersectPlane(plane, v3());
}

/** A thin slab with round corners in the x-y plane, for the gaps between body panels. */
export function slab(w: number, h: number, r: number, t: number) {
  const s = new THREE.Shape(), x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, -t / 2);
}

/** Skin through rounded cross-sections along x. Used for the car body. */
export function loft(sections: { x: number; y: number; w: number; h: number; p?: number }[], seg = 36) {
  const pos: number[] = [], idx: number[] = [];
  for (const s of sections) {
    const e = 2 / (s.p ?? 3);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a);
      pos.push(s.x, s.y + Math.sign(n) * Math.abs(n) ** e * s.h / 2, Math.sign(c) * Math.abs(c) ** e * s.w / 2);
    }
  }
  const n = sections.length;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) {
    const a = j * seg + i, b = j * seg + (i + 1) % seg, c = a + seg, d = b + seg;
    idx.push(a, b, c, b, d, c);
  }
  for (const [j, flip] of [[0, false], [n - 1, true]] as const) {
    const s = sections[j], k = pos.length / 3;
    pos.push(s.x, s.y, 0);
    for (let i = 0; i < seg; i++) {
      const a = j * seg + i, b = j * seg + (i + 1) % seg;
      flip ? idx.push(k, a, b) : idx.push(k, b, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** HTML pinned to a point in a 3D scene. */
export interface Pin { el: HTMLElement; world: string; at: () => V3; visible?: () => boolean }
export const pins: Pin[] = [];
export function pin(world: string, el: HTMLElement, at: () => V3, visible?: () => boolean) {
  $('#pins').append(el);
  pins.push({ el, world, at, visible });
  return el;
}
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}

/** Mark one button of a group as pressed. */
export function choose(buttons: HTMLElement[], on: HTMLElement) {
  for (const b of buttons) b.setAttribute('aria-pressed', String(b === on));
}
