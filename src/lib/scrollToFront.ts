import type { Map as MLMap, PaddingOptions } from 'maplibre-gl';
import { useTourStore } from '../store/useTourStore';
import { fromLngLat, toLngLat } from './mapGeo';
import { FRONT_PITCH, frontBearing, hudPadding, isMobile, villaFrontCamera } from './mapView';
import type { Vec2 } from '../types/serenity';

/**
 * Scroll in on a villa, a clubhouse or an amenity in the 3D aerial view and the camera glides to its
 * front view: it centres on it, tilts from the near-top view down to the three-quarter front angle
 * and (villa / clubhouse) turns to face the front. The glide follows the scroll wheel, so scrolling
 * back out in the same gesture reverses it; past the front view the wheel zooms as usual. Over
 * empty ground, in 2D and at eye level the wheel is the map's ordinary zoom.
 */

interface Cam {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
  padding: PaddingOptions;
}

/** wheel pixels for the whole glide (≈ 6 mouse-wheel notches) */
const FULL_GLIDE_PX = 650;
/** idle time after which a new scroll starts a new glide */
const GESTURE_GAP_MS = 900;
/** amenity pick radius around the cursor (m) */
const AMENITY_PICK_M = 16;
const TAG = { scrollFront: true };

function inRect(p: Vec2, c: Vec2, size: Vec2, rot: number, grow = 0): boolean {
  const dx = p[0] - c[0];
  const dz = p[1] - c[1];
  const cs = Math.cos(rot);
  const sn = Math.sin(rot);
  return Math.abs(dx * cs - dz * sn) <= size[0] / 2 + grow && Math.abs(dx * sn + dz * cs) <= size[1] / 2 + grow;
}

/** front-view camera of what is under the cursor, if anything */
function targetAt(m: MLMap, x: number, y: number): Omit<Cam, 'padding'> | null {
  const data = useTourStore.getState().data;
  if (!data) return null;
  const ll = m.unproject([x, y]);
  const p = fromLngLat(ll.lng, ll.lat);
  const villa = data.villas.find((v) => inRect(p, v.positionXZ, v.footprintXZ, v.rotationY));
  if (villa) return villaFrontCamera(villa);
  const club = data.clubhouses.find((c) => inRect(p, c.positionXZ, c.footprintXZ, c.rotationY, 4));
  if (club) {
    const dist = Math.max(...club.footprintXZ) * 2.4;
    return {
      center: toLngLat(club.positionXZ[0], club.positionXZ[1]),
      zoom: 21.3 - 0.8 * Math.log2(dist / 12),
      pitch: FRONT_PITCH,
      bearing: frontBearing(club.rotationY),
    };
  }
  let best: { d: number; xz: Vec2 } | null = null;
  for (const a of data.amenities) {
    const d = Math.hypot(a.positionXZ[0] - p[0], a.positionXZ[1] - p[1]);
    if (d < AMENITY_PICK_M && (!best || d < best.d)) best = { d, xz: a.positionXZ };
  }
  if (best) {
    // an amenity has no front: keep the heading, tilt down onto it
    return { center: toLngLat(best.xz[0], best.xz[1]), zoom: isMobile() ? 18.6 : 19.1, pitch: FRONT_PITCH, bearing: m.getBearing() };
  }
  return null;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
function lerpAngle(a: number, b: number, t: number) {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return a + d * t;
}

export function attachScrollToFront(m: MLMap): () => void {
  let glide: { from: Cam; to: Cam; t: number; shown: number } | null = null;
  let lastWheel = 0;
  let raf = 0;

  const end = () => {
    glide = null;
    cancelAnimationFrame(raf);
    raf = 0;
  };

  const apply = (t: number) => {
    if (!glide) return;
    const { from, to } = glide;
    const e = ease(t);
    const pad = (k: keyof PaddingOptions) => lerp(from.padding[k] ?? 0, to.padding[k] ?? 0, e);
    m.jumpTo(
      {
        center: [lerp(from.center[0], to.center[0], e), lerp(from.center[1], to.center[1], e)],
        zoom: lerp(from.zoom, to.zoom, e),
        pitch: lerp(from.pitch, to.pitch, e),
        bearing: lerpAngle(from.bearing, to.bearing, e),
        padding: { top: pad('top'), bottom: pad('bottom'), left: pad('left'), right: pad('right') },
      },
      TAG,
    );
  };

  // ease the shown position toward the wheel's target, for smooth mouse wheels and trackpads alike
  const tick = () => {
    raf = 0;
    if (!glide) return;
    const d = glide.t - glide.shown;
    glide.shown = Math.abs(d) < 0.002 ? glide.t : glide.shown + d * 0.22;
    apply(glide.shown);
    if (glide.shown !== glide.t) raf = requestAnimationFrame(tick);
    else if (glide.t <= 0) end(); // backed all the way out: the wheel is the map's again
  };

  const onWheel = (e: WheelEvent) => {
    const st = useTourStore.getState();
    if (st.mapView !== '3d' || st.cameraDriver !== 'map' || st.viewMode === 'streetWalk' || st.nearbyOpen) return;
    const px = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * 800 : e.deltaY;
    if (!px) return;
    const now = performance.now();
    const fresh = now - lastWheel > GESTURE_GAP_MS;
    lastWheel = now;
    const zoomIn = px < 0;

    if (!glide && zoomIn && fresh) {
      const rect = m.getCanvasContainer().getBoundingClientRect();
      const to = targetAt(m, e.clientX - rect.left, e.clientY - rect.top);
      if (!to || to.zoom <= m.getZoom() + 0.15) return; // nothing to glide to, or already there
      const c = m.getCenter();
      glide = {
        from: { center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing(), padding: m.getPadding() },
        to: { ...to, padding: hudPadding() },
        t: 0,
        shown: 0,
      };
    }
    if (!glide) return;
    // at the front view, scrolling further in is the map's ordinary zoom
    if (zoomIn && glide.t >= 1 && glide.shown >= 1) {
      end();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    glide.t = Math.min(1, Math.max(0, glide.t - px / FULL_GLIDE_PX));
    if (!raf) raf = requestAnimationFrame(tick);
  };

  // any other camera move (drag, rotate, a button flight) ends the glide
  const onMoveStart = (ev: { scrollFront?: boolean }) => {
    if (!ev.scrollFront && glide) end();
  };

  const el = m.getContainer();
  el.addEventListener('wheel', onWheel, { capture: true, passive: false });
  m.on('movestart', onMoveStart);
  return () => {
    end();
    el.removeEventListener('wheel', onWheel, { capture: true });
    m.off('movestart', onMoveStart);
  };
}
