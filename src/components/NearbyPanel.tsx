import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Briefcase, GraduationCap, HeartPulse, Home, Hotel, Loader2, MapPin, Navigation, Plane, RotateCcw, Search, Ticket, X } from 'lucide-react';
import { useTourStore } from '../store/useTourStore';
import { useData } from '../lib/data';
import { flyHome, switchMapViewForFlight } from '../lib/mapView';
import {
  NEAR_GENERIC,
  QUICK,
  QUICK_SHORT,
  clearRoute,
  distanceKm,
  drawRoute,
  flyToSurroundings,
  fmtKm,
  fmtTime,
  googleKey,
  googleMapsUrl,
  hideNearPins,
  nearFind,
  nearLookup,
  prepRoute,
  roadRoute,
  searchPlaces,
  setGoogleKey,
  showNearPins,
  type Place,
  type RoadRoute,
} from '../lib/nearby';
import type { ConnectivityCategory, ConnectivityItem } from '../types/serenity';
import { cx } from './ui/controls';
import { HUD, useViewportWidth } from './ui/layout';
import { SheetGrip, sheetStyle, useSheet } from './ui/MobileSheet';

const CATEGORY_ICON: Record<ConnectivityCategory, ReactNode> = {
  'Major Connectivity': <Plane size={14} />,
  'Employment & Growth Hubs': <Briefcase size={14} />,
  'Educational Institutions': <GraduationCap size={14} />,
  'Hospitals & Healthcare': <HeartPulse size={14} />,
  'Entertainment & Lifestyle': <Ticket size={14} />,
  'Hotels & Hospitality': <Hotel size={14} />,
};

interface Active {
  place: Place;
  road: RoadRoute | null;
  failed: boolean;
  googleError: string | null;
}

/**
 * Nearby places and directions (reference: Nearby tab + route box). Opens over the map on the right,
 * shows place pins around the project, and draws the road route to any place with drive time.
 */
