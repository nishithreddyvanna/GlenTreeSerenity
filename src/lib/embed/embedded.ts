/**
 * Normal builds load the project data and the master-plan image from /public at runtime.
 * The single-file build (vite.single.config.ts) swaps this module for embedded.single.ts,
 * which packs them into the page.
 */
export const EMBEDDED_DATA: Record<string, unknown> | null = null;
export const PLAN_OVERLAY_URL = '/map/plan_overlay.webp';
