import type { PrimOpts } from '../../arch/GeoBuilder';
import { plane } from '../kit/bake';
import { C, DOOR_MARGIN, LINING, MIN_WINDOW, M, Placer, atWall, innerRect, swingsInto, type Ctx, type WallFrame } from '../kit/ctx';
import { curtainRod, drape } from '../kit/furniture';
import { SIDES, sideSeg, subtract, type Plan, type Rect, type Room, type RoomKind, type Side } from '../plan';

/**
 * Interior architecture of one room: flooring, ceilings (peripheral false ceiling with LED cove
 * and downlights where the room is big enough), wall linings with skirting / bathroom tiling,
 * door casings and leaves, window frames, sills and curtains; plus the staircase and lift.
 */

export interface Finish {
  floor: PrimOpts;
  skirting: PrimOpts | null;
  wall: string;
  wet: boolean;
}

export function finishOf(room: Room): Finish {
  switch (room.kind) {
    case 'bed':
    case 'study':
    case 'closet':
      return { floor: M.oak, skirting: M.walnut, wall: room.kind === 'bed' ? C.wallWarm : C.wall, wet: false };
    case 'wet':
      return { floor: M.vitrified('#B9B1A6'), skirting: null, wall: C.wall, wet: true };
    case 'kitchen':
    case 'store':
      return { floor: M.vitrified('#F6F0E8'), skirting: M.vitrified('#E8E0D4'), wall: '#F1ECE3', wet: false };
    default:
      return { floor: M.marble, skirting: { ...M.marble, color: '#E9E1D5' }, wall: C.wall, wet: false };
  }
}

const FALSE_CEILING_KINDS: RoomKind[] = ['living', 'bed', 'dining', 'hall'];
export const FC_DROP = 0.22;
const FC_BAND = 0.55;

export function hasFalseCeiling(room: Room, rc: Rect, i: number): boolean {
  return i === 0 && FALSE_CEILING_KINDS.includes(room.kind) && Math.min(rc.x1 - rc.x0, rc.z1 - rc.z0) >= 2.4;
}

// ------------------------------------------------------------------------------------ flooring
/** Floor finish of a rect; returns the vertex range (for contact shading). */
export function InteriorFlooring(k: Ctx, rc: Rect, y: number, f: Finish): [number, number] {
  const s = k.o.vertexCount;
  plane(k.o, [rc.x0, y + 0.008, rc.z0], [rc.x1 - rc.x0, 0, 0], [0, 0, rc.z1 - rc.z0], [0, 1, 0], f.floor, 0.3, [rc.x0, rc.z0]);
  return [s, k.o.vertexCount];
}

