import { useCallback, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { SafeHtml as Html } from './interaction/SafeHtml';
import { Vector3 } from 'three';
import { Building2, Footprints } from 'lucide-react';
import { visitSpot } from '../lib/visits';
import { useData } from '../lib/data';
import { useTourStore } from '../store/useTourStore';
import { mapView } from '../lib/mapView';
import { AMENITY_CATEGORY_COLORS, fmtInt } from '../lib/theme';
import { computeParkLayout } from './arch/layout';
import type { AmenityRecord, ClubhouseRecord, PanoramaHotspot, ParkZone, Vec2 } from '../types/serenity';

type LabelKind = 'amenity' | 'pano' | 'park' | 'club';

interface LabelEntry {
  kind: LabelKind;
  pos: Vector3;
  el: HTMLDivElement | null;
  nameEl: HTMLDivElement | null;
}

type Registry = MutableRefObject<Map<string, LabelEntry>>;

const Z_RANGE: [number, number] = [20, 0];
const TEXT_SHADOW = '0 2px 14px rgba(3,8,24,0.9), 0 1px 3px rgba(3,8,24,0.9)';

/** 1 below `start`, 0 beyond `end` (smooth). */
function fadeOut(d: number, start: number, end: number) {
  const t = Math.min(1, Math.max(0, (d - start) / (end - start)));
  return 1 - t * t * (3 - 2 * t);
}
/** 0 below `start`, 1 beyond `end` (smooth). */
function fadeIn(d: number, start: number, end: number) {
  return 1 - fadeOut(d, start, end);
}

function useRegister(registry: Registry, id: string, kind: LabelKind, pos: Vector3) {
  // React 19 ref cleanups: a late unmount of an older copy of the label (StrictMode / HMR remount)
  // must not clear the entry of the copy that is on screen now
  const attach = useCallback(
    (slot: 'el' | 'nameEl') => (node: HTMLDivElement | null) => {
      // a discarded copy (its container already removed) can render after the live one: ignore it,
      // or it would take the live label's place in the registry
      if (!node || !node.isConnected) return;
      const entry = registry.current.get(id) ?? { kind, pos, el: null, nameEl: null };
      entry[slot] = node;
      entry.pos = pos;
      registry.current.set(id, entry);
      // never delete the entry: a stale cleanup that runs after the live label attached would drop
      // it, and that label would then never fade
      return () => {
        const e = registry.current.get(id);
        if (e && e[slot] === node) e[slot] = null;
      };
    },
    [registry, id, kind, pos],
  );
  const root = useMemo(() => attach('el'), [attach]);
  const name = useMemo(() => attach('nameEl'), [attach]);
  return { root, name };
}

/**
 * DOM-only overlay (zero draw calls): 23 master-plan amenity pins, eye-level visit pins,
 * the five themed park labels and the two clubhouse labels. Labels fade with camera
 * distance (per element, no React re-renders) to keep the aerial view uncluttered.
 */
export function AmenityPinsLayer() {
  const data = useData();
  const showAmenities = useTourStore((s) => s.layers.amenityPins);
  const showParks = useTourStore((s) => s.layers.parkLabels);
  const registry = useRef(new Map<string, LabelEntry>());
  const frame = useRef(0);
  // features fitted inside their park (Sahavas stage / amphitheatre): pins follow them
  const moved = useMemo(() => computeParkLayout(data).moved, [data]);

  useFrame((state) => {
    frame.current = (frame.current + 1) % 3;
    if (frame.current !== 0) return;
    const cam = state.camera.position;
    const st = useTourStore.getState();
    const walk = st.viewMode === 'streetWalk';
    // flat 2D plan: the names are painted on the ground instead (PlanNameMarkings);
    // 3D aerial: a name only appears once you are near it, so the overview stays clean
    const plan2d = st.mapView === '2d' && st.cameraDriver !== 'rig';
    // "near" = zoomed in on it: flying to a park lands at zoom ≈ 18.25, an amenity ≈ 19, a villa front
    // 18.8, a clubhouse view higher still; the whole-project overview sits around 16–17
    const zoom = mapView.map?.getZoom() ?? 0;
    const zPlace = fadeIn(zoom, 17.55, 17.85); // park & clubhouse names
    const zPin = fadeIn(zoom, 17.95, 18.25); // numbered amenity pins, eye-level spots
    registry.current.forEach((e) => {
      if (!e.el?.isConnected) return;
      const d = cam.distanceTo(e.pos);
      let o = 1;
      let near = false;
      switch (e.kind) {
        case 'amenity':
          o = plan2d ? 0 : walk ? fadeOut(d, 70, 120) : zPin * fadeOut(d, 170, 240);
          near = walk ? d < 40 : zoom >= 18.9 && d < 95;
          break;
        case 'pano':
          // eye-level spots (also in the dock's Eye level menu): only once zoomed in
          o = plan2d ? 0 : walk ? fadeOut(d, 120, 190) : zPin * fadeOut(d, 170, 240);
          near = walk ? d < 55 : zoom >= 18.9 && d < 95;
          break;
        case 'park':
          o = plan2d ? 0 : (walk ? fadeOut(d, 90, 150) : zPlace * fadeOut(d, 270, 350)) * fadeIn(d, 22, 48);
          break;
        case 'club':
          o = plan2d ? 0 : (walk ? fadeOut(d, 140, 220) : zPlace * fadeOut(d, 320, 400)) * fadeIn(d, 24, 52);
          break;
      }
      const s = e.el.style;
      s.opacity = o.toFixed(2);
      s.visibility = o < 0.02 ? 'hidden' : 'visible';
      s.pointerEvents = o < 0.25 ? 'none' : 'auto';
      if (e.nameEl) e.nameEl.style.opacity = near ? '1' : '';
    });
  });

  return (
    <group>
      {showAmenities && data.amenities.map((a) => <AmenityPin key={a.code} a={a} xz={moved[a.code] ?? a.positionXZ} registry={registry} />)}
      {data.panoramas.map((p) => (
        <PanoPin key={p.id} p={p} registry={registry} />
      ))}
      {showParks && data.parks.map((p) => <ParkLabel key={p.id} park={p} registry={registry} />)}
      {showParks && data.clubhouses.map((c) => <ClubLabel key={c.id} club={c} registry={registry} />)}
    </group>
  );
}

// ---------------------------------------------------------------------------------------------

/** an amenity pin, at its 3D feature (`xz`: moved there when the feature was fitted inside its park) */
function AmenityPin({ a, xz, registry }: { a: AmenityRecord; xz: Vec2; registry: Registry }) {
  const y = a.category === 'entrance' || a.code === '10' ? 6.5 : 2.6;
  const pos = useMemo(() => new Vector3(xz[0], y, xz[1]), [xz, y]);
  const refs = useRegister(registry, `amenity-${a.code}`, 'amenity', pos);
  const accent = AMENITY_CATEGORY_COLORS[a.category];
  return (
    <Html position={pos} zIndexRange={Z_RANGE} className="amenity-label">
      <div ref={refs.root} className="group relative -translate-x-1/2 -translate-y-full select-none transition-opacity duration-300">
        <button
          type="button"
          aria-label={`${a.code} ${a.name}`}
          onClick={() => useTourStore.getState().flyToPoint(xz, 38)}
          className="flex cursor-pointer flex-col items-center outline-none"
        >
          <span className="grid h-7 w-7 place-items-center rounded-full border border-gold/75 bg-navy/90 text-[10.5px] font-semibold tracking-wide text-gold shadow-[0_4px_14px_rgba(3,8,24,0.55)] transition-all duration-200 group-hover:scale-110 group-hover:bg-gold group-hover:text-navy">
            {a.code}
          </span>
          <span className="h-3 w-px" style={{ background: `linear-gradient(${accent}, rgba(201,168,106,0))` }} />
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: accent, boxShadow: `0 0 8px ${accent}` }} />
        </button>
        <div
          ref={refs.name}
          className="pointer-events-none absolute left-[calc(100%+6px)] top-0.5 whitespace-nowrap rounded-md border border-gold/25 bg-navy/90 px-2 py-1 text-[11px] leading-tight text-ivory opacity-0 shadow-lg transition-opacity duration-200 group-hover:opacity-100"
        >
          <div className="font-medium">{a.name}</div>
          <div className="text-[9.5px] tracking-wide text-slate-warm">{a.zoneLabel}</div>
        </div>
      </div>
    </Html>
  );
}

