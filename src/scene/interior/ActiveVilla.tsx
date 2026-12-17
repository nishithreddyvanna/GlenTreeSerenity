import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useTourStore } from '../../store/useTourStore';
import { useData } from '../../lib/data';
import { buildVillaArchetype, ARCHETYPE_DIMS, mainEntrance, pivotDoorLeaf, roofTerraceLayout } from '../arch/villaArchetype';
import { villaMatrix } from '../arch/villaPlacement';
import { acquireArchMaterials, createClippedArchMaterials, noRaycast, releaseArchMaterials } from '../materials/archMaterials';
import { GeoBuilder } from '../arch/GeoBuilder';
import { T } from '../arch/atlas';
import { getPlan, setFurniture, setSpots } from './layout';
import { buildInteriorGeometry } from './interiorGeometry';
import { cutBox, cutShellSeams } from './shellSeams';
import { InteriorHotspots } from './InteriorHotspots';
import { acquireInteriorMaterials, createClippedInteriorMaterials, releaseInteriorMaterials } from './materials/interiorMaterial';
import type { Plan } from './plan';
import type { SizeClass } from '../../types/serenity';

const built = new Map<
  SizeClass,
  { shell: ReturnType<typeof buildVillaArchetype>; inside: ReturnType<typeof buildInteriorGeometry>; doors: DoorSpec[] }
>();
function buildFor(cls: SizeClass, plan: Plan) {
  const hit = built.get(cls);
  if (hit) return hit;
  const raw = buildVillaArchetype(cls, { stairHole: plan.hole });
  // box seams that would slice through rooms are cut from this (interior-visible) copy only, and
  // its closed door leaves (main door, roof headroom door) are replaced by open ones (OpenDoor)
  let opaque = cutShellSeams(raw.opaque, plan);
  const doors: DoorSpec[] = [];
  for (const d of [mainDoor(cls, plan), roofDoor(cls)]) {
    const c = cutBox(opaque, d.cut);
    opaque = c.geo;
    if (c.cut) doors.push(d);
  }
  const shell = { ...raw, opaque };
  const inside = buildInteriorGeometry(plan);
  setFurniture(cls, inside.furniture);
  setSpots(cls, inside.spots);
  const out = { shell, inside, doors };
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
      {geo.doors.map((d, i) => (
        <OpenDoor key={i} spec={d} material={mats.arch} />
      ))}
    </group>
  );
}


type Box3D = { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number };

/** a shell door leaf of the visited villa: the box it is cut out by, and how it stands open */
interface DoorSpec {
  cut: Box3D;
  /** pivot (villa-local) and turn about it */
  pivot: [number, number, number];
  angle: number;
  /** builds the leaf about the pivot */
  build: (o: GeoBuilder) => void;
}

/** main entrance: the tall teak pivot door (villaArchetype mainEntrance), pivoted 0.3 m in from its
 * left edge and turned ~80° into the foyer, its short side swinging out onto the step */
function mainDoor(cls: SizeClass, p: Plan): DoorSpec {
  const E = mainEntrance(cls);
  const y = p.levels[0];
  const zf = p.key.zf;
  const w = E.x1 - E.x0;
  const off = 0.3;
  return {
    cut: { x0: E.x0 - 0.01, y0: y - 0.01, z0: zf - 0.16, x1: E.x1 + 0.01, y1: y + E.h + 0.01, z1: zf + 0.09 },
    pivot: [E.x0 + off, y, zf - 0.035],
    angle: 1.4,
    build: (o) => pivotDoorLeaf(o, -off, 0, -0.035, w, E.h),
  };
}

/** the shell's stair-headroom door leaf on the roof (villaArchetype roof terrace), hinged and open outwards */
function roofDoor(cls: SizeClass): DoorSpec {
  const L = roofTerraceLayout(cls);
  const z = L.headroom.z1;
  const w = L.door.x1 - L.door.x0 - 0.04;
  return {
    cut: { x0: L.door.x0 - 0.01, y0: L.deckY - 0.01, z0: z - 0.07, x1: L.door.x1 + 0.01, y1: L.deckY + 2.14, z1: z + 0.01 },
    pivot: [L.door.x0 + 0.02, L.deckY, z - 0.01],
    angle: -1.6,
    build: (o) => o.boxMinMax(0, 0, -0.06, w, 2.12, 0, { tile: T.TEAK }),
  };
}

/** A door of the visited villa standing open. */
function OpenDoor({ spec, material }: { spec: DoorSpec; material: THREE.Material }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => {
    const o = new GeoBuilder();
    spec.build(o);
    return o.toGeometry({ tile: true, color: true });
  }, [spec]);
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
  return (
    <group position={spec.pivot} rotation-y={spec.angle}>
      <instancedMesh ref={mesh} args={[geo, material, 1]} raycast={noRaycast} castShadow />
    </group>
  );
}
