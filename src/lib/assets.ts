import manifest from 'virtual:asset-manifest';
import type { FloorKey, TypologyId } from '../types/serenity';

/**
 * Optional local drop-in assets. The Vite plugin in vite.config.ts scans /public/{models,panoramas,
 * floorplans,textures} and exposes the file list, so the app only requests files that exist
 * (no 404 console errors). Drop a file in → the dev server reloads and it is picked up.
 */
export const assetManifest = manifest;

const IMAGE_EXT = ['jpg', 'jpeg', 'webp', 'png', 'avif'];

function findWithExt(dir: string, baseName: string, exts: string[]): string | null {
  const list: string[] = (manifest as Record<string, string[]>)[dir] ?? [];
  for (const ext of exts) {
    const url = `/${dir}/${baseName}.${ext}`;
    const hit = list.find((f) => f.toLowerCase() === url.toLowerCase());
    if (hit) return hit;
  }
  return null;
}

export function hasAsset(url: string): boolean {
  const dir = url.split('/')[1];
  const list: string[] = (manifest as Record<string, string[]>)[dir] ?? [];
  return list.some((f) => f.toLowerCase() === url.toLowerCase());
}

/** /panoramas/<id>.(jpg|webp|png) if present. */
export function findPanorama(id: string): string | null {
  return findWithExt('panoramas', id, IMAGE_EXT);
}

/**
 * Floor plan image lookup. Tries, in order:
 *   /floorplans/<typologyId>_<floor>.<ext>   e.g. V300E_gf.webp
 *   /floorplans/<sizeClass>_<floor>.<ext>    e.g. 300_gf.png
 */
export function findFloorplan(typologyId: TypologyId, sizeClass: number, floor: FloorKey): string | null {
  return findWithExt('floorplans', `${typologyId}_${floor}`, IMAGE_EXT) ?? findWithExt('floorplans', `${sizeClass}_${floor}`, IMAGE_EXT);
}

/**
 * GLB override lookup: /models/<name>.glb (Draco-compressed supported).
 * Recognised names: villa_200, villa_267, villa_300, club_serene, veranda_pavilion, entrance_feature_wall.
 */
export function findModel(name: string): string | null {
  return findWithExt('models', name, ['glb', 'gltf']);
}

/** Texture drop-in lookup: /textures/<name>.(ktx2|jpg|webp|png). */
export function findTexture(name: string): string | null {
  return findWithExt('textures', name, ['ktx2', ...IMAGE_EXT]);
}

export const DRACO_PATH = '/draco/';
export const BASIS_PATH = '/basis/';
