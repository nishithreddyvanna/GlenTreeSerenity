import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Building, DoorOpen, Dumbbell, Footprints, Home, Map, Trees, Trophy, View } from 'lucide-react';
import { useTourStore } from '../store/useTourStore';
import { useData } from '../lib/data';
import { visitSpot } from '../lib/visits';
import { useHudInsets } from './ui/layout';
import { cx } from './ui/controls';

const PRESET_ICONS: Record<string, ReactNode> = {
  aerial: <Map size={15} />,
  entrance: <DoorOpen size={15} />,
  'club-serene': <Building size={15} />,
  'veranda-pavilion': <Dumbbell size={15} />,
  sahavas: <Trees size={15} />,
  'veer-garden': <Trophy size={15} />,
  'avenue-300': <Home size={15} />,
};

/** Compact dock label: "Sahavas (Social Park)" → "Sahavas", "Club Serene & Pool" → "Club Serene". */
function shortName(name: string): string {
  return name.replace(/\s*\(.*?\)\s*/g, '').replace(/\s*&\s*Pool$/i, '').trim();
}

/** Bottom dock: the 7 cinematic camera presets + eye-level visits to the key places (in the 3D model). */
export function CameraDock() {
  const { cameraPresets, panoramas, clubhouses, villas } = useData();
  const activePresetId = useTourStore((s) => s.activePresetId);
  const flyToPreset = useTourStore((s) => s.flyToPreset);
  const { left, right } = useHudInsets();
  const [panoOpen, setPanoOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!panoOpen) return;
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setPanoOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPanoOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [panoOpen]);

  return (
    <div
      className="pointer-events-none fixed bottom-5 z-30 flex justify-center transition-[left,right] duration-300 ease-out"
      style={{ left, right }}
    >
      <div ref={popRef} className="pointer-events-auto relative max-w-full">
        {panoOpen && (
          <div className="glass hud-anim-rise absolute bottom-[calc(100%+10px)] right-0 w-72 rounded-2xl p-2">
            <div className="eyebrow px-2 pb-1.5 pt-1">Eye-Level Visits · in 3D</div>
            {panoramas.map((p) => {
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    visitSpot(p, clubhouses, villas);
                    setPanoOpen(false);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gold/35 bg-gold/10 text-gold">
                    <Footprints size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.8rem] text-ivory">{p.name}</span>
                    <span className="block truncate text-[0.66rem] text-slate-warm">{p.subtitle}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="glass flex items-center gap-1 rounded-2xl p-1.5">
          <div className="hud-noscrollbar flex min-w-0 items-center gap-1 overflow-x-auto">
            {cameraPresets.map((p) => {
              const active = p.id === activePresetId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => flyToPreset(p.id)}
                  title={p.description ? `${p.name} — ${p.description}` : p.name}
                  aria-pressed={active}
                  className={cx(
                    'group flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-left transition-all duration-200',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60',
                    active ? 'bg-gold text-navy shadow-[0_6px_20px_-8px_rgba(201,168,106,0.8)]' : 'text-ivory/80 hover:bg-white/[0.07] hover:text-ivory',
                  )}
                >
                  <span className={active ? 'text-navy' : 'text-gold'}>{PRESET_ICONS[p.id] ?? <View size={15} />}</span>
                  <span className="whitespace-nowrap text-[0.74rem] font-medium">{shortName(p.name)}</span>
                </button>
              );
            })}
          </div>
          <span className="mx-1 h-7 w-px shrink-0 bg-white/10" />
          <button
            type="button"
            onClick={() => setPanoOpen((o) => !o)}
            aria-expanded={panoOpen}
            title="Stand at a place at eye level, in the 3D model"
            className={cx(
              'flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[0.74rem] font-semibold transition-colors duration-200',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60',
              panoOpen ? 'bg-gold/20 text-gold-soft' : 'text-gold hover:bg-gold/10',
            )}
          >
            <Footprints size={15} />
            Eye level
          </button>
        </div>
      </div>
    </div>
  );
}
