import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { useTourStore } from '../store/useTourStore';
import { TILES, planOverlayCorners, toLngLat } from '../lib/mapGeo';
import { applyMapView, mapView, setMap } from '../lib/mapView';
import { attachScrollToFront } from '../lib/scrollToFront';
import { PLAN_OVERLAY_URL } from '../lib/embed/embedded';

/** opacity of the master plan overlay in the flat 2D view (reference: 65 %) */
const OVERLAY_2D = 0.65;
/** satellite loaded at start: the layout plus this margin around it (metres) */
const NEAR_MARGIN = 250;

/** [west, south, east, north] of the layout extent + margin */
function nearBounds(): [number, number, number, number] {
  const site = useTourStore.getState().data?.site.extentXZ;
  const min = site?.min ?? [-400, -400];
  const max = site?.max ?? [400, 400];
  const b = new maplibregl.LngLatBounds();
  for (const x of [min[0] - NEAR_MARGIN, max[0] + NEAR_MARGIN])
    for (const z of [min[1] - NEAR_MARGIN, max[1] + NEAR_MARGIN]) b.extend(toLngLat(x, z));
  return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
}

/** The rest of the map (satellite beyond the site, reference roads and place names): added on demand. */
function loadFullMap(m: maplibregl.Map) {
  if (m.getSource('sat')) return;
  m.addSource('sat', { type: 'raster', tiles: [TILES.satellite], tileSize: 256, maxzoom: 19, attribution: TILES.attribution });
  m.addSource('refRoads', { type: 'raster', tiles: [TILES.roads], tileSize: 256, maxzoom: 19 });
  m.addSource('refPlaces', { type: 'raster', tiles: [TILES.places], tileSize: 256, maxzoom: 19 });
  m.addLayer({ id: 'sat', type: 'raster', source: 'sat' }, 'satNear');
  const above = m.getLayer('plan') ? 'plan' : 'serenity-3d';
  m.addLayer({ id: 'refRoads', type: 'raster', source: 'refRoads', maxzoom: 15.6, paint: { 'raster-opacity': 0.85 } }, above);
  m.addLayer({ id: 'refPlaces', type: 'raster', source: 'refPlaces', maxzoom: 15.6 }, above);
}

/** The master plan image (only shown in the flat 2D view): added the first time 2D is used. */
function loadPlanOverlay(m: maplibregl.Map) {
  if (m.getSource('plan')) return;
  m.addSource('plan', { type: 'image', url: PLAN_OVERLAY_URL, coordinates: planOverlayCorners() });
  m.addLayer({ id: 'plan', type: 'raster', source: 'plan', paint: { 'raster-opacity': 0, 'raster-fade-duration': 0 } }, 'serenity-3d');
}

/**
 * The real satellite map under the 3D scene (MapLibre + Esri World Imagery, reference roads and
 * place names when zoomed out), as in the reference project. The 3D scene is drawn on top in a
 * transparent canvas whose camera follows this map exactly (see MapCameraSync).
 */
