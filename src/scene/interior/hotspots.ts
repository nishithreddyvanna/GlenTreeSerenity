import type { Plan, Rect, Room, Wall } from './plan';
import { planWalls } from './layout';
import type { Box2 } from './kit/ctx';

/**
 * Hotspots: the spots a visitor can click to move around inside the villa (villa-local, plan
 * coordinates). Each usable room gets one (two in a large room) on clear floor — away from the
 * furniture, with a straight, clear line from the room's doorways — and a direction to face. The
 * stair gets an "up" / "down" pair in the passage in front of it, and the main door an "enter"
 * spot on the garden side.
 */
export interface Hotspot {
  id: string;
  kind: 'room' | 'up' | 'down' | 'enter';
  floor: number;
  x: number;
  z: number;
  /** point to face on arrival */
  lookX: number;
  lookZ: number;
  label: string;
  /** for up / down / enter: the hotspot this one takes you to */
  to?: string;
  /** for up / down / enter: the way its chevron points (unit, plan-local) */
  dirX?: number;
  dirZ?: number;
}

const STEP = 0.15;
/** clearance from furniture for a standing spot / for the walk line to it */
const STAND = 0.5;
const PASS = 0.3;

const boxDist = (b: Box2, x: number, z: number) => {
  const dx = Math.max(b.x0 - x, 0, x - b.x1);
  const dz = Math.max(b.z0 - z, 0, z - b.z1);
  return Math.hypot(dx, dz);
};
const clearance = (feet: Box2[], x: number, z: number) => feet.reduce((m, b) => Math.min(m, boxDist(b, x, z)), Infinity);
const lineClear = (feet: Box2[], ax: number, az: number, bx: number, bz: number) => {
  const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (clearance(feet, ax + (bx - ax) * t, az + (bz - az) * t) < PASS) return false;
  }
  return true;
};
const inRect = (r: Rect, x: number, z: number, m = 0) => x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m;

/** the doorway points (inside this rect) of every link into it */
function entries(p: Plan, room: Room, i: number): [number, number][] {
  const node = `${room.id}#${i}`;
  const rc = room.rects[i];
  const out: [number, number][] = [];
  for (const l of p.links) {
    if (l.a !== node && l.b !== node) continue;
    const pt = l.pts.find(([x, z]) => inRect(rc, x, z, 0.01));
    if (pt) out.push(pt);
  }
  return out;
}

/** clear standing spots for one room (plan-local) */
export function roomSpots(p: Plan, room: Room, feet: Box2[]): Hotspot[] {
  const out: Hotspot[] = [];
  const label = room.name || 'Passage';
  room.rects.forEach((rc, i) => {
    const w = rc.x1 - rc.x0;
    const d = rc.z1 - rc.z0;
    if (Math.min(w, d) < 0.85) return;
    // a multi-rect room: the extra rects only get a spot when they are a real space of their own
    if (i > 0 && w * d < 4) return;
    const ents = entries(p, room, i);
    const cx = (rc.x0 + rc.x1) / 2;
    const cz = (rc.z0 + rc.z1) / 2;
    const m = Math.min(0.45, Math.min(w, d) / 2 - 0.05);
    type C = { x: number; z: number; clear: number; lines: number };
    // strict first (open floor, clear walk lines); compact rooms relax step by step
    const tiers: [number, boolean][] = [
      [STAND, true],
      [0.32, true],
      [0.22, false],
    ];
    let cands: C[] = [];
    for (const [stand, needLine] of tiers) {
      for (let x = rc.x0 + m; x <= rc.x1 - m + 1e-6; x += STEP)
        for (let z = rc.z0 + m; z <= rc.z1 - m + 1e-6; z += STEP) {
          const clear = clearance(feet, x, z);
          if (clear < stand) continue;
          const lines = ents.filter(([ex, ez]) => lineClear(feet, ex, ez, x, z)).length;
          if (needLine && ents.length && !lines) continue;
          cands.push({ x, z, clear, lines });
        }
      if (cands.length) break;
    }
    // last resort: just inside the doorway
    if (!cands.length && ents.length) {
      const [ex, ez] = ents[0];
      const x = Math.min(Math.max(ex, rc.x0 + m), rc.x1 - m);
      const z = Math.min(Math.max(ez, rc.z0 + m), rc.z1 - m);
      cands = [{ x, z, clear: 0, lines: ents.length }];
    }
    if (!cands.length) return;
    // stand a little in from the main doorway, looking into the room
    const nearDoor = ents.length
      ? ents.reduce((b, e) => (Math.hypot(e[0] - cx, e[1] - cz) < Math.hypot(b[0] - cx, b[1] - cz) ? e : b))
      : ([cx, cz] as [number, number]);
    const anchor: [number, number] = [cx + (nearDoor[0] - cx) * 0.35, cz + (nearDoor[1] - cz) * 0.35];
    const score = (c: C, a: [number, number]) =>
      -Math.hypot(c.x - a[0], c.z - a[1]) + Math.min(c.clear, 1.2) * 0.6 + (c.lines - ents.length) * 0.8;
    const best = cands.reduce((b, c) => (score(c, anchor) > score(b, anchor) ? c : b));
    const look = (sx: number, sz: number): [number, number] => {
      // from near the door: face the room; from its middle: face away from the door
      if (Math.hypot(sx - cx, sz - cz) > 0.9) return [cx + (cx - sx) * 0.5, cz + (cz - sz) * 0.5];
      const dx = cx - nearDoor[0];
      const dz = cz - nearDoor[1];
      const l = Math.hypot(dx, dz) || 1;
      return [sx + (dx / l) * 3, sz + (dz / l) * 3];
    };
    const push = (c: C, n: number) => {
      const [lx, lz] = look(c.x, c.z);
      out.push({ id: `${room.id}#${i}.${n}`, kind: 'room', floor: room.floor, x: c.x, z: c.z, lookX: lx, lookZ: lz, label });
    };
    push(best, 0);
    // a large space gets a second spot towards its far end
    if (w * d > 16 && Math.max(w, d) >= 4.5) {
      const far: [number, number] = [cx + (cx - best.x) * 0.8, cz + (cz - best.z) * 0.8];
      const second = cands.filter((c) => Math.hypot(c.x - best.x, c.z - best.z) >= 2.4);
      if (second.length) {
        const s = second.reduce((b, c) => (score(c, far) > score(b, far) ? c : b));
        const [lx, lz] = [best.x, best.z];
        out.push({ id: `${room.id}#${i}.1`, kind: 'room', floor: room.floor, x: s.x, z: s.z, lookX: s.x + (lx - s.x) * 2, lookZ: s.z + (lz - s.z) * 2, label });
      }
    }
  });
  return out;
}

