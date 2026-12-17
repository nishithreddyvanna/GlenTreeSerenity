import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useData } from '../lib/data';
import { useTourStore } from '../store/useTourStore';
import { ARCHETYPE_DIMS, mainEntrance, openMainDoor } from './arch/villaArchetype';
import { villaMatrix } from './arch/villaPlacement';
import { rigEvents } from './CameraRig';
import type { VillaRecord } from '../types/serenity';

/** show the arrow of villas whose main door is within this distance (m) of the walker */
const REACH = 22;
const MAX_ARROWS = 3;

/** an arrow pointing along -z (into the house), lying in the xz plane */
function arrowGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  // in shape space +y becomes the pointing direction
  s.moveTo(0, 0.42);
  s.lineTo(0.3, 0.1);
  s.lineTo(0.12, 0.1);
  s.lineTo(0.12, -0.32);
  s.lineTo(-0.12, -0.32);
  s.lineTo(-0.12, 0.1);
  s.lineTo(-0.3, 0.1);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 });
  g.translate(0, 0, -0.025);
  g.rotateX(-Math.PI / 2); // shape +y → world -z, face up
  return g;
}

interface Entry {
  v: VillaRecord;
  /** world position of the arrow's rest point and the direction into the house */
  pos: THREE.Vector3;
  dir: THREE.Vector3;
}

/**
 * At eye level, a gold arrow floats in front of the main door of the villas near the walker,
 * gently gliding towards the open door: the way in. Clicking it walks in (as a click on the house).
 */
export function EntranceArrows() {
  const data = useData();
  const camera = useThree((s) => s.camera);
  const walking = useTourStore((s) => s.viewMode === 'streetWalk');
  const geometry = useMemo(arrowGeometry, []);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ color: '#E2B86A', toneMapped: false, transparent: true, opacity: 0.92, depthWrite: false }),
    [],
  );
  const outline = useMemo(() => new THREE.MeshBasicMaterial({ color: '#1B2233', toneMapped: false, transparent: true, opacity: 0.35, depthWrite: false }), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
      outline.dispose();
    },
    [geometry, material, outline],
  );

  // door points of every villa (world)
  const entries = useMemo<Entry[]>(
    () =>
      data.villas.map((v) => {
        const m = villaMatrix(v, ARCHETYPE_DIMS[v.sizeClass]);
        const E = mainEntrance(v.sizeClass);
        const { zf } = openMainDoor(v.sizeClass);
        const cx = (E.x0 + E.x1) / 2;
        const pos = new THREE.Vector3(cx, 0, zf + 1.3).applyMatrix4(m);
        const into = new THREE.Vector3(cx, 0, zf - 1).applyMatrix4(m).sub(pos).setY(0).normalize();
        pos.y = 0.5 + 1.05; // GF level + chest height
        return { v, pos, dir: into };
      }),
    [data],
  );

  const [shown, setShown] = useState<Entry[]>([]);
  const [hover, setHover] = useState<number | null>(null);
  const frame = useRef(0);
  const groups = useRef(new Map<number, THREE.Group>());

  useFrame(({ clock }) => {
    if (!walking) {
      if (shown.length) setShown([]);
      return;
    }
    if (++frame.current % 15 === 0) {
      const c = camera.position;
      const near: { e: Entry; d: number }[] = [];
      for (const e of entries) {
        const d = Math.hypot(c.x - e.pos.x, c.z - e.pos.z);
        if (d > REACH || d < 1.2) continue;
        // only from outside, in front of the house (not once through the door)
        const ahead = (c.x - e.pos.x) * -e.dir.x + (c.z - e.pos.z) * -e.dir.z;
        if (ahead < -0.6 || c.y > 3.5) continue;
        near.push({ e, d });
      }
      near.sort((a, b) => a.d - b.d);
      const next = near.slice(0, MAX_ARROWS).map((n) => n.e);
      if (next.length !== shown.length || next.some((e, i) => e !== shown[i])) setShown(next);
    }
    const t = clock.elapsedTime;
    for (const e of shown) {
      const g = groups.current.get(e.v.villaNumber);
      if (!g) continue;
      // glide in towards the door and fade back, with a little bob
      const k = (t * 0.7) % 1;
      const glide = THREE.MathUtils.smoothstep(k, 0, 1) * 0.6;
      g.position.set(e.pos.x + e.dir.x * glide, e.pos.y + Math.sin(t * 2.2) * 0.05, e.pos.z + e.dir.z * glide);
      g.scale.setScalar(hover === e.v.villaNumber ? 1.2 : 1);
    }
  });

  useEffect(() => {
    if (hover == null) return;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = '';
    };
  }, [hover]);

  if (!walking || !shown.length) return null;
  const onClick = (v: VillaRecord) => (ev: ThreeEvent<MouseEvent>) => {
    if (ev.delta > 5) return;
    ev.stopPropagation();
    setHover(null);
    rigEvents.enterHouse(v);
  };
  return (
    <>
      {shown.map((e) => (
        <group
          key={e.v.villaNumber}
          ref={(g) => {
            if (g) groups.current.set(e.v.villaNumber, g);
            else groups.current.delete(e.v.villaNumber);
          }}
          position={e.pos}
          rotation-y={Math.atan2(-e.dir.x, -e.dir.z)}
        >
          {/* tilted up towards the visitor so it reads from the path */}
          <group rotation-x={0.75}>
            <mesh geometry={geometry} material={material} renderOrder={4} onClick={onClick(e.v)} onPointerOver={(ev) => (ev.stopPropagation(), setHover(e.v.villaNumber))} onPointerOut={() => setHover((h) => (h === e.v.villaNumber ? null : h))} />
            <mesh geometry={geometry} material={outline} scale={[1.18, 1, 1.18]} position-y={-0.03} renderOrder={3} raycast={() => null} />
          </group>
        </group>
      ))}
    </>
  );
}
