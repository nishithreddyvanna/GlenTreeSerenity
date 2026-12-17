import { useMemo, type ReactNode } from 'react';
import { Activity, Gauge, Lamp, Moon, Monitor, Orbit, RotateCcw, Settings2, Sparkles, Sun, SunDim, Sunrise, Sunset, Wand2 } from 'lucide-react';
import { useTourStore } from '../store/useTourStore';
import { QUALITY_LABELS, QUALITY_PRESETS, SUN_PRESETS, formatHour } from '../lib/quality';
import { getSunState } from '../lib/sun';
import type { GraphicsSettings, QualityPreset } from '../types/serenity';
import { Modal } from './ui/Modal';
import { Segmented, SectionLabel, Toggle, cx } from './ui/controls';

const PRESET_ORDER: QualityPreset[] = ['low', 'medium', 'high', 'ultra'];
const SUN_ICONS: Record<string, ReactNode> = {
  morning: <Sunrise size={14} />,
  noon: <Sun size={14} />,
  golden: <SunDim size={14} />,
  dusk: <Sunset size={14} />,
};

function divergesFromPreset(g: GraphicsSettings): boolean {
  const preset = QUALITY_PRESETS[g.qualityPreset];
  return (Object.keys(preset) as (keyof typeof preset)[]).some((k) => preset[k] !== g[k]);
}

