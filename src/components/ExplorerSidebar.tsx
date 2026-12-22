import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Footprints,
  Bike,
  Box,
  Building,
  ChevronDown,
  Grid3x3,
  Hash,
  Home,
  Layers,
  LayoutGrid,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Route,
  Search,
  Tag,
  Trees,
  Landmark,
  X,
} from 'lucide-react';
import { useTourStore } from '../store/useTourStore';
import { useData } from '../lib/data';
import { filtersActive, matchingVillaSet } from '../lib/filters';
import { DEFAULT_LAYERS } from '../lib/quality';
import { visitAmenity, visitClub } from '../lib/visits';
import { STATUS_COLORS, STATUS_LABELS, AMENITY_CATEGORY_COLORS, fmtInt } from '../lib/theme';
import type {
  AmenityRecord,
  BhkCount,
  ClubhouseRecord,
  Facing,
  LayerVisibility,
  ParkId,
  ParkZone,
  SidebarTab,
  SizeClass,
  TypologyRecord,
  VillaRecord,
  VillaStatus,
} from '../types/serenity';
import { Chip, Segmented, Toggle, SectionLabel, cx } from './ui/controls';
import { HUD, useViewportWidth } from './ui/layout';
import { SheetGrip, sheetStyle, useSheet } from './ui/MobileSheet';

const TABS: { id: SidebarTab; label: string; icon: ReactNode }[] = [
  { id: 'villas', label: 'Villas', icon: <Home size={15} /> },
  { id: 'places', label: 'Parks & Clubs', icon: <Trees size={15} /> },
  { id: 'layers', label: 'Layers', icon: <Layers size={15} /> },
];

