import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useData } from '../lib/data';
import type { SerenityData, Vec2 } from '../types/serenity';
import { GeoBuilder } from './arch/GeoBuilder';
import { CLUB_SERENE, FEATURE_WALL, computeParkLayout } from './arch/layout';
import { makeWaterNormalTexture } from './arch/textures';
import { noRaycast, sharedUniforms } from './materials/archMaterials';

const MAPN = 'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;';

/** One animated water material (two scrolling normal layers + env reflections) shared by every water body. */
function createWaterMaterial(normal: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.08,
    metalness: 0.05,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.2, 0.2),
    envMapIntensity: 1.25,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  m.name = 'serenity-water';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <normal_fragment_maps>',
        THREE.ShaderChunk.normal_fragment_maps.replace(
          MAPN,
          `vec3 wn1 = texture2D( normalMap, vNormalMapUv * 1.0 + vec2( uTime * 0.018, uTime * 0.011 ) ).xyz * 2.0 - 1.0;
	vec3 wn2 = texture2D( normalMap, vNormalMapUv * 0.37 + vec2( -uTime * 0.010, uTime * 0.017 ) ).xyz * 2.0 - 1.0;
	vec3 mapN = normalize( vec3( wn1.xy + wn2.xy, wn1.z * wn2.z ) );`,
        ),
      );
  };
  m.customProgramCacheKey = () => 'serenity-water-v1';
  return m;
}

const FALL_VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FALL_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
uniform float uLights;
varying vec2 vUv;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  float flow = vUv.y * 5.0 + uTime * 1.7;
  float s1 = vnoise(vec2(vUv.x * 34.0, flow));
  float s2 = vnoise(vec2(vUv.x * 85.0, flow * 2.4 + 3.1));
  float streak = s1 * 0.6 + s2 * 0.4;
  vec3 col = mix(vec3(0.62, 0.72, 0.76), vec3(0.97, 0.99, 1.0), streak);
  col += vec3(1.0, 0.66, 0.32) * uLights * (0.7 + 2.2 * streak);
  float foam = smoothstep(0.14, 0.0, vUv.y);
  float alpha = mix(0.42 + 0.4 * streak, 0.92, foam);
  alpha *= smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.95, vUv.x);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

function ellipse(center: Vec2, r: Vec2, rot: number, segs: number): Vec2[] {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const out: Vec2[] = [];
  for (let i = 0; i < segs; i++) {
    const t = (i / segs) * Math.PI * 2;
    // gentle irregularity so the pond doesn't read as a perfect ellipse
    const k = 1 + 0.06 * Math.sin(t * 3 + 0.7) + 0.035 * Math.sin(t * 7 + 1.9);
    const x = Math.cos(t) * r[0] * k;
    const z = Math.sin(t) * r[1] * k;
    out.push([center[0] + x * c + z * s, center[1] - x * s + z * c]);
  }
  return out;
}

function buildWater(data: SerenityData) {
  const w = new GeoBuilder();
  const club = data.clubhouses.find((c) => c.id === 'club-serene');
  if (club) {
    const p = CLUB_SERENE.pool;
    w.frame(club.positionXZ[0], 0, club.positionXZ[1], club.rotationY, () =>
      w.flatQuad(
        [
          [p.x0, p.z0],
          [p.x1, p.z0],
          [p.x1, p.z1],
          [p.x0, p.z1],
        ],
        CLUB_SERENE.waterY,
        { color: '#3FB4C4' },
      ),
    );
  }
  const e = data.site.entrance;
  const fp = FEATURE_WALL.pool;
  w.frame(e.featureWallXZ[0], 0, e.featureWallXZ[1], e.featureWallRotationY, () =>
    w.flatQuad(
      [
        [fp.x0, fp.z0],
        [fp.x1, fp.z0],
        [fp.x1, fp.z1],
        [fp.x0, fp.z1],
      ],
      FEATURE_WALL.waterY,
      { color: '#1E3036' },
    ),
  );
  const layout = computeParkLayout(data);
  if (layout.sahavasWater) {
    const c = layout.sahavasWater;
    w.polygon(ellipse(c.center, [c.radius, c.radius * 0.75], 0.3, 28), 0.26, { color: '#2E8C98' });
  }
  // (no lake: it is not part of the project — the real one shows on the satellite map)
  const water = w.toGeometry({ color: true });

  // waterfall sheet (uv 0..1) in the feature wall frame
  const f = FEATURE_WALL.fall;
  const fall = new THREE.PlaneGeometry(f.x1 - f.x0, f.top - f.bottom, 1, 1);
  fall.translate((f.x0 + f.x1) / 2, (f.top + f.bottom) / 2, f.z);
  fall.rotateY(e.featureWallRotationY);
  fall.translate(e.featureWallXZ[0], 0, e.featureWallXZ[1]);
  return { water, fall };
}

/** Pool, entrance reflection pool and Sahavas water feature + the waterfall sheet (2 draws). */
export function WaterSurface() {
  const data = useData();
  const geos = useMemo(() => buildWater(data), [data]);
  const mats = useMemo(() => {
    const normal = makeWaterNormalTexture();
    normal.repeat.set(1 / 7, 1 / 7);
    const water = createWaterMaterial(normal);
    const fall = new THREE.ShaderMaterial({
      vertexShader: FALL_VERT,
      fragmentShader: FALL_FRAG,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    // share (not clone) the animated uniforms
    fall.uniforms.uTime = sharedUniforms.uTime;
    fall.uniforms.uLights = sharedUniforms.uLights;
    return { normal, water, fall };
  }, []);

  useEffect(
    () => () => {
      geos.water.dispose();
      geos.fall.dispose();
    },
    [geos],
  );
  useEffect(
    () => () => {
      mats.normal.dispose();
      mats.water.dispose();
      mats.fall.dispose();
    },
    [mats],
  );

  return (
    <group name="water">
      <mesh geometry={geos.water} material={mats.water} receiveShadow raycast={noRaycast} />
      <mesh geometry={geos.fall} material={mats.fall} renderOrder={3} raycast={noRaycast} />
    </group>
  );
}
