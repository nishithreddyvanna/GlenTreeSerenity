import type { Vec2, Vec3, VillaRecord } from '../types/serenity';

/** Architectural 3/4 view of a villa: from the front-left, slightly elevated. */
export function villaShot(v: VillaRecord): { position: Vec3; target: Vec3 } {
  const [cx, cz] = v.positionXZ;
  const r = v.rotationY;
  const front: Vec2 = [Math.sin(r), Math.cos(r)];
  const side: Vec2 = [Math.cos(r), -Math.sin(r)];
  const dist = 30 + v.footprintXZ[0] * 0.6;
  const target: Vec3 = [cx + front[0] * 2, 4.5, cz + front[1] * 2];
  const position: Vec3 = [
    cx + front[0] * dist + side[0] * dist * 0.55,
    15,
    cz + front[1] * dist + side[1] * dist * 0.55,
  ];
  return { position, target };
}

/** Oblique aerial shot of a point of interest. */
export function pointShot(xz: Vec2, radius = 40, height?: number): { position: Vec3; target: Vec3 } {
  const h = height ?? radius * 0.95;
  return {
    position: [xz[0] + radius * 0.75, h, xz[1] + radius * 0.95],
    target: [xz[0], 0, xz[1]],
  };
}

/** Converts camera forward vector to a compass heading in degrees (0 = looking North / -Z, 90 = East). */
export function headingFromForward(fx: number, fz: number): number {
  const deg = (Math.atan2(fx, -fz) * 180) / Math.PI;
  return (deg + 360) % 360;
}
