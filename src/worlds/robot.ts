import * as THREE from 'three';
import { $, $$, bake, box, canvasTexture, carbon, choose, clamp, coat, cyl, damp, el, FLOOR, floorPoint, type Frame, ground, lamp, lerp, mat, mesh, reduced, rod, skin, slab, smooth, studio, v3, type V3, type Steps, type World } from '../kit';
import { type Acting, CAST, Person, type Pose, wardrobe } from '../people';
import { WORKSHOP, workshop } from '../places/workshop';
import { live, rig } from '../rig';

const SET = '#0b6a50', CREAM = '#f7f1e1', INK = '#132a24', CORAL = '#ff7a59', SUN = '#ffcf4a';

function* buildRobot() {
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group();
  const cream = coat(CREAM, { roughness: 0.42 }), ink = mat(INK, { roughness: 0.4 }), coral = coat(CORAL), dark = mat('#0a1512', { roughness: 0.85 });
  const metal = mat('#cfd5d3', { metalness: 0.95, roughness: 0.24 }), rubber = skin(mat('#353b39', { roughness: 0.92 }), 'rubber'), weave = carbon(7, 7), glass = coat('#0b1f1a', { roughness: 0.2, clearcoatRoughness: 0.015 });
  const screw = (x: number, y: number, z: number, n: THREE.Vector3, to: THREE.Group) => { const o = mesh(cyl(0.018, 0.018, 0.014, 6), metal, x, y, z); o.quaternion.setFromUnitVectors(v3(0, 1, 0), n); to.add(o); };
  yield;
  // body shell with a panel gap, bumper, front panel and side vents
  body.add(mesh(box(0.95, 0.52, 1.15, 0.17), cream, 0, 0.52, 0), mesh(slab(0.985, 1.185, 0.185, 0.085).rotateX(Math.PI / 2), coral, 0, 0.4, 0), mesh(slab(0.956, 1.156, 0.172, 0.012).rotateX(Math.PI / 2), dark, 0, 0.462, 0), mesh(box(0.8, 0.08, 1.0, 0.03), ink, 0, 0.27, 0));
  body.add(mesh(box(0.6, 0.24, 0.04, 0.02), metal, 0, 0.61, 0.566), mesh(box(0.56, 0.2, 0.04, 0.018), glass, 0, 0.61, 0.575));
  const lights = [0, 1, 2].map(i => { const l = mesh(new THREE.SphereGeometry(0.026, 20, 14), live(lamp(i === 1 ? CORAL : SUN, 2.4)), -0.15 + i * 0.1, 0.61, 0.592, false); body.add(l); return l; });
  for (let i = 0; i < 5; i++) body.add(mesh(box(0.014, 0.09, 0.012, 0.004), metal, 0.12 + i * 0.028, 0.61, 0.597));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) body.add(mesh(box(0.02, 0.014, 0.3, 0.005), dark, s * 0.472, 0.55 + i * 0.026, 0));
    for (const z of [-0.25, 0.25]) screw(s * 0.476, 0.6, z, v3(s, 0, 0), body);
    // head lamps in the bumper
    const cup = mesh(cyl(0.05, 0.058, 0.03, 32), metal, s * 0.36, 0.4, 0.592); cup.rotation.x = Math.PI / 2;
    const bulb = mesh(new THREE.SphereGeometry(0.04, 24, 14), lamp('#fff4d0', 2.2), s * 0.36, 0.4, 0.6, false); bulb.scale.z = 0.4;
    body.add(cup, bulb);
    // rails on the deck
    const rail = new THREE.CatmullRomCurve3([v3(s * 0.33, 0.77, -0.5), v3(s * 0.33, 0.89, -0.47), v3(s * 0.33, 0.9, -0.38), v3(s * 0.33, 0.9, -0.1), v3(s * 0.33, 0.89, -0.01), v3(s * 0.33, 0.77, 0.02)]);
    body.add(mesh(new THREE.TubeGeometry(rail, 32, 0.017, 9), metal));
  }
  yield;
  // deck with a small computer: heat sink, fan, cables to the neck
  body.add(mesh(box(0.72, 0.05, 0.86, 0.02), weave, 0, 0.785, -0.05));
  for (const x of [-0.31, 0.31]) for (const z of [-0.42, 0.33]) screw(x, 0.814, z, v3(0, 1, 0), body);
  body.add(mesh(box(0.42, 0.05, 0.34, 0.015), mat('#1f9d57', { roughness: 0.45 }), 0, 0.83, -0.27));
  for (let i = 0; i < 9; i++) body.add(mesh(box(0.2, 0.09, 0.011, 0.003), metal, -0.06, 0.89, -0.4 + i * 0.03));
  body.add(mesh(box(0.1, 0.05, 0.12, 0.008), metal, 0.14, 0.875, -0.33), mesh(new THREE.SphereGeometry(0.014, 12, 10), lamp('#6dffa8', 3), 0.17, 0.862, -0.17, false));
  for (const [x, m] of [[-0.05, coral], [0.0, ink], [0.05, mat(SUN)]] as const) body.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3(x, 0.85, -0.11), v3(x * 1.4, 0.95, -0.05), v3(x * 1.2, 0.99, 0.05), v3(x * 0.7, 1.04, 0.13)]), 24, 0.014, 8), m));
  yield;
  // neck: turntable and bellows
  body.add(mesh(cyl(0.17, 0.21, 0.07, 56), metal, 0, 0.84, 0.18), mesh(cyl(0.15, 0.17, 0.02, 48), coral, 0, 0.88, 0.18));
  for (let i = 0; i < 6; i++) { const r = mesh(new THREE.TorusGeometry(0.075, 0.022, 9, 30), ink, 0, 0.905 + i * 0.034, 0.18); r.rotation.x = Math.PI / 2; body.add(r); }

  const wheels: THREE.Group[] = [];
  for (const s of [-1, 1]) for (const z of [0.36, -0.36]) {
    const w = new THREE.Group();
    w.position.set(s * 0.56, 0.3, z);
    const profile = ([[0.16, -0.085], [0.2, -0.1], [0.25, -0.095], [0.272, -0.07], [0.278, 0], [0.272, 0.07], [0.25, 0.095], [0.2, 0.1], [0.16, 0.085]] as const).map(([r, y]) => new THREE.Vector2(r, y));
    const tyre = mesh(new THREE.LatheGeometry(profile, 52), rubber); tyre.rotation.z = Math.PI / 2;
    const rim = mesh(new THREE.LatheGeometry(([[0.0, 0.05], [0.07, 0.055], [0.11, 0.035], [0.145, 0.06], [0.165, 0.092], [0.172, 0.085], [0.165, -0.085], [0, -0.085]] as const).map(([r, y]) => new THREE.Vector2(r, y)), 44), cream); rim.rotation.z = -s * Math.PI / 2;
    const cap = mesh(cyl(0.045, 0.055, 0.03, 32), coral, s * 0.068, 0, 0); cap.rotation.z = -s * Math.PI / 2;
    w.add(tyre, rim, cap);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; screw(s * 0.052, Math.cos(a) * 0.088, Math.sin(a) * 0.088, v3(s, 0, 0), w); }
    // chevron tread
    for (let i = 0; i < 18; i++) for (const e of [-1, 1]) { const a = (i + (e > 0 ? 0.5 : 0)) / 18 * Math.PI * 2, l = mesh(box(0.1, 0.034, 0.042, 0.01), rubber, e * 0.047, Math.cos(a) * 0.281, Math.sin(a) * 0.281); l.rotation.order = 'XYZ'; l.rotation.set(a, e * 0.45, 0); w.add(l); }
    yield; wheels.push(w); body.add(w);
    body.add(rod(v3(s * 0.36, 0.3, z), v3(s * 0.5, 0.3, z), 0.045, metal), mesh(box(0.1, 0.13, 0.16, 0.03), ink, s * 0.41, 0.3, z));
  }
  yield;
  // head with a stereo pair
  head.position.set(0, 1.3, 0.18);
  head.add(mesh(box(0.92, 0.46, 0.42, 0.16), cream), mesh(slab(0.926, 0.466, 0.163, 0.012), dark, 0, 0, -0.06), mesh(box(0.83, 0.36, 0.05, 0.024), coral, 0, 0, 0.19), mesh(box(0.8, 0.33, 0.06, 0.03), glass, 0, 0, 0.2));
  for (let i = 0; i < 5; i++) head.add(mesh(box(0.2, 0.013, 0.02, 0.005), dark, 0, -0.07 + i * 0.034, -0.206));
  for (const s of [-1, 1]) {
    const turn = (o: THREE.Mesh) => { o.rotation.x = Math.PI / 2; return o; };
    head.add(turn(mesh(cyl(0.138, 0.15, 0.09, 64), metal, s * 0.21, 0, 0.25)), turn(mesh(cyl(0.143, 0.143, 0.018, 64), ink, s * 0.21, 0, 0.255)));
    const lip = mesh(new THREE.TorusGeometry(0.128, 0.013, 10, 48), metal, s * 0.21, 0, 0.296);
    const dish = turn(mesh(cyl(0.12, 0.08, 0.03, 48), dark, s * 0.21, 0, 0.283));
    head.add(lip, dish);
    // the iris glows behind a coated lens
    const eye = new THREE.Group();
    eye.position.set(s * 0.21, 0, 0.3);
    eye.add(mesh(new THREE.RingGeometry(0.036, 0.062, 48), lamp(SUN, 2.3), 0, 0, 0.002, false), mesh(new THREE.RingGeometry(0.076, 0.082, 48), lamp(SUN, 0.7), 0, 0, 0.001, false), mesh(new THREE.CircleGeometry(0.034, 32), mat('#020605', { roughness: 0.1 }), 0, 0, 0.003, false));
    const lens = mesh(new THREE.SphereGeometry(0.122, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#0f3a4a', transparent: true, opacity: 0.22, roughness: 0.02, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6, depthWrite: false }), s * 0.21, 0, 0.297, false); lens.scale.z = 0.42;
    head.add(eye, lens);
    const ear = mesh(cyl(0.075, 0.085, 0.05, 40), coral, s * 0.475, 0, 0), dot = mesh(cyl(0.045, 0.05, 0.03, 32), metal, s * 0.505, 0, 0);
    ear.rotation.z = dot.rotation.z = -s * Math.PI / 2;
    head.add(ear, dot);
    for (const y of [-0.12, 0.12]) screw(s * 0.36, y, 0.231, v3(0, 0, 1), head);
  }
  const tip = mesh(new THREE.SphereGeometry(0.045, 24, 16), live(lamp(CORAL, 2.8)), 0.28, 0.48, -0.08, false);
  head.add(mesh(cyl(0.03, 0.04, 0.05, 24), metal, 0.28, 0.235, -0.08), rod(v3(0.28, 0.2, -0.08), v3(0.28, 0.46, -0.08), 0.011, ink), tip);
  for (let i = 0; i < 5; i++) { const c = mesh(new THREE.TorusGeometry(0.019, 0.006, 6, 14), metal, 0.28, 0.275 + i * 0.013, -0.08); c.rotation.x = Math.PI / 2; head.add(c); }
  // stickers on its back: a marker for other robots, and two of the signs it looks for
  const sheet = canvasTexture(384, 128, c => {
    c.fillStyle = '#f6f3ea'; c.fillRect(0, 0, 128, 128); c.fillStyle = INK; c.fillRect(14, 14, 100, 100); c.fillStyle = '#f6f3ea';
    ['1011', '0110', '1101', '0010'].forEach((row, y) => [...row].forEach((k, x) => { if (+k) c.fillRect(30 + x * 17, 30 + y * 17, 17.5, 17.5); }));
    c.fillStyle = SUN; c.fillRect(128, 0, 128, 128); c.fillStyle = CORAL; c.fillRect(256, 0, 128, 128);
    c.lineCap = 'round'; c.strokeStyle = c.fillStyle = INK; c.lineWidth = 12; c.beginPath(); c.ellipse(192, 84, 21, 22, 0, 0, 7); c.fill();
    for (const [a, b, x, y] of [[176, 74, 169, 44], [187, 70, 185, 32], [199, 70, 202, 33], [209, 76, 218, 47], [177, 92, 156, 77]]) { c.beginPath(); c.moveTo(a, b); c.lineTo(x, y); c.stroke(); }
    c.strokeStyle = c.fillStyle = '#f6f3ea'; c.lineWidth = 8; c.beginPath(); c.moveTo(276, 64); c.quadraticCurveTo(320, 14, 364, 64); c.quadraticCurveTo(320, 114, 276, 64); c.stroke(); c.beginPath(); c.arc(320, 64, 14, 0, 7); c.fill();
  }), vinyl = new THREE.MeshPhysicalMaterial({ map: sheet.tex, roughness: 0.4 });
  for (const [i, at, size, x, y, z, turn] of [[0, body, 0.12, 0.21, 0.552, -0.5765, 0.03], [1, body, 0.135, 0.055, 0.56, -0.5765, -0.12], [2, head, 0.115, -0.215, 0, -0.2115, 0.1]] as const) {
    const g = i ? new THREE.CircleGeometry(size / 2, 32) : new THREE.PlaneGeometry(size, size), uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) / 3);
    const o = mesh(g, vinyl, x, y, z); o.castShadow = false; o.rotation.set(0, Math.PI, turn); at.add(o);
  }
  root.add(body, head); yield;
  return { drawn: yield* rig(root, [body, head, ...wheels]), body, head, wheels, lights, tip };
}

