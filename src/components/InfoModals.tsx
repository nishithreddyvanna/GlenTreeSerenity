import { useMemo, type ReactNode } from 'react';
import {
  ArrowUpDown,
  Award,
  Bike,
  Briefcase,
  Building,
  CookingPot,
  DoorOpen,
  FileText,
  GraduationCap,
  HeartPulse,
  Hotel,
  Info,
  Landmark,
  LayoutGrid,
  Mail,
  MapPin,
  Paintbrush,
  Phone,
  Plane,
  Route,
  ShieldCheck,
  ShowerHead,
  Ticket,
  Trees,
  Wifi,
  Zap,
  Home,
  Sparkles,
  Globe,
} from 'lucide-react';
import { useTourStore } from '../store/useTourStore';
import { useData } from '../lib/data';
import type { ConnectivityCategory, ConnectivityItem } from '../types/serenity';
import { Modal } from './ui/Modal';
import { PineGlyph } from './ui/BrandMark';

/** Connectivity, Specifications and About modals + the always-visible approvals footer line. */
export function InfoModals() {
  const activeModal = useTourStore((s) => s.activeModal);
  const closeModal = useTourStore((s) => s.closeModal);
  return (
    <>
      <ApprovalsFooter />
      <ConnectivityModal open={activeModal === 'connectivity'} onClose={closeModal} />
      <SpecificationsModal open={activeModal === 'specifications'} onClose={closeModal} />
      <AboutModal open={activeModal === 'about'} onClose={closeModal} />
    </>
  );
}

