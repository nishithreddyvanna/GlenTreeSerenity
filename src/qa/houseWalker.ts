/**
 * Dev-only house walk-through tester (window.__houseQA).
 *
 * Walks the visitor through a villa exactly as clicks do (rigEvents.goTo, hotspot to hotspot,
 * through doors and up the stairs to the roof terrace), and at every hotspot, along every route
 * and at every corner of every room, probes the eye position with rays against the visited
 * villa's geometry:
 *   - nearClip      something is closer to the eye than the camera's near plane can show (walls poke through)
 *   - seeThrough    the first surface a ray meets is a one-sided back face: the eye is inside a wall /
 *                   furniture, or a surface is missing its inner face (you see through it)
 *   - floor         the eye is not 1.6 m above the floor under it (floating / sunk)
 *   - headroom      the eye is in or just under a ceiling / stair soffit
 *   - stuck         a click route did not arrive
 *   - wrongFloor    arrived at another floor level than the hotspot's
 *   - wrongRoom     arrived in a different room than the hotspot's label
 *   - deadEnd       no other ring / stair button is visible from a hotspot (no way to move on)
 *   - cornerLeak    walking into a corner pushes the walker through a wall into another room
 * It also exposes gotoSpot / look / teleport for the visual (screenshot) tester.
 */
import * as THREE from 'three';
import { useTourStore } from '../store/useTourStore';
import { rigDebug, rigEvents } from '../scene/CameraRig';
import { getInteriorNav, getPlan, getSpots } from '../scene/interior/layout';
import type { Plan } from '../scene/interior/plan';

type Spot = NonNullable<ReturnType<typeof getSpots>>[number] & { label?: string; to?: string };

interface WalkState {
  mode: string;
  flight: unknown;
  nav: ReturnType<typeof getInteriorNav>;
  walk: {
    pos: THREE.Vector3;
    heading: number;
    pitch: number;
    fov: number;
    vel: THREE.Vector2;
    route: THREE.Vector3[];
    glide: unknown;
    snapHeading: number | null;
    vHeading: number;
    vPitch: number;
    keys: Set<string>;
  };
}

export interface Issue {
  villa: number;
  cls: number;
  type: string;
  where: string;
  floor: number;
  room: string;
  local: [number, number, number];
  detail: string;
}

const three = () => (window as unknown as { __three: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; gl: THREE.WebGLRenderer } }).__three;
const R = () => rigDebug.rig!.current as WalkState;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn: () => boolean, timeout = 15000, every = 50) {
  const t0 = performance.now();
  while (performance.now() - t0 < timeout) {
    if (fn()) return true;
    await sleep(every);
  }
  return false;
}

// ---- rays ---------------------------------------------------------------------------------------
const DIRS: THREE.Vector3[] = (() => {
  const out: THREE.Vector3[] = [];
  const n = 64;
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    out.push(new THREE.Vector3(Math.cos(g * i) * r, y, Math.sin(g * i) * r));
  }
  return out;
})();

function villaGroup(): THREE.Object3D | null {
  return three()?.scene.getObjectByName('active-villa') ?? null;
}
function villaMeshes(): THREE.Mesh[] {
  const g = villaGroup();
  const out: THREE.Mesh[] = [];
  if (!g) return out;
  const walk = (o: THREE.Object3D) => {
    if (o.name === 'interior-hotspots') return;
    if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
    o.children.forEach(walk);
  };
  walk(g);
  return out;
}

