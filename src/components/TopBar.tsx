import { useCallback, useEffect, useState } from 'react';
import { Footprints, FileText, Info, MapPinned, Maximize2, Minimize2, Orbit, Route, Settings2 } from 'lucide-react';
import { useTourStore } from '../store/useTourStore';
import { PineGlyph } from './ui/BrandMark';
import { HudButton } from './ui/controls';
import { GotoVilla } from './MapControls';

function useFullscreen(): [boolean, () => void, boolean] {
  const supported = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;
  const [isFs, setIsFs] = useState(() => typeof document !== 'undefined' && !!document.fullscreenElement);
  useEffect(() => {
    const onChange = () => setIsFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggle = useCallback(() => {
    if (!supported) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  }, [supported]);
  return [isFs, toggle, supported];
}

/** Floating top HUD: brand badge + go to villa (left), actions (right; sun & lighting live in Settings). */
export function TopBar() {
  const viewMode = useTourStore((s) => s.viewMode);
  const setViewMode = useTourStore((s) => s.setViewMode);
  const activeModal = useTourStore((s) => s.activeModal);
  const openModal = useTourStore((s) => s.openModal);
  const nearbyOpen = useTourStore((s) => s.nearbyOpen);
  const setNearbyOpen = useTourStore((s) => s.setNearbyOpen);
  const [isFs, toggleFs, fsSupported] = useFullscreen();

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-2 p-3">
      {/* Brand badge */}
      <div className="glass pointer-events-auto flex h-[52px] min-w-0 items-center gap-3 rounded-2xl px-2 sm:pl-3 sm:pr-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold/30 bg-navy-deep/60">
          <PineGlyph className="h-6 w-5 text-gold" strokeWidth={1.8} />
        </div>
        <div className="hidden min-w-0 leading-tight sm:block">
          <div className="flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="hidden text-[0.62rem] font-semibold tracking-[0.32em] text-gold-soft sm:inline">GLENTREE</span>
            <span className="font-display text-[1.22rem] font-medium tracking-[0.14em] text-ivory">SERENITY</span>
          </div>
          <div className="hidden truncate text-[0.66rem] text-slate-warm sm:block">
            Premium 3 &amp; 4 BHK Triplex Villas · Nadergul, Hyderabad
          </div>
        </div>
      </div>

      {/* Go to villa — beside the brand, out of the map */}
      <div className="pointer-events-none mr-auto hidden h-[52px] items-center pl-1 sm:flex">
        <GotoVilla />
      </div>

      {/* Actions */}
      <div className="glass pointer-events-auto flex h-[52px] shrink-0 items-center gap-0.5 rounded-2xl px-1.5">
        <HudButton
          title={viewMode === 'aerial' ? 'Eye-level walk (WASD / arrows)' : 'Back to the 3D aerial view'}
          active={viewMode === 'streetWalk'}
          onClick={() => setViewMode(viewMode === 'aerial' ? 'streetWalk' : 'aerial')}
          className="px-2.5 xl:px-3"
        >
          {viewMode === 'aerial' ? <Footprints size={16} /> : <Orbit size={16} />}
          <span className="hidden xl:inline">{viewMode === 'aerial' ? 'Street Walk' : '3D Aerial'}</span>
        </HudButton>
        <HudButton title="Connectivity & drive times" active={activeModal === 'connectivity'} onClick={() => openModal('connectivity')} className="px-2.5 xl:px-3">
          <Route size={16} />
          <span className="hidden xl:inline">Connectivity</span>
        </HudButton>
        <HudButton title="Nearby places & drive routes on the map" active={nearbyOpen} onClick={() => setNearbyOpen(!nearbyOpen)} className="px-2.5 xl:px-3">
          <MapPinned size={16} />
          <span className="hidden xl:inline">Nearby</span>
        </HudButton>
        <HudButton title="Project specifications" active={activeModal === 'specifications'} onClick={() => openModal('specifications')} className="px-2.5 xl:px-3">
          <FileText size={16} />
          <span className="hidden xl:inline">Specifications</span>
        </HudButton>
        <HudButton title="About the project · approvals" active={activeModal === 'about'} onClick={() => openModal('about')} className="px-2.5 xl:px-3">
          <Info size={16} />
          <span className="hidden xl:inline">Project</span>
        </HudButton>
        <span className="mx-1 hidden h-6 w-px bg-white/10 sm:block" />
        {fsSupported && (
          <span className="hidden sm:block">
            <HudButton title={isFs ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggleFs} className="px-2.5">
              {isFs ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </HudButton>
          </span>
        )}
        <HudButton title="Graphics & scene settings" active={activeModal === 'settings'} onClick={() => openModal('settings')} className="px-2.5">
          <Settings2 size={16} />
        </HudButton>
      </div>
    </div>
  );
}
