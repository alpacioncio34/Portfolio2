import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { clearing, FAR, FLOOR, keys, MIRROR, mirrorUniforms, NEAR } from './kit';

/** What the machine can afford. main.ts steps down when frames come in late. */
export interface Quality { ratio: number; samples: number; mirror: boolean; ao: boolean; /** shadows that soften with distance */ soft: boolean; /** backgrounds out of focus */ lens: boolean }
export interface Rect { x: number; y: number; w: number; h: number }
/** How a set is photographed: distance to the subject, free space kept around it, and how far behind it things stay sharp. */
export interface Lens { dist: number; clear: number; sharp: number }

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, o: THREE.ShaderMaterialParameters = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...o }));
const NOISE = 'float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }';
/** from the depth buffer to metres in front of the camera */
const LIN = `float lin(float d){ return ${(NEAR * FAR).toFixed(4)} / (${FAR.toFixed(4)} - d * ${(FAR - NEAR).toFixed(4)}); }`;

/**
 * Shadows like those of a real softbox: sharp where things touch, softer the further they fall.
 * First look for what blocks the light and how far away it is, then blur by that distance.
 * `spread` is how fast a shadow softens, in shadow-map widths per unit of depth. Negative means the cheap version.
 * Scenery, which is mostly out of focus, gets by with fewer samples.
 */