// ---------------------------------------------------------------- who is there and what they do
type Spot = [number, number];
type Gaze = 'robot' | 'phone' | 'ahead' | Spot;
interface Role {
  who: number; at: Spot;
  /** walks there; with `loop` back and forth */
  to?: Spot; loop?: boolean; speed?: number;
  face?: 'robot' | Spot; gaze: (t: number, arrived: boolean) => Gaze; pose?: (arrived: boolean) => Pose;
  /** a cardboard cut-out of a person */
  flat?: boolean;
}
const glance = (every: number, long: number, shift = 0, rest: Gaze = 'ahead') => (t: number): Gaze => ((t + shift) % every < long ? 'robot' : rest);
const always = (g: Gaze) => () => g;
interface Scenario { text: string; column?: Spot; roles: Role[] }
const SCENARIOS: Record<string, Scenario> = {
  help: {
    text: 'One person walks up, keeps looking and waves. The others are busy with a phone and with each other.',
    roles: [
      { who: 0, at: [0.9, 5.2], to: [0.25, 2.3], speed: 0.9, face: 'robot', gaze: always('robot'), pose: here => (here ? 'wave' : 'idle') },
      { who: 6, at: [-1.55, 3.1], face: [-0.6, 1], gaze: always('phone'), pose: () => 'phone' },
      { who: 4, at: [1.55, 3.75], face: [2.3, 3.3], gaze: always([2.3, 3.3]), pose: () => 'talk' }, { who: 7, at: [2.3, 3.3], face: [1.55, 3.75], gaze: glance(9, 0.9, 3, [1.55, 3.75]) },
    ],
  },
  curious: {
    text: 'A robot is new, so everybody looks. But these glances are short, the body points elsewhere and nobody slows down.',
    roles: [
      { who: 2, at: [-3.2, 2.5], to: [3.0, 2.8], loop: true, speed: 0.75, gaze: glance(4.6, 1.5, 0) }, { who: 5, at: [2.9, 3.5], to: [-3.0, 3.3], loop: true, speed: 0.65, gaze: glance(5.2, 1.4, 3.4) },
      { who: 1, at: [-1.6, 4.4], to: [3.2, 4.3], loop: true, speed: 0.85, gaze: glance(6.1, 1.2, 3) }, { who: 3, at: [-1.0, 5.1], face: [2, 5.4], gaze: glance(5.6, 1.6, 1, [2, 5.4]) },
    ],
  },
  crowd: {
    text: 'Nine people, and most of them look at some point. The robot has to find the one who wants something.',
    roles: [
      { who: 0, at: [0.75, 3.0], face: 'robot', gaze: always('robot'), pose: () => 'idle' },
      { who: 4, at: [-1.35, 2.6], face: [-0.65, 3.1], gaze: glance(8, 1.1, 2, [-0.65, 3.1]), pose: () => 'talk' }, { who: 7, at: [-0.65, 3.1], face: [-1.35, 2.6], gaze: always([-1.35, 2.6]) },
      { who: 6, at: [2.1, 2.9], face: [1.2, 0.8], gaze: always('phone'), pose: () => 'phone' },
      { who: 2, at: [-3.0, 3.9], to: [3.0, 3.75], loop: true, speed: 0.7, gaze: glance(5, 1.3, 1) }, { who: 5, at: [2.8, 4.5], to: [-2.8, 4.6], loop: true, speed: 0.6, gaze: glance(6, 1.4, 4) },
      { who: 1, at: [-1.9, 5.2], face: [-1.1, 5.5], gaze: always([-1.1, 5.5]) }, { who: 3, at: [-1.1, 5.5], face: [-1.9, 5.2], gaze: glance(7, 1, 5, [-1.9, 5.2]), pose: () => 'talk' },
      { who: 8, at: [1.7, 5.3], to: [1.4, 1.9], loop: true, speed: 0.55, gaze: glance(6.5, 1.2, 2) },
    ],
  },
  hidden: {
    text: 'People and a column get in the way. The robot remembers who was asking and trusts that memory a little less every second.',
    column: [-0.75, 2.55],
    roles: [
      { who: 0, at: [0.45, 3.5], face: 'robot', gaze: always('robot'), pose: () => 'idle' },
      { who: 6, at: [-2.1, 2.3], to: [2.2, 2.2], loop: true, speed: 0.55, gaze: always('ahead') }, { who: 2, at: [2.5, 2.8], to: [-2.6, 3.0], loop: true, speed: 0.6, gaze: glance(6, 1.1, 1) },
      { who: 3, at: [-1.3, 3.9], face: 'robot', gaze: always('robot') },
    ],
  },
  edge: {
    text: 'Dark glasses hide the eyes. A cut-out stares forever but has no depth. One person only films. Another waves at a friend behind the robot.',
    roles: [
      { who: 8, at: [0.05, 2.7], face: 'robot', gaze: always('robot') }, { who: 1, at: [-1.45, 2.9], face: 'robot', gaze: always('robot'), flat: true },
      { who: 4, at: [1.35, 3.1], face: 'robot', gaze: always('robot'), pose: () => 'film' },
      { who: 5, at: [-0.75, 4.3], face: [1.9, -1.0], gaze: always([1.9, -1.0]), pose: () => 'wave' }, { who: 7, at: [1.9, -1.0], face: [-0.75, 4.3], gaze: always([-0.75, 4.3]) },
    ],
  },
};