function PanoPin({ p, registry }: { p: PanoramaHotspot; registry: Registry }) {
  const data = useData();
  const y = p.id.startsWith('villa-') ? 14.5 : 4.4;
  const pos = useMemo(() => new Vector3(p.positionXZ[0], y, p.positionXZ[1]), [p, y]);
  const refs = useRegister(registry, `pano-${p.id}`, 'pano', pos);
  return (
    <Html position={pos} zIndexRange={Z_RANGE} className="amenity-label">
      <div ref={refs.root} className="group relative -translate-x-1/2 -translate-y-1/2 select-none transition-opacity duration-300">
        <button
          type="button"
          aria-label={`Stand at ${p.name} at eye level`}
          onClick={() => visitSpot(p, data.clubhouses, data.villas)}
          className="relative grid h-10 w-10 cursor-pointer place-items-center rounded-full outline-none"
        >
          <span className="absolute inset-0 animate-ping rounded-full border-2 border-gold/60 [animation-duration:2.4s]" />
          <span className="relative grid h-10 w-10 place-items-center rounded-full border-2 border-gold bg-navy/85 text-[10px] font-bold tracking-wide text-gold shadow-[0_0_18px_rgba(201,168,106,0.45)] transition-all duration-200 group-hover:scale-110 group-hover:bg-gold group-hover:text-navy">
            <Footprints size={16} />
          </span>
        </button>
        <div
          ref={refs.name}
          className="pointer-events-none absolute left-1/2 top-[calc(100%+6px)] -translate-x-1/2 whitespace-nowrap rounded-md border border-gold/30 bg-navy/90 px-2.5 py-1 text-center text-[11px] leading-tight text-ivory opacity-0 shadow-lg transition-opacity duration-200 group-hover:opacity-100"
        >
          <div className="font-medium">{p.name}</div>
          <div className="text-[9.5px] uppercase tracking-[0.14em] text-gold">Eye level · 3D</div>
        </div>
      </div>
    </Html>
  );
}

