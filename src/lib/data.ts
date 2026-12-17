import { EMBEDDED_DATA } from './embed/embedded';
import { tidyVillaPlots } from './plots';
import type {
  AmenityRecord,
  CameraPreset,
  ClubhouseRecord,
  ConnectivityItem,
  FloorPlanLibrary,
  PanoramaHotspot,
  ParkZone,
  RoadNetwork,
  SerenityData,
  SiteContext,
  SpecificationsData,
  VillasFile,
} from '../types/serenity';
import { useTourStore } from '../store/useTourStore';

const FILES = [
  'villas',
  'parks',
  'amenities',
  'clubhouses',
  'roads',
  'site',
  'connectivity',
  'specifications',
  'cameraPresets',
  'panoramas',
  'floorplans',
] as const;
type FileKey = (typeof FILES)[number];

export const DATA_FILE_COUNT = FILES.length;

/** Fetches every /public/data/*.json file, reporting progress to the store. */
export async function loadSerenityData(onProgress?: (loaded: number, total: number) => void): Promise<SerenityData> {
  let loaded = 0;
  const entries = await Promise.all(
    FILES.map(async (key) => {
      let json: unknown = EMBEDDED_DATA?.[key];
      if (json === undefined) {
        const res = await fetch(`/data/${key}.json`);
        if (!res.ok) throw new Error(`Failed to load /data/${key}.json (${res.status})`);
        json = await res.json();
      }
      loaded += 1;
      onProgress?.(loaded, FILES.length);
      return [key, json] as const;
    }),
  );
  const raw = Object.fromEntries(entries) as Record<FileKey, unknown>;
  const villasFile = raw.villas as VillasFile;
  const site = raw.site as SiteContext;
  const villas = tidyVillaPlots(villasFile.villas, site.boundaryXZ);
  return {
    villas,
    typologies: villasFile.typologies,
    parks: raw.parks as ParkZone[],
    amenities: raw.amenities as AmenityRecord[],
    clubhouses: raw.clubhouses as ClubhouseRecord[],
    roads: raw.roads as RoadNetwork,
    site,
    connectivity: raw.connectivity as ConnectivityItem[],
    specifications: raw.specifications as SpecificationsData,
    cameraPresets: raw.cameraPresets as CameraPreset[],
    panoramas: raw.panoramas as PanoramaHotspot[],
    floorplans: raw.floorplans as FloorPlanLibrary,
    villaByNumber: new Map(villas.map((v) => [v.villaNumber, v])),
  };
}

/**
 * Returns the loaded data. Only call from components rendered after data has loaded
 * (App mounts the scene + HUD only once `data` is set), otherwise it throws.
 */
export function useData(): SerenityData {
  const data = useTourStore((s) => s.data);
  if (!data) throw new Error('useData() called before Serenity data finished loading');
  return data;
}
