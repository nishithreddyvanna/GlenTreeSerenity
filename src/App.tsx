import { Suspense, useEffect, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { ACESFilmicToneMapping, PCFShadowMap, SRGBColorSpace } from 'three';
import { useTourStore } from './store/useTourStore';
import { loadSerenityData, DATA_FILE_COUNT } from './lib/data';

// ---- Scene layers (Agent 2: environment, architecture, landscape) ----
import { EnvironmentRig } from './scene/EnvironmentRig';
import { TerrainAndRoads } from './scene/TerrainAndRoads';
import { VillaInstances } from './scene/VillaInstances';
import { ClubhousesAndEntry } from './scene/ClubhousesAndEntry';
import { WaterSurface } from './scene/WaterSurface';
import { ParksAndSports } from './scene/ParksAndSports';
import { InstancedLandscaping } from './scene/InstancedLandscaping';
import { ModelLoader } from './scene/ModelLoader';
import { PostProcessingRig } from './scene/PostProcessingRig';
// ---- Interaction (Agent 3) ----
import { VillaInteractionLayer } from './scene/VillaInteractionLayer';
import { EntranceArrows } from './scene/EntranceArrows';
import { AmenityPinsLayer } from './scene/AmenityPinsLayer';
import { PlanNameMarkings } from './scene/PlanNameMarkings';
import { CameraRig } from './scene/CameraRig';
import { MapBackdrop } from './components/MapBackdrop';
import { MapControls, Toast } from './components/MapControls';
import { WalkModeHud } from './components/WalkModeHud';
// ---- HUD (Agent 4) ----
import { LoadingScreen } from './components/LoadingScreen';
import { TopBar } from './components/TopBar';
import { CompassWidget } from './components/CompassWidget';
import { CameraDock } from './components/CameraDock';
import { ExplorerSidebar } from './components/ExplorerSidebar';
import { VillaDetailDrawer } from './components/VillaDetailDrawer';
import { NearbyPanel } from './components/NearbyPanel';
import { ActiveVilla } from './scene/interior/ActiveVilla';
import { VillaNumberPlates } from './scene/VillaNumberPlates';
import { InfoModals } from './components/InfoModals';
import { SettingsModal } from './components/SettingsModal';
import { PerfOverlay } from './components/PerfOverlay';
// ---- QA / boot ----
import { PerfProbe } from './scene/PerfProbe';
import { SceneReady } from './scene/SceneReady';
import { QAThreeHook } from './qa/QAThreeHook';

/**
 * The satellite map with the 3D scene on top. In aerial view the map takes the input and drives
 * the camera (the scene canvas is transparent, click-through, and rendered on every map frame);
 * at eye level the scene canvas takes over input and renders on its own loop.
 */
function SceneCanvas() {
  const dprMax = useTourStore((s) => s.graphics.dprMax);
  const driver = useTourStore((s) => s.cameraDriver);
  const wrapRef = useRef<HTMLDivElement>(null!);
  const eyeLevel = driver === 'rig';
  const flat3d = useTourStore((s) => s.mapView === '3d') || eyeLevel;
  const walking = useTourStore((s) => s.viewMode === 'streetWalk');
  useEffect(() => {
    document.documentElement.classList.toggle('street-walk', walking);
  }, [walking]);
  const plan2d = useTourStore((s) => s.mapView === '2d') && !eyeLevel;
  useEffect(() => {
    document.documentElement.classList.toggle('map-2d', plan2d);
  }, [plan2d]);

  return (
    <div ref={wrapRef} className="absolute inset-0">
      <MapBackdrop />
    <Canvas
      className="!absolute inset-0"
      style={{ pointerEvents: eyeLevel ? 'auto' : 'none', touchAction: 'none' }}
      eventSource={wrapRef}
      eventPrefix="client"
      shadows={{ type: PCFShadowMap }}
      dpr={[1, dprMax]}
      gl={{ antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance', stencil: false }}
      camera={{ fov: 42, near: 0.5, far: 6000, position: [30, 330, 390] }}
      frameloop={eyeLevel ? 'always' : 'never'}
      onCreated={({ gl }) => {
        gl.toneMapping = ACESFilmicToneMapping;
        gl.outputColorSpace = SRGBColorSpace;
        gl.setClearColor(0x000000, 0);
      }}
    >
      <Suspense fallback={null}>
        <EnvironmentRig />
        {/* the built 3D world; hidden in the flat 2D plan view (satellite + master plan show) */}
        <group visible={flat3d}>
          <TerrainAndRoads />
          <VillaInstances />
          <ActiveVilla />
          <VillaNumberPlates />
          <ClubhousesAndEntry />
          <WaterSurface />
          <ParksAndSports />
          <InstancedLandscaping />
          <ModelLoader />
        </group>
        <VillaInteractionLayer />
        <EntranceArrows />
        <AmenityPinsLayer />
        <PlanNameMarkings visible={plan2d} />
        {eyeLevel && <PostProcessingRig />}
        <SceneReady />
      </Suspense>
      <CameraRig />
      <PerfProbe />
      {import.meta.env.DEV && <QAThreeHook />}
    </Canvas>
    </div>
  );
}

function Hud() {
  return (
    <>
      <TopBar />
      <CompassWidget />
      <MapControls />
      <Toast />
      <CameraDock />
      <ExplorerSidebar />
      <VillaDetailDrawer />
      <NearbyPanel />
      <WalkModeHud />
      <PerfOverlay />
      <InfoModals />
      <SettingsModal />
    </>
  );
}

export default function App() {
  const data = useTourStore((s) => s.data);

  useEffect(() => {
    let cancelled = false;
    const { setLoadProgress, setData } = useTourStore.getState();
    setLoadProgress(0, DATA_FILE_COUNT);
    loadSerenityData((loaded, total) => {
      if (!cancelled) setLoadProgress(loaded, total);
    })
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (!cancelled) setLoadProgress(0, DATA_FILE_COUNT, msg);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden bg-navy-deep text-ivory font-sans">
      {data && <SceneCanvas />}
      {data && <Hud />}
      <LoadingScreen />
    </div>
  );
}
