import maplibregl, { type Map as MLMap, type PaddingOptions } from 'maplibre-gl';
import { useTourStore } from '../store/useTourStore';
import { HUD } from '../components/ui/layout';
import { bearingTo, toLngLat } from './mapGeo';
import type { Vec3, VillaRecord } from '../types/serenity';

/**
 * Imperative controller for the MapLibre satellite map that sits under the 3D scene.
 * In aerial mode the map IS the camera: every aerial move (home, villa front, tilt, rotate,
 * 2D/3D) goes through here, with the reference project's values.
 */

/** default 3D tilt (degrees) of the project view */
export const DEF_TILT = 16;
export const MAX_PITCH = 85;

type Listener = () => void;

export const mapView = {
  map: null as MLMap | null,
  /** pitch the user last chose in 3D, restored when coming back from 2D */
  tilt3d: DEF_TILT,
  /** called by the custom layer on every map frame (R3F renders the 3D scene here) */
  onRender: null as null | ((matrix: Float64Array | number[]) => void),
  listeners: new Set<Listener>(),
  /** one-shot: the 2D/3D switch just made comes with its own flight, so applyMapView leaves the camera alone */
  flightHandlesTilt: false,
};

/**
 * Switch 2D ↔ 3D when the caller is about to fly the camera itself (that flight sets the new pitch;
 * the usual tilt ease would cancel it). Returns whether the view changed.
 */
export function switchMapViewForFlight(view: '2d' | '3d'): boolean {
  const st = useTourStore.getState();
  if (st.mapView === view) return false;
  const m = mapView.map;
  if (view === '2d' && m && m.getPitch() > 1) mapView.tilt3d = m.getPitch();
  mapView.flightHandlesTilt = true;
  st.setMapView(view);
  return true;
}

export function setMap(m: MLMap | null) {
  mapView.map = m;
  mapView.listeners.forEach((l) => l());
}

export function onMapChange(l: Listener): () => void {
  mapView.listeners.add(l);
  return () => mapView.listeners.delete(l);
}

export const isMobile = () => window.innerWidth < 860 && window.innerHeight > window.innerWidth;
const isNarrow = () => window.innerWidth < HUD.narrowBreakpoint;

/** Screen space taken by the HUD (sidebar, villa drawer, top bar, dock), so framing avoids it. */
export function hudPadding(extra = 0): PaddingOptions {
  const st = useTourStore.getState();
  if (isNarrow()) return { top: HUD.top + 10 + extra, bottom: 110 + extra, left: 16 + extra, right: 16 + extra };
  const left = HUD.margin * 2 + (st.sidebarOpen ? HUD.sidebarWidth : HUD.railWidth);
  const right = st.selectedVilla != null || st.nearbyOpen ? HUD.margin * 2 + HUD.drawerWidth : HUD.margin + 60;
  return { top: HUD.top + 20 + extra, bottom: 120 + extra, left: left + extra, right: right + extra };
}
const NO_PAD: PaddingOptions = { top: 0, bottom: 0, left: 0, right: 0 };

/** Camera that frames every villa and amenity of the project (reference: projectCamera). */
export function projectCamera(is3d: boolean): maplibregl.FlyToOptions | null {
  const m = mapView.map;
  const data = useTourStore.getState().data;
  if (!m || !data) return null;
  const bounds = new maplibregl.LngLatBounds();
  for (const v of data.villas) bounds.extend(toLngLat(v.positionXZ[0], v.positionXZ[1]));
  for (const c of data.clubhouses) bounds.extend(toLngLat(c.positionXZ[0], c.positionXZ[1]));
  const brg = isMobile() ? -72 : -18;
  const cam = m.cameraForBounds(bounds, { padding: hudPadding(), bearing: brg });
  if (!cam) return null;
  return { center: cam.center, zoom: (cam.zoom ?? 16) - (is3d ? 0.05 : 0), bearing: brg, pitch: is3d ? mapView.tilt3d : 0, padding: NO_PAD };
}

export function is3D(): boolean {
  return useTourStore.getState().mapView === '3d';
}

/** Recenter: fly back to the whole project (reference: goHome / goHomeKeep). */
export function flyHome(duration = 1800) {
  const m = mapView.map;
  const cam = projectCamera(is3D());
  if (!m || !cam) return;
  m.flyTo({ ...cam, duration, essential: true });
}

/** pitch of the three-quarter front views */
export const FRONT_PITCH = 58;

/** Map bearing that looks back at a front facing local +Z rotated by rotationY, swung 0.55 rad aside. */
export function frontBearing(rotationY: number): number {
  // front normal in world space, then look back at the facade from one side
  const bx = -Math.sin(rotationY);
  const bz = -Math.cos(rotationY);
  const a = 0.55;
  return bearingTo(bx * Math.cos(a) - bz * Math.sin(a), bx * Math.sin(a) + bz * Math.cos(a));
}

