import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { MathUtils, SphereGeometry, SRGBColorSpace, TextureLoader, type PerspectiveCamera, type Texture } from 'three';
import { ImageOff, Loader2, Move, X } from 'lucide-react';
import { useTourStore } from '../store/useTourStore';
import { findPanorama } from '../lib/assets';
import type { PanoramaHotspot } from '../types/serenity';
import { createPanoramaFallback } from '../scene/interaction/panoramaFallback';

const FOV_MIN = 35;
const FOV_MAX = 90;
const AUTO_PAN_SPEED = 0.03; // rad/s
const AUTO_PAN_DELAY = 4; // s after last interaction

interface ViewState {
  heading: number; // radians, 0 = North, clockwise
  pitch: number;
  velYaw: number;
  velPitch: number;
  fov: number;
  targetFov: number;
  idle: number;
  dragging: boolean;
  pointers: Map<number, { x: number; y: number }>;
  pinchDist: number;
}

/** Full-screen 360° viewer. The main scene canvas pauses (frameloop 'never') while this is open. */
export function PanoramaViewer() {
  const activeId = useTourStore((s) => s.activePanoramaId);
  const data = useTourStore((s) => s.data);
  const [shownId, setShownId] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (activeId) {
      setShownId(activeId);
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    setVisible(false);
    const t = window.setTimeout(() => setShownId(null), 420);
    return () => window.clearTimeout(t);
  }, [activeId]);

  if (!shownId || !data) return null;
  const pano = data.panoramas.find((p) => p.id === shownId);
  if (!pano) return null;
  return <PanoramaOverlay pano={pano} all={data.panoramas} visible={visible} />;
}