/** up / down spots in the passage in front of the stair, and the main-door spot outside */
export function circulationSpots(p: Plan, spots: Hotspot[]): Hotspot[] {
  const out: Hotspot[] = [];
  const walls = planWalls(p);
  const S = p.stair.rect;
  const scx = (S.x0 + S.x1) / 2;
  const scz = (S.z0 + S.z1) / 2;
  const top = p.levels.length - 1;
  const foot: ([number, number] | null)[] = p.levels.map((_, f) => {
    const st = p.rooms.find((r) => r.kind === 'stair' && r.floor === f);
    if (!st) return null;
    const l = p.links.find((k) => k.a === `${st.id}#0` || k.b === `${st.id}#0`);
    const pt = l?.pts.find(([x, z]) => !inRect(S, x, z, 0.01));
    return pt ?? null;
  });
  const names = ['Ground floor', 'First floor', 'Second floor', 'Roof terrace'];
  for (let f = 0; f <= top; f++) {
    const pt = foot[f];
    if (!pt) continue;
    // step off the stair into the passage, the two spots side by side across it
    const dx = pt[0] - scx;
    const dz = pt[1] - scz;
    const alongX = Math.abs(dx) < Math.abs(dz); // passage runs along x when the stair opens to ±z
    const nx = alongX ? 0 : Math.sign(dx);
    const nz = alongX ? Math.sign(dz) : 0;
    const bx = pt[0] + nx * 0.35;
    const bz = pt[1] + nz * 0.35;
    // face the longest open view from here (not the passage's near wall)
    const look = longestView(walls.filter((w) => w.y0 <= p.levels[f] + 1.2 && w.y1 >= p.levels[f] + 1.2), bx, bz);
    const pair = [
      f < top ? { kind: 'up' as const, to: f + 1 } : null,
      f > 0 ? { kind: 'down' as const, to: f - 1 } : null,
    ].filter((x): x is { kind: 'up' | 'down'; to: number } => !!x);
    pair.forEach((q, j) => {
      const off = pair.length === 2 ? (j === 0 ? -0.45 : 0.45) : 0;
      out.push({
        id: `stair${f}.${q.kind}`,
        kind: q.kind,
        floor: f,
        x: bx + (alongX ? off : 0),
        z: bz + (alongX ? 0 : off),
        lookX: look[0],
        lookZ: look[1],
        label: `${q.kind === 'up' ? 'Up to' : 'Down to'} ${names[q.to]}`,
        to: `stair${q.to}.${q.kind === 'up' ? 'down' : 'up'}`,
        dirX: -nx,
        dirZ: -nz,
      });
    });
  }
  // main door: from the garden into the foyer
  const foyer = p.rooms.find((r) => r.floor === 0 && /Foyer/i.test(r.name));
  const inFoyer = spots.find((s) => foyer && s.id.startsWith(`${foyer.id}#`));
  if (foyer && inFoyer) {
    const l = p.links.find((k) => (k.a === `${foyer.id}#0` && k.b === 'out') || (k.b === `${foyer.id}#0` && k.a === 'out'));
    const outside = l?.pts.find(([x, z]) => !inRect(foyer.rects[0], x, z, 0.01));
    if (outside) {
      const [ox, oz] = outside;
      out.push({ id: 'enter', kind: 'enter', floor: 0, x: ox, z: oz + 0.6, lookX: ox, lookZ: oz - 3, label: 'Step inside', to: inFoyer.id, dirX: 0, dirZ: -1 });
    }
  }
  return out;
}

/** the point 4 m along the direction with the longest clear sight line (24 directions) */
function longestView(walls: Wall[], x: number, z: number): [number, number] {
  let best = { t: -1, dx: 1, dz: 0 };
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    let t = 14;
    for (const w of walls) {
      // ray (x,z)+t(dx,dz) against segment w
      const ex = w.x1 - w.x0;
      const ez = w.z1 - w.z0;
      const den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const qx = w.x0 - x;
      const qz = w.z0 - z;
      const tt = (qx * ez - qz * ex) / den;
      const u = (qx * dz - qz * dx) / den;
      if (tt > 0.05 && u >= 0 && u <= 1) t = Math.min(t, tt);
    }
    if (t > best.t + 0.25) best = { t, dx, dz };
  }
  return [x + best.dx * 4, z + best.dz * 4];
}