function ParkLabel({ park, registry }: { park: ParkZone; registry: Registry }) {
  const pos = useMemo(() => new Vector3(park.centerXZ[0], 7, park.centerXZ[1]), [park]);
  const refs = useRegister(registry, `park-${park.id}`, 'park', pos);
  return (
    <Html position={pos} zIndexRange={Z_RANGE} className="amenity-label">
      <div ref={refs.root} className="-translate-x-1/2 -translate-y-1/2 select-none transition-opacity duration-300">
        <button
          type="button"
          onClick={() => useTourStore.getState().flyToPoint(park.centerXZ, 70)}
          className="group flex cursor-pointer flex-col items-center text-center outline-none"
        >
          <span
            className="font-display text-[21px] font-semibold leading-none tracking-[0.24em] text-ivory transition-colors duration-200 group-hover:text-gold-soft"
            style={{ textShadow: TEXT_SHADOW }}
          >
            {park.name}
          </span>
          <span className="gold-hairline mt-1.5 w-20" />
          <span className="eyebrow mt-1" style={{ textShadow: TEXT_SHADOW }}>
            {park.subtitle}
          </span>
        </button>
      </div>
    </Html>
  );
}

function ClubLabel({ club, registry }: { club: ClubhouseRecord; registry: Registry }) {
  const pos = useMemo(() => new Vector3(club.positionXZ[0], club.heightM + 5, club.positionXZ[1]), [club]);
  const refs = useRegister(registry, `club-${club.id}`, 'club', pos);
  return (
    <Html position={pos} zIndexRange={Z_RANGE} className="amenity-label">
      <div ref={refs.root} className="-translate-x-1/2 -translate-y-full select-none transition-opacity duration-300">
        <button
          type="button"
          onClick={() => useTourStore.getState().flyToPreset(club.id)}
          className="group flex cursor-pointer flex-col items-center outline-none"
        >
          <span className="glass flex items-center gap-2 rounded-full px-3.5 py-1.5 transition-colors duration-200 group-hover:border-gold/60">
            <Building2 className="h-3.5 w-3.5 text-gold" strokeWidth={1.8} />
            <span className="font-display text-[16px] font-semibold uppercase leading-none tracking-[0.16em] text-ivory">{club.name}</span>
            <span className="text-[10.5px] font-medium tracking-wide text-gold">{fmtInt(club.areaSft)} Sq. Ft.</span>
          </span>
          <span className="h-4 w-px" style={{ background: 'linear-gradient(rgba(201,168,106,0.85), rgba(201,168,106,0))' }} />
        </button>
      </div>
    </Html>
  );
}
