import type { HalfPlane, Vec2, VillaRecord } from '../types/serenity';
import { pointInPolygon, rectCorners } from './geo';

/**
 * Villa plot clean-up, applied once when the data loads (every consumer then sees the same plots):
 *
 * 1. Back-to-back plots that overlap by more than the rear hedge band get their depth trimmed so they
 *    meet at the shared rear line (the front edge stays where it is). A plot cut by the compound wall
 *    keeps its depth: its neighbour takes the trim.
 * 2. A plot whose rectangle crosses the compound wall (a corner plot on a diagonal stretch of the site
 *    boundary) gets `plotClip`: the boundary edges that cut it, as world half-planes that keep the site
 *    side. Its lawn, hedges, tile and border are clipped there, so nothing shows past the wall.
 */

/** overlap (m) tolerated at the shared rear line: the two rear hedges */
const REAR_TOLERANCE = 0.9;

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];

/** villa-local (x, z) of a world point (local +Z = front) */
function toLocal(v: VillaRecord, p: Vec2): Vec2 {
  const [dx, dz] = sub(p, v.positionXZ);
  const c = Math.cos(v.rotationY);
  const s = Math.sin(v.rotationY);
  return [dx * c - dz * s, dx * s + dz * c];
}

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o = (p: Vec2, q: Vec2, r: Vec2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** boundary edges crossing the plot rectangle, as half-planes keeping the plot centre's side */
function wallCuts(v: VillaRecord, boundary: Vec2[]): HalfPlane[] {
  const rect = rectCorners(v.positionXZ, v.footprintXZ, v.rotationY);
  if (rect.every((p) => pointInPolygon(p, boundary))) return [];
  const out: HalfPlane[] = [];
  for (let i = 0; i < boundary.length; i++) {
    const a = boundary[i];
    const b = boundary[(i + 1) % boundary.length];
    const crosses =
      rect.some((p, k) => segmentsCross(a, b, p, rect[(k + 1) % 4])) || pointInPolygon(a, rect) || pointInPolygon(b, rect);
    if (!crosses) continue;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let nx = -(b[1] - a[1]) / L;
    let nz = (b[0] - a[0]) / L;
    let c = -(nx * a[0] + nz * a[1]);
    if (nx * v.positionXZ[0] + nz * v.positionXZ[1] + c < 0) {
      nx = -nx;
      nz = -nz;
      c = -c;
    }
    out.push({ nx, nz, c });
  }
  return out;
}

export function tidyVillaPlots(villas: VillaRecord[], boundary: Vec2[]): VillaRecord[] {
  const cut = villas.map((v) => wallCuts(v, boundary).length > 0);
  const trim = villas.map(() => 0);

  for (let i = 0; i < villas.length; i++) {
    const A = villas[i];
    for (let j = i + 1; j < villas.length; j++) {
      const B = villas[j];
      if (Math.cos(A.rotationY - B.rotationY) > -0.9) continue; // back-to-back = facing opposite ways
      const reach = (Math.hypot(...A.footprintXZ) + Math.hypot(...B.footprintXZ)) / 2;
      if (Math.hypot(...sub(A.positionXZ, B.positionXZ)) > reach) continue;
      // B's rectangle in A's frame: must sit behind A and share some frontage
      const pts = rectCorners(B.positionXZ, B.footprintXZ, B.rotationY).map((p) => toLocal(A, p));
      const xs = pts.map((p) => p[0]);
      const zs = pts.map((p) => p[1]);
      const [w, d] = A.footprintXZ;
      if (toLocal(A, B.positionXZ)[1] >= 0) continue;
      if (Math.min(w / 2, Math.max(...xs)) - Math.max(-w / 2, Math.min(...xs)) < 0.5) continue;
      const overlap = Math.max(...zs) + d / 2;
      if (overlap <= REAR_TOLERANCE) continue;
      const [ta, tb] = cut[i] === cut[j] ? [overlap / 2, overlap / 2] : cut[i] ? [0, overlap] : [overlap, 0];
      trim[i] = Math.max(trim[i], ta);
      trim[j] = Math.max(trim[j], tb);
    }
  }

  return villas.map((v, i) => {
    let out = v;
    if (trim[i] > 0) {
      // shorter plot, same front edge: the centre moves forward by half the trim
      const s = trim[i] / 2;
      out = {
        ...v,
        footprintXZ: [v.footprintXZ[0], v.footprintXZ[1] - trim[i]],
        positionXZ: [v.positionXZ[0] + Math.sin(v.rotationY) * s, v.positionXZ[1] + Math.cos(v.rotationY) * s],
      };
    }
    const clip = cut[i] ? wallCuts(out, boundary) : [];
    return clip.length ? { ...out, plotClip: clip } : out;
  });
}

/** Clips a convex polygon to the kept side of half-planes (Sutherland–Hodgman). */
export function clipToHalfPlanes(poly: Vec2[], planes: HalfPlane[] | undefined): Vec2[] {
  if (!planes?.length) return poly;
  let out = poly;
  for (const { nx, nz, c } of planes) {
    const f = (p: Vec2) => nx * p[0] + nz * p[1] + c;
    const next: Vec2[] = [];
    for (let k = 0; k < out.length; k++) {
      const p = out[k];
      const q = out[(k + 1) % out.length];
      const fp = f(p);
      const fq = f(q);
      if (fp >= 0) next.push(p);
      if (fp >= 0 !== fq >= 0) {
        const t = fp / (fp - fq);
        next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    out = next;
  }
  return out;
}
