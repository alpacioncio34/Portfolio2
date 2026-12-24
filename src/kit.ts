import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { merge, moved, project } from './shapes';
import { dress, sheet, surface, type SurfaceName } from './surfaces';

export type V3 = THREE.Vector3;
export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** What the cameras can see, in metres. */
export const NEAR = 0.1, FAR = 200;
/** Seconds since the start, for everything that moves in a shader. */
export const clock = { value: 0 };

/**
 * Where the camera looks, from which angle, and how much of the set must stay in frame.
 * `clear` metres around the target are kept free of scenery, and things stay sharp until `sharp` metres behind it.
 */
export interface Shot { target: V3; az: number; el: number; hw: number; hh: number; clear?: number; sharp?: number }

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

/** Slow work, cut into steps: `yield` wherever a short pause does no harm, or `yield` a promise to wait for it. */
export type Steps<T = void> = Generator<Promise<unknown> | void, T>;

export interface World {
  id: string;
  scene: THREE.Scene;
  /** nothing moves fast here */
  calm?: boolean;
  home: Shot;
  view: () => Shot;
  update(f: Frame): void;
  enter?(): void;
  leave?(): void;
  /** Ask the page for sizes here, before anything is changed for this picture. Asking later makes the browser lay out the page twice. */
  read?(): void;
  /** What the front page does not show and can be made later. `yield prepare(o)` puts something new into the scene, without holding up a frame. */
  more?(prepare: (o: THREE.Object3D) => Promise<unknown>): Steps;
  /** Return true to take the drag, otherwise it orbits the camera. */
  grab?(ray: THREE.Raycaster): boolean;
  drag?(ray: THREE.Raycaster): void;
  drop?(): void;
  click?(ray: THREE.Raycaster): void;
  /** true when the pointer is over something that can be used */
  hot?(ray: THREE.Raycaster): boolean;
  /** Draw something extra after the main view (the robot's own camera). If there is no time to spare, the last picture will do. */
  overlay?(inset: (scene: THREE.Scene | null, cam: THREE.PerspectiveCamera, at: DOMRect, clear: THREE.ColorRepresentation, plain?: boolean) => void, spare: boolean): void;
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

/** A box with round edges. Built directly, because a set needs hundreds of them. The smaller the edge, the fewer triangles it gets. */
export function box(w: number, h: number, d: number, r = 0.04, steps?: number) {
  r = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
  const s = steps ?? (r > 0.06 ? 4 : r > 0.035 ? 3 : r > 0.014 ? 2 : 1), inner = [w / 2 - r, h / 2 - r, d / 2 - r], n = 2 * s + 2, all = n * n * 6, pos = new Float32Array(all * 3), nor = new Float32Array(all * 3), uv = new Float32Array(all * 2), idx = new Uint16Array((n - 1) ** 2 * 36);
  const bend = Array.from({ length: n }, (_, i) => Math.tan((i <= s ? i / s - 1 : (i - s - 1) / s) * Math.PI / 4));
  let at = 0, to = 0;
  for (let k = 0; k < 3; k++) for (const side of [1, -1]) {
    const u = (k + 1) % 3, v = (k + 2) % 3, first = at;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, at++) {
      const a = bend[i], b = bend[j], l = 1 / Math.sqrt(a * a + b * b + 1), o = at * 3;
      nor[o + u] = a * l; nor[o + v] = b * l; nor[o + k] = side * l;
      pos[o + u] = (i <= s ? -1 : 1) * inner[u] + a * l * r; pos[o + v] = (j <= s ? -1 : 1) * inner[v] + b * l * r; pos[o + k] = side * (inner[k] + l * r);
      uv[at * 2] = pos[o + (k === 0 ? 2 : 0)]; uv[at * 2 + 1] = pos[o + (k === 1 ? 2 : 1)];
    }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const p = first + j * n + i, q = p + 1, e = p + n, f = e + 1;
      for (const c of side > 0 ? [p, q, f, p, f, e] : [p, f, q, p, e, f]) idx[to++] = c;
    }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('normal', new THREE.BufferAttribute(nor, 3)).setAttribute('uv', new THREE.BufferAttribute(uv, 2)).setIndex(new THREE.BufferAttribute(idx, 1));
}
/** As round as its size asks for. */
export const cyl = (r1: number, r2: number, h: number, s = clamp(Math.round(90 * Math.sqrt(Math.max(r1, r2))), 10, 64)) => new THREE.CylinderGeometry(r1, r2, h, s);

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
  const ctx = c.getContext('2d', { willReadFrequently: true })!;   // drawn next to the page: fetching it back from the graphics card would make everything wait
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