// ------------------------------------------------------------------------------------ ceilings
export function InteriorCeiling(k: Ctx, room: Room, rc: Rect, i: number, y1: number) {
  const r = innerRect(rc);
  const paint = M.paint(C.ceiling);
  const disc = (x: number, y: number, z: number, i2 = 0.42) => {
    k.cyl(x, y - 0.012, z, 0.065, 0.065, 0.012, M.glow(C.lamp, 3.5), 12);
    k.cyl(x, y - 0.014, z, 0.075, 0.075, 0.002, M.metal('#D9D6D0'), 12);
    k.light(x, y - 0.05, z, i2, 'down', 1.9);
  };
  if (!hasFalseCeiling(room, rc, i)) {
    plane(k.o, [rc.x0, y1 - 0.005, rc.z0], [rc.x1 - rc.x0, 0, 0], [0, 0, rc.z1 - rc.z0], [0, -1, 0], paint, 0.5, [rc.x0, rc.z0]);
    if (room.kind === 'lift') return;
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / 1.5));
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / 1.5));
    for (let a = 0; a < nx; a++)
      for (let b = 0; b < nz; b++) disc(r.x0 + ((a + 0.5) * (r.x1 - r.x0)) / nx, y1 - 0.005, r.z0 + ((b + 0.5) * (r.z1 - r.z0)) / nz, room.kind === 'wet' ? 0.5 : 0.42);
    return;
  }
  const yb = y1 - FC_DROP;
  const bw = FC_BAND;
  // recessed centre
  plane(k.o, [r.x0 + bw, y1 - 0.005, r.z0 + bw], [r.x1 - r.x0 - 2 * bw, 0, 0], [0, 0, r.z1 - r.z0 - 2 * bw], [0, -1, 0], paint, 0.5, [r.x0, r.z0]);
  // peripheral band (gypsum), bottom faces subdivided for light pools
  const bands: Rect[] = [
    { x0: rc.x0, z0: rc.z0, x1: rc.x1, z1: r.z0 + bw },
    { x0: rc.x0, z0: r.z1 - bw, x1: rc.x1, z1: rc.z1 },
    { x0: rc.x0, z0: r.z0 + bw, x1: r.x0 + bw, z1: r.z1 - bw },
    { x0: r.x1 - bw, z0: r.z0 + bw, x1: rc.x1, z1: r.z1 - bw },
  ];
  for (const b of bands) {
    plane(k.o, [b.x0, yb, b.z0], [b.x1 - b.x0, 0, 0], [0, 0, b.z1 - b.z0], [0, -1, 0], paint, 0.4, [b.x0, b.z0]);
  }
  // inner edge faces of the band, with the warm LED cove line just above
  const ex0 = r.x0 + bw;
  const ex1 = r.x1 - bw;
  const ez0 = r.z0 + bw;
  const ez1 = r.z1 - bw;
  k.box(ex0, yb, ez0 - 0.02, ex1, y1, ez0, paint);
  k.box(ex0, yb, ez1, ex1, y1, ez1 + 0.02, paint);
  k.box(ex0 - 0.02, yb, ez0, ex0, y1, ez1, paint);
  k.box(ex1, yb, ez0, ex1 + 0.02, y1, ez1, paint);
  const cove = M.glow(C.warmGlow, 4);
  k.box(ex0, y1 - 0.06, ez0, ex1, y1 - 0.045, ez0 + 0.03, cove);
  k.box(ex0, y1 - 0.06, ez1 - 0.03, ex1, y1 - 0.045, ez1, cove);
  k.box(ex0, y1 - 0.06, ez0, ex0 + 0.03, y1 - 0.045, ez1, cove);
  k.box(ex1 - 0.03, y1 - 0.06, ez0, ex1, y1 - 0.045, ez1, cove);
  // cove wash on the recessed ceiling
  for (const [a, b, z, along] of [
    [ex0, ex1, ez0 + 0.15, 'x'],
    [ex0, ex1, ez1 - 0.15, 'x'],
    [ez0, ez1, ex0 + 0.15, 'z'],
    [ez0, ez1, ex1 - 0.15, 'z'],
  ] as [number, number, number, 'x' | 'z'][]) {
    const n = Math.max(1, Math.round((b - a) / 1.2));
    for (let j = 0; j < n; j++) {
      const t = a + ((j + 0.5) * (b - a)) / n;
      if (along === 'x') k.light(t, y1 - 0.1, z, 0.09, 'omni', 0.8);
      else k.light(z, y1 - 0.1, t, 0.09, 'omni', 0.8);
    }
  }
  // downlights along the band
  const c = bw / 2;
  const line = (x0: number, z0: number, x1: number, z1: number) => {
    const L = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(L / 1.35));
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n;
      disc(x0 + (x1 - x0) * t, yb, z0 + (z1 - z0) * t);
    }
  };
  line(r.x0 + c + 0.3, r.z0 + c, r.x1 - c - 0.3, r.z0 + c);
  line(r.x0 + c + 0.3, r.z1 - c, r.x1 - c - 0.3, r.z1 - c);
  if (r.z1 - r.z0 > 3.4) {
    line(r.x0 + c, r.z0 + bw + 0.6, r.x0 + c, r.z1 - bw - 0.6);
    line(r.x1 - c, r.z0 + bw + 0.6, r.x1 - c, r.z1 - bw - 0.6);
  }
}

