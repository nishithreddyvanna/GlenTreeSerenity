import { useEffect } from 'react';
import { addAfterEffect, addEffect, useThree } from '@react-three/fiber';
import { useTourStore } from '../store/useTourStore';

/**
 * Collects whole-frame renderer statistics (shadow pass + main pass + post-processing passes)
 * by disabling three's per-render auto reset and resetting once per frame instead.
 * Publishes to the store every 500 ms and to window.__SERENITY__ for QA scripts.
 */
export function PerfProbe() {
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    gl.info.autoReset = false;
    let frames = 0;
    let windowStart = performance.now();
    let lastFrameStart = windowStart;
    let frameMsAcc = 0;

    const unsubBefore = addEffect(() => {
      gl.info.reset();
      lastFrameStart = performance.now();
    });
    const unsubAfter = addAfterEffect(() => {
      frames += 1;
      frameMsAcc += performance.now() - lastFrameStart;
      const now = performance.now();
      const elapsed = now - windowStart;
      if (elapsed >= 500) {
        const stats = {
          fps: Math.round((frames * 1000) / elapsed),
          frameMs: Math.round((frameMsAcc / frames) * 100) / 100,
          drawCalls: gl.info.render.calls,
          triangles: gl.info.render.triangles,
          geometries: gl.info.memory.geometries,
          textures: gl.info.memory.textures,
        };
        useTourStore.getState().setPerfStats(stats);
        window.__SERENITY__ = { perf: stats, villas: useTourStore.getState().data?.villas.length ?? 0 };
        frames = 0;
        frameMsAcc = 0;
        windowStart = now;
      }
    });
    return () => {
      unsubBefore();
      unsubAfter();
      gl.info.autoReset = true;
    };
  }, [gl]);

  return null;
}
