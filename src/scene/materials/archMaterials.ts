import * as THREE from 'three';
import { acquireArchAtlas, releaseArchAtlas, TILE_PARAMS, ATLAS_GRID } from '../arch/atlas';
import type { HalfPlane } from '../../types/serenity';

/**
 * Uniforms shared by every custom material in the scene. EnvironmentRig updates them once per
 * frame (uLights from SunState.lightsFactor, uTime from the clock).
 */
export const sharedUniforms = {
  uLights: { value: 0 },
  uTime: { value: 0 },
};

const tileParams = TILE_PARAMS.map(([u, v, r, m]) => new THREE.Vector4(u, v, r, m));

/** Atlas-sampling MeshStandardMaterial (see atlas.ts). Geometry needs `uv` (meters) + `aTile`. */
function createArchMaterial(atlas: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, vertexColors: true, envMapIntensity: 0.85 });
  m.name = 'serenity-arch';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uAtlas = { value: atlas };
    shader.uniforms.uTileParams = { value: tileParams };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTile;\nvarying float vTile;\nvarying vec2 vAtlasUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile = aTile;\nvAtlasUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uAtlas;
uniform vec4 uTileParams[16];
varying float vTile;
varying vec2 vAtlasUv;`,
      )
      .replace(
        '#include <map_fragment>',
        `int tileIdx = int(vTile + 0.5);
vec4 tp = uTileParams[tileIdx];
vec2 suv = vAtlasUv / tp.xy;
vec2 cell = vec2(mod(float(tileIdx), ${ATLAS_GRID}.0), floor(float(tileIdx) / ${ATLAS_GRID}.0));
const float PADW = 0.025;
vec2 inner = fract(suv);
vec2 auv = (cell + PADW + inner * (1.0 - 2.0 * PADW)) / ${ATLAS_GRID}.0;
vec2 gx = dFdx(suv) * (1.0 - 2.0 * PADW) / ${ATLAS_GRID}.0;
vec2 gy = dFdy(suv) * (1.0 - 2.0 * PADW) / ${ATLAS_GRID}.0;
vec4 atlasTexel = textureGrad(uAtlas, auv, gx, gy);
diffuseColor *= atlasTexel;`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * tp.z;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * tp.w;');
  };
  m.customProgramCacheKey = () => 'serenity-arch-v1';
  return m;
}

/**
 * Reflective glass that glows warm from inside at dusk. Geometry needs `aGlow`
 * (0 = never lit, 1 = window, 3–6 = cove / soffit / lamp strips).
 */
function createLitMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.06,
    metalness: 0.35,
    envMapIntensity: 2.2,
    emissive: new THREE.Color('#FFB466'),
    emissiveIntensity: 1,
  });
  m.name = 'serenity-lit';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uLights = sharedUniforms.uLights;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;\nvarying float vDim;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vGlow = aGlow;
#ifdef USE_INSTANCING_COLOR
vDim = instanceColor.g * instanceColor.g;
#else
vDim = 1.0;
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLights;\nvarying float vGlow;\nvarying float vDim;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vGlow * uLights * vDim;');
  };
  m.customProgramCacheKey = () => 'serenity-lit-v1';
  return m;
}

/** Frameless toughened-glass railings / balustrades. */
function createRailMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#CFE4EE'),
    roughness: 0.04,
    metalness: 0.2,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: 1.6,
  });
  m.name = 'serenity-rail-glass';
  return m;
}

export interface ArchMaterials {
  arch: THREE.MeshStandardMaterial;
  lit: THREE.MeshStandardMaterial;
  rail: THREE.MeshStandardMaterial;
}

let ref: { mats: ArchMaterials; users: number } | null = null;

/** Ref-counted shared material set. Pair every acquire with a release on unmount. */
export function acquireArchMaterials(): ArchMaterials {
  if (ref) {
    ref.users += 1;
    return ref.mats;
  }
  const atlas = acquireArchAtlas();
  ref = { mats: { arch: createArchMaterial(atlas), lit: createLitMaterial(), rail: createRailMaterial() }, users: 1 };
  return ref.mats;
}

export function releaseArchMaterials() {
  if (!ref) return;
  ref.users -= 1;
  if (ref.users <= 0) {
    ref.mats.arch.dispose();
    ref.mats.lit.dispose();
    ref.mats.rail.dispose();
    releaseArchAtlas();
    ref = null;
  }
}

/**
 * A separate material set clipped to world half-planes (keeps nx·x + nz·z + c ≥ 0): draws a villa the
 * compound wall cuts, so its lawn and hedges stop at the wall. Needs renderer.localClippingEnabled.
 * Call the returned dispose() on unmount.
 */
export function createClippedArchMaterials(planes: HalfPlane[]): { mats: ArchMaterials; dispose: () => void } {
  const atlas = acquireArchAtlas();
  const mats: ArchMaterials = { arch: createArchMaterial(atlas), lit: createLitMaterial(), rail: createRailMaterial() };
  const clip = planes.map((h) => new THREE.Plane(new THREE.Vector3(h.nx, 0, h.nz), h.c));
  for (const m of Object.values(mats)) {
    m.clippingPlanes = clip;
    m.clipShadows = true;
  }
  return {
    mats,
    dispose: () => {
      for (const m of Object.values(mats)) m.dispose();
      releaseArchAtlas();
    },
  };
}

/** Raycast no-op so visual meshes never intercept pointer events (Agent 3 uses proxies). */
export const noRaycast: THREE.Object3D['raycast'] = () => {};
