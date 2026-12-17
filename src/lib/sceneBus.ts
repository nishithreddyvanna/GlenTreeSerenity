import { Vector3 } from 'three';

/**
 * Mutable, non-reactive values shared between scene components every frame
 * (writing these to zustand each frame would cause needless React re-renders).
 */
export const sceneBus = {
  /** current orbit target (written by CameraRig every frame) */
  controlsTarget: new Vector3(10, 0, -18),
  /** current camera → target distance (written by CameraRig) */
  cameraDistance: 400,
  /** current camera position (written by CameraRig) */
  cameraPosition: new Vector3(30, 330, 390),
  /** true while the camera is animating to a requested shot */
  transitioning: false,
};
