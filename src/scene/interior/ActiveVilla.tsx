import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useTourStore } from '../../store/useTourStore';
import { useData } from '../../lib/data';
import { buildVillaArchetype, ARCHETYPE_DIMS } from '../arch/villaArchetype';
import { villaMatrix } from '../arch/villaPlacement';
import { acquireArchMaterials, createClippedArchMaterials, noRaycast, releaseArchMaterials } from '../materials/archMaterials';
import { GeoBuilder } from '../arch/GeoBuilder';
import { T } from '../arch/atlas';
import { getPlan, setFurniture } from './layout';
import { buildInteriorGeometry } from './interiorGeometry';
import { cutBox, cutShellSeams } from './shellSeams';
import { InteriorHotspots } from './InteriorHotspots';
import { acquireInteriorMaterials, createClippedInteriorMaterials, releaseInteriorMaterials } from './materials/interiorMaterial';
import type { Plan } from './plan';
import type { SizeClass } from '../../types/serenity';

const built = new Map<
  SizeClass,
  { shell: ReturnType<typeof buildVillaArchetype>; inside: ReturnType<typeof buildInteriorGeometry>; door: Box3D | null }
>();
function buildFor(cls: SizeClass, plan: Plan) {
  const hit = built.get(cls);
  if (hit) return hit;
  const raw = buildVillaArchetype(cls, { stairHole: plan.hole });
  // box seams that would slice through rooms are cut from this (interior-visible) copy only, and
  // its closed main-door leaf is replaced by one that swings open (MainDoor)
  const door = mainDoorBox(plan);
  const cutDoor = cutBox(cutShellSeams(raw.opaque, plan), door);
  const shell = { ...raw, opaque: cutDoor.geo };
  const inside = buildInteriorGeometry(plan);
  setFurniture(cls, inside.furniture);
  const out = { shell, inside, door: cutDoor.cut ? door : null };
  built.set(cls, out);
  return out;
}

/**
 * The villa being visited, drawn with its interior: the archetype shell (with the staircase opening
 * in the slabs) + rooms, stair and furniture, and click-to-walk floors (the current room is named
 * in the walk bar). Its instance in VillaInstances is hidden meanwhile.
 */
export function ActiveVilla() {
  const walkVilla = useTourStore((s) => s.walkVilla);
  const data = useData();
  const v = walkVilla != null ? data.villaByNumber.get(walkVilla) ?? null : null;
  if (!v) return null;
  return <ActiveVillaModel key={v.villaNumber} villaNumber={v.villaNumber} />;
}

