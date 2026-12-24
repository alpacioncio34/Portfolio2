import * as THREE from 'three';
import { canvasTexture, scenic, still, type Studio, type Tone, v3 } from '../kit';
import { dice, plantInto, type Put, Scenery, unseen } from '../scenery';
import { merge, moved } from '../shapes';
import { sheet } from '../surfaces';

/** The robot's home: a workshop with tall windows, where people come and go. */
const X = 6.6, BACK = -4.6, FRONT = 7.4, HIGH = 4, MID = (BACK + FRONT) / 2;
const WARM = '#ffd592', CREAM = '#f7f1e1', INK = '#12382d', SUN = '#ffcf4a', CORAL = '#e8694a', GREEN = '#0b6a50';
/** Every wall from the inside: x goes to the right along it, z comes into the room. */
const WEST: Put = { x: -X, z: MID, ry: Math.PI / 2 }, SOUTH: Put = { z: FRONT, ry: Math.PI }, NORTH: Put = { z: BACK }, EAST: Put = { x: X, z: MID, ry: -Math.PI / 2 };
const WINDOWS = [-4.2, -1.4, 1.4, 4.2], WIDE = 2.1, LOW = 0.8, TOP = 2.7;

/** Polished terrazzo in big slabs, a painted line around the middle of the room and a bay for the robot. */
const chips: { value: THREE.Texture | null } = { value: null };
const TERRAZZO = /* glsl */`uniform sampler2D chips;
void ground(vec2 m, inout vec3 col, inout float wet, inout vec2 n) {
  float fine = near(m, .05), mid = near(m, .3); vec3 base = col, pale = mix(base, vec3(1.), .55);
  vec4 a = cloud(m, 3.7, 0.), b = cloud(m.yx, 1.1, .3), e = cloud(m, 16., .4);
  vec2 g = m / 1.2 + .5, id = floor(g), f = .6 - abs(fract(g) - .5) * 1.2, thin = fwidth(m) + 1e-4; float own = hash(id);
  vec2 seam = smoothstep(thin, -thin, f - .006) * min(vec2(1.), .02 / thin);   // measured across each joint, so that they do not break into dots far away
  vec3 stone = base * (.86 + .1 * own + (e.r - .5) * .2); vec3 chip = texture2D(chips, m / .85 + own * 7.).rgb - .5;
  stone *= 1. + chip * .85 * mix(.35, 1., fine);
  stone = mix(stone, base * .3, max(seam.x, seam.y) * .85);
  stone *= 1. + .55 * exp(-(m.x + 6.6) * .42) * (.75 + .25 * cos((m.y - 1.4) * 2.244 + 3.1416));   // daylight falls in beside the windows
  // the line that keeps the middle free, and the bay
  vec2 q = abs(m - vec2(0., 1.5)) - vec2(4.35, 4.3) + .7; float lane = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .7;
  vec2 p = abs(m) - 1.16 + .3; float bay = length(max(p, 0.)) + min(max(p.x, p.y), 0.) - .3, corner = min(abs(m.x), abs(m.y));
  float mark = max(edge(abs(lane) - .035), edge(abs(bay) - .022) * step(.5, corner)), worn = smoothstep(.22, .5, b.r * .5 + a.g * .25 + b.g * .25);
  stone = mix(stone, base * 1.12, edge(bay) * .35);
  col = mix(stone, pale * (.86 + .2 * b.g), mark * mix(.4, .85, worn));
  float out_ = max(abs(m.x) - ${X.toFixed(2)}, abs(m.y - ${MID.toFixed(2)}) - ${((FRONT - BACK) / 2).toFixed(2)}); col = mix(col, base * .5, smoothstep(-.02, .02, out_));
  wet = mix(.95, .6, mark) * (.82 + .3 * (a.r - .5)); n = slope(m, 1.7) * .16;
}`;
/** Chips of stone, as light and dark specks around middle grey. */
function terrazzo() {
  const S = 512, d = dice(31), t = canvasTexture(S, S, c => {
    c.fillStyle = '#808080'; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 1500; i++) {
      const x = d(0, S), y = d(0, S), r = i < 170 ? d(6, 12) : i < 620 ? d(3, 6) : d(1, 2.6), l = d() < 0.36 ? d(40, 95) : d(135, 232), turn = d(0, 6), n = 4 + Math.floor(d(0, 3));
      c.fillStyle = `rgb(${l},${l},${l})`;
      for (const u of [-S, 0, S]) for (const v of [-S, 0, S]) { if (x + u < -r || x + u > S + r || y + v < -r || y + v > S + r) continue; c.beginPath(); for (let k = 0; k < n; k++) { const a = turn + k / n * 6.283, q = r * (0.72 + ((i * 13 + k * 29) % 17) / 40); c.lineTo(x + u + Math.cos(a) * q, y + v + Math.sin(a) * q * 0.8); } c.fill(); }
    }
  }).tex;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 3;
  return t;
}
export const WORKSHOP: Studio = { shadow: 0.46, reach: 7.6, mirror: 0.75, softness: 0.1, ground: TERRAZZO, uniforms: { chips }, far: [7, 34], pool: 9.5, rim: v3(-8, 5, 1.5) };

/** Glazed tiles below, plaster above, the light of the lamps, and a board with holes for tools. */
const WALLS = { name: 'workshop wall', glsl: /* glsl */`
float luck(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void paint(vec3 at, vec3 face, inout vec3 col, inout float rough) {
  bool long_ = abs(face.x) > .5; vec2 p = vec2(long_ ? at.z : at.x, at.y), size = vec2(.3, .15), g = p / size; g.x += .5 * mod(floor(g.y), 2.);
  vec2 f = abs(fract(g) - .5) * size, w = fwidth(p); float e = max(w.x, w.y) + 1e-4, low = smoothstep(e, -e, at.y - 1.2);
  float joint = min(size.x * .5 - f.x, size.y * .5 - f.y), seen = 1. - smoothstep(.015, .06, e);
  vec3 tile = col * (.6 + .2 * luck(floor(g))) * mix(.94, mix(.5, 1., smoothstep(.002, .004 + e, joint)), seen);
  vec3 plain = col * mix(1.05, .5, smoothstep(1.5, 3.3, at.y));
  rough = mix(rough, .26, low);
  if (face.z > .5 && at.z < ${(BACK + 0.1).toFixed(2)}) {
    // tool board
    vec2 q = abs(p - vec2(-2.55, 1.74)) - vec2(2.2, .47); float board = smoothstep(e, -e, max(q.x, q.y)), hole = length(fract(p / .06) * .06 - .03) - .0075;
    plain = mix(plain, col * 1.35 * mix(1., mix(1., .3, smoothstep(e, -e, hole)), 1. - smoothstep(.006, .02, e)), board);
    vec2 u = p - vec2(-3.1, 2.85), v = p - vec2(-1.28, 2.85); float lit = exp(-dot(u, u) * 1.1) + exp(-dot(v, v) * 1.1);
    plain = plain * (1. + 1.1 * lit) + vec3(.16, .1, .03) * lit; tile = tile * (1. + .4 * lit) + vec3(.05, .032, .01) * lit;
  } else if (face.x > .5) {
    // up and down from the lamps between the windows
    float u = mod(at.z, 2.8) - 1.4, v = at.y - 2.12, k = abs(v), beam = smoothstep(.08, .22, k) * exp(-k * 1.5) * exp(-pow(u / (.1 + k * .36), 2.));
    plain = plain * (1. + 1.6 * beam) + vec3(.5, .33, .12) * beam; tile = tile * (1. + beam) + vec3(.2, .13, .05) * beam;
  }
  col = mix(plain, tile, low) * mix(.62, 1., smoothstep(0., .35, at.y));
}` };

