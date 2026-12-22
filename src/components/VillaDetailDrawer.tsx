import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowUpDown,
  BedDouble,
  CalendarDays,
  Car,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Footprints,
  CircleCheck,
  Compass,
  ImageOff,
  Layers,
  LocateFixed,
  Mail,
  Phone,
  Ruler,
  Send,
  Square,
  User,
  X,
} from 'lucide-react';
import { useTourStore } from '../store/useTourStore';
import { useData } from '../lib/data';
import { filtersActive, matchingVillaSet } from '../lib/filters';
import { findFloorplan } from '../lib/assets';
import { STATUS_COLORS, STATUS_LABELS, fmtInt } from '../lib/theme';
import type { FloorKey, RoomSpec, VillaRecord, VillaSpot } from '../types/serenity';
import { cx } from './ui/controls';
import { HUD, useViewportWidth } from './ui/layout';
import { SheetGrip, sheetStyle, useSheet } from './ui/MobileSheet';

const FLOORS: { key: FloorKey; label: string; long: string }[] = [
  { key: 'gf', label: 'GF', long: 'Ground Floor' },
  { key: 'ff', label: 'FF', long: 'First Floor' },
  { key: 'sf', label: 'SF', long: 'Second Floor' },
];

/** Right slide-over with full villa details, floor plans and a local mock site-visit enquiry. */
export function VillaDetailDrawer() {
  const selected = useTourStore((s) => s.selectedVilla);
  const data = useData();
  const villa = selected != null ? data.villaByNumber.get(selected) ?? null : null;
  const width = useViewportWidth();
  const narrow = width < HUD.narrowBreakpoint;
  const sheet = useSheet(selected);

  useEffect(() => {
    if (!villa) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const st = useTourStore.getState();
      if (st.activeModal) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) {
        t.blur();
        return;
      }
      st.selectVilla(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [villa]);

  if (!villa) return null;

  return (
    <aside
      aria-label={`Villa ${villa.villaNumber} details`}
      className="glass hud-anim-slide pointer-events-auto fixed z-40 flex flex-col overflow-hidden rounded-2xl"
      style={narrow ? sheetStyle(sheet.mini) : { top: HUD.top, bottom: 12, right: 12, width: HUD.drawerWidth }}
    >
      {narrow && <SheetGrip title={`Villa ${villa.villaNumber} details`} mini={sheet.mini} onToggle={sheet.toggle} onClose={() => useTourStore.getState().selectVilla(null)} />}
      {!(narrow && sheet.mini) && (
      <>
      <DrawerHeader villa={villa} />
      <div className="gold-hairline mx-5" />
      <div key={villa.villaNumber} className="hud-scroll hud-anim-fade min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-6 pt-4">
        <KeyFacts villa={villa} />
        <WalkInside villa={villa} />
        <BuiltUpBreakdown villa={villa} />
        <FloorPlans villa={villa} />
        <EnquiryForm villa={villa} />
        <p className="text-[0.6rem] leading-relaxed text-slate-warm/80">
          Areas as per the Glentree Serenity brochure. Elevations are artist&apos;s impressions; the walk-through interior is an
          indicative layout of the brochure room schedule.
          {villa.isCorner && ' Corner / custom plot areas are indicative — mapped per master plan.'} Availability shown is a local demo status.
        </p>
      </div>
      </>
      )}
    </aside>
  );
}

// ---------------------------------------------------------------------------------------------

function DrawerHeader({ villa }: { villa: VillaRecord }) {
  const data = useData();
  const filters = useTourStore((s) => s.filters);
  const selectVilla = useTourStore((s) => s.selectVilla);

  const sequence = useMemo(() => {
    const all = data.villas.map((v) => v.villaNumber);
    if (!filtersActive(filters)) return all;
    const set = matchingVillaSet(data.villas, filters);
    const filtered = all.filter((n) => set.has(n));
    return filtered.includes(villa.villaNumber) && filtered.length > 1 ? filtered : all;
  }, [data.villas, filters, villa.villaNumber]);

  const idx = sequence.indexOf(villa.villaNumber);
  const prev = sequence[(idx - 1 + sequence.length) % sequence.length];
  const next = sequence[(idx + 1) % sequence.length];
  const typ = data.typologies.find((t) => t.id === villa.typologyId);
  const title = villa.isCorner ? `${villa.plotSqYds} Sq. Yds. Corner Triplex Villa` : typ?.label ?? villa.typologyId;
  const statusColor = STATUS_COLORS[villa.status];

  return (
    <div className="px-5 pb-4 pt-4">
      <div className="flex items-center justify-between">
        <span className="eyebrow">Villa Details</span>
        <div className="flex items-center gap-0.5">
          <IconBtn title={`Previous villa (#${prev})`} onClick={() => selectVilla(prev)}>
            <ChevronLeft size={16} />
          </IconBtn>
          <IconBtn title={`Next villa (#${next})`} onClick={() => selectVilla(next)}>
            <ChevronRight size={16} />
          </IconBtn>
          <IconBtn title="Fly to villa" onClick={() => selectVilla(villa.villaNumber)}>
            <LocateFixed size={15} />
          </IconBtn>
          <IconBtn title="Close (Esc)" onClick={() => selectVilla(null)}>
            <X size={16} />
          </IconBtn>
        </div>
      </div>
      <div className="mt-2 flex items-end gap-4">
        <div className="font-display text-[4.2rem] font-medium leading-[0.85] text-gold-soft tabular-nums">
          <span className="mr-0.5 align-top text-[1.6rem] text-gold/70">#</span>
          {villa.villaNumber}
        </div>
        <div className="min-w-0 pb-1">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[0.66rem] font-semibold uppercase tracking-[0.12em]"
            style={{ color: statusColor, borderColor: `${statusColor}80`, background: `${statusColor}1f` }}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: statusColor, boxShadow: `0 0 6px ${statusColor}` }} />
            {STATUS_LABELS[villa.status]}
          </span>
          <div className="mt-1.5 text-[0.62rem] font-mono uppercase tracking-wider text-slate-warm">
            {villa.typologyId === 'V_CORNER' ? 'Corner / Custom' : villa.typologyId} · Block {villa.blockId}
          </div>
        </div>
      </div>
      <h2 className="mt-2 font-display text-[1.3rem] leading-snug text-ivory">{title}</h2>
    </div>
  );
}

