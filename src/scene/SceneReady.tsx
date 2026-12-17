import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useTourStore } from '../store/useTourStore';

/** Flags the scene as ready after a few rendered frames (shaders compiled, GPU buffers uploaded). */
export function SceneReady({ frames = 6 }: { frames?: number }) {
  const count = useRef(0);
  useFrame(() => {
    if (count.current > frames) return;
    count.current += 1;
    if (count.current === frames) useTourStore.getState().setSceneReady(true);
  });
  return null;
}