/** Everything printed, drawn or shown on a screen. All words are also in the text of the page. */
type Cell = [number, number, number, number];
const SIZE = 1024, uv = ([x, y, w, h]: Cell): Cell => [x / SIZE, 1 - (y + h) / SIZE, (x + w) / SIZE, 1 - y / SIZE];
const POSTER = (i: number): Cell => [i * 256, 0, 256, 362], BOARD: Cell = [0, 362, 512, 331], SCREEN: Cell = [512, 362, 512, 331], PAPER = (i: number): Cell => [i * 128, 693, 128, 181], TAG = (i: number): Cell => [i * 150, 874, 150, 150], EXIT: Cell = [600, 874, 300, 150];
function pictures() {
  const t = canvasTexture(SIZE, SIZE, c => {
    const d = dice(9), on = ([x, y, w, h]: Cell, paper: string, draw: (w: number, h: number) => void) => { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); c.fillStyle = paper; c.fillRect(0, 0, w, h); c.lineCap = c.lineJoin = 'round'; draw(w, h); c.restore(); };
    const disc = (x: number, y: number, r: number, k: string) => { c.fillStyle = k; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }, arc = (x: number, y: number, r: number, a: number, b: number) => { c.beginPath(); c.arc(x, y, r, a, b); c.stroke(); };
    const line = (...p: number[]) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); }, pen = (k: string, w: number) => { c.strokeStyle = k; c.lineWidth = w; };
    const word = (s: string, x: number, y: number, size: number, k: string, face = '"Anybody Variable"', weight = 850) => { c.fillStyle = k; c.font = `${weight} ${size}px ${face}, sans-serif`; c.textAlign = 'center'; c.fillText(s, x, y); };
    // four posters: what the robot looks for
    on(POSTER(0), INK, w => { pen(SUN, 11); c.beginPath(); c.moveTo(38, 150); c.quadraticCurveTo(w / 2, 44, w - 38, 150); c.quadraticCurveTo(w / 2, 256, 38, 150); c.stroke(); disc(w / 2, 150, 42, SUN); disc(w / 2, 150, 19, INK); disc(w / 2 + 13, 137, 8, CREAM); word('gaze', w / 2, 322, 52, CREAM); });
    on(POSTER(1), CREAM, w => { disc(w / 2, 84, 32, GREEN); c.fillStyle = GREEN; c.beginPath(); c.roundRect(w / 2 - 56, 126, 112, 126, 36); c.fill(); pen(CORAL, 11); line(w / 2, 186, w - 30, 186); line(w - 54, 164, w - 30, 186, w - 54, 208); word('body', w / 2, 322, 52, GREEN); });
    on(POSTER(2), GREEN, w => { pen(CREAM, 9); for (let i = 1; i < 5; i++) { c.globalAlpha = 1.1 - i * 0.18; arc(44, 156, i * 42, -0.62, 0.62); } c.globalAlpha = 1; disc(44, 156, 18, SUN); disc(206, 156, 13, CREAM); word('distance', w / 2, 322, 43, CREAM); });
    on(POSTER(3), SUN, w => { pen(INK, 25); for (const [a, b, x, y] of [[104, 160, 82, 82], [121, 150, 114, 56], [139, 150, 148, 58], [156, 162, 180, 86]]) line(a, b, x, y); line(98, 206, 58, 158); c.fillStyle = INK; c.beginPath(); c.roundRect(90, 146, 80, 100, 32); c.fill(); word('gestures', w / 2, 322, 43, INK); });
    // the plan on the white board
    on(BOARD, '#eef4ee', (w, h) => {
      const hand = '"Hanken Grotesk Variable"'; pen(INK, 4); c.strokeRect(28, 196, 74, 44); c.strokeRect(42, 158, 46, 30); arc(56, 173, 6, 0, 7); arc(75, 173, 6, 0, 7); arc(44, 246, 11, 0, 7); arc(86, 246, 11, 0, 7); line(80, 158, 84, 138);
      pen(GREEN, 3); c.setLineDash([9, 9]); line(96, 170, 318, 79); line(96, 178, 318, 263); c.setLineDash([]); for (const r of [90, 150, 210]) arc(92, 174, r, -0.36, 0.36);
      for (const [x, y, k, s, turn] of [[190, 170, CORAL, 'wants something', 0], [276, 118, GREEN, 'just curious', 1], [336, 214, INK, 'not aware', 1]] as const) { pen(k, 5); arc(x, y - 34, 11, 0, 7); line(x, y - 22, x, y + 14); line(x - 12, y + 42, x, y + 14, x + 12, y + 42); line(x - (turn ? 6 : 24), y - (turn ? -8 : 28), x, y - 14, x + 14, y + 8); word(s, x + (turn ? 74 : -14), y + (turn ? -22 : 116), 19, k, hand, 650); }
      pen(INK, 3); line(382, 292, 382, 210); line(382, 292, 492, 292); pen(CORAL, 5); c.beginPath(); c.moveTo(386, 286); c.bezierCurveTo(420, 284, 424, 226, 486, 222); c.stroke();
      word('gaze + body + distance + gestures', w / 2 + 4, h - 14, 21, INK, hand, 700); word('Who is watching?', 118, 52, 30, INK, hand, 800); pen(CORAL, 4); line(24, 64, 212, 60);
    });
    // what the robot sees, on a screen
    on(SCREEN, '#062620', (w, h) => {
      const g = c.createLinearGradient(0, h * 0.45, 0, h); g.addColorStop(0, '#0a3a30'); g.addColorStop(1, '#15806a'); c.fillStyle = g; c.fillRect(0, h * 0.45, w, h);
      for (const [x, y, s, k, box] of [[96, 236, 0.72, '#2f9d80', '#dfe7e2'], [398, 232, 0.66, '#2a8f74', '#8fd0ff'], [250, 286, 1.12, '#ffcf4a', '#ffcf4a']] as const) {
        disc(x, y - 150 * s, 21 * s, k); c.beginPath(); c.roundRect(x - 31 * s, y - 124 * s, 62 * s, 76 * s, 20 * s); c.roundRect(x - 26 * s, y - 60 * s, 22 * s, 66 * s, 8); c.roundRect(x + 4 * s, y - 60 * s, 22 * s, 66 * s, 8); c.fill();
        pen(box, 3); c.strokeRect(x - 46 * s, y - 182 * s, 92 * s, 196 * s); c.fillStyle = box; c.fillRect(x - 46 * s, y - 200 * s, 66 * s, 18 * s);
      }
      for (let i = 0; i < 4; i++) { c.fillStyle = ['#ffcf4a', '#8fd0ff', '#dfe7e2', '#ff9d80'][i]; c.fillRect(w - 74, 18 + i * 17, 54 - i * 11, 8); }
    });
    // notes
    for (let i = 0; i < 8; i++) on(PAPER(i), [CREAM, '#ffffff', '#e2f3ea', '#ffe9a8'][i % 4], (_, h) => {
      c.fillStyle = [GREEN, CORAL, INK][i % 3]; c.fillRect(14, 16, 58 + (i * 23) % 40, 9);
      if (i % 3 === 0) { pen(INK, 2); line(18, 118, 18, 44); line(18, 118, 110, 118); pen(CORAL, 4); line(20, 108, 44, 92, 62, 98, 84, 62, 108, 52); }
      else if (i % 3 === 1) { pen(GREEN, 3); c.strokeRect(20, 40, 88, 62); arc(64, 71, 17, 0, 7); line(20, 71, 47, 71); line(81, 71, 108, 71); }
      c.fillStyle = 'rgba(18,56,45,.42)'; for (let y = i % 3 === 2 ? 38 : 126; y < h - 14; y += 10) c.fillRect(14, y, d(54, 100), 4);
    });
    // markers a camera can find
    for (let i = 0; i < 4; i++) on(TAG(i), '#f2f5ef', () => { c.fillStyle = '#0a1f18'; c.fillRect(12, 12, 126, 126); c.fillStyle = '#f2f5ef'; for (let k = 0; k < 16; k++) if ((0x5b3a9c76 >> ((k * 7 + i * 5) % 31)) & 1) c.fillRect(33 + (k % 4) * 21, 33 + Math.floor(k / 4) * 21, 21.5, 21.5); });
    on(EXIT, '#12936c', () => { pen('#ffffff', 13); disc(132, 34, 12, '#ffffff'); line(126, 58, 112, 92, 128, 108, 118, 136); line(112, 92, 88, 112, 66, 112); line(120, 62, 96, 70, 86, 88); line(126, 62, 146, 78, 162, 70); c.strokeRect(206, 24, 62, 112); });
  });
  t.tex.anisotropy = 8;
  document.fonts.load('850 52px "Anybody Variable"').then(() => document.fonts.load('700 21px "Hanken Grotesk Variable"')).then(t.redraw).catch(() => {});
  return t.tex;
}

