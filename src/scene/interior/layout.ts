import { Vector3 } from 'three';
import type { SizeClass, VillaRecord, VillaSpot } from '../../types/serenity';
import { useTourStore } from '../../store/useTourStore';
import { ARCHETYPE_DIMS } from '../arch/villaArchetype';
import { villaScale } from '../arch/villaPlacement';
import type { EyePose, InteriorNav } from './nav';
import { SIDES, buildPlan, sideSeg, subtract, type Plan, type Rect, type Wall } from './plan';

const EYE = 1.6;
const RADIUS = 0.28;
const STEP = 0.5;

const planCache = new Map<SizeClass, Plan>();

/** Indicative interior plan of a size class (cached). */
export function getPlan(cls: SizeClass): Plan | null {
  const hit = planCache.get(cls);
  if (hit) return hit;
  const fp = useTourStore.getState().data?.floorplans.plans[String(cls)];
  if (!fp) return null;
  const p = buildPlan(cls, fp);
  planCache.set(cls, p);
  return p;
}

/** Collision walls of a plan (villa-local, unscaled): room sides minus doors, plus stair walls. */
export function planWalls(p: Plan): Wall[] {
  const out: Wall[] = [...p.walls];
  for (const room of p.rooms) {
    if (room.kind === 'out' && room.floor === 0) continue; // the car porch is open
    const y0 = p.levels[room.floor];
    const y1 = room.kind === 'out' ? y0 + 1.1 : p.ceilings[room.floor];
    room.rects.forEach((r, i) => {
      for (const s of SIDES) {
        const seg = sideSeg(r, s);
        const cuts = p.gaps.filter((g) => g.room === room.id && g.rect === i && g.side === s).map((g) => [g.t0, g.t1] as [number, number]);
        for (const [t0, t1] of subtract(seg.t0, seg.t1, cuts)) {
          out.push(seg.axis === 'x' ? { x0: seg.line, z0: t0, x1: seg.line, z1: t1, y0, y1 } : { x0: t0, z0: seg.line, x1: t1, z1: seg.line, y0, y1 });
        }
      }
    });
  }
  return out;
}

const inRect = (r: Rect, x: number, z: number, m = 0) => x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m;

const navCache = new Map<number, InteriorNav>();

/** furniture footprints per size class (villa-local, from the interior builder), for walking collisions */
const furnitureByClass = new Map<SizeClass, { floor: number; x0: number; z0: number; x1: number; z1: number }[]>();
export function setFurniture(cls: SizeClass, boxes: { floor: number; x0: number; z0: number; x1: number; z1: number }[]) {
  furnitureByClass.set(cls, boxes);
}
/** floor hotspots per size class (villa-local, from the interior builder), for clicks on a room */
type SpotRef = { id: string; kind: string; floor: number; x: number; z: number; lookX: number; lookZ: number };
const spotsByClass = new Map<SizeClass, SpotRef[]>();
export function setSpots(cls: SizeClass, spots: SpotRef[]) {
  spotsByClass.set(cls, spots);
}
/** (QA) the floor hotspots / furniture footprints of a size class, once its interior is built */
export const getSpots = (cls: SizeClass) => spotsByClass.get(cls);
export const getFurniture = (cls: SizeClass) => furnitureByClass.get(cls);
/** walker radius against furniture (a little tighter than against walls) */
const FURN_RADIUS = 0.22;

/** Interior navigation for a villa, in world space. */
export function getInteriorNav(v: VillaRecord): InteriorNav | null {
  const hit = navCache.get(v.villaNumber);
  if (hit) return hit;
  const p = getPlan(v.sizeClass);
  if (!p) return null;
  const nav = makeNav(v, p);
  navCache.set(v.villaNumber, nav);
  return nav;
}

