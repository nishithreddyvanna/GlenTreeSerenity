import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useTourStore } from '../../store/useTourStore';
import { useData } from '../../lib/data';
import { buildVillaArchetype, ARCHETYPE_DIMS, roofTerraceLayout } from '../arch/villaArchetype';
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
  { shell: ReturnType<typeof buildVillaArchetype>; inside: ReturnType<typeof buildInteriorGeometry>; doors: { box: Box3D; angle: number }[] }
>();
function buildFor(cls: SizeClass, plan: Plan) {
  const hit = built.get(cls);
  if (hit) return hit;
  const raw = buildVillaArchetype(cls, { stairHole: plan.hole });
  // box seams that would slice through rooms are cut from this (interior-visible) copy only, and
  // its closed door leaves (main door, roof headroom door) are replaced by open ones (OpenDoor)
  let opaque = cutShellSeams(raw.opaque, plan);
  const doors: { box: Box3D; angle: number }[] = [];
  for (const [box, angle] of [
    [mainDoorBox(plan), 1.75], // ~100°, into the foyer
    [roofDoorBox(cls), -1.6], // out onto the roof terrace
  ] as const) {
    const c = cutBox(opaque, box);
    opaque = c.geo;
    if (c.cut) doors.push({ box, angle });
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
        <OpenDoor key={i} box={d.box} angle={d.angle} material={mats.arch} />
      ))}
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

/** the shell's stair-headroom door leaf on the roof (villaArchetype roof terrace) */
function roofDoorBox(cls: SizeClass): Box3D {
  const L = roofTerraceLayout(cls);
  const z = L.headroom.z1;
  return { x0: L.door.x0 - 0.01, y0: L.deckY - 0.01, z0: z - 0.07, x1: L.door.x1 + 0.01, y1: L.deckY + 2.14, z1: z + 0.01 };
}

/** A door of the visited villa standing open: the shell's teak leaf, turned on its left-jamb hinge. */
function OpenDoor({ box, angle, material }: { box: Box3D; angle: number; material: THREE.Material }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const w = box.x1 - box.x0 - 0.04;
  const h = box.y1 - box.y0 - 0.01;
  const geo = useMemo(() => {
    const o = new GeoBuilder();
    o.boxMinMax(0, 0, -0.06, w, h, 0, { tile: T.TEAK });
    return o.toGeometry({ tile: true, color: true });
  }, [w, h]);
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
    <group position={[box.x0 + 0.02, box.y0 + 0.01, box.z1 - 0.01]} rotation-y={angle}>
      <instancedMesh ref={mesh} args={[geo, material, 1]} raycast={noRaycast} castShadow />
    </group>
  );
}
