import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { ArrowDown, ArrowUp, DoorOpen } from 'lucide-react';
import { useTourStore } from '../../store/useTourStore';
import { rigEvents } from '../CameraRig';
import { planWalls } from './layout';
import type { Plan } from './plan';
import type { Hotspot } from './hotspots';

/**
 * Click-to-go floor hotspots of the visited villa (rendered in its villa-local group): soft rings
 * on clear floor in every room of the walker's floor, "up" / "down" rings in front of the stair
 * and a "step inside" ring outside the main door. Only the rings in view (not behind a wall)
 * show and respond; clicking one walks the door-to-door route there and turns to face the room.
 */

const RING = 0.8; // ring diameter, m
const SHOW_WITHIN = 16; // m
const GARDEN_Y = 0.13;

// ---- ring textures (canvas, shared)
function ringTexture(kind: Hotspot['kind']): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const m = S / 2;
  // soft dark halo so the ring reads on light marble as well as on dark wood
  const halo = g.createRadialGradient(m, m, m * 0.72, m, m, m);
  halo.addColorStop(0, 'rgba(20,16,10,0.0)');
  halo.addColorStop(0.55, 'rgba(20,16,10,0.32)');
  halo.addColorStop(1, 'rgba(20,16,10,0)');
  g.fillStyle = halo;
  g.beginPath();
  g.arc(m, m, m, 0, Math.PI * 2);
  g.fill();
  // warm translucent fill
  const grad = g.createRadialGradient(m, m, 0, m, m, m * 0.8);
  grad.addColorStop(0, 'rgba(214,176,106,0.55)');
  grad.addColorStop(0.75, 'rgba(214,176,106,0.28)');
  grad.addColorStop(1, 'rgba(214,176,106,0.12)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(m, m, m * 0.8, 0, Math.PI * 2);
  g.fill();
  // crisp white ring + thin gold inner ring
  g.lineWidth = S * 0.07;
  g.strokeStyle = 'rgba(255,255,255,1)';
  g.beginPath();
  g.arc(m, m, m * 0.8, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = S * 0.02;
  g.strokeStyle = 'rgba(190,146,70,0.95)';
  g.beginPath();
  g.arc(m, m, m * 0.6, 0, Math.PI * 2);
  g.stroke();
  // centre mark: dot for a room, chevron for stairs / the door (drawn pointing "forward" = -v)
  g.fillStyle = 'rgba(255,255,255,0.95)';
  if (kind === 'room') {
    g.beginPath();
    g.arc(m, m, S * 0.075, 0, Math.PI * 2);
    g.fill();
  } else {
    g.lineWidth = S * 0.05;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    for (const dy of kind === 'enter' ? [0] : [-0.09, 0.09]) {
      g.beginPath();
      g.moveTo(m - S * 0.14, m + S * (0.07 + dy));
      g.lineTo(m, m - S * (0.07 - dy));
      g.lineTo(m + S * 0.14, m + S * (0.07 + dy));
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

type Seg = [number, number, number, number];
/** do segments ab and cd cross (strictly)? */
function crosses(ax: number, az: number, bx: number, bz: number, s: Seg): boolean {
  const [cx, cz, dx, dz] = s;
  const d1 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const d2 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  const d3 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx);
  const d4 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

export function InteriorHotspots({ plan, spots }: { plan: Plan; spots: Hotspot[] }) {
  const camera = useThree((s) => s.camera);
  const group = useRef<THREE.Group>(null);
  const viewMode = useTourStore((s) => s.viewMode);
  const [hover, setHover] = useState<string | null>(null);
  /** spots in view, refreshed a few times a second (drives the labels) */
  const [shown, setShown] = useState<Set<string>>(() => new Set());
  const meshes = useRef(new Map<string, THREE.Mesh>());

  const textures = useMemo(() => ({ room: ringTexture('room'), up: ringTexture('up'), down: ringTexture('down'), enter: ringTexture('enter') }), []);
  useEffect(() => () => Object.values(textures).forEach((t) => t.dispose()), [textures]);
  const materials = useMemo(() => {
    const mk = (map: THREE.Texture) =>
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
    return { room: mk(textures.room), up: mk(textures.up), down: mk(textures.down), enter: mk(textures.enter) };
  }, [textures]);
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);
  const geometry = useMemo(() => new THREE.PlaneGeometry(RING, RING).rotateX(-Math.PI / 2), []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // sight lines are blocked by the plan's walls, per floor (at eye height)
  const wallsByFloor = useMemo(() => {
    const all = planWalls(plan);
    return plan.levels.map((L) => all.filter((w) => w.y0 <= L + 1.2 && w.y1 >= L + 1.2).map((w) => [w.x0, w.z0, w.x1, w.z1] as Seg));
  }, [plan]);
  const byId = useMemo(() => new Map(spots.map((s) => [s.id, s])), [spots]);
  const yOf = (s: Hotspot) => (s.kind === 'enter' ? GARDEN_Y : plan.levels[s.floor]) + 0.012;
  const zFront = plan.key.zf;

  const local = useRef(new THREE.Vector3());
  const frame = useRef(0);
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const walking = viewMode === 'streetWalk';
    const eye = local.current.copy(camera.position);
    g.worldToLocal(eye);
    const feetY = eye.y - 1.6;
    let floor = 0;
    plan.levels.forEach((L, i) => {
      if (Math.abs(feetY - L) < Math.abs(feetY - plan.levels[floor])) floor = i;
    });
    const outside = eye.z > zFront + 0.2 || Math.abs(eye.x) > plan.W / 2;
    const refresh = ++frame.current % 5 === 0;
    const next = refresh ? new Set<string>() : null;
    const pulse = 1 + Math.sin(clock.elapsedTime * 2.4) * 0.04;
    for (const s of spots) {
      const m = meshes.current.get(s.id);
      if (!m) continue;
      if (refresh) {
        const d = Math.hypot(eye.x - s.x, eye.z - s.z);
        let vis = walking && d < SHOW_WITHIN && d > 0.55;
        if (vis) vis = s.kind === 'enter' ? outside && floor === 0 : !outside && s.floor === floor;
        if (vis && s.kind !== 'enter') vis = !wallsByFloor[s.floor].some((w) => crosses(eye.x, eye.z, s.x, s.z, w));
        m.visible = vis;
        if (vis) next!.add(s.id);
      }
      const k = hover === s.id ? 1.22 : pulse;
      m.scale.setScalar(k);
    }
    if (next && (next.size !== shown.size || [...next].some((id) => !shown.has(id)))) setShown(next);
  });

  useEffect(() => {
    if (!hover) return;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = '';
    };
  }, [hover]);

  const go = (s: Hotspot) => {
    const g = group.current;
    if (!g) return;
    const target = s.to ? byId.get(s.to) ?? s : s;
    const feet = g.localToWorld(new THREE.Vector3(target.x, plan.levels[target.floor], target.z));
    const look = g.localToWorld(new THREE.Vector3(target.lookX, plan.levels[target.floor], target.lookZ));
    rigEvents.goTo(feet, look);
    setHover(null);
  };
  const onClick = (s: Hotspot) => (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5 || !e.object.visible) return;
    e.stopPropagation();
    go(s);
  };

  const pill =
    'pointer-events-auto flex select-none items-center gap-1.5 whitespace-nowrap rounded-full border border-gold/40 bg-navy-deep/80 px-3 py-1 text-[11.5px] font-semibold text-ivory shadow-lg backdrop-blur-md transition-colors hover:border-gold hover:text-gold';

  return (
    <group ref={group}>
      {spots.map((s) => (
        <mesh
          key={s.id}
          ref={(m) => {
            if (m) meshes.current.set(s.id, m);
            else meshes.current.delete(s.id);
          }}
          geometry={geometry}
          material={materials[s.kind]}
          position={[s.x, yOf(s), s.z]}
          // chevrons point the way: towards the stair, or in through the main door
          rotation-y={s.dirX != null && s.dirZ != null ? Math.atan2(-s.dirX, -s.dirZ) : 0}
          renderOrder={3}
          visible={false}
          onClick={onClick(s)}
          onPointerOver={(e) => {
            if (!e.object.visible) return;
            e.stopPropagation();
            setHover(s.id);
          }}
          onPointerOut={() => setHover((h) => (h === s.id ? null : h))}
        />
      ))}
      {spots
        .filter((s) => shown.has(s.id) && (s.kind !== 'room' || hover === s.id))
        .map((s) => (
          <Html key={`l-${s.id}`} position={[s.x, yOf(s) + (s.kind === 'room' ? 0.35 : 0.55), s.z]} center zIndexRange={[20, 0]}>
            {s.kind === 'room' ? (
              <div className={pill.replace('pointer-events-auto', 'pointer-events-none')}>{s.label}</div>
            ) : (
              <button type="button" className={pill} onClick={() => go(s)} onPointerEnter={() => setHover(s.id)} onPointerLeave={() => setHover(null)}>
                {s.kind === 'up' ? <ArrowUp className="h-3.5 w-3.5 text-gold" /> : s.kind === 'down' ? <ArrowDown className="h-3.5 w-3.5 text-gold" /> : <DoorOpen className="h-3.5 w-3.5 text-gold" />}
                {s.label}
              </button>
            )}
          </Html>
        ))}
    </group>
  );
}
