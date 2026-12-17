import type { RoadRecord, Vec2 } from '../../types/serenity';
import { distToPolyline } from '../../lib/geo';
import type { GeoBuilder, PrimOpts } from './GeoBuilder';

/** Road cross-section rules (meters). */
export function sidewalkWidth(r: RoadRecord): number {
  if (r.kind === 'masterplan') return r.widthFt >= 150 ? 3 : r.widthFt >= 120 ? 2.5 : 2;
  if (r.kind === 'primary') return 1.8;
  return 1.3;
}

export function carriageHalf(r: RoadRecord): number {
  return r.widthM / 2 - sidewalkWidth(r);
}

export function roadRank(r: RoadRecord): number {
  return r.kind === 'masterplan' ? 3 : r.kind === 'primary' ? 2 : 1;
}

/** Polyline extended at both ends (used so junction tests cover a road's mouth). */
export function extendPolyline(pts: Vec2[], ext: number): Vec2[] {
  if (pts.length < 2 || ext <= 0) return pts;
  const a = pts[0];
  const a2 = pts[1];
  const b = pts[pts.length - 1];
  const b2 = pts[pts.length - 2];
  const la = Math.hypot(a[0] - a2[0], a[1] - a2[1]) || 1;
  const lb = Math.hypot(b[0] - b2[0], b[1] - b2[1]) || 1;
  return [
    [a[0] + ((a[0] - a2[0]) / la) * ext, a[1] + ((a[1] - a2[1]) / la) * ext],
    ...pts.slice(1, -1),
    [b[0] + ((b[0] - b2[0]) / lb) * ext, b[1] + ((b[1] - b2[1]) / lb) * ext],
  ];
}

/** True if either endpoint of `other` sits inside `road`'s right-of-way (a T junction). */
export function joins(other: RoadRecord, road: RoadRecord, tol = 2): boolean {
  const e = [other.points[0], other.points[other.points.length - 1]];
  return e.some((p) => distToPolyline(p, road.points) < road.widthM / 2 + tol);
}

/** Free intervals [s0, s1] (distance along a→b) where blocked(p) is false. */
export function freeIntervals(a: Vec2, b: Vec2, blocked: (p: Vec2) => boolean, step = 0.6): [number, number][] {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const out: [number, number][] = [];
  if (L < 1e-3) return out;
  const n = Math.max(1, Math.ceil(L / step));
  let start = -1;
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * L;
    const p: Vec2 = [a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L];
    const free = !blocked(p);
    if (free && start < 0) start = s;
    if ((!free || i === n) && start >= 0) {
      const end = free ? s : Math.max(start, s - L / n);
      if (end - start > 0.3) out.push([start, end]);
      start = -1;
    }
  }
  return out;
}

/** Box aligned with segment a→b: spans [s0,s1] along it, centred at lateral offset `off` (left +). */
export function segmentBox(
  g: GeoBuilder,
  a: Vec2,
  b: Vec2,
  s0: number,
  s1: number,
  off: number,
  width: number,
  y0: number,
  y1: number,
  opts: PrimOpts,
) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = (b[0] - a[0]) / L;
  const dz = (b[1] - a[1]) / L;
  const nx = dz;
  const nz = -dx;
  const sm = (s0 + s1) / 2;
  const cx = a[0] + dx * sm + nx * off;
  const cz = a[1] + dz * sm + nz * off;
  const rot = Math.atan2(-dz, dx);
  g.frame(cx, 0, cz, rot, () => {
    g.box(0, (y0 + y1) / 2, 0, s1 - s0, y1 - y0, width, opts);
  });
}

/** Flat quad aligned with segment a→b (for markings). */
export function segmentQuad(g: GeoBuilder, a: Vec2, b: Vec2, s0: number, s1: number, off0: number, off1: number, y: number, opts: PrimOpts) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = (b[0] - a[0]) / L;
  const dz = (b[1] - a[1]) / L;
  const nx = dz;
  const nz = -dx;
  const P = (s: number, o: number): Vec2 => [a[0] + dx * s + nx * o, a[1] + dz * s + nz * o];
  g.flatQuad([P(s0, off0), P(s1, off0), P(s1, off1), P(s0, off1)], y, opts);
}

/** Vertical skirt along a polyline at lateral offset (left +), facing outward from the centreline. */
export function skirt(g: GeoBuilder, pts: Vec2[], off: number, y0: number, y1: number, closed: boolean, opts: PrimOpts) {
  const n = pts.length;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-3) continue;
    const dx = (b[0] - a[0]) / L;
    const dz = (b[1] - a[1]) / L;
    const rot = Math.atan2(-dz, dx);
    const nx = dz;
    const nz = -dx;
    const cx = (a[0] + b[0]) / 2 + nx * off;
    const cz = (a[1] + b[1]) / 2 + nz * off;
    // local +Z of this frame is world (sin r, cos r) = (−dz, dx)·(−1)… = −left normal; choose facing by sign
    g.frame(cx, 0, cz, rot, () => {
      g.quadZ(-L / 2, L / 2, y0, y1, 0, opts, off >= 0 ? -1 : 1);
    });
  }
}