const SOFT = /* glsl */`
#ifdef USE_SHADOWMAP
  #ifdef SCENERY
    #define LOOK 6
    #define BLUR 8
  #else
    #define LOOK 11
    #define BLUR 20
  #endif
  float softShadow(sampler2D map, vec2 size, float spread, vec3 c) {
    const float SLOPE = .4;   // the further a sample is from the middle, the more it may differ in depth without being a blocker
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, lit = 0.;
    if (spread < 0.) {
      for (int i = 0; i < 6; i++) { float r = sqrt((float(i) + .5) / 6.) * 3. / size.x, a = float(i) * 2.39996 + turn; lit += step(c.z - r * SLOPE, textureLod(map, c.xy + vec2(cos(a), sin(a)) * r, 0.).r); }
      return lit / 6.;
    }
    float wide = spread * .2, sum = 0., n = 0.;
    for (int i = 0; i < LOOK; i++) {
      float k = (float(i) + .5) / float(LOOK), r = k * wide, a = float(i) * 2.39996 + turn, d = textureLod(map, c.xy + vec2(cos(a), sin(a)) * r, 0.).r;
      if (d < c.z - r * SLOPE) { sum += d; n++; }
    }
    if (n < .5) return 1.;
    if (n > float(LOOK) - .5) return 0.;   // nothing but blockers: deep in the shadow
    float blur = clamp((c.z - sum / n) * spread, 1.3 / size.x, wide);
    for (int i = 0; i < BLUR; i++) { float r = sqrt((float(i) + .5) / float(BLUR)) * blur, a = float(i) * 2.39996 + turn; lit += step(c.z - r * SLOPE, textureLod(map, c.xy + vec2(cos(a), sin(a)) * r, 0.).r); }
    return lit / float(BLUR);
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
  let q: Quality = { ratio: 1, samples: 4, mirror: true, ao: true, soft: true, lens: true }, W = 1, H = 1;
  const half = { type: THREE.HalfFloatType, depthBuffer: false };
  const bloomRT = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(1, 1, half));
  const aoRT = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const lensRT = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, half));
  let mirrorRT = new THREE.WebGLRenderTarget(1, 1), main = new THREE.WebGLRenderTarget(1, 1);

  const ao = pass({ depth: { value: null }, rect: { value: new THREE.Vector4() }, lensAt: { value: new THREE.Vector4() }, scale: { value: 1 }, aspect: { value: 1 } }, `
    varying vec2 vUv; uniform sampler2D depth; uniform vec4 rect, lensAt; uniform float scale, aspect; ${NOISE} ${LIN}
    vec3 at(vec2 uv){ float z = lin(texture2D(depth, rect.xy + uv * rect.zw).x); return vec3((uv * 2. - 1. + lensAt.zw) * lensAt.xy * z, -z); }
    void main(){
      if (texture2D(depth, rect.xy + vUv * rect.zw).x > .99999) { gl_FragColor = vec4(1.); return; }
      vec3 p = at(vUv);
      vec2 e = 1. / (rect.zw * vec2(textureSize(depth, 0)));
      vec3 l = p - at(vUv - vec2(e.x, 0.)), r = at(vUv + vec2(e.x, 0.)) - p, b = p - at(vUv - vec2(0., e.y)), t = at(vUv + vec2(0., e.y)) - p;
      vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
      const float R = .55;
      float turn = ign(gl_FragCoord.xy) * 6.2832, sum = 0.;
      float px = min(R * scale / -p.z, .25);
      for (int i = 0; i < 14; i++) {
        float k = (float(i) + .5) / 14., a = float(i) * 2.39996 + turn;
        vec2 uv = vUv + vec2(cos(a) / aspect, sin(a)) * px * k;
        if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) continue;
        vec3 v = at(uv) - p; float d2 = dot(v, v);
        sum += max(dot(v, n) - .008 * -p.z, 0.) / (d2 + .004) * max(1. - d2 / (R * R), 0.);
      }
      gl_FragColor = vec4(vec3(clamp(1. - sum * R * 1.5 / 14. * 1.35, 0., 1.)), 1.);
    }`);

  // out of focus: half the size, with the amount of blur kept in alpha. Only what lies behind the subject is blurred.
  const FOCUS = 'uniform vec2 focus; float soft(float z){ return smoothstep(focus.x, focus.y, z); }';
  const film = pass({ map: { value: null }, depth: { value: null }, focus: { value: new THREE.Vector2() }, rect: { value: new THREE.Vector4() } }, `
    varying vec2 vUv; uniform sampler2D map, depth; uniform vec4 rect; ${FOCUS} ${LIN}
    void main(){ vec2 uv = rect.xy + vUv * rect.zw; gl_FragColor = vec4(min(texture2D(map, uv).rgb, vec3(7.)), soft(lin(texture2D(depth, uv).x))); }`);
  const bokeh = pass({ map: { value: null }, rect: { value: new THREE.Vector4() }, radius: { value: new THREE.Vector2() } }, `
    varying vec2 vUv; uniform sampler2D map; uniform vec4 rect; uniform vec2 radius;
    void main(){
      vec2 uv = rect.xy + vUv * rect.zw; vec4 c = texture2D(map, uv);
      if (c.a < .01) { gl_FragColor = c; return; }
      vec3 sum = c.rgb; float n = 1.; vec2 t = .5 / vec2(textureSize(map, 0)), lo = rect.xy + t, hi = rect.xy + rect.zw - t;   // never touch the band next door
      for (int i = 0; i < 40; i++) {
        float k = sqrt((float(i) + .5) / 40.) * c.a, a = float(i) * 2.39996;
        vec4 s = texture2D(map, clamp(uv + vec2(cos(a), sin(a)) * k * radius, lo, hi));
        float w = smoothstep(-.12, .04, s.a - k);   // sharp things in front must not bleed into the blur
        sum += s.rgb * w; n += w;
      }
      gl_FragColor = vec4(sum / n, c.a);
    }`);

  const down = pass({ map: { value: null }, texel: { value: new THREE.Vector2() }, first: { value: 0 } }, `
    varying vec2 vUv; uniform sampler2D map; uniform vec2 texel; uniform float first;
    vec3 s(vec2 o){ vec3 c = min(texture2D(map, vUv + o * texel).rgb, vec3(5.)); return mix(c, c * smoothstep(1.9, 2.9, max(c.r, max(c.g, c.b))), first); }
    void main(){ gl_FragColor = vec4(s(vec2(0.)) * .5 + (s(vec2(1.)) + s(vec2(-1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.))) * .125, 1.); }`);
  const up = pass({ map: { value: null }, texel: { value: new THREE.Vector2() } }, `
    varying vec2 vUv; uniform sampler2D map; uniform vec2 texel;
    vec3 s(float x, float y){ return texture2D(map, vUv + vec2(x, y) * texel).rgb; }
    void main(){ gl_FragColor = vec4((s(-2.,0.) + s(2.,0.) + s(0.,-2.) + s(0.,2.) + 2. * (s(-1.,-1.) + s(1.,1.) + s(-1.,1.) + s(1.,-1.))) / 12., 1.); }`, { blending: THREE.AdditiveBlending, transparent: true });

  const develop = pass({ map: { value: null }, glow: { value: bloomRT[0].texture }, ao: { value: aoRT.texture }, depth: { value: null }, blurred: { value: lensRT[1].texture }, focus: { value: new THREE.Vector2() }, rect: { value: new THREE.Vector4() }, useAo: { value: 1 }, useLens: { value: 1 } }, `
    varying vec2 vUv; uniform sampler2D map, glow, ao, depth, blurred; uniform vec4 rect; uniform float useAo, useLens; ${NOISE} ${LIN} ${FOCUS}
    vec3 far(vec2 o){ vec2 t = 1. / vec2(textureSize(blurred, 0)); return texture2D(blurred, clamp(vUv + o * t, rect.xy + t * .5, rect.xy + rect.zw - t * .5)).rgb; }
    float shade(float z){   // every sample is the average of four neighbours, which hides the noise pattern
      vec2 e = 1. / vec2(textureSize(ao, 0)); float s = 0., w = 0.;
      for (int i = 0; i < 4; i++) { vec2 uv = vUv + vec2(i % 2 * 2 - 1, i / 2 * 2 - 1) * e; float k = 1e-4 + max(0., 1. - abs(lin(texture2D(depth, uv).x) - z) / (z * .03)); s += texture2D(ao, uv).r * k; w += k; }
      return s / w;
    }
    void main(){
      vec3 c = texture2D(map, vUv).rgb; float z = lin(texture2D(depth, vUv).x);
      if (useLens > .5) {
        float k = smoothstep(.03, .3, soft(z));
        if (k > 0.) c = mix(c, (far(vec2(.75)) + far(vec2(-.75)) + far(vec2(.75, -.75)) + far(vec2(-.75, .75))) * .25, k);
      }
      if (useAo > .5) { float a = shade(z); c *= mix(vec3(1.), mix(c / max(max(c.r, max(c.g, c.b)), 1e-3), vec3(1.), a) * a, .85); }   // shaded colour keeps its hue instead of going grey
      c += texture2D(glow, vUv).rgb * .3;
      float peak = max(c.r, max(c.g, c.b));   // flat colours stay exact, only highlights are compressed
      const float K = .82;
      if (peak > K) { float n = 1. - (1. - K) * (1. - K) / (peak + 1. - 2. * K); c *= n / peak; c = mix(c, vec3(n), 1. - 1. / (.12 * (peak - n) + 1.)); }
      c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
      gl_FragColor = vec4(c + (ign(gl_FragCoord.xy) - .5) / 255., 1.);
    }`);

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
  const blit = (p: FullScreenQuad, t: THREE.WebGLRenderTarget | null) => { gl.setRenderTarget(t); p.render(gl); };
  const u = (p: FullScreenQuad) => (p.material as THREE.ShaderMaterial).uniforms;
  const seen: { rect: Rect; cam: THREE.PerspectiveCamera; focus: THREE.Vector2; part: THREE.Vector4 }[] = [];

  return {
    resize(w: number, h: number, quality: Quality) {
      q = quality; W = w; H = h;
      gl.setPixelRatio(q.ratio); gl.setSize(W, H, false);
      const pw = Math.floor(W * q.ratio), ph = Math.floor(H * q.ratio), hw = Math.ceil(pw / 2), hh = Math.ceil(ph / 2);
      for (const t of [main, mirrorRT]) { t.depthTexture?.dispose(); t.dispose(); }
      main = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType, samples: q.samples, depthTexture: new THREE.DepthTexture(pw, ph) });
      mirrorRT = new THREE.WebGLRenderTarget(q.mirror ? hw : 1, q.mirror ? hh : 1, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(q.mirror ? hw : 1, q.mirror ? hh : 1) });
      aoRT.setSize(q.ao ? hw : 1, q.ao ? hh : 1); for (const t of lensRT) t.setSize(q.lens ? hw : 1, q.lens ? hh : 1);
      bloomRT.forEach((t, i) => t.setSize(Math.max(1, pw >> (i + 1)), Math.max(1, ph >> (i + 1))));
      u(develop).map.value = u(film).map.value = main.texture; u(develop).depth.value = u(ao).depth.value = u(film).depth.value = main.depthTexture;
      u(bokeh).map.value = lensRT[0].texture;
      u(develop).useAo.value = +q.ao; u(develop).useLens.value = +q.lens;
      mirrorUniforms.on.value = +q.mirror; mirrorUniforms.map.value = mirrorRT.texture; mirrorUniforms.deep.value = mirrorRT.depthTexture;
      for (const k of keys) k.shadow.radius = q.soft ? k.userData.spread : -1;
    },
    begin() { seen.length = 0; gl.setScissorTest(false); },
    /** Draw one set into its band. */
    draw(scene: THREE.Scene, c: THREE.PerspectiveCamera, rect: Rect, lens: Lens) {
      c.layers.enable(FLOOR); c.layers.enable(MIRROR);
      clearing.value = Math.max(lens.dist - lens.clear, 0);
      gl.shadowMap.autoUpdate = true;
      if (q.mirror) {
        mirrorCamera(c); area(mirrorRT, rect, q.ratio / 2);
        for (const k of keys) k.shadow.radius = -1;   // it is blurred anyway
        gl.setRenderTarget(mirrorRT); gl.setClearColor(0, 0); gl.clear();
        gl.render(scene, cam);
        gl.shadowMap.autoUpdate = false;
        for (const k of keys) k.shadow.radius = q.soft ? k.userData.spread : -1;
      }
      const v = area(main, rect, q.ratio);
      mirrorUniforms.rect.value.copy(v); mirrorUniforms.size.value.set(main.width, main.height);
      gl.setRenderTarget(main); gl.setClearColor(0, 1); gl.clear();
      gl.render(scene, c);
      gl.shadowMap.autoUpdate = true; clearing.value = 0;
      seen.push({ rect, cam: c, focus: new THREE.Vector2(lens.dist + lens.sharp, lens.dist * 1.9 + lens.sharp), part: new THREE.Vector4() });
    },
    finish() {
      whole(main);
      for (const s of seen) {
        const part = (t: THREE.WebGLRenderTarget, out: THREE.Vector4) => { const v = area(t, s.rect, q.ratio / 2); return out.set(v.x / t.width, v.y / t.height, v.z / t.width, v.w / t.height); };
        if (q.ao) {
          const n = u(ao); part(aoRT, n.rect.value);
          const m = s.cam.projectionMatrix.elements; n.lensAt.value.set(1 / m[0], 1 / m[5], m[8], m[9]); n.scale.value = s.cam.projectionMatrix.elements[5] / 2; n.aspect.value = s.rect.w / s.rect.h;
          blit(ao, aoRT);
        }
        if (q.lens) {
          u(film).rect.value.copy(part(lensRT[0], s.part)); u(film).focus.value.copy(s.focus); blit(film, lensRT[0]);
          const px = s.rect.h * q.ratio * 0.0042; part(lensRT[1], u(bokeh).rect.value); u(bokeh).radius.value.set(px / lensRT[1].width, px / lensRT[1].height); blit(bokeh, lensRT[1]);
        }
      }
      whole(aoRT); lensRT.forEach(whole);
      let from: THREE.WebGLRenderTarget = main;
      for (const t of bloomRT) { const n = u(down); n.map.value = from.texture; n.texel.value.set(1 / from.width, 1 / from.height); n.first.value = +(from === main); blit(down, t); from = t; }
      gl.autoClear = false;
      for (let i = bloomRT.length - 1; i > 0; i--) { const n = u(up); n.map.value = bloomRT[i].texture; n.texel.value.set(1 / bloomRT[i].width, 1 / bloomRT[i].height); blit(up, bloomRT[i - 1]); }
      gl.setRenderTarget(null); gl.setViewport(0, 0, W, H); gl.setScissorTest(true);
      for (const s of seen) {   // whole pixels, so there is no seam between two bands
        const k = q.ratio, x = Math.round(s.rect.x * k), y = Math.round((H - s.rect.y - s.rect.h) * k), x1 = Math.round((s.rect.x + s.rect.w) * k), y1 = Math.round((H - s.rect.y) * k);
        gl.setScissor(x / k, y / k, (x1 - x) / k, (y1 - y) / k);
        u(develop).focus.value.copy(s.focus); u(develop).rect.value.copy(s.part); develop.render(gl);
      }
    },
  };
}