/** the visited villa's triangles in world space, bucketed in a 1 m grid (raycasts stay fast) */
interface TriIndex {
  pos: Float32Array; // 9 per tri
  nrm: Float32Array; // 3 per tri (geometric normal, world)
  flags: Uint8Array; // 1 = one-sided, 2 = transparent
  grid: Map<string, number[]>;
  stamp: Uint32Array;
  tick: number;
}
const CELL = 1;
function buildIndex(meshes: THREE.Mesh[]): TriIndex {
  const P: number[] = [];
  const F: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const im = new THREE.Matrix4();
  const mw = new THREE.Matrix4();
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    mw.copy(m.matrixWorld);
    if ((m as THREE.InstancedMesh).isInstancedMesh) {
      (m as THREE.InstancedMesh).getMatrixAt(0, im);
      mw.multiply(im);
    }
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
    const flag = (mat.side === THREE.FrontSide ? 1 : 0) | (mat.transparent ? 2 : 0);
    const pa = m.geometry.attributes.position;
    const idx = m.geometry.index;
    const n = idx ? idx.count : pa.count;
    for (let i = 0; i < n; i += 3) {
      const i0 = idx ? idx.getX(i) : i;
      const i1 = idx ? idx.getX(i + 1) : i + 1;
      const i2 = idx ? idx.getX(i + 2) : i + 2;
      a.fromBufferAttribute(pa, i0).applyMatrix4(mw);
      b.fromBufferAttribute(pa, i1).applyMatrix4(mw);
      c.fromBufferAttribute(pa, i2).applyMatrix4(mw);
      P.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      F.push(flag);
    }
  }
  const pos = new Float32Array(P);
  const nt = F.length;
  const nrm = new Float32Array(nt * 3);
  const grid = new Map<string, number[]>();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  for (let t = 0; t < nt; t++) {
    const o = t * 9;
    e1.set(pos[o + 3] - pos[o], pos[o + 4] - pos[o + 1], pos[o + 5] - pos[o + 2]);
    e2.set(pos[o + 6] - pos[o], pos[o + 7] - pos[o + 1], pos[o + 8] - pos[o + 2]);
    e1.cross(e2).normalize();
    nrm[t * 3] = e1.x;
    nrm[t * 3 + 1] = e1.y;
    nrm[t * 3 + 2] = e1.z;
    const lo = [0, 1, 2].map((k) => Math.floor(Math.min(pos[o + k], pos[o + 3 + k], pos[o + 6 + k]) / CELL));
    const hi = [0, 1, 2].map((k) => Math.floor(Math.max(pos[o + k], pos[o + 3 + k], pos[o + 6 + k]) / CELL));
    for (let x = lo[0]; x <= hi[0]; x++)
      for (let y = lo[1]; y <= hi[1]; y++)
        for (let z = lo[2]; z <= hi[2]; z++) {
          const k = `${x},${y},${z}`;
          const l = grid.get(k);
          if (l) l.push(t);
          else grid.set(k, [t]);
        }
  }
  return { pos, nrm, flags: new Uint8Array(F), grid, stamp: new Uint32Array(nt), tick: 0 };
}

/** triangles within `r` of a point */
function near(ix: TriIndex, o: THREE.Vector3, r: number): number[] {
  ix.tick++;
  const out: number[] = [];
  const x0 = Math.floor((o.x - r) / CELL), x1 = Math.floor((o.x + r) / CELL);
  const y0 = Math.floor((o.y - r) / CELL), y1 = Math.floor((o.y + r) / CELL);
  const z0 = Math.floor((o.z - r) / CELL), z1 = Math.floor((o.z + r) / CELL);
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++) {
        const l = ix.grid.get(`${x},${y},${z}`);
        if (!l) continue;
        for (const t of l)
          if (ix.stamp[t] !== ix.tick) {
            ix.stamp[t] = ix.tick;
            out.push(t);
          }
      }
  return out;
}

