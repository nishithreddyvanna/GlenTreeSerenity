import * as THREE from 'three';
import { GeoBuilder, type PrimOpts } from '../../arch/GeoBuilder';
import { IT } from '../materials/interiorAtlas';
import { sideSeg, subtract, type Gap, type Plan, type Rect, type Room, type Side } from '../plan';

/**
 * Interior build kit: a context that writes geometry into the interior builders while tracking
 * the same transforms for baked lights and furniture footprints, wall frames that know their
 * doors and windows, and a placer that keeps furniture clear of door swings, passages and each
 * other. Every dimension is in metres, villa-local (the frame of villaArchetype.ts).
 */

export const LINING = 0.07;

// ------------------------------------------------------------------------------------ materials
export const M = {
  paint: (color: string): PrimOpts => ({ tile: IT.PAINT, color }),
  fabric: (color: string): PrimOpts => ({ tile: IT.FABRIC, color }),
  lacquer: (color: string): PrimOpts => ({ tile: IT.LACQUER, color }),
  rug: (color: string): PrimOpts => ({ tile: IT.RUG, color }),
  metal: (color: string): PrimOpts => ({ tile: IT.METAL, color }),
  glow: (color: string, glow: number): PrimOpts => ({ tile: IT.PAINT, color, glow }),
  walnut: { tile: IT.WALNUT } as PrimOpts,
  teak: { tile: IT.TEAK } as PrimOpts,
  oak: { tile: IT.OAK } as PrimOpts,
  marble: { tile: IT.MARBLE } as PrimOpts,
  stone: { tile: IT.STONE } as PrimOpts,
  granite: { tile: IT.GRANITE } as PrimOpts,
  ceramic: { tile: IT.CERAMIC } as PrimOpts,
  wallTile: { tile: IT.WALL_TILE } as PrimOpts,
  vitrified: (color = '#FFFFFF'): PrimOpts => ({ tile: IT.VITRIFIED, color }),
  mirror: { tile: IT.MIRROR, color: '#DCE3E6' } as PrimOpts,
  blackGlass: { tile: IT.MIRROR, color: '#141518' } as PrimOpts,
  foliage: (color = '#FFFFFF'): PrimOpts => ({ tile: IT.FOLIAGE, color }),
  brass: { tile: IT.METAL, color: '#C8A064' } as PrimOpts,
  steel: { tile: IT.METAL, color: '#C3C6C9' } as PrimOpts,
  blackMetal: { tile: IT.METAL, color: '#2A2A2C' } as PrimOpts,
  bronze: { tile: IT.METAL, color: '#4A4038' } as PrimOpts,
};

/** Warm interior palette. */
export const C = {
  wall: '#EFE7DA',
  wallWarm: '#EADFCD',
  ceiling: '#F6F3EE',
  ivory: '#F3EEE5',
  linen: '#F2EDE4',
  oat: '#D8C9B2',
  sand: '#CDB89A',
  taupe: '#A8978A',
  sage: '#9AA58C',
  teal: '#4E6E6C',
  indigo: '#46557A',
  terracotta: '#B86A48',
  mustard: '#C99A3E',
  rust: '#9C5536',
  charcoal: '#3E3E42',
  lamp: '#FFE6C4',
  warmGlow: '#FFD9A6',
};

// ------------------------------------------------------------------------------------ lights
export interface BakeLight {
  x: number;
  y: number;
  z: number;
  i: number;
  /** 'down': downlight cone; 'omni': lamp / pendant; */
  kind: 'down' | 'omni';
  /** falloff radius */
  r: number;
}

// ------------------------------------------------------------------------------------ context
/** world (villa-local) axis-aligned footprint */
export interface Box2 {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export class Ctx {
  o = new GeoBuilder(); // interior surfaces (atlas material)
  gl = new GeoBuilder(); // interior glass
  lights: BakeLight[] = [];
  footprints: Box2[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  private readonly tmp = new THREE.Vector3();

  private get m() {
    return this.stack[this.stack.length - 1];
  }

  /** run fn in a frame at (x, y, z) rotated rotY about Y (+ optional X rotation) */
  at(x: number, y: number, z: number, rotY: number, fn: () => void, rotX = 0) {
    const mat = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, 0, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    );
    this.stack.push(this.m.clone().multiply(mat));
    this.o.push(mat);
    this.gl.push(mat);
    try {
      fn();
    } finally {
      this.o.pop();
      this.gl.pop();
      this.stack.pop();
    }
  }

