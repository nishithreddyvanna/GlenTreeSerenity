import type * as THREE from 'three';
import { GeoBuilder } from '../arch/GeoBuilder';
import { T } from '../arch/atlas';
import { SIDES, sideSeg, subtract, type Plan, type Rect, type Room, type Side } from './plan';

/**
 * Interior of the visited villa (villa-local, same frame as the archetype): floor finishes,
 * ceilings with downlights, wall linings with door / window openings, the dog-leg stair and
 * simple furniture per room type, in the project's stone / teak / ivory palette.
 */

const WALL = '#EEE8DE';
const CEIL = '#F5F2EC';
const FABRIC = '#D6CBBB';
const LINEN = '#F1ECE3';
const RUG = '#8E7B66';
const WHITE = '#F4F3F0';
const LAMP = '#FFE2B8';

const DOOR_H = 2.15;
const LINING = 0.07;

interface Out {
  opaque: THREE.BufferGeometry;
  lit: THREE.BufferGeometry;
  rail: THREE.BufferGeometry;
}

export function buildInteriorGeometry(p: Plan): Out {
  const o = new GeoBuilder();
  const g = new GeoBuilder();
  const r = new GeoBuilder();

  for (const room of p.rooms) {
    const f = room.floor;
    const y0 = p.levels[f];
    const y1 = p.ceilings[f];
    if (room.kind === 'out') {
      if (f > 0) for (const rc of room.rects) o.boxMinMax(rc.x0, y0 - 0.01, rc.z0, rc.x1, y0 + 0.012, rc.z1, { tile: f === 2 && /Terrace/i.test(room.name) ? T.PAVER : T.DECK, skip: ['ny'] });
      furnishOutdoor(o, g, room, y0);
      continue;
    }
    room.rects.forEach((rc, i) => {
      const isStair = room.kind === 'stair';
      // floor finish
      if (!isStair || f === 0) o.boxMinMax(rc.x0, y0 - 0.01, rc.z0, rc.x1, y0 + 0.012, rc.z1, { ...floorFinish(room), skip: ['ny'] });
      // ceiling (the stair is open to the floor above, except at the top)
      if (!isStair || f === 2) {
        o.boxMinMax(rc.x0, y1 - 0.03, rc.z0, rc.x1, y1, rc.z1, { tile: T.PLAIN, color: CEIL, skip: ['py'] });
        if (room.kind !== 'lift') downlights(g, rc, y1);
      }
      // linings
      for (const s of SIDES) lining(o, p, room, i, rc, s, y0, y1);
    });
    if (room.kind === 'lift') liftDoor(o, p, room, y0);
    else furnish(o, g, room, y0, y1);
  }
  stair(o, r, p);
  return { opaque: o.toGeometry({ tile: true, color: true }), lit: g.toGeometry({ glow: true, color: true }), rail: r.toGeometry({ color: false }) };
}

function floorFinish(room: Room): { tile: number; color?: string } {
  switch (room.kind) {
    case 'bed':
    case 'study':
    case 'closet':
      return { tile: T.DECK, color: '#C9A27A' };
    case 'wet':
      return { tile: T.STONE_GREY };
    case 'kitchen':
    case 'store':
      return { tile: T.CHECKER };
    case 'stair':
      return { tile: T.STONE_GREY };
    default:
      return { tile: T.PLAIN, color: '#E7E0D3' }; // polished ivory marble
  }
}

function downlights(g: GeoBuilder, rc: Rect, y1: number) {
  const nx = Math.max(1, Math.round((rc.x1 - rc.x0) / 2.4));
  const nz = Math.max(1, Math.round((rc.z1 - rc.z0) / 2.4));
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const x = rc.x0 + ((i + 0.5) * (rc.x1 - rc.x0)) / nx;
      const z = rc.z0 + ((j + 0.5) * (rc.z1 - rc.z0)) / nz;
      g.boxMinMax(x - 0.08, y1 - 0.045, z - 0.08, x + 0.08, y1 - 0.03, z + 0.08, { color: LAMP, glow: 5 });
    }
}

