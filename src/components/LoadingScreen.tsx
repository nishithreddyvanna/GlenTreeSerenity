import { useEffect, useRef, useState } from 'react';
import { useProgress } from '@react-three/drei';
import { RotateCcw, AlertTriangle } from 'lucide-react';
import { useTourStore } from '../store/useTourStore';
import { PineGlyph } from './ui/BrandMark';
import './ui/hud.css';

const W_DATA = 0.35;
const W_LOADERS = 0.2;
const W_SCENE = 0.45;

/**
 * Branded boot screen. Progress = data JSON (35%) + three.js loaders via drei useProgress (20%)
 * + scene readiness (45%: first frames rendered / shaders compiled). Fades out once data is
 * loaded AND the scene reports ready, then unmounts.
 */
export function LoadingScreen() {
  const loadProgress = useTourStore((s) => s.loadProgress);
  const hasData = useTourStore((s) => s.data != null);
  const sceneReady = useTourStore((s) => s.sceneReady);
  const { active, progress: loaderPct, item } = useProgress();

  const [display, setDisplay] = useState(0);
  const [phase, setPhase] = useState<'loading' | 'fading' | 'done'>('loading');
  const sceneCreep = useRef(0);
  const target = useRef(0);

  const dataFrac = loadProgress.total > 0 ? loadProgress.loaded / loadProgress.total : 0;
  const loaderFrac = active ? loaderPct / 100 : hasData ? 1 : 0;
  const complete = hasData && sceneReady && !active;

  // Animate the displayed value smoothly toward the real target; the scene portion creeps
  // toward 90% of its weight while shaders compile and only completes when the scene is ready.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;
      if (hasData && !sceneReady) sceneCreep.current = Math.min(0.9, sceneCreep.current + dt * 0.45);
      const sceneFrac = sceneReady ? 1 : sceneCreep.current;
      target.current = W_DATA * dataFrac + W_LOADERS * loaderFrac + W_SCENE * sceneFrac;
      setDisplay((d) => {
        const next = d + (target.current - d) * Math.min(1, dt * 6);
        return Math.abs(next - d) < 0.0005 ? target.current : next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dataFrac, loaderFrac, hasData, sceneReady]);

  useEffect(() => {
    if (!complete || phase !== 'loading') return;
    const t1 = window.setTimeout(() => setPhase('fading'), 350);
    return () => window.clearTimeout(t1);
  }, [complete, phase]);

  useEffect(() => {
    if (phase !== 'fading') return;
    const t2 = window.setTimeout(() => setPhase('done'), 900);
    return () => window.clearTimeout(t2);
  }, [phase]);

  if (phase === 'done') return null;

  const pct = Math.round(Math.min(1, display) * 100);
  const error = loadProgress.error;
  const status = error
    ? 'Unable to load community data'
    : !hasData
      ? `Loading master plan data · ${loadProgress.loaded}/${loadProgress.total}`
      : active
        ? `Loading assets${item ? ` · ${item.split('/').pop()}` : ''}`
        : sceneReady
          ? 'Welcome to Glentree Serenity'
          : 'Composing 184 villas, parks & clubhouses';

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-hidden bg-navy transition-opacity duration-[900ms] ease-out"
      style={{ opacity: phase === 'fading' ? 0 : 1, pointerEvents: phase === 'fading' ? 'none' : 'auto' }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label="Loading Glentree Serenity 3D tour"
    >
      {/* soft vignette + gold aura */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(60% 45% at 50% 42%, rgba(201,168,106,0.10), transparent 70%), radial-gradient(120% 90% at 50% 120%, rgba(3,8,24,0.85), transparent 60%)',
        }}
      />
      <div className="pointer-events-none absolute inset-6 rounded-[28px] border border-gold/15 sm:inset-10" />

      <div className="relative flex flex-col items-center px-6 text-center">
        <PineGlyph className="hud-glyph h-16 w-14 text-gold" strokeWidth={1.3} />
        <div className="mt-2 text-[1.85rem] font-semibold leading-none tracking-[0.2em] text-ivory">GLENTREE</div>
        <div className="mt-1.5 text-[0.62rem] font-medium tracking-[0.55em] text-gold-soft/90">HOMES</div>
        <div className="mt-3 flex items-center gap-3 text-[0.78rem] tracking-[0.08em] text-gold">
          <span className="h-px w-8 bg-gold/60" />
          Built on Promise
          <span className="h-px w-8 bg-gold/60" />
        </div>

        <div className="mt-14 flex flex-col items-center leading-none">
          <span className="text-[0.78rem] font-semibold tracking-[0.55em] text-gold-soft">GLENTREE</span>
          <span className="mt-2 font-display text-[3.4rem] font-medium tracking-[0.22em] text-ivory sm:text-[4.2rem]">SERENITY</span>
        </div>
        <div className="mt-4 font-display text-xl italic text-gold-soft/90">Premium Villas @ Nadergul</div>
        <div className="mt-2 text-[0.68rem] uppercase tracking-[0.3em] text-slate-warm">
          18 Acres · 184 Triplex Villas · 5 Themed Parks · 2 Clubhouses
        </div>

        <div className="mt-14 w-[min(420px,78vw)]">
          {error ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-left">
              <div className="flex items-center gap-2 text-sm text-red-200">
                <AlertTriangle size={16} /> {status}
              </div>
              <div className="w-full break-words font-mono text-[0.7rem] text-red-100/80">{error}</div>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 rounded-full border border-gold/50 px-4 py-1.5 text-xs text-gold-soft transition-colors hover:bg-gold/10"
              >
                <RotateCcw size={14} /> Retry
              </button>
            </div>
          ) : (
            <>
              <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-gold-deep via-gold to-gold-soft shadow-[0_0_12px_rgba(201,168,106,0.6)]"
                  style={{ width: `${pct}%` }}
                />
                <div className="hud-shimmer absolute inset-y-0 w-1/4 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
              </div>
              <div className="mt-3 flex items-center justify-between text-[0.7rem] tracking-[0.06em] text-slate-warm">
                <span className="truncate pr-3">{status}</span>
                <span className="font-mono text-gold-soft tabular-nums">{pct}%</span>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="absolute bottom-7 px-6 text-center text-[0.62rem] tracking-[0.12em] text-slate-warm/80 sm:bottom-12">
        TS RERA No. P02400010707 · HMDA Permit No. 012013/LO/HMDA/3194/SMD/2024 · Architecture by VAC Architects
      </div>
    </div>
  );
}