export function* workshop(scene: THREE.Scene, tone: Tone) {
  chips.value = terrazzo(); yield;
  const room = still(new THREE.Group()), atlas = pictures(), prints = scenic(new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.55 })), d = dice(23);
  yield;
  const walls = new Scenery(tone, { rough: 0.85, grounded: 0, wide: 40, paint: WALLS }), s = new Scenery(tone, { surface: 'paint', rough: 0.6, grounded: 0.45, wide: 7, prints }), plane = (w: number, h: number) => new THREE.PlaneGeometry(w, h);
  // --- walls. The one with the windows is long and faces the camera
  const wall = (side: Put, long: number, holes: Cell[] = []) => walls.at(side, () => {   // holes: middle, width, from, to
    const part = (a: number, b: number, lo: number, hi: number) => { if (b > a && hi > lo) walls.box(b - a, hi - lo, 0.26, 0, (a + b) / 2, (lo + hi) / 2, -0.13, { r: 0 }); }; let x = -long / 2;
    for (const [c, w, lo, hi] of holes) { part(x, c - w / 2, 0, HIGH); part(c - w / 2, c + w / 2, 0, lo); part(c - w / 2, c + w / 2, hi, HIGH); x = c + w / 2; }
    part(x, long / 2, 0, HIGH);
  });
  wall(WEST, FRONT - BACK, WINDOWS.map(x => [x, WIDE, LOW, TOP] as Cell)); wall(SOUTH, X * 2, [[-1.4, 2, 0, 2.34]]); wall(NORTH, X * 2); wall(EAST, FRONT - BACK);
  walls.at(WEST, () => { for (const x of [-2.8, 0, 2.8]) walls.box(0.4, HIGH, 0.09, 0, x, HIGH / 2, 0.045); });
  for (const [side, long] of [[WEST, FRONT - BACK], [SOUTH, X * 2], [NORTH, X * 2], [EAST, FRONT - BACK]] as const) s.at(side, () => {
    const parts: [number, number][] = side === SOUTH ? [[-X, -2.5], [-0.3, X]] : [[-long / 2, long / 2]];
    for (const [a, b] of parts) s.box(b - a, 0.045, 0.045, 0.55, (a + b) / 2, 1.215, 0.015).box(b - a, 0.13, 0.03, -0.6, (a + b) / 2, 0.065, 0.012);
  });
  yield;
  // --- windows: steel frames, blinds, sills and radiators
  s.at(WEST, () => {
    WINDOWS.forEach((c, i) => s.at({ x: c }, () => {
      const h = TOP - LOW, y = (TOP + LOW) / 2, down = [0.5, 0.26, 0.72, 0.4][i];
      for (const e of [-1, 1]) s.box(0.06, h, 0.1, -0.62, e * (WIDE / 2 - 0.03), y, -0.08).box(WIDE, 0.06, 0.1, -0.62, 0, y + e * (h / 2 - 0.03), -0.08);
      for (let k = 1; k < 4; k++) s.box(0.026, h, 0.05, -0.62, (k / 4 - 0.5) * WIDE, y, -0.09, { r: 0 }).box(WIDE, 0.026, 0.05, -0.62, 0, LOW + k / 4 * h, -0.09, { r: 0 });
      s.box(WIDE + 0.14, 0.05, 0.36, 0.62, 0, LOW - 0.025, 0.1);
      s.tube(0.045, 0.045, WIDE - 0.08, 0.3, 0, TOP - 0.05, 0.02, { rz: Math.PI / 2, n: 12 }).glow(plane(WIDE - 0.14, down), '#7fcbae', 0.6, { y: TOP - 0.06 - down / 2, z: 0.02 }).box(WIDE - 0.12, 0.028, 0.028, 0.7, 0, TOP - 0.07 - down, 0.02).bar(v3(WIDE / 2 - 0.12, TOP - 0.06, 0.05), v3(WIDE / 2 - 0.12, TOP - 1.15, 0.05), 0.004, 0.8, 4);
      for (let k = 0; k < 21; k++) s.box(0.058, 0.48, 0.075, 0.42, (k - 10) * 0.08, 0.39, 0.1, { r: 0.018 });
      s.bar(v3(-0.92, 0.17, 0.1), v3(0.98, 0.17, 0.1), 0.014, 0.2).bar(v3(0.98, 0.17, 0.1), v3(0.98, 0, 0.1), 0.014, 0.2).tube(0.03, 0.026, 0.07, 0.8, 0.9, 0.17, 0.15, { rx: Math.PI / 2, n: 12 });
    }));
    for (const x of [-2.8, 0, 2.8]) { s.box(0.09, 0.09, 0.08, -0.4, x, 2.12, 0.12).tube(0.055, 0.055, 0.2, -0.45, x, 2.12, 0.2, { n: 18 }); for (const e of [-1, 1]) s.glow(new THREE.CircleGeometry(0.046, 18).rotateX(-e * Math.PI / 2), WARM, 3.2, { x, y: 2.12 + e * 0.102, z: 0.2 }); }
    // air duct along the wall
    s.tube(0.17, 0.17, 12, -0.42, 0, 3.12, 0.34, { rz: Math.PI / 2, n: 24 }); for (let i = 0; i < 9; i++) s.add(new THREE.TorusGeometry(0.173, 0.014, 6, 24).rotateY(Math.PI / 2), -0.25, { x: -5.4 + i * 1.35, y: 3.12, z: 0.34 }).box(0.03, 0.8, 0.012, -0.3, -5.1 + i * 1.35, 3.6, 0.34, { r: 0 });
    for (const x of [-4.2, -1.4, 1.4, 4.2]) { s.box(0.62, 0.15, 0.03, -0.1, x, 3.06, 0.505); for (let k = 0; k < 5; k++) s.box(0.56, 0.008, 0.02, -0.7, x, 3.01 + k * 0.025, 0.515, { r: 0 }); }
    // on the sills
    for (const [x, k] of [[-4.95, 0.36], [-3.62, 0.3], [-0.72, 0.4], [0.62, 0.34], [1.95, 0.3], [3.7, 0.36]]) { s.tube(0.085, 0.062, 0.13, x < -4 || x > 1 ? 0.85 : 0.35, x, LOW + 0.065, 0.12, { n: 20 }); plantInto(s, 'bush', { x, y: LOW + 0.1, z: 0.12, s: k }, { seed: Math.round(x * 10) + 90, n: 15, shade: [-0.5, 0.05] }); }
    let x = -2.2; for (let i = 0; i < 9; i++) { const w = d(0.025, 0.05), h = d(0.2, 0.29); s.box(w, h, 0.18, d(-0.5, 0.8), x + w / 2, LOW + h / 2, 0.12, { r: 0.004, rz: i === 8 ? 0.16 : 0 }); x += w + 0.003; }
  });
  yield;
  // --- under the windows: a bench, a table with a robot that is being built, plants
  const pot = (x: number, z: number, r: number, kind: 'palm' | 'bush' | 'grass', k: number, seed: number, t = 0.8) => { s.tube(r, r * 0.76, r * 1.7, t, x, r * 0.85, z, { n: 32 }).tube(r * 0.9, r * 0.9, 0.02, -0.9, x, r * 1.62, z, { n: 24 }); plantInto(s, kind, { x, y: r * 1.6, z, s: k }, { seed, shade: [-0.55, 0.02] }); };
  const seat = (x: number, z: number, w: number) => { s.box(w, 0.05, 0.4, 0.6, x, 0.45, z); for (const e of [-1, 1]) { s.box(0.05, 0.43, 0.05, -0.55, x + e * (w / 2 - 0.12), 0.215, z - 0.14).box(0.05, 0.43, 0.05, -0.55, x + e * (w / 2 - 0.12), 0.215, z + 0.14).box(0.05, 0.04, 0.3, -0.55, x + e * (w / 2 - 0.12), 0.16, z); } };
  const stool = (x: number, z: number) => { s.tube(0.17, 0.165, 0.05, 0.6, x, 0.66, z, { n: 28 }).add(new THREE.TorusGeometry(0.17, 0.01, 6, 28).rotateX(Math.PI / 2), -0.4, { x, y: 0.26, z }); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.6; s.bar(v3(x + Math.sin(a) * 0.09, 0.64, z + Math.cos(a) * 0.09), v3(x + Math.sin(a) * 0.21, 0, z + Math.cos(a) * 0.21), 0.013, -0.4, 8); } };
  const wheel = (p: Put) => s.at(p, () => { s.add(new THREE.TorusGeometry(0.105, 0.048, 10, 28), -0.88).tube(0.075, 0.075, 0.07, 0.85, 0, 0, 0, { rx: Math.PI / 2, n: 24 }).tube(0.024, 0.024, 0.085, 0.1, 0, 0, 0, { rx: Math.PI / 2, n: 12 }); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; s.box(0.03, 0.02, 0.085, -0.92, Math.sin(a) * 0.15, Math.cos(a) * 0.15, 0, { rz: -a, r: 0 }); } });
  const head = (p: Put) => s.at(p, () => { s.box(0.46, 0.24, 0.22, 0.92, 0, 0, 0, { r: 0.07 }).box(0.41, 0.18, 0.03, -0.75, 0, 0, 0.105, { r: 0.014 }); for (const e of [-1, 1]) s.tube(0.066, 0.072, 0.05, 0.6, e * 0.105, 0, 0.13, { rx: Math.PI / 2, n: 24 }).tube(0.052, 0.052, 0.052, -0.95, e * 0.105, 0, 0.131, { rx: Math.PI / 2, n: 20 }).tube(0.036, 0.036, 0.03, 0.3, e * 0.24, 0, 0, { rz: Math.PI / 2, n: 16 }); });
  s.at(WEST, () => {
    seat(-4.2, 0.72, 1.9); s.box(0.3, 0.38, 0.2, -0.45, -3.55, 0.66, 0.7, { r: 0.08, ry: 0.2 }).box(0.22, 0.2, 0.06, -0.25, -3.52, 0.6, 0.81, { r: 0.03, ry: 0.2 }); for (let i = 0; i < 3; i++) s.box(0.26 - i * 0.02, 0.035, 0.19, [0.85, 0.15, -0.4][i], -4.75, 0.493 + i * 0.036, 0.72, { r: 0.006, ry: i * 0.16 });
    // the table
    s.box(1.9, 0.05, 0.72, 0.62, -1.4, 0.88, 0.82).box(1.8, 0.07, 0.62, -0.4, -1.4, 0.82, 0.82); for (const a of [-0.86, 0.86]) for (const b of [0.54, 1.1]) s.box(0.055, 0.82, 0.055, -0.55, -1.4 + a, 0.41, b); s.box(1.72, 0.03, 0.56, 0.1, -1.4, 0.24, 0.82);
    for (const [x, w, h] of [[-2.0, 0.4, 0.24], [-1.5, 0.34, 0.3], [-1.0, 0.44, 0.2]]) s.box(w, h, 0.36, d(-0.3, 0.5), x, 0.255 + h / 2, 0.82);
    s.box(0.62, 0.22, 0.42, 0.9, -1.2, 1.1, 0.8, { r: 0.07 }).box(0.64, 0.05, 0.44, 0.1, -1.2, 1.04, 0.8, { r: 0.02 }).box(0.44, 0.05, 0.3, -0.7, -1.2, 1.22, 0.8).tube(0.06, 0.08, 0.05, -0.3, -1.2, 1.26, 0.8, { n: 20 }); for (let i = 0; i < 5; i++) s.add(new THREE.TorusGeometry(0.036, 0.011, 6, 16).rotateX(Math.PI / 2), -0.6, { x: -1.2, y: 1.29 + i * 0.018, z: 0.8 });
    head({ x: -1.86, y: 1.03, z: 0.9, ry: 0.5 }); for (const [x, z, r] of [[-0.66, 0.62, 0.2], [-0.6, 0.98, -0.3]]) wheel({ x, y: 1.06, z, ry: r }); wheel({ x: -2.15, y: 0.95, z: 0.62, rx: Math.PI / 2 });
    stool(-2.05, 1.5); stool(-0.75, 1.42);
    // plants
    pot(-5.55, 0.5, 0.22, 'bush', 1.55, 4); pot(1.02, 0.6, 0.2, 'bush', 1.15, 7, 0.3); pot(1.72, 0.7, 0.24, 'palm', 1.35, 12); pot(2.3, 0.55, 0.17, 'grass', 0.8, 5, 0.1); pot(5.5, 0.6, 0.24, 'bush', 1.5, 21);
    seat(4.1, 0.72, 1.7);
  });
  yield;
  // --- the wall opposite: doors, a clock, notes, posters. The robot looks at it all day
  s.at(SOUTH, () => {
    for (const e of [-1, 1]) {
      s.box(0.09, 2.4, 0.3, 0.5, -1.4 + e * 1.0, 1.2, -0.08).box(0.92, 2.28, 0.055, 0.2, -1.4 + e * 0.475, 1.15, -0.12).box(0.8, 0.28, 0.02, 0.6, -1.4 + e * 0.475, 0.2, -0.085).box(0.62, 0.04, 0.05, 0.8, -1.4 + e * 0.475, 1.02, -0.05).box(0.05, 0.05, 0.06, 0.4, -1.4 + e * 0.2, 1.02, -0.075).box(0.05, 0.05, 0.06, 0.4, -1.4 + e * 0.75, 1.02, -0.075);
      s.add(new THREE.TorusGeometry(0.18, 0.022, 8, 36), 0.75, { x: -1.4 + e * 0.475, y: 1.62, z: -0.09 }).glow(new THREE.CircleGeometry(0.175, 32), WARM, 1.25, { x: -1.4 + e * 0.475, y: 1.62, z: -0.088 });
    }
    s.box(2.1, 0.09, 0.3, 0.5, -1.4, 2.36, -0.08).box(1.9, 0.02, 0.1, -0.8, -1.4, 0.01, -0.12, { r: 0 }).box(0.44, 0.22, 0.05, 0.2, -1.4, 2.62, 0.04).print(0.4, 0.2, uv(EXIT), { x: -1.4, y: 2.62, z: 0.067 });
    s.add(new THREE.TorusGeometry(0.215, 0.022, 8, 40), -0.7, { x: 0.35, y: 2.55, z: 0.04 });
    // notice board
    s.box(2.1, 1.12, 0.03, -0.12, 2.15, 1.86, 0.02).box(2.16, 0.045, 0.05, 0.7, 2.15, 2.43, 0.025).box(2.16, 0.045, 0.05, 0.7, 2.15, 1.29, 0.025); for (const e of [-1, 1]) s.box(0.045, 1.14, 0.05, 0.7, 2.15 + e * 1.06, 1.86, 0.025);
    [[-0.84, 0.28, 0], [-0.52, 0.22, 1], [-0.16, 0.3, 2], [0.22, 0.24, 3], [0.56, 0.3, 4], [0.86, 0.2, 5], [-0.8, -0.26, 6], [-0.45, -0.3, 7], [0.2, -0.24, 0], [0.55, -0.28, 5], [0.86, -0.22, 2]].forEach(([x, y, i]) => { const k = d(0.9, 1.15); s.print(0.24 * k, 0.34 * k, uv(PAPER(i)), { x: 2.15 + x, y: 1.86 + y, z: 0.04 + i * 0.0007, rz: d(-0.09, 0.09) }).add(new THREE.SphereGeometry(0.012, 8, 6), [SUN, CORAL][i % 2], { x: 2.15 + x, y: 1.86 + y + 0.14 * k, z: 0.05 }); });
    s.print(0.3, 0.3, uv(TAG(0)), { x: 2.0, y: 1.62, z: 0.043, rz: -0.04 });
    [0, 1, 2, 3].forEach(i => { const x = [3.72, 4.5, 5.28, -3.05][i]; s.box(0.7, 0.98, 0.025, -0.7, x, 1.88, 0.012, { r: 0.004 }).print(0.665, 0.94, uv(POSTER(i)), { x, y: 1.88, z: 0.027 }); });
    seat(2.15, 0.5, 1.9); s.box(0.34, 0.26, 0.2, 0.2, 2.75, 0.6, 0.48, { r: 0.05 }).add(new THREE.TorusGeometry(0.08, 0.012, 6, 18, Math.PI), -0.6, { x: 2.75, y: 0.73, z: 0.48 });
    pot(-2.75, 0.4, 0.18, 'bush', 1.0, 15, 0.3); pot(3.55, 0.42, 0.18, 'bush', 0.95, 18, 0.85);
    // fire extinguisher
    s.tube(0.065, 0.065, 0.38, CORAL, 0.35, 0.72, 0.1, { n: 20 }).add(new THREE.SphereGeometry(0.065, 20, 8, 0, 7, 0, 1.57), CORAL, { x: 0.35, y: 0.91, z: 0.1 }).box(0.05, 0.06, 0.12, -0.8, 0.35, 0.99, 0.12).bar(v3(0.35, 0.99, 0.14), v3(0.44, 0.7, 0.15), 0.01, -0.85).box(0.2, 0.2, 0.012, CORAL, 0.35, 1.45, 0.01, { r: 0.004 });
    // white board on wheels
    s.at({ x: -4.65, z: 0.95, ry: 0.2 }, () => {
      s.box(1.96, 1.3, 0.035, 0.75, 0, 1.45, 0).print(1.86, 1.2, uv(BOARD), { y: 1.45, z: 0.0195 }).box(1.5, 0.03, 0.09, 0.5, 0, 0.81, 0.05); for (const [x, k] of [[-0.3, CORAL], [-0.14, GREEN], [0.05, INK]] as const) s.tube(0.01, 0.01, 0.13, k, x, 0.835, 0.06, { rz: Math.PI / 2, n: 8 });
      for (const e of [-1, 1]) { s.box(0.045, 2.0, 0.045, 0.2, e * 0.95, 1.1, -0.04).box(0.05, 0.045, 0.62, 0.2, e * 0.95, 0.1, -0.02); for (const z of [-0.29, 0.25]) s.tube(0.04, 0.04, 0.03, -0.85, e * 0.95, 0.04, z, { rz: Math.PI / 2, n: 14 }); }
    });
  });
  yield;
  // --- the work bench behind the robot
  s.at(NORTH, () => {
    s.box(6.1, 0.065, 0.78, 0.62, -2.35, 0.9, 0.42).box(6, 0.05, 0.68, -0.45, -2.35, 0.845, 0.39);
    for (const [x, n] of [[-4.95, 4], [-4.22, 3], [-1.35, 4], [-0.62, 3], [0.3, 4]]) { s.box(0.7, 0.74, 0.62, -0.35, x, 0.45, 0.39); for (let k = 0; k < n; k++) { const h = 0.7 / n, y = 0.1 + h * (k + 0.5); s.box(0.65, h - 0.022, 0.03, 0.08, x, y, 0.71).box(0.24, 0.016, 0.03, 0.8, x, y + h * 0.22, 0.735); } }
    stool(-2.75, 1.0); s.box(0.5, 0.34, 0.4, 0.3, -3.35, 0.18, 0.4).box(0.42, 0.26, 0.36, -0.1, -2.2, 0.14, 0.36).box(0.4, 0.24, 0.34, 0.5, -2.2, 0.39, 0.36);
    // tools on the board, from small to large
    const tool = (x: number, y: number, k: number, kind: number) => s.at({ x, y, z: 0.03, s: k }, () => {
      if (kind === 0) s.box(0.028, 0.24, 0.01, 0.85, 0, -0.02, 0.012, { r: 0.004 }).add(new THREE.TorusGeometry(0.027, 0.012, 6, 16), 0.85, { y: 0.115, z: 0.012 }).add(new THREE.TorusGeometry(0.03, 0.013, 6, 16, 4.6), 0.85, { y: -0.16, z: 0.012, rz: 3.9 });
      else if (kind === 1) s.tube(0.021, 0.017, 0.12, SUN, 0, 0.05, 0.025, { n: 12 }).tube(0.006, 0.006, 0.17, 0.9, 0, -0.09, 0.025, { n: 8 });
      else if (kind === 2) s.box(0.026, 0.3, 0.022, 0.45, 0, -0.03, 0.02, { r: 0.008 }).box(0.15, 0.045, 0.04, -0.8, 0, 0.12, 0.025, { r: 0.01 });
      else if (kind === 3) for (const e of [-1, 1]) s.bar(v3(e * 0.006, 0.06, 0.02), v3(e * 0.038, -0.13, 0.02), 0.011, CORAL, 8).bar(v3(e * 0.008, 0.05, 0.02), v3(-e * 0.012, 0.13, 0.02), 0.011, 0.6, 8);
      else if (kind === 4) s.add(new THREE.TorusGeometry(0.1, 0.022, 8, 28), -0.75, { z: 0.026 }).add(new THREE.TorusGeometry(0.1, 0.017, 8, 28), -0.6, { x: 0.01, y: -0.012, z: 0.055 });
      else s.add(new THREE.ExtrudeGeometry(new THREE.Shape([[0, 0], [0.36, -0.03], [0.36, -0.06], [0, -0.11]].map(p => new THREE.Vector2(...p as [number, number]))), { depth: 0.004, bevelEnabled: false }), 0.8, { x: -0.12, y: 0.05, z: 0.015 }).box(0.09, 0.13, 0.024, 0.2, -0.16, 0, 0.02, { r: 0.02 });
    });
    for (let i = 0; i < 6; i++) tool(-4.52 + i * 0.13, 1.93, 0.72 + i * 0.09, 0); for (let i = 0; i < 6; i++) tool(-3.5 + i * 0.105, 1.96, 0.85 + (i % 3) * 0.12, 1);
    tool(-2.62, 1.92, 1, 2); tool(-2.38, 1.92, 1.15, 2); tool(-2.1, 1.93, 1, 3); tool(-1.93, 1.93, 1.15, 3); tool(-1.75, 1.92, 0.9, 3); tool(-1.4, 1.98, 1.05, 5); tool(-4.4, 1.5, 0.9, 4); tool(-4.12, 1.5, 1.05, 4); tool(-0.72, 1.92, 1.1, 4); tool(-1.4, 1.72, 0.85, 5);
    // small boxes for screws
    for (let r = 0; r < 3; r++) for (let i = 0; i < 8; i++) s.at({ x: -2.62 + i * 0.128, y: 1.36 + r * 0.12, z: 0.09 }, () => { const t = (i * 5 + r * 3) % 11 === 4 ? SUN : [0.3, 0.42, 0.22, 0.5][(i * 3 + r * 5) % 4]; s.box(0.118, 0.012, 0.15, t, 0, -0.04, 0, { r: 0 }).box(0.118, 0.055, 0.01, t, 0, -0.018, 0.075, { r: 0, rx: 0.25 }).box(0.118, 0.09, 0.01, t, 0, 0, -0.07, { r: 0 }); for (const e of [-1, 1]) s.box(0.006, 0.06, 0.15, t, e * 0.057, -0.018, 0, { r: 0 }); });
    // shelf
    s.box(5.2, 0.045, 0.32, 0.62, -2.35, 2.34, 0.17); for (let i = 0; i < 5; i++) s.box(0.03, 0.2, 0.03, -0.5, -4.7 + i * 1.18, 2.22, 0.04, { r: 0 }).box(0.03, 0.03, 0.26, -0.5, -4.7 + i * 1.18, 2.305, 0.16, { r: 0 });
    for (const [x, w, h, t] of [[-4.62, 0.38, 0.27, 0.3], [-4.2, 0.34, 0.2, 0.75], [-4.2, 0.3, 0.15, -0.2], [-1.92, 0.4, 0.3, 0.05], [-1.47, 0.32, 0.22, 0.8], [0.0, 0.36, 0.26, 0.3]] as const) { const y = 2.365 + (h === 0.15 ? 0.2 : 0) + h / 2; s.box(w, h, 0.26, t, x, y, 0.17).box(w * 0.46, h * 0.34, 0.006, t > 0.5 ? -0.3 : 0.9, x, y, 0.302, { r: 0 }); }
    head({ x: -3.62, y: 2.49, z: 0.19, ry: 0.35 }); head({ x: -0.98, y: 2.49, z: 0.19, ry: -0.3 }); wheel({ x: -3.12, y: 2.52, z: 0.17, ry: 0.25 });
    for (let i = 0; i < 5; i++) s.tube(0.05, 0.05, 0.13, [0.8, 0.4, -0.2, 0.7, 0.1][i], -2.78 + i * 0.115, 2.43, 0.2, { n: 16 }).tube(0.052, 0.052, 0.022, -0.7, -2.78 + i * 0.115, 2.505, 0.2, { n: 16 });
    s.tube(0.09, 0.065, 0.14, 0.85, -0.5, 2.435, 0.18, { n: 20 }); plantInto(s, 'bush', { x: -0.5, y: 2.46, z: 0.18, s: 0.46 }, { seed: 33, n: 20, shade: [-0.35, 0.2] }); for (let i = 0; i < 4; i++) plantInto(s, 'grass', { x: -0.56 + i * 0.05, y: 2.5, z: 0.26, s: 0.42, rx: 0.9 }, { seed: 40 + i, n: 4, shade: [-0.2, 0.25] });
    // on the bench: screen, printer, lamp, vice
    s.box(0.7, 0.42, 0.03, -0.85, -3.55, 1.31, 0.3, { r: 0.012 }).box(0.05, 0.2, 0.04, -0.6, -3.55, 1.03, 0.27).box(0.26, 0.015, 0.18, -0.6, -3.55, 0.94, 0.3).box(0.42, 0.016, 0.14, 0.7, -3.52, 0.942, 0.6, { r: 0.005 }).box(0.06, 0.02, 0.1, 0.7, -3.18, 0.944, 0.6);
    s.at({ x: -4.75, y: 0.93, z: 0.38 }, () => { for (const a of [-0.22, 0.22]) for (const b of [-0.2, 0.2]) s.box(0.03, 0.5, 0.03, -0.6, a, 0.25, b, { r: 0 }); s.box(0.48, 0.07, 0.44, -0.6, 0, 0.035, 0).box(0.48, 0.05, 0.44, -0.6, 0, 0.5, 0).box(0.34, 0.015, 0.32, 0.6, 0, 0.13, 0).box(0.42, 0.03, 0.03, 0.4, 0, 0.36, 0.02).box(0.07, 0.09, 0.07, 0.1, 0.04, 0.34, 0.04).tube(0.055, 0.075, 0.11, SUN, 0.03, 0.19, 0.02, { n: 20 }).glow(plane(0.36, 0.02), WARM, 3, { y: 0.465, z: 0.16 }).add(new THREE.TorusGeometry(0.085, 0.03, 8, 24), 0.8, { x: 0.3, y: 0.3, ry: Math.PI / 2 }); });
    s.tube(0.08, 0.09, 0.03, -0.6, -1.05, 0.95, 0.3, { n: 24 }).bar(v3(-1.05, 0.95, 0.3), v3(-1.22, 1.24, 0.34), 0.01, 0.8, 8).bar(v3(-1.22, 1.24, 0.34), v3(-0.94, 1.45, 0.46), 0.01, 0.8, 8).at({ x: -0.9, y: 1.43, z: 0.48, rz: 0.5 }, () => s.tube(0.028, 0.075, 0.1, -0.5, 0, 0, 0, { n: 24 }).glow(new THREE.CircleGeometry(0.066, 24).rotateX(Math.PI / 2), WARM, 4, { y: -0.046 }));
    s.box(0.36, 0.018, 0.26, -0.55, -0.92, 0.942, 0.55, { r: 0.005 }).box(0.16, 0.03, 0.1, '#1f9d57', -0.92, 0.965, 0.55, { r: 0.004 }).box(0.17, 0.14, 0.14, 0.5, -0.4, 1.0, 0.42).box(0.1, 0.12, 0.16, -0.3, 0.42, 1.0, 0.62).box(0.16, 0.07, 0.06, 0.4, 0.42, 1.06, 0.72).tube(0.012, 0.012, 0.22, 0.8, 0.42, 1.0, 0.84, { rz: Math.PI / 2, n: 8 });
    s.box(0.44, 0.2, 0.2, CORAL, -4.12, 1.03, 0.55, { r: 0.02 }).box(0.45, 0.03, 0.21, -0.7, -4.12, 1.09, 0.55, { r: 0.008 }).add(new THREE.TorusGeometry(0.09, 0.012, 6, 18, Math.PI).scale(1, 0.6, 1), -0.6, { x: -4.12, y: 1.13, z: 0.55 });
    // lamps
    for (const x of [-3.1, -1.28]) s.bar(v3(x, HIGH, 0.5), v3(x, 3.1, 0.5), 0.007, -0.7, 5).tube(0.035, 0.05, 0.09, -0.5, x, 3.07, 0.5, { n: 16 }).glow(new THREE.SphereGeometry(0.115, 24, 16), WARM, 2.5, { x, y: 2.94, z: 0.5 });
    // on the right: a board with markers and a cupboard
    s.box(1.5, 1.1, 0.03, 0.8, 2.6, 1.85, 0.02); for (let i = 0; i < 4; i++) s.print(0.42, 0.42, uv(TAG(i)), { x: 2.6 + (i % 2 - 0.5) * 0.62, y: 1.85 + (i < 2 ? 0.25 : -0.25), z: 0.037 });
    s.box(1.3, 2.1, 0.5, 0.1, 5.2, 1.05, 0.26).box(0.012, 1.9, 0.01, -0.7, 5.2, 1.05, 0.515, { r: 0 }); for (const e of [-1, 1]) s.box(0.02, 0.24, 0.03, 0.8, 5.2 + e * 0.07, 1.1, 0.525); pot(3.95, 0.5, 0.22, 'palm', 1.4, 27); seat(2.5, 0.55, 1.6);
  });
  yield;
  // --- lockers, only seen when the camera is turned
  s.at(EAST, () => { for (let i = 0; i < 18; i++) { const x = -5 + i * 0.44; s.box(0.43, 1.86, 0.46, i % 5 === 2 ? 0.7 : i % 2 ? 0.02 : 0.14, x, 1.03, 0.24, { r: 0.008 }).box(0.03, 0.12, 0.02, 0.8, x + 0.14, 1.1, 0.48, { r: 0 }); for (let k = 0; k < 4; k++) s.box(0.22, 0.012, 0.008, -0.75, x, 1.68 + k * 0.035, 0.472, { r: 0 }); } s.box(8, 0.1, 0.44, -0.6, -1.26, 0.05, 0.23); pot(4.2, 0.6, 0.25, 'palm', 1.6, 30); pot(5.2, 0.5, 0.2, 'bush', 1.2, 31, 0.3); });
  yield;
  room.add(yield* walls.build(false), yield* s.build());
  // --- what the screen on the bench shows
  const lit = new Scenery(tone, { prints: scenic(new THREE.MeshBasicMaterial({ map: atlas, color: new THREE.Color(1.5, 1.5, 1.5) })) });
  lit.at(NORTH, () => lit.print(0.66, 0.38, uv(SCREEN), { x: -3.55, y: 1.31, z: 0.3165 })); room.add(yield* lit.build());
  yield;
  // --- outside: trees and hills, seen through the glass from wherever the camera is
  const view = new THREE.Mesh(moved(plane(FRONT - BACK, TOP - LOW), new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(-X - 0.2, (TOP + LOW) / 2, MID)), new THREE.ShaderMaterial({
    uniforms: { sheet: { value: sheet() }, sky: { value: tone(0.97) }, hill: { value: tone(0.5) }, tree: { value: tone(0.08) } },
    vertexShader: 'varying vec3 w; void main(){ w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 w; uniform sampler2D sheet; uniform vec3 sky, hill, tree;
      void main(){ vec3 ray = normalize(w - cameraPosition); ray.y += .13; float k = 1. / max(-ray.x, .08); vec2 a = (w + ray * 30. * k).zy, b = (w + ray * 7. * k).zy;   // looks up a little, or there would be no sky from above
        float far = 2.2 + 5. * (textureLod(sheet, vec2(a.x * .012, .31), 1.).r - .5) + 2. * (textureLod(sheet, a * .04, 1.).r - .5) - a.y;
        float near = 1.35 + 3.6 * (textureLod(sheet, vec2(b.x * .05, .73), 1.).r - .5) + 1.7 * (textureLod(sheet, b * .17, 1.).r - .5) - b.y;
        vec3 c = sky * 1.3; c = mix(c, hill * 1.25, smoothstep(-.6, .6, far) * .75);
        c = mix(c, tree * (.9 + 2.2 * textureLod(sheet, b * .22 + .2, 1.).r), smoothstep(-.12, .12, near) * .92);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  room.add(still(view));
  // --- the roof is never in the picture, but its beams cut the light
  const beams = [...[-5.6, -3.4, -1.2, 1, 3.4, 5.6, 7.8].map(x => new THREE.BoxGeometry(0.62, 0.1, 18).translate(x, 5, 2.4)), ...[-4, 0, 4, 8].map(z => new THREE.BoxGeometry(20, 0.1, 0.7).translate(1, 5, z))];
  const roof = new THREE.Mesh(merge(beams), unseen); roof.castShadow = true; room.add(still(roof));
  // --- a clock that is right
  const hands = { value: new THREE.Vector2() }, dial = new THREE.Mesh(new THREE.CircleGeometry(0.205, 40), scenic(new THREE.MeshStandardMaterial({ roughness: 0.4 }), 'dial', m => {
    m.uniforms.hands = hands;
    m.vertexShader = `varying vec2 at;\n${m.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n at = position.xy / .205;');
    m.fragmentShader = `varying vec2 at; uniform vec2 hands;\n${m.fragmentShader}`.replace('#include <color_fragment>', `
      float e = fwidth(at.y) * .8 + .004, r = length(at), tick = abs(fract(atan(at.x, at.y) / 6.28319 * 12. + .5) - .5) / 12. * 6.28319 * r, ink = smoothstep(e, -e, max(tick - .024, abs(r - .82) - .07));
      for (int i = 0; i < 2; i++) { float a = i < 1 ? hands.x : hands.y; vec2 h = vec2(sin(a), cos(a)); float u = dot(at, h), v = abs(at.x * h.y - at.y * h.x); ink = max(ink, smoothstep(e, -e, max(v - (i < 1 ? .05 : .034), max(u - (i < 1 ? .48 : .74), -u - .14)))); }
      diffuseColor.rgb = mix(vec3(.88, .92, .84), vec3(.02, .07, .05), ink);`);
  }));
  dial.position.set(-0.35, 2.55, FRONT - 0.045); dial.rotation.y = Math.PI; room.add(still(dial)); scene.add(room);
  return {
    room,
    update() { const now = new Date(), m = now.getMinutes() + now.getSeconds() / 60; hands.value.set((now.getHours() % 12 + m / 60) / 12 * Math.PI * 2, m / 60 * Math.PI * 2); },
  };
}
