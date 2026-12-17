import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Crosshair, Minus, PersonStanding, Plus, RotateCcw, RotateCw, Search } from 'lucide-react';
import { useTourStore } from '../store/useTourStore';
import { MAX_PITCH, mapView, onMapChange, rotateBy, setTilt, zoomBy } from '../lib/mapView';
import { fromLngLat } from '../lib/mapGeo';
import { HUD, useHudInsets } from './ui/layout';
import { cx } from './ui/controls';
import type { Vec2, VillaRecord } from '../types/serenity';

/** Re-renders on every map pitch change; returns the current pitch. */
function useMapPitch(): number {
  const [pitch, setPitch] = useState(() => mapView.map?.getPitch() ?? 0);
  useEffect(() => {
    let off: (() => void) | null = null;
    const attach = () => {
      off?.();
      const m = mapView.map;
      if (!m) return;
      const on = () => setPitch(m.getPitch());
      m.on('pitch', on);
      on();
      off = () => m.off('pitch', on);
    };
    attach();
    const unsub = onMapChange(attach);
    return () => {
      unsub();
      off?.();
    };
  }, []);
  return pitch;
}

function ToolButton({
  label,
  onClick,
  children,
  className,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'grid h-9 w-9 place-items-center rounded-full text-ivory/85 transition-colors duration-200 hover:bg-white/[0.08] hover:text-gold-soft',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 disabled:cursor-not-allowed disabled:opacity-35',
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Villa whose plot contains a ground point (world metres), if any. */
function villaAt(villas: VillaRecord[], [x, z]: Vec2): VillaRecord | null {
  for (const v of villas) {
    const dx = x - v.positionXZ[0];
    const dz = z - v.positionXZ[1];
    const c = Math.cos(v.rotationY);
    const s = Math.sin(v.rotationY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) <= v.footprintXZ[0] / 2 && Math.abs(lz) <= v.footprintXZ[1] / 2) return v;
  }
  return null;
}

/** Eye level at the point the view is aimed at (reference: btnEye → world.eyeLevel). */
function goEyeLevel() {
  const m = mapView.map;
  const st = useTourStore.getState();
  if (!m || !st.data) return;
  if (st.mapView === '2d') st.setMapView('3d');
  const c = m.getCanvas();
  const ll = m.unproject([c.clientWidth * 0.5, c.clientHeight * 0.6]);
  const xz = fromLngLat(ll.lng, ll.lat);
  const v = villaAt(st.data.villas, xz);
  if (v) {
    st.selectVilla(v.villaNumber, { fly: false });
    st.enterVilla(v.villaNumber, 'street');
    return;
  }
  const b = (m.getBearing() * Math.PI) / 180;
  st.eyeAt(xz, [Math.sin(b), -Math.cos(b)]);
}

/** Vertical tilt slider, 0–85° (reference: #tilt). */
function TiltSlider({ disabled }: { disabled: boolean }) {
  const pitch = useMapPitch();
  const trackRef = useRef<HTMLDivElement>(null);
  const f = Math.max(0, Math.min(1, pitch / MAX_PITCH));

  const setFromY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const k = 1 - Math.max(0, Math.min(1, (clientY - r.top) / r.height));
    setTilt(k * MAX_PITCH);
  };

  return (
    <div className={cx('flex flex-col items-center gap-1.5 py-1', disabled && 'opacity-35')}>
      <span className="text-[0.56rem] font-semibold uppercase tracking-[0.18em] text-gold/80">Tilt</span>
      <div
        ref={trackRef}
        role="slider"
        aria-label="Tilt"
        aria-valuemin={0}
        aria-valuemax={MAX_PITCH}
        aria-valuenow={Math.round(pitch)}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        className="relative h-24 w-5 cursor-ns-resize touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
        onPointerDown={(e) => {
          if (disabled) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setFromY(e.clientY);
        }}
        onPointerMove={(e) => {
          if (disabled || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          setFromY(e.clientY);
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            setTilt(pitch + 10, true);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setTilt(pitch - 10, true);
          }
        }}
      >
        <div className="absolute left-1/2 top-0 h-full w-[3px] -translate-x-1/2 rounded-full bg-white/10" />
        <div className="absolute bottom-0 left-1/2 w-[3px] -translate-x-1/2 rounded-full bg-gold" style={{ height: `${f * 100}%` }} />
        <div
          className="absolute left-1/2 h-3.5 w-3.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-gold bg-navy shadow-[0_0_8px_rgba(201,168,106,0.6)]"
          style={{ bottom: `${f * 100}%` }}
        />
      </div>
      <span className="font-mono text-[0.62rem] tabular-nums text-ivory/80">{Math.round(pitch)}°</span>
    </div>
  );
}

