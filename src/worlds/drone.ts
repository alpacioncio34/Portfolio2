import * as THREE from 'three';
import { $, $$, box, canvasTexture, carbon, clamp, coat, cyl, damp, el, type Frame, grain, ground, lamp, lerp, mat, mesh, paint, pin, reduced, rod, studio, v3, type V3, type Steps, type World } from '../kit';
import { AIRFIELD, airfield } from '../places/airfield';
import { live, rig } from '../rig';
import { voice } from '../voice';

const WHITE = '#f6f3ea', INK = '#14203f', ORANGE = '#ff8a1f', LED = '#ffe27a';

/** A twisted propeller blade, root at the origin, pointing along +x. Or a piece of it: 0 is the root, 1 the tip. */
function bladeGeometry(from = 0, to = 1) {
  const pos: number[] = [], idx: number[] = [], I = Math.ceil(18 * (to - from)), J = 12;
  for (let i = 0; i <= I; i++) {
    const r = lerp(from, to, i / I), x = 0.03 + r * 0.55, chord = 0.032 + 0.075 * Math.sin(Math.PI * Math.min(r * 0.86 + 0.1, 1)) ** 0.8 * (r > 0.94 ? 0.75 : 1), twist = lerp(0.62, 0.16, r ** 0.7);
    for (let j = 0; j < J; j++) {
      const a = j / J * Math.PI * 2, z = Math.cos(a) * chord / 2 - r * r * 0.02, y = Math.sin(a) * lerp(0.011, 0.004, r) + (1 - (z / chord) ** 2) * 0.004;
      pos.push(x, y * Math.cos(twist) - z * Math.sin(twist), y * Math.sin(twist) + z * Math.cos(twist));
      if (i < I) { const p = i * J + j, q = i * J + (j + 1) % J; idx.push(p, q, p + J, q, q + J, p + J); }
    }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function* buildDrone() {
  const g = new THREE.Group();
  const shell = coat(WHITE, { roughness: 0.4 }), ink = mat(INK, { roughness: 0.4 }), orange = coat(ORANGE), dark = mat('#0b1020', { roughness: 0.75 });
  const metal = mat('#c9ced8', { roughness: 0.22, metalness: 0.95 }), brass = mat('#e2a94a', { roughness: 0.25, metalness: 0.95 }), weave = carbon(1.5, 5), plate = carbon(5, 5);
  const add = (...o: THREE.Object3D[]) => g.add(...o);
  /** a point on the shell, slightly outside when k > 1 */
  const on = (az: number, el: number, k = 1) => v3(Math.sin(az) * Math.cos(el) * 0.62 * k, Math.sin(el) * 0.36 * k, Math.cos(az) * Math.cos(el) * 0.694 * k);

  const body = mesh(new THREE.SphereGeometry(0.62, 76, 46), shell);
  body.scale.set(1, 0.58, 1.12);
  add(body);
  const ringAt = (y: number, r: number, m: THREE.Material, w = 1) => { const k = Math.sqrt(1 - (y / 0.36) ** 2), t = mesh(new THREE.TorusGeometry(0.622 * k, r, r > 0.01 ? 12 : 6, 96), m, 0, y, 0); t.rotation.x = Math.PI / 2; t.scale.set(1, 1.12, w); add(t); };
  ringAt(0, 0.03, orange, 1.25); ringAt(0.046, 0.007, dark); ringAt(-0.046, 0.007, dark); ringAt(0.19, 0.005, dark);
  yield;
  // cooling slots and screws around the shell
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) { const az = side * (1.42 + i * 0.13), p = on(az, 0.3, 0.995), m = mesh(box(0.022, 0.1, 0.03, 0.009), dark, p.x, p.y, p.z); m.lookAt(p.clone().multiplyScalar(2)); add(m); }
    for (const az of [1.1, 2.3]) { const p = on(side * az, -0.3), m = mesh(cyl(0.02, 0.02, 0.012, 20), metal, p.x, p.y, p.z); m.quaternion.setFromUnitVectors(v3(0, 1, 0), p.clone().normalize()); add(m); }
  }
  yield;
  // top: carbon hatch, GPS puck, antennas
  add(mesh(cyl(0.27, 0.33, 0.09, 64), ink, 0, 0.345, -0.05), mesh(cyl(0.262, 0.262, 0.02, 64), plate, 0, 0.395, -0.05), mesh(cyl(0.13, 0.145, 0.06, 48), shell, 0, 0.43, -0.05), mesh(cyl(0.085, 0.085, 0.012, 40), orange, 0, 0.464, -0.05));
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.5; add(mesh(cyl(0.014, 0.014, 0.014, 6), metal, Math.sin(a) * 0.225, 0.408, -0.05 + Math.cos(a) * 0.225)); }
  for (const s of [-1, 1]) {
    const a = v3(s * 0.2, 0.26, -0.46), b = v3(s * 0.34, 0.72, -0.66);
    add(rod(a, a.clone().lerp(b, 0.16), 0.026, ink), rod(a, b, 0.011, ink), rod(a.clone().lerp(b, 0.72), b, 0.02, orange));
  }
  yield;
  // Face: a dark visor. Behind the glass sits a grid of LEDs that draws two eyes and a mouth.
  const leds = { led: { value: new THREE.Color() }, wide: { value: 1 }, gaze: { value: new THREE.Vector2() }, bars: { value: Array<number>(7).fill(0.16) } }, glass = live(coat('#0a1228', { roughness: 0.18, clearcoatRoughness: 0.015 }));
  glass.onBeforeCompile = s => {
    Object.assign(s.uniforms, leds);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSpot; uniform vec3 led; uniform float wide; uniform vec2 gaze; uniform float bars[7];
      float slab(vec2 q, vec2 h, float r) { return length(max(abs(q) - h + r, 0.)) - r; }`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec2 spot = vSpot.xy, cell = abs(fract(spot / .026) - .5); float px = length(fwidth(spot)) * .7, k = px / .026, bar = clamp(floor(spot.x / .052 + .5), -3., 3.);
      if (vSpot.z > .45) {
        float tall = .075 * wide, eye = slab(spot - vec2(sign(spot.x) * .17, .085) - gaze, vec2(.05, tall), min(.05, tall)), mouth = slab(spot - vec2(bar * .052, -.085), vec2(.018, .05 * bars[int(bar) + 3]), .007);
        float on = 1. - smoothstep(-.5 * px, .5 * px, min(eye, mouth)), dots = mix(1. - smoothstep(.17 - .4 * k, .19 + .4 * k, length(max(cell - .22, 0.))), .72, smoothstep(.35, .7, k));
        totalEmissiveRadiance += led * on * mix(.5, 1.1, dots) + vec3(.008, .014, .04) * dots * (1. - on) * (1. - smoothstep(0., .02, slab(spot - vec2(0., .012), vec2(.3, .18), .08)));
      }`);
  };
  glass.customProgramCacheKey = () => 'leds';
  const visor = mesh(new THREE.SphereGeometry(0.5, 60, 36), glass, 0, 0.02, 0.33);
  visor.scale.set(0.92, 0.54, 0.86);
  const gasket = mesh(new THREE.SphereGeometry(0.5, 60, 36), dark, 0, 0.02, 0.316);
  gasket.scale.set(0.955, 0.575, 0.84);
  add(visor, gasket);
  yield;
  // gimbal camera under the chin
  const gimbal = new THREE.Group();
  gimbal.position.set(0, -0.4, 0.3);
  gimbal.add(mesh(cyl(0.1, 0.12, 0.07), ink, 0, 0.09, 0), mesh(box(0.27, 0.035, 0.07, 0.015), metal, 0, 0.045, 0));
  for (const s of [-1, 1]) gimbal.add(mesh(box(0.03, 0.15, 0.07, 0.012), metal, s * 0.12, -0.02, 0));
  gimbal.add(mesh(new THREE.SphereGeometry(0.1, 32, 20), shell, 0, -0.05, 0));
  for (const [r, z, h, m] of [[0.066, 0.085, 0.06, ink], [0.052, 0.112, 0.02, orange]] as const) { const c = mesh(cyl(r, r, h), m, 0, -0.05, z); c.rotation.x = Math.PI / 2; gimbal.add(c); }
  const lens = mesh(new THREE.SphereGeometry(0.044, 24, 16), coat('#0d1b45', { roughness: 0.05, iridescence: 1, iridescenceIOR: 1.8, clearcoatRoughness: 0 }), 0, -0.05, 0.112); lens.scale.z = 0.5;
  gimbal.add(lens);
  add(gimbal);
  // battery, strapped under the belly, with a gauge on both sides
  add(mesh(box(0.3, 0.12, 0.38, 0.03), ink, 0, -0.4, -0.12));
  for (const z of [-0.23, -0.01]) add(mesh(box(0.31, 0.13, 0.036, 0.012), orange, 0, -0.4, z));
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) add(mesh(box(0.012, 0.034, 0.016, 0.004), lamp('#6dffa8', i < 3 ? 2 : 0.25), s * 0.149, -0.4, -0.165 + i * 0.03, false));
  yield;
  // the blur of a spinning propeller, with orange tips
  const blurTex = canvasTexture(512, 512, c => {
    c.translate(256, 256);
    for (let i = 0; i < 90; i++) { const a = Math.random() * 6.283, w = 0.2 + Math.random() * 0.9; c.fillStyle = `rgba(255,255,255,${0.012 + Math.random() * 0.02})`; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 244, a, a + w); c.fill(); }
    for (const a of [0, Math.PI]) { const g2 = c.createConicGradient(a, 0, 0); g2.addColorStop(0, 'rgba(255,255,255,.4)'); g2.addColorStop(0.16, 'rgba(255,255,255,0)'); g2.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g2; c.beginPath(); c.arc(0, 0, 244, 0, 7); c.fill(); }
    c.strokeStyle = 'rgba(255,150,50,.7)'; c.lineWidth = 9; c.beginPath(); c.arc(0, 0, 240, 0, 7); c.stroke();
  }).tex;
  const blurMat = new THREE.MeshBasicMaterial({ map: blurTex, transparent: true, opacity: 0.62, side: THREE.DoubleSide });   // it writes depth, or it would go out of focus with the sky behind it
  const blade = bladeGeometry(0, 0.84), end = bladeGeometry(0.84), bladeMat = mat('#141c33', { roughness: 0.35 }), endMat = mat(ORANGE, { roughness: 0.35 });

  const rotors: THREE.Group[] = [], wire = mat(WHITE, { roughness: 0.5 });
  for (const [i, [sx, sz]] of ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).entries()) {
    const root = v3(sx * 0.4, 0.03, sz * 0.4), tip = v3(sx * 1.12, 0.16, sz * 1.02), at = (k: number) => root.clone().lerp(tip, k);
    add(rod(root, tip, 0.05, weave), rod(at(0.05), at(0.2), 0.07, ink), rod(at(0.2), at(0.235), 0.076, orange), rod(at(0.8), at(0.93), 0.066, ink));
    // motor: mount, copper windings, bell with vents, shaft
    add(mesh(cyl(0.14, 0.11, 0.09), ink, tip.x, tip.y - 0.055, tip.z), mesh(cyl(0.142, 0.142, 0.02), metal, tip.x, tip.y - 0.005, tip.z), mesh(cyl(0.108, 0.108, 0.05), brass, tip.x, tip.y + 0.025, tip.z));
    add(mesh(cyl(0.135, 0.138, 0.095), sz > 0 ? orange : shell, tip.x, tip.y + 0.095, tip.z), mesh(cyl(0.095, 0.135, 0.022), metal, tip.x, tip.y + 0.153, tip.z));
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; const v = mesh(box(0.018, 0.055, 0.014, 0.006), dark, tip.x + Math.sin(a) * 0.136, tip.y + 0.1, tip.z + Math.cos(a) * 0.136); v.rotation.y = a; add(v); }
    add(mesh(cyl(0.028, 0.028, 0.1, 24), metal, tip.x, tip.y + 0.2, tip.z), mesh(new THREE.SphereGeometry(0.042, 24, 14, 0, 7, 0, Math.PI / 2), orange, tip.x, tip.y + 0.25, tip.z));
    // three wires from the motor into the arm
    const back = root.clone().sub(tip).setY(0).normalize(), across = v3(back.z, 0, -back.x);
    for (const [j, m] of [endMat, wire, bladeMat].entries()) {
      const way = [tip.clone().addScaledVector(back, 0.115), tip.clone().addScaledVector(back, 0.165).add(v3(0, 0.08, 0)), at(0.76).add(v3(0, 0.085, 0)), at(0.69).add(v3(0, 0.035, 0))].map((p, i) => p.addScaledVector(across, (j - 1) * [0.034, 0.036, 0.03, 0.02][i]));
      add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(way), 12, 0.0095, 5), m));
    }
    // navigation light, red on the left and green on the right
    add(mesh(new THREE.SphereGeometry(0.036, 20, 14), lamp(sz < 0 ? '#ffffff' : sx > 0 ? '#ff3b30' : '#35e06a', 2.2), tip.x, tip.y - 0.11, tip.z, false));
    const r = new THREE.Group();
    r.position.set(tip.x, tip.y + 0.235, tip.z);
    for (const a of [0, Math.PI]) for (const [part, m] of [[blade, bladeMat], [end, endMat]] as const) { const b = mesh(part, m); b.rotation.y = a; r.add(b); }
    r.add(mesh(cyl(0.045, 0.045, 0.03, 24), metal));
    const blur = mesh(new THREE.CircleGeometry(0.6, 64), blurMat, 0, 0.01, 0, false);
    blur.rotation.x = -Math.PI / 2;
    r.add(blur);
    r.userData.dir = i % 2 ? 1 : -1;
    rotors.push(r);
    add(r);
  }
  for (const s of [-1, 1]) {
    for (const z of [-1, 1]) {
      const a = v3(s * 0.3, -0.24, z * 0.22), b = v3(s * 0.46, -0.66, z * 0.3);
      add(rod(a, b, 0.022, weave), rod(a, a.clone().lerp(b, 0.22), 0.036, ink), mesh(new THREE.SphereGeometry(0.043, 20, 14), ink, b.x, b.y, b.z));
    }
    add(rod(v3(s * 0.46, -0.66, -0.54), v3(s * 0.46, -0.66, 0.54), 0.022, weave));
    for (const z of [-1, 1]) add(rod(v3(s * 0.46, -0.66, z * 0.36), v3(s * 0.46, -0.66, z * 0.52), 0.04, orange), mesh(new THREE.SphereGeometry(0.04, 20, 14), orange, s * 0.46, -0.66, z * 0.52));
  }
  yield; return { g, drawn: yield* rig(g, rotors), rotors, leds };
}