/** This will never move by itself, so there is no need to work out its place again for every picture. */
export const still = <T extends THREE.Object3D>(o: T) => { o.updateMatrix(); o.matrixAutoUpdate = false; return o; };

/** Merge the still parts of a model by material, so a detailed model costs only a few draw calls. */
export function bake(g: THREE.Object3D, keep: THREE.Object3D[] = []) {
  g.updateWorldMatrix(true, true);
  const inv = g.matrixWorld.clone().invert(), sets = new Map<string, { m: THREE.Mesh; geos: THREE.BufferGeometry[] }>(), old: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (keep.includes(o)) return;
    if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.children.length === 0) {
      const m = o.material as THREE.Material, id = `${m.uuid}${o.castShadow}`; dress(m);
      const geo = moved(m.userData.dressed && !o.geometry.userData.metres ? project(o.geometry, o.getWorldScale(v3())) : o.geometry, inv.clone().multiply(o.matrixWorld));
      if (!sets.has(id)) sets.set(id, { m: o, geos: [] });
      sets.get(id)!.geos.push(geo); old.push(o);
    }
    o.children.forEach(walk);
  };
  walk(g);
  for (const o of old) o.removeFromParent();
  for (const { m, geos } of sets.values()) { const o = new THREE.Mesh(merge(geos), m.material); o.castShadow = m.castShadow; o.receiveShadow = m.receiveShadow; g.add(still(o)); }
  return g;
}

/** For instanced parts, which bake() does not touch: texture coordinates in metres and the material's surface. */
export function textured(geo: THREE.BufferGeometry, m: THREE.Material, scale = 1) {
  dress(m);
  return project(geo, v3(scale, scale, scale));
}

/** A set is painted in shades of one colour: -1 is nearly black, 0 the colour itself, 1 nearly white. */
export type Tone = (l: number) => THREE.Color;
export function shades(color: string): Tone {
  const c = new THREE.Color(color), dark = c.clone().multiplyScalar(0.07), pale = c.clone().lerp(new THREE.Color('#fff'), 0.82);
  return l => c.clone().lerp(l < 0 ? dark : pale, Math.abs(l));
}