/** Graphics quality, sun & lighting study and scene controls. */
export function SettingsModal() {
  const open = useTourStore((s) => s.activeModal === 'settings');
  const closeModal = useTourStore((s) => s.closeModal);
  const g = useTourStore((s) => s.graphics);
  const setGraphics = useTourStore((s) => s.setGraphics);
  const applyQualityPreset = useTourStore((s) => s.applyQualityPreset);

  const custom = divergesFromPreset(g);
  const sun = useMemo(() => getSunState(g.sunHour), [g.sunHour]);
  const dusk = g.sunHour >= 18;
  const pct = ((g.sunHour - 6) / 14) * 100;

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Scene & Graphics Settings"
      eyebrow="Settings"
      icon={<Settings2 size={18} />}
      widthClass="max-w-2xl"
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-[0.62rem] text-slate-warm">High is tuned for a locked 60 FPS on modern laptops. Use Low / Medium on integrated GPUs.</span>
          <button
            type="button"
            onClick={() => {
              applyQualityPreset('high');
              setGraphics({ autoRotate: false });
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-gold/40 px-3 py-1.5 text-[0.7rem] text-gold-soft transition-colors hover:bg-gold/10"
          >
            <RotateCcw size={12} /> Reset to High
          </button>
        </div>
      }
    >
      {/* Quality presets */}
      <section>
        <SectionLabel
          right={
            custom ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-[0.12em] text-gold-soft">
                <Wand2 size={11} /> Custom
              </span>
            ) : null
          }
        >
          Quality Preset
        </SectionLabel>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PRESET_ORDER.map((q) => {
            const on = g.qualityPreset === q && !custom;
            const base = g.qualityPreset === q && custom;
            return (
              <button
                key={q}
                type="button"
                onClick={() => applyQualityPreset(q)}
                aria-pressed={on}
                className={cx(
                  'rounded-xl border px-3 py-2.5 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60',
                  on ? 'border-gold bg-gold/15 shadow-[inset_0_0_0_1px_rgba(201,168,106,0.35)]' : base ? 'border-gold/40 border-dashed bg-white/[0.03]' : 'border-white/10 bg-white/[0.02] hover:border-gold/40',
                )}
              >
                <div className="flex items-center justify-between">
                  <span className={cx('text-[0.85rem] font-semibold', on ? 'text-gold-soft' : 'text-ivory')}>{QUALITY_LABELS[q].label}</span>
                  {q === 'high' && <span className="text-[0.55rem] uppercase tracking-wider text-slate-warm">Default</span>}
                </div>
                <div className="mt-0.5 text-[0.6rem] leading-snug text-slate-warm">{QUALITY_LABELS[q].hint}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Sun study */}
      <section className="mt-6">
        <SectionLabel
          right={
            <span
              className={cx(
                'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-[0.12em] transition-colors',
                dusk ? 'border-gold/50 bg-gold/15 text-gold-soft' : 'border-white/10 text-slate-warm',
              )}
            >
              <Lamp size={11} className={dusk ? 'hud-pulse text-gold' : ''} />
              Dusk lighting {dusk ? 'on' : 'off'}
            </span>
          }
        >
          Sun &amp; Lighting Study
        </SectionLabel>
        <div className="rounded-xl border border-white/[0.07] bg-navy-deep/40 p-4">
          <div className="flex items-end justify-between">
            <div className="font-display text-[2.4rem] font-medium leading-none text-ivory tabular-nums">{formatHour(g.sunHour)}</div>
            <div className="text-right text-[0.66rem] text-slate-warm">
              <div>
                Sun elevation <span className="font-mono text-ivory">{Math.round(sun.elevationDeg)}°</span>
              </div>
              <div>{sun.elevationDeg > 0 ? 'Sun above horizon' : 'Twilight · architectural lights'}</div>
            </div>
          </div>
          <div className="relative mt-4">
            <div
              className="pointer-events-none absolute -top-1 h-3 w-full rounded-full opacity-60"
              style={{
                background: 'linear-gradient(90deg, #f4b36b 0%, #cfe3ff 25%, #e9f2ff 45%, #cfe3ff 62%, #ffb067 80%, #3b4a7a 100%)',
                filter: 'blur(6px)',
              }}
            />
            <input
              type="range"
              className="gold-range relative w-full"
              min={6}
              max={20}
              step={0.05}
              value={g.sunHour}
              aria-label="Time of day"
              onChange={(e) => setGraphics({ sunHour: Number(e.target.value) })}
              style={{ background: `linear-gradient(90deg, #C9A86A ${pct}%, rgba(148,163,184,0.25) ${pct}%)` }}
            />
            <div className="mt-1.5 flex justify-between font-mono text-[0.58rem] text-slate-warm">
              <span>6 AM</span>
              <span>10 AM</span>
              <span>2 PM</span>
              <span className="text-gold/80">6 PM</span>
              <span>8 PM</span>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {SUN_PRESETS.map((p) => {
              const on = Math.abs(g.sunHour - p.hour) < 0.03;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setGraphics({ sunHour: p.hour })}
                  className={cx(
                    'flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[0.7rem] font-medium transition-colors',
                    on ? 'border-gold bg-gold/15 text-gold-soft' : 'border-white/10 text-ivory/80 hover:border-gold/40',
                  )}
                >
                  <span className="text-gold">{SUN_ICONS[p.id] ?? <Moon size={14} />}</span>
                  {p.label}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[0.62rem] leading-relaxed text-slate-warm">
            From 6:00 PM the waterfall signage, clubhouse facades, villa balconies and streetlamps switch to architectural dusk lighting.
          </p>
        </div>
      </section>

      {/* Controls */}
      <section className="mt-6">
        <SectionLabel>Rendering Controls</SectionLabel>
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Toggle checked={g.shadowsEnabled} onChange={(v) => setGraphics({ shadowsEnabled: v })} label="Dynamic Shadows" hint={`Soft sun shadows · ${g.shadowMapSize}px`} icon={<SunDim size={15} />} />
          <Toggle checked={g.postProcessing} onChange={(v) => setGraphics({ postProcessing: v })} label="Post-Processing" hint="Tone mapping & effects" icon={<Sparkles size={15} />} />
          <Toggle checked={g.bloomEnabled} disabled={!g.postProcessing} onChange={(v) => setGraphics({ bloomEnabled: v })} label="Bloom" hint="Glow on lights, signage & water" icon={<Lamp size={15} />} />
          <Toggle checked={g.smaaEnabled} disabled={!g.postProcessing} onChange={(v) => setGraphics({ smaaEnabled: v })} label="SMAA Anti-aliasing" hint="Crisp edges & road markings" icon={<Monitor size={15} />} />
          <Toggle checked={g.autoRotate} onChange={(v) => setGraphics({ autoRotate: v })} label="Auto-Rotate Turntable" hint="Slow cinematic orbit" icon={<Orbit size={15} />} />
          <Toggle checked={g.showFps} onChange={(v) => setGraphics({ showFps: v })} label="Performance Monitor" hint="FPS · draw calls · triangles" icon={<Activity size={15} />} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 rounded-xl px-3 py-2.5">
          <span className="flex items-center gap-2.5">
            <span className="text-gold/90">
              <Gauge size={15} />
            </span>
            <span>
              <span className="block text-[0.8rem] text-ivory">Resolution (DPR cap)</span>
              <span className="block text-[0.68rem] text-slate-warm">Higher = sharper, heavier on the GPU</span>
            </span>
          </span>
          <Segmented<number>
            size="sm"
            value={g.dprMax}
            onChange={(v) => setGraphics({ dprMax: v })}
            options={[
              { value: 1, label: '1×' },
              { value: 1.5, label: '1.5×' },
              { value: 2, label: '2×' },
            ]}
          />
        </div>
      </section>
    </Modal>
  );
}