function buildPhone() {
  const g = new THREE.Group();
  const screen = canvasTexture(540, 1080, c => {
    c.scale(2, 2);
    c.fillStyle = '#eef2fb'; c.fillRect(0, 0, 270, 540);
    c.fillStyle = INK; c.beginPath(); c.roundRect(100, 10, 70, 18, 9); c.fill();
    c.font = '600 13px sans-serif'; c.fillText('9:41', 22, 25); c.fillRect(226, 15, 20, 10);
    c.font = '700 30px sans-serif'; c.fillText('My drones', 24, 72);
    const card = c.createLinearGradient(20, 92, 250, 212); card.addColorStop(0, '#2f68ee'); card.addColorStop(1, '#143fae');
    c.fillStyle = card; c.beginPath(); c.roundRect(20, 92, 230, 120, 18); c.fill();
    c.fillStyle = '#fff'; c.font = '700 24px sans-serif'; c.fillText('Drone', 40, 134);
    c.font = '20px sans-serif'; c.fillText('GUIDED, online', 40, 168);
    c.fillStyle = '#4ade80'; c.beginPath(); c.arc(224, 126, 7, 0, 7); c.fill();
    c.fillStyle = ORANGE; c.beginPath(); c.roundRect(20, 232, 230, 58, 16); c.fill();
    c.fillStyle = INK; c.font = '700 24px sans-serif'; c.fillText('Take off', 88, 269);
    c.fillStyle = '#cfd9f2';
    for (const [x, y] of [[135, 356], [135, 476], [75, 416], [195, 416]]) { c.beginPath(); c.arc(x, y, 30, 0, 7); c.fill(); }
    c.fillStyle = INK;
    for (const [x, y, a] of [[135, 356, 0], [195, 416, 1], [135, 476, 2], [75, 416, 3]]) {
      c.save(); c.translate(x, y); c.rotate(a * Math.PI / 2); c.beginPath(); c.moveTo(0, -11); c.lineTo(11, 8); c.lineTo(-11, 8); c.fill(); c.restore();
    }
  });
  const frame = mat('#aeb8d0', { metalness: 0.95, roughness: 0.22 }), slab = new THREE.Group();
  slab.add(mesh(box(0.76, 1.44, 0.085, 0.042), frame), mesh(box(0.725, 1.405, 0.095, 0.03), coat('#070b18', { roughness: 0.2, clearcoatRoughness: 0.01 })));
  slab.add(mesh(new THREE.PlaneGeometry(0.66, 1.34), new THREE.MeshBasicMaterial({ map: screen.tex }), 0, 0, 0.049, false));
  for (const [y, h] of [[0.32, 0.16], [0.1, 0.16]]) slab.add(mesh(box(0.02, h, 0.03, 0.008), frame, -0.384, y, 0));
  slab.add(mesh(box(0.02, 0.22, 0.03, 0.008), frame, 0.384, 0.2, 0));
  slab.position.y = 0.8; slab.rotation.x = -0.22;
  const cream = coat(WHITE);
  g.add(slab, mesh(box(0.52, 0.12, 0.52, 0.05), cream, 0, 0.06, 0.02), mesh(box(0.56, 0.12, 0.05, 0.02), cream, 0, 0.13, 0.2), rod(v3(0, 0.08, -0.2), v3(0, 0.62, -0.12), 0.035, frame));
  return g;
}