/** Collapsible left explorer: villa filters, parks & clubhouses directory, layer toggles. */
export function ExplorerSidebar() {
  const open = useTourStore((s) => s.sidebarOpen);
  const tab = useTourStore((s) => s.sidebarTab);
  const setSidebarOpen = useTourStore((s) => s.setSidebarOpen);
  const setSidebarTab = useTourStore((s) => s.setSidebarTab);
  const width = useViewportWidth();
  const narrow = width < HUD.narrowBreakpoint;
  const sheet = useSheet(`${open}${tab}`);

  // Start collapsed on narrow screens.
  useEffect(() => {
    if (window.innerWidth < HUD.narrowBreakpoint) useTourStore.getState().setSidebarOpen(false);
  }, []);

  if (!open) {
    return (
      <nav
        aria-label="Explorer"
        className="glass pointer-events-auto fixed left-3 z-30 flex flex-col items-center gap-1 rounded-2xl p-1.5"
        style={{ top: HUD.top, width: HUD.railWidth }}
      >
        <button
          type="button"
          title="Open explorer"
          onClick={() => setSidebarOpen(true)}
          className="flex h-10 w-10 items-center justify-center rounded-xl text-gold transition-colors hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
        >
          <PanelLeftOpen size={17} />
        </button>
        <span className="my-0.5 h-px w-6 bg-white/10" />
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            title={t.label}
            onClick={() => setSidebarTab(t.id)}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-ivory/70 transition-colors hover:bg-white/[0.07] hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
          >
            {t.icon}
          </button>
        ))}
      </nav>
    );
  }

  return (
    <aside
      aria-label="Explorer"
      className="glass hud-anim-fade pointer-events-auto fixed z-30 flex flex-col overflow-hidden rounded-2xl"
      style={narrow ? sheetStyle(sheet.mini) : { top: HUD.top, bottom: 12, left: 12, width: HUD.sidebarWidth }}
    >
      {narrow && (
        <SheetGrip title={TABS.find((t) => t.id === tab)?.label ?? 'Explorer'} mini={sheet.mini} onToggle={sheet.toggle} onClose={() => setSidebarOpen(false)} />
      )}
      {!(narrow && sheet.mini) && (
      <>
      <div className="flex items-center gap-1 px-2 pb-2 pt-2">
        <div role="tablist" className="flex flex-1 rounded-xl bg-navy-deep/60 p-0.5">
          {TABS.map((t) => {
            const on = t.id === tab;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={on}
                onClick={() => setSidebarTab(t.id)}
                className={cx(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-[10px] px-2 py-2 text-[0.72rem] font-medium transition-all duration-200',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60',
                  on ? 'bg-gold text-navy shadow' : 'text-ivory/70 hover:text-ivory',
                )}
              >
                {t.icon}
                <span className="whitespace-nowrap">{t.label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          title="Collapse explorer"
          onClick={() => setSidebarOpen(false)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-warm transition-colors hover:bg-white/[0.07] hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
        >
          <PanelLeftClose size={17} />
        </button>
      </div>
      <div className="gold-hairline mx-3" />
      <div className="flex min-h-0 flex-1 flex-col">
        {tab === 'villas' && <VillasTab />}
        {tab === 'places' && <PlacesTab />}
        {tab === 'layers' && <LayersTab />}
      </div>
      </>
      )}
    </aside>
  );
}

// =============================================================================================
// Villas tab
// =============================================================================================

const SIZE_OPTIONS: SizeClass[] = [200, 267, 300];
const BHK_OPTIONS: BhkCount[] = [3, 4];
const FACING_OPTIONS: Facing[] = ['East', 'West', 'North'];
const STATUS_OPTIONS: VillaStatus[] = ['available', 'hold', 'sold'];

function VillasTab() {
  const { villas, typologies } = useData();
  const filters = useTourStore((s) => s.filters);
  const setFilters = useTourStore((s) => s.setFilters);
  const toggleFilterValue = useTourStore((s) => s.toggleFilterValue);
  const resetFilters = useTourStore((s) => s.resetFilters);

  const matches = useMemo(() => matchingVillaSet(villas, filters), [villas, filters]);
  const list = useMemo(() => villas.filter((v) => matches.has(v.villaNumber)), [villas, matches]);
  const active = filtersActive(filters);

  const counts = useMemo(() => {
    const c = { size: new Map<number, number>(), bhk: new Map<number, number>(), facing: new Map<string, number>(), status: new Map<string, number>() };
    for (const v of villas) {
      c.size.set(v.sizeClass, (c.size.get(v.sizeClass) ?? 0) + 1);
      c.bhk.set(v.bhk, (c.bhk.get(v.bhk) ?? 0) + 1);
      c.facing.set(v.facing, (c.facing.get(v.facing) ?? 0) + 1);
      c.status.set(v.status, (c.status.get(v.status) ?? 0) + 1);
    }
    return c;
  }, [villas]);

  return (
    <div className="hud-scroll flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="space-y-3.5 px-4 pb-3 pt-3.5">
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gold/80" />
          <input
            type="text"
            inputMode="numeric"
            value={filters.search}
            onChange={(e) => setFilters({ search: e.target.value })}
            placeholder="Villa #  ·  e.g. 15, 22 or 120-130"
            aria-label="Search villa number"
            className="hud-input !rounded-xl !pl-9 !pr-8"
          />
          {filters.search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setFilters({ search: '' })}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-warm hover:text-ivory"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <FilterGroup label="Plot Size">
          {SIZE_OPTIONS.map((s) => (
            <Chip key={s} selected={filters.sizeClasses.includes(s)} onClick={() => toggleFilterValue('sizeClasses', s)} title={`${counts.size.get(s) ?? 0} villas`}>
              {s} Sq. Yds.
            </Chip>
          ))}
        </FilterGroup>
        <div className="grid grid-cols-2 gap-3">
          <FilterGroup label="Configuration">
            {BHK_OPTIONS.map((b) => (
              <Chip key={b} selected={filters.bhk.includes(b)} onClick={() => toggleFilterValue('bhk', b)} title={`${counts.bhk.get(b) ?? 0} villas`}>
                {b} BHK
              </Chip>
            ))}
          </FilterGroup>
          <FilterGroup label="Facing">
            {FACING_OPTIONS.map((f) => (
              <Chip key={f} selected={filters.facing.includes(f)} onClick={() => toggleFilterValue('facing', f)} title={`${counts.facing.get(f) ?? 0} villas`}>
                {f}
              </Chip>
            ))}
          </FilterGroup>
        </div>
        <FilterGroup label="Status">
          {STATUS_OPTIONS.map((s) => (
            <Chip
              key={s}
              selected={filters.status.includes(s)}
              onClick={() => toggleFilterValue('status', s)}
              color={STATUS_COLORS[s]}
              title={`${counts.status.get(s) ?? 0} villas`}
            >
              {STATUS_LABELS[s]} <span className="text-slate-warm">{counts.status.get(s) ?? 0}</span>
            </Chip>
          ))}
        </FilterGroup>

        <div className="flex items-center justify-between rounded-xl border border-gold/20 bg-gold/[0.06] px-3 py-2">
          <div className="text-[0.78rem]">
            <span className="font-display text-xl font-semibold text-gold-soft tabular-nums">{matches.size}</span>
            <span className="text-slate-warm"> of {villas.length} villas</span>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            disabled={!active}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.7rem] text-gold transition-colors hover:bg-gold/10 disabled:cursor-default disabled:opacity-30"
          >
            <RotateCcw size={12} /> Reset
          </button>
        </div>
      </div>

      <div className="min-h-[180px] flex-1 px-2 pb-2">
        {list.length === 0 ? (
          <div className="mx-2 rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-[0.78rem] text-slate-warm">
            No villas match these filters.
          </div>
        ) : (
          <ul className="space-y-0.5" aria-label="Matching villas">
            {list.map((v) => (
              <VillaRow key={v.villaNumber} villa={v} />
            ))}
          </ul>
        )}
        <TypologySummary typologies={typologies} />
      </div>
    </div>
  );
}

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-slate-warm">{label}</div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

const VillaRow = memo(function VillaRow({ villa }: { villa: VillaRecord }) {
  const n = villa.villaNumber;
  const isHovered = useTourStore((s) => s.hoveredVilla === n);
  const isSelected = useTourStore((s) => s.selectedVilla === n);
  const ref = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (isSelected) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [isSelected]);

  const st = useTourStore.getState;
  return (
    <li ref={ref}>
      <button
        type="button"
        onClick={() => st().selectVilla(n)}
        onMouseEnter={() => st().setHoveredVilla(n)}
        onMouseLeave={() => {
          if (st().hoveredVilla === n) st().setHoveredVilla(null);
        }}
        onFocus={() => st().setHoveredVilla(n)}
        onBlur={() => {
          if (st().hoveredVilla === n) st().setHoveredVilla(null);
        }}
        className={cx(
          'flex w-full items-center gap-3 rounded-xl border px-2.5 py-2 text-left transition-colors duration-150',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60',
          isSelected ? 'border-gold/70 bg-gold/15' : isHovered ? 'border-gold/30 bg-white/[0.06]' : 'border-transparent hover:bg-white/[0.04]',
        )}
      >
        <span
          className={cx(
            'flex h-9 w-11 shrink-0 items-center justify-center rounded-lg border font-display text-[1.15rem] font-semibold tabular-nums',
            isSelected ? 'border-gold bg-gold text-navy' : 'border-gold/30 bg-navy-deep/60 text-gold-soft',
          )}
        >
          {n}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[0.78rem] text-ivory">
            {villa.plotSqYds} Sq. Yds.
            {villa.isCorner && <span className="rounded border border-gold/30 px-1 text-[0.55rem] uppercase tracking-wider text-gold/90">Corner</span>}
          </span>
          <span className="block truncate text-[0.66rem] text-slate-warm">
            {villa.bhk} BHK · {villa.facing} facing · {fmtInt(villa.builtUpSft)} Sft.
          </span>
        </span>
        <span className="flex flex-col items-end gap-1">
          <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLORS[villa.status], boxShadow: `0 0 6px ${STATUS_COLORS[villa.status]}` }} title={STATUS_LABELS[villa.status]} />
          <span className="font-mono text-[0.56rem] text-slate-warm/80">{villa.typologyId.replace('V_', '')}</span>
        </span>
      </button>
    </li>
  );
});