// ------------------------------------------------------------------------------------ walls
/** Wall linings of one rect side: solid parts, door heads, window under / over parts. */
export function InteriorWalls(k: Ctx, p: Plan, room: Room, i: number, rc: Rect, s: Side, y0: number, y1: number, f: Finish, fcBand: boolean) {
  const seg = sideSeg(rc, s);
  const gaps = p.gaps.filter((g) => g.room === room.id && g.rect === i && g.side === s);
  const wins = p.windows
    .filter((w) => w.axis === seg.axis && Math.abs(w.line - seg.line) < 0.55 && w.y1 > y0 && w.y0 < y1 && w.t1 > seg.t0 && w.t0 < seg.t1)
    .map((w) => ({ t0: Math.max(seg.t0, w.t0), t1: Math.min(seg.t1, w.t1), y0: Math.max(y0, w.y0), y1: Math.min(y1, w.y1) }))
    // a window never runs through a doorway (same clipping as wallFrame)
    .flatMap((w) =>
      subtract(w.t0, w.t1, gaps.map((g) => [g.t0 - DOOR_MARGIN, g.t1 + DOOR_MARGIN] as [number, number]))
        .filter(([a, b]) => b - a >= MIN_WINDOW)
        .map(([t0, t1]) => ({ ...w, t0, t1 })),
    );
  const [nx, nz] = seg.n;
  const face = seg.line + (seg.axis === 'x' ? nx : nz) * LINING;
  const innerKey = seg.axis === 'x' ? (nx > 0 ? 'px' : 'nx') : nz > 0 ? 'pz' : 'nz';
  const H = y1 - y0;

  const piece = (t0: number, t1: number, ya: number, yb: number, opts: PrimOpts, skirting = true) => {
    if (t1 - t0 < 0.02 || yb - ya < 0.02) return;
    const skip: ('px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz')[] = [innerKey];
    if (ya <= y0 + 1e-3) skip.push('ny');
    if (yb >= y1 - 1e-3) skip.push('py');
    if (seg.axis === 'x') k.box(Math.min(seg.line, face), ya, t0, Math.max(seg.line, face), yb, t1, { ...opts, skip });
    else k.box(t0, ya, Math.min(seg.line, face), t1, yb, Math.max(seg.line, face), { ...opts, skip });
    // inner face as a grid (baked light) with soft corner shading
    const ao = (_s: number, t: number) => {
      const y = ya + (yb - ya) * t - y0;
      return (y < 0.35 ? 0.86 + 0.14 * (y / 0.35) : 1) * (y > H - 0.25 ? 0.93 + 0.07 * ((H - y) / 0.25) : 1);
    };
    if (seg.axis === 'x') plane(k.o, [face, ya, t0], [0, 0, t1 - t0], [0, yb - ya, 0], [nx, 0, 0], opts, 0.4, [t0, ya], ao);
    else plane(k.o, [t0, ya, face], [t1 - t0, 0, 0], [0, yb - ya, 0], [0, 0, nz], opts, 0.4, [t0, ya], ao);
    // skirting
    if (skirting && f.skirting && ya <= y0 + 1e-3) {
      const sk = face + (seg.axis === 'x' ? nx : nz) * 0.012;
      if (seg.axis === 'x') k.box(Math.min(face, sk), y0, t0, Math.max(face, sk), y0 + 0.1, t1, f.skirting);
      else k.box(t0, y0, Math.min(face, sk), t1, y0 + 0.1, Math.max(face, sk), f.skirting);
    }
  };
  /** a wall part, split into tiles (to 2.1 m) and paint above in wet rooms */
  const wallPart = (t0: number, t1: number, ya: number, yb: number) => {
    const paint = M.paint(f.wall);
    if (!f.wet) return piece(t0, t1, ya, yb, paint);
    const yt = y0 + 2.1;
    if (ya < yt) piece(t0, t1, ya, Math.min(yb, yt), M.wallTile, false);
    if (yb > yt) piece(t0, t1, Math.max(ya, yt), yb, paint, false);
  };

  const solid = subtract(seg.t0, seg.t1, [...gaps.map((g) => [g.t0, g.t1] as [number, number]), ...wins.map((w) => [w.t0, w.t1] as [number, number])]);
  for (const [t0, t1] of solid) wallPart(t0, t1, y0, y1);
  for (const gp of gaps) {
    if (gp.kind === 'open') {
      // archways under a false ceiling get a bulkhead so the band reads continuous
      if (fcBand) wallPart(gp.t0, gp.t1, y1 - FC_DROP, y1);
      continue;
    }
    wallPart(gp.t0, gp.t1, y0 + (gp.head ?? (gp.kind === 'slide' ? 2.4 : 2.15)), y1);
  }
  for (const w of wins) {
    wallPart(w.t0, w.t1, y0, w.y0);
    wallPart(w.t0, w.t1, w.y1, y1);
  }
}

