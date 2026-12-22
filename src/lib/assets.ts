import manifest from 'virtual:asset-manifest';
import type { FloorKey, TypologyId } from '../types/serenity';

/**
 * Optional floor-plan images. The Vite plugin in vite.config.ts scans /public/floorplans and exposes
 * the file list, so the app only requests files that exist (no 404 console errors).
 */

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

/**
 * Floor plan image lookup. Tries, in order:
 *   /floorplans/<typologyId>_<floor>.<ext>   e.g. V300E_gf.webp
 *   /floorplans/<sizeClass>_<floor>.<ext>    e.g. 300_gf.png
 */
export function findFloorplan(typologyId: TypologyId, sizeClass: number, floor: FloorKey): string | null {
  return findWithExt('floorplans', `${typologyId}_${floor}`, IMAGE_EXT) ?? findWithExt('floorplans', `${sizeClass}_${floor}`, IMAGE_EXT);
}

