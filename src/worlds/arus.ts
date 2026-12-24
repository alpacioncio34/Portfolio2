import * as THREE from 'three';
import { $, $$, box, canvasTexture, carbon, choose, clamp, coat, cyl, damp, floorPoint, type Frame, ground, lamp, lerp, loft, mat, mesh, mirrorUniforms, paint, reduced, REFLECTION, rod, studio, textured, skin, v3, type V3, type Steps, type World } from '../kit';
import { CIRCUIT, circuit } from '../places/circuit';
import { live, rig } from '../rig';
import { unseen } from '../scenery';
import { merge } from '../shapes';
import { dress, sheet, surface } from '../surfaces';

const SET = '#c7311a', WHITE = '#f8f4ec', INK = '#1c1a22', BLUE = '#1f62e0', YELLOW = '#ffc91f';

/** A wing element: a cambered aerofoil, span along z, leading edge towards +x. */
function wing(chord: number, span: number, m: THREE.Material, x: number, y: number, tilt: number) {
  const top: THREE.Vector2[] = [], low: THREE.Vector2[] = [];
  for (let i = 0; i <= 18; i++) {
    const u = (1 - Math.cos(i / 18 * Math.PI)) / 2, t = 0.6 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4) * chord, c = -0.09 * Math.sin(u * Math.PI) * chord;
    top.push(new THREE.Vector2((0.5 - u) * chord, c + t)); low.push(new THREE.Vector2((0.5 - u) * chord, c - t));
  }
  const o = mesh(new THREE.ExtrudeGeometry(new THREE.Shape([...top, ...low.reverse().slice(1, -1)]), { depth: span, bevelEnabled: false }).translate(0, 0, -span / 2), m, x, y, 0);
  o.rotation.z = -tilt;
  return o;
}
/** A flat plate with rounded corners, facing sideways. */
function plate(pts: [number, number][], t: number, m: THREE.Material, z: number) {
  const o = mesh(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: t, bevelSize: 0.006, bevelThickness: 0.004, bevelSegments: 2 }).translate(0, 0, -t / 2), m, 0, 0, z);
  return o;
}