export function NearbyPanel() {
  const open = useTourStore((s) => s.nearbyOpen);
  const setOpen = useTourStore((s) => s.setNearbyOpen);
  const { connectivity } = useData();
  const width = useViewportWidth();
  const narrow = width < HUD.narrowBreakpoint;
  const sheet = useSheet(open);

  const [active, setActive] = useState<Active | null>(null);
  const activeRef = useRef<Active | null>(null);
  const [busyName, setBusyName] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sugg, setSugg] = useState<Place[] | null>(null);
  const [searchMsg, setSearchMsg] = useState<string | null>(null);
  const [hi, setHi] = useState(-1);
  const [keyForm, setKeyForm] = useState(false);
  const seq = useRef(0);

  const groups = useMemo(() => {
    const m = new Map<ConnectivityCategory, ConnectivityItem[]>();
    for (const c of connectivity) {
      const arr = m.get(c.category) ?? [];
      arr.push(c);
      m.set(c.category, arr);
    }
    for (const arr of m.values()) arr.sort((a, b) => a.driveMins - b.driveMins);
    return [...m.entries()];
  }, [connectivity]);

  // open: leave Street Walk, pins + zoomed-out view; close: clear route + pins, back to the project
  useEffect(() => {
    if (!open) return;
    const st = useTourStore.getState();
    if (st.viewMode === 'streetWalk') st.setViewMode('aerial');
    // nearby places and directions open on the flat 2D map; closing returns to the view you had
    let was3d = false;
    const t = setTimeout(() => {
      was3d = switchMapViewForFlight('2d');
      showNearPins((p) => void go(p));
      flyToSurroundings();
    }, st.viewMode === 'streetWalk' ? 700 : 0);
    return () => {
      clearTimeout(t);
      hideNearPins();
      clearRoute();
      activeRef.current = null;
      setActive(null);
      setQuery('');
      setSugg(null);
      setKeyForm(false);
      const flyBack = !useTourStore.getState().selectedVilla;
      if (was3d && useTourStore.getState().mapView === '2d') {
        if (flyBack) switchMapViewForFlight('3d');
        else useTourStore.getState().setMapView('3d');
      }
      if (flyBack) flyHome(1800);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Esc closes the suggestion list first, then the panel
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (useTourStore.getState().activeModal) return;
      e.preventDefault();
      if (sugg) setSugg(null);
      else setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, sugg, setOpen]);

  // place search (Photon), debounced like the reference (280 ms, 3+ letters)
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3 || (active && q === active.place.name)) {
      setSugg(null);
      setSearchMsg(null);
      return;
    }
    const my = ++seq.current;
    const t = setTimeout(async () => {
      setSugg([]);
      setSearchMsg('Searching…');
      try {
        const r = await searchPlaces(q);
        if (my !== seq.current) return;
        setSugg(r);
        setHi(r.length ? 0 : -1);
        setSearchMsg(r.length ? null : 'No places found. Try a landmark or area name.');
      } catch {
        if (my === seq.current) setSearchMsg('Place search is unavailable. Check the internet connection.');
      }
    }, 280);
    return () => clearTimeout(t);
  }, [query, active]);

  async function go(place: Place) {
    setSugg(null);
    setQuery(place.name);
    const a: Active = { place, road: null, failed: false, googleError: null };
    activeRef.current = a;
    setActive(a);
    prepRoute(place);
    const { road, googleError } = await roadRoute(place);
    if (activeRef.current !== a) return;
    const done: Active = { place, road, failed: !road, googleError };
    activeRef.current = done;
    setActive(done);
    if (road?.geom.length) drawRoute(place, road);
  }

  async function goBrochure(c: ConnectivityItem) {
    let p = nearFind(c.name);
    if (!p) {
      setBusyName(c.name);
      try {
        p = await nearLookup(c.name);
      } catch {
        p = null;
      }
      setBusyName(null);
    }
    if (!p) {
      useTourStore.getState().showToast(`Could not find ${c.name} on the map. The brochure drive time is shown in the list.`);
      return;
    }
    void go({ name: c.name, lng: p.lng, lat: p.lat });
  }

  function clearActive() {
    clearRoute();
    activeRef.current = null;
    setActive(null);
    setQuery('');
    flyToSurroundings();
  }

  if (!open) return null;

  return (
    <aside
      aria-label="Nearby places and directions"
      className="glass hud-anim-slide pointer-events-auto fixed z-40 flex flex-col overflow-hidden rounded-2xl"
      style={narrow ? sheetStyle(sheet.mini, '58vh') : { top: HUD.top, bottom: 12, right: 12, width: HUD.drawerWidth }}
    >
      {narrow && <SheetGrip title="Nearby and directions" mini={sheet.mini} onToggle={sheet.toggle} onClose={() => setOpen(false)} />}
      {!(narrow && sheet.mini) && (
      <>
      {/* header */}
      <div className="px-5 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <span className="eyebrow">Nearby · Nadergul</span>
          <button
            type="button"
            title="Close (Esc)"
            aria-label="Close nearby places"
            onClick={() => setOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-warm transition-colors hover:bg-white/10 hover:text-ivory"
          >
            <X size={16} />
          </button>
        </div>
        <h2 className="mt-1 font-display text-[1.35rem] leading-snug text-ivory">Nearby and directions</h2>
        <p className="text-[0.7rem] text-slate-warm">Drive routes from Glentree Serenity</p>

        {/* search */}
        <div className="relative mt-3">
          <div className="flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-navy-deep/60 px-3 focus-within:border-gold/50">
            <Search size={15} className="shrink-0 text-gold/80" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (!sugg?.length) {
                  if (e.key === 'Enter') e.preventDefault();
                  return;
                }
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setHi((h) => (h + 1) % sugg.length);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setHi((h) => (h - 1 + sugg.length) % sugg.length);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  if (sugg[hi]) void go(sugg[hi]);
                }
              }}
              placeholder="Distance to any place, e.g. Wonderla"
              aria-label="Search a place"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent text-[0.8rem] text-ivory placeholder:text-slate-warm/70 focus:outline-none"
            />
            {query && (
              <button type="button" aria-label="Clear" onClick={clearActive} className="text-slate-warm hover:text-ivory">
                <X size={14} />
              </button>
            )}
          </div>
          {(sugg || searchMsg) && (
            <ul role="listbox" className="glass absolute inset-x-0 top-11 z-10 overflow-hidden rounded-xl py-1">
              {searchMsg && <li className="px-3 py-2 text-[0.72rem] text-slate-warm">{searchMsg}</li>}
              {sugg?.map((s, i) => (
                <li key={`${s.name}|${s.sub}`} role="option" aria-selected={i === hi}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      void go(s);
                    }}
                    className={cx('block w-full px-3 py-1.5 text-left', i === hi ? 'bg-gold/15' : 'hover:bg-white/5')}
                  >
                    <div className="text-[0.78rem] text-ivory">{s.name}</div>
                    {s.sub && <div className="text-[0.64rem] text-slate-warm">{s.sub}</div>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* quick chips */}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {QUICK.map((q, i) => (
            <button
              key={q.name}
              type="button"
              onClick={() => void go(q)}
              className={cx(
                'rounded-full border px-2.5 py-1 text-[0.66rem] font-medium transition-colors',
                active?.place.name === q.name ? 'border-gold bg-gold/20 text-gold-soft' : 'border-white/10 text-slate-warm hover:border-gold/40 hover:text-ivory',
              )}
            >
              {QUICK_SHORT[i]}
            </button>
          ))}
        </div>
      </div>
      <div className="gold-hairline mx-5" />

      <div className="hud-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-5 pt-4">
        {active && <RouteCard a={active} onReplay={() => active.road && drawRoute(active.place, active.road, true)} keyForm={keyForm} setKeyForm={setKeyForm} onKeySaved={() => void go(active.place)} onHome={() => setOpen(false)} />}

        {groups.map(([cat, items]) => (
          <section key={cat}>
            <div className="mb-1.5 flex items-center gap-1.5 text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-slate-warm">
              <span className="text-gold/80">{CATEGORY_ICON[cat]}</span>
              {cat}
            </div>
            <ul className="space-y-1">
              {items.map((c) => {
                const generic = NEAR_GENERIC.test(c.name);
                const pin = nearFind(c.name);
                const on = active?.place.name === c.name;
                return (
                  <li key={c.name}>
                    <button
                      type="button"
                      disabled={generic}
                      onClick={() => void goBrochure(c)}
                      className={cx(
                        'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors',
                        on ? 'border-gold/50 bg-gold/10' : 'border-white/[0.06] bg-navy-deep/40',
                        generic ? 'cursor-default opacity-70' : 'hover:border-gold/35 hover:bg-white/[0.04]',
                      )}
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold/10 text-gold">
                        {busyName === c.name ? <Loader2 size={13} className="animate-spin" /> : <MapPin size={13} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.78rem] text-ivory">{c.name}</span>
                        <span className="block text-[0.62rem] text-slate-warm">
                          {generic ? 'Drive time from the brochure' : pin ? `${fmtKm(distanceKm(pin))} away · tap for the route` : 'Tap for the route'}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[0.74rem] tabular-nums text-gold-soft">{c.driveMins} min</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <p className="text-[0.6rem] leading-relaxed text-slate-warm/80">
          List times are from the Glentree Serenity brochure. Routes use OpenStreetMap road data (or Google Maps with live traffic, if connected); actual drive times vary.
        </p>
      </div>
      </>
      )}
    </aside>
  );
}

function RouteCard({
  a,
  onReplay,
  keyForm,
  setKeyForm,
  onKeySaved,
  onHome,
}: {
  a: Active;
  onReplay: () => void;
  keyForm: boolean;
  setKeyForm: (v: boolean) => void;
  onKeySaved: () => void;
  onHome: () => void;
}) {
  const [keyVal, setKeyVal] = useState(googleKey());
  const r = a.road;
  const g = r?.source === 'google';
  return (
    <section className="rounded-xl border border-gold/30 bg-gold/[0.06] p-3.5">
      <div className="flex items-center gap-1.5 text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-gold">
        <Navigation size={12} /> Route to
      </div>
      <div className="mt-0.5 font-display text-[1.05rem] leading-snug text-ivory">{a.place.name}</div>
      {!r && !a.failed && (
        <div className="mt-2 flex items-center gap-2 text-[0.74rem] text-slate-warm">
          <Loader2 size={14} className="animate-spin text-gold" /> Finding the best route…
        </div>
      )}
      {a.failed && <p className="mt-2 text-[0.72rem] text-slate-warm">Route details are not available right now. Use Google Maps for live directions.</p>}
      {r && (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-navy-deep/50 px-3 py-2">
              <div className="font-display text-[1.35rem] leading-none text-gold-soft">{fmtTime(r.sec)}</div>
              <div className="mt-1 text-[0.6rem] uppercase tracking-[0.12em] text-slate-warm">{g ? 'with current traffic' : 'estimated drive'}</div>
            </div>
            <div className="rounded-lg bg-navy-deep/50 px-3 py-2">
              <div className="font-display text-[1.35rem] leading-none text-gold-soft">{fmtKm(r.km)}</div>
              <div className="mt-1 text-[0.6rem] uppercase tracking-[0.12em] text-slate-warm">by road</div>
            </div>
          </div>
          {g && r.staticSec != null && <div className="mt-1.5 text-[0.66rem] text-slate-warm">Usually {fmtTime(r.staticSec)} without traffic</div>}
          <p className="mt-2 text-[0.64rem] leading-relaxed text-slate-warm">
            {g ? 'Live distance and time from Google Maps, fastest route.' : 'Estimate from OpenStreetMap, without live traffic.'}
            {a.googleError && ` Google Maps: ${a.googleError}.`}{' '}
            {!g && (
              <button type="button" className="text-gold underline-offset-2 hover:underline" onClick={() => setKeyForm(!keyForm)}>
                Connect Google Maps
              </button>
            )}
          </p>
        </>
      )}
      {keyForm && (
        <form
          className="mt-2 space-y-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            setGoogleKey(keyVal.trim());
            setKeyForm(false);
            onKeySaved();
          }}
        >
          <label htmlFor="gmKey" className="block text-[0.62rem] uppercase tracking-[0.12em] text-slate-warm">
            Google Maps Platform API key
          </label>
          <div className="flex gap-1.5">
            <input
              id="gmKey"
              value={keyVal}
              onChange={(e) => setKeyVal(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="AIza…"
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-navy-deep/60 px-2.5 py-1.5 text-[0.74rem] text-ivory focus:border-gold/50 focus:outline-none"
            />
            <button type="submit" className="rounded-lg bg-gold px-3 text-[0.72rem] font-semibold text-navy-deep hover:bg-gold-soft">
              Save
            </button>
          </div>
          <p className="text-[0.6rem] text-slate-warm/80">Needs Maps JavaScript API and Routes API enabled. Saved only in this browser.</p>
        </form>
      )}
      <div className="mt-3 flex gap-2">
        {r && r.geom.length > 0 && (
          <button
            type="button"
            onClick={onReplay}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-gold/40 px-3 py-1.5 text-[0.72rem] font-medium text-gold-soft hover:bg-gold/10"
          >
            <RotateCcw size={13} /> Replay
          </button>
        )}
        <a
          href={googleMapsUrl(a.place)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-gold/40 px-3 py-1.5 text-[0.72rem] font-medium text-gold-soft hover:bg-gold/10"
        >
          <MapPin size={13} /> Open in Google Maps
        </a>
      </div>
      <button
        type="button"
        onClick={onHome}
        className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-gold px-3 py-2 text-[0.76rem] font-semibold text-navy-deep hover:bg-gold-soft"
      >
        <Home size={14} /> Back to 3D project view
      </button>
    </section>
  );
}