type State = 'wants' | 'curious' | 'unaware' | 'lost';
const STATE: Record<State, { color: string; name: string }> = {
  wants: { color: '#ffcf4a', name: 'wants something' }, curious: { color: '#8fd0ff', name: 'just curious' }, unaware: { color: '#dfe7e2', name: 'not aware' }, lost: { color: '#ff9d80', name: 'hidden, remembered' },
};
/** What the robot believes about one person. It is built only from cues a camera could give. */
interface Belief { state: State; score: number; held: number; best: number; away: number; seen: boolean; known: boolean; since: number; d: number; closing: number; body: number; gazing: boolean; why: string; rect: [number, number, number, number] }
const blank = (): Belief => ({ state: 'unaware', score: 0, held: 0, best: 0, away: 9, seen: false, known: false, since: 0, d: 0, closing: 0, body: 0, gazing: false, why: '', rect: [0, 0, 0, 0] });

interface Actor {
  who: number; p: Person; pos: V3; role: Role | null; arrived: boolean; back: boolean; told: 'robot' | 'away' | null; moved: boolean; b: Belief; stand: THREE.Group; wedge: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; act: Acting;
  /** 0..1: people who arrive late grow into the picture */ grown: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const RANGE = 6.5, EYE = 1.3;

export function* robotWorld(): Steps<World> {
  const { scene, floor, tone } = studio(SET, WORKSHOP);
  yield; const shop = yield* workshop(scene, tone); yield; const robot = yield* buildRobot(); yield;
  scene.add(robot.drawn);

  const wedgeGeo = new THREE.CircleGeometry(1.15, 28, Math.PI / 2 - 0.3, 0.6).rotateX(Math.PI / 2);
  const card = skin(mat('#b98a58', { roughness: 0.9 }), 'card');
  const cast: Actor[] = [], paints = new Map<string, THREE.Material>();
  /** Whoever the first scenario needs comes first. */
  const ORDER = [0, 6, 4, 7, 2, 5, 1, 3, 8];
  /** where somebody looks, painted on the floor */
  const glance = () => ground(new THREE.Mesh(wedgeGeo, new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color() }, k: { value: 0 } }, transparent: true, side: THREE.DoubleSide, depthWrite: false,
    vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 p; uniform vec3 c; uniform float k; void main(){ float r = length(p); gl_FragColor = vec4(c * 1.15, k * (1. - smoothstep(.2, 1.15, r)) * smoothstep(.1, .2, r)); }',
  })));
  function* hire(prepare: (o: THREE.Object3D) => Promise<unknown>): Steps {
    const who = ORDER[cast.length], p = new Person(CAST[who], who + 1), all = new THREE.Group(), wedge = glance();
    yield* p.build(paints);
    const stand = new THREE.Group(); stand.add(mesh(new THREE.BoxGeometry(0.42, 0.02, 0.3), card)); all.add(p.drawn, wedge, bake(stand));
    p.drawn.visible = wedge.visible = stand.visible = false; yield prepare(all);
    cast.push({ who, p, pos: v3(), role: null, arrived: false, back: false, told: null, moved: false, b: blank(), wedge, stand, act: { bodyYaw: 0, gazeYaw: 0, gazePitch: 0, speed: 0, pose: 'idle' }, grown: active ? 0 : 1 });
    cue(cast[cast.length - 1]);
  }
  // a concrete column to hide behind
  const column = new THREE.Group(), COLUMN = { r: 0.27, h: 2.3 };
  const concrete = skin(mat('#cfc9bd', { roughness: 0.9 }), 'floor');
  column.add(mesh(cyl(0.25, 0.25, 2.2, 64), concrete, 0, 1.15, 0), mesh(cyl(0.29, 0.31, 0.12, 64), concrete, 0, 0.06, 0), mesh(cyl(0.29, 0.27, 0.08, 64), concrete, 0, 2.26, 0), mesh(cyl(0.2525, 0.2525, 0.16, 64), coat(CORAL), 0, 1.5, 0));
  bake(column); column.traverse(c => { c.userData.actor = -2; }); column.visible = false; scene.add(column);

  // what the robot can see, painted on the floor
  const coneMat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 } }, transparent: true, side: THREE.DoubleSide, depthWrite: false,
    vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 p; uniform float t; void main(){
      float r = length(p), a = abs(atan(p.x, p.y)) / .59, fade = 1. - smoothstep(.6, 5.8, r);
      float edge = smoothstep(.975, .985, a) * .5, arcs = (1. - smoothstep(.0, .016, abs(fract(r + .5) - .5))) * .28, sweep = pow(fract(r / 5.8 - t), 9.) * .3;
      gl_FragColor = vec4(1., .97, .85, (.1 + edge + arcs + sweep) * fade); }`,
  });
  const cone = ground(new THREE.Mesh(new THREE.CircleGeometry(5.8, 48, Math.PI / 2 - 0.59, 1.18).rotateX(Math.PI / 2), coneMat));
  cone.position.y = 0.004; scene.add(cone);
  const haloMat = lamp(SUN, 1.7), halo = ground(new THREE.Mesh(new THREE.RingGeometry(0.36, 0.4, 72).rotateX(-Math.PI / 2), haloMat));
  halo.position.y = 0.008; scene.add(halo);

  const eye = new THREE.PerspectiveCamera(46, 1.6, 0.25, 14);
  eye.layers.enable(FLOOR);
  const pip = $('#pip'), why = $('#why'), about = $('#scenario-text');
  const tags = CAST.map(() => { const b = el('div', 'box'); b.append(el('span', '')); b.hidden = true; pip.append(b); return b; });
  const counts = Object.fromEntries((Object.keys(STATE) as State[]).map(k => [k, $(`#seen [data-state=${k}] b`)])) as Record<State, HTMLElement>;

  type Mode = 'camera' | 'depth' | 'attention';
  let mode: Mode = 'camera';
  const modes = $$<HTMLButtonElement>('#robot-modes button');
  for (const b of modes) b.addEventListener('click', () => { mode = b.dataset.mode as Mode; choose(modes, b); });
  const PLACE = 'vec3 transformed = position, objectNormal = normal;\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <skinning_vertex>\n';   // people have joints
  const depthMat = new THREE.ShaderMaterial({
    uniforms: { far: { value: RANGE } }, side: THREE.DoubleSide,
    vertexShader: `varying float z;\n#include <skinning_pars_vertex>\nvoid main(){ ${PLACE} vec4 p = modelViewMatrix * vec4(transformed, 1.); z = -p.z; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying float z; uniform float far;
      void main(){ float k = 1. - clamp((z - 1.) / (far - 1.), 0., 1.);
        vec3 c = mix(vec3(.03,.16,.14), vec3(.07,.55,.42), smoothstep(0.,.4,k)); c = mix(c, vec3(1.,.81,.29), smoothstep(.4,.75,k)); c = mix(c, vec3(1.,.97,.88), smoothstep(.75,1.,k));
        gl_FragColor = vec4(c, 1.); }`,
  });
  const depthFloor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), depthMat);
  depthFloor.visible = false; scene.add(depthFloor);
  /** one colour per belief, with just enough shading to read the bodies */
  const tint = (c: string) => new THREE.ShaderMaterial({ uniforms: { c: { value: new THREE.Color(c).convertLinearToSRGB() } }, side: THREE.DoubleSide, vertexShader: `varying vec3 n;\n#include <skinning_pars_vertex>\nvoid main(){ ${PLACE} n = normalMatrix * objectNormal; gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.); }`, fragmentShader: 'varying vec3 n; uniform vec3 c; void main(){ gl_FragColor = vec4(c * (.55 + .45 * abs(normalize(n).z)), 1.); }' });
  const flat = Object.fromEntries((Object.keys(STATE) as State[]).map(k => [k, tint(STATE[k].color)])) as Record<State, THREE.ShaderMaterial>, wall = tint('#1d6a58');

  // never seen. It is here so that the shaders of what comes later, people and the other two views, are made with all the others
  const early = new THREE.Group(), clothes = yield* wardrobe(), { geometry, skeleton } = clothes.children[0] as THREE.SkinnedMesh; early.visible = false;
  for (const m of [depthMat, wall]) { const o = new THREE.SkinnedMesh(geometry, m); o.bind(skeleton, new THREE.Matrix4()); o.boundingSphere = clothes.around; early.add(o, new THREE.Mesh(wedgeGeo, m)); }
  early.add(clothes, glance()); scene.add(early);

  // --- scenarios --------------------------------------------------------------
  let clock = 0, focusOn = -1, seenAt = 0;
  const lookAt = (from: V3, s: Spot) => Math.atan2(s[0] - from.x, s[1] - from.z);
  function direct(a: Actor, dt: number) {
    const r = a.role!, c = a.act, free = !a.moved && !a.told;
    c.speed = 0;
    if (r.to && free && !a.arrived && !reduced) {
      const goal = a.back ? r.at : r.to, dx = goal[0] - a.pos.x, dz = goal[1] - a.pos.z, d = Math.hypot(dx, dz), step = (r.speed ?? 0.7) * dt;
      if (d < 0.06) { if (r.loop) a.back = !a.back; else a.arrived = true; }
      else {
        const dir = Math.atan2(dx, dz), turned = Math.max(0, Math.cos(wrap(dir - a.p.bodyYaw)));
        c.bodyYaw = dir; c.speed = (r.speed ?? 0.7) * turned;
        a.pos.x += dx / d * step * turned; a.pos.z += dz / d * step * turned;
      }
    }
    const home = Math.atan2(-a.pos.x, -a.pos.z);
    if (a.told === 'robot') c.bodyYaw = home;
    else if (!c.speed && r.face && !(r.to && !a.arrived && free && !reduced)) c.bodyYaw = r.face === 'robot' ? home : lookAt(a.pos, r.face);
    let g: Gaze = a.told === 'robot' ? 'robot' : a.told === 'away' ? 'ahead' : r.gaze(clock, a.arrived || !r.to);
    if (a.told === 'away') c.bodyYaw = home + 2.2;
    const d = Math.hypot(a.pos.x, a.pos.z), eyes = a.p.height * 0.92;
    c.gazeYaw = g === 'robot' ? home : typeof g === 'object' ? lookAt(a.pos, g) : c.bodyYaw;
    c.gazePitch = g === 'robot' ? Math.atan2(eyes - EYE, d) : g === 'phone' ? 0.62 : 0.04;
    c.pose = a.told ? 'idle' : r.pose?.(a.arrived || !r.to) ?? 'idle';
  }
  function place(a: Actor) {
    a.p.root.position.x = a.pos.x; a.p.root.position.z = a.pos.z;
    a.stand.position.set(a.pos.x, 0.01, a.pos.z); a.stand.rotation.y = a.p.bodyYaw;
  }
  let now = SCENARIOS.help;
  /** Give somebody their part in the scenario, if there is one for them. */
  function cue(a: Actor) {
    const r = now.roles.find(r => r.who === a.who) ?? null;
    a.p.drawn.visible = a.wedge.visible = a.stand.visible = false; a.role = r; if (!r) return;
    Object.assign(a, { arrived: false, back: false, told: null, moved: false, b: blank() });
    a.pos.set(r.at[0], 0, r.at[1]);
    if (r.to && reduced) { const k = r.loop ? 0.5 : 1; a.pos.set(lerp(r.at[0], r.to[0], k), 0, lerp(r.at[1], r.to[1], k)); a.arrived = !r.loop; }
    a.act.bodyYaw = r.to && !a.arrived ? Math.atan2(r.to[0] - r.at[0], r.to[1] - r.at[1]) : 0;
    direct(a, 0.001); a.p.snap(a.act);
    a.p.root.scale.z = (a.p.look.height ?? 1) * (r.flat ? 0.03 : 1); a.stand.visible = !!r.flat;
    place(a);
  }
  function play(name: string) {
    now = SCENARIOS[name]; clock = 0; focusOn = -1; about.textContent = now.text; cast.forEach(cue);
    column.visible = !!now.column; if (now.column) column.position.set(now.column[0], 0, now.column[1]);
  }
  const scenes = $$<HTMLButtonElement>('#scenarios button');
  for (const b of scenes) b.addEventListener('click', () => { choose(scenes, b); play(b.dataset.scenario!); });
  const here = () => cast.filter(a => a.role);

  // --- perception -------------------------------------------------------------
  const from = v3(), c3 = v3();
  /** Does anything stand between the robot's eye and this point? People and the column count as upright cylinders. */
  function blocked(x: number, y: number, z: number, self: Actor) {
    const test = (px: number, pz: number, r: number, h: number) => {
      const dx = x - from.x, dz = z - from.z, k = ((px - from.x) * dx + (pz - from.z) * dz) / (dx * dx + dz * dz);
      return k > 0.05 && k < 0.95 && Math.hypot(from.x + dx * k - px, from.z + dz * k - pz) < r && lerp(from.y, y, k) < h;
    };
    return (column.visible && test(column.position.x, column.position.z, COLUMN.r, COLUMN.h)) || cast.some(o => o.role && o !== self && test(o.pos.x, o.pos.z, 0.19 * (o.p.look.wide ?? 1), o.p.height));
  }
  function perceive(dt: number) {
    eye.updateMatrixWorld(); eye.getWorldPosition(from);
    for (const a of here()) {
      const b = a.b, h = a.p.height, away = Math.atan2(a.pos.x - from.x, a.pos.z - from.z), sx = Math.cos(away) * 0.13, sz = -Math.sin(away) * 0.13;
      let x0 = 9, y0 = 9, x1 = -9, y1 = -9, behind = false;
      for (const s of [-2, 2]) for (const y of [0, h * 1.02]) {
        c3.set(a.pos.x + sx * s, y, a.pos.z + sz * s);
        if (c3.clone().applyMatrix4(eye.matrixWorldInverse).z > -0.3) behind = true;
        c3.project(eye); x0 = Math.min(x0, c3.x); x1 = Math.max(x1, c3.x); y0 = Math.min(y0, c3.y); y1 = Math.max(y1, c3.y);
      }
      const inFrame = !behind && x0 < 0.92 && x1 > -0.92;
      let body = 0, face = 0;
      if (inFrame) for (const s of [-1, 0, 1]) {
        if (!blocked(a.pos.x + sx * s * 0.6, h * 0.92, a.pos.z + sz * s * 0.6, a)) face++;
        for (const k of [0.75, 0.55, 0.3]) if (!blocked(a.pos.x + sx * s, h * k, a.pos.z + sz * s, a)) body++;
      }
      b.rect = [clamp(x0, -1, 1), clamp(y0, -1, 1), clamp(x1, -1, 1), clamp(y1, -1, 1)];
      const d = Math.hypot(a.pos.x - from.x, a.pos.z - from.z);
      if (!inFrame || face < 2 || face + body < 4) {   // covered: keep the last belief and let it fade
        b.seen = false; b.since += dt;
        b.score *= Math.exp(-dt / 9);
        b.state = b.known && b.since < 8 && inFrame ? 'lost' : 'unaware';
        if (b.since > 8) { b.known = false; b.held = b.best = 0; }
        b.why = `${b.since < 1 ? 'Just went out of sight' : `Out of sight for ${b.since.toFixed(0)} s`}. The robot still remembers them.`;
        continue;
      }
      if (b.seen) b.closing = lerp(b.closing, clamp((b.d - d) / dt, -1.5, 1.5), damp(3, dt)); else b.closing = 0;
      b.d = d; b.seen = b.known = true; b.since = 0;
      // cue 1: do the eyes and the head point at the robot, and for how long already?
      const home = Math.atan2(from.x - a.pos.x, from.z - a.pos.z), off = Math.hypot(wrap(a.p.yaw - home), a.p.pitch - Math.atan2(h * 0.92 - from.y, d));
      b.gazing = off < 0.2;
      if (b.gazing) { if (b.held <= 0) b.best = 0; b.held = Math.min(b.held + dt, 60); b.best = Math.max(b.best, b.held); b.away = 0; } else { b.held = Math.max(0, Math.min(b.held, 2) - dt * 1.6); b.away += dt; }
      // cues 2 to 4: body, distance, gestures
      b.body = Math.max(0, Math.cos(wrap(a.p.bodyYaw - home)));
      const near = clamp(1 - (d - 1.2) / 3.8, 0, 1), waving = a.act.pose === 'wave', filming = a.act.pose === 'film', shades = !!a.p.look.shades, cutout = !!a.role!.flat;
      let goal = smooth(b.held / 2.2) * (0.3 + 0.4 * b.body ** 2 + 0.18 * near + (b.gazing && waving ? 0.12 : 0) + 0.1 * clamp(b.closing, 0, 1));
      if (filming) goal *= 0.5; if (shades) goal *= 0.8; if (cutout) goal = 0;
      b.score = lerp(b.score, goal, damp(3.5, dt));
      b.state = b.score > (b.state === 'wants' ? 0.52 : 0.6) ? 'wants' : !cutout && (b.held > 0.25 || b.away < 1.2) ? 'curious' : 'unaware';
      const secs = `${b.held.toFixed(0)} s`, turned = b.body > 0.8;
      b.why = cutout ? 'A face that never moves and has no depth: a picture, not a person.'
        : filming ? 'Looks at the robot through a phone. That is filming, not asking.'
        : waving && !b.gazing ? 'Waves, but the eyes aim past the robot. The greeting is for somebody else.'
        : b.state === 'wants' ? `Has looked for ${secs}, ${turned ? 'faces the robot' : 'is half turned'}${waving ? ' and waves' : b.closing > 0.25 ? ' and comes closer' : `, ${d.toFixed(1)} m away`}.${shades ? ' Dark glasses: only the head counts, so less certain.' : ''}`
        : b.state === 'curious' ? (turned ? `Has looked for ${secs}. Too early to tell.` : 'Looks over, but the body points elsewhere.') : 'Has not noticed the robot.';
    }
    // attend to whoever most likely wants something; do not flip between two similar people
    const all = here(), rank = (a: Actor) => (a.b.state === 'wants' ? 1 + a.b.score : a.b.state === 'lost' && a.b.score > 0.3 ? 0.9 + a.b.score : a.b.state === 'curious' ? 0.2 + a.b.score : 0);
    if (!all.length) { focusOn = -1; return; }
    let best = all.reduce((p, q) => (rank(q) > rank(p) ? q : p));
    const last = cast[focusOn];
    if (last?.role && rank(last) > 0 && rank(best) < rank(last) + 0.15) best = last;
    focusOn = rank(best) > 0 ? cast.indexOf(best) : -1;
  }
  const wide = new Map<string, number>(); let measured = 0;   // how wide each label is, in pixels, in a picture this wide
  function report() {
    const n: Record<State, number> = { wants: 0, curious: 0, unaware: 0, lost: 0 }, all = here(), many = all.length > 5, places: { t: HTMLElement; text: string; x0: number; y1: number; css: string; rank: number }[] = [];
    cast.forEach((a, i) => {
      const b = a.b, t = tags[i], show = !!a.role && (b.seen || b.state === 'lost');
      if (t.hidden === show) t.hidden = !show;
      if (!show) return;
      n[b.state]++;
      const [x0, y0, x1, y1] = b.rect, cut = a.role!.flat;
      t.classList.toggle('low', y1 > 0.8); t.classList.toggle('lost', b.state === 'lost'); t.classList.toggle('quiet', i !== focusOn && b.state !== 'wants');
      const text = cut ? 'picture' : b.state === 'wants' ? `wants something ${Math.round(b.score * 100)}%` : b.state === 'curious' ? 'curious' : b.state === 'lost' ? (b.score > 0.3 ? 'remembered' : '') : many ? '' : 'not aware';
      if (t.firstChild!.textContent !== text) t.firstChild!.textContent = text;
      places.push({ t, text, x0, y1, css: `--c:${STATE[b.state].color};left:${(x0 + 1) * 50}%;top:${(1 - y1) * 50}%;width:${(x1 - x0) * 50}%;height:${(y1 - y0) * 50}%`, rank: (i === focusOn ? 8 : 0) + (b.state === 'wants' ? 4 : b.state === 'unaware' ? 0 : 2) + (t.classList.contains('mute') ? 0 : 1) });
    });
    // no label leaves the picture, and where two would touch only the more important one is shown
    const W = frame.width - 4, H = frame.height - 4, taken: [number, number, number][] = []; if (measured !== W) { wide.clear(); measured = W; }
    for (const { t, text, x0, y1, css } of places.sort((p, q) => q.rank - p.rank)) {
      const key = text.replace(/\d/g, '0'); if (!wide.has(key)) wide.set(key, (t.firstChild as HTMLElement).offsetWidth);
      const w = wide.get(key)!, left = (x0 + 1) / 2 * W - (t.classList.contains('quiet') ? 1 : 2), x = clamp(left, 0, Math.max(W - w, 0)), y = (1 - y1) / 2 * H + (y1 > 0.8 ? 17 : 0), gap = t.classList.contains('mute') ? 9 : 2;
      const mute = !!text && taken.some(([a, b, q]) => x < b + gap && x + w > a - gap && Math.abs(y - q) < 16 + gap);
      t.classList.toggle('mute', mute); t.style.cssText = `${css};--x:${(x - left).toFixed(1)}px`; if (text && !mute) taken.push([x, x + w, y]);
    }
    if (cast.some(a => a.role?.flat && a.b.seen)) n.unaware--;   // the cut-out is not a person
    for (const k of Object.keys(n) as State[]) if (counts[k].textContent !== String(n[k])) counts[k].textContent = String(n[k]);
  }
  function explain() {
    const f = cast[focusOn], odd = here().find(a => a.b.seen && (a.role!.flat || a.act.pose === 'film' || (a.act.pose === 'wave' && !a.b.gazing)) && a !== f);
    const lines = f ? [f.b.why] : ['Nobody is asking for the robot.'];
    // the edge cases take turns with an explanation
    if ($('#scenarios [aria-pressed=true]').dataset.scenario === 'edge') { const cases = here().filter(a => a.b.seen); if (cases.length) lines[0] = cases[Math.floor(clock / 4.5) % cases.length].b.why; } else if (!f && odd) lines[0] = odd.b.why;
    if (why.textContent !== lines[0]) why.textContent = lines[0];
  }

  // --- moving people around ---------------------------------------------------
  let frame = new DOMRect(), held = -1, dragged = 0, active = false, tick = 0, bodyYaw = 0, headYaw = 0, headPitch = 0;
  const look = v3(0, 1.1, 3), offset = v3(), start = v3();
  const hit = (ray: THREE.Raycaster) => {   // against simple upright cylinders, not every stitch
    let best = -1, near = 1e9;
    const test = (id: number, p: V3, r: number, h: number) => {
      const o = ray.ray.origin, d = ray.ray.direction, ox = o.x - p.x, oz = o.z - p.z, a = d.x * d.x + d.z * d.z, b = ox * d.x + oz * d.z, q = b * b - a * (ox * ox + oz * oz - r * r);
      if (q < 0) return;
      const k = (-b - Math.sqrt(q)) / a, y = o.y + d.y * k;
      if (k > 0 && y > -0.02 && y < h && k < near) { near = k; best = id; }
    };
    cast.forEach((a, i) => { if (a.role) test(i, a.pos, 0.25, a.p.height); });
    if (column.visible) test(100, column.position, COLUMN.r, COLUMN.h);
    return best;
  };
  const spot = (i: number) => (i === 100 ? column.position : cast[i].pos);

  return {
    id: 'robot', calm: true, scene,
    home: { target: v3(0, 0.95, 0.1), az: 0.45, el: 0.2, hw: 0.95, hh: 1.75, sharp: 0.6 },
    view: () => ({ target: v3(0, 0.75, 2.35), az: 1.95, el: 0.27, hw: 3.35, hh: 1.7 }),
    *more(prepare) {
      while (cast.length < CAST.length) { yield* hire(prepare); yield; }
    },
    enter() { active = true; play($('#scenarios [aria-pressed=true]').dataset.scenario!); },
    leave() { active = false; held = -1; },
    grab(ray) {
      held = hit(ray); dragged = 0;
      if (held < 0) return false;
      start.copy(spot(held)); offset.copy(start).sub(floorPoint(ray) ?? start);
      return true;
    },
    drag(ray) {
      const p = floorPoint(ray);
      if (held < 0 || !p) return;
      p.add(offset); dragged = Math.max(dragged, p.distanceTo(start));
      if (dragged < 0.08) return;
      const r = Math.hypot(p.x, p.z), k = clamp(r, 1.3, 6) / (r || 1), s = spot(held);
      s.x = p.x * k; s.z = p.z * k;
      if (held < 100) cast[held].moved = true;
    },
    drop() {
      if (held >= 0 && held < 100 && dragged < 0.08) { const a = cast[held]; if (!a.role?.flat) a.told = a.told ? (a.told === 'robot' ? 'away' : 'robot') : a.b.gazing ? 'away' : 'robot'; }
      held = -1;
    },
    hot: ray => hit(ray) >= 0,
    update({ t, dt, focus, pointer, hovering, open }: Frame) {
      const show = focus > 0.15, grow = smooth((focus - 0.15) * 1.6); shop.update();
      if (show) clock += dt;
      for (const a of cast) {
        const on = show && !!a.role;
        a.p.drawn.visible = on; a.wedge.visible = on && focus > 0.7 && !a.role!.flat; a.stand.visible = on && !!a.role!.flat;
        if (!on) continue;
        direct(a, dt);
        if (!a.role!.flat) a.p.act(a.act, reduced ? 0 : t, dt); else { a.p.bodyYaw = a.act.bodyYaw; a.p.root.rotation.y = a.act.bodyYaw; }
        place(a);
        a.p.root.position.y = lerp(a.p.root.position.y, held >= 0 && cast[held] === a && dragged > 0.08 ? 0.1 : a.role!.flat ? 0.02 : 0, damp(14, dt));
        a.grown = Math.min(1, a.grown + dt * 2.5); const s = (a.p.look.height ?? 1) * Math.max(grow * smooth(a.grown), 0.001); a.p.root.scale.set(s, s, s * (a.role!.flat ? 0.03 : 1));
        a.wedge.position.set(a.pos.x, 0.006, a.pos.z); a.wedge.rotation.y = a.p.yaw;
        const u = a.wedge.material.uniforms, col = STATE[a.b.state].color; u.c.value.lerp(tmp.set(col), damp(6, dt)); u.k.value = lerp(u.k.value, a.b.state === 'unaware' ? 0.3 : 0.75, damp(6, dt));
      }
      column.visible = show && !!now.column; column.scale.setScalar(Math.max(grow, 0.001));

      const f = open ? cast[focusOn] : undefined, w = v3();
      if (f?.role) w.set(f.pos.x, 1.12, f.pos.z);
      else if (open) w.set(reduced ? 0 : Math.sin(clock * 0.45) * 1.1, 1.1, 3.2);
      else if (hovering) w.set(1.2 + pointer.x * 2.4, 1.2 + pointer.y * 1.2, 2.2);
      else w.set(reduced ? 1 : Math.sin(t * 0.5) * 1.6 + 0.6, 1.1, 2.4);
      look.lerp(w, damp(open ? 3.5 : 5, dt));

      const want = Math.atan2(look.x, look.z);
      if (Math.abs(wrap(want - bodyYaw)) > (open ? 0.35 : 0.5)) bodyYaw += wrap(want - bodyYaw) * damp(2.2, dt);
      headYaw += wrap(want - headYaw) * damp(8, dt);
      const reach = Math.hypot(look.x, look.z);
      headPitch = lerp(headPitch, clamp(Math.atan2(EYE - look.y, reach), -0.35, 0.6), damp(8, dt));
      robot.body.rotation.y = bodyYaw;
      const h = robot.head;
      h.rotation.order = 'YXZ';
      h.position.set(Math.sin(bodyYaw) * 0.18, EYE + (reduced ? 0 : Math.sin(t * 1.7) * 0.012), Math.cos(bodyYaw) * 0.18);
      h.rotation.set(headPitch, headYaw, 0);
      const turn = wrap(want - bodyYaw);
      robot.wheels.forEach((wh, i) => { if (Math.abs(turn) > 0.35) wh.rotation.x += turn * dt * (i < 2 ? 3 : -3); });

      cone.visible = focus > 0.7; halo.visible = cone.visible && !!f?.role;
      cone.rotation.y = headYaw; cone.position.set(h.position.x, 0.004, h.position.z); coneMat.uniforms.t.value = reduced ? 0 : t * 0.3;
      // the antenna and the chest lamps take the colour of what the robot believes
      const mood = f ? STATE[f.b.state].color : null;
      robot.lights.forEach((l, i) => (l.material as THREE.MeshBasicMaterial).color.set(mood ?? (i === 1 ? CORAL : SUN)).multiplyScalar(reduced ? 2 : 1.3 + 1.3 * Math.sin(t * 3 - i * 0.9)));
      (robot.tip.material as THREE.MeshBasicMaterial).color.set(mood ?? CORAL).multiplyScalar(2.6);
      if (f?.role) { halo.position.x = lerp(halo.position.x, f.pos.x, damp(12, dt)); halo.position.z = lerp(halo.position.z, f.pos.z, damp(12, dt)); haloMat.color.set(STATE[f.b.state].color).multiplyScalar(1.5); }

      eye.position.copy(h.position);
      eye.lookAt(c3.copy(h.position).add(v3(Math.sin(headYaw) * Math.cos(headPitch), -Math.sin(headPitch), Math.cos(headYaw) * Math.cos(headPitch))));
      if (active && show) {
        seenAt += dt;
        if ((tick = (tick + 1) % 3) === 0) { perceive(seenAt); seenAt = 0; report(); }
        if (tick === 1 && Math.floor(clock * 3) !== Math.floor((clock - dt * 3) * 3)) explain();
      }
    },
    read() { frame = pip.getBoundingClientRect(); },
    overlay(inset, spare) {
      const r = frame, what = `${mode} ${r.width} ${r.height}`;
      if (r.width < 2) return;
      const spot = `${r.left.toFixed(1)}px ${r.top.toFixed(1)}px / ${r.width.toFixed(1)}px ${r.height.toFixed(1)}px`;
      if (spot !== eyeSpot) document.body.style.setProperty('--eye', eyeSpot = spot);
      if (!spare && what === shown) return inset(null, eye, r, 0, mode !== 'camera');
      shown = what; eye.aspect = r.width / r.height; eye.updateProjectionMatrix();
      const wedges = cast.filter(a => a.wedge.visible);
      robot.drawn.visible = cone.visible = halo.visible = false; for (const a of wedges) a.wedge.visible = false;
      const swap: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
      if (mode === 'depth') { scene.overrideMaterial = depthMat; floor.visible = false; depthFloor.visible = true; }
      else if (mode === 'attention') {
        floor.visible = shop.room.visible = false;
        const paintAll = (o: THREE.Object3D, m: THREE.Material) => o.traverse(c => { if (c instanceof THREE.Mesh) { swap.push([c, c.material]); c.material = m; } });
        for (const a of here()) paintAll(a.p.drawn, flat[a.b.state]);
        paintAll(column, wall);
      }
      inset(scene, eye, r, { camera: '#0e7a5c', depth: '#08292a', attention: '#0a2f28' }[mode], mode !== 'camera');
      scene.overrideMaterial = null; floor.visible = shop.room.visible = true; depthFloor.visible = false;
      for (const [m, old] of swap) m.material = old;
      robot.drawn.visible = true; for (const a of wedges) a.wedge.visible = true;
    },
  };
}
const tmp = new THREE.Color();
let shown = '', eyeSpot = '';   // where the camera picture was last drawn, for the window in style.css
