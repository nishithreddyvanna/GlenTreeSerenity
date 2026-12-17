import maplibregl, { type GeoJSONSource, type Map as MLMap } from 'maplibre-gl';
import { useTourStore } from '../store/useTourStore';
import { mapView, hudPadding, is3D } from './mapView';
import { kmBetween, toLngLat } from './mapGeo';

/**
 * Nearby places and drive routes on the satellite map — mechanics of the reference project:
 * brochure places with known pins route at once, the rest are looked up by name near the site
 * (Photon), routes come from Google Routes (live traffic, if a key is set) or OSRM (road estimate),
 * and the route is drawn progressively with a distance / time pill at its middle.
 */

export type NearKind = 'air' | 'work' | 'metro' | 'area' | 'school' | 'health' | 'leisure' | 'hotel';

export interface Place {
  name: string;
  sub?: string;
  lng: number;
  lat: number;
}

export interface NearPin extends Place {
  short: string;
  kind: NearKind;
  min: number;
}

/** Map pins (reference project, verified coordinates). */
export const NEAR: NearPin[] = [
  { name: 'Rajiv Gandhi International Airport', short: 'Airport', kind: 'air', lng: 78.43178, lat: 17.23116, min: 24 },
  { name: 'Adibatla IT and aerospace hub', short: 'Adibatla', kind: 'work', lng: 78.5559, lat: 17.2309, min: 12 },
  { name: 'L. B. Nagar Metro Station', short: 'LB Nagar Metro', kind: 'metro', lng: 78.54791, lat: 17.34983, min: 28 },
  { name: 'Karmanghat', short: 'Karmanghat', kind: 'area', lng: 78.53297, lat: 17.34101, min: 24 },
  { name: 'Delhi Public School, Nadergul', short: 'DPS Nadergul', kind: 'school', lng: 78.5442, lat: 17.26805, min: 5 },
  { name: 'MVSR Engineering College', short: 'MVSR College', kind: 'school', lng: 78.53962, lat: 17.28145, min: 5 },
  { name: 'Spoorthy Engineering College', short: 'Spoorthy College', kind: 'school', lng: 78.55365, lat: 17.28223, min: 10 },
];

/** Quick destination chips (reference project). */
export const QUICK: Place[] = [
  { name: 'Rajiv Gandhi International Airport', sub: 'Shamshabad, Hyderabad', lng: 78.4317834, lat: 17.2311636 },
  { name: 'HITEC City', sub: 'Madhapur, Hyderabad', lng: 78.38345, lat: 17.45081 },
  { name: 'Gachibowli', sub: 'Hyderabad', lng: 78.35196, lat: 17.44362 },
  { name: 'Charminar', sub: 'Old City, Hyderabad', lng: 78.47464, lat: 17.3616 },
  { name: 'LB Nagar', sub: 'Hyderabad', lng: 78.55109, lat: 17.35016 },
];
export const QUICK_SHORT = ['Airport', 'HITEC City', 'Gachibowli', 'Charminar', 'LB Nagar'];

/** brochure name → map pin */
const NEAR_PIN: Record<string, string> = {
  'Rajiv Gandhi International Airport': 'Airport',
  'Adibatla IT Hub': 'Adibatla',
  'LB Nagar': 'LB Nagar Metro',
  Karmanghat: 'Karmanghat',
  'DPS Nadergul': 'DPS Nadergul',
  'MVSR Engineering College': 'MVSR College',
  'Spoorthy Engineering College': 'Spoorthy College',
};
/** brochure name → search words that find it (reference project + this project's names) */
const NEAR_Q: Record<string, string> = {
  'TSIIC Aerospace SEZ': 'Aerospace SEZ Adibatla',
  'Foxconn (KK Park)': 'Foxconn Kongara Kalan',
  'Fab City': 'Fab City Hyderabad',
  DRDO: 'DRDO Kanchanbagh',
  'Future City': 'Mucherla',
  'Apollo Clinics (Diagnostics)': 'Apollo Clinic LB Nagar',
  'LB Nagar Shopping & Entertainment Hub': 'LB Nagar',
  'Eco Tourism Park': 'Eco Park Kothaguda',
  'Mahavir Harina Vanasthali National Park': 'Mahavir Harina Vanasthali',
  'Nehru Zoological Park': 'Nehru Zoological Park Hyderabad',
  'Narayana Institutions': 'Narayana Junior College LB Nagar',
  'Sri Chaitanya Institutions': 'Sri Chaitanya LB Nagar',
};
/** entries that are not one place: only the brochure time is shown */
export const NEAR_GENERIC = /^(Diagnostic centres|Government Hospital|Airport hospitality corridor|Airport business hotels)$/i;