// ------------------------------------------------------------------------------------ doors
/** Door casings on this side of every door, and the open leaf where the door swings into this room. */
export function InteriorDoors(k: Ctx, p: Plan, room: Room, frames: WallFrame[][], y0: number) {
  room.rects.forEach((_, i) => {
    for (const f of frames[i]) {
      for (const o of f.openings) {
        if (o.kind === 'window' || o.kind === 'open') continue;
        const head = o.gap?.head ?? (o.kind === 'slide' ? 2.4 : 2.15);
        atWall(k, f, y0, 0, 0, () => {
          k.box(o.u0 - 0.07, 0, 0, o.u0, head + 0.07, 0.02, M.walnut);
          k.box(o.u1, 0, 0, o.u1 + 0.07, head + 0.07, 0.02, M.walnut);
          k.box(o.u0, head, 0, o.u1, head + 0.07, 0.02, M.walnut);
          // jamb linings in the reveal
          k.box(o.u0, 0, -LINING, o.u0 + 0.012, head, 0, M.walnut);
          k.box(o.u1 - 0.012, 0, -LINING, o.u1, head, 0, M.walnut);
          k.box(o.u0, head - 0.012, -LINING, o.u1, head, 0, M.walnut);
        });
        if (o.kind !== 'door') continue;
        // main door / porch door: no leaf here (the shell draws the main door)
        if (!o.gap || !swingsInto(p, room, o.gap)) continue;
        const w = o.u1 - o.u0 - 0.02;
        atWall(k, f, y0, 0, 0, () => {
          k.box(o.u0 + 0.012, 0.005, 0.0, o.u0 + 0.052, 2.12, w, M.walnut);
          k.box(o.u0 + 0.052, 0.95, w - 0.12, o.u0 + 0.065, 1.35, w - 0.1, M.brass);
          k.box(o.u0 - 0.001, 0.95, w - 0.12, o.u0 + 0.012, 1.35, w - 0.1, M.brass);
          // the open leaf is an obstacle: hotspots, routes and walking keep clear of it
          k.footprint(o.u0, 0, o.u0 + 0.065, w);
        });
      }
    }
  });
}

// ------------------------------------------------------------------------------------ windows
const CURTAIN_KINDS: RoomKind[] = ['living', 'bed', 'dining', 'hall', 'study'];

/** Window frames, glass, sills and (in living spaces) curtains. Call after furnishing. */
export function InteriorWindows(k: Ctx, room: Room, frames: WallFrame[][], y0: number, clearH: number, placer: Placer) {
  const curtains = CURTAIN_KINDS.includes(room.kind);
  const color = room.kind === 'bed' ? '#CDB99C' : '#DCCDB6';
  room.rects.forEach((_, i) => {
    for (const f of frames[i]) {
      for (const o of f.openings) {
        if (o.kind !== 'window') continue;
        if (f.openings.some((g) => g.kind !== 'window' && g.u0 <= o.u0 + 0.01 && g.u1 >= o.u1 - 0.01)) continue;
        const w = o.u1 - o.u0;
        atWall(k, f, y0, 0, 0, () => {
          const fr = M.bronze;
          const d0 = -LINING;
          k.box(o.u0, o.y0, d0, o.u0 + 0.05, o.y1, 0.004, fr);
          k.box(o.u1 - 0.05, o.y0, d0, o.u1, o.y1, 0.004, fr);
          k.box(o.u0, o.y1 - 0.05, d0, o.u1, o.y1, 0.004, fr);
          k.box(o.u0, o.y0, d0, o.u1, o.y0 + 0.05, 0.004, fr);
          const n = Math.max(1, Math.round(w / 1.1));
          for (let j = 1; j < n; j++) {
            const u = o.u0 + (w * j) / n;
            k.box(u - 0.025, o.y0, d0, u + 0.025, o.y1, 0.004, fr);
          }
          if (o.y1 - o.y0 > 1.9) k.box(o.u0, o.y0 + 0.9, d0, o.u1, o.y0 + 0.94, 0.004, fr); // transom bar on tall glazing
          k.glass(o.u0 + 0.05, o.y0 + 0.05, d0 + 0.02, o.u1 - 0.05, o.y1 - 0.05, d0 + 0.026);
          if (o.y0 > 0.2) k.box(o.u0 - 0.05, o.y0 - 0.03, d0, o.u1 + 0.05, o.y0, 0.05, M.marble);
        });
        if (!curtains || w < 0.7) continue;
        const rodY = Math.min(clearH - 0.04, o.y1 + 0.22);
        const dw = Math.min(0.38, Math.max(0.24, w * 0.18));
        const rodW = Math.min(f.U, w + 2 * dw + 0.1);
        const uc = Math.min(Math.max((o.u0 + o.u1) / 2, rodW / 2), f.U - rodW / 2);
        atWall(k, f, y0, uc, 0, () => curtainRod(k, rodW, rodY));
        for (const s of [-1, 1]) {
          let cu = s < 0 ? o.u0 - dw / 2 + 0.06 : o.u1 + dw / 2 - 0.06;
          cu = Math.min(Math.max(cu, dw / 2), f.U - dw / 2);
          const floorFree = placer.take(f, cu - dw / 2, 0, cu + dw / 2, 0.16, false);
          const bottom = floorFree ? 0 : Math.max(0, o.y0 - 0.04);
          atWall(k, f, y0, cu, 0, () => k.at(0, bottom, 0, 0, () => drape(k, dw, rodY - bottom, color)));
        }
      }
    }
  });
}

