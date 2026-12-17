import type { Vec2 } from '../types/serenity';

export function pointInPolygon([x, z]: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function polygonCentroid(poly: Vec2[]): Vec2 {
  let x = 0;
  let z = 0;
  for (const p of poly) {
    x += p[0];
    z += p[1];
  }
  return [x / poly.length, z / poly.length];
}

export function polygonArea(poly: Vec2[]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(a / 2);
}

export function polygonBounds(poly: Vec2[]): { min: Vec2; max: Vec2 } {
  const min: Vec2 = [Infinity, Infinity];
  const max: Vec2 = [-Infinity, -Infinity];
  for (const [x, z] of poly) {
    min[0] = Math.min(min[0], x);
    min[1] = Math.min(min[1], z);
    max[0] = Math.max(max[0], x);
    max[1] = Math.max(max[1], z);
  }
  return { min, max };
}

export function polylineLength(pts: Vec2[], closed = false): number {
  let L = 0;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    L += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return L;
}

/** Evenly samples points along a polyline. Returns position + unit tangent for each sample. */
export function samplePolyline(
  pts: Vec2[],
  spacing: number,
  opts: { closed?: boolean; startOffset?: number; endTrim?: number } = {},
): { p: Vec2; t: Vec2 }[] {
  const { closed = false, startOffset = spacing / 2, endTrim = 0 } = opts;
  const out: { p: Vec2; t: Vec2 }[] = [];
  const total = polylineLength(pts, closed) - endTrim;
  const n = closed ? pts.length : pts.length - 1;
  let segStart = 0;
  let d = startOffset;
  for (let i = 0; i < n && d <= total; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const t: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    while (d <= segStart + len && d <= total) {
      const k = (d - segStart) / len;
      out.push({ p: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], t });
      d += spacing;
    }
    segStart += len;
  }
  return out;
}

/** Distance from point to segment. */
export function distToSegment([px, pz]: Vec2, [ax, az]: Vec2, [bx, bz]: Vec2): number {
  const dx = bx - ax;
  const dz = bz - az;
  const L2 = dx * dx + dz * dz;
  let t = L2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

export function distToPolyline(p: Vec2, pts: Vec2[], closed = false): number {
  let d = Infinity;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) d = Math.min(d, distToSegment(p, pts[i], pts[(i + 1) % pts.length]));
  return d;
}

/** Corners of a rotated rectangle (villa plot / building) in world XZ. Local +Z = front. */
export function rectCorners(center: Vec2, size: Vec2, rotationY: number): Vec2[] {
  const [w, d] = size;
  const c = Math.cos(rotationY);
  const s = Math.sin(rotationY);
  return ([
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
  ] as Vec2[]).map(([x, z]) => [center[0] + x * c + z * s, center[1] - x * s + z * c]);
}

/** Transforms a villa-local (x, z) offset to world XZ. Matches THREE rotation about +Y. */
export function localToWorld(center: Vec2, rotationY: number, [x, z]: Vec2): Vec2 {
  const c = Math.cos(rotationY);
  const s = Math.sin(rotationY);
  return [center[0] + x * c + z * s, center[1] - x * s + z * c];
}

/** Deterministic PRNG (mulberry32) for repeatable procedural placement. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