/** Scenery nearer to the camera than this dissolves, so nothing ever stands in front of the subject. Set for every picture. */
export const clearing = { value: 0 };
/** Make a material part of the scenery. `more` can change its shader further; give it a name when it does. */
export function scenic<T extends THREE.Material>(m: T, name = '', more?: (s: THREE.WebGLProgramParametersWithUniforms) => void): T {
  m.defines = { ...m.defines, SCENERY: '' };
  m.onBeforeCompile = s => {
    s.uniforms.clearing = clearing; s.uniforms.clock = clock;
    s.vertexShader = `uniform float clock;\n${s.vertexShader}`;
    s.fragmentShader = `uniform float clearing, clock;\n${s.fragmentShader}`.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (1. / gl_FragCoord.w < clearing + .8 * (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - 1.)) discard;`);
    more?.(s);
  };
  m.customProgramCacheKey = () => `scenic ${name}`;
  return m;
}

// haze is measured from the middle of the set and not from the camera, so a place looks the same on a phone and on a wide screen
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vec4 haze = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
    haze = instanceMatrix * haze;
  #endif
  vFogDepth = length((modelMatrix * haze).xz);
#endif`;

export interface Sky { top: string; mid: string; low: string; /** clouds in shade and in the light */ clouds: [string, string]; amount?: number }
let makeEnv: ((ground: THREE.Color, low: THREE.Color, top: THREE.Color) => THREE.Texture) | null = null, clouds: THREE.Texture | null = null;

/** Clouds with real volume, computed once: light travels through them towards every pixel of a panorama. */
function* bakeClouds(gl: THREE.WebGLRenderer, w: number, h: number): Steps<THREE.Texture> {
  const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, wrapS: THREE.RepeatWrapping }), q = new FullScreenQuad(new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 vUv;
      float h3(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float n3(vec3 p){ vec3 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); vec2 e = vec2(1., 0.);
        return mix(mix(mix(h3(i), h3(i + e.xyy), f.x), mix(h3(i + e.yxy), h3(i + e.xxy), f.x), f.y), mix(mix(h3(i + e.yyx), h3(i + e.xyx), f.x), mix(h3(i + e.yxx), h3(i + e.xxx), f.x), f.y), f.z); }
      float fbm(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n3(p); p = p * 2.03 + vec3(1.7, 9.2, 4.1); a *= .5; } return s; }
      const float R = 26.;   // the ground is a little round, so clouds sink behind the horizon
      float dens(vec3 p){ float a = (length(p) - R - 1.) / 1.1; if (a < 0. || a > 1.) return 0.;
        float body = n3(p * .55 + 7.) * .62 + n3(p * 1.4) * .38, d = fbm(p * 2.3) * .55 + body * .62 - .565;
        return clamp(d * smoothstep(0., .12, a) * smoothstep(1., .25, a) * 9., 0., 1.); }
      void main(){
        float az = vUv.x * 6.283185, y = vUv.y * vUv.y * .75; vec3 d = vec3(sin(az) * sqrt(1. - y * y), y, cos(az) * sqrt(1. - y * y)), o = vec3(0., R, 0.), sun = normalize(vec3(.62, .5, .6));
        float b = R * d.y, t0 = -b + sqrt(b * b + 2. * R + 1.), t1 = -b + sqrt(b * b + 4.2 * R + 4.41), step = (t1 - t0) / 44., T = 1., L = 0.;
        float t = t0 + step * h3(vec3(gl_FragCoord.xy, 1.));
        for (int i = 0; i < 44 && T > .02; i++, t += step) {
          vec3 p = o + d * t; float k = dens(p); if (k < .01) continue;
          float s = 0.; for (int j = 1; j < 5; j++) s += dens(p + sun * float(j) * .13);
          float a = 1. - exp(-k * step * 9.), lit = exp(-s * .75) * .8 + .2 * smoothstep(0., 1., (length(p) - R - 1.) / 1.1);
          L += T * a * lit; T *= 1. - a;
        }
        float A = 1. - T; gl_FragColor = vec4(vec3(L / max(A, .001)), A);
      }`,
  }));
  for (let i = 0; i < 8; i++) { rt.scissorTest = true; rt.scissor.set(0, h * i / 8, w, h / 8); gl.setRenderTarget(rt); q.render(gl); gl.setRenderTarget(null); yield; }   // in strips, so that the page can go on painting
  q.material.dispose(); q.dispose();
  return rt.texture;
}

/** Each set gets its own light room: big softboxes to reflect, in front of the colours of its own ground and sky. */
export function* setEnvironment(gl: THREE.WebGLRenderer): Steps {
  const pm = new THREE.PMREMGenerator(gl), small = matchMedia('(pointer: coarse)').matches;
  clouds = yield* bakeClouds(gl, small ? 1024 : 2048, small ? 256 : 512);
  makeEnv = (ground, low, top) => {
    const room = new THREE.Scene();
    room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: { a: { value: ground }, b: { value: low }, c: { value: top } },
      vertexShader: 'varying float y; void main(){ y = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float y; uniform vec3 a, b, c; void main(){ gl_FragColor = vec4(mix(mix(a, b, smoothstep(-.2, .06, y)), c, smoothstep(.05, .8, y)), 1.); }',
    })));
    const light = (w: number, h: number, x: number, y: number, z: number, power: number, tint = '#ffffff') => {
      const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
      o.position.set(x, y, z); o.lookAt(0, 0, 0); room.add(o);
    };
    light(9, 6, 3, 11, 4, 7, '#fff6ea'); light(2.2, 11, 11, 4, 3, 6); light(1.6, 10, -11, 3.5, 5, 5, '#eaf2ff'); light(10, 1.4, 0, 5, -12, 6, '#eaf2ff');
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(5, 9), new THREE.MeshBasicMaterial({ color: ground.clone().multiplyScalar(0.06), side: THREE.DoubleSide }));   // a black flag gives glossy edges something dark to reflect
    flag.position.set(-7, 1, 9); flag.lookAt(0, 0, 0); room.add(flag);
    return pm.fromScene(room, 0.012).texture;
  };
}

/** Layer for things that lie on the floor: they are not in the reflection. */
export const FLOOR = 1;
export const mirrorUniforms = { mirrorMap: { value: null as THREE.Texture | null }, mirrorDeep: { value: null as THREE.Texture | null }, mirrorRect: { value: new THREE.Vector4() }, mirrorSize: { value: new THREE.Vector3() }, mirrorOn: { value: 1 } };
/**
 * What the ground reflects: sharp where things touch it, blurred the higher they are above it. The picture is there in
 * several sizes, so a wide blur needs few samples. wet: 0 matt to 1 wet, n: slope of the ground. Gives colour times alpha.
 */
export const REFLECTION = /* glsl */`
  uniform sampler2D mirrorMap, mirrorDeep; uniform vec4 mirrorRect; uniform vec3 mirrorSize; uniform float mirrorOn;   // size: of the texture, and the height of the picture in it
  vec4 reflected(vec3 w, vec2 n, float wet) {
    if (mirrorOn < .5 || wet < .02) return vec4(0.);
    vec2 f = gl_FragCoord.xy + n * mirrorSize.z * .02, lo = mirrorRect.xy + 1., hi = mirrorRect.xy + mirrorRect.zw - 1.; f.x = 2. * mirrorRect.x + mirrorRect.z - f.x;
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, here = 1. / gl_FragCoord.w, away = 0.; vec4 s = vec4(0.);
    for (int i = 0; i < 3; i++) { float a = float(i) * 2.0944 + turn, d = textureLod(mirrorDeep, clamp(f + vec2(cos(a), sin(a)) * mirrorSize.z * .005, lo, hi) / mirrorSize.xy, 0.).x; away += 1. - here / max(${(NEAR * FAR).toFixed(4)} / (${FAR.toFixed(4)} - d * ${(FAR - NEAR).toFixed(4)}), here); }
    float blur = mirrorSize.z * (.0014 + .034 * away / 3.) * mix(1.7, .8, wet), level = max(log2(blur * .42), 0.), rim = exp2(level + 1.);
    for (int i = 0; i < 4; i++) { float a = float(i) * 1.5708 + turn; s += min(textureLod(mirrorMap, clamp(f + vec2(cos(a), sin(a)) * blur * .58, lo + rim, hi - rim) / mirrorSize.xy, level), vec4(6.)); }
    return s * .25 * wet * (.28 + .9 * pow(1. - normalize(cameraPosition - w).y, 3.)) * smoothstep(.02, .2, (gl_FragCoord.y - mirrorRect.y) / mirrorRect.w);   // fades out below, where the labels are
  }
`;
/** All key lights, so that stage.ts can choose how good their shadows are. */
export const keys: THREE.DirectionalLight[] = [];

/** Helpers for the shaders that paint the ground. `sheet` holds clouds, grain, scratches and cracks. */
const GROUND = /* glsl */`
  uniform vec3 c; uniform sampler2D sheet, relief;
  float edge(float d) { float a = max(fwidth(d), 1e-5); return smoothstep(a, -a, d); }   // 1 where d < 0, with a clean edge at any distance
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float size;   // which of the smaller copies of a picture fits a pixel here, if the picture is one metre wide
  vec4 cloud(vec2 m, float wide, float shift) { return textureLod(sheet, m / wide + shift, size - log2(wide)); }   // several times cheaper than letting the card choose, and nobody can tell on a floor
  vec2 slope(vec2 m, float wide) { return textureLod(relief, m / wide, size - log2(wide)).xy * 2. - 1.; }
  float slab(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
  float near(vec2 p, float size) { return 1. - smoothstep(.15, .5, max(fwidth(p.x), fwidth(p.y)) / size); }   // fades a pattern out before it becomes noise
`;
const PLAIN = /* glsl */`void ground(vec2 m, inout vec3 col, inout float wet, inout vec2 n) {
  vec4 a = cloud(m, 2.6, 0.), b = cloud(m.yx, 7.1, 0.); n = slope(m, 1.7) * .5;
  col *= .82 + .3 * a.r + (b.r - .5) * .2; wet = mix(1., .55, a.r);
}`;

export interface Studio {
  shadow?: number; reach?: number; key?: V3; envI?: number; mirror?: number;
  /** size of the light: how quickly shadows turn soft */
  softness?: number;
  /** GLSL that paints the ground at m (in metres): change col (colour), wet (how much it reflects) and n (its slope) */
  ground?: string;
  /** what that GLSL needs to know besides */
  uniforms?: Record<string, THREE.IUniform>;
  /** out of doors */
  sky?: Sky;
  /** between these distances from the middle, everything melts into the horizon */
  far?: [number, number];
  /** radius of the pool of light */
  pool?: number;
  /** where the light from behind comes from */
  rim?: V3;
}
/** A set: one colour everywhere, a big soft key light, a pool of light and a floor that reflects. */
export function studio(color: string, o: Studio = {}) {
  const scene = new THREE.Scene(), base = new THREE.Color(color), sky = o.sky, tint = (k: string) => new THREE.Color(k), white = tint('#fff');
  const low = sky ? tint(sky.low) : base, [far0, far1] = o.far ?? [6, 14], reach = o.reach ?? 6, key = new THREE.DirectionalLight(0xfff1de, 2.7);
  scene.environment = makeEnv?.(base.clone().multiplyScalar(0.75), sky ? low : base, sky ? tint(sky.mid).lerp(white, 0.25) : base.clone().lerp(white, 0.55).multiplyScalar(0.8)) ?? null;
  scene.environmentIntensity = o.envI ?? 0.6;
  scene.fog = new THREE.Fog(low, far0, far1);
  scene.add(new THREE.HemisphereLight(0xffffff, base.clone().lerp(white, 0.35), 0.95));
  key.position.copy(o.key ?? v3(4.5, 9, 5));
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 30 });
  key.userData.spread = key.shadow.radius = (o.softness ?? 0.09) * 29.5 / (2 * reach);
  key.shadow.normalBias = 0.02; key.shadow.bias = -0.0004;
  keys.push(key);
  const rim = new THREE.DirectionalLight(0xe4eeff, 1.5);
  rim.position.copy(o.rim ?? v3(-5, 5, -7));
  scene.add(key, key.target, rim);

  const floor = still(new THREE.Group());
  scene.add(floor);
  const flat = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, order: number, layer: number) => {
    const p = new THREE.Mesh(geo, m);
    p.rotation.x = -Math.PI / 2; p.position.y = y; p.renderOrder = order; p.layers.set(layer);
    floor.add(still(p));
    return p;
  };
  if (sky) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: tint(sky.top) }, mid: { value: tint(sky.mid) }, low: { value: low }, dim: { value: tint(sky.clouds[0]) }, lit: { value: tint(sky.clouds[1]) }, amount: { value: sky.amount ?? 1 }, map: { value: clouds }, clock },
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 top, mid, low, dim, lit; uniform sampler2D map; uniform float amount, clock;
        void main(){ vec3 e = normalize(d); float y = max(e.y, 0.);
          vec3 c = mix(mix(low, mid, smoothstep(0., .2, y)), top, smoothstep(.16, .7, y));
          vec4 k = texture2D(map, vec2(atan(e.x, e.z) / 6.283185 + clock * .0005, sqrt(y / .75)));
          gl_FragColor = vec4(mix(c, mix(dim, lit, smoothstep(.12, .85, k.r)), k.a * amount * smoothstep(.0, .07, y) * smoothstep(.72, .4, y)), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    dome.renderOrder = 100; dome.frustumCulled = false; scene.add(dome);
  } else {
    // backdrop: the set colour, lit from the middle
    const back = flat(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { c: { value: base } }, depthWrite: false,
      vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = vec4(position.xy, 1., 1.); }',
      fragmentShader: 'varying vec2 p; uniform vec3 c; void main(){ float d = length(p * vec2(.75, .9) - vec2(.12, .05)); gl_FragColor = vec4(c * mix(1.16, .74, smoothstep(.1, 1.25, d)), 1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    }), 0, 100, FLOOR);
    back.frustumCulled = false;
  }
  // the ground is one solid layer: paint, then shadow, then reflection. Drawn after everything that stands on it, so that hidden parts cost nothing
  flat(new THREE.CircleGeometry(far1, 96), new THREE.ShaderMaterial({
    lights: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...mirrorUniforms, c: { value: base }, sheet: { value: sheet() }, relief: { value: surface('floor') }, far: { value: new THREE.Vector2(far0, far1) }, horizon: { value: low },
      pool: { value: o.pool ?? reach * 1.7 }, sun: { value: key.position.clone().normalize() }, shade: { value: new THREE.Vector4(...base.clone().multiplyScalar(0.12).toArray(), o.shadow ?? 0.3) }, power: { value: o.mirror ?? 0.5 }, ...o.uniforms },
    vertexShader: `varying vec3 w;
      #include <common>
      #include <shadowmap_pars_vertex>
      void main(){
        #include <beginnormal_vertex>
        #include <defaultnormal_vertex>
        vec4 worldPosition = modelMatrix * vec4(position, 1.), mvPosition = viewMatrix * worldPosition; w = worldPosition.xyz; gl_Position = projectionMatrix * mvPosition;
        #include <shadowmap_vertex>
      }`,
    fragmentShader: `varying vec3 w;
      #include <common>
      #include <bsdfs>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      uniform vec2 far; uniform vec3 sun, horizon; uniform vec4 shade; uniform float pool, power; ${REFLECTION} ${GROUND} ${o.ground ?? PLAIN}
      void main(){
        float r = length(w.xz), wet = .6; vec3 col = c; vec2 n = vec2(0.), dx = dFdx(w.xz), dy = dFdy(w.xz); size = .25 * log2(dot(dx, dx) * dot(dy, dy)) + 9.;
        ground(w.xz, col, wet, n);
        col *= (1. + dot(n, sun.xz) * .9) * mix(1.22, .8, smoothstep(0., pool, r));   // bumps catch the light, and there is more of it in the middle
        col = mix(col, shade.rgb, shade.a * (1. - getShadowMask()));
        vec4 m = reflected(w, n, wet) * power; col = col * (1. - m.a) + m.rgb;
        gl_FragColor = vec4(mix(col, horizon, smoothstep(far.x, far.y, r)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), 0, 50, FLOOR).receiveShadow = true;
  return { scene, key, floor, tone: shades(color) };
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
export interface Pin { el: HTMLElement; world: string; at: () => V3; visible?: () => boolean; w: number; h: number }
export const pins: Pin[] = [];
const sized = new ResizeObserver(list => { for (const { target, borderBoxSize: [b] } of list) { const p = pins.find(p => p.el === target)!; p.w = b.inlineSize; p.h = b.blockSize; } });
export function pin(world: string, el: HTMLElement, at: () => V3, visible?: () => boolean) {
  el.hidden = true;   // until it has a place
  $('#pins').append(el);
  pins.push({ el, world, at, visible, w: 0, h: 0 }); sized.observe(el);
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
