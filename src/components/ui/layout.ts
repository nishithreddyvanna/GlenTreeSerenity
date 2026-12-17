import { useEffect, useState } from 'react';
import { useTourStore } from '../../store/useTourStore';

/** Shared HUD geometry (px). */
export const HUD = {
  margin: 12,
  /** top of panels that sit below the top bar */
  top: 76,
  sidebarWidth: 344,
  railWidth: 52,
  drawerWidth: 404,
  narrowBreakpoint: 768,
} as const;

export function useViewportWidth(): number {
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 1440 : window.innerWidth));
  useEffect(() => {
    const onResize = () => setW(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return w;
}

/**
 * Horizontal space reserved by the left sidebar and the right villa drawer, so centred
 * HUD elements (dock, perf overlay, compass) never collide with them.
 */
export function useHudInsets(): { left: number; right: number; narrow: boolean } {
  const width = useViewportWidth();
  const sidebarOpen = useTourStore((s) => s.sidebarOpen);
  const drawerOpen = useTourStore((s) => s.selectedVilla != null);
  const narrow = width < HUD.narrowBreakpoint;
  if (narrow) return { left: HUD.margin, right: HUD.margin, narrow };
  const left = HUD.margin * 2 + (sidebarOpen ? HUD.sidebarWidth : HUD.railWidth);
  const right = drawerOpen ? HUD.margin * 2 + HUD.drawerWidth : HUD.margin;
  return { left, right, narrow };
}