type Hit = { d: number; back: boolean; oneSided: boolean; transparent: boolean };
/** Möller–Trumbore against a triangle list; nearest hit within `far` */
function castTris(ix: TriIndex, tris: number[], o: THREE.Vector3, d: THREE.Vector3, far: number): Hit | null {
  const P = ix.pos;
  let best = far;
  let bt = -1;
  for (const t of tris) {
    const k = t * 9;
    const ax = P[k], ay = P[k + 1], az = P[k + 2];
    const e1x = P[k + 3] - ax, e1y = P[k + 4] - ay, e1z = P[k + 5] - az;
    const e2x = P[k + 6] - ax, e2y = P[k + 7] - ay, e2z = P[k + 8] - az;
    const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const tx = o.x - ax, ty = o.y - ay, tz = o.z - az;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (d.x * qx + d.y * qy + d.z * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const dist = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (dist > 1e-4 && dist < best) {
      best = dist;
      bt = t;
    }
  }
  if (bt < 0) return null;
  const n = ix.nrm;
  const back = n[bt * 3] * d.x + n[bt * 3 + 1] * d.y + n[bt * 3 + 2] * d.z > 0;
  return { d: best, back, oneSided: (ix.flags[bt] & 1) === 1, transparent: (ix.flags[bt] & 2) === 2 };
}

interface Probe {
  minD: number;
  seeThrough: number;
  seeThroughNear: number;
  floorD: number | null;
  upD: number | null;
}
const R_PROBE = 4;
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
function probe(ix: TriIndex, eye: THREE.Vector3): Probe {
  const tris = near(ix, eye, R_PROBE);
  let minD = Infinity;
  let seeThrough = 0;
  let seeThroughNear = Infinity;
  for (const d of DIRS) {
    const h = castTris(ix, tris, eye, d, R_PROBE);
    if (!h) continue;
    minD = Math.min(minD, h.d);
    if (h.back && h.oneSided && !h.transparent) {
      seeThrough++;
      seeThroughNear = Math.min(seeThroughNear, h.d);
    }
  }
  const down = castTris(ix, tris, eye, DOWN, R_PROBE);
  const up = castTris(ix, tris, eye, UP, R_PROBE);
  return { minD, seeThrough, seeThroughNear, floorD: down && !down.back ? down.d : down ? -down.d : null, upD: up ? up.d : null };
}

// ---- villa frame --------------------------------------------------------------------------------
function ctx() {
  const st = useTourStore.getState();
  const n = st.walkVilla;
  if (n == null) throw new Error('not in a villa');
  const v = st.data!.villaByNumber.get(n)!;
  const plan = getPlan(v.sizeClass)!;
  const nav = getInteriorNav(v)!;
  const g = villaGroup();
  if (!g) throw new Error('active villa not built');
  g.updateMatrixWorld(true);
  const toWorld = (x: number, y: number, z: number) => g.localToWorld(new THREE.Vector3(x, y, z));
  const toLocal = (p: THREE.Vector3) => g.worldToLocal(p.clone());
  return { v, plan, nav, g, toWorld, toLocal };
}

function roomNameAt(_plan: Plan, nav: ReturnType<typeof getInteriorNav>, feet: THREE.Vector3) {
  return nav?.room(feet) ?? null;
}

// ---- driving the walker -------------------------------------------------------------------------
async function enter(villa: number) {
  const st = useTourStore.getState();
  st.enterVilla(villa, 'g');
  const ok = await waitFor(() => {
    const r = R();
    return r.mode === 'walk' && !r.flight && !!villaGroup() && !!getSpots(st.data!.villaByNumber.get(villa)!.sizeClass);
  }, 20000);
  if (!ok) throw new Error(`could not enter villa ${villa}`);
  await waitFor(() => !R().walk.route.length && R().walk.vel.length() < 0.05, 15000);
  await sleep(300);
}

function look(headingDeg: number, pitchDeg = 0) {
  const w = R().walk;
  w.heading = THREE.MathUtils.degToRad(headingDeg);
  w.pitch = THREE.MathUtils.degToRad(pitchDeg);
  w.snapHeading = null;
  w.vHeading = 0;
  w.vPitch = 0;
}

/** put the walker's feet at a villa-local plan point (walls / furniture push it out as in a walk) */
function teleport(x: number, z: number, floor: number) {
  const { plan, toWorld } = ctx();
  const w = R().walk;
  const p = toWorld(x, plan.levels[floor], z);
  w.route = [];
  w.glide = null;
  w.vel.set(0, 0);
  w.pos.copy(p);
}

function spotList(): Spot[] {
  const { v } = ctx();
  return (getSpots(v.sizeClass) ?? []) as Spot[];
}

/** click a hotspot the way the ring / stair button does; resolves when the walker has arrived */
async function gotoSpot(id: string, onStep?: (eye: THREE.Vector3) => void) {
  const { plan, toWorld } = ctx();
  const spots = spotList();
  const s0 = spots.find((s) => s.id === id);
  if (!s0) throw new Error(`no spot ${id}`);
  const s = s0.to ? spots.find((q) => q.id === s0.to) ?? s0 : s0;
  const feet = toWorld(s.x, plan.levels[s.floor], s.z);
  const lk = toWorld(s.lookX, plan.levels[s.floor], s.lookZ);
  rigEvents.goTo(feet, lk);
  const w = R().walk;
  const started = w.route.length > 0;
  let last = performance.now();
  const ok = await waitFor(() => {
    if (onStep && performance.now() - last > 120) {
      last = performance.now();
      onStep(new THREE.Vector3(w.pos.x, w.pos.y + 1.6, w.pos.z));
    }
    return !w.route.length && w.vel.length() < 0.03 && w.snapHeading == null;
  }, 25000, 16);
  await sleep(120);
  return { ok, started, target: s, feet };
}

// ---- the test run -------------------------------------------------------------------------------
async function testVilla(villa: number, opts: { corners?: boolean } = {}): Promise<Issue[]> {
  const issues: Issue[] = [];
  await enter(villa);
  const { v, plan, nav, toLocal, toWorld } = ctx();
  const meshes = buildIndex(villaMeshes());
  const tri = meshes.flags.length;
  console.info(`[houseQA] villa ${villa} (V${v.sizeClass} ${v.facing}) tris=${tri}`);
  const seen = new Set<string>();
  const add = (type: string, where: string, feetWorld: THREE.Vector3, detail: string) => {
    const l = toLocal(feetWorld);
    const rm = roomNameAt(plan, nav, feetWorld);
    const key = `${type}|${rm?.floor}|${rm?.name}|${l.x.toFixed(1)}|${l.z.toFixed(1)}`;
    if (seen.has(key)) return;
    seen.add(key);
    issues.push({
      villa,
      cls: v.sizeClass,
      type,
      where,
      floor: rm?.floor ?? -1,
      room: rm?.name ?? 'outside rooms',
      local: [+l.x.toFixed(2), +l.y.toFixed(2), +l.z.toFixed(2)],
      detail,
    });
  };
  const check = (where: string, eye: THREE.Vector3, indoor: boolean, expectFloor = true) => {
    const p = probe(meshes, eye);
    const feet = eye.clone();
    feet.y -= 1.6;
    if (p.minD < 0.12) add('nearClip', where, feet, `surface ${p.minD.toFixed(3)} m from the eye (near plane 0.08)`);
    if (p.seeThrough > 0) add('seeThrough', where, feet, `${p.seeThrough}/64 rays hit a one-sided back face first (nearest ${p.seeThroughNear.toFixed(2)} m)`);
    if (expectFloor) {
      if (p.floorD == null) add('floor', where, feet, 'no floor under the eye');
      else if (p.floorD < 0) add('floor', where, feet, `floor below is a back face at ${(-p.floorD).toFixed(2)} m`);
      else if (Math.abs(p.floorD - 1.6) > (nav.room(feet)?.name === 'Staircase' ? 0.25 : 0.15)) add('floor', where, feet, `eye is ${p.floorD.toFixed(2)} m above the surface below (expected 1.60)`);
    }
    if (indoor && p.upD != null && p.upD < 0.3) add('headroom', where, feet, `ceiling ${p.upD.toFixed(2)} m above the eye`);
  };

  const spots = spotList();
  // floor by floor, upwards (enter → ground floor rooms → stairs → … → roof terrace), then back down to the door
  const order = [...spots].sort((a, b) => a.floor - b.floor || (a.kind === 'room' ? 0 : 1) - (b.kind === 'room' ? 0 : 1));
  const w = R().walk;
  for (const s of order) {
    const from = w.pos.clone();
    const res = await gotoSpot(s.id, (eye) => {
      const indoor = nav.indoors(new THREE.Vector3(eye.x, eye.y - 1.6, eye.z));
      check(`route → ${s.id} (${s.label})`, eye, indoor);
    });
    const feet = w.pos.clone();
    const target = res.feet;
    const dist = Math.hypot(feet.x - target.x, feet.z - target.z);
    const t = res.target;
    if (!res.started && from.distanceTo(target) > 0.4) add('stuck', `click ${s.id}`, from, `no route from here to "${s.label}" (${s.id})`);
    else if (!res.ok || dist > 0.35) add('stuck', `click ${s.id}`, feet, `stopped ${dist.toFixed(2)} m short of "${s.label}" (${s.id})`);
    if (Math.abs(feet.y - plan.levels[t.floor]) > 0.08) add('wrongFloor', `click ${s.id}`, feet, `feet at y=${feet.y.toFixed(2)} vs floor level ${plan.levels[t.floor]}`);
    const rm = nav.room(feet);
    if (t.kind === 'room' && rm && t.label && !t.id.includes('.x') && rm.name !== t.label) add('wrongRoom', `click ${s.id}`, feet, `arrived in "${rm.name}" for "${t.label}"`);
    const eye = new THREE.Vector3(feet.x, feet.y + 1.6, feet.z);
    check(`at ${t.id} (${t.label})`, eye, nav.indoors(feet));
    // something to click next (rings refresh every 5 frames)
    await sleep(150);
    const hs = three().scene.getObjectByName('interior-hotspots');
    const visible = hs ? hs.children.filter((c) => c.visible).length : 0;
    if (!visible) add('deadEnd', `at ${t.id}`, feet, `no hotspot ring visible from "${t.label}"`);
  }

  // every corner (and wall middle) of every room, walked into from the room's own ring (as a
  // visitor with the keys would: walls and furniture stop the walker on the way)
  if (opts.corners !== false) {
    const spotsNow = spotList();
    for (const room of plan.rooms) {
      if (room.kind === 'stair' || room.kind === 'lift') continue;
      if (room.kind === 'out' && room.floor === 0) continue;
      room.rects.forEach((r, i) => {
        if (Math.min(r.x1 - r.x0, r.z1 - r.z0) < 0.6) return; // a sliver: solid wall mass
        const start = spotsNow.find((q) => q.id.startsWith(`${room.id}#${i}.`));
        if (!start) return;
        const y = plan.levels[room.floor];
        const xs = [r.x0 + 0.02, (r.x0 + r.x1) / 2, r.x1 - 0.02];
        const zs = [r.z0 + 0.02, (r.z0 + r.z1) / 2, r.z1 - 0.02];
        for (const x of xs)
          for (const z of zs) {
            const p = toWorld(start.x, y, start.z);
            const goal = toWorld(x, y, z);
            for (let k = 0; k < 120; k++) {
              const dx = goal.x - p.x;
              const dz = goal.z - p.z;
              const d = Math.hypot(dx, dz);
              if (d < 0.05) break;
              const bx = p.x;
              const bz = p.z;
              p.x += (dx / d) * Math.min(0.08, d);
              p.z += (dz / d) * Math.min(0.08, d);
              nav.collide(p, true);
              if (Math.hypot(p.x - bx, p.z - bz) < 0.01) break; // blocked
            }
            p.y = nav.groundY(p.x, p.z, y);
            const lbl = `${room.name || 'Passage'}#${i} towards (${x.toFixed(1)}, ${z.toFixed(1)})`;
            const back = nav.room(p);
            const name = room.name || 'Passage';
            if (!back || back.floor !== room.floor) add('cornerLeak', lbl, p, `walked out of "${name}" to "${back?.name ?? 'outside'}" (floor ${back?.floor ?? '-'})`);
            check(lbl, new THREE.Vector3(p.x, p.y + 1.6, p.z), room.kind !== 'out');
          }
      });
    }
  }
  return issues;
}

async function run(villas: number[], opts: { corners?: boolean } = {}) {
  const all: Issue[] = [];
  const t0 = performance.now();
  for (const n of villas) {
    try {
      all.push(...(await testVilla(n, opts)));
    } catch (e) {
      all.push({ villa: n, cls: 0, type: 'error', where: 'run', floor: -1, room: '', local: [0, 0, 0], detail: String(e) });
    }
  }
  const summary: Record<string, number> = {};
  for (const i of all) summary[i.type] = (summary[i.type] ?? 0) + 1;
  const out = { villas, seconds: Math.round((performance.now() - t0) / 1000), summary, issues: all };
  (window as unknown as { __houseQAReport: unknown }).__houseQAReport = out;
  console.info('[houseQA] done', summary);
  return out;
}

/** one representative villa per typology and facing (for size classes / plot stretch) */
function representatives(): number[] {
  const d = useTourStore.getState().data!;
  const pick = new Map<string, number>();
  for (const v of d.villas) {
    const k = `${v.sizeClass}${v.facing}`;
    if (!pick.has(k)) pick.set(k, v.villaNumber);
  }
  return [...pick.values()];
}

const api = {
  run,
  testVilla,
  enter,
  gotoSpot: (id: string) => gotoSpot(id),
  look,
  teleport,
  spots: () => spotList().map((s) => ({ id: s.id, kind: s.kind, floor: s.floor, label: s.label, x: +s.x.toFixed(2), z: +s.z.toFixed(2) })),
  rooms: () => {
    const { plan } = ctx();
    return plan.rooms.map((r) => ({ id: r.id, name: r.name, kind: r.kind, floor: r.floor, rects: r.rects }));
  },
  state: () => {
    const r = R();
    const { toLocal, nav } = ctx();
    const l = toLocal(r.walk.pos);
    return { mode: r.mode, local: [l.x, l.y, l.z].map((n) => +n.toFixed(2)), room: nav.room(r.walk.pos), heading: +THREE.MathUtils.radToDeg(r.walk.heading).toFixed(1), pitch: +THREE.MathUtils.radToDeg(r.walk.pitch).toFixed(1) };
  },
  probeHere: () => {
    const c = three().camera.position.clone();
    return probe(buildIndex(villaMeshes()), c);
  },
  representatives,
};
(window as unknown as { __houseQA: typeof api }).__houseQA = api;
export {};
