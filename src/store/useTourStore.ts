import { create } from 'zustand';
import type {
  BhkCount,
  CameraRequest,
  Facing,
  GraphicsSettings,
  LayerVisibility,
  MapViewMode,
  ModalId,
  PerfStats,
  QualityPreset,
  SerenityData,
  SidebarTab,
  SizeClass,
  Vec2,
  Vec3,
  ViewMode,
  VillaFilters,
  VillaSpot,
  VillaStatus,
} from '../types/serenity';
import { DEFAULT_GRAPHICS, DEFAULT_LAYERS, QUALITY_PRESETS } from '../lib/quality';
import { EMPTY_FILTERS } from '../lib/filters';

type ArrayFilterKey = 'sizeClasses' | 'bhk' | 'facing' | 'status';
type ArrayFilterValue<K extends ArrayFilterKey> = K extends 'sizeClasses'
  ? SizeClass
  : K extends 'bhk'
    ? BhkCount
    : K extends 'facing'
      ? Facing
      : VillaStatus;

export interface TourState {
  // ---- data & boot ----
  data: SerenityData | null;
  loadProgress: { loaded: number; total: number; error: string | null };
  /** set true by the scene once the first frames have rendered (shaders compiled) */
  sceneReady: boolean;

  // ---- villa selection ----
  hoveredVilla: number | null;
  selectedVilla: number | null;
  filters: VillaFilters;

  // ---- camera ----
  viewMode: ViewMode;
  /** latest camera move request; CameraRig consumes it (watch `nonce`) */
  cameraRequest: CameraRequest | null;
  activePresetId: string | null;
  /** 0 = looking North, 90 = East (written by CameraRig, throttled) */
  compassHeadingDeg: number;
  /** increments when the user asks to snap the view to North-up */
  northSnapNonce: number;
  /** who drives the 3D camera: the satellite map (aerial) or the eye-level rig (walk + transitions) */
  cameraDriver: 'map' | 'rig';
  /** satellite map view: flat 2D plan or tilted 3D */
  mapView: MapViewMode;
  /** villa visited at eye level (null when outside any villa) */
  walkVilla: number | null;
  /** current floor (0 = G) and room name at eye level, for the walk bar */
  walkRoom: { floor: number; name: string } | null;

  // ---- nearby places ----
  nearbyOpen: boolean;

  // ---- toast ----
  toast: { msg: string; nonce: number } | null;


  // ---- settings ----
  graphics: GraphicsSettings;
  layers: LayerVisibility;

  // ---- HUD ----
  sidebarOpen: boolean;
  sidebarTab: SidebarTab;
  activeModal: ModalId | null;
  perfStats: PerfStats;

  // ---- actions ----
  setData: (data: SerenityData) => void;
  setLoadProgress: (loaded: number, total: number, error?: string | null) => void;
  setSceneReady: (ready: boolean) => void;

  setHoveredVilla: (n: number | null) => void;
  /** selects a villa; by default also flies the camera to an architectural 3/4 view */
  selectVilla: (n: number | null, opts?: { fly?: boolean }) => void;

  setFilters: (partial: Partial<VillaFilters>) => void;
  toggleFilterValue: <K extends ArrayFilterKey>(key: K, value: ArrayFilterValue<K>) => void;
  resetFilters: () => void;

  setViewMode: (mode: ViewMode) => void;
  flyTo: (position: Vec3, target: Vec3, duration?: number) => void;
  flyToPreset: (presetId: string) => void;
  flyToPoint: (xz: Vec2, radius?: number) => void;
  /** Recenter on the whole project */
  flyHome: () => void;
  /** three-quarter front view of a villa (`front`) or pan to keep it in view (`keep`) */
  flyToVilla: (n: number, how?: 'front' | 'keep') => void;
  /** eye level at / inside a villa */
  enterVilla: (n: number, spot: VillaSpot) => void;
  /** eye level at a ground point */
  eyeAt: (xz: Vec2, dir: Vec2) => void;
  setMapView: (v: MapViewMode) => void;
  setCameraDriver: (d: 'map' | 'rig') => void;
  setWalkVilla: (n: number | null) => void;
  setWalkRoom: (r: { floor: number; name: string } | null) => void;
  setNearbyOpen: (open: boolean) => void;
  showToast: (msg: string) => void;
  setCompassHeading: (deg: number) => void;
  requestNorthSnap: () => void;


  setGraphics: (partial: Partial<GraphicsSettings>) => void;
  applyQualityPreset: (preset: QualityPreset) => void;
  setLayer: (key: keyof LayerVisibility, value: boolean) => void;
  toggleLayer: (key: keyof LayerVisibility) => void;

  setSidebarOpen: (open: boolean) => void;
  setSidebarTab: (tab: SidebarTab) => void;
  openModal: (id: ModalId) => void;
  closeModal: () => void;
  setPerfStats: (stats: PerfStats) => void;
}

let nonce = 0;

