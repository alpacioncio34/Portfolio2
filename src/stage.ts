import * as THREE from 'three';
import { clearing, FAR, FLOOR, keys, mirrorUniforms, NEAR } from './kit';

/** What the machine can afford. main.ts chooses. */
export interface Quality {
  /** pixels drawn per CSS pixel, at most */ ratio: number;
  /** smooths edges while drawing; with 0 the finished picture is smoothed */ samples: number;
  /** size of the shadow maps, and samples per soft shadow (0: plain ones) */ map: number; soft: number;
  mirror: boolean; ao: boolean; /** backgrounds out of focus */ lens: boolean;
}
export interface Rect { x: number; y: number; w: number; h: number }
/** How a set is photographed: distance to the subject, free space kept around it, and how far behind it things stay sharp. */
export interface Lens { dist: number; clear: number; sharp: number }

// one triangle that covers the whole picture, for all effects
const sheetGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3)).setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
type Pass = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
const pass = (name: string, uniforms: Record<string, THREE.IUniform>, fragmentShader: string, o: THREE.ShaderMaterialParameters = {}): Pass => {
  const p = new THREE.Mesh(sheetGeo, new THREE.ShaderMaterial({ name, uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...o }));
  p.frustumCulled = false; return p;
};
const NOISE = 'float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }';
/** from light to the colours of a screen */
const CURVE = /* glsl */`vec3 curve(vec3 c){
  float peak = max(c.r, max(c.g, c.b));   // flat colours stay exact, only highlights are compressed
  const float K = .82;
  if (peak > K) { float n = 1. - (1. - K) * (1. - K) / (peak + 1. - 2. * K); c *= n / peak; c = mix(c, vec3(n), 1. - 1. / (.12 * (peak - n) + 1.)); }
  return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
}`;
/** from the depth buffer to metres in front of the camera */
const LIN = `float lin(float d){ return ${(NEAR * FAR).toFixed(4)} / (${FAR.toFixed(4)} - d * ${(FAR - NEAR).toFixed(4)}); }`;

/**
 * Shadows like those of a real softbox: sharp where things touch, softer the further they fall.
 * First look for what blocks the light and how far away it is, then blur by that distance.
 * `radius` is how fast a shadow softens, in shadow-map widths per unit of depth, plus 10 for every sample to take. Negative means the
 * cheap version. Scenery, which is mostly out of focus, gets by with half the samples.
 */
const SOFT = /* glsl */`
#ifdef USE_SHADOWMAP
  float softShadow(sampler2D map, vec2 size, float radius, vec3 c) {
    const float SLOPE = .4;   // the further a sample is from the middle, the more it may differ in depth without being a blocker
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, lit = 0.;
    if (radius < 0.) {
      float n = radius < -1.5 ? 2. : 6.;   // two are enough for the reflection
      for (float i = 0.; i < n; i++) { float r = sqrt((i + .5) / n) * 3. / size.x, a = i * 2.39996 + turn; lit += step(c.z - r * SLOPE, textureLod(map, c.xy + vec2(cos(a), sin(a)) * r, 0.).r); }
      return lit / n;
    }
    float taps = floor(radius * .1), spread = radius - taps * 10.;
    #ifdef SCENERY
      taps = ceil(taps * .45);
    #endif
    float looks = ceil(taps * .55), wide = spread * .2, sum = 0., n = 0.;
    for (float i = 0.; i < looks; i++) {
      float k = (i + .5) / looks, r = k * wide, a = i * 2.39996 + turn, d = textureLod(map, c.xy + vec2(cos(a), sin(a)) * r, 0.).r;
      if (d < c.z - r * SLOPE) { sum += d; n++; }
    }
    if (n < .5) return 1.;
    if (n > looks - .5) return 0.;   // nothing but blockers: deep in the shadow
    float blur = clamp((c.z - sum / n) * spread, 1.3 / size.x, wide);
    for (float i = 0.; i < taps; i++) { float r = sqrt((i + .5) / taps) * blur, a = i * 2.39996 + turn; lit += step(c.z - r * SLOPE, textureLod(map, c.xy + vec2(cos(a), sin(a)) * r, 0.).r); }
    return lit / taps;
  }
#endif
`;
const HARD = /float depth = textureLod\( shadowMap, shadowCoord\.xy, 0\.0 \)\.r;[\s\S]*?#endif/;
THREE.ShaderChunk.shadowmap_pars_fragment = SOFT + THREE.ShaderChunk.shadowmap_pars_fragment.replace(HARD, 'shadow = softShadow( shadowMap, shadowMapSize, shadowRadius, shadowCoord.xyz );');
// what faces away from the light is dark anyway, so do not look for its shadow
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replaceAll('directLight.visible && receiveShadow', 'directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0.');

