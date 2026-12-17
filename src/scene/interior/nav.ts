import type { Vector3 } from 'three';
import type { Vec2, Vec3, VillaRecord, VillaSpot } from '../../types/serenity';

/** Eye-level pose: where to stand, where to look, lens. */
export interface EyePose {
  eye: Vec3;
  look: Vec3;
  fov: number;
}

/**
 * Walkable interior of the villa being visited (world space). Supplied by the interior builder;
 * CameraRig uses it for floor heights, stairs, wall collisions, room names and door-to-door paths.
 */
export interface InteriorNav {
  villa: VillaRecord;
  /** true if (x,z) is inside the villa plot (interior rules apply there) */
  contains(x: number, z: number): boolean;
  /** feet height at (x,z) for a walker whose feet are at `y` (handles stairs) */
  groundY(x: number, z: number, y: number): number;
  /** pushes `p` (feet position) out of interior walls — and furniture unless `furniture` is false — in place */
  collide(p: Vector3, furniture?: boolean): void;
  /** true if a feet position is inside one of the villa's indoor rooms (not the garden, porch or decks) */
  indoors(p: Vector3): boolean;
  /** feet position (world) on the garden side of the main door */
  frontDoor: Vector3;
  /** floor index and room name at a feet position, or null outside the rooms */
  room(p: Vector3): { floor: number; name: string } | null;
  /**
   * the floor hotspot to go to for a click at `p` (feet height `p.y` picks the floor): the nearest
   * spot of the room it falls in, or null outside the rooms / before the interior is built
   */
  spotFor(p: Vector3): { feet: Vector3; look: Vector3 } | null;
  /** walking waypoints (feet positions) from `from` to `to`, through doors and stairs */
  route(from: Vector3, to: Vector3): Vector3[];
  /** standing pose for a named spot */
  pose(spot: VillaSpot): EyePose;
}

/** Street pose in front of a villa (no interior needed): middle of the road, looking at the facade. */
export function streetPose(v: VillaRecord): EyePose {
  const r = v.rotationY;
  const fx = Math.sin(r);
  const fz = Math.cos(r);
  const back = v.footprintXZ[1] / 2 + (v.roadWidthFt * 0.3048) / 2;
  const [cx, cz] = v.positionXZ;
  const eye: Vec3 = [cx + fx * back, 1.6, cz + fz * back];
  const look: Vec3 = [cx, 5.2, cz];
  return { eye, look, fov: 80 };
}

/** horizontal unit direction of a pose */
export function poseDir(p: EyePose): Vec2 {
  const dx = p.look[0] - p.eye[0];
  const dz = p.look[2] - p.eye[2];
  const l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}
