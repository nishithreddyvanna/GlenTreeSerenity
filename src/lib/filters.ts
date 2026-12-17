import type { VillaFilters, VillaRecord } from '../types/serenity';

export const EMPTY_FILTERS: VillaFilters = {
  sizeClasses: [],
  bhk: [],
  facing: [],
  status: [],
  search: '',
};

/** Parses "15", "15, 22", "120-130" into a predicate. Returns null when the query is empty/invalid. */
export function parseVillaSearch(query: string): ((n: number) => boolean) | null {
  const q = query.trim();
  if (!q) return null;
  const parts = q.split(/[\s,]+/).filter(Boolean);
  const tests: ((n: number) => boolean)[] = [];
  for (const p of parts) {
    const range = /^#?(\d+)\s*[-–]\s*(\d+)$/.exec(p);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      tests.push((n) => n >= Math.min(a, b) && n <= Math.max(a, b));
      continue;
    }
    const single = /^#?(\d+)$/.exec(p);
    if (single) {
      const v = Number(single[1]);
      tests.push((n) => n === v);
    }
  }
  if (!tests.length) return () => false;
  return (n) => tests.some((t) => t(n));
}

export function villaMatches(v: VillaRecord, f: VillaFilters, searchTest = parseVillaSearch(f.search)): boolean {
  if (f.sizeClasses.length && !f.sizeClasses.includes(v.sizeClass)) return false;
  if (f.bhk.length && !f.bhk.includes(v.bhk)) return false;
  if (f.facing.length && !f.facing.includes(v.facing)) return false;
  if (f.status.length && !f.status.includes(v.status)) return false;
  if (searchTest && !searchTest(v.villaNumber)) return false;
  return true;
}

export function filtersActive(f: VillaFilters): boolean {
  return !!(f.sizeClasses.length || f.bhk.length || f.facing.length || f.status.length || f.search.trim());
}

/** Set of villa numbers matching the filters (all villas when no filter is active). */
export function matchingVillaSet(villas: VillaRecord[], f: VillaFilters): Set<number> {
  const test = parseVillaSearch(f.search);
  const out = new Set<number>();
  for (const v of villas) if (villaMatches(v, f, test)) out.add(v.villaNumber);
  return out;
}