/** wall lining along one side of a rect, with openings for doors / archways and exterior windows */
function lining(o: GeoBuilder, p: Plan, room: Room, i: number, rc: Rect, s: Side, y0: number, y1: number) {
  const seg = sideSeg(rc, s);
  const gaps = p.gaps.filter((g) => g.room === room.id && g.rect === i && g.side === s);
  const wins = p.windows
    .filter((w) => w.axis === seg.axis && Math.abs(w.line - seg.line) < 0.55 && w.y1 > y0 && w.y0 < y1 && w.t1 > seg.t0 && w.t0 < seg.t1)
    .map((w) => ({ t0: Math.max(seg.t0, w.t0), t1: Math.min(seg.t1, w.t1), y0: Math.max(y0, w.y0), y1: Math.min(y1, w.y1) }));
  const piece = (t0: number, t1: number, ya: number, yb: number, tile: number = T.PLAIN, color: string | undefined = WALL) => {
    if (t1 - t0 < 0.02 || yb - ya < 0.02) return;
    const [nx, nz] = seg.n;
    if (seg.axis === 'x') {
      const xa = seg.line;
      const xb = seg.line + nx * LINING;
      o.boxMinMax(Math.min(xa, xb), ya, t0, Math.max(xa, xb), yb, t1, { tile, color });
    } else {
      const za = seg.line;
      const zb = seg.line + nz * LINING;
      o.boxMinMax(t0, ya, Math.min(za, zb), t1, yb, Math.max(za, zb), { tile, color });
    }
  };
  const accent = room.kind === 'bed' || room.kind === 'living' || room.kind === 'hall' ? isFar(room, s) : false;
  const [wTile, wColor] = accent ? (room.kind === 'bed' ? [T.TEAK, undefined] : [T.STONE_BEIGE, undefined]) : [T.PLAIN, WALL];
  // full-height parts between openings
  const solid = subtract(seg.t0, seg.t1, [...gaps.map((g) => [g.t0, g.t1] as [number, number]), ...wins.map((w) => [w.t0, w.t1] as [number, number])]);
  for (const [t0, t1] of solid) {
    piece(t0, t1, y0, y1, wTile, wColor);
  }
  // above doors / sliding doors
  for (const gp of gaps) {
    if (gp.kind === 'open') continue;
    const head = gp.kind === 'slide' ? 2.4 : DOOR_H;
    piece(gp.t0, gp.t1, y0 + head, y1, wTile, wColor);
    if (gp.kind === 'door') {
      // teak frame
      piece(gp.t0 - 0.05, gp.t0, y0, y0 + head + 0.05, T.TEAK);
      piece(gp.t1, gp.t1 + 0.05, y0, y0 + head + 0.05, T.TEAK);
      piece(gp.t0, gp.t1, y0 + head, y0 + head + 0.06, T.TEAK);
    }
  }
  // below / above windows, with a stone sill
  for (const w of wins) {
    const inGap = gaps.some((gp) => gp.t0 <= w.t0 + 0.01 && gp.t1 >= w.t1 - 0.01);
    if (inGap) continue;
    piece(w.t0, w.t1, y0, w.y0, wTile, wColor);
    piece(w.t0, w.t1, w.y1, y1, wTile, wColor);
    if (w.y0 > y0 + 0.2) {
      const [nx, nz] = seg.n;
      if (seg.axis === 'x') o.boxMinMax(Math.min(seg.line, seg.line + nx * 0.2), w.y0 - 0.04, w.t0, Math.max(seg.line, seg.line + nx * 0.2), w.y0, w.t1, { tile: T.STONE_BEIGE });
      else o.boxMinMax(w.t0, w.y0 - 0.04, Math.min(seg.line, seg.line + nz * 0.2), w.t1, w.y0, Math.max(seg.line, seg.line + nz * 0.2), { tile: T.STONE_BEIGE });
    }
  }
}

const opposite: Record<Side, Side> = { x0: 'x1', x1: 'x0', z0: 'z1', z1: 'z0' };
const isFar = (room: Room, s: Side) => s === opposite[room.door];

