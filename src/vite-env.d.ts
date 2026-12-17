/// <reference types="vite/client" />

declare module 'virtual:asset-manifest' {
  const manifest: {
    models: string[];
    panoramas: string[];
    floorplans: string[];
    textures: string[];
  };
  export default manifest;
}

interface Window {
  /** QA hook: live renderer stats (see src/scene/PerfProbe.tsx) */
  __SERENITY__?: {
    perf: import('./types/serenity').PerfStats;
    villas: number;
  };
  /** Dev-only: the zustand tour store (see src/main.tsx) */
  __tour?: typeof import('./store/useTourStore').useTourStore;
}
