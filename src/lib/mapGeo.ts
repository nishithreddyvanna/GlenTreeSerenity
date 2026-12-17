import maplibregl from 'maplibre-gl';
import { Matrix4 } from 'three';
import type { Vec2 } from '../types/serenity';

/**
 * Geo-registration of the Base world (1 unit = 1 m, +X East, +Z South) on the real satellite map.
 *
 * Source of truth: the reference project ("Expectations") fitted its villa layout on Esri World
 * Imagery (match score 0.98, mean residual ≈ 1 m): its world metres have their origin at FITTED
 * and are rotated by FITTED.rotDeg. The Base layout was then fitted onto that layout using all
 * 184 villa centres matched by villa number (similarity fit, mean residual 0.83 m, max 4.1 m,
 * every villa facing agrees):
 *
 *   ref = BASE_FIT.a * base + BASE_FIT.t     (complex numbers x + i·z)
 */
export const FITTED = { lat: 17.2648462, lng: 78.5358593, rotDeg: 0.149 };
const BASE_FIT = { ar: 0.9935480442585441, ai: -0.00212275585751367, tx: -3.1557393227570314, tz: 3.1751496141363793 };

/** Esri World Imagery (satellite) and reference overlays, as used by the reference project. */
export const TILES = {
  satellite: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  roads: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
  places: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
};

const TH = (FITTED.rotDeg * Math.PI) / 180;
const M_PER_DEG_LAT = 110574;
const M_PER_DEG_LNG = 111320 * Math.cos((FITTED.lat * Math.PI) / 180);

/** Base world (x,z) → reference world metres. */
function baseToRef(x: number, z: number): Vec2 {
  return [BASE_FIT.ar * x - BASE_FIT.ai * z + BASE_FIT.tx, BASE_FIT.ai * x + BASE_FIT.ar * z + BASE_FIT.tz];
}
/** reference world metres → Base world (x,z). */
function refToBase(x: number, z: number): Vec2 {
  const px = x - BASE_FIT.tx;
  const pz = z - BASE_FIT.tz;
  const d = BASE_FIT.ar * BASE_FIT.ar + BASE_FIT.ai * BASE_FIT.ai;
  return [(BASE_FIT.ar * px + BASE_FIT.ai * pz) / d, (-BASE_FIT.ai * px + BASE_FIT.ar * pz) / d];
}

/** Base world (x,z) → [lng, lat]. */
export function toLngLat(x: number, z: number): [number, number] {
  const [rx, rz] = baseToRef(x, z);
  const e = rx * Math.cos(TH) - rz * Math.sin(TH);
  const n = -rx * Math.sin(TH) - rz * Math.cos(TH);
  return [FITTED.lng + e / M_PER_DEG_LNG, FITTED.lat + n / M_PER_DEG_LAT];
}

/** [lng, lat] → Base world (x,z). */
export function fromLngLat(lng: number, lat: number): Vec2 {
  const e = (lng - FITTED.lng) * M_PER_DEG_LNG;
  const n = (lat - FITTED.lat) * M_PER_DEG_LAT;
  return refToBase(e * Math.cos(TH) - n * Math.sin(TH), -(e * Math.sin(TH) + n * Math.cos(TH)));
}

/**
 * Base world metres (x, y up, z) → MapLibre Mercator coordinates. Multiply MapLibre's custom-layer
 * projection matrix by this to draw the Base scene exactly on the map.
 */
export function makeMercatorMatrix(): Matrix4 {
  const o = maplibregl.MercatorCoordinate.fromLngLat([FITTED.lng, FITTED.lat], 0);
  const s = o.meterInMercatorCoordinateUnits();
  const c = Math.cos(TH);
  const sn = Math.sin(TH);
  // reference world → mercator (as in the reference project)
  const ref = new Matrix4().set(s * c, 0, -s * sn, o.x, s * sn, 0, s * c, o.y, 0, s, 0, 0, 0, 0, 0, 1);
  // Base world → reference world (horizontal similarity, heights unchanged)
  const fit = new Matrix4().set(BASE_FIT.ar, 0, -BASE_FIT.ai, BASE_FIT.tx, 0, 1, 0, 0, BASE_FIT.ai, 0, BASE_FIT.ar, BASE_FIT.tz, 0, 0, 0, 1);
  return ref.multiply(fit);
}

/** Map bearing (degrees) that looks along the Base-world horizontal direction (dx, dz). */
export function bearingTo(dx: number, dz: number): number {
  const fitRot = Math.atan2(BASE_FIT.ai, BASE_FIT.ar);
  return ((Math.atan2(dx, -dz) + fitRot - TH) * 180) / Math.PI;
}

/** Base-world horizontal direction of a map bearing (inverse of bearingTo). */
export function bearingDir(bearingDeg: number): Vec2 {
  const fitRot = Math.atan2(BASE_FIT.ai, BASE_FIT.ar);
  const a = (bearingDeg * Math.PI) / 180 - fitRot + TH;
  return [Math.sin(a), -Math.cos(a)];
}

/** Haversine distance in km. */
export function kmBetween(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const dLat = ((b[1] - a[1]) * Math.PI) / 180;
  const dLng = ((b[0] - a[0]) * Math.PI) / 180;
  const la1 = (a[1] * Math.PI) / 180;
  const la2 = (b[1] * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Reference-project world metres (x East, z South) → [lng, lat]. */
export function refToLngLat(x: number, z: number): [number, number] {
  const e = x * Math.cos(TH) - z * Math.sin(TH);
  const n = -x * Math.sin(TH) - z * Math.cos(TH);
  return [FITTED.lng + e / M_PER_DEG_LNG, FITTED.lat + n / M_PER_DEG_LAT];
}

/**
 * Corners (TL, TR, BR, BL) of the master plan overlay image, from the reference project:
 * plan-point bbox [35, 403, 4864, 2777], centre [2541.2724, 1605.0014], 0.14636 m/pt.
 */
export function planOverlayCorners(): [[number, number], [number, number], [number, number], [number, number]] {
  const C = [2541.272391304348, 1605.0013586956522];
  const MPP = 0.14636;
  const [x0, y0, x1, y1] = [35, 403, 4864, 2777];
  const w = (x: number, y: number) => refToLngLat((x - C[0]) * MPP, (y - C[1]) * MPP);
  return [w(x0, y0), w(x1, y0), w(x1, y1), w(x0, y1)];
}