// ------------------------------------------------------------------------------------ lift
export function LiftDoor(k: Ctx, p: Plan, room: Room, y0: number) {
  const rc = room.rects[0];
  const seg = sideSeg(rc, room.door);
  const c = (seg.t0 + seg.t1) / 2;
  const [nx, nz] = seg.n;
  const n = seg.axis === 'x' ? nx : nz;
  const at = seg.line - n * (LINING + 0.09);
  const box = (t0: number, t1: number, ya: number, yb: number, d0: number, d1: number, opts: PrimOpts) => {
    const a = at - n * d0;
    const b = at - n * d1;
    if (seg.axis === 'x') k.box(Math.min(a, b), ya, t0, Math.max(a, b), yb, t1, opts);
    else k.box(t0, ya, Math.min(a, b), t1, yb, Math.max(a, b), opts);
  };
  box(c - 0.62, c + 0.62, y0, y0 + 2.3, 0, 0.04, M.brass);
  box(c - 0.52, c + 0.52, y0, y0 + 2.15, 0.02, 0.06, M.metal('#6F6A64'));
  box(c - 0.003, c + 0.003, y0, y0 + 2.15, 0.055, 0.065, M.blackMetal);
  box(c + 0.7, c + 0.78, y0 + 1.0, y0 + 1.2, 0.0, 0.03, M.steel);
  void p;
}

// ------------------------------------------------------------------------------------ stair
/**
 * The existing dog-leg stair (geometry unchanged: same flights, landing and central wall) in
 * interior finishes: ivory marble treads with nosings, walnut handrails on brackets and warm
 * step lights. Returns the lights it adds (baked with the stair geometry).
 */