export const ORIGIN_NAME = 'Glentree Serenity';

/** Project origin: centre of the villa layout. */
export function origin(): [number, number] {
  const data = useTourStore.getState().data;
  if (!data) return toLngLat(0, 0);
  let x = 0;
  let z = 0;
  for (const v of data.villas) {
    x += v.positionXZ[0];
    z += v.positionXZ[1];
  }
  return toLngLat(x / data.villas.length, z / data.villas.length);
}

export const distanceKm = (p: { lng: number; lat: number }) => kmBetween(origin(), [p.lng, p.lat]);
export const fmtKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`);
export const fmtTime = (s: number) => {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr ${m % 60} min`;
};

// ------------------------------------------------------------------------------------- lookup
const cache: Record<string, Place> = {};

/** Map pin or cached location of a brochure place, if known without a search. */
export function nearFind(name: string): Place | null {
  const short = NEAR_PIN[name];
  const pin = (short && NEAR.find((p) => p.short === short)) || NEAR.find((p) => p.name === name || p.short === name);
  return pin || cache[name] || null;
}

/** Look a brochure place up by name near the site (reference: nearLookup, ±0.8° of the site). */
export async function nearLookup(name: string): Promise<Place | null> {
  const [lng, lat] = origin();
  const q = `${NEAR_Q[name] || name}, Hyderabad`;
  const j = await (await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${lat}&lon=${lng}&limit=5&lang=en`)).json();
  const f = (j.features || []).find((ft: { geometry: { coordinates: [number, number] } }) => {
    const [x, y] = ft.geometry.coordinates;
    return Math.abs(x - lng) < 0.8 && Math.abs(y - lat) < 0.8;
  });
  if (!f) return null;
  return (cache[name] = { name, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] });
}

/** Free-text place search near the site (Photon), up to 6 suggestions. */
export async function searchPlaces(q: string): Promise<Place[]> {
  const [lng, lat] = origin();
  const j = await (await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${lat}&lon=${lng}&limit=8&lang=en`)).json();
  const seen = new Set<string>();
  type PF = { properties: Record<string, string | undefined>; geometry: { coordinates: [number, number] } };
  return ((j.features || []) as PF[])
    .map((f) => {
      const p = f.properties;
      const c = f.geometry.coordinates;
      const name = p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || p.city || q;
      const sub = [...new Set([p.district || p.locality, p.city || p.county, p.state].filter(Boolean) as string[])].filter((x) => x !== name).join(', ');
      return { name, sub, lng: c[0], lat: c[1] };
    })
    .filter((s) => {
      const k = `${s.name}|${s.sub}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 6);
}

// ------------------------------------------------------------------------------------- routing
export interface RoadRoute {
  source: 'google' | 'osrm';
  km: number;
  sec: number;
  staticSec: number | null;
  geom: [number, number][];
}

export function googleKey(): string {
  try {
    return localStorage.getItem('gmapsKey') || '';
  } catch {
    return '';
  }
}
export function setGoogleKey(k: string) {
  try {
    if (k) localStorage.setItem('gmapsKey', k);
    else localStorage.removeItem('gmapsKey');
  } catch {
    /* private mode */
  }
  gmLoad = null;
}

type GoogleNS = {
  maps: {
    importLibrary: (n: string) => Promise<{
      Route: { computeRoutes: (r: Record<string, unknown>) => Promise<{ routes?: { distanceMeters: number; durationMillis: number; staticDurationMillis?: number; path?: { lat: number | (() => number); lng: number | (() => number) }[] }[] }> };
    }>;
  };
};
let gmLoad: Promise<void> | null = null;
function loadGoogle(key: string): Promise<void> {
  return (
    gmLoad ||
    (gmLoad = new Promise<void>((res, rej) => {
      const w = window as unknown as Record<string, unknown>;
      w.__gmReady = () => res();
      w.gm_authFailure = () => {
        gmLoad = null;
        rej(new Error('Google rejected the API key'));
      };
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&language=en&region=IN&callback=__gmReady`;
      s.async = true;
      s.onerror = () => {
        gmLoad = null;
        rej(new Error('Could not reach Google Maps'));
      };
      document.head.appendChild(s);
      setTimeout(() => rej(new Error('Google Maps took too long to load')), 15000);
    }))
  );
}
async function googleRoute(key: string, from: [number, number], to: [number, number]): Promise<RoadRoute> {
  await loadGoogle(key);
  const g = (window as unknown as { google: GoogleNS }).google;
  const { Route } = await g.maps.importLibrary('routes');
  const req = {
    origin: { lat: from[1], lng: from[0] },
    destination: { lat: to[1], lng: to[0] },
    travelMode: 'DRIVING',
    departureTime: new Date(),
    language: 'en',
    region: 'in',
    fields: ['distanceMeters', 'durationMillis', 'staticDurationMillis', 'path'],
  };
  let out;
  try {
    out = await Route.computeRoutes({ ...req, routingPreference: 'TRAFFIC_AWARE_OPTIMAL' });
  } catch {
    out = await Route.computeRoutes({ ...req, routingPreference: 'TRAFFIC_AWARE' });
  }
  const r = out?.routes?.[0];
  if (!r) throw new Error('Google found no driving route');
  const v = (x: number | (() => number)) => (typeof x === 'function' ? x() : x);
  return {
    source: 'google',
    km: r.distanceMeters / 1000,
    sec: r.durationMillis / 1000,
    staticSec: r.staticDurationMillis != null ? r.staticDurationMillis / 1000 : null,
    geom: (r.path || []).map((p) => [v(p.lng), v(p.lat)] as [number, number]),
  };
}
async function osrmRoute(from: [number, number], to: [number, number]): Promise<RoadRoute> {
  const j = await (await fetch(`https://router.project-osrm.org/route/v1/driving/${from[0]},${from[1]};${to[0]},${to[1]}?overview=full&geometries=geojson`)).json();
  if (j.code !== 'Ok' || !j.routes.length) throw new Error('no route');
  return { source: 'osrm', km: j.routes[0].distance / 1000, sec: j.routes[0].duration, staticSec: null, geom: j.routes[0].geometry.coordinates };
}

