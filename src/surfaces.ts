import * as THREE from 'three';
import { cook, type Dish, N, RECIPES, type SurfaceName } from './recipes';
export type { SurfaceName } from './recipes';

// A material with a surface reads one picture once: slope, roughness and wear. The standard way takes three to five.
const chunk = THREE.ShaderChunk;
chunk.map_fragment += `
#ifdef SURFACE
  vec4 surface = texture2D( normalMap, vNormalMapUv );
  diffuseColor.rgb *= surface.a;
#endif`;
chunk.roughnessmap_fragment += `
#ifdef SURFACE
  roughnessFactor *= surface.b;
#endif`;
chunk.normal_fragment_maps = chunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', `
  #ifdef SURFACE
    vec3 mapN = vec3( surface.xy * 2. - 1., 0. ); mapN.z = sqrt( max( 1. - dot( mapN.xy, mapN.xy ), 0. ) );
  #else
    vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
  #endif`);
chunk.clearcoat_normal_fragment_maps += `
#if defined( USE_CLEARCOAT ) && defined( SURFACE_COAT )
  clearcoatNormal = normalize( tbn * vec3( ( surface.xy * 2. - 1. ) * SURFACE_COAT, 1. ) );
#endif`;
chunk.lights_physical_fragment = chunk.lights_physical_fragment.replace('#ifdef USE_CLEARCOAT_ROUGHNESSMAP', `#ifdef SURFACE_COAT
    material.clearcoatRoughness *= surface.b;
  #endif
  #ifdef USE_CLEARCOAT_ROUGHNESSMAP`);

// ---------------------------------------------------------------- the textures, filled in as they get ready
const textures = new Map<Dish, { map: THREE.DataTexture; ready: Promise<void>; done: () => void }>(), queue: Dish[] = [];
function dish(name: Dish) {
  let t = textures.get(name);
  if (!t) {
    const map = new THREE.DataTexture(null, N, N), tile = name === 'sheet' ? 1 : RECIPES[name].tile; let done = () => {};
    map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(1 / tile, 1 / tile); map.anisotropy = name === 'sheet' ? 8 : 4;
    map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true;
    textures.set(name, t = { map, ready: new Promise<void>(go => { done = go; }), done: () => done() }); queue.push(name);
  }
  return t;
}
const serve = (name: Dish, data: Uint8Array<ArrayBuffer>) => { const t = dish(name); t.map.image = { data, width: N, height: N }; t.map.needsUpdate = true; t.done(); };

/** Compute surfaces, the first ones first. Workers do it, next to the page; without them the page does it itself, bit by bit. */
export function prepareSurfaces(first: Dish[] = []) {
  for (const name of [...first, 'sheet', ...Object.keys(RECIPES)] as Dish[]) dish(name);
  const here = () => { const name = queue.shift(); if (name) { serve(name, cook(name)); setTimeout(here); } };
  for (let i = Math.min(Math.max((navigator.hardwareConcurrency || 4) - 2, 1), 4); i > 0; i--) {
    let busy: Dish | undefined;
    try {
      const w = new Worker(new URL('./recipes.worker.ts', import.meta.url), { type: 'module' }), next = () => { busy = queue.shift(); if (busy) w.postMessage(busy); else w.terminate(); };
      w.onmessage = ({ data }: MessageEvent<{ name: Dish; data: Uint8Array<ArrayBuffer> }>) => { serve(data.name, data.data); next(); };
      w.onerror = () => { w.terminate(); if (busy) queue.unshift(busy); busy = undefined; here(); };
      next();
    } catch { here(); return; }
  }
}
/** All textures, as soon as they are finished. */
export async function surfaceMaps() {
  const all = [...textures.values()], late = setTimeout(() => textures.forEach((t, name) => { if (!t.map.image.data) serve(name, cook(name)); }), 8000);   // a worker that never answers must not keep the page waiting
  await Promise.all(all.map(t => t.ready)); clearTimeout(late); return all.map(t => t.map);
}

/** Slope in red and green, roughness in blue, wear in alpha. */
export const surface = (name: SurfaceName) => dish(name).map;
/** For the shaders that paint the ground: clouds, fine grain, scratches and the gaps between cells. */
export const sheet = () => dish('sheet').map;

/** Give a material its surface. Leaves alone anything that already has its own picture on it. */
export function dress(m: THREE.Material) {
  const name = m.userData.surface as SurfaceName | undefined;
  if (!name || m.userData.dressed || !(m instanceof THREE.MeshStandardMaterial)) return;
  m.userData.dressed = true;
  const { strength, coat } = RECIPES[name];
  m.normalMap = surface(name); m.normalScale.setScalar(strength * (m.userData.relief ?? 1)); m.roughness = Math.min(1, m.roughness * 1.3);
  m.defines = { ...m.defines, SURFACE: '' };
  if (coat && m instanceof THREE.MeshPhysicalMaterial && m.clearcoat) { m.defines.SURFACE_COAT = coat.toFixed(3); m.clearcoatRoughness *= 1.4; }
  m.needsUpdate = true;
}