function TypologySummary({ typologies }: { typologies: TypologyRecord[] }) {
  const setFilters = useTourStore((s) => s.setFilters);
  return (
    <div className="mx-2 mt-4 rounded-xl border border-white/[0.07] bg-navy-deep/40 p-3">
      <SectionLabel>Typologies</SectionLabel>
      <div className="grid grid-cols-2 gap-1.5">
        {typologies.map((t) => {
          const corner = t.id === 'V_CORNER';
          return (
            <button
              key={t.id}
              type="button"
              title={corner ? 'Show all corner / custom plots' : `Filter: ${t.label}`}
              onClick={() =>
                corner
                  ? setFilters({ sizeClasses: [], bhk: [], facing: [], status: [], search: t.villaNumbers.join(',') })
                  : setFilters({ sizeClasses: [t.sizeClass], facing: [t.facing], bhk: [], status: [], search: '' })
              }
              className={cx(
                'rounded-lg border border-white/[0.06] px-2.5 py-2 text-left transition-colors hover:border-gold/40 hover:bg-white/[0.04]',
                corner && 'col-span-2',
              )}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[0.72rem] font-medium text-ivory">
                  {corner ? 'Corner / Custom' : `${t.plotSqYds} · ${t.facing}`}
                </span>
                <span className="font-display text-base font-semibold text-gold-soft tabular-nums">{t.unitCount}</span>
              </div>
              <div className="truncate text-[0.6rem] text-slate-warm">
                {corner ? '3 or 4 BHK corner triplexes · per master plan' : `${t.bhk} BHK · ${fmtInt(t.builtUpSft)} Sft. · ${t.dimensionsFt}`}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// =============================================================================================
// Parks & Clubhouses tab
// =============================================================================================

const PARK_ORDER: (ParkId | 'entrance')[] = ['entrance', 'sahavas', 'veer-garden', 'aranya', 'ekaanth', 'ananda-vana'];

function PlacesTab() {
  const { clubhouses, parks, amenities } = useData();
  const groups = useMemo(() => {
    const byKey = new Map<string, AmenityRecord[]>();
    for (const a of amenities) {
      const key = a.parkId ?? 'entrance';
      const arr = byKey.get(key) ?? [];
      arr.push(a);
      byKey.set(key, arr);
    }
    for (const arr of byKey.values()) arr.sort((a, b) => a.code.localeCompare(b.code));
    return PARK_ORDER.filter((k) => byKey.has(k)).map((k) => ({
      key: k,
      park: parks.find((p) => p.id === k) ?? null,
      items: byKey.get(k) ?? [],
    }));
  }, [amenities, parks]);

  return (
    <div className="hud-scroll min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4 pt-3.5">
      <section>
        <SectionLabel right={<span className="text-[0.62rem] text-slate-warm">42,000+ Sq. Ft.</span>}>Grand Clubhouses</SectionLabel>
        <div className="space-y-2">
          {clubhouses.map((c) => (
            <ClubCard key={c.id} club={c} />
          ))}
        </div>
      </section>

      <section>
        <SectionLabel right={<span className="text-[0.62rem] text-slate-warm">83,000+ Sq. Ft. green</span>}>Five Themed Parks</SectionLabel>
        <div className="space-y-2">
          {parks.map((p) => (
            <ParkCard key={p.id} park={p} />
          ))}
        </div>
      </section>

      <section>
        <SectionLabel right={<span className="text-[0.62rem] text-slate-warm">{amenities.length} legend items</span>}>Master Plan Amenities</SectionLabel>
        <div className="space-y-1.5">
          {groups.map((g) => (
            <AmenityGroup key={g.key} title={g.park ? `${g.park.name} · ${g.park.subtitle}` : 'Main Entrance'} accent={g.park?.accent ?? '#C9A86A'} items={g.items} />
          ))}
        </div>
      </section>
    </div>
  );
}

function ClubCard({ club }: { club: ClubhouseRecord }) {
  const flyToPreset = useTourStore((s) => s.flyToPreset);
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? club.offerings : club.offerings.slice(0, 6);
  return (
    <div className="overflow-hidden rounded-xl border border-gold/20 bg-gradient-to-br from-gold/[0.08] to-transparent">
      <button
        type="button"
        onClick={() => flyToPreset(club.id)}
        className="flex w-full items-start gap-3 px-3 pt-3 text-left focus-visible:outline-none"
      >
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gold/35 bg-navy-deep/60 text-gold">
          {club.id === 'club-serene' ? <Building size={16} /> : <Landmark size={16} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[1.25rem] font-medium leading-tight text-ivory">{club.name}</span>
          <span className="block text-[0.68rem] text-slate-warm">
            Approx. {fmtInt(club.areaSft)} Sq. Ft. · {club.floors} · {club.offerings.length} offerings
          </span>
        </span>
      </button>
      <div className="flex flex-wrap gap-1 px-3 pb-2 pt-2">
        {shown.map((o) => (
          <span key={o} className="rounded-full border border-white/[0.08] bg-navy-deep/40 px-2 py-0.5 text-[0.6rem] text-ivory/80">
            {o}
          </span>
        ))}
        {club.offerings.length > 6 && (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="rounded-full px-2 py-0.5 text-[0.6rem] text-gold hover:bg-gold/10"
          >
            {expanded ? 'Show less' : `+${club.offerings.length - 6} more`}
          </button>
        )}
      </div>
      <div className="flex gap-1.5 border-t border-white/[0.06] p-2">
        <button
          type="button"
          onClick={() => flyToPreset(club.id)}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-gold/90 py-1.5 text-[0.7rem] font-semibold text-navy transition-colors hover:bg-gold"
        >
          <MapPin size={13} /> Fly to
        </button>
        <button
          type="button"
          onClick={() => visitClub(club)}
          title="Stand at the entrance at eye level, in the 3D model"
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-gold/40 py-1.5 text-[0.7rem] font-semibold text-gold-soft transition-colors hover:bg-gold/10"
        >
          <Footprints size={13} /> Eye level
        </button>
      </div>
    </div>
  );
}

function ParkCard({ park }: { park: ParkZone }) {
  const flyToPoint = useTourStore((s) => s.flyToPoint);
  return (
    <button
      type="button"
      onClick={() => flyToPoint(park.centerXZ, 70)}
      className="group relative w-full overflow-hidden rounded-xl border border-white/[0.07] bg-navy-deep/40 py-2.5 pl-4 pr-3 text-left transition-colors hover:border-gold/35 hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
    >
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: park.accent }} />
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-[0.8rem] font-semibold tracking-[0.14em] text-ivory">{park.name}</span>
        <span className="shrink-0 text-[0.6rem] text-slate-warm">≈ {fmtInt(park.areaSqFt)} Sq. Ft.</span>
      </span>
      <span className="block font-display text-[0.95rem] italic text-gold-soft">{park.subtitle}</span>
      <span className="mt-1 line-clamp-2 block text-[0.66rem] leading-relaxed text-slate-warm">{park.description}</span>
      <span className="mt-1.5 flex flex-wrap gap-1">
        {park.amenityCodes.map((c) => (
          <span key={c} className="rounded bg-white/[0.06] px-1.5 font-mono text-[0.58rem] text-ivory/70">
            {c}
          </span>
        ))}
      </span>
    </button>
  );
}

function AmenityGroup({ title, accent, items }: { title: string; accent: string; items: AmenityRecord[] }) {
  const [open, setOpen] = useState(true);
  const flyToPoint = useTourStore((s) => s.flyToPoint);
  return (
    <div className="rounded-xl border border-white/[0.06] bg-navy-deep/30">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        <span className="h-2 w-2 rounded-full" style={{ background: accent }} />
        <span className="flex-1 truncate text-[0.7rem] font-semibold text-ivory/90">{title}</span>
        <span className="text-[0.6rem] text-slate-warm">{items.length}</span>
        <ChevronDown size={14} className={cx('text-slate-warm transition-transform duration-200', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="px-1.5 pb-1.5">
          {items.map((a) => (
            <li key={a.code} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => flyToPoint(a.positionXZ, 35)}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition-colors hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
              >
                <span
                  className="flex h-6 w-7 shrink-0 items-center justify-center rounded-md font-mono text-[0.62rem] font-semibold text-navy"
                  style={{ background: AMENITY_CATEGORY_COLORS[a.category] }}
                >
                  {a.code}
                </span>
                <span className="truncate text-[0.74rem] text-ivory/90">{a.name}</span>
              </button>
              <button
                type="button"
                title="Stand here at eye level, in the 3D model"
                aria-label={`${a.name} at eye level`}
                onClick={() => visitAmenity(a)}
                className="shrink-0 rounded-md p-1.5 text-gold transition-colors hover:bg-gold/10"
              >
                <Footprints size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// =============================================================================================
// Layers tab
// =============================================================================================

const LAYER_ROWS: { key: Exclude<keyof LayerVisibility, 'villas3D'>; label: string; hint: string; icon: ReactNode }[] = [
  { key: 'statusOverlay', label: 'Status Overlay', hint: 'Colour plots by availability', icon: <Tag size={15} /> },
  { key: 'plotBoundaries', label: 'Plot Boundaries', hint: 'Outline every plot', icon: <Grid3x3 size={15} /> },
  { key: 'villaNumbers', label: 'Villa Numbers', hint: 'Plot numbers from the master plan', icon: <Hash size={15} /> },
  { key: 'parkLabels', label: '5 Park Labels', hint: 'Sahavas, Veer Garden, Aranya…', icon: <Trees size={15} /> },
  { key: 'amenityPins', label: '23 Amenity Pins', hint: 'Master plan legend & eye-level spots', icon: <MapPin size={15} /> },
  { key: 'roadLabels', label: 'Road Widths', hint: '150 / 120 / 60 / 40 / 30 ft roads', icon: <Route size={15} /> },
  { key: 'cyclingTrack', label: 'Cycling Track', hint: 'Dedicated terracotta loop', icon: <Bike size={15} /> },
  { key: 'trees', label: 'Landscaping', hint: 'Palms, canopy trees & shrubs', icon: <Trees size={15} /> },
  { key: 'futureDevelopment', label: 'Future Development', hint: 'Owner land context parcels', icon: <LayoutGrid size={15} /> },
];

function LayersTab() {
  const layers = useTourStore((s) => s.layers);
  const setLayer = useTourStore((s) => s.setLayer);

  return (
    <div className="hud-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-3.5">
      <div className="px-1">
        <SectionLabel>Villa Display</SectionLabel>
        <Segmented<'3d' | 'plot'>
          className="w-full"
          value={layers.villas3D ? '3d' : 'plot'}
          onChange={(v) => {
            setLayer('villas3D', v === '3d');
            if (v === 'plot') setLayer('plotBoundaries', true);
          }}
          options={[
            { value: '3d', label: <span className="flex w-[118px] items-center justify-center gap-1.5"><Box size={14} /> 3D Villas</span> },
            { value: 'plot', label: <span className="flex w-[118px] items-center justify-center gap-1.5"><Grid3x3 size={14} /> Plot-Only</span> },
          ]}
        />
      </div>

      <div className="mt-4 px-1">
        <SectionLabel
          right={
            <button
              type="button"
              onClick={() => (Object.keys(DEFAULT_LAYERS) as (keyof LayerVisibility)[]).forEach((k) => setLayer(k, DEFAULT_LAYERS[k]))}
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.62rem] text-gold hover:bg-gold/10"
            >
              <RotateCcw size={11} /> Defaults
            </button>
          }
        >
          Map Layers
        </SectionLabel>
      </div>
      <div className="space-y-0.5">
        {LAYER_ROWS.map((r) => (
          <Toggle key={r.key} checked={layers[r.key]} onChange={(v) => setLayer(r.key, v)} label={r.label} hint={r.hint} icon={r.icon} />
        ))}
      </div>

      <div className="mx-1 mt-4 rounded-xl border border-white/[0.07] bg-navy-deep/40 p-3">
        <SectionLabel>Status Legend</SectionLabel>
        <div className="space-y-1.5">
          {(Object.keys(STATUS_COLORS) as VillaStatus[]).map((s) => (
            <div key={s} className="flex items-center gap-2.5 text-[0.74rem] text-ivory/85">
              <span className="h-3 w-5 rounded-sm" style={{ background: STATUS_COLORS[s], opacity: s === 'sold' ? 0.75 : 0.9 }} />
              {STATUS_LABELS[s]}
            </div>
          ))}
          <div className="flex items-center gap-2.5 text-[0.74rem] text-ivory/85">
            <span className="h-3 w-5 rounded-sm border border-gold" />
            Hovered / selected villa
          </div>
          <div className="flex items-center gap-2.5 text-[0.74rem] text-ivory/85">
            <span className="h-3 w-5 rounded-sm" style={{ background: '#B4583A' }} />
            Cycling track
          </div>
        </div>
        <p className="mt-2.5 text-[0.62rem] leading-relaxed text-slate-warm">
          Availability shown is indicative for this local demo. Please confirm with the Glentree sales team.
        </p>
      </div>
    </div>
  );
}
