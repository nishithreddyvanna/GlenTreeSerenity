/** Single-file build: project data and master-plan image packed into the page (see embedded.ts). */
import planOverlay from '../../../public/map/plan_overlay.webp?inline';

const files = import.meta.glob('../../../public/data/*.json', { eager: true, import: 'default' });

export const EMBEDDED_DATA: Record<string, unknown> | null = Object.fromEntries(
  Object.entries(files).map(([path, json]) => [path.replace(/^.*\/([^/]+)\.json$/, '$1'), json]),
);
export const PLAN_OVERLAY_URL: string = planOverlay;
