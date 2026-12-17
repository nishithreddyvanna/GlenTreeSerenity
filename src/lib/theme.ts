import type { AmenityCategory, VillaStatus } from '../types/serenity';

/** Glentree Serenity HUD palette. Tailwind equivalents: navy, gold, ivory, slate-warm (see index.css). */
export const BRAND = {
  navy: '#0B1636',
  navyDeep: '#070E24',
  gold: '#C9A86A',
  goldSoft: '#E3CB98',
  ivory: '#F8F6F2',
  slate: '#94A3B8',
} as const;

export const STATUS_COLORS: Record<VillaStatus, string> = {
  available: '#10B981',
  hold: '#F59E0B',
  sold: '#64748B',
};

export const STATUS_LABELS: Record<VillaStatus, string> = {
  available: 'Available',
  hold: 'On Hold',
  sold: 'Sold',
};

export const AMENITY_CATEGORY_COLORS: Record<AmenityCategory, string> = {
  entrance: '#C9A86A',
  landscape: '#6FA35B',
  social: '#E3CB98',
  sports: '#E05A6D',
  kids: '#F2B84B',
  wellness: '#7FA7A2',
  water: '#5BB4D9',
};

export const fmtInt = (n: number) => n.toLocaleString('en-IN');