function buildServer(leds: THREE.Mesh[]) {
  const g = new THREE.Group();
  const cream = coat(WHITE), blue = coat('#dfe5f5'), ink = mat(INK, { roughness: 0.5 }), metal = mat('#c9ced8', { metalness: 0.95, roughness: 0.25 });
  for (let i = 0; i < 3; i++) {
    const y = 0.24 + i * 0.4;
    g.add(mesh(box(1.1, 0.35, 0.8, 0.05), i === 1 ? blue : cream, 0, y, 0), mesh(box(1.0, 0.26, 0.03, 0.012), ink, 0, y, 0.396));
    for (let k = 0; k < 4; k++) g.add(mesh(box(0.145, 0.2, 0.03, 0.012), i === 1 ? blue : cream, -0.4 + k * 0.16, y, 0.41), mesh(box(0.09, 0.022, 0.02, 0.008), metal, -0.4 + k * 0.16, y - 0.055, 0.43));
    for (let k = 0; k < 4; k++) g.add(mesh(box(0.2, 0.014, 0.02, 0.005), metal, 0.34, y - 0.09 + k * 0.032, 0.41));
    for (const s of [-1, 1]) { g.add(rod(v3(s * 0.52, y - 0.09, 0.44), v3(s * 0.52, y + 0.09, 0.44), 0.013, metal)); for (let k = 0; k < 7; k++) g.add(mesh(box(0.012, 0.16, 0.03, 0.005), ink, s * 0.549, y, -0.28 + k * 0.075)); }
    for (let k = 0; k < 2; k++) {
      const l = mesh(new THREE.SphereGeometry(0.024, 16, 12), lamp(k ? LED : '#6dffa8', 2.6), 0.3 + k * 0.09, y + 0.075, 0.413, false);
      leds.push(l as THREE.Mesh); g.add(l);
    }
  }
  for (const x of [-0.45, 0.45]) for (const z of [-0.3, 0.3]) g.add(mesh(cyl(0.05, 0.06, 0.07, 20), ink, x, 0.035, z));
  return g;
}

