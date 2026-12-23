import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FLOOR, MIRROR, mirrorUniforms } from './kit';

/** What the machine can afford. main.ts steps down when frames come in late. */
export interface Quality { ratio: number; samples: number; mirror: boolean; ao: boolean }
export interface Rect { x: number; y: number; w: number; h: number }

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, o: THREE.ShaderMaterialParameters = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...o }));
const NOISE = 'float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }';

/**
 * Every set is drawn into one HDR picture. On the way it gets a blurred reflection in the floor and
 * soft contact shading; at the end lights glow and the picture is developed to the screen.
 */
export function createStage(gl: THREE.WebGLRenderer) {
  let q: Quality = { ratio: 1, samples: 4, mirror: true, ao: true }, W = 1, H = 1;
  const half = { type: THREE.HalfFloatType, depthBuffer: false };
  const bloomRT = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(1, 1, half));
  const aoRT = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const mirrorRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  let main = new THREE.WebGLRenderTarget(1, 1);
  mirrorUniforms.map.value = mirrorRT.texture;

  const ao = pass({ depth: { value: null }, rect: { value: new THREE.Vector4() }, inv: { value: new THREE.Matrix4() }, scale: { value: 1 }, aspect: { value: 1 } }, `
    varying vec2 vUv; uniform sampler2D depth; uniform vec4 rect; uniform mat4 inv; uniform float scale, aspect; ${NOISE}
    vec3 at(vec2 uv){ float d = texture2D(depth, rect.xy + uv * rect.zw).x; vec4 p = inv * vec4(vec3(uv, d) * 2. - 1., 1.); return p.xyz / p.w; }
    void main(){
      if (texture2D(depth, rect.xy + vUv * rect.zw).x > .99999) { gl_FragColor = vec4(1.); return; }
      vec3 p = at(vUv);
      vec2 e = 1. / (rect.zw * vec2(textureSize(depth, 0)));
      vec3 l = p - at(vUv - vec2(e.x, 0.)), r = at(vUv + vec2(e.x, 0.)) - p, b = p - at(vUv - vec2(0., e.y)), t = at(vUv + vec2(0., e.y)) - p;
      vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
      const float R = .42;
      float turn = ign(gl_FragCoord.xy) * 6.2832, sum = 0.;
      float px = min(R * scale / -p.z, .25);
      for (int i = 0; i < 14; i++) {
        float k = (float(i) + .5) / 14., a = float(i) * 2.39996 + turn;
        vec2 uv = vUv + vec2(cos(a) / aspect, sin(a)) * px * k;
        if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) continue;
        vec3 v = at(uv) - p; float d2 = dot(v, v);
        sum += max(dot(v, n) - .008 * -p.z, 0.) / (d2 + .004) * max(1. - d2 / (R * R), 0.);
      }
      gl_FragColor = vec4(vec3(clamp(1. - sum * R * 1.5 / 14. * 1.6, 0., 1.)), 1.);
    }`);

  const down = pass({ map: { value: null }, texel: { value: new THREE.Vector2() }, first: { value: 0 } }, `
    varying vec2 vUv; uniform sampler2D map; uniform vec2 texel; uniform float first;
    vec3 s(vec2 o){ vec3 c = min(texture2D(map, vUv + o * texel).rgb, vec3(5.)); return mix(c, c * smoothstep(1.9, 2.9, max(c.r, max(c.g, c.b))), first); }
    void main(){ gl_FragColor = vec4(s(vec2(0.)) * .5 + (s(vec2(1.)) + s(vec2(-1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.))) * .125, 1.); }`);
  const up = pass({ map: { value: null }, texel: { value: new THREE.Vector2() } }, `
    varying vec2 vUv; uniform sampler2D map; uniform vec2 texel;
    vec3 s(float x, float y){ return texture2D(map, vUv + vec2(x, y) * texel).rgb; }
    void main(){ gl_FragColor = vec4((s(-2.,0.) + s(2.,0.) + s(0.,-2.) + s(0.,2.) + 2. * (s(-1.,-1.) + s(1.,1.) + s(-1.,1.) + s(1.,-1.))) / 12., 1.); }`, { blending: THREE.AdditiveBlending, transparent: true });

  const develop = pass({ map: { value: null }, glow: { value: bloomRT[0].texture }, ao: { value: aoRT.texture }, depth: { value: null }, useAo: { value: 1 } }, `
    varying vec2 vUv; uniform sampler2D map, glow, ao, depth; uniform float useAo; ${NOISE}
    float lin(float d){ return .1 / (1.0013 - d); }
    float shade(){
      vec2 e = 1. / vec2(textureSize(ao, 0)); float z = lin(texture2D(depth, vUv).x), s = 0., w = 0.;
      for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
        vec2 uv = vUv + (vec2(x, y) + .5) * e;
        float k = 1e-4 + max(0., 1. - abs(lin(texture2D(depth, uv).x) - z) / (z * .03)); s += texture2D(ao, uv).r * k; w += k;
      }
      return s / w;
    }
    void main(){
      vec3 c = texture2D(map, vUv).rgb;
      if (useAo > .5) { float a = shade(); c *= mix(vec3(1.), mix(c / max(max(c.r, max(c.g, c.b)), 1e-3), vec3(1.), a) * a, .85); }   // shaded colour keeps its hue instead of going grey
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
  const seen: { rect: Rect; cam: THREE.PerspectiveCamera }[] = [];

  return {
    resize(w: number, h: number, quality: Quality) {
      q = quality; W = w; H = h;
      gl.setPixelRatio(q.ratio); gl.setSize(W, H, false);
      const pw = Math.floor(W * q.ratio), ph = Math.floor(H * q.ratio);
      main.depthTexture?.dispose(); main.dispose();
      main = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType, samples: q.samples, depthTexture: new THREE.DepthTexture(pw, ph) });
      mirrorRT.setSize(Math.ceil(pw / 2), Math.ceil(ph / 2)); aoRT.setSize(Math.ceil(pw / 2), Math.ceil(ph / 2));
      bloomRT.forEach((t, i) => t.setSize(Math.max(1, pw >> (i + 1)), Math.max(1, ph >> (i + 1))));
      u(develop).map.value = main.texture; u(develop).depth.value = u(ao).depth.value = main.depthTexture;
      u(develop).useAo.value = +q.ao; mirrorUniforms.on.value = +q.mirror;
    },
    begin() { seen.length = 0; gl.setScissorTest(false); },
    /** Draw one set into its band. */
    draw(scene: THREE.Scene, c: THREE.PerspectiveCamera, rect: Rect) {
      c.layers.enable(FLOOR); c.layers.enable(MIRROR);
      gl.shadowMap.autoUpdate = true;
      if (q.mirror) {
        mirrorCamera(c); area(mirrorRT, rect, q.ratio / 2);
        gl.setRenderTarget(mirrorRT); gl.setClearColor(0, 0); gl.clear();
        gl.render(scene, cam);
        gl.shadowMap.autoUpdate = false;
      }
      const v = area(main, rect, q.ratio);
      mirrorUniforms.rect.value.copy(v); mirrorUniforms.size.value.set(main.width, main.height);
      gl.setRenderTarget(main); gl.setClearColor(0, 1); gl.clear();
      gl.render(scene, c);
      gl.shadowMap.autoUpdate = true;
      seen.push({ rect, cam: c });
    },
    finish() {
      whole(main);
      if (q.ao) for (const s of seen) {
        const v = area(aoRT, s.rect, q.ratio / 2), n = u(ao);
        n.rect.value.set(v.x / aoRT.width, v.y / aoRT.height, v.z / aoRT.width, v.w / aoRT.height);
        n.inv.value.copy(s.cam.projectionMatrixInverse); n.scale.value = s.cam.projectionMatrix.elements[5] / 2; n.aspect.value = s.rect.w / s.rect.h;
        blit(ao, aoRT);
      }
      whole(aoRT);
      let from: THREE.WebGLRenderTarget = main;
      for (const t of bloomRT) { const n = u(down); n.map.value = from.texture; n.texel.value.set(1 / from.width, 1 / from.height); n.first.value = +(from === main); blit(down, t); from = t; }
      gl.autoClear = false;
      for (let i = bloomRT.length - 1; i > 0; i--) { const n = u(up); n.map.value = bloomRT[i].texture; n.texel.value.set(1 / bloomRT[i].width, 1 / bloomRT[i].height); blit(up, bloomRT[i - 1]); }
      gl.setRenderTarget(null); gl.setViewport(0, 0, W, H); gl.setScissorTest(false);
      develop.render(gl);
      gl.setScissorTest(true);
    },
  };
}