function IconBtn({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-full text-slate-warm transition-colors hover:bg-white/10 hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
    >
      {children}
    </button>
  );
}

function KeyFacts({ villa }: { villa: VillaRecord }) {
  const config = `${villa.bhk} BHK${villa.hasMaidRoom ? ' + Maid Room' : ''} + Multipurpose`;
  const facts: { icon: ReactNode; label: string; value: string }[] = [
    { icon: <Square size={14} />, label: 'Plot Size', value: `${villa.plotSqYds} Sq. Yds.` },
    { icon: <Ruler size={14} />, label: 'Dimensions', value: villa.dimensionsFt },
    { icon: <Compass size={14} />, label: 'Facing', value: `${villa.facing} Facing` },
    { icon: <BedDouble size={14} />, label: 'Configuration', value: config },
    { icon: <Layers size={14} />, label: 'Floors', value: 'G + 2 Triplex' },
    { icon: <Car size={14} />, label: 'Abutting Road', value: `${villa.roadWidthFt} ft wide` },
  ];
  return (
    <section>
      <div className="grid grid-cols-2 gap-2">
        {facts.map((f) => (
          <div key={f.label} className="rounded-xl border border-white/[0.07] bg-navy-deep/40 px-3 py-2">
            <div className="flex items-center gap-1.5 text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-slate-warm">
              <span className="text-gold/80">{f.icon}</span>
              {f.label}
            </div>
            <div className="mt-0.5 text-[0.8rem] leading-snug text-ivory">{f.value}</div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2 rounded-xl border border-gold/25 bg-gold/[0.07] px-3 py-2 text-[0.72rem] text-gold-soft">
        <ArrowUpDown size={14} className="shrink-0 text-gold" />
        Space provision for a hydraulic lift · {villa.bhkConfig}
      </div>
    </section>
  );
}

function BuiltUpBreakdown({ villa }: { villa: VillaRecord }) {
  const fb = villa.floorBreakdown;
  const max = Math.max(fb.gf, fb.ff, fb.sf);
  const rows: { label: string; value: number }[] = [
    { label: 'Ground Floor', value: fb.gf },
    { label: 'First Floor', value: fb.ff },
    { label: 'Second Floor', value: fb.sf },
  ];
  return (
    <section className="rounded-xl border border-white/[0.07] bg-navy-deep/40 p-3.5">
      <div className="flex items-end justify-between">
        <span className="eyebrow">Built-up Area</span>
        <span className="font-display text-[1.6rem] font-semibold leading-none text-ivory tabular-nums">
          {fmtInt(villa.builtUpSft)} <span className="text-sm font-normal text-slate-warm">Sft.</span>
        </span>
      </div>
      <div className="mt-3 space-y-2">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="flex justify-between text-[0.7rem]">
              <span className="text-slate-warm">{r.label}</span>
              <span className="font-mono text-ivory tabular-nums">{fmtInt(r.value)} Sft.</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
              <div className="h-full rounded-full bg-gradient-to-r from-gold-deep to-gold-soft transition-[width] duration-500" style={{ width: `${(r.value / max) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
      {villa.isCorner && <div className="mt-2.5 text-[0.62rem] italic text-slate-warm">Indicative — mapped per master plan for this corner plot.</div>}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Walk inside (eye level)
// ---------------------------------------------------------------------------------------------

const WALK_SPOTS: { spot: VillaSpot; label: string }[] = [
  { spot: 'street', label: 'Front view' },
  { spot: 'g', label: 'Ground floor' },
  { spot: 'f1', label: 'First floor' },
  { spot: 'f2', label: 'Second floor' },
  { spot: 'terrace', label: 'Balcony' },
  { spot: 'roof', label: 'Terrace' },
];

function WalkInside({ villa }: { villa: VillaRecord }) {
  // the drawer would cover the view: close it (the walk bar's Details button reopens it)
  const go = (spot: VillaSpot) => {
    const st = useTourStore.getState();
    st.selectVilla(null);
    st.enterVilla(villa.villaNumber, spot);
  };
  return (
    <section className="rounded-xl border border-gold/25 bg-navy-deep/40 p-3.5">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="eyebrow">Walk Inside · Eye Level</span>
        <Footprints className="h-3.5 w-3.5 text-gold" />
      </div>
      <button
        type="button"
        onClick={() => go('g')}
        className="mb-2 flex w-full items-center justify-center gap-2 rounded-full bg-gold px-4 py-2 text-[0.75rem] font-semibold text-navy transition-colors hover:bg-gold-soft"
      >
        <DoorOpen className="h-4 w-4" /> Go inside Villa {villa.villaNumber}
      </button>
      <div className="grid grid-cols-3 gap-1.5">
        {WALK_SPOTS.filter((w) => w.spot !== 'g').map((w) => (
          <button
            key={w.spot}
            type="button"
            onClick={() => go(w.spot)}
            className="rounded-lg border border-white/10 bg-navy-deep/60 px-2 py-1.5 text-[0.68rem] font-medium text-ivory/85 transition-colors hover:border-gold/60 hover:text-gold"
          >
            {w.label}
          </button>
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Floor plans
// ---------------------------------------------------------------------------------------------

function parseArea(size: string): number {
  const m = /(\d+)'(?:-(\d+)")?\s*[×x]\s*(\d+)'(?:-(\d+)")?/.exec(size);
  if (!m) return 40;
  const a = Number(m[1]) + Number(m[2] ?? 0) / 12;
  const b = Number(m[3]) + Number(m[4] ?? 0) / 12;
  return Math.max(12, a * b);
}

function FloorPlans({ villa }: { villa: VillaRecord }) {
  const data = useData();
  const [floor, setFloor] = useState<FloorKey>('gf');
  const [hoverRoom, setHoverRoom] = useState<number | null>(null);
  const rooms: RoomSpec[] = data.floorplans.plans[String(villa.sizeClass)]?.[floor] ?? [];
  const image = findFloorplan(villa.typologyId, villa.sizeClass, floor);
  const area = villa.floorBreakdown[floor];
  const floorMeta = FLOORS.find((f) => f.key === floor)!;

  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <span className="eyebrow">Floor Plans</span>
        <div role="tablist" className="inline-flex rounded-full border border-white/10 bg-navy-deep/60 p-0.5">
          {FLOORS.map((f) => (
            <button
              key={f.key}
              role="tab"
              type="button"
              aria-selected={f.key === floor}
              title={f.long}
              onClick={() => {
                setFloor(f.key);
                setHoverRoom(null);
              }}
              className={cx(
                'rounded-full px-3 py-1 text-[0.7rem] font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60',
                f.key === floor ? 'bg-gold text-navy' : 'text-ivory/70 hover:text-ivory',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-navy-deep/40">
        <div className="flex items-center justify-between px-3 pt-2.5 text-[0.7rem]">
          <span className="text-ivory">{floorMeta.long}</span>
          <span className="font-mono text-gold-soft tabular-nums">{fmtInt(area)} Sft.</span>
        </div>
        {image ? (
          <div className="p-3">
            <img src={image} alt={`Villa ${villa.villaNumber} ${floorMeta.long} plan`} className="w-full rounded-lg bg-ivory object-contain" />
          </div>
        ) : (
          <div className="grid grid-cols-[132px_1fr] gap-3 p-3">
            <PlanSchematic rooms={rooms} hover={hoverRoom} onHover={setHoverRoom} floor={floor} />
            <ul className="min-w-0 space-y-0.5 self-start">
              {rooms.map((r, i) => (
                <li
                  key={`${r.name}-${i}`}
                  onMouseEnter={() => setHoverRoom(i)}
                  onMouseLeave={() => setHoverRoom(null)}
                  className={cx(
                    'flex items-baseline justify-between gap-2 rounded-md px-1.5 py-[3px] text-[0.66rem] transition-colors',
                    hoverRoom === i ? 'bg-gold/15 text-ivory' : 'text-ivory/85',
                  )}
                >
                  <span className="truncate">{r.name}</span>
                  <span className="shrink-0 font-mono text-[0.6rem] text-slate-warm">{r.size}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!image && (
          <div className="flex items-start gap-2 border-t border-white/[0.06] px-3 py-2 text-[0.6rem] leading-relaxed text-slate-warm">
            <ImageOff size={13} className="mt-0.5 shrink-0 text-gold/70" />
            <span>
              Indicative room schedule{villa.isCorner ? ' — mapped per master plan' : ''}. Drop the official plan at{' '}
              <code className="rounded bg-white/[0.06] px-1 text-gold-soft">/public/floorplans/{villa.typologyId}_{floor}.png</code> to display it here.
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

/** Slice-and-dice treemap of the room schedule — a stylised architectural schematic. */
function PlanSchematic({
  rooms,
  hover,
  onHover,
  floor,
}: {
  rooms: RoomSpec[];
  hover: number | null;
  onHover: (i: number | null) => void;
  floor: FloorKey;
}) {
  const W = 132;
  const H = 176;
  const cells = useMemo(() => {
    const items = rooms.map((r, i) => ({ i, name: r.name, a: parseArea(r.size) }));
    const sorted = [...items].sort((a, b) => b.a - a.a);
    const cols: { sum: number; items: typeof items }[] = [
      { sum: 0, items: [] },
      { sum: 0, items: [] },
    ];
    for (const it of sorted) {
      const c = cols[0].sum <= cols[1].sum ? cols[0] : cols[1];
      c.items.push(it);
      c.sum += it.a;
    }
    const total = cols[0].sum + cols[1].sum || 1;
    const out: { i: number; name: string; x: number; y: number; w: number; h: number }[] = [];
    let x = 0;
    for (const c of cols) {
      const w = (W * c.sum) / total;
      let y = 0;
      for (const it of c.items) {
        const h = (H * it.a) / (c.sum || 1);
        out.push({ i: it.i, name: it.name, x, y, w, h });
        y += h;
      }
      x += w;
    }
    return out;
  }, [rooms]);

  return (
    <svg viewBox={`-4 -4 ${W + 8} ${H + 22}`} className="h-auto w-full" aria-hidden="true">
      <rect x={-2} y={-2} width={W + 4} height={H + 4} fill="none" stroke="#C9A86A" strokeWidth={1.6} rx={1.5} />
      {cells.map((c) => {
        const on = hover === c.i;
        return (
          <g key={c.i} onMouseEnter={() => onHover(c.i)} onMouseLeave={() => onHover(null)} style={{ cursor: 'default' }}>
            <rect
              x={c.x + 0.8}
              y={c.y + 0.8}
              width={Math.max(0, c.w - 1.6)}
              height={Math.max(0, c.h - 1.6)}
              fill={on ? 'rgba(201,168,106,0.32)' : /terrace|verandah|sit-out|garden/i.test(c.name) ? 'rgba(111,163,91,0.16)' : /parking/i.test(c.name) ? 'rgba(148,163,184,0.14)' : 'rgba(248,246,242,0.05)'}
              stroke={on ? '#E3CB98' : 'rgba(201,168,106,0.45)'}
              strokeWidth={on ? 1 : 0.6}
            />
            {c.h > 11 && c.w > 26 && (
              <text
                x={c.x + c.w / 2}
                y={c.y + c.h / 2 + 2.2}
                textAnchor="middle"
                fontSize={5.6}
                fill={on ? '#F8F6F2' : 'rgba(248,246,242,0.62)'}
                style={{ fontFamily: 'Inter Variable, Inter, sans-serif' }}
              >
                {c.name.replace(/\s*\(.*\)/, '').slice(0, Math.floor(c.w / 3.3))}
              </text>
            )}
          </g>
        );
      })}
      <text x={W / 2} y={H + 14} textAnchor="middle" fontSize={6.5} letterSpacing={1.6} fill="#C9A86A" style={{ fontFamily: 'Inter Variable, Inter, sans-serif' }}>
        {floor === 'gf' ? 'ROAD ▾' : floor === 'ff' ? 'FIRST FLOOR' : 'SECOND FLOOR'}
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------------------------------------
// Site-visit enquiry (local mock — saved to localStorage only, no network)
// ---------------------------------------------------------------------------------------------

interface EnquiryFields {
  name: string;
  phone: string;
  email: string;
  date: string;
  message: string;
  consent: boolean;
}
type EnquiryErrors = Partial<Record<keyof EnquiryFields, string>>;

const STORAGE_KEY = 'serenity-enquiries';

function todayIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function validate(f: EnquiryFields): EnquiryErrors {
  const e: EnquiryErrors = {};
  if (f.name.trim().length < 2) e.name = 'Please enter your full name.';
  const digits = f.phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 13 || !/^[+\d\s()-]+$/.test(f.phone.trim())) e.phone = 'Enter a valid 10-digit mobile number.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) e.email = 'Enter a valid email address.';
  if (!f.date) e.date = 'Choose a preferred visit date.';
  else if (f.date < todayIso()) e.date = 'Visit date cannot be in the past.';
  if (f.message.length > 500) e.message = 'Please keep the message under 500 characters.';
  if (!f.consent) e.consent = 'Please confirm consent to be contacted.';
  return e;
}

function EnquiryForm({ villa }: { villa: VillaRecord }) {
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<EnquiryFields>({ name: '', phone: '', email: '', date: '', message: '', consent: false });
  const [errors, setErrors] = useState<EnquiryErrors>({});
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [storageError, setStorageError] = useState(false);

  // reset when switching villas
  useEffect(() => {
    setOpen(false);
    setErrors({});
    setSubmitted(null);
    setStorageError(false);
    setFields((f) => ({ ...f, message: '' }));
  }, [villa.villaNumber]);

  const set = <K extends keyof EnquiryFields>(k: K, v: EnquiryFields[K]) => {
    setFields((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    const e = validate(fields);
    setErrors(e);
    if (Object.keys(e).length) return;
    const ref = `SV-${villa.villaNumber}-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    try {
      const prev: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
      const list = Array.isArray(prev) ? prev : [];
      list.push({
        ref,
        villaNumber: villa.villaNumber,
        typologyId: villa.typologyId,
        name: fields.name.trim(),
        phone: fields.phone.trim(),
        email: fields.email.trim(),
        preferredDate: fields.date,
        message: fields.message.trim(),
        createdAt: new Date().toISOString(),
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
    setSubmitted(ref);
  };

  if (submitted) {
    return (
      <section className="hud-anim-rise rounded-xl border border-status-available/40 bg-status-available/10 p-4 text-center">
        <CircleCheck size={28} className="mx-auto text-status-available" />
        <div className="mt-2 font-display text-xl text-ivory">Site visit requested</div>
        <p className="mt-1 text-[0.72rem] leading-relaxed text-ivory/80">
          Thank you, {fields.name.trim().split(' ')[0]}. Your private visit to Villa #{villa.villaNumber} on{' '}
          {new Date(fields.date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} has been noted.
        </p>
        <div className="mt-2 font-mono text-[0.68rem] text-gold-soft">Ref. {submitted}</div>
        <p className="mt-2 text-[0.6rem] text-slate-warm">
          {storageError ? 'Local storage is unavailable — the request was not saved.' : 'Demo only — saved on this device; nothing was sent over the network.'}
        </p>
        <button
          type="button"
          onClick={() => {
            setSubmitted(null);
            setOpen(false);
          }}
          className="mt-3 rounded-full border border-gold/40 px-4 py-1.5 text-[0.7rem] text-gold-soft hover:bg-gold/10"
        >
          Done
        </button>
      </section>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-gold-deep via-gold to-gold-soft py-3 text-[0.8rem] font-semibold tracking-[0.06em] text-navy shadow-[0_10px_30px_-12px_rgba(201,168,106,0.9)] transition-transform duration-200 hover:scale-[1.01] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ivory/70"
      >
        <CalendarDays size={16} /> Book Private Site Visit
      </button>
    );
  }

  return (
    <section className="hud-anim-rise rounded-xl border border-gold/25 bg-navy-deep/50 p-3.5">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <span className="eyebrow">Book Private Site Visit</span>
          <div className="text-[0.66rem] text-slate-warm">Villa #{villa.villaNumber} · Glentree Serenity, Nadergul</div>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Cancel enquiry" className="rounded-full p-1.5 text-slate-warm hover:bg-white/10 hover:text-ivory">
          <X size={14} />
        </button>
      </div>
      <form noValidate onSubmit={onSubmit} className="space-y-2.5">
        <Field icon={<User size={13} />} error={errors.name}>
          <input className="hud-input !pl-8" placeholder="Full name" autoComplete="name" value={fields.name} aria-invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field icon={<Phone size={13} />} error={errors.phone}>
            <input className="hud-input !pl-8" placeholder="Mobile" inputMode="tel" autoComplete="tel" value={fields.phone} aria-invalid={!!errors.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
          <Field icon={<CalendarDays size={13} />} error={errors.date}>
            <input type="date" className="hud-input !pl-8" min={todayIso()} value={fields.date} aria-invalid={!!errors.date} aria-label="Preferred date" onChange={(e) => set('date', e.target.value)} />
          </Field>
        </div>
        <Field icon={<Mail size={13} />} error={errors.email}>
          <input className="hud-input !pl-8" placeholder="Email" inputMode="email" autoComplete="email" value={fields.email} aria-invalid={!!errors.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field error={errors.message}>
          <textarea
            className="hud-input min-h-[64px] resize-none"
            placeholder={`Message (optional) — e.g. preferred time, questions about Villa #${villa.villaNumber}`}
            value={fields.message}
            aria-invalid={!!errors.message}
            onChange={(e) => set('message', e.target.value)}
          />
        </Field>
        <label className="flex cursor-pointer items-start gap-2 text-[0.64rem] leading-relaxed text-ivory/80">
          <input type="checkbox" checked={fields.consent} onChange={(e) => set('consent', e.target.checked)} className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#C9A86A]" />
          I agree to be contacted by Glentree Homes regarding this enquiry.
        </label>
        {errors.consent && <div className="text-[0.62rem] text-red-300">{errors.consent}</div>}
        <button
          type="submit"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gold py-2.5 text-[0.76rem] font-semibold text-navy transition-colors hover:bg-gold-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ivory/70"
        >
          <Send size={14} /> Request Visit
        </button>
        <p className="text-center text-[0.58rem] text-slate-warm">Local demo — stored on this device only.</p>
      </form>
    </section>
  );
}

function Field({ icon, error, children }: { icon?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div>
      <div className="relative">
        {icon && <span className="pointer-events-none absolute left-2.5 top-[11px] text-gold/70">{icon}</span>}
        {children}
      </div>
      {error && <div className="mt-1 text-[0.62rem] text-red-300">{error}</div>}
    </div>
  );
}