export function MapBackdrop() {
  const ref = useRef<HTMLDivElement>(null);
  const mapViewMode = useTourStore((s) => s.mapView);
  const viewMode = useTourStore((s) => s.viewMode);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // start with only the satellite around the layout (lazy-load the rest, see loadFullMap)
    const near = nearBounds();
    const m = new maplibregl.Map({
      container: el,
      style: {
        version: 8,
        sources: {
          satNear: { type: 'raster', tiles: [TILES.satellite], tileSize: 256, maxzoom: 19, bounds: near, attribution: TILES.attribution },
        },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': '#2b3a2f' } },
          { id: 'satNear', type: 'raster', source: 'satNear' },
        ],
      },
      center: [(near[0] + near[2]) / 2, (near[1] + near[3]) / 2],
      zoom: 16.5,
      minZoom: 3,
      maxZoom: 21.4,
      pitch: 0,
      bearing: 0,
      maxPitch: 85,
      doubleClickZoom: false,
      fadeDuration: 0,
      attributionControl: { compact: true },
    });
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    // imagery credit (required by the imagery terms): kept, but folded into its small (i) button —
    // maplibre opens the compact credit on start; fold it until the viewer opens it
    let creditTouched = false;
    const foldCredit = () => {
      const el = m.getContainer().querySelector<HTMLDetailsElement>('.maplibregl-ctrl-attrib');
      if (!el || creditTouched) return;
      if (!el.dataset.folded) {
        el.dataset.folded = '1';
        el.querySelector('summary')?.addEventListener('click', () => {
          creditTouched = true;
        });
      }
      el.removeAttribute('open');
      el.classList.remove('maplibregl-compact-show');
    };
    m.on('styledata', foldCredit);
    m.on('sourcedata', foldCredit);
    m.on('resize', foldCredit);

    // add our layers as soon as the (inline) style is ready — 'load' would wait for satellite tiles
    // far out (surroundings / routes) the project's floating labels would cover the map: hide them
    const syncFar = () => document.documentElement.classList.toggle('map-far', m.getZoom() < 14.2);
    m.on('zoom', syncFar);
    // load the rest of the map once the view leaves the site: zoomed out, or centred beyond the margin
    const startZoom = { z: Infinity };
    const checkFull = () => {
      if (m.getSource('sat') || !m.getLayer('serenity-3d')) return;
      const c = m.getCenter();
      const outside = c.lng < near[0] || c.lng > near[2] || c.lat < near[1] || c.lat > near[3];
      if (outside || m.getZoom() < Math.min(startZoom.z, 16.2) - 0.8) loadFullMap(m);
    };
    m.on('moveend', () => {
      if (startZoom.z === Infinity && !m.isMoving()) startZoom.z = m.getZoom();
      checkFull();
    });
    let lastCheck = 0;
    m.on('move', () => {
      const now = performance.now();
      if (now - lastCheck > 250) {
        lastCheck = now;
        checkFull();
      }
    });
    // …and in any case a little after the site's own tiles have finished (lazy, never at start)
    let lazyTimer = 0;
    m.once('idle', () => {
      lazyTimer = window.setTimeout(() => {
        if (m.getLayer('serenity-3d')) loadFullMap(m);
      }, 3000);
    });
    m.once('style.load', () => {
      // the 3D scene is rendered (in its own canvas) on every map frame, with this frame's matrix
      m.addLayer({
        id: 'serenity-3d',
        type: 'custom',
        renderingMode: '3d',
        render: (_gl, matrix) => mapView.onRender?.(matrix as unknown as number[]),
      });
      setMap(m);
      setReady(true);
    });

    // keep the map repainting while it drives the 3D camera, so scene animations keep running
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (useTourStore.getState().cameraDriver === 'map') m.triggerRepaint();
    };
    raf = requestAnimationFrame(tick);

    // scroll in on a villa / clubhouse / amenity → glide down to its front view
    const detachScroll = attachScrollToFront(m);

    return () => {
      detachScroll();
      window.clearTimeout(lazyTimer);
      cancelAnimationFrame(raf);
      setMap(null);
      m.remove();
    };
  }, []);

  // 2D ↔ 3D: tilt, double-click zoom, plan overlay
  useEffect(() => {
    const m = mapView.map;
    if (!m) return;
    applyMapView(mapViewMode);
    if (mapViewMode === '2d') loadPlanOverlay(m);
    if (m.getLayer('plan')) m.setPaintProperty('plan', 'raster-opacity', mapViewMode === '2d' ? OVERLAY_2D : 0);
  }, [mapViewMode, ready]);

  // the map does not take input while the visitor is at eye level
  useEffect(() => {
    const m = mapView.map;
    if (!m) return;
    const handlers = [m.dragPan, m.scrollZoom, m.boxZoom, m.dragRotate, m.keyboard, m.touchZoomRotate, m.touchPitch];
    for (const h of handlers) {
      if (viewMode === 'streetWalk') h.disable();
      else h.enable();
    }
  }, [viewMode, ready]);

  // inline: maplibre-gl.css sets position: relative on the container
  return <div ref={ref} style={{ position: "absolute", inset: 0 }} aria-label="Satellite map" />;
}