function PanoramaOverlay({ pano, all, visible }: { pano: PanoramaHotspot; all: PanoramaHotspot[]; visible: boolean }) {
  const close = useTourStore((s) => s.closePanorama);
  const open = useTourStore((s) => s.openPanorama);
  const url = useMemo(() => findPanorama(pano.id), [pano.id]);
  const [texture, setTexture] = useState<Texture | null>(null);
  const [loading, setLoading] = useState(false);
  const [isFallback, setIsFallback] = useState(!url);
  const [interacted, setInteracted] = useState(false);

  const view = useRef<ViewState>({
    heading: 0,
    pitch: 0,
    velYaw: 0,
    velPitch: 0,
    fov: 75,
    targetFov: 72,
    idle: 0,
    dragging: false,
    pointers: new Map(),
    pinchDist: 0,
  });

  // load / generate the texture for this hotspot
  useEffect(() => {
    let cancelled = false;
    let created: Texture | null = null;
    const v = view.current;
    const applyFallback = () => {
      const tex = createPanoramaFallback(pano);
      created = tex;
      v.heading = MathUtils.degToRad(pano.initialYawDeg ?? 0);
      setIsFallback(true);
      setTexture(tex);
      setLoading(false);
    };
    v.pitch = 0;
    v.velYaw = 0;
    v.velPitch = 0;
    v.fov = 82;
    v.targetFov = 72;
    v.idle = 0;
    setTexture(null);
    if (url) {
      setLoading(true);
      setIsFallback(false);
      new TextureLoader().load(
        url,
        (tex) => {
          if (cancelled) {
            tex.dispose();
            return;
          }
          tex.colorSpace = SRGBColorSpace;
          tex.anisotropy = 8;
          tex.needsUpdate = true;
          created = tex;
          // a real equirect photo's centre (u = 0.5) faces West on our sphere
          v.heading = MathUtils.degToRad(270);
          setTexture(tex);
          setLoading(false);
        },
        undefined,
        () => {
          if (!cancelled) applyFallback();
        },
      );
    } else {
      // defer the 4K canvas draw one frame so the overlay fade starts immediately
      const raf = requestAnimationFrame(() => {
        if (!cancelled) applyFallback();
      });
      return () => {
        cancelled = true;
        cancelAnimationFrame(raf);
        (created as Texture | null)?.dispose();
      };
    }
    return () => {
      cancelled = true;
      (created as Texture | null)?.dispose();
    };
  }, [pano, url]);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault(); // other Esc handlers ignore defaultPrevented events
        close();
      }
      const v = view.current;
      if (e.key === 'ArrowLeft') v.velYaw -= 0.6;
      if (e.key === 'ArrowRight') v.velYaw += 0.6;
      if (e.key === 'ArrowUp') v.velPitch += 0.4;
      if (e.key === 'ArrowDown') v.velPitch -= 0.4;
      if (e.key.startsWith('Arrow')) v.idle = 0;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  // pointer / wheel / pinch
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const v = view.current;
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    v.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    v.dragging = true;
    v.idle = 0;
    v.velYaw = 0;
    v.velPitch = 0;
    if (v.pointers.size === 2) {
      const [a, b] = [...v.pointers.values()];
      v.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
    if (!interacted) setInteracted(true);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const v = view.current;
    const prev = v.pointers.get(e.pointerId);
    if (!prev) return;
    v.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (v.pointers.size >= 2) {
      const [a, b] = [...v.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (v.pinchDist > 0) v.targetFov = MathUtils.clamp(v.targetFov * (v.pinchDist / d), FOV_MIN, FOV_MAX);
      v.pinchDist = d;
      return;
    }
    const h = (e.currentTarget as HTMLDivElement).clientHeight || window.innerHeight;
    const radPerPx = MathUtils.degToRad(v.fov) / h;
    const dx = (e.clientX - prev.x) * radPerPx;
    const dy = (e.clientY - prev.y) * radPerPx;
    v.heading -= dx;
    v.pitch = MathUtils.clamp(v.pitch + dy, -1.45, 1.45);
    v.velYaw = -dx * 60;
    v.velPitch = dy * 60;
    v.idle = 0;
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const v = view.current;
    v.pointers.delete(e.pointerId);
    if (v.pointers.size < 2) v.pinchDist = 0;
    if (v.pointers.size === 0) v.dragging = false;
  };
  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const v = view.current;
    v.targetFov = MathUtils.clamp(v.targetFov + Math.sign(e.deltaY) * 4, FOV_MIN, FOV_MAX);
    v.idle = 0;
  };

  const others = all;

  return (
    <div
      className={`fixed inset-0 z-[60] bg-navy-deep transition-opacity duration-400 ${visible ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      role="dialog"
      aria-modal="true"
      aria-label={`360° view — ${pano.name}`}
    >
      {/* viewport */}
      <div
        className={`absolute inset-0 cursor-grab touch-none transition-transform duration-500 ease-out active:cursor-grabbing ${visible ? 'scale-100' : 'scale-[1.06]'}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        <div className={`absolute inset-0 transition-opacity duration-500 ${texture ? 'opacity-100' : 'opacity-0'}`}>
          <Canvas flat dpr={[1, 2]} gl={{ antialias: true, powerPreference: 'high-performance' }} camera={{ fov: 82, near: 0.1, far: 1200, position: [0, 0, 0] }}>
            {texture && <PanoSphere texture={texture} />}
            <PanoCameraDriver view={view} />
          </Canvas>
        </div>
      </div>

      {/* vignette */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(7,14,36,0.55)_100%)]" />

      {/* title */}
      <div className="glass pointer-events-none absolute left-5 top-5 max-w-[min(420px,80vw)] rounded-2xl px-5 py-4">
        <div className="eyebrow">360° Experience</div>
        <div className="mt-1 font-display text-[28px] font-semibold leading-tight text-ivory">{pano.name}</div>
        <div className="mt-0.5 text-[13px] text-slate-warm">{pano.subtitle}</div>
      </div>

      {/* close */}
      <button
        type="button"
        onClick={close}
        className="glass absolute right-5 top-5 flex items-center gap-2 rounded-full py-2 pl-3 pr-4 text-[13px] text-ivory transition-colors hover:border-gold/60 hover:text-gold"
        aria-label="Close 360° view"
      >
        <X className="h-4 w-4" />
        Close
        <kbd className="ml-1 rounded border border-gold/30 px-1.5 text-[10px] text-slate-warm">Esc</kbd>
      </button>

      {/* loading */}
      {(loading || !texture) && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="glass flex items-center gap-3 rounded-full px-5 py-2.5 text-[13px] text-ivory">
            <Loader2 className="h-4 w-4 animate-spin text-gold" />
            {loading ? 'Loading panorama…' : 'Preparing preview…'}
          </div>
        </div>
      )}

      {/* interaction hint */}
      {!interacted && texture && (
        <div className="pointer-events-none absolute left-1/2 top-24 -translate-x-1/2">
          <div className="glass-soft flex items-center gap-2 rounded-full px-4 py-2 text-[12px] text-ivory/90">
            <Move className="h-3.5 w-3.5 text-gold" /> Drag to look around · Scroll or pinch to zoom
          </div>
        </div>
      )}

      {/* fallback notice */}
      {isFallback && texture && (
        <div className="glass absolute bottom-24 left-5 max-w-[min(440px,86vw)] rounded-xl px-4 py-3 text-[12px] leading-relaxed text-ivory/90 sm:bottom-5">
          <div className="flex items-center gap-2 font-semibold text-gold">
            <ImageOff className="h-4 w-4" /> Procedural preview
          </div>
          <p className="mt-1 text-slate-warm">
            Drop an 8K equirectangular photo (2:1) at{' '}
            <code className="rounded bg-navy-deep/80 px-1.5 py-0.5 text-[11px] text-gold-soft">/public/panoramas/{pano.id}.jpg</code>{' '}
            (.webp / .png also detected) — it replaces this preview automatically.
          </p>
        </div>
      )}

      {/* hotspot switcher */}
      <div className="absolute bottom-5 left-1/2 w-[min(980px,calc(100vw-2.5rem))] -translate-x-1/2 sm:left-auto sm:right-5 sm:w-auto sm:max-w-[60vw] sm:translate-x-0">
        <div className="glass hud-scroll flex gap-1.5 overflow-x-auto rounded-full p-1.5">
          {others.map((p) => {
            const active = p.id === pano.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => !active && open(p.id)}
                className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors ${
                  active ? 'bg-gold text-navy' : 'text-ivory/85 hover:bg-white/5 hover:text-gold'
                }`}
              >
                {p.name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PanoSphere({ texture }: { texture: Texture }) {
  const geometry = useMemo(() => {
    const g = new SphereGeometry(500, 96, 48);
    g.scale(-1, 1, 1);
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry}>
      {/* geometry is mirrored on X, so front faces point inward and the image is not mirrored */}
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}

function PanoCameraDriver({ view }: { view: MutableRefObject<ViewState> }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  useEffect(() => {
    camera.rotation.order = 'YXZ';
  }, [camera]);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const v = view.current;
    if (!v.dragging) {
      v.idle += dt;
      // inertia
      v.heading += v.velYaw * dt;
      v.pitch = MathUtils.clamp(v.pitch + v.velPitch * dt, -1.45, 1.45);
      const decay = Math.exp(-dt * 4);
      v.velYaw *= decay;
      v.velPitch *= decay;
      if (v.idle > AUTO_PAN_DELAY) {
        v.heading += AUTO_PAN_SPEED * dt * Math.min(1, (v.idle - AUTO_PAN_DELAY) / 2);
        v.pitch = MathUtils.damp(v.pitch, 0, 0.6, dt);
      }
    }
    v.fov = MathUtils.damp(v.fov, v.targetFov, 6, dt);
    if (Math.abs(camera.fov - v.fov) > 0.01) {
      camera.fov = v.fov;
      camera.updateProjectionMatrix();
    }
    camera.rotation.set(v.pitch, -v.heading, 0);
  });
  return null;
}