function ApprovalsFooter() {
  return (
    <div className="pointer-events-none fixed bottom-1 right-3 z-30 hidden text-right text-[0.6rem] tracking-[0.04em] text-slate-warm/80 [text-shadow:0_1px_4px_rgba(3,8,24,0.9)] md:block">
      TS RERA No. P02400010707 · HMDA Permit No. 012013/LO/HMDA/3194/SMD/2024 · Architecture by VAC Architects
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Connectivity
// ---------------------------------------------------------------------------------------------

const CATEGORY_META: Record<ConnectivityCategory, { icon: ReactNode; short: string }> = {
  'Major Connectivity': { icon: <Plane size={16} />, short: 'Airport & City' },
  'Employment & Growth Hubs': { icon: <Briefcase size={16} />, short: 'IT & Growth Hubs' },
  'Educational Institutions': { icon: <GraduationCap size={16} />, short: 'Schools & Colleges' },
  'Hospitals & Healthcare': { icon: <HeartPulse size={16} />, short: 'Healthcare' },
  'Entertainment & Lifestyle': { icon: <Ticket size={16} />, short: 'Entertainment' },
  'Hotels & Hospitality': { icon: <Hotel size={16} />, short: 'Hospitality' },
};

function ConnectivityModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { connectivity } = useData();
  const groups = useMemo(() => {
    const map = new Map<ConnectivityCategory, ConnectivityItem[]>();
    for (const c of connectivity) {
      const arr = map.get(c.category) ?? [];
      arr.push(c);
      map.set(c.category, arr);
    }
    for (const arr of map.values()) arr.sort((a, b) => a.driveMins - b.driveMins || a.name.localeCompare(b.name));
    return [...map.entries()];
  }, [connectivity]);
  const maxMins = Math.max(...connectivity.map((c) => c.driveMins), 1);
  const airport = connectivity.find((c) => /Airport/i.test(c.name) && c.category === 'Major Connectivity');
  const it = connectivity.find((c) => /Adibatla IT/i.test(c.name));
  const school = connectivity.find((c) => /DPS/i.test(c.name));

  return (
    <Modal open={open} onClose={onClose} title="Where Connectivity Meets Serene Living" eyebrow="Connectivity · Nadergul" icon={<Route size={18} />} widthClass="max-w-4xl"
      footer={<p className="text-[0.62rem] text-slate-warm">Drive times as per the Glentree Serenity brochure. Map based on HMDA Master Plan 2031 and Future City announcements by the Government. Not to scale.</p>}
    >
      <div className="grid gap-2.5 sm:grid-cols-3">
        {[
          { label: 'Rajiv Gandhi Intl. Airport', mins: airport?.driveMins, icon: <Plane size={15} /> },
          { label: 'Adibatla IT Hub', mins: it?.driveMins, icon: <Briefcase size={15} /> },
          { label: 'DPS Nadergul', mins: school?.driveMins, icon: <GraduationCap size={15} /> },
        ].map((h) => (
          <div key={h.label} className="rounded-xl border border-gold/25 bg-gold/[0.07] px-4 py-3">
            <div className="flex items-center gap-1.5 text-[0.66rem] uppercase tracking-[0.14em] text-gold">
              {h.icon} {h.label}
            </div>
            <div className="mt-1 font-display text-3xl font-medium text-ivory tabular-nums">
              {h.mins ?? '—'} <span className="text-base text-slate-warm">mins</span>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <RoadCallout width="150 ft" text="Proposed road to ORR, Srisailam Road & the Airport — the project's main frontage." />
        <RoadCallout width="120 ft" text="Proposed HMDA road to Srisailam Road & Hayathnagar along the north-west." />
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2">
        {groups.map(([cat, items]) => (
          <section key={cat} className="rounded-xl border border-white/[0.07] bg-navy-deep/40 p-4">
            <div className="mb-3 flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-gold/30 bg-gold/10 text-gold">{CATEGORY_META[cat].icon}</span>
              <div>
                <div className="text-[0.8rem] font-semibold text-ivory">{cat}</div>
                <div className="text-[0.62rem] text-slate-warm">{CATEGORY_META[cat].short}</div>
              </div>
            </div>
            <ul className="space-y-2">
              {items.map((c) => (
                <li key={c.name}>
                  <div className="flex items-baseline justify-between gap-3 text-[0.74rem]">
                    <span className="text-ivory/90">{c.name}</span>
                    <span className="shrink-0 font-mono text-gold-soft tabular-nums">{c.driveMins} mins</span>
                  </div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                    <div className="h-full rounded-full bg-gradient-to-r from-gold to-gold-deep/70" style={{ width: `${(c.driveMins / maxMins) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}

function RoadCallout({ width, text }: { width: string; text: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-navy-deep/40 px-3 py-2.5">
      <span className="shrink-0 rounded-md bg-ivory/90 px-2 py-1 font-mono text-[0.68rem] font-bold text-navy">{width}</span>
      <span className="text-[0.7rem] leading-snug text-ivory/80">{text}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Specifications
// ---------------------------------------------------------------------------------------------

const SECTION_ICONS: Record<string, ReactNode> = {
  structure: <Building size={15} />,
  'doors-windows': <DoorOpen size={15} />,
  painting: <Paintbrush size={15} />,
  flooring: <LayoutGrid size={15} />,
  bathrooms: <ShowerHead size={15} />,
  kitchen: <CookingPot size={15} />,
  electrical: <Zap size={15} />,
  communication: <Wifi size={15} />,
  utilities: <ShieldCheck size={15} />,
  lift: <ArrowUpDown size={15} />,
};

function SpecificationsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { specifications } = useData();
  const p = specifications.project;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Project Specifications"
      eyebrow="Glentree Serenity · G+2 Triplex Villas"
      icon={<FileText size={18} />}
      widthClass="max-w-5xl"
      footer={<ApprovalLine />}
    >
      <div className="mb-4 flex flex-wrap gap-2">
        <Badge icon={<Award size={14} />}>{p.certification}</Badge>
        <Badge icon={<Landmark size={14} />}>Architecture by {p.architect}</Badge>
        <Badge icon={<ArrowUpDown size={14} />}>Hydraulic lift provision in every villa</Badge>
      </div>
      <div className="columns-1 gap-3 md:columns-2 [&>section]:mb-3 [&>section]:break-inside-avoid">
        {specifications.sections.map((s) => (
          <section key={s.id} className="rounded-xl border border-white/[0.07] bg-navy-deep/40 p-4">
            <h3 className="mb-2.5 flex items-center gap-2 font-display text-[1.2rem] text-ivory">
              <span className="text-gold">{SECTION_ICONS[s.id] ?? <Sparkles size={15} />}</span>
              {s.title}
            </h3>
            <ul className="space-y-2">
              {s.items.map((it, i) => (
                <li key={i} className="flex gap-2 text-[0.74rem] leading-relaxed text-ivory/85">
                  <span className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-gold/80" />
                  <span>
                    {it.label && <span className="font-semibold text-gold-soft">{it.label}: </span>}
                    {it.text}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}

function Badge({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/35 bg-gold/10 px-3 py-1 text-[0.7rem] font-medium text-gold-soft">
      <span className="text-gold">{icon}</span>
      {children}
    </span>
  );
}

function ApprovalLine() {
  const { specifications } = useData();
  const p = specifications.project;
  return (
    <p className="text-[0.62rem] text-slate-warm">
      TS RERA No. {p.reraNo} · HMDA Permit No. {p.hmdaPermitNo} · Architecture by {p.architect} · {p.certification}
    </p>
  );
}

// ---------------------------------------------------------------------------------------------
// About / project info
// ---------------------------------------------------------------------------------------------

function AboutModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { specifications } = useData();
  const p = specifications.project;
  const stats: { value: string; label: string; icon: ReactNode }[] = [
    { value: `${p.acres}`, label: 'Acres', icon: <MapPin size={14} /> },
    { value: `${p.villas}`, label: 'G+2 Triplex Villas', icon: <Home size={14} /> },
    { value: p.greenSpacesSqFt, label: 'Sq. Ft. Green Spaces', icon: <Trees size={14} /> },
    { value: `${p.parks}`, label: 'Themed Parks', icon: <Sparkles size={14} /> },
    { value: p.clubhouseSqFt, label: 'Sq. Ft. · 2 Clubhouses', icon: <Building size={14} /> },
    { value: p.amenities, label: 'Curated Amenities', icon: <Award size={14} /> },
    { value: '150 ft', label: 'Wide Road Frontage', icon: <Route size={14} /> },
    { value: '1', label: 'Dedicated Cycling Track', icon: <Bike size={14} /> },
  ];
  return (
    <Modal open={open} onClose={onClose} title={p.project.replace('GLENTREE ', 'Glentree ').replace('SERENITY', 'Serenity')} eyebrow={`${p.developer} · ${p.tagline}`} icon={<Info size={18} />} widthClass="max-w-4xl">
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-gold/20 bg-gradient-to-b from-gold/[0.08] to-transparent px-6 py-6 text-center sm:flex-row sm:text-left">
        <PineGlyph className="h-14 w-12 shrink-0 text-gold" strokeWidth={1.3} />
        <div>
          <div className="font-display text-2xl text-ivory">{p.subtitle}</div>
          <p className="mt-1 text-[0.76rem] leading-relaxed text-slate-warm">
            A community designed for better living — 184 premium triplex villas across 18 acres, five themed landscapes and two grand clubhouses, set on a
            150 ft wide road in the emerging growth corridor of Nadergul.
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-white/[0.07] bg-navy-deep/40 px-3 py-3">
            <div className="flex items-center gap-1.5 text-gold">{s.icon}</div>
            <div className="mt-1 font-display text-[1.7rem] font-medium leading-none text-ivory">{s.value}</div>
            <div className="mt-1 text-[0.62rem] uppercase tracking-[0.12em] text-slate-warm">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <section className="rounded-xl border border-white/[0.07] bg-navy-deep/40 p-4">
          <div className="eyebrow mb-2">Highlights</div>
          <ul className="space-y-1.5">
            {specifications.highlights.map((h) => (
              <li key={h} className="flex gap-2 text-[0.74rem] leading-relaxed text-ivory/85">
                <span className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-gold/80" />
                {h}
              </li>
            ))}
          </ul>
        </section>
        <div className="space-y-3">
          <section className="rounded-xl border border-gold/25 bg-gold/[0.06] p-4">
            <div className="eyebrow mb-2">Approvals</div>
            <InfoRow label="TS RERA No." value={p.reraNo} mono />
            <InfoRow label="HMDA Permit No." value={p.hmdaPermitNo} mono />
            <InfoRow label="Certification" value={p.certification} />
            <InfoRow label="Architecture" value={p.architect} />
            <InfoRow label="RERA Website" value={p.reraWebsite} mono icon={<Globe size={12} />} />
          </section>
          <section className="rounded-xl border border-white/[0.07] bg-navy-deep/40 p-4">
            <div className="eyebrow mb-2">Developer</div>
            <InfoRow label="Developer" value={`${p.developer} — ${p.tagline}`} />
            <InfoRow label="Entity" value={p.llp} />
            <InfoRow label="Sales" value={p.email} icon={<Mail size={12} />} />
            <InfoRow label="Phone" value={p.phone} mono icon={<Phone size={12} />} />
          </section>
        </div>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <section className="rounded-xl border border-white/[0.07] bg-navy-deep/40 p-4">
          <div className="eyebrow mb-1.5">Site Address</div>
          <p className="text-[0.74rem] leading-relaxed text-ivory/85">{p.siteAddress}</p>
        </section>
        <section className="rounded-xl border border-white/[0.07] bg-navy-deep/40 p-4">
          <div className="eyebrow mb-1.5">Corporate Address</div>
          <p className="text-[0.74rem] leading-relaxed text-ivory/85">{p.corporateAddress}</p>
        </section>
      </div>
    </Modal>
  );
}

function InfoRow({ label, value, mono = false, icon }: { label: string; value: string; mono?: boolean; icon?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-white/[0.05] py-1.5 text-[0.72rem] last:border-0">
      <span className="flex shrink-0 items-center gap-1.5 text-slate-warm">
        {icon && <span className="text-gold/70">{icon}</span>}
        {label}
      </span>
      <span className={`select-text text-right text-ivory ${mono ? 'font-mono text-[0.68rem]' : ''}`}>{value}</span>
    </div>
  );
}