function* buildCar() {
  const g = new THREE.Group();
  const white = coat(WHITE, { roughness: 0.35, clearcoatRoughness: 0.03 }), ink = mat(INK, { roughness: 0.42 }), red = coat('#d9240f', { roughness: 0.35, clearcoatRoughness: 0.03 });
  const metal = mat('#c8ccd4', { metalness: 0.95, roughness: 0.25 }), rubber = skin(mat('#2b292e', { roughness: 0.9 }), 'rubber'), weave = carbon(14, 14), fibre = carbon(5, 5), dark = mat('#0b0a0d', { roughness: 0.9 });
  white.side = THREE.DoubleSide;
  yield;
  // monocoque: nose, cockpit shoulders, engine cover
  const hull = [
    { x: 1.5, y: 0.2, w: 0.1, h: 0.08, p: 2 }, { x: 1.48, y: 0.2, w: 0.15, h: 0.11, p: 2.1 }, { x: 1.44, y: 0.2, w: 0.2, h: 0.14, p: 2.2 }, { x: 1.32, y: 0.215, w: 0.25, h: 0.18, p: 2.4 }, { x: 1.2, y: 0.23, w: 0.3, h: 0.22, p: 2.6 },
    { x: 1.0, y: 0.255, w: 0.35, h: 0.28, p: 2.8 }, { x: 0.8, y: 0.28, w: 0.4, h: 0.34 }, { x: 0.45, y: 0.31, w: 0.52, h: 0.42 }, { x: 0.1, y: 0.32, w: 0.6, h: 0.44 },
    { x: -0.3, y: 0.33, w: 0.58, h: 0.46 }, { x: -0.62, y: 0.34, w: 0.44, h: 0.42 }, { x: -0.95, y: 0.34, w: 0.28, h: 0.3 },
  ];
  g.add(mesh(loft(hull, 72), white));
  yield;
  // gaps between the panels, with quarter-turn fasteners beside them. They follow the facets of the hull exactly
  const skinAt = (x: number, a: number, off: number) => {
    const i = Math.max(1, hull.findIndex(h => h.x <= x)), on = (h: typeof hull[number]) => { const e = 2 / (h.p ?? 3), c = Math.cos(a), n = Math.sin(a); return v3(0, h.y + Math.sign(n) * Math.abs(n) ** e * h.h / 2, Math.sign(c) * Math.abs(c) ** e * h.w / 2); };
    const A = hull[i - 1], B = hull[i], p = on(A).lerp(on(B), (A.x - x) / (A.x - B.x)), n = v3(0, p.y - (A.y + B.y) / 2, p.z).normalize(); return { p: p.addScaledVector(n, off).setX(x), n };
  };
  const gap = mat('#6d655e', { roughness: 0.8 }), stud = mat('#bdb6ac', { roughness: 0.35, metalness: 0.2 });
  for (const x of [1.06, 0.62, -0.34, -0.7]) {
    const pos: number[] = [], nor: number[] = [], idx: number[] = [];
    for (let i = 0; i <= 72; i++) for (const e of [-1, 1]) { const { p, n } = skinAt(x + e * 0.0028, i / 72 * Math.PI * 2, 0.0014); pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); if (i < 72 && e > 0) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    gap.side = THREE.DoubleSide; g.add(mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)).setIndex(idx), gap, 0, 0, 0, false));
    for (const a of [0.5, 0.95, 2.19, 2.64]) { const { p, n } = skinAt(x + 0.032, a, 0.001), o = mesh(cyl(0.0075, 0.0075, 0.003, 14), stud, p.x, p.y, p.z, false); o.quaternion.setFromUnitVectors(v3(0, 1, 0), n); g.add(o); }
  }
  yield;
  // cockpit: carbon rim, dark tub, headrest and wheel
  const oval = (sx: number, sy: number, sz: number, m: THREE.Material, x: number, y: number) => { const o = mesh(new THREE.SphereGeometry(0.2, 48, 28), m, x, y, 0); o.scale.set(sx, sy, sz); g.add(o); };
  oval(1.62, 0.36, 1.05, fibre, 0.12, 0.488); oval(1.42, 0.42, 0.88, dark, 0.12, 0.494);
  g.add(mesh(box(0.1, 0.16, 0.2, 0.045), ink, -0.1, 0.62, 0));
  const helm = mesh(new THREE.TorusGeometry(0.062, 0.013, 10, 32), ink, 0.27, 0.6, 0); helm.rotation.set(0, Math.PI / 2, 0); g.add(helm, rod(v3(0.27, 0.6, 0), v3(0.38, 0.53, 0), 0.012, metal));
  g.add(mesh(loft([{ x: 0.0, y: 0.6, w: 0.05, h: 0.05, p: 2 }, { x: -0.14, y: 0.6, w: 0.2, h: 0.24, p: 2.4 }, { x: -0.4, y: 0.55, w: 0.18, h: 0.22, p: 2.4 }, { x: -0.8, y: 0.45, w: 0.08, h: 0.12, p: 2 }], 48), red));
  yield;
  // stripe on the nose
  g.add(mesh(loft([{ x: 1.38, y: 0.275, w: 0.05, h: 0.04, p: 2 }, { x: 1.2, y: 0.315, w: 0.09, h: 0.06, p: 2 }, { x: 0.8, y: 0.42, w: 0.12, h: 0.07, p: 2 }, { x: 0.48, y: 0.49, w: 0.14, h: 0.07, p: 2 }], 48), red));
  yield;
  // floor, diffuser and accumulator box
  g.add(mesh(box(1.5, 0.022, 0.96, 0.01), weave, -0.05, 0.085, 0), mesh(box(0.34, 0.24, 0.42, 0.03), ink, -0.86, 0.26, 0));
  for (let i = 0; i < 5; i++) g.add(mesh(box(0.34, 0.1, 0.012, 0.005), weave, -0.92, 0.13, -0.36 + i * 0.18));
  yield;
  // what the rules of the competition ask for: a jacking bar and high-voltage cables in orange, a warning sign, stop buttons, a light that says if there is voltage
  const orange = coat('#ff6a13', { roughness: 0.4 }), warn = canvasTexture(256, 256, c => {
    c.clearRect(0, 0, 256, 256); c.lineJoin = 'round'; c.fillStyle = '#ffd21f'; c.strokeStyle = '#17120a'; c.lineWidth = 20; c.beginPath(); c.moveTo(128, 26); c.lineTo(238, 220); c.lineTo(18, 220); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#17120a'; c.beginPath(); for (const [x, y] of [[146, 74], [96, 150], [126, 150], [108, 204], [166, 124], [134, 124]]) c.lineTo(x, y); c.fill();
  });
  const sticker = coat('#ffffff', { map: warn.tex, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
  g.add(rod(v3(-1.13, 0.125, -0.17), v3(-1.13, 0.125, 0.17), 0.014, orange)); for (const s of [-1, 1]) g.add(rod(v3(-1.02, 0.17, s * 0.13), v3(-1.13, 0.125, s * 0.13), 0.009, metal));
  g.add(mesh(box(0.35, 0.012, 0.43, 0.004), dark, -0.86, 0.335, 0)); for (const y of [0.17, 0.35]) for (const z of [-0.18, -0.06, 0.06, 0.18]) { const b = mesh(cyl(0.008, 0.008, 0.008, 6), metal, -1.033, y, z, false); b.rotation.z = Math.PI / 2; g.add(b); }
  for (const s of [-1, 1]) { const o = mesh(new THREE.PlaneGeometry(0.085, 0.085), sticker, -1.0325, 0.265, s * 0.145, false); o.rotation.y = -Math.PI / 2; g.add(o); }
  for (const s of [-1, 1]) for (const k of [0, 1]) g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3(-0.98, 0.37, s * (0.05 + k * 0.035)), v3(-0.96, 0.43, s * (0.07 + k * 0.035)), v3(-0.84, 0.44, s * (0.13 + k * 0.03)), v3(-0.72, 0.36, s * (0.2 + k * 0.02))]), 20, 0.0095, 8), orange));
  const tsal = mesh(new THREE.CapsuleGeometry(0.014, 0.02, 4, 12), lamp('#3dff8a', 2.6), -0.098, 0.715, 0.07, false); g.add(tsal);
  for (const s of [-1, 1]) { const base = mesh(cyl(0.032, 0.034, 0.014, 28), coat('#ffd21f'), -0.21, 0.5, s * 0.232), knob = mesh(new THREE.SphereGeometry(0.022, 20, 12), coat('#e01208'), -0.21, 0.508, s * 0.25); for (const o of [base, knob]) o.rotation.x = s * 1.05; knob.scale.y = 0.62; g.add(base, knob); }
  yield;
  // seat belts, air-speed tube, satellite antenna, fences on the front wing
  for (const s of [-1, 1]) { const b = mesh(box(0.2, 0.006, 0.03, 0.002), red, 0.0, 0.535, s * 0.05); b.rotation.z = -0.5; g.add(b); for (const z of [0.22, 0.42]) g.add(plate([[1.5, 0.06], [1.5, 0.1], [1.36, 0.14], [1.32, 0.06]], 0.006, weave, s * z)); }
  g.add(rod(v3(1.3, 0.3, 0.05), v3(1.31, 0.385, 0.05), 0.005, metal), rod(v3(1.29, 0.385, 0.05), v3(1.4, 0.385, 0.05), 0.005, metal), mesh(new THREE.SphereGeometry(0.036, 24, 12, 0, 6.2832, 0, 1.5708), white, -0.55, 0.552, 0));

  const label = canvasTexture(1024, 320, c => {
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, 512, 160);
    c.fillStyle = WHITE; c.font = 'italic 900 128px "Anybody Variable", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('ARUS', 256, 88);
  });
  document.fonts.load('italic 900 128px "Anybody Variable"').then(label.redraw).catch(() => {});
  const decal = coat('#ffffff', { map: label.tex, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
  yield;
  // the name again on the back of the rear wing, following its curve
  { const o = new THREE.PlaneGeometry(0.4, 0.105, 1, 10), q = o.attributes.position, back = v3(-Math.sin(0.95), -Math.cos(0.95)), up = v3(-Math.cos(0.95), Math.sin(0.95));
    for (let i = 0; i < q.count; i++) { const v = q.getY(i), a = (0.09 + 0.055) * Math.sin((v / 0.13 + 0.5) * Math.PI) * 0.13 + 0.002, w = v3(-1.17, 0.88, q.getX(i)).addScaledVector(up, v).addScaledVector(back, a); q.setXYZ(i, w.x, w.y, w.z); }
    o.computeVertexNormals(); g.add(mesh(o, decal, 0, 0, 0, false)); }
  for (const s of [-1, 1]) {
    // sidepod with intake, radiator fins and the team name
    g.add(mesh(loft([{ x: 0.36, y: 0.25, w: 0.2, h: 0.24, p: 4 }, { x: 0.28, y: 0.25, w: 0.24, h: 0.28, p: 5 }, { x: -0.25, y: 0.25, w: 0.26, h: 0.28, p: 5 }, { x: -0.6, y: 0.23, w: 0.1, h: 0.18 }], 72).translate(0, 0, s * 0.4), red));
    g.add(mesh(box(0.02, 0.19, 0.155, 0.008), dark, 0.356, 0.25, s * 0.4));
    for (let i = 0; i < 6; i++) g.add(mesh(box(0.012, 0.008, 0.15, 0.003), metal, 0.366, 0.18 + i * 0.028, s * 0.4, false));
    const name = mesh(new THREE.PlaneGeometry(0.44, 0.138), decal, 0.0, 0.255, s * 0.5325, false);
    if (s < 0) name.rotation.y = Math.PI;
    g.add(name);
    // mirrors
    g.add(rod(v3(0.36, 0.48, s * 0.2), v3(0.33, 0.57, s * 0.33), 0.009, ink), mesh(box(0.05, 0.06, 0.12, 0.02), red, 0.33, 0.585, s * 0.36), mesh(box(0.006, 0.044, 0.1, 0.002), metal, 0.304, 0.585, s * 0.36));
  }
  yield;
  // wings: real aerofoils between shaped end plates
  g.add(wing(0.24, 1.26, weave, 1.42, 0.085, -0.04), wing(0.14, 1.26, weave, 1.27, 0.135, 0.36), wing(0.1, 1.26, red, 1.18, 0.195, 0.72));
  g.add(wing(0.26, 0.92, weave, -0.96, 0.66, 0.1), wing(0.17, 0.92, weave, -1.1, 0.76, 0.6), wing(0.13, 0.92, red, -1.17, 0.88, 0.95));
  for (const s of [-1, 1]) {
    g.add(plate([[1.56, 0.05], [1.56, 0.12], [1.46, 0.2], [1.16, 0.27], [1.13, 0.05]], 0.012, red, s * 0.64));
    g.add(plate([[-0.8, 0.56], [-0.82, 0.74], [-1.02, 0.97], [-1.24, 0.99], [-1.24, 0.6], [-1.1, 0.53]], 0.012, red, s * 0.467));
    g.add(rod(v3(-0.78, 0.4, s * 0.1), v3(-0.98, 0.65, s * 0.14), 0.016, weave), rod(v3(1.36, 0.1, s * 0.06), v3(1.36, 0.17, s * 0.06), 0.014, ink));
  }
  yield;
  // roll hoops, camera and lidar: a driverless car carries its own eyes
  for (const [x, r, y] of [[-0.08, 0.17, 0.56], [0.42, 0.12, 0.5]]) { const h = mesh(new THREE.TorusGeometry(r, 0.018, 10, 32, Math.PI), metal, x, y, 0); h.rotation.y = Math.PI / 2; g.add(h); }
  g.add(mesh(box(0.07, 0.07, 0.2, 0.02), ink, -0.06, 0.78, 0));
  for (const z of [-0.06, 0.06]) { const l = mesh(cyl(0.024, 0.024, 0.03, 24), metal, -0.015, 0.78, z); l.rotation.z = Math.PI / 2; const e = mesh(new THREE.SphereGeometry(0.018, 16, 12), coat('#10204a', { iridescence: 1, iridescenceIOR: 1.8 }), -0.001, 0.78, z); e.scale.x = 0.5; g.add(l, e); }
  g.add(rod(v3(-0.42, 0.66, 0.03), v3(-0.5, 0.98, 0.03), 0.006, ink));
  g.add(mesh(cyl(0.075, 0.085, 0.05), metal, 1.18, 0.37, 0));
  const lidar = mesh(cyl(0.07, 0.07, 0.07, 48), coat('#0c0b14', { roughness: 0.1 }), 1.18, 0.43, 0);
  lidar.add(mesh(box(0.02, 0.03, 0.09, 0.004), lamp('#ff4030', 1.8), 0.062, 0, 0, false));
  g.add(lidar, mesh(cyl(0.072, 0.072, 0.018, 48), metal, 1.18, 0.472, 0));
  yield;
  // status light of a driverless car (yellow and flashing while it drives itself) and brake light
  const status = mesh(new THREE.CapsuleGeometry(0.022, 0.03, 6, 16), live(lamp(YELLOW, 3)), -0.06, 0.845, 0, false);
  const brake = mesh(box(0.02, 0.05, 0.14, 0.008), live(lamp('#ff2a1c', 1)), -1.035, 0.34, 0, false);
  g.add(status, brake);

  const rimMat = mat('#2b2a31', { metalness: 0.9, roughness: 0.28 });
  const wheels: { steer: THREE.Group; roll: THREE.Group; front: boolean }[] = [];
  for (const x of [0.86, -0.72]) for (const s of [-1, 1]) {
    const steer = new THREE.Group(), roll = new THREE.Group();
    steer.position.set(x, 0.235, s * 0.62);
    // slick tyre with rounded shoulders, dished rim, brake disc and a centre lock
    const out = Math.sign(s);
    const tyre = mesh(new THREE.LatheGeometry(([[0.128, -0.09], [0.15, -0.1], [0.19, -0.102], [0.222, -0.092], [0.235, -0.068], [0.239, 0], [0.235, 0.068], [0.222, 0.092], [0.19, 0.102], [0.15, 0.1], [0.128, 0.09]] as const).map(([r, y]) => new THREE.Vector2(r, y)), 52), rubber); tyre.rotation.x = Math.PI / 2;
    const line = mesh(new THREE.TorusGeometry(0.186, 0.0045, 5, 52), paint(YELLOW), 0, 0, out * 0.101, false);
    const rim = mesh(new THREE.LatheGeometry(([[0.131, -0.092], [0.121, -0.08], [0.114, 0], [0.121, 0.08], [0.131, 0.092], [0.124, 0.094], [0.108, 0.02], [0.112, -0.09]] as const).map(([r, y]) => new THREE.Vector2(r, y)), 40), rimMat); rim.rotation.x = Math.PI / 2;
    const disc = mesh(cyl(0.088, 0.088, 0.012, 48), metal, 0, 0, -out * 0.03); disc.rotation.x = Math.PI / 2;
    const nut = mesh(cyl(0.02, 0.024, 0.04, 6), red, 0, 0, out * 0.074); nut.rotation.x = Math.PI / 2;
    const hub = mesh(cyl(0.036, 0.042, 0.07, 32), ink, 0, 0, out * 0.03); hub.rotation.x = Math.PI / 2;
    roll.add(tyre, line, rim, disc, nut, hub);
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, sp = mesh(box(0.014, 0.09, 0.022, 0.005), rimMat, Math.sin(a) * 0.072, Math.cos(a) * 0.072, out * 0.052); sp.rotation.z = -a; roll.add(sp); }
    yield; steer.add(roll, mesh(box(0.05, 0.07, 0.045, 0.012), red, x > 0 ? -0.08 : 0.08, 0.02, -out * 0.03)); g.add(steer);
    wheels.push({ steer, roll, front: x > 0 });
    // double wishbones, pushrod, damper and drive shaft
    const hubAt = (y: number) => v3(x, 0.235 + y, s * 0.55);
    for (const dx of [0.17, -0.17]) g.add(rod(v3(x + dx, 0.17, s * 0.17), hubAt(-0.06), 0.011, weave), rod(v3(x + dx * 0.9, 0.34, s * 0.17), hubAt(0.07), 0.011, weave));
    const knee = v3(x - 0.02, 0.43, s * 0.17);
    g.add(rod(hubAt(-0.05), knee, 0.012, red), rod(knee, v3(x - 0.24, 0.45, s * 0.12), 0.02, metal));
    for (let i = 0; i < 6; i++) { const c = mesh(new THREE.TorusGeometry(0.03, 0.0065, 6, 14), red, x - 0.05 - i * 0.026, 0.433 + i * 0.002, s * (0.163 - i * 0.006)); c.rotation.y = Math.PI / 2; g.add(c); }
    if (x < 0) g.add(rod(v3(x, 0.24, s * 0.1), v3(x, 0.235, s * 0.56), 0.018, metal));
  }
  const drawn = yield* rig(g, [lidar, ...wheels.flatMap(w => [w.steer, w.roll])]);
  g.scale.setScalar(0.54);
  return { g, drawn, wheels, lidar, status, brake };
}

