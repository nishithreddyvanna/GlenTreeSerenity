import * as THREE from 'three';
import type { VillaRecord } from '../../types/serenity';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Archetype → plot stretch (corner plots have irregular frontage), kept within sane limits. */
export function villaScale(v: VillaRecord, a: { W: number; D: number }): [number, number] {
  return [clamp(v.footprintXZ[0] / a.W, 0.75, 1.35), clamp(v.footprintXZ[1] / a.D, 0.85, 1.2)];
}

/** World matrix of a villa archetype placed on its plot. */
export function villaMatrix(v: VillaRecord, a: { W: number; D: number }): THREE.Matrix4 {
  const [sx, sz] = villaScale(v, a);
  return new THREE.Matrix4().compose(
    new THREE.Vector3(v.positionXZ[0], 0, v.positionXZ[1]),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), v.rotationY),
    new THREE.Vector3(sx, 1, sz),
  );
}
