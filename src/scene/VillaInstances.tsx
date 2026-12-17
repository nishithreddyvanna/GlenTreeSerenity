import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useData } from '../lib/data';
import { useTourStore } from '../store/useTourStore';
import { filtersActive, matchingVillaSet } from '../lib/filters';
import type { SizeClass, VillaRecord } from '../types/serenity';
import { buildVillaArchetype, type VillaArchetype } from './arch/villaArchetype';
import { useThree } from '@react-three/fiber';
import { acquireArchMaterials, createClippedArchMaterials, noRaycast, releaseArchMaterials } from './materials/archMaterials';
import { InstancedGLB, modelOverride } from './ModelLoader';
import { villaMatrix } from './arch/villaPlacement';

const CLASSES: SizeClass[] = [200, 267, 300];
const DIM = new THREE.Color('#8C97A8'); // muted grey-blue for villas outside the active filter
const FULL = new THREE.Color('#ffffff');
/** collapsed matrix for the villa being visited (ActiveVilla draws it with its interior) */
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

function ArchetypeMeshes({ arch, villas, colors, mats }: { arch: VillaArchetype; villas: VillaRecord[]; colors: THREE.Color[]; mats: ReturnType<typeof acquireArchMaterials> }) {
  const opaque = useRef<THREE.InstancedMesh>(null);
  const lit = useRef<THREE.InstancedMesh>(null);
  const rail = useRef<THREE.InstancedMesh>(null);

  const walkVilla = useTourStore((s) => s.walkVilla);
  useLayoutEffect(() => {
    // the visited villa (ActiveVilla) and wall-cut plots (CutVilla) are drawn on their own
    const ms = villas.map((v) => (v.villaNumber === walkVilla || v.plotClip ? HIDDEN : villaMatrix(v, arch)));
    for (const mesh of [opaque.current, lit.current, rail.current]) {
      if (!mesh) continue;
      ms.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.computeBoundingBox();
    }
  }, [villas, arch, walkVilla]);

  useLayoutEffect(() => {
    for (const mesh of [opaque.current, lit.current, rail.current]) {
      if (!mesh) continue;
      colors.forEach((c, i) => mesh.setColorAt(i, c));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }, [colors]);

  const n = villas.length;
  return (
    <>
      <instancedMesh ref={opaque} args={[arch.opaque, mats.arch, n]} castShadow receiveShadow raycast={noRaycast} />
      <instancedMesh ref={lit} args={[arch.lit, mats.lit, n]} receiveShadow raycast={noRaycast} />
      <instancedMesh ref={rail} args={[arch.rail, mats.rail, n]} raycast={noRaycast} renderOrder={1} />
    </>
  );
}

/**
 * A villa whose plot the compound wall cuts, drawn on its own with materials clipped at the wall, so
 * its lawn and hedges don't spill onto the land outside.
 */
function CutVilla({ v, arch, color }: { v: VillaRecord; arch: VillaArchetype; color: THREE.Color }) {
  const gl = useThree((s) => s.gl);
  const clipped = useMemo(() => createClippedArchMaterials(v.plotClip ?? []), [v]);
  useEffect(() => clipped.dispose, [clipped]);
  useEffect(() => {
    gl.localClippingEnabled = true;
  }, [gl]);
  const walkVilla = useTourStore((s) => s.walkVilla);
  const refs = [useRef<THREE.InstancedMesh>(null), useRef<THREE.InstancedMesh>(null), useRef<THREE.InstancedMesh>(null)];
  useLayoutEffect(() => {
    const m = villaMatrix(v, arch);
    for (const r of refs) {
      const mesh = r.current;
      if (!mesh) continue;
      mesh.setMatrixAt(0, m);
      mesh.setColorAt(0, color);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.computeBoundingBox();
    }
  }); // cheap (one instance) — keeps matrix and colour current
  if (walkVilla === v.villaNumber) return null;
  return (
    <>
      <instancedMesh ref={refs[0]} args={[arch.opaque, clipped.mats.arch, 1]} castShadow receiveShadow raycast={noRaycast} />
      <instancedMesh ref={refs[1]} args={[arch.lit, clipped.mats.lit, 1]} receiveShadow raycast={noRaycast} />
      <instancedMesh ref={refs[2]} args={[arch.rail, clipped.mats.rail, 1]} raycast={noRaycast} renderOrder={1} />
    </>
  );
}

/**
 * All 184 villas: three procedural G+2 archetypes (200 / 267 / 300 sq.yd), each drawn with
 * 3 InstancedMeshes (atlas stone/stucco/teak, lit glazing, glass railings) → 9 draw calls.
 * A /public/models/villa_<class>.glb, if present, replaces that archetype (still instanced).
 */
export function VillaInstances() {
  const data = useData();
  const visible = useTourStore((s) => s.layers.villas3D);
  const filters = useTourStore((s) => s.filters);
  const mats = useMemo(() => acquireArchMaterials(), []);
  useEffect(() => () => releaseArchMaterials(), [mats]);

  const archetypes = useMemo(() => {
    const out = {} as Record<SizeClass, VillaArchetype>;
    for (const c of CLASSES) out[c] = buildVillaArchetype(c);
    return out;
  }, []);
  useEffect(
    () => () => {
      for (const c of CLASSES) {
        archetypes[c].opaque.dispose();
        archetypes[c].lit.dispose();
        archetypes[c].rail.dispose();
      }
    },
    [archetypes],
  );

  const groups = useMemo(() => {
    const g: Record<SizeClass, VillaRecord[]> = { 200: [], 267: [], 300: [] };
    for (const v of data.villas) g[v.sizeClass].push(v);
    return g;
  }, [data]);

  const colorsByClass = useMemo(() => {
    const active = filtersActive(filters);
    const set = active ? matchingVillaSet(data.villas, filters) : null;
    const out = {} as Record<SizeClass, THREE.Color[]>;
    for (const c of CLASSES) out[c] = groups[c].map((v) => (set && !set.has(v.villaNumber) ? DIM : FULL));
    return out;
  }, [filters, data, groups]);

  const glbUrls = useMemo(() => {
    const out = {} as Record<SizeClass, string | null>;
    for (const c of CLASSES) out[c] = modelOverride(`villa_${c}` as const);
    return out;
  }, []);

  const glbMatrices = useMemo(() => {
    const out = {} as Record<SizeClass, THREE.Matrix4[]>;
    for (const c of CLASSES) out[c] = groups[c].map((v) => villaMatrix(v, archetypes[c]));
    return out;
  }, [groups, archetypes]);

  return (
    <group name="villas" visible={visible}>
      {CLASSES.map((c) =>
        groups[c].length === 0 ? null : glbUrls[c] ? (
          <Suspense key={c} fallback={<ArchetypeMeshes arch={archetypes[c]} villas={groups[c]} colors={colorsByClass[c]} mats={mats} />}>
            <InstancedGLB url={glbUrls[c] as string} matrices={glbMatrices[c]} colors={colorsByClass[c]} />
          </Suspense>
        ) : (
          <ArchetypeMeshes key={c} arch={archetypes[c]} villas={groups[c]} colors={colorsByClass[c]} mats={mats} />
        ),
      )}
      {CLASSES.flatMap((c) =>
        glbUrls[c] ? [] : groups[c].map((v, i) => (v.plotClip ? <CutVilla key={v.villaNumber} v={v} arch={archetypes[c]} color={colorsByClass[c][i]} /> : null)),
      )}
    </group>
  );
}