  /** local → villa-local */
  world(x: number, y: number, z: number): THREE.Vector3 {
    return this.tmp.set(x, y, z).applyMatrix4(this.m).clone();
  }

  /** box between local corners (surface material) */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, opts: PrimOpts) {
    if (Math.abs(x1 - x0) < 1e-4 || Math.abs(y1 - y0) < 1e-4 || Math.abs(z1 - z0) < 1e-4) return;
    this.o.boxMinMax(x0, y0, z0, x1, y1, z1, opts);
  }

  /** glass pane between local corners */
  glass(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    this.gl.boxMinMax(x0, y0, z0, x1, y1, z1, {});
  }

  cyl(x: number, y: number, z: number, rTop: number, rBot: number, h: number, opts: PrimOpts, segs = 14) {
    this.o.cylinder(x, y, z, rTop, rBot, h, segs, opts);
  }

  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, opts: PrimOpts, w = 9, h = 6) {
    this.o.sphere(x, y, z, rx, ry, rz, w, h, opts);
  }

  light(x: number, y: number, z: number, i: number, kind: BakeLight['kind'] = 'omni', r = 1.6) {
    const p = this.world(x, y, z);
    this.lights.push({ x: p.x, y: p.y, z: p.z, i, kind, r });
  }

  /** register a local footprint (for floor contact shading) */
  footprint(x0: number, z0: number, x1: number, z1: number) {
    const a = this.world(x0, 0, z0);
    const b = this.world(x1, 0, z1);
    this.footprints.push({ x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) });
  }
}

// ------------------------------------------------------------------------------------ wall frames
export interface Opening {
  u0: number;
  u1: number;
  kind: 'door' | 'open' | 'slide' | 'window';
  /** heights above the finished floor */
  y0: number;
  y1: number;
  /** the plan gap this opening comes from (doors, archways, sliding doors) */
  gap?: Gap;
}

/**
 * A wall of a room rect seen from inside: u runs along the wall (0..U, from the inner corner
 * where both linings meet), v runs from the lining face into the room (0..V).
 */
export interface WallFrame {
  side: Side;
  U: number;
  V: number;
  rotY: number;
  openings: Opening[];
  /** frame (u, v) → villa-local (x, z) */
  xz(u: number, v: number): [number, number];
}

/** wall kept clear either side of a doorway (casing + a little wall) / narrowest window kept */
export const DOOR_MARGIN = 0.15;
export const MIN_WINDOW = 0.45;

export function innerRect(rc: Rect): Rect {
  return { x0: rc.x0 + LINING, z0: rc.z0 + LINING, x1: rc.x1 - LINING, z1: rc.z1 - LINING };
}

export function wallFrame(p: Plan, room: Room, i: number, side: Side): WallFrame {
  const rc = room.rects[i];
  const r = innerRect(rc);
  const seg = sideSeg(rc, side);
  const y0 = p.levels[room.floor];
  const y1 = p.ceilings[room.floor];
  let U: number, V: number, rotY: number;
  let xz: (u: number, v: number) => [number, number];
  let toU: (t: number) => number;
  switch (side) {
    case 'z0':
      U = r.x1 - r.x0;
      V = r.z1 - r.z0;
      rotY = 0;
      xz = (u, v) => [r.x0 + u, r.z0 + v];
      toU = (t) => t - r.x0;
      break;
    case 'z1':
      U = r.x1 - r.x0;
      V = r.z1 - r.z0;
      rotY = Math.PI;
      xz = (u, v) => [r.x1 - u, r.z1 - v];
      toU = (t) => r.x1 - t;
      break;
    case 'x0':
      U = r.z1 - r.z0;
      V = r.x1 - r.x0;
      rotY = Math.PI / 2;
      xz = (u, v) => [r.x0 + v, r.z1 - u];
      toU = (t) => r.z1 - t;
      break;
    default:
      U = r.z1 - r.z0;
      V = r.x1 - r.x0;
      rotY = -Math.PI / 2;
      xz = (u, v) => [r.x1 - v, r.z0 + u];
      toU = (t) => t - r.z0;
  }
  const openings: Opening[] = [];
  for (const g of p.gaps) {
    if (g.room !== room.id || g.rect !== i || g.side !== side) continue;
    const a = toU(g.t0);
    const b = toU(g.t1);
    openings.push({ gap: g, u0: Math.min(a, b), u1: Math.max(a, b), kind: g.kind, y0: 0, y1: g.kind === 'open' ? y1 - y0 : (g.head ?? (g.kind === 'slide' ? 2.4 : 2.15)) });
  }
  for (const w of p.windows) {
    if (w.axis !== seg.axis || Math.abs(w.line - seg.line) > 0.55 || w.y1 <= y0 || w.y0 >= y1) continue;
    if (w.t1 <= seg.t0 || w.t0 >= seg.t1) continue;
    // a window never runs through a doorway (its casing and the door leaf need solid wall)
    const doors = openings.filter((o) => o.kind !== 'window').map((o) => [o.u0 - DOOR_MARGIN, o.u1 + DOOR_MARGIN] as [number, number]);
    const a = toU(Math.max(seg.t0, w.t0));
    const b = toU(Math.min(seg.t1, w.t1));
    for (const [u0, u1] of subtract(Math.min(a, b), Math.max(a, b), doors)) {
      if (u1 - u0 < MIN_WINDOW) continue;
      openings.push({ u0, u1, kind: 'window', y0: Math.max(0, w.y0 - y0), y1: Math.min(y1, w.y1) - y0 });
    }
  }
  return { side, U, V, rotY, openings, xz };
}