/** Camera of a villa's three-quarter front view (3D). */
export function villaFrontCamera(v: VillaRecord) {
  return {
    center: toLngLat(v.positionXZ[0], v.positionXZ[1]),
    zoom: isMobile() ? 18.3 : 18.8,
    pitch: FRONT_PITCH,
    bearing: frontBearing(v.rotationY),
  };
}

/** Three-quarter view of a villa front, like the elevation renders (reference: aerialTo). */
export function flyToVillaFront(v: VillaRecord, duration = 1800) {
  const m = mapView.map;
  if (!m) return;
  const cam = villaFrontCamera(v);
  if (!is3D()) {
    m.flyTo({ center: cam.center, zoom: cam.zoom, duration, essential: true, padding: hudPadding() });
    return;
  }
  mapView.tilt3d = FRONT_PITCH;
  m.flyTo({ ...cam, duration, essential: true, padding: hudPadding() });
}

/** Pan (never rotate/tilt) so a villa is on screen and clear of the panels (reference: keepInView). */
export function keepVillaInView(v: VillaRecord, minZoom: number) {
  const m = mapView.map;
  if (!m) return;
  const ll = toLngLat(v.positionXZ[0], v.positionXZ[1]);
  const zoom = Math.max(m.getZoom(), minZoom);
  m.easeTo({ center: ll, zoom, duration: 800, essential: true, padding: hudPadding() });
}

/** Fly the map camera to a 3D shot given as eye position + look-at target (world metres). */
export function flyToShot(position: Vec3, target: Vec3, durationSec: number) {
  const m = mapView.map;
  if (!m) return;
  const from = maplibregl.LngLat.convert(toLngLat(position[0], position[2]));
  const to = maplibregl.LngLat.convert(toLngLat(target[0], target[2]));
  const cam = m.calculateCameraOptionsFromTo(from, Math.max(2, position[1]), to, target[1]);
  const opts: maplibregl.FlyToOptions = { ...cam, duration: durationSec * 1000, essential: true, padding: NO_PAD };
  opts.pitch = Math.min(MAX_PITCH - 5, opts.pitch ?? 0);
  if (!is3D()) opts.pitch = 0;
  else mapView.tilt3d = opts.pitch;
  m.flyTo(opts);
}

/** Map camera framing a point of interest from a given distance. */
export function flyToPoint(x: number, z: number, distance = 110, pitch = 60, duration = 2200) {
  const m = mapView.map;
  if (!m) return;
  const zoom = 21.3 - 0.8 * Math.log2(Math.max(30, distance) / 12);
  const p = is3D() ? pitch : 0;
  if (is3D()) mapView.tilt3d = p;
  m.flyTo({ center: toLngLat(x, z), zoom, pitch: p, duration, essential: true, padding: hudPadding() });
}

// ---------------------------------------------------------------- map tools (reference pad values)
export function zoomBy(delta: number) {
  const m = mapView.map;
  if (m) m.easeTo({ zoom: m.getZoom() + delta, duration: 300 });
}
export function rotateBy(deg: number) {
  const m = mapView.map;
  if (m) m.easeTo({ bearing: m.getBearing() + deg, duration: 600 });
}
export function tiltBy(deg: number) {
  const m = mapView.map;
  if (!m || !is3D()) return;
  const p = Math.max(0, Math.min(MAX_PITCH, m.getPitch() + deg));
  mapView.tilt3d = p;
  m.easeTo({ pitch: p, duration: 500 });
}
export function setTilt(deg: number, animate = false) {
  const m = mapView.map;
  if (!m || !is3D()) return;
  const p = Math.max(0, Math.min(MAX_PITCH, deg));
  mapView.tilt3d = p;
  if (animate) m.easeTo({ pitch: p, duration: 300 });
  else m.setPitch(p);
}
export function northUp() {
  const m = mapView.map;
  if (m) m.easeTo({ bearing: 0, duration: 600 });
}

/** 2D ↔ 3D on the same map: keeps centre, zoom and heading, eases the tilt (reference: setView). */
export function applyMapView(view: '2d' | '3d') {
  const m = mapView.map;
  if (!m) return;
  const flight = mapView.flightHandlesTilt;
  mapView.flightHandlesTilt = false;
  if (view === '3d') {
    m.doubleClickZoom.disable();
    if (!flight) m.easeTo({ pitch: mapView.tilt3d || DEF_TILT, duration: 900 });
  } else {
    if (!flight && m.getPitch() > 1) mapView.tilt3d = m.getPitch();
    m.doubleClickZoom.enable();
    if (!flight) m.easeTo({ pitch: 0, duration: 900 });
  }
}