/**
 * Every set is drawn into one HDR picture. On the way it gets a blurred reflection in the floor and
 * soft contact shading; at the end the background goes out of focus, lights glow and the picture is developed to the screen.
 */
export function createStage(gl: THREE.WebGLRenderer) {
  let q: Quality = { ratio: 1, samples: 4, map: 2048, mirror: true, ao: true, soft: 20, lens: true }, W = 1, H = 1, now = 1;   // now: pixels really drawn per CSS pixel
  const half = { type: THREE.HalfFloatType, depthBuffer: false };
  const bloomRT = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(1, 1, half));
  const aoRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const deepRT = new THREE.WebGLRenderTarget(1, 1, { type: gl.extensions.has('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const lensRT = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, half));
  let mirrorRT = new THREE.WebGLRenderTarget(1, 1), main = new THREE.WebGLRenderTarget(1, 1);

  /** how much of the targets is in use */
  const used = new THREE.Vector2(1, 1);
  // how far away everything is, at half the size. The other effects read this instead of the big picture
  const deep = pass('deep', { depth: { value: null }, used: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D depth; uniform vec2 used; ${LIN} void main(){ gl_FragColor = vec4(lin(texture2D(depth, vUv * used).x), 0., 0., 1.); }`);

  const ao = pass('ao', { deep: { value: deepRT.texture }, rect: { value: new THREE.Vector4() }, lensAt: { value: new THREE.Vector4() }, scale: { value: 1 }, aspect: { value: 1 } }, `
    varying vec2 vUv; uniform highp sampler2D deep; uniform vec4 rect, lensAt; uniform float scale, aspect; ${NOISE}
    vec3 at(vec2 uv){ float z = textureLod(deep, rect.xy + uv * rect.zw, 0.).x; return vec3((uv * 2. - 1. + lensAt.zw) * lensAt.xy * z, -z); }
    void main(){
      vec3 p = at(vUv);
      if (-p.z > 40.) { gl_FragColor = vec4(1., -p.z, 0., 1.); return; }   // too far away to matter
      vec2 e = 1. / (rect.zw * vec2(textureSize(deep, 0)));
      vec3 l = p - at(vUv - vec2(e.x, 0.)), r = at(vUv + vec2(e.x, 0.)) - p, b = p - at(vUv - vec2(0., e.y)), t = at(vUv + vec2(0., e.y)) - p;
      vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
      const float R = .55;
      float turn = ign(gl_FragCoord.xy) * 6.2832, sum = 0.;
      float px = min(R * scale / -p.z, .25);
      for (int i = 0; i < 10; i++) {
        float k = (float(i) + .5) / 10., a = float(i) * 2.39996 + turn;
        vec2 uv = vUv + vec2(cos(a) / aspect, sin(a)) * px * k;
        if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) continue;
        vec3 v = at(uv) - p; float d2 = dot(v, v);
        sum += max(dot(v, n) - .008 * -p.z, 0.) / (d2 + .004) * max(1. - d2 / (R * R), 0.);
      }
      gl_FragColor = vec4(clamp(1. - sum * R * 1.5 / 10. * 1.35, 0., 1.), -p.z, 0., 1.);
    }`);

  // out of focus: half the size, with the amount of blur kept in alpha. Only what lies behind the subject is blurred, so along an outline only the colours from behind count,
  // or the subject would get a pale halo. The glow starts from the same picture.
  const FOCUS = 'uniform vec2 focus; float soft(float z){ return smoothstep(focus.x, focus.y, z); }';
  const BEHIND = 'float behind(float soft){ return smoothstep(0., .05, soft); }';
  const film = pass('film', { map: { value: null }, depth: { value: null }, focus: { value: new THREE.Vector2() }, rect: { value: new THREE.Vector4() } }, `
    varying vec2 vUv; uniform sampler2D map, depth; uniform vec4 rect; ${LIN} ${FOCUS} ${BEHIND}
    void main(){
      ivec2 last = textureSize(map, 0) - 1, at = ivec2((rect.xy + vUv * rect.zw) * vec2(last + 1) - .5); vec4 sum = vec4(0.); float n = 0.;
      for (int i = 0; i < 4; i++) { ivec2 q = clamp(at + ivec2(i % 2, i / 2), ivec2(0), last); float s = soft(lin(texelFetch(depth, q, 0).x)), w = behind(s) + 1e-3; sum += vec4(min(texelFetch(map, q, 0).rgb, vec3(7.)), s) * w; n += w; }
      gl_FragColor = sum / n;
    }`);
  const bokeh = pass('bokeh', { map: { value: null }, rect: { value: new THREE.Vector4() }, radius: { value: new THREE.Vector2() } }, `
    varying vec2 vUv; uniform sampler2D map; uniform vec4 rect; uniform vec2 radius; ${BEHIND}
    void main(){   // the result is multiplied by how much it lies behind: 0 where something sharp is in front
      vec2 uv = rect.xy + vUv * rect.zw; vec4 c = texture2D(map, uv); float there = behind(c.a);
      if (there < .01) { gl_FragColor = vec4(0.); return; }
      vec3 sum = c.rgb; float n = 1.; vec2 t = .5 / vec2(textureSize(map, 0)), lo = rect.xy + t, hi = rect.xy + rect.zw - t;   // never touch the band next door
      for (int i = 0; i < 26; i++) {
        float k = sqrt((float(i) + .5) / 26.) * c.a, a = float(i) * 2.39996;
        vec4 s = texture2D(map, clamp(uv + vec2(cos(a), sin(a)) * k * radius, lo, hi));
        float w = smoothstep(-.12, .04, s.a - k) * behind(s.a);   // sharp things in front must not bleed into the blur
        sum += s.rgb * w; n += w;
      }
      gl_FragColor = vec4(sum / n * there, there);
    }`);

  // glow: only what is brighter than white, and nothing close to the border of a band, or it would light up the one next door
  const bright = pass('bright', { map: { value: null }, rect: { value: new THREE.Vector4() }, size: { value: new THREE.Vector2() } }, `
    varying vec2 vUv; uniform sampler2D map; uniform vec4 rect; uniform vec2 size;
    vec3 s(vec2 o){ vec3 c = min(texture2D(map, rect.xy + vUv * rect.zw + o / vec2(textureSize(map, 0))).rgb, vec3(5.)); return c * smoothstep(1.9, 2.9, max(c.r, max(c.g, c.b))); }
    void main(){ vec2 d = min(vUv, 1. - vUv) * size; gl_FragColor = vec4((s(vec2(0.)) * .5 + (s(vec2(1.)) + s(vec2(-1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.))) * .125) * smoothstep(0., .14, min(d.x, d.y)), 1.); }`);
  const down = pass('down', { map: { value: null }, texel: { value: new THREE.Vector2() } }, `
    varying vec2 vUv; uniform sampler2D map; uniform vec2 texel;
    vec3 s(vec2 o){ return texture2D(map, vUv + o * texel).rgb; }
    void main(){ gl_FragColor = vec4(s(vec2(0.)) * .5 + (s(vec2(1.)) + s(vec2(-1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.))) * .125, 1.); }`);
  const up = pass('up', { map: { value: null }, texel: { value: new THREE.Vector2() } }, `
    varying vec2 vUv; uniform sampler2D map; uniform vec2 texel;
    vec3 s(float x, float y){ return texture2D(map, vUv + vec2(x, y) * texel).rgb; }
    void main(){ gl_FragColor = vec4((s(-2.,0.) + s(2.,0.) + s(0.,-2.) + s(0.,2.) + 2. * (s(-1.,-1.) + s(1.,1.) + s(-1.,1.) + s(1.,-1.))) / 12., 1.); }`, { blending: THREE.AdditiveBlending, transparent: true });

  const develop = pass('develop', { map: { value: null }, glow: { value: bloomRT[0].texture }, ao: { value: aoRT.texture }, depth: { value: null }, blurred: { value: lensRT[1].texture }, focus: { value: new THREE.Vector2() }, rect: { value: new THREE.Vector4() }, cut: { value: new THREE.Vector4() }, useAo: { value: 1 }, useLens: { value: 1 }, crisp: { value: 0 }, edges: { value: 0 }, used: { value: used } }, `
    varying vec2 vUv; uniform sampler2D map, glow, ao, depth, blurred; uniform vec4 rect, cut; uniform vec2 used; uniform float useAo, useLens, crisp, edges; ${NOISE} ${LIN} ${FOCUS} ${CURVE}
    /** The blurred background. Alpha: how much of it there is; less than 1 next to something sharp. */
    vec4 far(vec2 uv){
      vec2 t = 1. / vec2(textureSize(blurred, 0)); vec4 s = vec4(0.);
      for (int i = 0; i < 4; i++) s += texture2D(blurred, clamp(uv + (vec2(i % 2, i / 2) * 1.5 - .75) * t, rect.xy + t * .5, rect.xy + rect.zw - t * .5));
      return vec4(s.rgb / max(s.a, 1e-4), s.a * .25);
    }
    float blur(float z){ return useLens > .5 ? smoothstep(.03, .3, soft(z)) : 0.; }
    float shade(vec2 at, float z){   // every sample is the average of four neighbours, which hides the noise pattern
      vec2 e = 1. / vec2(textureSize(ao, 0)); float s = 0., w = 0.;
      for (int i = 0; i < 4; i++) { vec2 a = texture2D(ao, at + (vec2(i % 2, i / 2) - .5) * e * 1.5).rg; float k = 1e-4 + max(0., 1. - abs(a.g - z) / (z * .03)); s += a.r * k; w += k; }
      return s / w;
    }
    vec3 look(vec2 uv){ return texture2D(map, clamp(uv, cut.xy, cut.zw)).rgb; }
    float bright(vec3 c){ float l = dot(c, vec3(.3, .59, .11)); return l / (l + .5); }   // roughly what the eye sees
    /** One point the way it looks in the end: x and y in the picture, and what is behind it. */
    vec3 both(vec3 c, vec2 uv, vec4 f){ return mix(c, f.rgb, blur(lin(texture2D(depth, clamp(uv, cut.xy, cut.zw)).x)) * smoothstep(0., .02, f.a)); }
    /** Sharp and blurred together. Steps along edges are smoothed, everything else is sharpened if there are fewer pixels than the screen has. */
    vec3 mixed(vec2 uv, float k){
      vec4 f = k > 0. ? far(uv) : vec4(0.); k *= smoothstep(0., .02, f.a);   // in a gap too narrow for the blurred picture there is nothing to show
      if (k >= 1. && f.a > .97) return f.rgb;   // nothing sharp nearby
      vec3 c = look(uv); if (edges < .5) return mix(c, f.rgb, k);
      vec2 t = 1. / vec2(textureSize(map, 0)); vec3 a = look(uv + t * vec2(-.5, -.5)), b = look(uv + t * vec2(.5, -.5)), d = look(uv + t * vec2(-.5, .5)), e = look(uv + t * vec2(.5, .5));
      float m = bright(c), nw = bright(a), ne = bright(b), sw = bright(d), se = bright(e), lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
      if (hi - lo < max(.018, hi * .07)) return mix(max(c + (c - (a + b + d + e) * .25) * crisp * 2., 0.), f.rgb, k);
      vec2 dir = vec2(sw + se - nw - ne, nw + sw - ne - se); dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + max((nw + ne + sw + se) * .03, .004)), -7., 7.) * t;
      a = look(uv - dir / 6.); b = look(uv + dir / 6.); d = look(uv - dir * .5); e = look(uv + dir * .5); float l = bright((a + b + d + e) * .25);
      if (k <= 0. && useLens > .5) f = far(uv);
      vec3 p = (both(a, uv - dir / 6., f) + both(b, uv + dir / 6., f)) * .5;
      return l < lo || l > hi ? p : p * .5 + (both(d, uv - dir * .5, f) + both(e, uv + dir * .5, f)) * .25;
    }
    void main(){
      vec2 uv = clamp(vUv * used, cut.xy, cut.zw); float z = lin(texture2D(depth, uv).x); vec3 c = mixed(uv, blur(z));
      if (useAo > .5) { float a = shade(uv, z); c *= mix(vec3(1.), mix(c / max(max(c.r, max(c.g, c.b)), 1e-3), vec3(1.), a) * a, .85); }   // shaded colour keeps its hue instead of going grey
      c += texture2D(glow, uv).rgb * .42;
      gl_FragColor = vec4(curve(c) + (ign(gl_FragCoord.xy) - .5) / 255., 1.);
    }`);
  const copy = pass('copy', { map: { value: null }, plain: { value: 0 } }, `varying vec2 vUv; uniform sampler2D map; uniform float plain; ${CURVE} void main(){ vec3 c = texture2D(map, vUv).rgb; gl_FragColor = vec4(plain > .5 ? c : curve(c), 1.); }`);

  const cam = new THREE.PerspectiveCamera();
  cam.matrixAutoUpdate = cam.matrixWorldAutoUpdate = false;
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  function mirrorCamera(c: THREE.PerspectiveCamera) {
    c.matrixWorld.extractBasis(X, Y, Z);
    X.set(-X.x, X.y, -X.z); Y.y *= -1; Z.y *= -1;
    cam.matrixWorld.makeBasis(X, Y, Z).setPosition(c.position.x, -c.position.y, c.position.z);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    cam.projectionMatrix.copy(c.projectionMatrix); cam.projectionMatrix.elements[8] *= -1;   // the mirror image is flipped left to right
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  const area = (t: THREE.WebGLRenderTarget, r: Rect, k: number) => {
    const x = Math.round(r.x * k), y = Math.round((H - r.y - r.h) * k), w = Math.max(1, Math.round((r.x + r.w) * k) - x), h = Math.max(1, Math.round((H - r.y) * k) - y);
    t.viewport.set(x, y, w, h); t.scissor.set(x, y, w, h); t.scissorTest = true;
    return t.viewport;
  };
  const whole = (t: THREE.WebGLRenderTarget) => { t.viewport.set(0, 0, t.width, t.height); t.scissorTest = false; return t; };
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), blit = (p: Pass, t: THREE.WebGLRenderTarget | null) => { gl.setRenderTarget(t); gl.render(p, flat); };
  const u = (p: Pass) => p.material.uniforms;
  interface Job { scene: THREE.Scene; cam: THREE.PerspectiveCamera; rect: Rect; near: number; focus: THREE.Vector2; part: THREE.Vector4; calm: boolean }
  let jobs: Job[] = [], view = 0, turn = 0, spare = true;   // view: pixels of the canvas per CSS pixel. spare: this frame has time left for an extra picture
  /** where the reflection of every set was last drawn, and when */
  const drawn = new Map<THREE.Scene, { at: number; x: number; w: number; y: number; h: number }>();
  const shade = () => { for (const k of keys) k.shadow.radius = q.soft ? k.userData.spread + q.soft * 10 : -1; };
  const small = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });

  return {
    resize(w: number, h: number, quality: Quality) {
      q = quality;
      const v = Math.min(devicePixelRatio, 2);
      if (w !== W || h !== H || v !== view) { W = w; H = h; view = v; gl.setPixelRatio(v); gl.setSize(W, H, false); }   // changing the quality never touches the canvas, so it does not flicker
      const hw = Math.ceil(W * q.ratio / 2), hh = Math.ceil(H * q.ratio / 2), pw = hw * 2, ph = hh * 2;
      for (const t of [main, mirrorRT]) { t.depthTexture?.dispose(); t.dispose(); }
      main = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, samples: q.samples, depthTexture: new THREE.DepthTexture(pw, ph) });
      mirrorRT = new THREE.WebGLRenderTarget(q.mirror ? hw : 1, q.mirror ? hh : 1, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthTexture: new THREE.DepthTexture(q.mirror ? hw : 1, q.mirror ? hh : 1) });
      deepRT.setSize(hw, hh); aoRT.setSize(q.ao ? hw : 1, q.ao ? hh : 1); lensRT[0].setSize(hw, hh); lensRT[1].setSize(q.lens ? hw : 1, q.lens ? hh : 1);
      bloomRT.forEach((t, i) => t.setSize(Math.max(1, pw >> (i + 2)), Math.max(1, ph >> (i + 2))));
      u(develop).map.value = u(film).map.value = main.texture; u(develop).depth.value = u(film).depth.value = u(deep).depth.value = main.depthTexture;
      u(bokeh).map.value = u(bright).map.value = lensRT[0].texture;
      u(develop).useAo.value = +q.ao; u(develop).useLens.value = +q.lens; u(develop).edges.value = +(q.samples === 0);
      mirrorUniforms.mirrorOn.value = +q.mirror; mirrorUniforms.mirrorMap.value = mirrorRT.texture; mirrorUniforms.mirrorDeep.value = mirrorRT.depthTexture;
      for (const k of keys) if (k.shadow.mapSize.x !== q.map) { k.shadow.mapSize.set(q.map, q.map); k.shadow.map?.dispose(); k.shadow.map = null; }
      shade(); now = 0; this.scale(1);
    },
    /** Draw only this share of the pixels in each direction. Costs nothing to change, because only a part of the targets is used then. */
    scale(k: number) {
      const r = Math.min(q.ratio, Math.max(k, 0.3) * q.ratio); if (Math.abs(r - now) < 0.004) return;
      now = r; used.set(W * r / main.width, H * r / main.height); drawn.clear();
      mirrorUniforms.mirrorSize.value.set(main.width, main.height, H * r);
      u(develop).crisp.value = Math.max(0, 1.1 * (1 - r / view));
      gl.setClearColor(0, 0); for (const t of bloomRT) { gl.setRenderTarget(whole(t)); gl.clear(); } gl.setRenderTarget(null);   // no glow left from outside the part in use
    },
    /** Let the browser prepare all effects, side by side. */
    warm: () => Promise.all([deep, ao, film, bokeh, bright, down, up, develop, copy].map(p => { gl.setRenderTarget(p === develop || p === copy ? null : bloomRT[0]); const done = gl.compileAsync(p, flat); gl.setRenderTarget(null); return done; })),
    /** Put one set into its band. In a calm one nothing moves fast, so its reflection may be a frame or two old. */
    draw(scene: THREE.Scene, c: THREE.PerspectiveCamera, rect: Rect, lens: Lens, calm = false) {
      c.layers.enable(FLOOR);
      jobs.push({ calm, scene, cam: c, rect, near: Math.max(lens.dist - lens.clear, 0), focus: new THREE.Vector2(lens.dist + lens.sharp, lens.dist * 1.9 + lens.sharp), part: new THREE.Vector4() });
    },
    /** Take the picture. */
    finish() {
      const shadow = gl.shadowMap; let due = jobs; gl.setScissorTest(false); shadow.autoUpdate = spare = true;
      for (const j of jobs) { j.scene.matrixAutoUpdate = j.scene.matrixWorldAutoUpdate = false; j.scene.updateMatrixWorld(); }   // once is enough for all passes
      if (q.mirror) {
        for (const k of keys) k.shadow.radius = -2;   // it is blurred anyway
        gl.setClearColor(0, 0); turn++;
        const calm = jobs.filter(j => j.calm); due = jobs.filter(j => {   // calm sets take turns, unless their band has moved. One alone rests every other time
          const d = drawn.get(j.scene), r = j.rect;
          return !j.calm || !d || turn - d.at > calm.length || (calm.length > 1 && calm[turn % calm.length] === j) || Math.abs(d.x - r.x) + Math.abs(d.w - r.w) + Math.abs(d.y - r.y) + Math.abs(d.h - r.h) > 1;
        });
        due.forEach((j, i) => {
          drawn.set(j.scene, { at: turn, x: j.rect.x, y: j.rect.y, w: j.rect.w, h: j.rect.h });
          clearing.value = j.near; mirrorCamera(j.cam); area(mirrorRT, j.rect, now / 2); mirrorRT.texture.mipmapsAutoUpdate = i === due.length - 1;   // the smaller sizes are made once, when all bands are in it
          gl.setRenderTarget(mirrorRT); gl.clear(); gl.render(j.scene, cam);
        });
        shade(); spare = !calm.length || !due.length;
        shadow.autoUpdate = false;   // the shadows are already there
      }
      gl.setClearColor(0, 1); gl.setRenderTarget(whole(main)); gl.clear();   // all at once is much faster than band by band
      for (const j of jobs) { clearing.value = j.near; mirrorUniforms.mirrorRect.value.copy(area(main, j.rect, now)); gl.setRenderTarget(main); shadow.needsUpdate = !due.length; gl.render(j.scene, j.cam); }
      shadow.autoUpdate = true; clearing.value = 0;

      whole(main); deepRT.viewport.set(0, 0, Math.ceil(W * now / 2), Math.ceil(H * now / 2)); u(deep).used.value.set(deepRT.viewport.z * 2 / main.width, deepRT.viewport.w * 2 / main.height); blit(deep, deepRT);
      gl.setClearColor(0, 0); gl.setRenderTarget(whole(bloomRT[0])); gl.clear();   // the glow is added to itself below: whatever lies outside the part in use would grow without end
      for (const s of jobs) {
        const part = (t: THREE.WebGLRenderTarget, out: THREE.Vector4) => { const v = area(t, s.rect, now / 2); return out.set(v.x / t.width, v.y / t.height, v.z / t.width, v.w / t.height); };
        if (q.ao) {
          const n = u(ao); part(aoRT, n.rect.value);
          const m = s.cam.projectionMatrix.elements; n.lensAt.value.set(1 / m[0], 1 / m[5], m[8], m[9]); n.scale.value = s.cam.projectionMatrix.elements[5] / 2; n.aspect.value = s.rect.w / s.rect.h;
          blit(ao, aoRT);
        }
        u(film).rect.value.copy(part(lensRT[0], s.part)); u(film).focus.value.copy(s.focus); blit(film, lensRT[0]);
        area(bloomRT[0], s.rect, now / 4); u(bright).rect.value.copy(s.part); u(bright).size.value.set(s.rect.w / H, s.rect.h / H); blit(bright, bloomRT[0]);
        if (q.lens) {
          const px = s.rect.h * now * 0.0042; part(lensRT[1], u(bokeh).rect.value); u(bokeh).radius.value.set(px / lensRT[1].width, px / lensRT[1].height); blit(bokeh, lensRT[1]);
        }
      }
      whole(aoRT); lensRT.forEach(whole);
      let from = whole(bloomRT[0]);
      for (const t of bloomRT.slice(1)) { const n = u(down); n.map.value = from.texture; n.texel.value.set(1 / from.width, 1 / from.height); blit(down, t); from = t; }
      gl.autoClear = false;
      for (let i = bloomRT.length - 1; i > 0; i--) { const n = u(up); n.map.value = bloomRT[i].texture; n.texel.value.set(1 / bloomRT[i].width, 1 / bloomRT[i].height); blit(up, bloomRT[i - 1]); }
      gl.setRenderTarget(null); gl.setViewport(0, 0, W, H); gl.setScissorTest(true);
      for (const s of jobs) {   // whole pixels, so there is no seam between two bands
        const k = view, x = Math.round(s.rect.x * k), y = Math.round((H - s.rect.y - s.rect.h) * k), x1 = Math.round((s.rect.x + s.rect.w) * k), y1 = Math.round((H - s.rect.y) * k), v = area(main, s.rect, now), a = main.width, b = main.height;
        gl.setScissor(x / k, y / k, (x1 - x) / k, (y1 - y) / k);
        u(develop).cut.value.set((v.x + 0.5) / a, (v.y + 0.5) / b, (v.x + v.z - 0.5) / a, (v.y + v.w - 0.5) / b);
        u(develop).focus.value.copy(s.focus); u(develop).rect.value.copy(s.part); gl.render(develop, flat);
      }
      whole(main); jobs = [];
    },
    /** Is there time for an extra picture in this frame? It takes turns with the reflection. */
    spare: () => spare,
    /** A small extra picture of a set, on top of the big one: what the robot sees. Plain colours are shown as they are. Without a set, the last one is shown again. */
    inset(scene: THREE.Scene | null, c: THREE.PerspectiveCamera, r: DOMRect, clear: THREE.ColorRepresentation, plain = false) {
      const w = Math.round(r.width * view), h = Math.round(r.height * view), on = mirrorUniforms.mirrorOn.value;
      if (scene) {
        if (small.width !== w || small.height !== h) small.setSize(w, h);
        mirrorUniforms.mirrorOn.value = 0; gl.shadowMap.autoUpdate = false;
        gl.setRenderTarget(small); gl.setClearColor(plain ? new THREE.Color(clear).convertLinearToSRGB() : clear, 1); gl.clear(); gl.render(scene, c);
        gl.shadowMap.autoUpdate = true; mirrorUniforms.mirrorOn.value = on;
      }
      gl.setRenderTarget(null); gl.setScissorTest(true); gl.setViewport(r.left, H - r.bottom, r.width, r.height); gl.setScissor(r.left, H - r.bottom, r.width, r.height);
      u(copy).map.value = small.texture; u(copy).plain.value = +plain; gl.render(copy, flat);
    },
  };
}