/** Wall spans (u intervals) free of openings that reach below `h` (h = Infinity: any opening). */
export function solidSpans(f: WallFrame, h: number, margin = 0.05): [number, number][] {
  let parts: [number, number][] = [[0, f.U]];
  for (const o of f.openings) {
    if (o.kind === 'window' && o.y0 >= h) continue;
    const c0 = o.u0 - margin;
    const c1 = o.u1 + margin;
    const next: [number, number][] = [];
    for (const [p0, p1] of parts) {
      if (c1 <= p0 || c0 >= p1) next.push([p0, p1]);
      else {
        if (c0 > p0) next.push([p0, c0]);
        if (c1 < p1) next.push([c1, p1]);
      }
    }
    parts = next;
  }
  return parts.filter(([a, b]) => b - a > 0.2);
}

export function longest(spans: [number, number][]): [number, number] | null {
  let best: [number, number] | null = null;
  for (const s of spans) if (!best || s[1] - s[0] > best[1] - best[0]) best = s;
  return best;
}

export const OPPOSITE: Record<Side, Side> = { x0: 'x1', x1: 'x0', z0: 'z1', z1: 'z0' };
export const SIDES4: Side[] = ['z0', 'x1', 'z1', 'x0'];
/** the two sides adjacent to a side */
export const ADJ: Record<Side, [Side, Side]> = { z0: ['x0', 'x1'], z1: ['x1', 'x0'], x0: ['z1', 'z0'], x1: ['z0', 'z1'] };

// ------------------------------------------------------------------------------------ placer
/**
 * Keeps furniture inside the room and clear of door swings, archways, sliding doors and other
 * furniture. Works in villa-local footprints.
 */
export class Placer {
  /** soft blocks keep archways / non-swing doorways clear but may be overridden for a tight fit */
  blocks: (Box2 & { soft?: boolean })[] = [];
  /** allow furniture over soft blocks (compact rooms) */
  tight = false;

  constructor(p: Plan, room: Room) {
    room.rects.forEach((rc, i) => {
      for (const g of p.gaps) {
        if (g.room !== room.id || g.rect !== i) continue;
        const seg = sideSeg(rc, g.side);
        // an internal join between rects of the same room is open floor, not an entrance
        const mid = (g.t0 + g.t1) / 2;
        const out: [number, number] = seg.axis === 'x' ? [seg.line - seg.n[0] * 0.2, mid] : [mid, seg.line - seg.n[1] * 0.2];
        if (room.rects.some((r2, j) => j !== i && out[0] > r2.x0 && out[0] < r2.x1 && out[1] > r2.z0 && out[1] < r2.z1)) continue;
        const w = g.t1 - g.t0;
        let t0 = g.t0;
        let t1 = g.t1;
        let d: number;
        let soft = false;
        if (g.kind === 'door' && swingsInto(p, room, g)) {
          // the open leaf sweeps this side: keep its arc clear
          d = Math.max(0.75, w + 0.02);
        } else if (g.kind === 'open' && w > 1.3) {
          // wide archway: keep a central walkway clear, furniture may flank it
          const inset = Math.min(0.35, (w - 0.9) / 2);
          t0 += inset;
          t1 -= inset;
          d = 0.7;
          soft = true;
        } else {
          d = g.kind === 'slide' ? 0.9 : 0.65;
          soft = g.kind !== 'slide';
        }
        if (seg.axis === 'x') {
          const xa = seg.line;
          const xb = seg.line + seg.n[0] * d;
          this.blocks.push({ x0: Math.min(xa, xb), z0: t0, x1: Math.max(xa, xb), z1: t1, soft });
        } else {
          const za = seg.line;
          const zb = seg.line + seg.n[1] * d;
          this.blocks.push({ x0: t0, z0: Math.min(za, zb), x1: t1, z1: Math.max(za, zb), soft });
        }
      }
    });
  }

