import { X } from 'lucide-react';
import { useTourStore } from '../store/useTourStore';
import { useHudInsets } from './ui/layout';
import { cx } from './ui/controls';

const DRAW_CALL_BUDGET = 140;

function fmtCompact(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}

/** Performance monitor readout (Settings → Performance Monitor). Sits above the camera dock. */
export function PerfOverlay() {
  const show = useTourStore((s) => s.graphics.showFps);
  const stats = useTourStore((s) => s.perfStats);
  const setGraphics = useTourStore((s) => s.setGraphics);
  const { left } = useHudInsets();
  if (!show) return null;

  const fpsColor = stats.fps >= 55 ? 'text-status-available' : stats.fps >= 30 ? 'text-status-hold' : 'text-red-400';
  const overBudget = stats.drawCalls > DRAW_CALL_BUDGET;

  return (
    <div className="pointer-events-none fixed z-30 transition-[left] duration-300 ease-out" style={{ left, bottom: 88 }}>
      <div className="glass hud-anim-rise pointer-events-auto relative w-[188px] rounded-xl px-3 py-2.5 font-mono text-[0.66rem]">
        <button
          type="button"
          aria-label="Hide performance monitor"
          onClick={() => setGraphics({ showFps: false })}
          className="absolute right-1.5 top-1.5 rounded p-0.5 text-slate-warm hover:text-ivory"
        >
          <X size={11} />
        </button>
        <div className="flex items-baseline gap-1.5">
          <span className={cx('text-[1.35rem] font-semibold leading-none tabular-nums', fpsColor)}>{stats.fps}</span>
          <span className="text-slate-warm">FPS</span>
          <span className="ml-auto pr-3 text-slate-warm tabular-nums">{stats.frameMs.toFixed(1)} ms</span>
        </div>
        <div className="mt-2 grid grid-cols-[1fr_auto] gap-x-2 gap-y-0.5 tabular-nums">
          <span className="text-slate-warm">Draw calls</span>
          <span className={overBudget ? 'font-semibold text-status-hold' : 'text-ivory'}>
            {stats.drawCalls}
            <span className="text-slate-warm/70"> / {DRAW_CALL_BUDGET}</span>
          </span>
          <span className="text-slate-warm">Triangles</span>
          <span className="text-ivory">{fmtCompact(stats.triangles)}</span>
          <span className="text-slate-warm">Geometries</span>
          <span className="text-ivory">{stats.geometries}</span>
          <span className="text-slate-warm">Textures</span>
          <span className="text-ivory">{stats.textures}</span>
        </div>
      </div>
    </div>
  );
}