function buildPi() {
  const g = new THREE.Group(), b = new THREE.Group();
  const chip = mat('#1b1f2a', { roughness: 0.45 }), metal = mat('#d5d9e2', { metalness: 0.95, roughness: 0.28 }), gold = mat('#e8c15a', { metalness: 0.95, roughness: 0.25 }), hole = mat('#0a0c12', { roughness: 0.9 }), blue = mat('#2c6bff', { roughness: 0.5 });
  const board = canvasTexture(1024, 700, c => {
    c.fillStyle = '#15894a'; c.fillRect(0, 0, 1024, 700);
    c.strokeStyle = '#2bb368'; c.lineWidth = 4; c.lineJoin = 'round';
    for (let i = 0; i < 46; i++) { let x = Math.random() * 1024, y = Math.random() * 700; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 3; k++) { const d = 30 + Math.random() * 90, a = Math.floor(Math.random() * 8) * Math.PI / 4; x += Math.cos(a) * d; y += Math.sin(a) * d; c.lineTo(x, y); } c.stroke(); c.fillStyle = '#e8c15a'; c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); }
    c.fillStyle = '#e9fff2'; c.font = '700 26px sans-serif'; c.fillText('ONBOARD', 70, 610); c.strokeStyle = '#e9fff2'; c.lineWidth = 3; c.strokeRect(330, 260, 260, 250); c.strokeRect(640, 270, 210, 230);
  });
  const top = mesh(new THREE.PlaneGeometry(1.11, 0.74), coat('#ffffff', { map: board.tex, roughness: 0.5, clearcoat: 0.6 }), 0, 0.0305, 0); top.rotation.x = -Math.PI / 2; top.castShadow = false;
  b.add(mesh(box(1.15, 0.06, 0.78, 0.025), mat('#0f6b39', { roughness: 0.45 })), top);
  b.add(mesh(box(0.26, 0.05, 0.26, 0.012), metal, -0.12, 0.06, 0.02), mesh(box(0.2, 0.04, 0.24, 0.01), chip, 0.2, 0.05, 0.02), mesh(box(0.13, 0.035, 0.13, 0.008), chip, -0.4, 0.045, 0.16));
  for (const [i, z] of [-0.24, 0.02, 0.27].entries()) {
    b.add(mesh(box(0.24, 0.2, 0.21, 0.012), metal, 0.5, 0.13, z));
    if (i < 2) for (const y of [0.09, 0.17]) b.add(mesh(box(0.02, 0.055, 0.15, 0.004), hole, 0.615, y, z), mesh(box(0.024, 0.016, 0.12, 0.003), blue, 0.615, y, z));
    else b.add(mesh(box(0.02, 0.13, 0.15, 0.004), hole, 0.615, 0.13, z));
  }
  b.add(mesh(box(0.72, 0.07, 0.1, 0.01), chip, -0.12, 0.065, -0.32));
  for (let i = 0; i < 20; i++) for (const z of [-0.342, -0.298]) b.add(mesh(cyl(0.008, 0.008, 0.11, 6), gold, -0.454 + i * 0.035, 0.13, z, false));
  for (const x of [-0.42, -0.26]) b.add(mesh(box(0.1, 0.05, 0.09, 0.01), metal, x, 0.055, 0.37), mesh(box(0.075, 0.026, 0.02, 0.008), hole, x, 0.055, 0.41));
  for (let i = 0; i < 9; i++) b.add(mesh(box(0.04, 0.025, 0.02, 0.004), i % 3 ? mat('#c9b38a') : gold, -0.02 + (i % 5) * 0.055, 0.042, 0.23 + Math.floor(i / 5) * 0.05));
  for (const x of [-0.51, 0.3]) for (const z of [-0.33, 0.33]) b.add(mesh(new THREE.TorusGeometry(0.026, 0.008, 8, 24).rotateX(Math.PI / 2), gold, x, 0.032, z), rod(v3(x, 0, z), v3(x, -0.12, z), 0.018, gold));
  b.add(mesh(new THREE.SphereGeometry(0.018, 12, 10), lamp('#ff4b3e', 3), -0.52, 0.05, 0.22, false), mesh(new THREE.SphereGeometry(0.018, 12, 10), lamp('#6dffa8', 3), -0.52, 0.05, 0.14, false));
  b.position.y = 0.38; b.rotation.x = 0.35;
  g.add(b, mesh(box(0.9, 0.14, 0.5, 0.05), coat(WHITE), 0, 0.07, 0));
  return g;
}