function makeNav(v: VillaRecord, p: Plan): InteriorNav {
  const [sx, sz] = villaScale(v, ARCHETYPE_DIMS[v.sizeClass]);
  const c = Math.cos(v.rotationY);
  const s = Math.sin(v.rotationY);
  const [px, pz] = v.positionXZ;
  // world ↔ villa-local (unscaled plan coordinates)
  const toLocal = (x: number, z: number): [number, number] => {
    const dx = x - px;
    const dz = z - pz;
    return [(dx * c - dz * s) / sx, (dx * s + dz * c) / sz];
  };
  const toWorld = (x: number, z: number): [number, number] => {
    const X = x * sx;
    const Z = z * sz;
    return [px + X * c + Z * s, pz - X * s + Z * c];
  };
  // collision runs in scaled local space (rigid to world)
  const walls = planWalls(p).map((w) => ({ ...w, x0: w.x0 * sx, x1: w.x1 * sx, z0: w.z0 * sz, z1: w.z1 * sz }));
  const { levels } = p;
  const S = p.stair.rect;
  const xm = S.x0 + p.stair.sw / 2;
  const zLand = S.z0 + p.stair.landing;
  const run = S.z1 - zLand;

  const floorOf = (y: number) => {
    let best = 0;
    for (let i = 1; i < levels.length; i++) if (Math.abs(y - levels[i]) < Math.abs(y - levels[best])) best = i;
    return best;
  };

  const groundLocal = (x: number, z: number, y: number) => {
    const cands: number[] = [];
    if (inRect(S, x, z)) {
      for (let k = 0; k < levels.length - 1; k++) {
        const L0 = levels[k];
        const L1 = levels[k + 1];
        const mid = p.stair.mids[k];
        if (z <= zLand) cands.push(mid);
        else if (x >= xm) cands.push(L0 + ((S.z1 - z) / run) * (mid - L0));
        else cands.push(mid + ((z - zLand) / run) * (L1 - mid));
      }
    } else {
      for (const room of p.rooms) {
        if (room.kind === 'stair' || room.kind === 'lift') continue;
        if (!room.rects.some((r) => inRect(r, x, z, 0.02))) continue;
        cands.push(room.kind === 'out' && room.floor === 0 ? 0.17 : levels[room.floor]);
      }
      cands.push(0.12); // garden
    }
    const ok = cands.filter((h) => h <= y + STEP);
    return ok.length ? Math.max(...ok) : Math.min(...cands);
  };

  const roomAt = (x: number, z: number, y: number) => {
    const f = floorOf(y);
    if (inRect(S, x, z)) return { room: p.rooms.find((r) => r.kind === 'stair' && r.floor === f)!, rect: 0, f };
    for (const room of p.rooms) {
      if (room.floor !== f || room.kind === 'lift') continue;
      const i = room.rects.findIndex((r) => inRect(r, x, z));
      if (i >= 0) return { room, rect: i, f };
    }
    return null;
  };

  // ---- route graph: nodes are `${room}#${rect}` and 'out'
  const adj = new Map<string, { to: string; pts: [number, number][] }[]>();
  const edge = (a: string, b: string, pts: [number, number][]) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push({ to: b, pts });
    adj.get(b)!.push({ to: a, pts: [...pts].reverse() });
  };
  for (const l of p.links) edge(l.a, l.b, l.pts);
  const stairNode = (f: number) => `${p.rooms.find((r) => r.kind === 'stair' && r.floor === f)!.id}#0`;

  const nodeOf = (x: number, z: number, y: number) => {
    const hit = roomAt(x, z, y);
    if (!hit) return 'out';
    if (hit.room.kind === 'stair') {
      // on the stair: continue from the passage in front of it on the nearest floor
      const sn = stairNode(hit.f);
      const l = p.links.find((k) => k.a === sn || k.b === sn);
      return l ? (l.a === sn ? l.b : l.a) : 'out';
    }
    return `${hit.room.id}#${hit.rect}`;
  };

  const bfs = (from: string, to: string) => {
    const prev = new Map<string, { n: string; pts: [number, number][] }>();
    const seen = new Set([from]);
    const q = [from];
    while (q.length) {
      const n = q.shift()!;
      if (n === to) break;
      for (const e of adj.get(n) ?? []) {
        if (seen.has(e.to)) continue;
        seen.add(e.to);
        prev.set(e.to, { n, pts: e.pts });
        q.push(e.to);
      }
    }
    if (from !== to && !prev.has(to)) return null;
    const pts: RoutePt[] = [];
    let n = to;
    while (n !== from) {
      const pr = prev.get(n)!;
      // points of a link within one floor can be re-planned around furniture; stair flights can't
      const fa = nodeFloor(pr.n);
      const fb = nodeFloor(n);
      const f = fa === fb ? fa : -1;
      pts.unshift(...pr.pts.map(([x, z]) => [x, z, f] as RoutePt));
      n = pr.n;
    }
    return pts;
  };

  // ---- route planning around furniture and wall ends (occupancy grid per floor, scaled local m)
  const nodeFloor = (node: string) => {
    if (node === 'out') return 0;
    const id = node.split('#')[0];
    return p.rooms.find((r) => r.id === id)?.floor ?? -1;
  };
  const grids = new Map<string, Grid>();
  /** occupancy grid of a floor; `tight`: furniture clearance cut down (a narrow squeeze past a bed) */
  const gridFor = (f: number, tight = false): Grid | null => {
    const key = `${f}${tight ? 't' : ''}`;
    const hit = grids.get(key);
    if (hit) return hit;
    const furn = furnitureByClass.get(p.cls);
    if (!furn) return null; // the interior is not built yet
    const g = buildGrid(p, f, sx, sz, walls, furn, tight ? 0.14 : FURN_CLEAR);
    grids.set(key, g);
    return g;
  };
  /** expands a door-to-door polyline (plan-local) into a walk that keeps clear of furniture and wall ends */
  const plan2 = (start: RoutePt, pts: RoutePt[]): [number, number][] => {
    const out: [number, number][] = [];
    let prev = start;
    for (const q of pts) {
      const f = prev[2] === q[2] ? q[2] : -1;
      let seg: [number, number][] | null = null;
      if (f >= 0) {
        // clear of furniture by a comfortable margin; else squeeze past; else (no way round) straight
        for (const tight of [false, true]) {
          const g = gridFor(f, tight);
          if (!g) break;
          seg = findPath(g, prev[0] * sx, prev[1] * sz, q[0] * sx, q[1] * sz);
          if (seg !== FAILED) break;
        }
        if (seg === FAILED) seg = null;
      }
      if (seg) for (const [X, Z] of seg) out.push([X / sx, Z / sz]);
      out.push([q[0], q[1]]);
      prev = q;
    }
    return out;
  };

  const pose = (spot: VillaSpot): EyePose => {
    const k = p.key;
    const mk = (f: number, ex: number, ez: number, lx: number, ly: number, lz: number): EyePose => {
      const [wx, wz] = toWorld(ex, ez);
      const [tx, tz] = toWorld(lx, lz);
      return { eye: [wx, levels[f] + EYE, wz], look: [tx, levels[f] + ly, tz], fov: 80 };
    };
    const cx = (r: Rect) => (r.x0 + r.x1) / 2;
    switch (spot) {
      case 'f1':
        return mk(1, cx(k.lounge), k.lounge.z0 + 0.8, cx(k.lounge), 1.3, k.zf + 6);
      case 'f2':
        return mk(2, cx(k.hall), k.hall.z0 + 1.0, cx(k.hall), 1.3, k.zf + 6);
      case 'balcony':
        return mk(1, cx(k.balcony), k.balcony.z0 + 0.45, cx(k.balcony), 0.9, k.zf + 14);
      case 'terrace':
        return mk(2, cx(k.terrace), k.terrace.z0 + 0.5, cx(k.terrace), 0.9, k.zf + 14);
      case 'roof':
        return mk(3, (k.roof.x0 + k.roof.x1) / 2, k.roof.z0 + 1.2, (k.roof.x0 + k.roof.x1) / 2, 0.6, k.zf + 16);
      case 'g':
      default: {
        const liv = k.living ?? k.foyer;
        return mk(0, cx(k.foyer), k.foyer.z1 - 0.9, cx(liv), 1.2, (liv.z0 + liv.z1) / 2);
      }
    }
  };

  const plotHalf = [p.W / 2, p.D / 2];

  return {
    villa: v,
    contains(x, z) {
      const [lx, lz] = toLocal(x, z);
      return Math.abs(lx) <= plotHalf[0] && Math.abs(lz) <= plotHalf[1];
    },
    groundY(x, z, y) {
      const [lx, lz] = toLocal(x, z);
      return groundLocal(lx, lz, y);
    },
    collide(pos: Vector3, furniture = true) {
      const [lx, lz] = toLocal(pos.x, pos.z);
      let X = lx * sx;
      let Z = lz * sz;
      // furniture (not on the stair): push out of the nearest box edge
      const boxes = furniture && !inRect(S, lx, lz) ? furnitureByClass.get(p.cls) : undefined;
      if (boxes) {
        const f = floorOf(pos.y);
        for (const b of boxes) {
          if (b.floor !== f) continue;
          const x0 = b.x0 * sx - FURN_RADIUS;
          const x1 = b.x1 * sx + FURN_RADIUS;
          const z0 = b.z0 * sz - FURN_RADIUS;
          const z1 = b.z1 * sz + FURN_RADIUS;
          if (X <= x0 || X >= x1 || Z <= z0 || Z >= z1) continue;
          const push = [X - x0, x1 - X, Z - z0, z1 - Z];
          const k = push.indexOf(Math.min(...push));
          if (k === 0) X = x0;
          else if (k === 1) X = x1;
          else if (k === 2) Z = z0;
          else Z = z1;
        }
      }
      const yb = pos.y + 0.3;
      const yt = pos.y + 1.7;
      for (let it = 0; it < 2; it++) {
        for (const w of walls) {
          if (w.y1 <= yb || w.y0 >= yt) continue;
          const ex = w.x1 - w.x0;
          const ez = w.z1 - w.z0;
          const l2 = ex * ex + ez * ez || 1e-6;
          const t = Math.max(0, Math.min(1, ((X - w.x0) * ex + (Z - w.z0) * ez) / l2));
          const qx = w.x0 + ex * t;
          const qz = w.z0 + ez * t;
          const dx = X - qx;
          const dz = Z - qz;
          const d = Math.hypot(dx, dz);
          if (d < RADIUS) {
            const nx = d > 1e-5 ? dx / d : -ez / Math.sqrt(l2);
            const nz = d > 1e-5 ? dz / d : ex / Math.sqrt(l2);
            X = qx + nx * RADIUS;
            Z = qz + nz * RADIUS;
          }
        }
      }
      const [wx, wz] = toWorld(X / sx, Z / sz);
      pos.x = wx;
      pos.z = wz;
    },
    indoors(pos) {
      const [lx, lz] = toLocal(pos.x, pos.z);
      const hit = roomAt(lx, lz, pos.y);
      return !!hit && hit.room.kind !== 'out';
    },
    frontDoor: (() => {
      const [wx, wz] = toWorld(p.key.doorX, p.key.zf + 1.1);
      return new Vector3(wx, 0, wz);
    })(),
    room(pos) {
      const [lx, lz] = toLocal(pos.x, pos.z);
      const hit = roomAt(lx, lz, pos.y);
      if (!hit) return null;
      const name = hit.room.kind === 'stair' ? 'Staircase' : hit.room.name || 'Passage';
      return { floor: hit.f, name };
    },
    spotFor(pos) {
      const [lx, lz] = toLocal(pos.x, pos.z);
      const hit = roomAt(lx, lz, pos.y);
      const spots = spotsByClass.get(p.cls);
      if (!hit || !spots || hit.room.kind === 'stair') return null;
      let best: SpotRef | null = null;
      let bd = Infinity;
      for (const sp of spots) {
        if (sp.kind !== 'room' || sp.floor !== hit.f || !sp.id.startsWith(`${hit.room.id}#`)) continue;
        const d = Math.hypot((sp.x - lx) * sx, (sp.z - lz) * sz);
        if (d < bd) {
          bd = d;
          best = sp;
        }
      }
      if (!best) return null;
      const y = levels[hit.f];
      const [fx, fz] = toWorld(best.x, best.z);
      const [tx, tz] = toWorld(best.lookX, best.lookZ);
      return { feet: new Vector3(fx, y, fz), look: new Vector3(tx, y, tz) };
    },
    route(from, to) {
      const [fx, fz] = toLocal(from.x, from.z);
      const [tx, tz] = toLocal(to.x, to.z);
      const pts = bfs(nodeOf(fx, fz, from.y), nodeOf(tx, tz, to.y));
      if (!pts) return [];
      const inStair = (x: number, z: number) => inRect(S, x, z);
      const f0 = inStair(fx, fz) ? -1 : floorOf(from.y);
      const f1 = inStair(tx, tz) ? -1 : floorOf(to.y);
      const walk = plan2([fx, fz, f0], [...pts, [tx, tz, f1]]);
      return walk.map(([x, z]) => {
        const [wx, wz] = toWorld(x, z);
        return new Vector3(wx, 0, wz);
      });
    },
    pose,
  };
}