interface State { x: number; z: number; yaw: number; speed: number; steer: number }
const HALF = 0.78, HZ = 30, MAX = HZ * 20;

export function* arusWorld(): Steps<World> {
  const { scene, key, tone } = studio(SET, CIRCUIT); yield; const place = yield* circuit(scene, tone);
  const car = yield* buildCar();
  scene.add(car.drawn);
  yield;
  // --- track ----------------------------------------------------------------
  const BASE = [[-4.4, 0], [-3.7, -2.0], [-1.7, -2.75], [0.4, -2.0], [2.4, -2.45], [4.3, -1.5], [4.6, 0.6], [3.2, 2.4], [0.9, 2.3], [-1.3, 2.65], [-3.5, 2.1]];
  const N = 27;
  const cones = Array.from({ length: N * 2 }, () => ({ p: v3(), tip: 0, seen: 0, hitDir: 0 }));   // even = blue (left), odd = yellow (right)
  const lathe = (pts: [number, number][]) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 26);
  const coneGeo = lathe([[0.112, 0.024], [0.108, 0.034], [0.096, 0.042], [0.09, 0.055], [0.032, 0.27], [0.03, 0.279], [0.024, 0.283], [0.018, 0.28], [0.016, 0.24]]), bandGeo = lathe([[0.0755, 0.115], [0.0765, 0.118], [0.0565, 0.193], [0.0545, 0.196]]), baseGeo = box(0.24, 0.028, 0.24, 0.012).translate(0, 0.014, 0);
  const inst = (geo: THREE.BufferGeometry, m: THREE.Material, n: number) => { const o = new THREE.InstancedMesh(geo, m, n); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o); return o; };
  const coneMat = coat('#ffffff', { roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.2, side: THREE.DoubleSide });
  skin(coneMat, 'plastic');
  const bodies = inst(textured(coneGeo, coneMat), coneMat, N * 2), bases = inst(textured(baseGeo, coneMat), coneMat, N * 2), bands = inst(bandGeo, mat('#ffffff', { roughness: 0.3 }), N * 2);
  const shade = inst(merge([cyl(0.017, 0.1, 0.26, 14).translate(0, 0.15, 0), new THREE.BoxGeometry(0.24, 0.028, 0.24).translate(0, 0.014, 0)]), unseen, N * 2); shade.instanceMatrix = bodies.instanceMatrix;   // a simple shape is enough for the shadow
  for (const o of [bodies, bases, bands]) o.castShadow = false;
  cones.forEach((_, i) => {
    const c = new THREE.Color(i % 2 ? YELLOW : BLUE);
    bodies.setColorAt(i, c); bases.setColorAt(i, c); bands.setColorAt(i, new THREE.Color(i % 2 ? INK : WHITE));
  });
  const hits = new THREE.InstancedMesh(cyl(0.24, 0.24, 0.5, 8).translate(0, 0.2, 0), new THREE.MeshBasicMaterial({ visible: false }), N * 2);
  hits.frustumCulled = false; scene.add(hits);
  const rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.17, 0.215, 32).rotateX(-Math.PI / 2), lamp('#ffffff', 1.4), N * 2);
  rings.frustumCulled = false; ground(rings); scene.add(rings);
  const rays = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 12), 3)), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, toneMapped: false }));
  rays.frustumCulled = false; scene.add(ground(rays));

  const stone = skin(mat('#ffffff', { roughness: 0.95, vertexColors: true, side: THREE.DoubleSide }), 'tarmac'), road = ground(new THREE.Mesh(new THREE.BufferGeometry(), stone)); dress(stone);
  road.receiveShadow = true; road.position.y = 0.004; scene.add(road);
  yield;
  // what a season leaves on a track: rubber, repairs, sealed cracks, worn paint. `lane` is how far across (0..1) and how far along (metres)
  stone.onBeforeCompile = s => {
    Object.assign(s.uniforms, mirrorUniforms, { sheet: { value: sheet() }, relief: { value: surface('floor') } });
    s.vertexShader = `attribute vec2 lane; varying vec2 vLane, vSpot;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLane = lane; vSpot = position.xz;');
    s.fragmentShader = `varying vec2 vLane, vSpot; uniform sampler2D sheet, relief;\n${REFLECTION}\n${s.fragmentShader}`.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      vec4 image = reflected(vec3(vSpot.x, 0., vSpot.y), (texture2D(relief, vSpot / 1.4).xy * 2. - 1.) * .32, mix(.6, 1., smoothstep(.42, .62, big.r))) * .55; gl_FragColor.rgb = gl_FragColor.rgb * (1. - image.a) + image.rgb;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float u = vLane.x, l = vLane.y, inside = smoothstep(.054, .062, u) * smoothstep(.946, .938, u);
      vec4 streak = texture2D(sheet, vec2(l * .09, u * 1.4)), big = texture2D(sheet, vSpot / 11.), old = texture2D(sheet, vSpot / 1.9 + .3);
      vec2 cell = vec2(floor(l / 1.9), 0.); float lot = fract(sin(cell.x * 127.1) * 43758.5453), lot2 = fract(lot * 57.3);
      vec2 fix = abs(vec2(u * 2. - mix(.55, 1.45, lot2), mod(l, 1.9) - .95)) - vec2(.18 + .14 * lot2, .3 + .4 * fract(lot * 13.7)); float patch_ = max(fix.x, fix.y);
      float mend = step(.6, lot) * inside; diffuseColor.rgb *= mix(1., .74, mend * smoothstep(.008, -.008, patch_)); diffuseColor.rgb *= mix(1., .42, mend * smoothstep(.02, .01, abs(patch_)));
      // cracks filled with bitumen: one along the seam between two strips of tarmac, and some across it
      float pixel = fwidth(l) + fwidth(u) * 2., bay = floor(l / 1.37), odd = fract(sin(bay * 91.7) * 43758.5453);
      float seam = abs((u - .5) * 2. + (texture2D(sheet, vec2(l * .035, .4)).r - .5) * .34), split = abs(mod(l, 1.37) - .68 + (texture2D(sheet, vec2(u * .21, odd)).r - .5) * .9);
      float crack = smoothstep(.011 + pixel, .005, seam) * smoothstep(.4, .5, big.r) + smoothstep(.01 + pixel, .004, split) * step(.62, odd) * smoothstep(odd - .5, odd - .44, u) * smoothstep(odd + .24, odd + .18, u);
      diffuseColor.rgb *= 1. - .62 * min(crack, 1.) * inside * smoothstep(.05, .012, pixel);
      float rut = abs(abs(u - .5) - .16), laid = smoothstep(.075, .015, rut) * (.3 + .8 * streak.r) + smoothstep(.62, .8, streak.r) * .4; diffuseColor.rgb *= 1. - .5 * min(laid, 1.) * inside;
      diffuseColor.rgb *= .84 + .34 * big.r;
      float paintwork = 1. - inside; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.1, .085, .08), paintwork * smoothstep(.62, .85, old.r * .6 + old.g * .5) * .6 * step(.3, diffuseColor.r));
      vec2 sq = vec2(l / .1, (u - .06) / .88 * 18.); float chess = mod(floor(sq.x) + floor(sq.y), 2.), start = step(0., l) * step(l, .3) * inside;
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.03), vec3(.62, .58, .55), chess) * (.72 + .5 * old.g), start * .94);`);
  };
  yield;
  // across the road: shoulder, white line, tarmac that darkens where cars drive, white line, shoulder
  const EDGE = [0.1, 0.09, 0.088], LINE = [1.02, 0.97, 0.92], TAR = [0.085, 0.077, 0.076], RUBBER = [0.04, 0.036, 0.037];
  const ACROSS: [number, number[]][] = [[0, EDGE], [0.035, EDGE], [0.035, LINE], [0.055, LINE], [0.055, TAR], [0.3, TAR], [0.42, RUBBER], [0.58, RUBBER], [0.7, TAR], [0.945, TAR], [0.945, LINE], [0.965, LINE], [0.965, EDGE], [1, EDGE]];
  const S = 320;
  let path: V3[] = [];
  const DASH = 26;
  const dashes = ground(new THREE.InstancedMesh(box(0.13, 0.012, 0.045, 0.005), lamp('#ffffff', 1.5), DASH));
  dashes.frustumCulled = false; scene.add(dashes);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = v3(1, 1, 1);
  function placeCone(i: number, scale = 1) {
    const c = cones[i];
    e.set(Math.sin(c.hitDir) * c.tip, 0, -Math.cos(c.hitDir) * c.tip); q.setFromEuler(e);
    m4.compose(c.p, q, one.clone().multiplyScalar(scale));
    for (const o of [bodies, bands, bases]) { o.setMatrixAt(i, m4); o.instanceMatrix.needsUpdate = true; }
    m4.makeTranslation(c.p.x, 0, c.p.z); hits.setMatrixAt(i, m4); hits.instanceMatrix.needsUpdate = true;
  }
  function replan() {
    const mids = Array.from({ length: N }, (_, i) => cones[i * 2].p.clone().add(cones[i * 2 + 1].p).multiplyScalar(0.5));
    path = new THREE.CatmullRomCurve3(mids, true, 'centripetal').getSpacedPoints(S).slice(0, S);
    // the painted road follows the cones
    const L = new THREE.CatmullRomCurve3(Array.from({ length: N }, (_, i) => cones[i * 2].p.clone()), true).getPoints(S);
    const R = new THREE.CatmullRomCurve3(Array.from({ length: N }, (_, i) => cones[i * 2 + 1].p.clone()), true).getPoints(S);
    const pos: number[] = [], idx: number[] = [], uv: number[] = [], col: number[] = [], nor: number[] = [], lane: number[] = [], C = ACROSS.length, left: V3[] = [], right: V3[] = [];
    let along = 0;
    L.forEach((l, i) => {
      const out = l.clone().sub(R[i]).setLength(0.22);
      const a = l.clone().add(out), b = R[i].clone().sub(out);
      if (i) along += (a.distanceTo(left[i - 1]) + b.distanceTo(right[i - 1])) / 2;
      left.push(a); right.push(b);
      ACROSS.forEach(([k, c], j) => {
        const x = lerp(a.x, b.x, k), z = lerp(a.z, b.z, k);
        pos.push(x, 0, z); uv.push(x, z); lane.push(k, along); col.push(...c); nor.push(0, 1, 0);
        if (i < S && j < C - 1) { const n = i * C + j; idx.push(n, n + 1, n + C, n + 1, n + C + 1, n + C); }
      });
    });
    road.geometry.dispose();
    road.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
      .setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)).setAttribute('lane', new THREE.Float32BufferAttribute(lane, 2)).setAttribute('color', new THREE.Float32BufferAttribute(col, 3)).setIndex(idx);
    place.follow(left.slice(0, -1), right.slice(0, -1));
  }
  function tightest(c: THREE.CatmullRomCurve3) {
    let min = 9;
    const n = 60, len = c.getLength() / n;
    for (let i = 0; i < n; i++) min = Math.min(min, len / Math.max(c.getTangentAt(i / n).angleTo(c.getTangentAt(((i + 1) % n) / n)), 1e-3));
    return min;
  }
  function layTrack(vary: boolean) {
    const r = () => (vary ? (Math.random() - 0.5) * 1.15 : 0);
    let curve: THREE.CatmullRomCurve3, tries = 0;
    // deal layouts until every corner is one the car can take
    do curve = new THREE.CatmullRomCurve3(BASE.map(([x, z]) => v3(x + r(), 0, z + r())), true, 'centripetal'); while (vary && tightest(curve) < 1.3 && tries++ < 300);
    for (let i = 0; i < N; i++) {
      const p = curve.getPointAt(i / N), d = curve.getTangentAt(i / N);
      cones[i * 2].p.set(p.x + d.z * HALF, 0, p.z - d.x * HALF);
      cones[i * 2 + 1].p.set(p.x - d.z * HALF, 0, p.z + d.x * HALF);
    }
    cones.forEach((c, i) => { c.tip = 0; placeCone(i); });
    replan();
    near = 0;
    const d = path[2].clone().sub(path[0]);
    Object.assign(st, { x: path[0].x, z: path[0].z, yaw: Math.atan2(d.z, d.x), speed: 0, steer: 0 });
    bag.length = 0;
  }
  yield;
  // --- driving ----------------------------------------------------------------
  const st: State = { x: 0, z: 0, yaw: 0, speed: 0, steer: 0 };
  const bag: State[] = [];
  let near = 0, clock = 0, top = 2.1, replay = -1, roll = 0;
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  function drive(dt: number) {
    // nearest point on the planned path, searched around the last one
    let best = 1e9, bi = near;
    for (let k = -14; k < 30; k++) { const i = (near + k + S) % S, d = (path[i].x - st.x) ** 2 + (path[i].z - st.z) ** 2; if (d < best) { best = d; bi = i; } }
    near = bi;
    const step = path[near].distanceTo(path[(near + 1) % S]) || 0.06;
    const aim = path[(near + Math.round((0.55 + st.speed * 0.16) / step)) % S];
    const far = path[(near + Math.round(1.7 / step)) % S], farther = path[(near + Math.round(2.3 / step)) % S];
    const err = wrap(Math.atan2(aim.z - st.z, aim.x - st.x) - st.yaw);
    const dist = Math.hypot(aim.x - st.x, aim.z - st.z);
    const want = clamp(Math.atan(2 * 0.85 * Math.sin(err) / Math.max(dist, 0.3)), -0.62, 0.62);   // pure pursuit
    st.steer = lerp(st.steer, want, damp(12, dt));
    const bend = Math.abs(wrap(Math.atan2(farther.z - far.z, farther.x - far.x) - st.yaw));
    const target = top * clamp(1.15 - bend * 0.55 - Math.abs(st.steer) * 0.5, 0.36, 1);
    st.speed += clamp(target - st.speed, -3.6 * dt, 1.7 * dt);
    st.yaw = wrap(st.yaw + st.speed * Math.tan(st.steer) / 0.85 * dt);
    st.x += Math.cos(st.yaw) * st.speed * dt; st.z += Math.sin(st.yaw) * st.speed * dt;
    cones.forEach((c, i) => {
      const lx = (c.p.x - st.x) * Math.cos(st.yaw) + (c.p.z - st.z) * Math.sin(st.yaw), lz = -(c.p.x - st.x) * Math.sin(st.yaw) + (c.p.z - st.z) * Math.cos(st.yaw);
      if (lx > -0.55 && lx < 0.85 && Math.abs(lz) < 0.41 && i !== held) { c.hitDir = st.yaw; c.tip = Math.max(c.tip, 1.5); }
    });
  }
  yield;
  // --- controls ----------------------------------------------------------------
  let camera: 'orbit' | 'chase' | 'top' = 'orbit';
  const views = $$<HTMLButtonElement>('#car-views button');
  for (const b of views) b.addEventListener('click', () => { camera = b.dataset.view as typeof camera; choose(views, b); });
  $('#new-track').addEventListener('click', () => { goLive(); layTrack(true); });
  const speed = $<HTMLInputElement>('#speed');
  speed.addEventListener('input', () => { top = +speed.value; });
  const scrub = $<HTMLInputElement>('#scrub'), live = $<HTMLButtonElement>('#live'), trace = $<HTMLCanvasElement>('#trace'), stamp = $('#stamp');
  const tc = trace.getContext('2d')!;
  function goLive() { replay = -1; scrub.value = scrub.max; live.hidden = true; }
  scrub.addEventListener('input', () => {
    if (+scrub.value >= +scrub.max) return goLive();
    replay = +scrub.value / +scrub.max; live.hidden = false;
  });
  live.addEventListener('click', goLive);

  function drawTrace(at: number) {
    const w = trace.width = trace.clientWidth * 2, h = trace.height = trace.clientHeight * 2;
    if (!w) return;
    const line = (f: (s: State) => number, color: string) => {
      tc.strokeStyle = color; tc.lineWidth = 4; tc.lineJoin = 'round'; tc.beginPath();
      bag.forEach((s, i) => { const x = i / Math.max(bag.length - 1, 1) * w, y = h - 6 - f(s) * (h - 12); i ? tc.lineTo(x, y) : tc.moveTo(x, y); });
      tc.stroke();
    };
    line(s => s.speed / 3.2, '#ffffff');
    line(s => 0.5 + s.steer / 1.3, YELLOW);
    tc.fillStyle = '#fff'; tc.fillRect(at * (w - 4), 0, 4, h);
  }

  const hitCone = (ray: THREE.Raycaster) => ray.intersectObject(hits)[0]?.instanceId ?? -1;
  let held = -1, shown: State = st, was = 0, slowing = 0;
  const camYaw = { v: 0 }, focusPoint = v3();
  layTrack(false);
  for (let i = 0; i < 240; i++) drive(1 / 60);
  camYaw.v = st.yaw;

  const homeShot = { target: v3(), az: 0.75, el: 0.17, hw: 0.88, hh: 1.75, clear: 1.7, sharp: 2 };
  return {
    id: 'arus', scene,
    home: homeShot,
    view: () => camera === 'chase'
      ? { target: focusPoint, az: -camYaw.v - Math.PI / 2, el: 0.2, hw: 1.7, hh: 1.15, clear: 1.5, sharp: 5 }
      : camera === 'top' ? { target: v3(0, 0, -0.2), az: 0, el: 1.5, hw: 5.4, hh: 3.8, clear: 3.2, sharp: 12 } : { target: v3(0, 0, -0.95), az: 0.38, el: 0.43, hw: 5.5, hh: 3.3, clear: 2.6, sharp: 4 },
    leave() { goLive(); held = -1; },
    grab(ray) { held = hitCone(ray); return held >= 0; },
    drag(ray) {
      const p = floorPoint(ray);
      if (held < 0 || !p) return;
      const mate = cones[held ^ 1].p;
      const next = v3(clamp(p.x, -6, 6), 0, clamp(p.z, -4.4, 4.4));
      if (next.distanceTo(mate) < 1.05) next.sub(mate).setLength(1.05).add(mate);   // always leave room for the car
      if (next.distanceTo(mate) > 3) next.sub(mate).setLength(3).add(mate);
      cones[held].p.copy(next); cones[held].tip = 0;
      placeCone(held); replan();
    },
    drop() { held = -1; },
    hot: ray => hitCone(ray) >= 0,
    update({ t, dt, focus, open }: Frame) {
      if (replay < 0) {
        const pace = reduced && !open ? 0 : 1;
        const n = Math.max(1, Math.ceil(dt * 60));
        for (let i = 0; i < n && pace; i++) drive(dt / n);
        clock += dt;
        if (clock > 1 / HZ) { clock %= 1 / HZ; bag.push({ ...st }); if (bag.length > MAX) bag.shift(); }
        shown = st;
      } else shown = bag[Math.round(replay * (bag.length - 1))] ?? st;
      const s = shown;
      car.g.position.set(s.x, 0, s.z); place.update(s.x, s.z);
      car.g.rotation.y = -s.yaw;
      car.g.rotation.x = lerp(car.g.rotation.x, clamp(s.steer * s.speed * 0.035, -0.05, 0.05), damp(8, dt));
      if (replay < 0) roll += s.speed * dt / 0.127;
      for (const w of car.wheels) { w.roll.rotation.z = -roll; if (w.front) w.steer.rotation.y = -s.steer; }
      car.lidar.rotation.y = t * 20;
      (car.status.material as THREE.MeshBasicMaterial).color.set(YELLOW).multiplyScalar(reduced || t * 2.5 % 1 < 0.5 ? 3 : 0.5);
      slowing = lerp(slowing, was - s.speed > 0.4 * dt ? 1 : 0, damp(14, dt)); was = s.speed;
      (car.brake.material as THREE.MeshBasicMaterial).color.set('#ff2a1c').multiplyScalar(0.35 + slowing * 3.5);
      key.position.set(4.5, 9, 5);

      // perception: cones in range and in front of the car
      const lx = s.x + Math.cos(s.yaw) * 0.64, lz = s.z + Math.sin(s.yaw) * 0.64;
      const buf = rays.geometry.attributes.position as THREE.BufferAttribute;
      const show = smooth01((focus - 0.5) * 2);
      cones.forEach((c, i) => {
        const dx = c.p.x - lx, dz = c.p.z - lz, d = Math.hypot(dx, dz);
        const sees = d < 3 && Math.abs(wrap(Math.atan2(dz, dx) - s.yaw)) < 1.15;
        c.seen = lerp(c.seen, sees ? 1 : 0, damp(14, dt));
        const k = c.seen * show;
        m4.compose(v3(c.p.x, 0.006, c.p.z), q.identity(), one.clone().multiplyScalar(Math.max(k, 0.0001)));
        rings.setMatrixAt(i, m4);
        buf.setXYZ(i * 2, lx, 0.27, lz);
        buf.setXYZ(i * 2 + 1, k > 0.4 ? c.p.x : lx, k > 0.4 ? 0.2 : 0.27, k > 0.4 ? c.p.z : lz);
        if (c.tip > 0) { c.tip = c.tip > 1.45 ? c.tip - dt * 0.03 : Math.max(0, c.tip - dt * 4); placeCone(i); }
        else if (i === held) placeCone(i, 1.25);
        else if (c.p.y !== 0) { c.p.y = 0; }
      });
      rings.instanceMatrix.needsUpdate = buf.needsUpdate = true;
      rays.visible = show > 0.5;

      // the planned path, just ahead of the car
      let at = near;
      if (replay >= 0) { let b = 1e9; path.forEach((p, i) => { const d = (p.x - s.x) ** 2 + (p.z - s.z) ** 2; if (d < b) { b = d; at = i; } }); }
      const step = path[0].distanceTo(path[1]) || 0.06, gap = 0.2 / step;
      for (let i = 0; i < DASH; i++) {
        const j = Math.floor(at + 1.05 / step + i * gap - ((at % gap))) % S, a = path[(j + S) % S], b = path[(j + 1 + S) % S];
        e.set(0, -Math.atan2(b.z - a.z, b.x - a.x), 0);
        m4.compose(v3(a.x, 0.006, a.z), q.setFromEuler(e), one.clone().multiplyScalar((1 - i / DASH) ** 0.5));
        dashes.setMatrixAt(i, m4);
      }
      dashes.instanceMatrix.needsUpdate = true;

      camYaw.v += wrap(s.yaw - camYaw.v) * damp(4, dt);
      focusPoint.set(s.x + Math.cos(s.yaw) * 0.6, 0.25, s.z + Math.sin(s.yaw) * 0.6);
      homeShot.target.set(s.x, 0.2, s.z);
      homeShot.az = -s.yaw + Math.PI / 2 - 0.75 + (reduced ? 0 : Math.sin(t * 0.15) * 0.35);
      if (open) {
        const k = replay < 0 ? 1 : replay;
        drawTrace(k);
        stamp.textContent = replay < 0 ? 'Live' : `${((1 - replay) * bag.length / HZ).toFixed(1)} s ago`;
      }
    },
  };
}
const smooth01 = (x: number) => clamp(x, 0, 1);
