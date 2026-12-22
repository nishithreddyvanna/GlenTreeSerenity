import * as THREE from 'three';
import type { HalfPlane } from '../../../types/serenity';
import { sharedUniforms } from '../../materials/archMaterials';
import { acquireInteriorAtlas, releaseInteriorAtlas, INTERIOR_ATLAS_GRID, INTERIOR_TILE_PARAMS } from './interiorAtlas';

/**
 * The interior's single PBR material. On top of MeshStandardMaterial (scene sun, sky fill and
 * environment reflections) it adds:
 *  - the interior atlas (per-vertex `aTile`, metre UVs), with per-tile roughness / metalness;
 *  - `aLight`: warm (≈3000 K) artificial light baked per vertex from each room's downlights,
 *    coves, pendants and lamps (see kit/bake.ts), added as indirect diffuse — light pools on
 *    floors and walls at zero runtime cost, and no light leaks through walls;
 *  - `aGlow`: emissive lamp shades, LED coves and downlight lenses.
 * Artificial light is brighter at dusk / night (sharedUniforms.uLights).
 */

const tileParams = INTERIOR_TILE_PARAMS.map(([u, v, r, m]) => new THREE.Vector4(u, v, r, m));
/** ≈3300 K */
const WARM = new THREE.Color('#FFE2C2');

function createInteriorMaterial(atlas: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, vertexColors: true, envMapIntensity: 0.55 });
  m.name = 'serenity-interior';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uAtlas = { value: atlas };
    shader.uniforms.uTileParams = { value: tileParams };
    shader.uniforms.uLights = sharedUniforms.uLights;
    shader.uniforms.uWarm = { value: WARM };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aTile;
attribute float aGlow;
attribute float aLight;
varying float vTile;
varying float vGlow;
varying float vLight;
varying vec2 vAtlasUv;`,
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile = aTile;\nvGlow = aGlow;\nvLight = aLight;\nvAtlasUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uAtlas;
uniform vec4 uTileParams[16];
uniform float uLights;
uniform vec3 uWarm;
varying float vTile;
varying float vGlow;
varying float vLight;
varying vec2 vAtlasUv;`,
      )
      .replace(
        '#include <map_fragment>',
        `int tileIdx = int(vTile + 0.5);
vec4 tp = uTileParams[tileIdx];
vec2 suv = vAtlasUv / tp.xy;
vec2 cell = vec2(mod(float(tileIdx), ${INTERIOR_ATLAS_GRID}.0), floor(float(tileIdx) / ${INTERIOR_ATLAS_GRID}.0));
const float PADW = 0.02;
vec2 inner = fract(suv);
vec2 auv = (cell + PADW + inner * (1.0 - 2.0 * PADW)) / ${INTERIOR_ATLAS_GRID}.0;
vec2 gx = dFdx(suv) * (1.0 - 2.0 * PADW) / ${INTERIOR_ATLAS_GRID}.0;
vec2 gy = dFdy(suv) * (1.0 - 2.0 * PADW) / ${INTERIOR_ATLAS_GRID}.0;
diffuseColor *= textureGrad(uAtlas, auv, gx, gy);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * tp.z;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * tp.w;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * vGlow * (0.8 + 0.7 * uLights);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `// indoors, sky / ground hemisphere and environment arrive as neutral bounce light (no brown
// "ground" tint on ceilings, no blue sky tint on floors)
{
  float bounce = dot(irradiance + iblIrradiance, vec3(0.2126, 0.7152, 0.0722));
  irradiance = vec3(bounce) * vec3(1.0, 0.975, 0.94) * 0.9;
  iblIrradiance = vec3(0.0);
}
#include <lights_fragment_end>
float artificial = 0.7 + 0.6 * uLights;
reflectedLight.indirectDiffuse += material.diffuseColor * uWarm * vLight * artificial;
reflectedLight.indirectSpecular += material.specularColor * uWarm * vLight * artificial * 0.12;`,
      );
  };
  m.customProgramCacheKey = () => 'serenity-interior-v2';
  return m;
}

/** Glass: shower partitions, cabinet glass, glass guards. */
function createGlassMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#DDEBEE'),
    roughness: 0.05,
    metalness: 0.1,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: 1.2,
  });
  m.name = 'serenity-interior-glass';
  return m;
}

export interface InteriorMaterials {
  surface: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
}

let ref: { mats: InteriorMaterials; users: number } | null = null;

/** Ref-counted shared interior materials; pair with releaseInteriorMaterials. */
export function acquireInteriorMaterials(): InteriorMaterials {
  if (ref) {
    ref.users += 1;
    return ref.mats;
  }
  ref = { mats: { surface: createInteriorMaterial(acquireInteriorAtlas()), glass: createGlassMaterial() }, users: 1 };
  return ref.mats;
}

export function releaseInteriorMaterials() {
  if (!ref) return;
  ref.users -= 1;
  if (ref.users <= 0) {
    ref.mats.surface.dispose();
    ref.mats.glass.dispose();
    releaseInteriorAtlas();
    ref = null;
  }
}

/** Interior materials clipped to world half-planes, for a plot the compound wall cuts. */
export function createClippedInteriorMaterials(planes: HalfPlane[]): { mats: InteriorMaterials; dispose: () => void } {
  const mats: InteriorMaterials = { surface: createInteriorMaterial(acquireInteriorAtlas()), glass: createGlassMaterial() };
  const clip = planes.map((h) => new THREE.Plane(new THREE.Vector3(h.nx, 0, h.nz), h.c));
  for (const m of Object.values(mats)) m.clippingPlanes = clip;
  return {
    mats,
    dispose: () => {
      for (const m of Object.values(mats)) m.dispose();
      releaseInteriorAtlas();
    },
  };
}