function buildController() {
  const g = new THREE.Group(), b = new THREE.Group();
  const cream = coat(WHITE), ink = mat(INK, { roughness: 0.35 }), metal = mat('#c9ced8', { metalness: 0.95, roughness: 0.25 }), hole = mat('#0a0c12', { roughness: 0.9 });
  b.add(mesh(box(0.74, 0.24, 0.92, 0.06), ink), mesh(box(0.66, 0.05, 0.84, 0.02), coat(ORANGE), 0, 0.12, 0), mesh(box(0.76, 0.03, 0.94, 0.014), mat('#0b1020'), 0, 0.03, 0));
  const arrow = new THREE.Shape();
  arrow.moveTo(0, 0.24); arrow.lineTo(0.17, -0.12); arrow.lineTo(0, -0.03); arrow.lineTo(-0.17, -0.12);
  const a = mesh(new THREE.ExtrudeGeometry(arrow, { depth: 0.012, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }), cream, 0, 0.146, 0.05);
  a.rotation.x = -Math.PI / 2; a.rotation.z = Math.PI;
  b.add(a);
  for (const x of [-0.28, 0.28]) for (const z of [-0.37, 0.37]) b.add(mesh(cyl(0.024, 0.024, 0.016, 6), metal, x, 0.149, z));
  const wires = ['#ff5a4d', '#ffcf4a', '#f6f3ea', '#5aa2ff', '#35c46a'];
  for (let i = 0; i < 5; i++) {
    const x = -0.24 + i * 0.12;
    b.add(mesh(box(0.09, 0.1, 0.05, 0.012), cream, x, -0.01, 0.46), mesh(box(0.06, 0.055, 0.02, 0.006), hole, x, -0.01, 0.48));
    const c = new THREE.CatmullRomCurve3([v3(x, -0.01, -0.44), v3(x, 0.01, -0.56), v3(x * 0.8, -0.1, -0.68), v3(x * 0.5, -0.34, -0.66)]);
    b.add(mesh(new THREE.TubeGeometry(c, 24, 0.016, 8), mat(wires[i], { roughness: 0.4 })));
  }
  b.add(mesh(new THREE.SphereGeometry(0.03, 16, 12), lamp('#6dffa8', 2.6), 0.24, 0.152, 0.24, false));
  b.position.y = 0.42; b.rotation.x = 0.35;
  g.add(b, mesh(box(0.7, 0.16, 0.5, 0.05), cream, 0, 0.08, 0));
  return g;
}