  /** footprint of a frame rectangle [u0,u1]×[v0,v1] */
  static fp(f: WallFrame, u0: number, v0: number, u1: number, v1: number): Box2 {
    const a = f.xz(u0, v0);
    const b = f.xz(u1, v1);
    return { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]) };
  }

  free(b: Box2): boolean {
    const e = 0.005;
    return !this.blocks.some((k) => !(this.tight && k.soft) && b.x0 < k.x1 - e && b.x1 > k.x0 + e && b.z0 < k.z1 - e && b.z1 > k.z0 + e);
  }

  /** test a frame rectangle (inside the frame and free); reserve it when ok */
  take(f: WallFrame, u0: number, v0: number, u1: number, v1: number, reserve = true): boolean {
    if (u0 < -0.001 || v0 < -0.001 || u1 > f.U + 0.001 || v1 > f.V + 0.001 || u1 <= u0 || v1 <= v0) return false;
    const b = Placer.fp(f, u0, v0, u1, v1);
    if (!this.free(b)) return false;
    if (reserve) this.blocks.push(b);
    return true;
  }

  /** reserve without testing */
  reserve(f: WallFrame, u0: number, v0: number, u1: number, v1: number) {
    this.blocks.push(Placer.fp(f, u0, v0, u1, v1));
  }

  /**
   * Find a position for a piece of width w and depth d against a wall within the given spans,
   * as close as possible to `prefer` (centre u). Returns the centre u, or null.
   */
  fit(f: WallFrame, spans: [number, number][], w: number, d: number, prefer?: number, v0 = 0, reserve = true): number | null {
    const cands: number[] = [];
    for (const [a, b] of spans) {
      if (b - a < w) continue;
      for (let u = a + w / 2; u <= b - w / 2 + 1e-6; u += 0.05) cands.push(u);
    }
    const target = prefer ?? f.U / 2;
    cands.sort((p, q) => Math.abs(p - target) - Math.abs(q - target));
    for (const u of cands) if (this.take(f, u - w / 2, v0, u + w / 2, v0 + d, reserve)) return u;
    return null;
  }
}

/** Place `fn` (built in a piece frame: x across, z out from the wall, y up) at frame (u, v). */
export function atWall(k: Ctx, f: WallFrame, y: number, u: number, v: number, fn: () => void, turn = 0) {
  const [x, z] = f.xz(u, v);
  k.at(x, y, z, f.rotY + turn, fn);
}

// ------------------------------------------------------------------------------------ door swing
/** how private a room is: a door swings into the more private side (bathrooms open inwards) */
export const PRIVACY: Partial<Record<Room['kind'], number>> = { wet: 5, closet: 4, store: 3, study: 3, puja: 3, bed: 2, kitchen: 1 };

/** the room on the other side of a gap (null: garden) */
export function counterpart(p: Plan, g: Gap): Room | null {
  const room = p.rooms.find((r) => r.id === g.room)!;
  const seg = sideSeg(room.rects[g.rect], g.side);
  for (const h of p.gaps) {
    if (h.room === g.room || Math.abs(h.t0 - g.t0) > 1e-4 || Math.abs(h.t1 - g.t1) > 1e-4) continue;
    const other = p.rooms.find((r) => r.id === h.room)!;
    if (other.floor !== room.floor) continue;
    const s2 = sideSeg(other.rects[h.rect], h.side);
    if (s2.axis === seg.axis && Math.abs(s2.line - seg.line) < 1e-3) return other;
  }
  return null;
}

/** true when the door in gap g opens into `room` (its leaf is drawn there) */
export function swingsInto(p: Plan, room: Room, g: Gap): boolean {
  if (g.kind !== 'door') return false;
  const other = counterpart(p, g);
  if (!other) return false;
  // tiny rooms (maid toilet, utility) get outward / sliding doors: no leaf inside
  const r0 = room.rects[0];
  if (Math.min(r0.x1 - r0.x0, r0.z1 - r0.z0) - 2 * LINING < 1.15) return false;
  if ((room.kind === 'store' && other.kind === 'kitchen') || (room.kind === 'kitchen' && other.kind === 'store')) return false;
  return (PRIVACY[room.kind] ?? 0) > (PRIVACY[other.kind] ?? 0);
}
