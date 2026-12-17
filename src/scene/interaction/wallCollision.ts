import type { Vec2 } from '../../types/serenity';

/**
 * Eye-level walker vs the compound wall. The wall is its solid runs (scene/arch/compoundWall.ts), so
 * where it has an opening — the main gate, a master-plan road crossing — you can walk through; anywhere
 * else a step, a glide or a click-to-go target stops at the wall, on whichever side you are.
 */

export interface WallSeg {
  ax: number;
  az: number;
  /** unit direction a→b */
  ux: number;
  uz: number;
  len: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function buildWallSegs(segs: [Vec2, Vec2][]): WallSeg[] {
  return segs
    .map(([a, b]) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return {
        ax: a[0],
        az: a[1],
        ux: (b[0] - a[0]) / len,
        uz: (b[1] - a[1]) / len,
        len,
        minX: Math.min(a[0], b[0]),
        maxX: Math.max(a[0], b[0]),
        minZ: Math.min(a[1], b[1]),
        maxZ: Math.max(a[1], b[1]),
      };
    })
    .filter((s) => s.len > 1e-3);
}

const near = (s: WallSeg, x: number, z: number, pad: number) => x > s.minX - pad && x < s.maxX + pad && z > s.minZ - pad && z < s.maxZ + pad;

/**
 * Keeps a step that started at (px, pz) on its side of every wall run, at least r from the wall
 * (moves p in place).
 */
export function stopAtWalls(px: number, pz: number, p: { x: number; z: number }, walls: WallSeg[], r: number) {
  const pad = r + Math.hypot(p.x - px, p.z - pz);
  for (const s of walls) {
    if (!near(s, p.x, p.z, pad)) continue;
    // n = left normal; signed distances of the step's start and end
    const s0 = -(px - s.ax) * s.uz + (pz - s.az) * s.ux;
    const s1 = -(p.x - s.ax) * s.uz + (p.z - s.az) * s.ux;
    const t1 = (p.x - s.ax) * s.ux + (p.z - s.az) * s.uz;
    const side = Math.sign(s0) || Math.sign(s1) || 1;
    let crossed = false;
    if (s0 * s1 < 0) {
      const t0 = (px - s.ax) * s.ux + (pz - s.az) * s.uz;
      const tc = t0 + ((t1 - t0) * s0) / (s0 - s1);
      crossed = tc > -r && tc < s.len + r;
    }
    if (crossed || (t1 > 0 && t1 < s.len && Math.abs(s1) < r)) {
      // back to the start's side, r off the wall line
      const t = Math.min(s.len, Math.max(0, t1));
      p.x = s.ax + s.ux * t - s.uz * side * r;
      p.z = s.az + s.uz * t + s.ux * side * r;
      continue;
    }
    // round the wall's open ends (gate posts)
    if (t1 <= 0 || t1 >= s.len) {
      const ex = t1 <= 0 ? s.ax : s.ax + s.ux * s.len;
      const ez = t1 <= 0 ? s.az : s.az + s.uz * s.len;
      const d = Math.hypot(p.x - ex, p.z - ez);
      if (d < r && d > 1e-6) {
        p.x = ex + ((p.x - ex) / d) * r;
        p.z = ez + ((p.z - ez) / d) * r;
      }
    }
  }
}

/** Where a straight walk from a to b first meets a wall run (stopping `stop` short of it), or b. */
export function clipWalk(a: Vec2, b: Vec2, walls: WallSeg[], stop: number): Vec2 {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const L = Math.hypot(dx, dz);
  if (L < 1e-6) return b;
  let best = 1;
  for (const s of walls) {
    // a + (dx,dz)·k = wallStart + u·t  →  solve for k, t
    const den = dx * s.uz - dz * s.ux;
    if (Math.abs(den) < 1e-9) continue;
    const ox = s.ax - a[0];
    const oz = s.az - a[1];
    const k = (ox * s.uz - oz * s.ux) / den;
    const t = (ox * dz - oz * dx) / den;
    if (k > 0 && k < best && t > -stop && t < s.len + stop) best = k;
  }
  if (best >= 1) return b;
  const k = Math.max(0, best - stop / L);
  return [a[0] + dx * k, a[1] + dz * k];
}