const NODES = [
  { name: 'Phone app', build: () => buildPhone(), top: 1.62,
    say: 'This is the phone app, built with Expo and React Native. Every tap becomes a high-level order, like take off or go to this point.' },
  { name: 'Backend', build: (l: THREE.Mesh[]) => buildServer(l), top: 1.42,
    say: 'The backend is FastAPI with SQLite. It checks that I belong to you, validates the order, writes it down and passes it on. It never speaks MAVLink.' },
  { name: 'Onboard service', build: () => buildPi(), top: 0.85,
    say: 'I carry a Raspberry Pi. It opens the connection to the backend itself, so I can work from behind any network, and it translates orders into MAVLink.' },
  { name: 'ArduPilot', build: () => buildController(), top: 0.9,
    say: 'The flight controller runs ArduPilot. It keeps me stable hundreds of times per second. No network and no AI ever closes that loop.' },
];
/** Too small to be seen. A joint must not be flat, so it is not zero. */
const GONE = 1e-4;
const INTRO = 'Hi, I am the drone from Drone Manager, an app for flying ArduPilot drones from a phone. Pick a part below, send me an order, or fly me yourself.';

export function* droneWorld(): Steps<World> {
  const { scene, tone } = studio('#1b4fd1', AIRFIELD); yield; const place = yield* airfield(scene, tone);
  const drone = yield* buildDrone(); yield;
  scene.add(drone.drawn);

  // --- architecture, laid out on the floor ---------------------------------
  const arch = new THREE.Group(), devices = new THREE.Group();
  scene.add(arch);
  const leds: THREE.Mesh[] = [], dots: THREE.Mesh[] = [];
  const spots = [-3.3, -1.15, 1.15, 3.1].map(x => v3(x, 0, 1.3));
  const nodes: THREE.Group[] = [], solid: THREE.Box3[] = [];
  for (const [i, n] of NODES.entries()) { const g = n.build(leds); nodes.push(g); solid.push(new THREE.Box3().setFromObject(g)); g.position.copy(spots[i]); devices.add(g); yield; }
  const pad = ground(mesh(box(3.7, 0.03, 1.55, 0.014), mat('#2f62e4', { roughness: 0.6, bumpMap: grain(8, 4), bumpScale: 0.4 }), 2.13, 0.0, 1.3));
  pad.castShadow = false;
  arch.add(pad);
  const linkMat = [paint(WHITE), paint(WHITE), paint(WHITE)];
  const links = [0, 1, 2].map(i => {
    const a = spots[i].clone().add(v3([0.42, 0.62, 0.64][i], 0.07, 0)), b = spots[i + 1].clone().sub(v3([0.62, 0.64, 0.42][i], -0.07, 0));
    const mid = a.clone().lerp(b, 0.5).setY(i === 2 ? 0.07 : 0.4);
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const m = mesh(new THREE.TubeGeometry(curve, 24, i === 2 ? 0.035 : 0.022, 8), linkMat[i], 0, 0, 0, false);
    const own = Array.from({ length: 3 }, () => { const d = mesh(new THREE.SphereGeometry(i === 2 ? 0.05 : 0.038, 16, 12), lamp(LED, 2.6), 0, 0, 0, false); devices.add(d); dots.push(d); return d; });
    m.userData.flow = (t: number) => own.forEach((d, k) => { const u = (t * 0.45 + k / 3) % 1; curve.getPoint(u, d.position); d.scale.setScalar(m.visible ? Math.max(Math.sin(u * Math.PI), GONE) : GONE); });
    arch.add(m);
    return m;
  });
  arch.add(yield* rig(devices, [...nodes, ...leds, ...dots]));
  const packet = mesh(new THREE.IcosahedronGeometry(0.13, 1), lamp(ORANGE, 2.2));
  packet.visible = false;
  scene.add(packet);

  // --- state ----------------------------------------------------------------
  const HOME = v3(0, 2.75, -0.3);
  const pos = HOME.clone(), vel = v3(), goal = HOME.clone();
  let yaw = 0, spin = 0, online = true, busy = 0, jolt = 0, blink = 2, selected = -1;
  const glance = new THREE.Vector2(), aim = new THREE.Vector2();
  const held = new Map<string, number>();   // direction -> time of the last repeat, as in ADR-003
  const manual = v3();

  const bubble = el('p', 'bubble');
  bubble.setAttribute('aria-live', 'polite');
  pin('drone', bubble, () => drone.g.position.clone().add(v3(0, 0.75, 0)));
  voice.onCaption(t => { bubble.textContent = t; });

  const status = $('#link-status');
  const tags = NODES.map((n, i) => {
    const b = el('button', 'tag', n.name);
    b.type = 'button';
    b.addEventListener('click', () => pick(i));
    return pin('drone', b, () => spots[i].clone().add(v3(0, n.top, 0)));
  });

  function pick(i: number) {
    busy++;
    packet.visible = false;
    selected = i;
    tags.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    voice.say(NODES[i].say);
  }

  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const talk = async (text: string, job: number) => {
    voice.say(text);
    const t0 = performance.now();
    while (job === busy && voice.talking && performance.now() - t0 < 15000) await wait(60);
    if (job === busy) await wait(250);
  };
  async function travel(from: V3, to: V3, job: number, ms = 750) {
    packet.visible = true;
    const t0 = performance.now();
    for (let k = 0; k < 1 && job === busy;) {
      k = clamp((performance.now() - t0) / ms, 0, 1);
      packet.position.copy(from).lerp(to, k);
      packet.position.y += Math.sin(k * Math.PI) * 0.7;
      await wait(16);
    }
  }
  const top = (i: number) => spots[i].clone().setY(NODES[i].top + 0.12);

  async function takeoff() {
    const job = ++busy;
    if (!online) reconnect(false);
    goal.copy(HOME).setY(1.35);
    const light = (i: number) => { selected = i; tags.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i))); };
    const steps: [number, string][] = [
      [0, 'You tap take off. The app sends the order with its own id.'],
      [1, 'The backend checks the owner and the parameters, sets an expiry time and logs it.'],
      [2, 'My onboard service checks the expiry and my limits. A late order is never executed.'],
      [3, 'ArduPilot gets the MAVLink takeoff command and answers: accepted.'],
    ];
    for (const [i, text] of steps) {
      if (job !== busy) return;
      if (i) await travel(top(i - 1), top(i), job);
      if (job !== busy) return;
      light(i);
      await talk(text, job);
    }
    if (job !== busy) return;
    goal.copy(HOME).y += 0.55;
    voice.say('Climbing. The acknowledgement travels back to your phone, so you always know what happened.');
    for (const i of [3, 2, 1]) await travel(top(i), top(i - 1), job, 650);
    if (job !== busy) return;
    packet.visible = false;
    light(-1);
    await wait(2600);
    if (job === busy) goal.copy(HOME);
  }

  const cutBtn = $<HTMLButtonElement>('#cut');
  function reconnect(speak = true) {
    online = true;
    cutBtn.textContent = 'Cut the network';
    status.textContent = 'Connected';
    if (speak) voice.say('Connection restored. I open it from my side, so nobody has to find me first.');
  }
  async function cut() {
    const job = ++busy;
    packet.visible = false;
    if (!online) return reconnect();
    online = false;
    held.clear();
    cutBtn.textContent = 'Restore the network';
    jolt = 1;
    // Same thresholds as the design (5 s hold, 30 s return), played six times faster.
    goal.copy(pos);
    voice.say('I lost the backend. My safety does not depend on the network, so I hold my position.');
    for (let s = 0; s <= 30; s++) {
      if (job !== busy || online) return;
      status.textContent = s < 5 ? `Lost for ${s} s` : s < 30 ? `Lost for ${s} s, holding position` : 'Returning to launch';
      await wait(1000 / 6);
    }
    if (job !== busy || online) return;
    voice.say('Thirty seconds without contact. I fly back to where I took off, on my own.');
    goal.set(0, 1.0, -0.3);
  }

  $('#takeoff').addEventListener('click', takeoff);
  cutBtn.addEventListener('click', cut);
  const voiceBtn = $('#voice');
  voiceBtn.addEventListener('click', () => {
    voice.set(!voice.on);
    voiceBtn.setAttribute('aria-pressed', String(voice.on));
    voiceBtn.textContent = voice.on ? 'Mute the drone' : 'Hear the drone';
    if (voice.on) voice.say(selected >= 0 ? NODES[selected].say : INTRO);
  });
  if (!voice.supported) voiceBtn.hidden = true;

  // --- manual control: a held key repeats every 200 ms; 500 ms of silence stops the drone ------
  const DIR: Record<string, V3> = {
    left: v3(-1, 0, 0), right: v3(1, 0, 0), forward: v3(0, 0, -1), back: v3(0, 0, 1), up: v3(0, 0.7, 0), down: v3(0, -0.7, 0),
  };
  const KEYS: Record<string, string> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'forward', ArrowDown: 'back', a: 'left', d: 'right', w: 'forward', s: 'back', e: 'up', q: 'down' };
  const pressed = new Set<string>();
  let warned = false;
  const press = (d: string) => {
    pressed.add(d);
    if (online) { if (held.size === 0) { busy++; packet.visible = false; } held.set(d, performance.now()); }
    else if (!warned) { warned = true; voice.say('I cannot hear you, the network is down. Restore it to fly me again.'); setTimeout(() => { warned = false; }, 6000); }
  };
  const release = (d: string) => { pressed.delete(d); held.delete(d); };
  setInterval(() => { if (online) for (const d of pressed) held.set(d, performance.now()); }, 200);
  let active = false;
  addEventListener('keydown', e => {
    const d = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!active || !d || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    if (!e.repeat) press(d);
  });
  addEventListener('keyup', e => { const d = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (d) release(d); });
  addEventListener('blur', () => { pressed.clear(); held.clear(); });
  for (const b of $$('#pad button')) {
    const d = b.dataset.dir!;
    b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); press(d); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => release(d));
    b.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); press(d); } });
    b.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') release(d); });
    b.addEventListener('blur', () => release(d));
    b.addEventListener('contextmenu', e => e.preventDefault());
  }

  const local = new THREE.Ray(), into = (ray: THREE.Ray, o: THREE.Object3D) => local.copy(ray).applyMatrix4(o.matrixWorld.clone().invert());
  /** Which device the pointer is on: the nearest one. */
  const hitNode = ({ ray }: THREE.Raycaster) => {
    let best = -1, near = 1e9;
    if (arch.visible) nodes.forEach((n, i) => { const p = into(ray, n).intersectBox(solid[i], v3()); if (p) { const d = n.localToWorld(p).distanceTo(ray.origin); if (d < near) { near = d; best = i; } } });
    return best;
  };
  /** The body with its legs, and the plane of the propellers. */
  const near = [new THREE.Box3(v3(-0.66, -0.72, -0.74), v3(0.66, 0.5, 0.82)), new THREE.Box3(v3(-1.72, 0, -1.62), v3(1.72, 0.46, 1.62))];
  const hitDrone = ({ ray }: THREE.Raycaster) => { into(ray, drone.g); return near.some(b => local.intersectsBox(b)); };

  return {
    id: 'drone', calm: true, scene,
    home: { target: v3(0, 2.6, 0), az: 0.42, el: 0.09, hw: 1.5, hh: 2.3, clear: 3, sharp: 5 },
    view: () => ({ target: v3(0, 1.75, 0.5), az: 0.12, el: 0.125, hw: 4.15, hh: 2.75, clear: 6, sharp: 6 }),
    enter() {
      active = true; selected = -1;
      tags.forEach(b => b.setAttribute('aria-pressed', 'false'));
      voice.say(INTRO);
    },
    leave() {
      active = false; busy++; pressed.clear(); held.clear(); packet.visible = false;
      voice.hush(); goal.copy(HOME);
      if (!online) reconnect(false);
    },
    hot: ray => hitNode(ray) >= 0 || hitDrone(ray),
    click(ray) {
      const i = hitNode(ray);
      if (hitDrone(ray)) { jolt = 1; voice.say(selected >= 0 ? NODES[selected].say : INTRO); }
      else if (i >= 0) pick(i);
    },
    update({ t, dt, focus, pointer, open }: Frame) {
      place.update(t);
      // manual flight
      const now = performance.now();
      manual.set(0, 0, 0);
      for (const [d, at] of held) now - at < 500 ? manual.add(DIR[d]) : held.delete(d);
      if (manual.lengthSq() > 0) {
        goal.copy(pos).addScaledVector(manual, 0.9);
        goal.set(clamp(goal.x, -3.6, 3.6), clamp(goal.y, 1.95, 4.1), clamp(goal.z, -3, 0.4));
      }
      const acc = goal.clone().sub(pos).multiplyScalar(7).addScaledVector(vel, -4.6);
      vel.addScaledVector(acc, dt); pos.addScaledVector(vel, dt);

      const idle = reduced ? 0 : 1;
      jolt *= Math.exp(-3 * dt);
      const g = drone.g;
      g.position.copy(pos);
      g.position.y += idle * (Math.sin(t * 1.6) * 0.06 + Math.sin(t * 2.7) * 0.02);
      g.rotation.x = lerp(g.rotation.x, clamp(vel.z * 0.22, -0.4, 0.4) - (open ? 0 : pointer.y * 0.12), damp(8, dt));
      g.rotation.z = lerp(g.rotation.z, clamp(-vel.x * 0.22, -0.4, 0.4) + Math.sin(t * 34) * 0.12 * jolt, damp(12, dt));
      yaw = lerp(yaw, pointer.x * 0.5, damp(4, dt));
      g.rotation.y = yaw + idle * Math.sin(t * 0.7) * 0.05;
      spin += dt * (reduced ? 6 : 30);
      for (const r of drone.rotors) r.rotation.y = spin * r.userData.dir;

      // face: the mouth follows the voice, the eyes blink and look where the drone is going
      const lvl = voice.level(t), { led, wide, gaze, bars } = drone.leds;
      bars.value.forEach((h, i) => { bars.value[i] = lerp(h, 0.16 + lvl * (1 - Math.abs(i - 3) * 0.2) * (0.8 + 0.6 * Math.sin(t * 19 + i * 1.7)), damp(24, dt)); });
      blink -= dt;
      if (blink < 0) { blink = 2.2 + Math.random() * 3; if (!reduced) glance.set(Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.035); }
      wide.value = lerp(wide.value, blink < 0.12 ? 0.1 : 1, damp(45, dt));
      gaze.value.lerp(aim.set(clamp(pointer.x * 0.022 + vel.x * 0.025 + glance.x, -0.035, 0.035), clamp(pointer.y * 0.015 + vel.y * 0.02 + glance.y, -0.025, 0.025)), damp(14, dt));
      led.value.set(online ? LED : '#ff5a45').multiplyScalar(2.4);

      // architecture grows out of the floor as the set opens
      const s = clamp((focus - 0.35) / 0.65, 0, 1);
      arch.visible = s > 0.01;
      nodes.forEach((n, i) => {
        const k = clamp(s * 1.6 - i * 0.15, 0.001, 1);
        n.scale.setScalar((1 - (1 - k) ** 3) * (i === selected ? 1.08 : 1));
        n.rotation.y = lerp(n.rotation.y, i === selected ? Math.sin(t * 1.4) * 0.25 * idle : 0, damp(5, dt));
      });
      pad.scale.set(Math.max(s, 0.001), 1, 1);
      links.forEach((l, i) => { l.visible = s > 0.85 && (online || i !== 1); l.userData.flow(reduced ? 0.5 : t); });
      leds.forEach((l, i) => l.scale.setScalar((online ? Math.sin(t * (3 + i) + i * 2) > -0.4 : i % 2 === 0 && Math.sin(t * 8) > 0) ? 1 : GONE));
      packet.rotation.y = t * 3;
    },
  };
}