/** "Villa no." → Go to villa (reference: #gotoForm). */
export function GotoVilla() {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const st = useTourStore.getState();
    const data = st.data;
    if (!data) return;
    const no = parseInt(value, 10);
    const v = data.villaByNumber.get(no);
    if (!v) {
      const max = Math.max(...data.villas.map((x) => x.villaNumber));
      st.showToast(`There is no villa ${value.trim()}. Villas are numbered 1 to ${max}.`);
      return;
    }
    setValue('');
    inputRef.current?.blur();
    st.setNearbyOpen(false);
    st.selectVilla(no, { fly: false });
    st.flyToVilla(no, 'keep');
  };

  return (
    <form onSubmit={submit} className="glass pointer-events-auto flex h-10 items-center gap-1 rounded-full py-1 pl-3 pr-1" role="search" aria-label="Go to villa number">
      <Search size={14} className="shrink-0 text-gold/80" />
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, ''))}
        inputMode="numeric"
        maxLength={3}
        placeholder="Villa no."
        aria-label="Villa number"
        className="w-[4.6rem] bg-transparent px-1 text-[0.8rem] text-ivory placeholder:text-slate-warm/80 focus:outline-none"
      />
      <button
        type="submit"
        className="h-8 rounded-full bg-gold px-3.5 text-[0.74rem] font-semibold text-navy transition-colors hover:bg-gold-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-soft"
      >
        Go to villa
      </button>
    </form>
  );
}

/**
 * Map tools in one slim column on the right, under the compass: 2D/3D + tilt + eye level,
 * zoom + rotate, and Recenter (Go to villa sits in the top bar).
 */
export function MapControls() {
  const viewMode = useTourStore((s) => s.viewMode);
  const mapViewMode = useTourStore((s) => s.mapView);
  const setMapView = useTourStore((s) => s.setMapView);
  const selected = useTourStore((s) => s.selectedVilla);
  const { right } = useHudInsets();
  const walking = viewMode === 'streetWalk';
  const is3d = mapViewMode === '3d';

  const recenter = () => {
    const st = useTourStore.getState();
    if (st.selectedVilla != null && st.mapView === '3d') st.flyToVilla(st.selectedVilla, 'front');
    else st.flyHome();
  };

  return (
    <>
      {!walking && (
        <>
          {/* view column — right, under the compass */}
          <div className="pointer-events-none fixed z-30 flex flex-col items-center gap-2 transition-[right] duration-300 ease-out" style={{ top: HUD.top + 4 + 68 + 16, right: right + 12 }}>
            <div className="glass pointer-events-auto flex w-11 flex-col items-center gap-1 rounded-full py-1.5">
              <button
                type="button"
                onClick={() => setMapView(is3d ? '2d' : '3d')}
                title={is3d ? 'Switch to the flat 2D plan' : 'Switch to the 3D view'}
                aria-label="Switch between 3D and 2D"
                className="grid h-8 w-8 place-items-center rounded-full bg-gold text-[0.7rem] font-bold text-navy transition-colors hover:bg-gold-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-soft"
              >
                {is3d ? '2D' : '3D'}
              </button>
              <TiltSlider disabled={!is3d} />
              <ToolButton label="Go to eye level" onClick={goEyeLevel} className="bg-white/[0.05]">
                <PersonStanding size={17} />
              </ToolButton>
            </div>
            <div className="glass pointer-events-auto flex w-11 flex-col items-center rounded-full py-1">
              <ToolButton label="Zoom in" onClick={() => zoomBy(0.8)}>
                <Plus size={16} />
              </ToolButton>
              <div className="h-px w-5 bg-white/10" />
              <ToolButton label="Zoom out" onClick={() => zoomBy(-0.8)}>
                <Minus size={16} />
              </ToolButton>
              <div className="h-px w-5 bg-white/10" />
              <ToolButton label="Rotate left" onClick={() => rotateBy(-30)}>
                <RotateCcw size={15} />
              </ToolButton>
              <ToolButton label="Rotate right" onClick={() => rotateBy(30)}>
                <RotateCw size={15} />
              </ToolButton>
            </div>
            <div className="glass pointer-events-auto flex w-11 flex-col items-center rounded-full py-1">
              <ToolButton label={selected != null && is3d ? `Recenter on villa ${selected}` : 'Recenter on the whole project'} onClick={recenter} className="text-gold">
                <Crosshair size={16} />
              </ToolButton>
            </div>
          </div>

        </>
      )}
    </>
  );
}

/** Short message pill under the top bar (store.toast). */
export function Toast() {
  const toast = useTourStore((s) => s.toast);
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    setShown(toast.msg);
    const id = window.setTimeout(() => setShown(null), 3800);
    return () => window.clearTimeout(id);
  }, [toast]);
  if (!shown) return null;
  return (
    <div className="pointer-events-none fixed left-1/2 z-50 -translate-x-1/2" style={{ top: HUD.top + 8 }} role="status" aria-live="polite">
      <div className="glass hud-anim-rise rounded-full px-4 py-2 text-[0.78rem] text-ivory">{shown}</div>
    </div>
  );
}