/** Road route from the project to a place: Google (live) with a key, else OSRM; never throws. */
export async function roadRoute(to: Place): Promise<{ road: RoadRoute | null; googleError: string | null }> {
  const o = origin();
  const d: [number, number] = [to.lng, to.lat];
  const k = googleKey();
  try {
    return { road: k ? await googleRoute(k, o, d) : await osrmRoute(o, d), googleError: null };
  } catch (err) {
    const googleError = k ? (err as Error).message : null;
    try {
      return { road: await osrmRoute(o, d), googleError };
    } catch {
      return { road: null, googleError };
    }
  }
}

export function googleMapsUrl(p: Place): string {
  const o = origin();
  return `https://www.google.com/maps/dir/?api=1&origin=${o[1]},${o[0]}&destination=${p.lat},${p.lng}&travelmode=driving`;
}

// ------------------------------------------------------------------------------------- map drawing
const FC = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
const line = (c: [number, number][]): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

const ICONS: Record<NearKind, string> = {
  air: '<path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" fill="currentColor"/>',
  work: '<rect x="4" y="8" width="16" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 8V5h6v3" fill="none" stroke="currentColor" stroke-width="2"/>',
  metro: '<rect x="6" y="3" width="12" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 21l2-3M16 21l-2-3M6 11h12" stroke="currentColor" stroke-width="2"/>',
  area: '<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="10" r="2" fill="currentColor"/>',
  school: '<path d="M2 9l10-5 10 5-10 5z M6 11v5c3 2 9 2 12 0v-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  health: '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  leisure: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.3l6-.7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  hotel: '<path d="M3 20V6M3 14h18v6M21 14v-3a3 3 0 0 0-3-3h-7v6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="7" cy="10" r="2" fill="currentColor"/>',
};
export const iconSvg = (k: NearKind, size = 15) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${ICONS[k]}</svg>`;

const ROUTE_LAYERS = ['route-glow', 'route-casing', 'route-line'];
function ensureLayers(m: MLMap) {
  if (m.getSource('route')) return;
  m.addSource('route', { type: 'geojson', data: FC([]), lineMetrics: true });
  // below the 3D layer so the project stays on top
  const before = m.getLayer('serenity-3d') ? 'serenity-3d' : undefined;
  m.addLayer({ id: 'route-glow', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#F2C65B', 'line-width': 20, 'line-opacity': 0.4, 'line-blur': 7 } }, before);
  m.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0B1636', 'line-width': 10 } }, before);
  m.addLayer(
    {
      id: 'route-line',
      type: 'line',
      source: 'route',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-width': 6, 'line-gradient': ['interpolate', ['linear'], ['line-progress'], 0, '#FFE3A3', 1, '#F2B33D'] },
    },
    before,
  );
}

let pins: maplibregl.Marker[] = [];
let routeMarkers: maplibregl.Marker[] = [];
let anim = 0;

function marker(m: MLMap, cls: string, html: string, lngLat: [number, number], anchor: maplibregl.PositionAnchor = 'bottom') {
  const el = document.createElement('div');
  el.className = cls;
  el.innerHTML = html;
  return new maplibregl.Marker({ element: el, anchor }).setLngLat(lngLat).addTo(m);
}

/** Nearby place pins (shown while the Nearby panel is open). */
export function showNearPins(onPick: (p: Place) => void) {
  const m = mapView.map;
  hideNearPins();
  if (!m) return;
  for (const p of NEAR) {
    const km = distanceKm(p);
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'near-pin';
    el.title = `${p.name}: about ${p.min} min drive. Tap for the route.`;
    el.innerHTML = `<span class="np-ic">${iconSvg(p.kind)}</span><span class="np-t"><b>${esc(p.short)}</b><small>${km.toFixed(1)} km · ${p.min} min</small></span>`;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onPick({ name: p.name, lng: p.lng, lat: p.lat });
    });
    pins.push(new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lng, p.lat]).addTo(m));
  }
}
export function hideNearPins() {
  pins.forEach((p) => p.remove());
  pins = [];
}

/** Camera that frames the project, the place and the road between them, keeping heading and tilt. */
function routeCamera(m: MLMap, place: Place, geom: [number, number][] | null): maplibregl.FlyToOptions {
  const o = origin();
  const b = new maplibregl.LngLatBounds(o, o);
  b.extend([place.lng, place.lat]);
  geom?.forEach((p) => b.extend(p));
  // MapLibre adds the map's own padding to the one passed here, so pass only the difference and keep
  // the map's padding for the flight (the centre returned is for that padding)
  const want = hudPadding(70);
  const cur = m.getPadding();
  const pad = {
    top: Math.max(0, want.top - cur.top),
    bottom: Math.max(0, want.bottom - cur.bottom),
    left: Math.max(0, want.left - cur.left),
    right: Math.max(0, want.right - cur.right),
  };
  const cam = m.cameraForBounds(b, { padding: pad, bearing: m.getBearing() }) || { center: m.getCenter(), zoom: m.getZoom() };
  // directions read as a flat map (Nearby opens in 2D); a 3D view the user switched to is kept
  return { center: cam.center, zoom: Math.min(16, (cam.zoom ?? 12) - 0.1), bearing: m.getBearing(), pitch: is3D() ? m.getPitch() : 0 };
}

function originPin(m: MLMap) {
  routeMarkers.push(marker(m, 'rpin from', `<span class="rpin-lbl">${ORIGIN_NAME}</span><span class="rpin-dot"></span>`, origin()));
}

/** Before the route arrives: origin pin, frame project + destination (reference: prepMap). */
export function prepRoute(place: Place) {
  const m = mapView.map;
  if (!m) return;
  ensureLayers(m);
  clearRouteDrawing();
  originPin(m);
  m.flyTo({ ...routeCamera(m, place, null), duration: 3200, curve: 1.42, essential: true });
}

/** Draw the road progressively, then drop the destination pin (reference: draw). */
export function drawRoute(place: Place, road: RoadRoute, replay = false) {
  const m = mapView.map;
  if (!m) return;
  ensureLayers(m);
  clearRouteDrawing();
  originPin(m);
  const g = road.geom;
  const cum = [0];
  for (let i = 1; i < g.length; i++) cum.push(cum[i - 1] + kmBetween(g[i - 1], g[i]));
  const total = cum[cum.length - 1] || 1;
  let mid = cum.findIndex((c) => c >= total / 2);
  if (mid < 0) mid = Math.floor(g.length / 2);
  const toPin = marker(m, 'rpin to', `<span class="rpin-lbl">${esc(place.name)}</span><span class="rpin-dot"></span>`, [place.lng, place.lat]);
  toPin.getElement().style.opacity = '0';
  routeMarkers.push(toPin);
  const pill = marker(
    m,
    'dist-pill',
    `<b>${fmtKm(road.km)} · ${fmtTime(road.sec)}</b><small>${road.source === 'google' ? 'by road · live traffic' : 'by road · estimate'}</small>`,
    g[mid],
    'center',
  );
  pill.getElement().style.opacity = '0';
  routeMarkers.push(pill);
  m.flyTo({ ...routeCamera(m, place, g), duration: replay ? 2800 : 2400, curve: 1.42, essential: true });
  const t0 = performance.now();
  const D = replay ? 2600 : 2400;
  const src = m.getSource('route') as GeoJSONSource;
  const step = (now: number) => {
    const t = Math.min(1, (now - t0) / D);
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const want = e * total;
    let i = cum.findIndex((c) => c >= want);
    if (i < 0) i = g.length - 1;
    src.setData(FC([line(g.slice(0, Math.max(2, i + 1)))]));
    if (e > 0.5) pill.getElement().style.opacity = String(Math.min(1, (e - 0.5) / 0.3));
    if (t < 1) anim = requestAnimationFrame(step);
    else {
      toPin.getElement().style.opacity = '1';
      toPin.getElement().classList.add('drop');
    }
  };
  anim = requestAnimationFrame(step);
}

function clearRouteDrawing() {
  cancelAnimationFrame(anim);
  routeMarkers.forEach((p) => p.remove());
  routeMarkers = [];
  const m = mapView.map;
  const src = m?.getSource('route') as GeoJSONSource | undefined;
  src?.setData(FC([]));
}

/** Remove the route, its pins and the nearby pins. */
export function clearRoute() {
  clearRouteDrawing();
}

/** Zoomed-out view of the surroundings (reference: Nearby tab, zoom 12.4, 1600 ms). */
export function flyToSurroundings() {
  const m = mapView.map;
  if (!m) return;
  m.flyTo({ center: origin(), zoom: 12.4, pitch: is3D() ? m.getPitch() : 0, bearing: m.getBearing(), duration: 1600, essential: true, padding: hudPadding() });
}

export { ROUTE_LAYERS };