// ---------------------------------------------------------------------------------------------
// route planning grid
// ---------------------------------------------------------------------------------------------
type RoutePt = [number, number, number]; // plan-local x, z, floor (-1: on a stair / between floors)

interface Grid {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  /** 1 = blocked */
  cell: Uint8Array;
}
const CELL = 0.1;
/** clearance kept from walls (a little over the collision radius) and from furniture */
const WALL_CLEAR = 0.3;
const FURN_CLEAR = 0.3;

function buildGrid(
  p: Plan,
  f: number,
  sx: number,
  sz: number,
  walls: Wall[],
  furn: { floor: number; x0: number; z0: number; x1: number; z1: number }[],
  furnClear = FURN_CLEAR,
): Grid {
  const x0 = (-p.W / 2) * sx - 1;
  const z0 = (-p.D / 2) * sz - 1;
  const nx = Math.ceil((p.W * sx + 2) / CELL);
  const nz = Math.ceil((p.D * sz + 2) / CELL);
  const cell = new Uint8Array(nx * nz).fill(1);
  const S = p.stair.rect;
  const L = p.levels[f];
  // walkable: inside a room of this floor (not the stair or lift)
  for (const room of p.rooms) {
    if (room.floor !== f || room.kind === 'stair' || room.kind === 'lift') continue;
    for (const r of room.rects) fill(r.x0 * sx, r.z0 * sz, r.x1 * sx, r.z1 * sz, 0);
  }
  if (f === 0) fill(x0, (p.key.zf + 0.2) * sz, x0 + nx * CELL, z0 + nz * CELL, 0); // the garden in front
  // walls at body height on this floor
  for (const w of walls) {
    if (w.y1 <= L + 0.3 || w.y0 >= L + 1.7) continue;
    const ex = w.x1 - w.x0;
    const ez = w.z1 - w.z0;
    const l2 = ex * ex + ez * ez || 1e-6;
    const bx0 = Math.min(w.x0, w.x1) - WALL_CLEAR;
    const bx1 = Math.max(w.x0, w.x1) + WALL_CLEAR;
    const bz0 = Math.min(w.z0, w.z1) - WALL_CLEAR;
    const bz1 = Math.max(w.z0, w.z1) + WALL_CLEAR;
    forCells(bx0, bz0, bx1, bz1, (i, X, Z) => {
      const t = Math.max(0, Math.min(1, ((X - w.x0) * ex + (Z - w.z0) * ez) / l2));
      if (Math.hypot(X - (w.x0 + ex * t), Z - (w.z0 + ez * t)) < WALL_CLEAR) cell[i] = 1;
    });
  }
  // furniture (not on the stair)
  for (const b of furn) {
    if (b.floor !== f) continue;
    if (b.x1 > S.x0 && b.x0 < S.x1 && b.z1 > S.z0 && b.z0 < S.z1) continue;
    fill(b.x0 * sx - furnClear, b.z0 * sz - furnClear, b.x1 * sx + furnClear, b.z1 * sz + furnClear, 1);
  }
  return { x0, z0, nx, nz, cell };

  function forCells(ax: number, az: number, bx: number, bz: number, fn: (i: number, X: number, Z: number) => void) {
    const i0 = Math.max(0, Math.floor((ax - x0) / CELL));
    const i1 = Math.min(nx - 1, Math.floor((bx - x0) / CELL));
    const j0 = Math.max(0, Math.floor((az - z0) / CELL));
    const j1 = Math.min(nz - 1, Math.floor((bz - z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * nx + i, x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL);
  }
  function fill(ax: number, az: number, bx: number, bz: number, v: number) {
    forCells(ax, az, bx, bz, (i, X, Z) => {
      if (X >= ax && X <= bx && Z >= az && Z <= bz) cell[i] = v;
    });
  }
}

/** findPath: no way round on this grid */
const FAILED: [number, number][] = [];
/**
 * Detour (scaled local metres, without the end points) from a to b around blocked cells: null when
 * the straight line is already clear, FAILED when there is no way round.
 */
function findPath(g: Grid, ax: number, az: number, bx: number, bz: number): [number, number][] | null {
  const { nx, nz, cell } = g;
  const ci = (X: number) => Math.min(nx - 1, Math.max(0, Math.floor((X - g.x0) / CELL)));
  const cj = (Z: number) => Math.min(nz - 1, Math.max(0, Math.floor((Z - g.z0) / CELL)));
  const free = (i: number, j: number) => cell[j * nx + i] === 0;
  // the end points themselves may sit inside a clearance band (a hotspot near a wall, a door
  // point): those cells, and a short lead-in around them, count as free
  const near = (i: number, j: number, ei: number, ej: number) => Math.abs(i - ei) <= 2 && Math.abs(j - ej) <= 2;
  const si = ci(ax), sj = cj(az), ti = ci(bx), tj = cj(bz);
  const ok = (i: number, j: number) => free(i, j) || near(i, j, si, sj) || near(i, j, ti, tj);
  const sight = (i0: number, j0: number, i1: number, j1: number) => {
    const n = Math.max(Math.abs(i1 - i0), Math.abs(j1 - j0)) * 2 + 1;
    for (let k = 0; k <= n; k++) {
      const i = Math.round(i0 + ((i1 - i0) * k) / n);
      const j = Math.round(j0 + ((j1 - j0) * k) / n);
      if (!ok(i, j)) return false;
    }
    return true;
  };
  if (sight(si, sj, ti, tj)) return null;
  // A* (8-connected)
  const N = nx * nz;
  const gs = new Float32Array(N).fill(Infinity);
  const from = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const fsc = new Float32Array(N);
  // binary min-heap of cells by f-score
  const heap: number[] = [];
  const hpush = (c: number) => {
    heap.push(c);
    let i = heap.length - 1;
    while (i > 0) {
      const pa = (i - 1) >> 1;
      if (fsc[heap[pa]] <= fsc[heap[i]]) break;
      [heap[pa], heap[i]] = [heap[i], heap[pa]];
      i = pa;
    }
  };
  const hpop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && fsc[heap[l]] < fsc[heap[m]]) m = l;
        if (r < heap.length && fsc[heap[r]] < fsc[heap[m]]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const h = (i: number, j: number) => Math.hypot(i - ti, j - tj);
  const s0 = sj * nx + si;
  const t0 = tj * nx + ti;
  gs[s0] = 0;
  fsc[s0] = h(si, sj);
  hpush(s0);
  let found = false;
  let guard = 0;
  while (heap.length && guard++ < 200000) {
    const cur = hpop();
    if (cur === t0) {
      found = true;
      break;
    }
    if (closed[cur]) continue;
    closed[cur] = 1;
    const i = cur % nx;
    const j = (cur - i) / nx;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ii = i + di;
        const jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz || !ok(ii, jj)) continue;
        if (di && dj && (!ok(i + di, j) || !ok(i, j + dj))) continue; // no corner cutting
        const nIdx = jj * nx + ii;
        if (closed[nIdx]) continue;
        const ng = gs[cur] + (di && dj ? Math.SQRT2 : 1);
        if (ng < gs[nIdx]) {
          gs[nIdx] = ng;
          from[nIdx] = cur;
          fsc[nIdx] = ng + h(ii, jj);
          hpush(nIdx);
        }
      }
  }
  if (!found) return FAILED;
  const chain: [number, number][] = [];
  for (let c = t0; c !== -1; c = from[c]) chain.unshift([c % nx, Math.floor(c / nx)]);
  // string-pull: keep only the corners needed for clear sight lines
  const keep: [number, number][] = [];
  let a: [number, number] = [si, sj];
  let k = 1;
  while (k < chain.length) {
    let far = k;
    while (far + 1 < chain.length && sight(a[0], a[1], chain[far + 1][0], chain[far + 1][1])) far++;
    if (far === chain.length - 1) break;
    keep.push(chain[far]);
    a = chain[far];
    k = far + 1;
  }
  return keep.map(([i, j]) => [g.x0 + (i + 0.5) * CELL, g.z0 + (j + 0.5) * CELL]);
}
