import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useTourStore } from '../../store/useTourStore';
import { useData } from '../../lib/data';
import { buildVillaArchetype, ARCHETYPE_DIMS, mainEntrance, openMainDoor, pivotDoorLeaf, roofTerraceLayout, vestibule } from '../arch/villaArchetype';
import { villaMatrix } from '../arch/villaPlacement';
import { acquireArchMaterials, createClippedArchMaterials, noRaycast, releaseArchMaterials } from '../materials/archMaterials';
import { GeoBuilder } from '../arch/GeoBuilder';
import { T } from '../arch/atlas';
import { getPlan, setFurniture, setSpots } from './layout';
import { LINING } from './kit/ctx';
import { buildInteriorGeometry } from './interiorGeometry';
import { cutBox, cutShellSeams, punchBox } from './shellSeams';
import { InteriorHotspots } from './InteriorHotspots';
import { acquireInteriorMaterials, createClippedInteriorMaterials, releaseInteriorMaterials } from './materials/interiorMaterial';
import { sideSeg, type Plan } from './plan';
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
  // the stand-in foyer behind the open door (the real one is drawn here)
  const V = vestibule(cls);
  opaque = cutBox(opaque, { x0: V.x0 - 0.01, x1: V.x1 + 0.01, z0: V.z0 - 0.01, z1: V.z1 + 0.01, y0: plan.levels[0] - 0.03, y1: plan.levels[0] + V.h + 0.01 }).geo;
  raw.lit = cutBox(raw.lit, { x0: V.x0, x1: V.x1, z0: V.z0, z1: V.z0 + 0.1, y0: plan.levels[0] + 1.6, y1: plan.levels[0] + 2.2 }).geo;
  // the sliding glass doors of the plan (lounge → balcony, hall → verandah, bedroom → balcony) open
  // through the shell's full-width glazing: punch the glass and drop its mullions there
  let lit = raw.lit;
  for (const g of plan.gaps) {
    if (g.kind !== 'slide') continue;
    const room = plan.rooms.find((r) => r.id === g.room);
    if (!room) continue;
    const seg = sideSeg(room.rects[g.rect], g.side);
    const y0 = plan.levels[room.floor] - 0.02;
    const y1 = plan.levels[room.floor] + (g.head ?? 2.4);
    const box = (pad: number) =>
      seg.axis === 'z'
        ? { x0: g.t0 - pad, x1: g.t1 + pad, y0, y1, z0: seg.line - 0.25, z1: seg.line + 0.25 }
        : { x0: seg.line - 0.25, x1: seg.line + 0.25, y0, y1, z0: g.t0 - pad, z1: g.t1 + pad };
    opaque = cutBox(opaque, { ...box(0.06), y1: y1 + 0.6 }).geo;
    lit = punchBox(lit, box(0));
  }
  // shell masses that run through rooms (the stucco frame pier, the hall block's side face, …)
  // show their exterior plaster inside: cut every shell face out of each indoor room's volume
  // (inside its linings) and out of every room-to-room doorway
  const top = plan.levels.length - 1;
  for (const room of plan.rooms) {
    if (room.kind === 'out' || room.kind === 'lift') continue;
    const y0 = plan.levels[room.floor] + 0.01;
    const y1 = room.kind === 'stair' && room.floor < top ? plan.levels[room.floor + 1] - 0.01 : plan.ceilings[room.floor] - 0.01;
    for (const r of room.rects) {
      const m = LINING + 0.01;
      if (r.x1 - r.x0 < 2 * m + 0.05 || r.z1 - r.z0 < 2 * m + 0.05) continue;
      opaque = punchBox(opaque, { x0: r.x0 + m, x1: r.x1 - m, z0: r.z0 + m, z1: r.z1 - m, y0, y1 });
    }
  }
  for (const g of plan.gaps) {
    const room = plan.rooms.find((r) => r.id === g.room);
    if (!room || room.kind === 'out') continue;
    const seg = sideSeg(room.rects[g.rect], g.side);
    // only doorways between two rooms (a garden door is the shell's own)
    const pair = plan.gaps.some((h) => {
      if (h === g || h.room === g.room || Math.abs(h.t0 - g.t0) > 0.01 || Math.abs(h.t1 - g.t1) > 0.01) return false;
      const hr = plan.rooms.find((r) => r.id === h.room);
      return !!hr && hr.kind !== 'out' && hr.floor === room.floor && Math.abs(sideSeg(hr.rects[h.rect], h.side).line - seg.line) < 0.03;
    });
    if (!pair) continue;
    const y0 = plan.levels[room.floor] + 0.01;
    const y1 = y0 + (g.kind === 'open' ? plan.ceilings[room.floor] - plan.levels[room.floor] - 0.02 : (g.head ?? (g.kind === 'slide' ? 2.4 : 2.15)));
    const box =
      seg.axis === 'z'
        ? { x0: g.t0, x1: g.t1, y0, y1, z0: seg.line - 0.3, z1: seg.line + 0.3 }
        : { x0: seg.line - 0.3, x1: seg.line + 0.3, y0, y1, z0: g.t0, z1: g.t1 };
    opaque = punchBox(opaque, box);
  }
  const shell = { ...raw, opaque, lit };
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
    <group position={pos} quaternion={quat} scale={scl} name="active-villa">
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
  const D = openMainDoor(cls);
  const y = p.levels[0];
  const zf = p.key.zf;
  const w = E.x1 - E.x0;
  return {
    // the shell's leaf already stands open: lift it out (its swing box) and draw it on its own
    cut: { x0: E.x0 - 0.12, y0: y - 0.01, z0: zf - w - 0.2, x1: E.x0 + D.off + 0.35, y1: y + E.h + 0.01, z1: zf + 0.45 },
    pivot: [D.pivot[0], y, zf - 0.035],
    angle: D.angle,
    build: (o) => pivotDoorLeaf(o, -D.off, 0, -0.035, w, E.h),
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
