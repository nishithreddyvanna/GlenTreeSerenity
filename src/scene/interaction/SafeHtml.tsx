import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

interface SafeHtmlProps {
  position: [number, number, number] | THREE.Vector3;
  children: ReactNode;
  /** [nearest, farthest] z-index; keep below the HUD (z-30) */
  zIndexRange?: [number, number];
  /** centre the content on the projected point */
  center?: boolean;
  style?: CSSProperties;
  /** extra class on the label container (next to `scene-label`) */
  className?: string;
}

const _world = new THREE.Vector3();
const _ndc = new THREE.Vector3();

/**
 * Drop-in replacement for the subset of drei <Html> used by the tour (position, zIndexRange,
 * center, style). drei unmounts its per-label React root synchronously inside a layout-effect
 * cleanup, which React 19 reports as a console error ("Attempted to synchronously unmount a root
 * while React was already rendering"). This version gives every mount its own container and
 * defers the root unmount to a macrotask, so labels can mount/unmount freely (StrictMode,
 * layer toggles, hover tooltips) without errors.
 */
export function SafeHtml({ position, children, zIndexRange = [20, 0], center = false, style, className }: SafeHtmlProps) {
  const gl = useThree((s) => s.gl);
  const connected = useThree((s) => s.events.connected) as HTMLElement | undefined;
  const group = useRef<THREE.Group>(null);
  const holder = useRef<{ el: HTMLDivElement; root: Root; shown: boolean } | null>(null);

  useLayoutEffect(() => {
    const target = connected ?? gl.domElement.parentElement;
    if (!target) return;
    const el = document.createElement('div');
    el.className = className ? `scene-label ${className}` : 'scene-label';
    el.style.cssText = 'position:absolute;top:0;left:0;will-change:transform;display:none;';
    target.appendChild(el);
    const root = createRoot(el);
    holder.current = { el, root, shown: false };
    return () => {
      holder.current = null;
      el.remove();
      setTimeout(() => root.unmount(), 0);
    };
  }, [gl, connected, className]);

  // Re-render the portal content whenever this component renders (same contract as drei <Html>).
  useLayoutEffect(() => {
    holder.current?.root.render(
      <div style={{ position: 'absolute', transform: center ? 'translate3d(-50%,-50%,0)' : undefined, ...style }}>
        {children}
      </div>,
    );
  });

  useFrame(({ camera, size }) => {
    const h = holder.current;
    const g = group.current;
    if (!h || !g) return;
    g.getWorldPosition(_world);
    _ndc.copy(_world).project(camera);
    const visible = _ndc.z > -1 && _ndc.z < 1;
    if (visible !== h.shown) {
      h.el.style.display = visible ? 'block' : 'none';
      h.shown = visible;
    }
    if (!visible) return;
    const x = (_ndc.x * 0.5 + 0.5) * size.width;
    const y = (-_ndc.y * 0.5 + 0.5) * size.height;
    h.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    const persp = camera as THREE.PerspectiveCamera;
    const near = persp.near ?? 0.1;
    const far = persp.far ?? 2000;
    const t = THREE.MathUtils.clamp((camera.position.distanceTo(_world) - near) / (far - near), 0, 1);
    h.el.style.zIndex = String(Math.round(zIndexRange[0] + (zIndexRange[1] - zIndexRange[0]) * t));
  });

  return <group ref={group} position={position} />;
}
