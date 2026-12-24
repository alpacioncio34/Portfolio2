import * as THREE from 'three';
import { still, type Steps, v3 } from './kit';
import { merge, moved, project } from './shapes';
import { dress } from './surfaces';

/*
 * Models with moving parts, drawn as one mesh per material. Every corner remembers the joint it moves with, and nothing
 * bends, so one joint is enough. Materials that differ only in colour and gloss become one as well. The graphics card
 * then gets about ten orders for a model of two hundred parts.
 */
const chunk = THREE.ShaderChunk;
chunk.skinbase_vertex = '#ifdef USE_SKINNING\n mat4 joint = getBoneMatrix( skinIndex.x );\n#endif';
chunk.skinnormal_vertex = '#ifdef USE_SKINNING\n objectNormal = transpose( inverse( mat3( joint ) ) ) * objectNormal;\n#endif';
chunk.skinning_vertex = '#ifdef USE_SKINNING\n transformed = ( joint * vec4( transformed, 1. ) ).xyz;\n#endif';
// roughness, metalness and the roughness of the clear coat, for every corner
chunk.color_pars_vertex += '\n#ifdef FINISH\n attribute vec3 finish; varying vec3 vFinish;\n#endif';
chunk.color_vertex += '\n#ifdef FINISH\n vFinish = finish;\n#endif';
chunk.color_pars_fragment += '\n#ifdef FINISH\n varying vec3 vFinish;\n#endif';
chunk.roughnessmap_fragment = chunk.roughnessmap_fragment.replace('float roughnessFactor = roughness;', 'float roughnessFactor = roughness;\n#ifdef FINISH\n roughnessFactor = vFinish.x;\n#endif');
chunk.metalnessmap_fragment = chunk.metalnessmap_fragment.replace('float metalnessFactor = metalness;', 'float metalnessFactor = metalness;\n#ifdef FINISH\n metalnessFactor = vFinish.y;\n#endif');
chunk.lights_physical_fragment = chunk.lights_physical_fragment.replace('material.clearcoatRoughness = clearcoatRoughness;', 'material.clearcoatRoughness = clearcoatRoughness;\n #ifdef FINISH\n  material.clearcoatRoughness = vFinish.z;\n #endif');

type Paint = THREE.MeshPhysicalMaterial;
/** This material changes while the page runs, so it stays by itself. */
export const live = <T extends THREE.Material>(m: T) => { m.userData.live = true; return m; };
/** Materials with the same name here can be one. */
function kin(m: THREE.Material) {
  const p = m as Paint;
  if (m.userData.live || m.transparent || p.map || p.normalMap || p.bumpMap || p.roughnessMap || p.sheen || p.iridescence) return m.uuid;
  return m instanceof THREE.MeshBasicMaterial ? `lamp ${m.side}` : [m.type, m.side, p.clearcoat, m.userData.surface, m.userData.relief].join();
}

/** three.js would work out the joints again for every pass. Once per picture is enough. */
class Joints extends THREE.Skeleton { override update() {} now() { super.update(); } }

/** What is drawn of a model. It goes straight into the scene and stays where it is. The model itself is not in the scene; it is moved and turned as usual. */
export class Rig extends THREE.Group {
  around = new THREE.Sphere();
  constructor(private root: THREE.Object3D, private joints: Joints, private rest: THREE.Sphere) { super(); still(this); }
  /** Bring what is drawn to where the joints are now. */
  override updateMatrixWorld(force?: boolean) {
    if (this.visible) { this.root.updateMatrixWorld(true); this.joints.now(); this.around.copy(this.rest).applyMatrix4(this.root.matrixWorld); }
    super.updateMatrixWorld(force);
  }
}

/** Make a rig of a model. `moving`: the parts that will be moved by themselves. Models that are given the same `paints` share those too. */
export function* rig(root: THREE.Object3D, moving: THREE.Object3D[], paints = new Map<string, THREE.Material>()): Steps<Rig> {
  const joints = [root, ...moving], sets = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; shadow: boolean }>(), parts: [THREE.Mesh, number][] = [], all = new THREE.Box3();
  const walk = (o: THREE.Object3D, at: number) => { const own = joints.indexOf(o); if (own >= 0) at = own; if (o instanceof THREE.Mesh) parts.push([o, at]); for (const c of o.children) walk(c, at); };
  root.updateMatrixWorld(true); walk(root, 0);
  const home = root.matrixWorld.clone().invert(), alone = new Map<string, Set<THREE.Material>>();
  for (const [o] of parts) { const k = kin(o.material as THREE.Material); if (!alone.has(k)) alone.set(k, new Set()); alone.get(k)!.add(o.material as THREE.Material); }
  for (const [i, [o, at]] of parts.entries()) {
    const own = o.material as Paint, key = kin(own), one = key === own.uuid, lit = !(own instanceof THREE.MeshBasicMaterial);
    let m: THREE.Material = own;
    if (!one) {
      m = paints.get(key) ?? own.clone();
      if (!paints.has(key)) { paints.set(key, m); const p = m as Paint; p.color.set(1, 1, 1); p.vertexColors = true; if (lit) p.defines = { ...p.defines, FINISH: '' }; }
    }
    dress(m);
    const geo = moved(m.userData.dressed && !o.geometry.userData.metres ? project(o.geometry, o.getWorldScale(v3())) : o.geometry, joints[at].matrixWorld.clone().invert().multiply(o.matrixWorld)), n = geo.attributes.position.count;
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Float32Array(n).fill(at), 1));
    if (!one) {
      const color = new Float32Array(n * 3), finish = new Float32Array(n * 3), wear = m.userData.dressed ? 1.3 : 1, coat = m.defines?.SURFACE_COAT ? 1.4 : 1;   // the same corrections as in dress()
      for (let k = 0; k < n * 3; k += 3) { own.color.toArray(color, k); if (lit) { finish[k] = Math.min(1, own.roughness * wear); finish[k + 1] = own.metalness; finish[k + 2] = (own.clearcoatRoughness ?? 0) * coat; } }
      geo.setAttribute('color', new THREE.BufferAttribute(color, 3)); if (lit) geo.setAttribute('finish', new THREE.BufferAttribute(finish, 3));
    }
    o.geometry.computeBoundingBox(); all.union(o.geometry.boundingBox!.clone().applyMatrix4(home.clone().multiply(o.matrixWorld)));
    if (!sets.has(m)) sets.set(m, { geos: [], shadow: false });
    const set = sets.get(m)!; set.geos.push(geo); set.shadow ||= o.castShadow;
    if (i % 12 === 11) yield;
  }
  const rest = all.getBoundingSphere(new THREE.Sphere()); rest.radius *= 1.15;   // arms can reach further
  const bones = new Joints(joints as THREE.Bone[], joints.map(() => new THREE.Matrix4())), drawn = new Rig(root, bones, rest);
  for (const [m, { geos, shadow }] of sets) {
    const o = new THREE.SkinnedMesh(merge(geos), m); o.bindMode = THREE.DetachedBindMode; o.bind(bones, new THREE.Matrix4()); o.boundingSphere = drawn.around;
    o.castShadow = shadow; o.receiveShadow = true; drawn.add(still(o)); yield;
  }
  for (const [o] of parts) if (!joints.includes(o)) o.removeFromParent();   // only the joints are still needed
  return drawn;
}
