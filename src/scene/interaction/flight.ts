import { Vector3 } from 'three';

/**
 * Cinematic camera flight between two (position, target) shots.
 * The target moves along an eased straight line; the camera orbits around the moving target
 * with log-interpolated distance and shortest-path azimuth, lifting up mid-flight when the
 * target travels far so the camera never scrapes through buildings.
 */
export interface Flight {
  fromPos: Vector3;
  fromTarget: Vector3;
  toPos: Vector3;
  toTarget: Vector3;
  duration: number;
  elapsed: number;
  /** extra distance multiplier at mid-flight (0 = none) */
  arc: number;
  onDone?: () => void;
}

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

interface Sph {
  r: number;
  polar: number;
  az: number;
}

function toSph(offset: Vector3): Sph {
  const r = Math.max(offset.length(), 1e-4);
  return {
    r,
    polar: Math.acos(Math.min(1, Math.max(-1, offset.y / r))),
    az: Math.atan2(offset.x, offset.z),
  };
}

function shortestAngle(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createFlight(
  fromPos: Vector3,
  fromTarget: Vector3,
  toPos: Vector3,
  toTarget: Vector3,
  duration: number,
  onDone?: () => void,
): Flight {
  const travel = fromTarget.distanceTo(toTarget);
  const d0 = fromPos.distanceTo(fromTarget);
  const d1 = toPos.distanceTo(toTarget);
  const arc = Math.min(1.1, Math.max(0, travel / (Math.max(d0, d1) + 40) - 0.15) * 0.9);
  return {
    fromPos: fromPos.clone(),
    fromTarget: fromTarget.clone(),
    toPos: toPos.clone(),
    toTarget: toTarget.clone(),
    duration: Math.max(0.01, duration),
    elapsed: 0,
    arc,
    onDone,
  };
}

const _o0 = new Vector3();
const _o1 = new Vector3();

/** Advances the flight; writes the interpolated shot into outPos/outTarget. Returns true when finished. */
export function stepFlight(f: Flight, dt: number, outPos: Vector3, outTarget: Vector3): boolean {
  f.elapsed = Math.min(f.duration, f.elapsed + dt);
  const t = f.elapsed / f.duration;
  const e = easeInOutCubic(t);

  outTarget.lerpVectors(f.fromTarget, f.toTarget, e);

  const s0 = toSph(_o0.subVectors(f.fromPos, f.fromTarget));
  const s1 = toSph(_o1.subVectors(f.toPos, f.toTarget));
  const lift = 1 + f.arc * Math.sin(Math.PI * e);
  const r = Math.exp(Math.log(s0.r) + (Math.log(s1.r) - Math.log(s0.r)) * e) * lift;
  let polar = s0.polar + (s1.polar - s0.polar) * e;
  // while lifted, keep the camera looking down a bit more (reads as an aerial hop)
  polar = Math.max(0.05, polar - f.arc * 0.35 * Math.sin(Math.PI * e));
  const az = s0.az + shortestAngle(s0.az, s1.az) * e;

  outPos.set(
    outTarget.x + r * Math.sin(polar) * Math.sin(az),
    outTarget.y + r * Math.cos(polar),
    outTarget.z + r * Math.sin(polar) * Math.cos(az),
  );
  return t >= 1;
}