export const useTourStore = create<TourState>()((set, get) => ({
  data: null,
  loadProgress: { loaded: 0, total: 1, error: null },
  sceneReady: false,

  hoveredVilla: null,
  selectedVilla: null,
  filters: EMPTY_FILTERS,

  viewMode: 'aerial',
  cameraRequest: null,
  activePresetId: 'aerial',
  compassHeadingDeg: 0,
  northSnapNonce: 0,
  cameraDriver: 'map',
  mapView: '3d',
  walkVilla: null,
  walkRoom: null,

  nearbyOpen: false,
  toast: null,


  graphics: DEFAULT_GRAPHICS,
  layers: DEFAULT_LAYERS,

  // open by default only on wide screens; elsewhere the rail opens it and the map stays clear
  sidebarOpen: typeof window !== 'undefined' && window.innerWidth >= 1680,
  sidebarTab: 'villas',
  activeModal: null,
  perfStats: { fps: 0, frameMs: 0, drawCalls: 0, triangles: 0, geometries: 0, textures: 0 },

  setData: (data) => set({ data }),
  setLoadProgress: (loaded, total, error = null) => set({ loadProgress: { loaded, total, error } }),
  setSceneReady: (sceneReady) => set({ sceneReady }),

  setHoveredVilla: (n) => {
    if (get().hoveredVilla !== n) set({ hoveredVilla: n });
  },
  selectVilla: (n, opts) => {
    const fly = opts?.fly ?? true;
    if (n == null) {
      set({ selectedVilla: null });
      return;
    }
    const v = get().data?.villaByNumber.get(n);
    if (!v) return;
    set({ selectedVilla: n, nearbyOpen: false });
    if (fly) get().flyToVilla(n, 'front');
  },

  setFilters: (partial) => set((s) => ({ filters: { ...s.filters, ...partial } })),
  toggleFilterValue: (key, value) =>
    set((s) => {
      const arr = s.filters[key] as unknown[];
      const next = arr.includes(value) ? arr.filter((x) => x !== value) : [...arr, value];
      return { filters: { ...s.filters, [key]: next } };
    }),
  resetFilters: () => set({ filters: EMPTY_FILTERS }),

  setViewMode: (viewMode) => set({ viewMode }),
  flyTo: (position, target, duration = 1.8) =>
    set({ cameraRequest: { nonce: ++nonce, kind: 'shot', position, target, duration } }),
  flyToPreset: (presetId) => {
    // the overview is the framed whole project, as Recenter does
    if (presetId === 'aerial') {
      get().flyHome();
      return;
    }
    const preset = get().data?.cameraPresets.find((p) => p.id === presetId);
    if (!preset) return;
    if (get().viewMode === 'streetWalk') set({ viewMode: 'aerial' });
    set({
      activePresetId: presetId,
      cameraRequest: { nonce: ++nonce, kind: 'shot', position: preset.position, target: preset.target, duration: 2.2 },
    });
  },
  flyToPoint: (xz, radius = 45) => {
    if (get().viewMode === 'streetWalk') set({ viewMode: 'aerial' });
    set({ activePresetId: null, cameraRequest: { nonce: ++nonce, kind: 'point', xz, distance: radius * 2.4 } });
  },
  flyHome: () => {
    if (get().viewMode === 'streetWalk') set({ viewMode: 'aerial' });
    set({ activePresetId: 'aerial', cameraRequest: { nonce: ++nonce, kind: 'home' } });
  },
  flyToVilla: (n, how = 'front') => {
    if (get().viewMode === 'streetWalk') set({ viewMode: 'aerial' });
    set({ activePresetId: null, cameraRequest: { nonce: ++nonce, kind: 'villa', villaNumber: n, how } });
  },
  enterVilla: (n, spot) => {
    set({ activePresetId: null, mapView: '3d', cameraRequest: { nonce: ++nonce, kind: 'enter', villaNumber: n, spot } });
  },
  eyeAt: (xz, dir) => {
    set({ activePresetId: null, mapView: '3d', cameraRequest: { nonce: ++nonce, kind: 'eye', xz, dir } });
  },
  setMapView: (mapView) => {
    if (mapView === '2d' && get().viewMode === 'streetWalk') set({ viewMode: 'aerial' });
    set({ mapView });
  },
  setCameraDriver: (cameraDriver) => {
    if (get().cameraDriver !== cameraDriver) set({ cameraDriver });
  },
  setWalkVilla: (walkVilla) => set({ walkVilla }),
  setWalkRoom: (walkRoom) => {
    const cur = get().walkRoom;
    if (cur?.floor === walkRoom?.floor && cur?.name === walkRoom?.name) return;
    set({ walkRoom });
  },
  setNearbyOpen: (nearbyOpen) => set(nearbyOpen ? { nearbyOpen, selectedVilla: null } : { nearbyOpen }),
  showToast: (msg) => set({ toast: { msg, nonce: ++nonce } }),
  setCompassHeading: (deg) => {
    if (Math.abs(get().compassHeadingDeg - deg) > 0.5) set({ compassHeadingDeg: deg });
  },
  requestNorthSnap: () => set((s) => ({ northSnapNonce: s.northSnapNonce + 1 })),


  setGraphics: (partial) => set((s) => ({ graphics: { ...s.graphics, ...partial } })),
  applyQualityPreset: (preset) =>
    set((s) => ({ graphics: { ...s.graphics, ...QUALITY_PRESETS[preset], qualityPreset: preset } })),
  setLayer: (key, value) => set((s) => ({ layers: { ...s.layers, [key]: value } })),
  toggleLayer: (key) => set((s) => ({ layers: { ...s.layers, [key]: !s.layers[key] } })),

  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setSidebarTab: (sidebarTab) => set({ sidebarTab, sidebarOpen: true }),
  openModal: (activeModal) => set({ activeModal }),
  closeModal: () => set({ activeModal: null }),
  setPerfStats: (perfStats) => set({ perfStats }),
}));
