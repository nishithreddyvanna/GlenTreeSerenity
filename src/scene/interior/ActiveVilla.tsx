import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useTourStore } from '../../store/useTourStore';
import { useData } from '../../lib/data';
import { buildVillaArchetype, ARCHETYPE_DIMS } from '../arch/villaArchetype';
import { villaMatrix } from '../arch/villaPlacement';
import { acquireArchMaterials, createClippedArchMaterials, noRaycast, releaseArchMaterials } from '../materials/archMaterials';
import { rigEvents } from '../CameraRig';
import { getPlan } from './layout';
import { buildInteriorGeometry } from './interiorGeometry';
import type { Plan } from './plan';
import type { SizeClass } from '../../types/serenity';

const built = new Map<SizeClass, { shell: ReturnType<typeof buildVillaArchetype>; inside: ReturnType<typeof buildInteriorGeometry> }>();
function buildFor(cls: SizeClass, plan: Plan) {
  const hit = built.get(cls);
  if (hit) return hit;
  const out = { shell: buildVillaArchetype(cls, { stairHole: plan.hole }), inside: buildInteriorGeometry(plan) };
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

  const onFloorClick = (f: number) => (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5 || useTourStore.getState().viewMode !== 'streetWalk') return;
    e.stopPropagation();
    rigEvents.walkTo(new THREE.Vector3(e.point.x, plan.levels[f], e.point.z));
  };

  const meshes: [THREE.BufferGeometry, THREE.Material, number][] = [
    [geo.shell.opaque, mats.arch, 0],
    [geo.shell.lit, mats.lit, 0],
    [geo.shell.rail, mats.rail, 1],
    [geo.inside.opaque, mats.arch, 0],
    [geo.inside.lit, mats.lit, 0],
    [geo.inside.rail, mats.rail, 1],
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

      {/* invisible click-to-walk floors */}
      {plan.rooms
        .filter((r) => r.kind !== 'lift')
        .flatMap((r) =>
          r.rects.map((rc, i) => (
            <mesh
              key={`${r.id}-${i}`}
              position={[(rc.x0 + rc.x1) / 2, plan.levels[r.floor] + 0.02, (rc.z0 + rc.z1) / 2]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              onClick={onFloorClick(r.floor)}
            >
              <planeGeometry args={[rc.x1 - rc.x0, rc.z1 - rc.z0]} />
            </mesh>
          )),
        )}

    </group>
  );
}