function liftDoor(o: GeoBuilder, p: Plan, room: Room, y0: number) {
  const rc = room.rects[0];
  const seg = sideSeg(rc, room.door);
  const c = (seg.t0 + seg.t1) / 2;
  const off = -LINING - 0.09; // on the passage side, proud of the passage lining
  const [nx, nz] = seg.n;
  const at = seg.line + (seg.axis === 'x' ? nx : nz) * off;
  const box = (t0: number, t1: number, ya: number, yb: number, d0: number, d1: number, opts: Parameters<GeoBuilder['boxMinMax']>[6]) => {
    const a = at - (seg.axis === 'x' ? nx : nz) * d0;
    const b = at - (seg.axis === 'x' ? nx : nz) * d1;
    if (seg.axis === 'x') o.boxMinMax(Math.min(a, b), ya, t0, Math.max(a, b), yb, t1, opts);
    else o.boxMinMax(t0, ya, Math.min(a, b), t1, yb, Math.max(a, b), opts);
  };
  box(c - 0.6, c + 0.6, y0, y0 + 2.25, 0, 0.04, { tile: T.GOLD });
  box(c - 0.52, c + 0.52, y0, y0 + 2.15, 0.02, 0.06, { tile: T.CHARCOAL });
  void p;
}

// ------------------------------------------------------------------------------------------ stair
function stair(o: GeoBuilder, r: GeoBuilder, p: Plan) {
  const S = p.stair.rect;
  const sw = p.stair.sw;
  const xm = S.x0 + sw / 2;
  const zl = S.z0 + p.stair.landing;
  const run = S.z1 - zl;
  const n = 12;
  const tread = { tile: T.STONE_BEIGE };
  const mass = { tile: T.PLAIN, color: '#E4DDD1' };
  for (let k = 0; k < 2; k++) {
    const L0 = p.levels[k];
    const L1 = p.levels[k + 1];
    const mid = p.stair.mids[k];
    const solid = k === 0;
    // flight 1: right half, from the front (L0) back to the landing
    for (let i = 0; i < n; i++) {
      const za = S.z1 - ((i + 1) * run) / n;
      const zb = S.z1 - (i * run) / n;
      const top = L0 + ((i + 1) * (mid - L0)) / n;
      o.boxMinMax(xm + 0.05, solid ? L0 : top - 0.45, za, S.x1 - LINING, top - 0.03, zb, mass);
      o.boxMinMax(xm + 0.05, top - 0.03, za - 0.02, S.x1 - LINING, top, zb, tread);
    }
    // landing
    o.boxMinMax(S.x0 + LINING, solid ? L0 : mid - 0.25, S.z0, S.x1 - LINING, mid - 0.03, zl, mass);
    o.boxMinMax(S.x0 + LINING, mid - 0.03, S.z0, S.x1 - LINING, mid, zl, tread);
    // flight 2: left half, from the landing to the front (L1)
    for (let i = 0; i < n; i++) {
      const za = zl + (i * run) / n;
      const zb = zl + ((i + 1) * run) / n;
      const top = mid + ((i + 1) * (L1 - mid)) / n;
      o.boxMinMax(S.x0 + LINING, solid ? L0 : top - 0.45, za, xm - 0.05, top - 0.03, zb, mass);
      o.boxMinMax(S.x0 + LINING, top - 0.03, za, xm - 0.05, top, zb + 0.02, tread);
    }
  }
  // central wall between the flights, full height
  o.boxMinMax(xm - 0.05, p.levels[0], zl, xm + 0.05, p.ceilings[2], S.z1, { tile: T.PLAIN, color: WALL });
  // teak handrail caps on the open edges + top-floor glass guard
  o.boxMinMax(xm - 0.07, p.levels[2] + 1.0, S.z1 - 0.06, S.x1, p.levels[2] + 1.06, S.z1, { tile: T.TEAK });
  r.quadZ(xm, S.x1, p.levels[2], p.levels[2] + 1.0, S.z1 - 0.03, {});
}

// ------------------------------------------------------------------------------------------ furniture
/** room frame: u along the entrance side (0..U), v from the entrance side inwards (0..V) */
function frame(room: Room) {
  const rc = room.rects[0];
  const along = room.door[0] === 'x' ? 'z' : 'x';
  const U = along === 'x' ? rc.x1 - rc.x0 : rc.z1 - rc.z0;
  const V = along === 'x' ? rc.z1 - rc.z0 : rc.x1 - rc.x0;
  const toXZ = (u: number, v: number): [number, number] => {
    switch (room.door) {
      case 'z0':
        return [rc.x0 + u, rc.z0 + v];
      case 'z1':
        return [rc.x0 + u, rc.z1 - v];
      case 'x0':
        return [rc.x0 + v, rc.z0 + u];
      default:
        return [rc.x1 - v, rc.z0 + u];
    }
  };
  return { U, V, toXZ };
}

