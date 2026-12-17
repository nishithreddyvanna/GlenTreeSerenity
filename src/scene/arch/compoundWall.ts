import { distToPolyline } from '../../lib/geo';
import type { RoadRecord, SerenityData, Vec2 } from '../../types/serenity';
import { freeIntervals } from './roadKit';

/**
 * The compound wall's solid runs: the site boundary minus its gaps (the main gate, the master-plan
 * road crossings and wherever an external road passes). The 3D wall and the eye-level walker's
 * collision both use this, so you can walk out exactly where the wall has an opening.
 */
export function compoundWallRuns(data: SerenityData, roads: RoadRecord[]): { a: Vec2; b: Vec2; s0: number; s1: number }[] {
  const B = data.site.boundaryXZ;
  const gapBlocked = (p: Vec2) =>
    data.site.wallGaps.some((g) => Math.hypot(p[0] - g.centerXZ[0], p[1] - g.centerXZ[1]) < g.widthM / 2) ||
    roads.some((r) => r.external && distToPolyline(p, r.points) < r.widthM / 2 + 0.5);
  const out: { a: Vec2; b: Vec2; s0: number; s1: number }[] = [];
  for (let i = 0; i < B.length; i++) {
    const a = B[i];
    const b = B[(i + 1) % B.length];
    for (const [s0, s1] of freeIntervals(a, b, gapBlocked, 0.5)) out.push({ a, b, s0, s1 });
  }
  return out;
}

/** the solid runs as world segments */
export function compoundWallSegments(data: SerenityData, roads: RoadRecord[]): [Vec2, Vec2][] {
  return compoundWallRuns(data, roads).map(({ a, b, s0, s1 }) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const at = (s: number): Vec2 => [a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L];
    return [at(s0), at(s1)];
  });
}