export function StaircaseInterior(k: Ctx, p: Plan) {
  const S = p.stair.rect;
  const sw = p.stair.sw;
  const xm = S.x0 + sw / 2;
  const zl = S.z0 + p.stair.landing;
  const run = S.z1 - zl;
  const n = 12;
  const tread = M.marble;
  const mass = M.paint('#E9E2D6');
  const rail = M.walnut;
  const top = p.levels.length - 1;
  for (let f = 0; f < top; f++) {
    const L0 = p.levels[f];
    const L1 = p.levels[f + 1];
    const mid = p.stair.mids[f];
    const solid = f === 0;
    for (let i = 0; i < n; i++) {
      const za = S.z1 - ((i + 1) * run) / n;
      const zb = S.z1 - (i * run) / n;
      const top = L0 + ((i + 1) * (mid - L0)) / n;
      k.box(xm + 0.05, solid ? L0 : top - 0.45, za, S.x1 - LINING, top - 0.03, zb, mass);
      k.box(xm + 0.05, top - 0.03, za - 0.025, S.x1 - LINING, top, zb, tread);
      if (i % 3 === 1) k.box(S.x1 - LINING - 0.006, top + 0.12, za + 0.05, S.x1 - LINING, top + 0.16, za + 0.2, M.glow(C.lamp, 4));
    }
    k.box(S.x0 + LINING, solid ? L0 : mid - 0.25, S.z0 + LINING, S.x1 - LINING, mid - 0.03, zl, mass);
    k.box(S.x0 + LINING, mid - 0.03, S.z0 + LINING, S.x1 - LINING, mid, zl, tread);
    for (let i = 0; i < n; i++) {
      const za = zl + (i * run) / n;
      const zb = zl + ((i + 1) * run) / n;
      const top = mid + ((i + 1) * (L1 - mid)) / n;
      k.box(S.x0 + LINING, solid ? L0 : top - 0.45, za, xm - 0.05, top - 0.03, zb, mass);
      k.box(S.x0 + LINING, top - 0.03, za, xm - 0.05, top, zb + 0.025, tread);
      if (i % 3 === 1) k.box(S.x0 + LINING, top + 0.12, zb - 0.2, S.x0 + LINING + 0.006, top + 0.16, zb - 0.05, M.glow(C.lamp, 4));
    }
    // wall-mounted walnut handrails following each flight
    const rise1 = mid - L0;
    const rise2 = L1 - mid;
    const len1 = Math.hypot(run, rise1);
    const len2 = Math.hypot(run, rise2);
    const a1 = Math.atan2(rise1, run);
    const a2 = Math.atan2(rise2, run);
    k.at(S.x1 - LINING - 0.07, (L0 + mid) / 2 + 0.9, (zl + S.z1) / 2, 0, () => k.box(-0.025, -0.025, -len1 / 2, 0.025, 0.025, len1 / 2, rail), a1);
    k.at(S.x0 + LINING + 0.07, (mid + L1) / 2 + 0.9, (zl + S.z1) / 2, 0, () => k.box(-0.025, -0.025, -len2 / 2, 0.025, 0.025, len2 / 2, rail), -a2);
    // the central wall side too
    k.at(xm + 0.12, (L0 + mid) / 2 + 0.9, (zl + S.z1) / 2, 0, () => k.box(-0.022, -0.022, -len1 / 2, 0.022, 0.022, len1 / 2, rail), a1);
    k.at(xm - 0.12, (mid + L1) / 2 + 0.9, (zl + S.z1) / 2, 0, () => k.box(-0.022, -0.022, -len2 / 2, 0.022, 0.022, len2 / 2, rail), -a2);
    for (let j = 1; j < 4; j++) {
      const t = j / 4;
      const z1 = S.z1 - run * t;
      const y1 = L0 + rise1 * t + 0.9;
      k.box(S.x1 - LINING - 0.07, y1 - 0.08, z1 - 0.01, S.x1 - LINING, y1 - 0.06, z1 + 0.01, M.brass);
      k.box(xm + 0.05, y1 - 0.08, z1 - 0.01, xm + 0.12, y1 - 0.06, z1 + 0.01, M.brass);
      const z2 = zl + run * t;
      const y2 = mid + rise2 * t + 0.9;
      k.box(S.x0 + LINING, y2 - 0.08, z2 - 0.01, S.x0 + LINING + 0.07, y2 - 0.06, z2 + 0.01, M.brass);
      k.box(xm - 0.12, y2 - 0.08, z2 - 0.01, xm - 0.05, y2 - 0.06, z2 + 0.01, M.brass);
    }
    // landing wall sconce
    k.box((S.x0 + S.x1) / 2 - 0.15, mid + 1.6, S.z0 + LINING, (S.x0 + S.x1) / 2 + 0.15, mid + 1.9, S.z0 + LINING + 0.08, M.glow(C.lamp, 2.5));
    k.light((S.x0 + S.x1) / 2, mid + 1.75, S.z0 + LINING + 0.3, 0.6, 'omni', 1.8);
    k.light(xm + sw / 4, (L0 + mid) / 2 + 1.5, (zl + S.z1) / 2, 0.25, 'omni', 1.6);
    k.light(xm - sw / 4, (mid + L1) / 2 + 1.5, (zl + S.z1) / 2, 0.25, 'omni', 1.6);
  }
  // central wall between the flights (full height), walnut-clad
  // (the stair runs on up to the roof headroom, whose walls close it at the top)
  k.box(xm - 0.05, p.levels[0], zl, xm + 0.05, p.ceilings[top], S.z1, mass);
  k.box(xm - 0.07, p.levels[0], S.z1 - 0.02, xm + 0.07, p.ceilings[top], S.z1, M.walnut);
}

export { SIDES };
