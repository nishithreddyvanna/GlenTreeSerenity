/** Converts camera forward vector to a compass heading in degrees (0 = looking North / -Z, 90 = East). */
export function headingFromForward(fx: number, fz: number): number {
  const deg = (Math.atan2(fx, -fz) * 180) / Math.PI;
  return (deg + 360) % 360;
}