function ActiveVillaModel({ villaNumber }: { villaNumber: number }) {
  const data = useData();
  const v = data.villaByNumber.get(villaNumber)!;
  const plan = useMemo(() => getPlan(v.sizeClass), [v.sizeClass]);
  // a plot the compound wall cuts is clipped at the wall (see CutVilla in VillaInstances)
  const shared = useMemo(() => (v.plotClip ? null : acquireArchMaterials()), [v]);
  useEffect(() => () => void (shared && releaseArchMaterials()), [shared]);
  const clipped = useMemo(() => (v.plotClip ? createClippedArchMaterials(v.plotClip) : null), [v]);
  useEffect(() => () => clipped?.dispose(), [clipped]);
  const gl = useThree((st) => st.gl);
  useEffect(() => {
    if (clipped) gl.localClippingEnabled = true;
  }, [gl, clipped]);
  const mats = (shared ?? clipped?.mats)!;
  // interior finishes: their own material set (the exterior's shared materials are untouched)
  const sharedIn = useMemo(() => (v.plotClip ? null : acquireInteriorMaterials()), [v]);
  useEffect(() => () => void (sharedIn && releaseInteriorMaterials()), [sharedIn]);
  const clippedIn = useMemo(() => (v.plotClip ? createClippedInteriorMaterials(v.plotClip) : null), [v]);
  useEffect(() => () => clippedIn?.dispose(), [clippedIn]);
  const inMats = (sharedIn ?? clippedIn?.mats)!;
  const geo = useMemo(() => (plan ? buildFor(v.sizeClass, plan) : null), [plan, v.sizeClass]);
  const matrix = useMemo(() => villaMatrix(v, ARCHETYPE_DIMS[v.sizeClass]), [v]);
  const pos = useMemo(() => new THREE.Vector3(), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);
  const scl = useMemo(() => new THREE.Vector3(), []);
  matrix.decompose(pos, quat, scl);

  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  useLayoutEffect(() => {
    for (const m of refs.current) {
      if (!m) continue;
      m.setMatrixAt(0, new THREE.Matrix4());
      m.instanceMatrix.needsUpdate = true;
      m.setColorAt(0, new THREE.Color('#ffffff'));
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }, [geo]);

  if (!plan || !geo) return null;

  const meshes: [THREE.BufferGeometry, THREE.Material, number][] = [
    [geo.shell.opaque, mats.arch, 0],
    [geo.shell.lit, mats.lit, 0],
    [geo.shell.rail, mats.rail, 1],
    [geo.inside.outOpaque, mats.arch, 0],
    [geo.inside.outLit, mats.lit, 0],
  ];

  return (
    <group position={pos} quaternion={quat} scale={scl}>
      {meshes.map(([g, m, ro], i) => (
        <instancedMesh
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          args={[g, m, 1]}
          raycast={noRaycast}
          renderOrder={ro}
          castShadow={i === 0}
          receiveShadow={i < 3} // rooms are evenly lit (the shell would otherwise shade them fully)
        />
      ))}

      {/* furnished interior (one draw call, warm artificial light baked per room) + interior glass */}
      <mesh geometry={geo.inside.surface} material={inMats.surface} raycast={noRaycast} />
      <mesh geometry={geo.inside.glass} material={inMats.glass} raycast={noRaycast} renderOrder={1} />

      {/* click-to-go floor hotspots (moving inside is hotspot to hotspot) */}
      <InteriorHotspots plan={plan} spots={geo.inside.spots} />
      {geo.door && <MainDoor box={geo.door} material={mats.arch} />}
    </group>
  );
}


type Box3D = { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number };

/** the shell's main-door leaf (villaArchetype: 1.0 × 2.5 m teak leaf on the GF front face at the plan's doorX) */
function mainDoorBox(p: Plan): Box3D {
  const { doorX, zf } = p.key;
  const y = p.levels[0];
  return { x0: doorX - 0.52, y0: y - 0.01, z0: zf - 0.01, x1: doorX + 0.52, y1: y + 2.51, z1: zf + 0.07 };
}

/** Main door of the visited villa: the same teak leaf, hinged at its left jamb, swinging in as the walker comes near. */
function MainDoor({ box, material }: { box: Box3D; material: THREE.Material }) {
  const camera = useThree((s) => s.camera);
  const pivot = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const w = box.x1 - box.x0 - 0.04;
  const geo = useMemo(() => {
    const o = new GeoBuilder();
    o.boxMinMax(0, 0, -0.06, w, 2.5, 0, { tile: T.TEAK });
    return o.toGeometry({ tile: true, color: true });
  }, [w]);
  useEffect(() => () => geo.dispose(), [geo]);
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    m.setMatrixAt(0, new THREE.Matrix4());
    m.instanceMatrix.needsUpdate = true;
    m.setColorAt(0, new THREE.Color('#ffffff'));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [geo]);
  const v = useRef(new THREE.Vector3());
  const cx = (box.x0 + box.x1) / 2;
  const cz = box.z1;
  useFrame((_, dt) => {
    const g = pivot.current;
    if (!g?.parent) return;
    const eye = g.parent.worldToLocal(v.current.copy(camera.position));
    const near = Math.hypot(eye.x - cx, eye.z - cz) < 3.4 && eye.y < box.y1 + 1.5;
    const want = near ? 1.75 : 0; // ~100°, into the foyer
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, want, 3.2, Math.min(dt, 0.1));
  });
  return (
    <group ref={pivot} position={[box.x0 + 0.02, box.y0 + 0.01, box.z1 - 0.01]}>
      <instancedMesh ref={mesh} args={[geo, material, 1]} castShadow />
    </group>
  );
}
