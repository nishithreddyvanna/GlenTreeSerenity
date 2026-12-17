import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';

export interface DomLabel {
  id: string;
  text: string;
  position: [number, number, number];
  className: string;
  /** hide when the camera is farther than this from the label (m) */
  maxDistance?: number;
}

/**
 * Lightweight screen-space labels: plain DOM nodes positioned once per frame (one useFrame for
 * all labels). Avoids a React root per label (drei <Html>), which logs unmount errors under
 * React 19 StrictMode. Stacks under the HUD (z-index 10, like zIndexRange [10, 0]).
 */
export function useDomLabels(labels: DomLabel[], visible: boolean) {
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const nodes = useRef<{ el: HTMLDivElement; pos: THREE.Vector3; max: number; shown: boolean }[]>([]);
  const container = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const parent = gl.domElement.parentElement;
    if (!parent) return;
    const root = document.createElement('div');
    root.className = 'scene-label';
    root.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:10;';
    parent.appendChild(root);
    container.current = root;
    nodes.current = labels.map((l) => {
      const el = document.createElement('div');
      el.className = l.className;
      el.textContent = l.text;
      el.style.cssText = 'position:absolute;left:0;top:0;will-change:transform;display:none;';
      root.appendChild(el);
      return { el, pos: new THREE.Vector3(...l.position), max: l.maxDistance ?? Infinity, shown: false };
    });
    return () => {
      root.remove();
      container.current = null;
      nodes.current = [];
    };
  }, [gl, labels]);

  useEffect(() => {
    if (container.current) container.current.style.display = visible ? 'block' : 'none';
  }, [visible, labels]);

  const v = useRef(new THREE.Vector3()).current;
  useFrame(({ camera }) => {
    if (!visible) return;
    const w = size.width / 2;
    const h = size.height / 2;
    for (const n of nodes.current) {
      const dist = camera.position.distanceTo(n.pos);
      v.copy(n.pos).project(camera);
      const show = dist <= n.max && v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      if (show !== n.shown) {
        n.el.style.display = show ? 'block' : 'none';
        n.shown = show;
      }
      if (show) n.el.style.transform = `translate(-50%, -50%) translate(${(v.x * w + w).toFixed(1)}px, ${(-v.y * h + h).toFixed(1)}px)`;
    }
  });
}
