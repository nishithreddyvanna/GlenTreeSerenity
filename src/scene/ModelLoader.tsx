import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useData } from '../lib/data';
import { DRACO_PATH, findModel } from '../lib/assets';
import { acquireKTX2Loader, releaseKTX2Loader } from './arch/textures';
import { noRaycast } from './materials/archMaterials';

/**
 * Recognised drop-in models (/public/models/<name>.glb). Authoring convention: meters, +Y up,
 * origin at the plot / building centre on the ground, front facade facing +Z.
 */
export const MODEL_NAMES = ['villa_200', 'villa_267', 'villa_300', 'club_serene', 'veranda_pavilion', 'entrance_feature_wall'] as const;
export type ModelName = (typeof MODEL_NAMES)[number];

/** URL of a local model override, or null (never triggers a network request when absent). */
export function modelOverride(name: ModelName): string | null {
  return findModel(name);
}

/** useGLTF wired to the LOCAL Draco (/draco/) and KTX2 (/basis/) decoders. Suspends while loading. */
export function useLocalGLTF(url: string) {
  const gl = useThree((s) => s.gl);
  const ktx2 = useMemo(() => acquireKTX2Loader(gl), [gl]);
  useEffect(() => () => releaseKTX2Loader(), [ktx2]);
  return useGLTF(url, DRACO_PATH, true, (loader) => {
    // three-stdlib's GLTFLoader accepts three's KTX2Loader at runtime (same load() contract)
    (loader as unknown as { setKTX2Loader: (l: unknown) => void }).setKTX2Loader(ktx2);
  });
}

interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

/** Bakes a glTF scene into one geometry per material (falls back to one part per mesh when attributes differ). */
function bakeParts(root: THREE.Object3D): Part[] {
  root.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    const g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    const list = byMat.get(mat) ?? [];
    list.push(g);
    byMat.set(mat, list);
  });
  const parts: Part[] = [];
  for (const [material, geos] of byMat) {
    if (geos.length === 1) {
      parts.push({ geometry: geos[0], material });
      continue;
    }
    const merged = mergeGeometries(geos, false);
    if (merged) {
      geos.forEach((g) => g.dispose());
      parts.push({ geometry: merged, material });
    } else {
      geos.forEach((geometry) => parts.push({ geometry, material }));
    }
  }
  return parts;
}

function InstancedPart({ part, matrices, colors, castShadow }: { part: Part; matrices: THREE.Matrix4[]; colors?: THREE.Color[]; castShadow: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    if (colors) {
      colors.forEach((c, i) => mesh.setColorAt(i, c));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    mesh.computeBoundingSphere();
  }, [matrices, colors]);
  return (
    <instancedMesh
      ref={ref}
      args={[part.geometry, part.material, matrices.length]}
      castShadow={castShadow}
      receiveShadow
      raycast={noRaycast}
    />
  );
}

/**
 * GLB swap helper for instanced content (e.g. villa_300.glb for all 300 sq.yd villas):
 * one InstancedMesh per material of the model, sharing the given instance transforms.
 */
export function InstancedGLB({ url, matrices, colors, castShadow = true }: { url: string; matrices: THREE.Matrix4[]; colors?: THREE.Color[]; castShadow?: boolean }) {
  const gltf = useLocalGLTF(url);
  const parts = useMemo(() => bakeParts(gltf.scene), [gltf]);
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts]);
  return (
    <group name={`glb-instanced:${url}`}>
      {parts.map((p, i) => (
        <InstancedPart key={i} part={p} matrices={matrices} colors={colors} castShadow={castShadow} />
      ))}
    </group>
  );
}

/** Single placed GLB (clubhouses / entrance feature wall). */
export function StaticGLB({ url, position, rotationY }: { url: string; position: [number, number, number]; rotationY: number }) {
  const gltf = useLocalGLTF(url);
  const scene = useMemo(() => {
    const s = gltf.scene.clone(true);
    s.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
        m.raycast = noRaycast;
      }
    });
    return s;
  }, [gltf]);
  return <primitive object={scene} position={position} rotation-y={rotationY} />;
}

/**
 * Renders the optional landmark GLBs found in /public/models (club_serene, veranda_pavilion,
 * entrance_feature_wall). Villa GLBs are instanced by VillaInstances via <InstancedGLB>.
 * With no model files present this renders nothing and makes no requests.
 */
export function ModelLoader() {
  const data = useData();
  const items = useMemo(() => {
    const out: { key: string; url: string; position: [number, number, number]; rotationY: number }[] = [];
    const club = data.clubhouses.find((c) => c.id === 'club-serene');
    const veranda = data.clubhouses.find((c) => c.id === 'veranda-pavilion');
    const clubUrl = modelOverride('club_serene');
    if (club && clubUrl) out.push({ key: 'club', url: clubUrl, position: [club.positionXZ[0], 0, club.positionXZ[1]], rotationY: club.rotationY });
    const verUrl = modelOverride('veranda_pavilion');
    if (veranda && verUrl) out.push({ key: 'veranda', url: verUrl, position: [veranda.positionXZ[0], 0, veranda.positionXZ[1]], rotationY: veranda.rotationY });
    const wallUrl = modelOverride('entrance_feature_wall');
    const e = data.site.entrance;
    if (wallUrl) out.push({ key: 'wall', url: wallUrl, position: [e.featureWallXZ[0], 0, e.featureWallXZ[1]], rotationY: e.featureWallRotationY });
    return out;
  }, [data]);

  if (!items.length) return null;
  return (
    <Suspense fallback={null}>
      {items.map((it) => (
        <StaticGLB key={it.key} url={it.url} position={it.position} rotationY={it.rotationY} />
      ))}
    </Suspense>
  );
}
