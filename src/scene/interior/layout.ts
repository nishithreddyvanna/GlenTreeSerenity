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
    const pts: [number, number][] = [];
    let n = to;
    while (n !== from) {
      const pr = prev.get(n)!;
      pts.unshift(...pr.pts);
      n = pr.n;
    }
    return pts;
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
      return [...pts, [tx, tz] as [number, number]].map(([x, z]) => {
        const [wx, wz] = toWorld(x, z);
        return new Vector3(wx, 0, wz);
      });
    },
    pose,
  };
}