function furnish(o: GeoBuilder, g: GeoBuilder, room: Room, y: number, ceil: number) {
  const { U, V, toXZ } = frame(room);
  if (U < 0.9 || V < 0.9) return;
  const box = (u0: number, v0: number, u1: number, v1: number, ya: number, yb: number, opts: Parameters<GeoBuilder['boxMinMax']>[6], b: GeoBuilder = o) => {
    const [xa, za] = toXZ(Math.max(0.08, Math.min(U - 0.08, u0)), Math.max(0.08, Math.min(V - 0.08, v0)));
    const [xb, zb] = toXZ(Math.max(0.08, Math.min(U - 0.08, u1)), Math.max(0.08, Math.min(V - 0.08, v1)));
    b.boxMinMax(Math.min(xa, xb), y + ya, Math.min(za, zb), Math.max(xa, xb), y + yb, Math.max(za, zb), opts);
  };
  const uc = U / 2;
  const name = room.name;
  switch (room.kind) {
    case 'bed': {
      const single = /Maid/i.test(name) || U < 2.6;
      const hw = single ? 0.5 : Math.min(0.9, U / 2 - 0.6);
      const len = Math.min(2.05, V - 0.9);
      box(uc - hw - 0.1, V - 0.12, uc + hw + 0.1, V - 0.04, 0, 1.15, { tile: T.TEAK });
      box(uc - hw, V - 0.12 - len, uc + hw, V - 0.12, 0, 0.32, { tile: T.TEAK });
      box(uc - hw + 0.03, V - 0.12 - len + 0.03, uc + hw - 0.03, V - 0.12, 0.32, 0.55, { tile: T.PLAIN, color: LINEN });
      box(uc - hw + 0.05, V - 0.12 - len * 0.38, uc + hw - 0.05, V - 0.12 - len + 0.08, 0.55, 0.58, { tile: T.PLAIN, color: '#5F6F86' });
      box(uc - hw + 0.1, V - 0.6, uc + hw - 0.1, V - 0.18, 0.55, 0.68, { tile: T.PLAIN, color: WHITE });
      if (!single && U > 3.0) {
        for (const sgn of [-1, 1]) {
          const u = uc + sgn * (hw + 0.38);
          box(u - 0.24, V - 0.5, u + 0.24, V - 0.1, 0, 0.5, { tile: T.TEAK });
          box(u - 0.07, V - 0.36, u + 0.07, V - 0.22, 0.5, 0.78, { color: LAMP, glow: 3 }, g);
        }
      }
      if (V - len > 2.0 && U > 2.4) box(0.1, 0.9, 0.7, Math.min(V - len - 0.3, 3.2), 0, 2.3, { tile: T.TEAK }); // wardrobe
      box(uc - hw - 0.4, V - len - 0.9, uc + hw + 0.4, V - 0.2, 0, 0.012, { tile: T.PLAIN, color: RUG });
      break;
    }
    case 'living':
    case 'hall': {
      const sw = Math.min(2.8, U - 0.9);
      box(uc - sw / 2, V - 0.95, uc + sw / 2, V - 0.15, 0, 0.42, { tile: T.PLAIN, color: FABRIC });
      box(uc - sw / 2, V - 0.35, uc + sw / 2, V - 0.15, 0.42, 0.85, { tile: T.PLAIN, color: FABRIC });
      box(uc - sw / 2 - 0.2, V - 0.95, uc - sw / 2, V - 0.15, 0, 0.62, { tile: T.PLAIN, color: FABRIC });
      box(uc + sw / 2, V - 0.95, uc + sw / 2 + 0.2, V - 0.15, 0, 0.62, { tile: T.PLAIN, color: FABRIC });
      for (const u of [uc - sw / 4, uc + sw / 4]) box(u - 0.25, V - 0.55, u + 0.25, V - 0.4, 0.42, 0.75, { tile: T.PLAIN, color: '#B79C7C' });
      if (V > 2.6) {
        box(uc - 0.6, V - 2.0, uc + 0.6, V - 1.4, 0, 0.38, { tile: T.TEAK });
        box(uc - 1.6, V - 2.6, uc + 1.6, V - 0.3, 0, 0.012, { tile: T.PLAIN, color: RUG });
      }
      if (U > 3.6 && V > 3.2) {
        box(0.25, V - 2.4, 0.95, V - 1.6, 0, 0.42, { tile: T.PLAIN, color: '#9FA9B2' });
        box(U - 0.95, V - 2.4, U - 0.25, V - 1.6, 0, 0.42, { tile: T.PLAIN, color: '#9FA9B2' });
      }
      plant(o, toXZ(U - 0.35, V - 0.35), y);
      break;
    }
    case 'dining': {
      const vc = V / 2 + 0.2;
      const tl = Math.min(1.8, U - 1.4);
      box(uc - tl / 2, vc - 0.45, uc + tl / 2, vc + 0.45, 0.72, 0.77, { tile: T.TEAK });
      box(uc - 0.1, vc - 0.1, uc + 0.1, vc + 0.1, 0, 0.72, { tile: T.CHARCOAL });
      for (const sgn of [-1, 1])
        for (let k = 0; k < 3; k++) {
          const u = uc - tl / 2 + (tl * (k + 0.5)) / 3;
          const v = vc + sgn * 0.75;
          box(u - 0.22, v - 0.2, u + 0.22, v + 0.2, 0, 0.45, { tile: T.PLAIN, color: FABRIC });
          box(u - 0.22, v + sgn * 0.17, u + 0.22, v + sgn * 0.21, 0.45, 0.95, { tile: T.PLAIN, color: FABRIC });
        }
      box(uc - 0.4, vc - 0.08, uc + 0.4, vc + 0.08, ceil - y - 0.75, ceil - y - 0.68, { color: LAMP, glow: 5 }, g);
      break;
    }
    case 'kitchen': {
      box(0.1, V - 0.62, U - 0.1, V - 0.02, 0, 0.86, { tile: T.PLAIN, color: '#E2DACB' });
      box(0.08, V - 0.65, U - 0.08, V - 0.02, 0.86, 0.9, { tile: T.CHARCOAL });
      box(0.1, V - 0.36, U - 0.1, V - 0.02, 1.5, 2.2, { tile: T.TEAK });
      box(uc - 0.35, V - 0.5, uc + 0.35, V - 0.12, 0.9, 0.92, { tile: T.PLAIN, color: '#2B2B2E' });
      box(0.1, V - 0.4, U - 0.1, V - 0.34, 1.45, 1.48, { color: LAMP, glow: 3 }, g);
      if (V > 2.9 && U > 2.4) {
        box(uc - 0.8, V - 2.1, uc + 0.8, V - 1.5, 0, 0.86, { tile: T.TEAK });
        box(uc - 0.85, V - 2.15, uc + 0.85, V - 1.45, 0.86, 0.9, { tile: T.STONE_BEIGE });
      }
      break;
    }
    case 'wet': {
      box(uc - 0.5, V - 0.5, uc + 0.5, V - 0.05, 0, 0.82, { tile: T.STONE_BEIGE });
      box(uc - 0.45, V - 0.1, uc + 0.45, V - 0.06, 1.05, 1.85, { color: '#C9D8E0', glow: 0.4 }, g);
      box(U - 0.62, V - 0.7, U - 0.22, V - 0.08, 0, 0.42, { tile: T.PLAIN, color: WHITE });
      break;
    }
    case 'closet': {
      box(0.08, 0.6, 0.6, V - 0.08, 0, 2.3, { tile: T.TEAK });
      if (U > 1.7) box(U - 0.6, 0.6, U - 0.08, V - 0.08, 0, 2.3, { tile: T.TEAK });
      break;
    }
    case 'study': {
      box(uc - 0.75, V - 0.65, uc + 0.75, V - 0.08, 0.72, 0.76, { tile: T.TEAK });
      box(uc - 0.7, V - 0.6, uc - 0.62, V - 0.1, 0, 0.72, { tile: T.CHARCOAL });
      box(uc + 0.62, V - 0.6, uc + 0.7, V - 0.1, 0, 0.72, { tile: T.CHARCOAL });
      box(uc - 0.25, V - 1.2, uc + 0.25, V - 0.75, 0, 0.48, { tile: T.PLAIN, color: '#3F4651' });
      for (const h of [1.45, 1.85]) box(uc - 0.75, V - 0.3, uc + 0.75, V - 0.08, h, h + 0.04, { tile: T.TEAK });
      box(uc - 0.2, V - 0.4, uc - 0.1, V - 0.3, 0.76, 1.15, { color: LAMP, glow: 3 }, g);
      break;
    }
    case 'puja': {
      box(uc - 0.55, V - 0.45, uc + 0.55, V - 0.05, 0, 0.85, { tile: T.TEAK });
      box(uc - 0.3, V - 0.32, uc + 0.3, V - 0.08, 0.85, 1.35, { tile: T.GOLD });
      box(uc - 0.05, V - 0.5, uc + 0.05, V - 0.4, 0.85, 0.95, { color: '#FFB15A', glow: 6 }, g);
      break;
    }
    case 'store': {
      box(0.1, V - 0.45, U - 0.1, V - 0.05, 0, 2.0, { tile: T.PLAIN, color: '#D6D0C4' });
      break;
    }
    case 'circ': {
      if (/Foyer/i.test(name)) {
        box(0.1, V * 0.35, 0.45, V * 0.35 + 1.1, 0, 0.82, { tile: T.TEAK });
        box(0.06, V * 0.35 + 0.15, 0.09, V * 0.35 + 0.95, 1.1, 1.9, { color: '#CFDDE4', glow: 0.5 }, g);
        plant(o, toXZ(U - 0.3, V - 0.6), y);
      }
      break;
    }
  }
}

function furnishOutdoor(o: GeoBuilder, g: GeoBuilder, room: Room, y: number) {
  if (room.floor === 0) return;
  const rc = room.rects[0];
  const w = rc.x1 - rc.x0;
  const d = rc.z1 - rc.z0;
  const cx = (rc.x0 + rc.x1) / 2;
  if (/Terrace/i.test(room.name)) {
    for (let i = 0; i < 3; i++) {
      const x = rc.x0 + ((i + 0.5) * w) / 3;
      o.boxMinMax(x - 0.45, y, rc.z1 - 0.55, x + 0.45, y + 0.5, rc.z1 - 0.1, { tile: T.STONE_GREY });
      o.sphere(x, y + 0.5, rc.z1 - 0.32, 0.45, 0.4, 0.22, 7, 4, { tile: T.HEDGE, hemi: true });
    }
    if (d > 1.6) {
      o.boxMinMax(cx - 0.5, y + 0.7, rc.z0 + 0.4, cx + 0.5, y + 0.74, rc.z0 + 1.2, { tile: T.TEAK });
      o.boxMinMax(cx - 0.05, y, rc.z0 + 0.75, cx + 0.05, y + 0.7, rc.z0 + 0.85, { tile: T.CHARCOAL });
    }
    return;
  }
  // balcony / verandah: two lounge chairs and a side table
  if (d < 0.9 || w < 2) return;
  for (const sgn of [-1, 1]) {
    const x = cx + sgn * 0.75;
    o.boxMinMax(x - 0.32, y, rc.z0 + 0.15, x + 0.32, y + 0.4, rc.z0 + 0.8, { tile: T.PLAIN, color: FABRIC });
    o.boxMinMax(x - 0.32, y + 0.4, rc.z0 + 0.1, x + 0.32, y + 0.8, rc.z0 + 0.2, { tile: T.TEAK });
  }
  o.boxMinMax(cx - 0.2, y, rc.z0 + 0.3, cx + 0.2, y + 0.45, rc.z0 + 0.7, { tile: T.TEAK });
  if (/Verandah/i.test(room.name)) g.boxMinMax(cx - 0.1, y + 0.45, rc.z0 + 0.45, cx + 0.1, y + 0.6, rc.z0 + 0.55, { color: LAMP, glow: 4 });
}

function plant(o: GeoBuilder, [x, z]: [number, number], y: number) {
  o.boxMinMax(x - 0.18, y, z - 0.18, x + 0.18, y + 0.45, z + 0.18, { tile: T.CHARCOAL });
  o.sphere(x, y + 0.85, z, 0.35, 0.5, 0.35, 7, 5, { tile: T.HEDGE });
}
