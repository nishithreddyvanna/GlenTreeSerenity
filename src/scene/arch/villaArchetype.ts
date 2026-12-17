import * as THREE from 'three';
import type { SizeClass } from '../../types/serenity';
import { GeoBuilder } from './GeoBuilder';
import { T } from './atlas';

const FT = 0.3048;

/** Archetype plot dimensions (frontage × depth) per size class, meters. */
export const ARCHETYPE_DIMS: Record<SizeClass, { W: number; D: number }> = {
  200: { W: (34 + 5 / 12) * FT, D: 52.5 * FT },
  267: { W: 40 * FT, D: 60 * FT },
  300: { W: 45 * FT, D: 60 * FT },
};

export interface VillaArchetype {
  opaque: THREE.BufferGeometry;
  lit: THREE.BufferGeometry;
  rail: THREE.BufferGeometry;
  W: number;
  D: number;
  height: number;
}

const GLASS = '#3C4C5A';
const GLASS_WARM = '#46525A';
const LIGHT_FIXTURE = '#F2E6D2';

/**
 * Procedural G+2 triplex in the Glentree Serenity brochure language.
 * Villa-local frame: plot centred at origin, frontage along X, front (road / car porch) at +Z.
 */
export function buildVillaArchetype(cls: SizeClass, opts: { stairHole?: [number, number, number, number] } = {}): VillaArchetype {
  const { W, D } = ARCHETYPE_DIMS[cls];
  const o = new GeoBuilder(); // opaque, atlas material
  const g = new GeoBuilder(); // lit glass / light fixtures
  const r = new GeoBuilder(); // glass railings

  const big = cls !== 200;
  const sx0 = -W / 2 + 0.75;
  const sx1 = W / 2 - 0.75;
  const frontSet = big ? 5.1 : 4.6;
  const zf = D / 2 - frontSet; // GF front face
  const zr = -D / 2 + 1.5; // rear face
  const porchW = cls === 200 ? 4.9 : cls === 267 ? 5.6 : 5.9;
  const px0 = sx1 - porchW; // porch left edge
  const pd = 5.2; // porch depth behind front face
  const zb = zf - pd; // rear block front face
  const cant = 1.0; // FF cantilever over the porch / GF front

  const yPl = 0.12; // plot top
  const yG = 0.5; // GF finished floor
  const yF = 3.8; // FF floor
  const yS = 7.1; // SF floor
  const yR = 10.4; // SF roof

  /** floor slab, optionally with the staircase opening cut out ([x0, z0, x1, z1]) */
  const slab = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, o2: Parameters<GeoBuilder['boxMinMax']>[6]) => {
    const h = opts.stairHole;
    if (!h) return o.boxMinMax(x0, y0, z0, x1, y1, z1, o2);
    const [hx0, hz0, hx1, hz1] = h;
    if (hz0 > z0) o.boxMinMax(x0, y0, z0, x1, y1, hz0, o2);
    o.boxMinMax(x0, y0, hz1, x1, y1, z1, o2);
    if (hx0 > x0) o.boxMinMax(x0, y0, hz0, hx0, y1, hz1, o2);
    o.boxMinMax(hx1, y0, hz0, x1, y1, hz1, o2);
  };

  // ------------------------------------------------------------------ plot & landscape
  o.boxMinMax(-W / 2, 0, -D / 2, W / 2, yPl, D / 2, { tiles: { py: T.LAWN }, tile: T.CONCRETE, skip: ['ny'] });
  // paver driveway & porch floor
  o.boxMinMax(px0 - 0.15, yPl, zb, sx1 + 0.6, yPl + 0.05, D / 2, { tile: T.PAVER, skip: ['ny'] });
  // walkway to the main door
  o.boxMinMax(px0 - 1.65, yPl, zf, px0 - 0.45, yPl + 0.05, D / 2, { tile: T.PAVER, skip: ['ny'] });
  // side & rear boundary hedges
  o.boxMinMax(-W / 2, yPl, -D / 2, -W / 2 + 0.42, 1.15, D / 2 - 0.6, { tile: T.HEDGE, skip: ['ny'] });
  o.boxMinMax(W / 2 - 0.42, yPl, -D / 2, W / 2, 1.15, zb - 0.3, { tile: T.HEDGE, skip: ['ny'] });
  o.boxMinMax(-W / 2 + 0.42, yPl, -D / 2, W / 2 - 0.42, 1.15, -D / 2 + 0.42, { tile: T.HEDGE, skip: ['ny'] });
  // front stone planter wall + shrubs in the front garden
  o.boxMinMax(-W / 2 + 0.42, yPl, D / 2 - 0.55, px0 - 1.75, 0.72, D / 2 - 0.2, { tile: T.STONE_BEIGE, tiles: { py: T.HEDGE } });
  o.sphere(-W / 2 + 1.6, yPl + 0.2, zf + 2.2, 0.8, 0.7, 0.8, 7, 4, { tile: T.HEDGE, hemi: true });
  o.sphere(-W / 2 + 3.0, yPl + 0.2, zf + 3.1, 0.6, 0.55, 0.6, 7, 4, { tile: T.HEDGE, hemi: true, color: '#E3B8C4' });
  // gate pillar with name plate
  o.boxMinMax(px0 - 1.75, yPl, D / 2 - 0.6, px0 - 1.45, 1.45, D / 2 - 0.15, { tile: T.CHARCOAL });
  g.boxMinMax(px0 - 1.72, 1.2, D / 2 - 0.14, px0 - 1.48, 1.32, D / 2 - 0.12, { color: LIGHT_FIXTURE, glow: 5 });
  // garden uplights
  g.boxMinMax(-W / 2 + 1.0, yPl + 0.5, D / 2 - 0.2, -W / 2 + 1.2, yPl + 0.58, D / 2 - 0.12, { color: LIGHT_FIXTURE, glow: 6 });

  // ------------------------------------------------------------------ plinth
  o.boxMinMax(sx0, yPl, zr, px0, yG, zf, { tile: T.STONE_GREY, skip: ['ny'] });
  o.boxMinMax(px0, yPl, zr, sx1, yG, zb, { tile: T.STONE_GREY, skip: ['ny'] });
  // entrance steps
  o.boxMinMax(px0 - 1.65, yPl, zf, px0 - 0.45, yPl + 0.19, zf + 0.7, { tile: T.STONE_GREY });
  o.boxMinMax(px0 - 1.65, yPl + 0.19, zf, px0 - 0.45, yG, zf + 0.35, { tile: T.STONE_GREY });

  // ------------------------------------------------------------------ ground floor
  // left block — beige ashlar front, stucco sides
  o.boxMinMax(sx0, yG, zr, px0, yF - 0.25, zf, { tile: T.STUCCO, tiles: { pz: T.STONE_BEIGE }, skip: ['ny', 'py'] });
  // rear block behind the car porch
  o.boxMinMax(px0, yG, zr, sx1, yF - 0.25, zb, { tile: T.STUCCO, tiles: { pz: T.STONE_GREY }, skip: ['ny', 'py'] });
  // GF picture window (with charcoal reveal)
  const gw0 = sx0 + 0.6;
  const gw1 = Math.max(gw0 + 1.2, px0 - 2.1);
  g.quadZ(gw0, gw1, yG + 0.45, yF - 0.6, zf + 0.03, { color: GLASS, glow: 1.0 });
  o.boxMinMax(gw0 - 0.12, yF - 0.6, zf, gw1 + 0.12, yF - 0.45, zf + 0.14, { tile: T.CHARCOAL });
  o.boxMinMax(gw0 - 0.12, yG + 0.3, zf, gw1 + 0.12, yG + 0.45, zf + 0.18, { tile: T.CHARCOAL });
  // main door (teak) + door light
  o.boxMinMax(px0 - 1.55, yG, zf, px0 - 0.55, yG + 2.5, zf + 0.06, { tile: T.TEAK });
  g.boxMinMax(px0 - 1.15, yG + 2.62, zf + 0.02, px0 - 0.95, yG + 2.72, zf + 0.12, { color: LIGHT_FIXTURE, glow: 5 });
  // window on the porch back wall
  g.quadZ(px0 + 0.8, sx1 - 0.9, yG + 0.9, yF - 0.7, zb + 0.03, { color: GLASS_WARM, glow: 1.1 });
  // side & rear GF windows
  g.quadX(zr + 1.6, zr + 3.4, yG + 0.9, yF - 0.7, sx0 - 0.02, { color: GLASS, glow: 0.9 }, -1);
  g.quadZ(sx0 + 1.2, sx0 + 3.0, yG + 0.9, yF - 0.7, zr - 0.02, { color: GLASS, glow: 0.8 }, -1);
  if (big) g.quadX(zr + 1.4, zr + 3.0, yG + 0.9, yF - 0.7, sx1 + 0.02, { color: GLASS, glow: 0.9 }, 1);

  // ------------------------------------------------------------------ FF slab (teak soffit + band)
  slab(sx0, yF - 0.25, zr, sx1, yF + 0.08, zf + cant, { tile: T.STUCCO, tiles: { ny: T.TEAK, pz: T.TEAK } });
  o.boxMinMax(sx0 - 0.02, yF - 0.42, zf + cant - 0.12, sx1 + 0.02, yF + 0.2, zf + cant + 0.06, { tile: T.TEAK, skip: ['ny'] });
  // porch ceiling downlights
  for (const fx of [0.3, 0.7])
    for (const fz of [0.3, 0.75]) {
      const x = px0 + porchW * fx;
      const z = zb + (pd + cant) * fz;
      g.boxMinMax(x - 0.14, yF - 0.29, z - 0.14, x + 0.14, yF - 0.25, z + 0.14, { color: LIGHT_FIXTURE, glow: 5 });
    }
  // cove strip under the FF band
  g.boxMinMax(px0 + 0.3, yF - 0.47, zf + cant - 0.3, sx1 - 0.35, yF - 0.42, zf + cant - 0.14, { color: LIGHT_FIXTURE, glow: 3.5 });

  // ------------------------------------------------------------------ first floor
  const ffL1 = px0 + 0.3;
  // left mass — charcoal horizontal stone front
  o.boxMinMax(sx0, yF + 0.08, zr, ffL1, yS - 0.22, zf + cant, { tile: T.STUCCO, tiles: { pz: T.CHARCOAL, px: T.CHARCOAL }, skip: ['ny', 'py'] });
  const fw0 = sx0 + 0.7;
  const fw1 = ffL1 - 0.6;
  g.quadZ(fw0, fw1, yF + 0.75, yS - 0.75, zf + cant + 0.03, { color: GLASS, glow: 1.0 });
  // teak window surround
  o.boxMinMax(fw0 - 0.15, yS - 0.75, zf + cant, fw1 + 0.15, yS - 0.6, zf + cant + 0.25, { tile: T.TEAK });
  o.boxMinMax(fw0 - 0.15, yF + 0.6, zf + cant, fw1 + 0.15, yF + 0.75, zf + cant + 0.25, { tile: T.TEAK });
  // vertical fluted louvers (screen part of the window)
  if (cls !== 267) {
    const lx1 = cls === 200 ? fw0 + (fw1 - fw0) * 0.55 : fw0 + (fw1 - fw0) * 0.42;
    o.boxMinMax(fw0, yF + 0.75, zf + cant + 0.06, lx1, yS - 0.75, zf + cant + 0.2, { tile: T.LOUVER });
  }
  // balcony room behind the glass wall
  o.boxMinMax(ffL1, yF + 0.08, zr, sx1 - 0.35, yS - 0.22, zf - 0.45, { tile: T.STUCCO, skip: ['ny', 'py', 'pz'] });
  g.quadZ(ffL1 + 0.2, sx1 - 0.55, yF + 0.1, yS - 0.45, zf - 0.45, { color: GLASS_WARM, glow: 1.25 });
  for (let x = ffL1 + 1.3; x < sx1 - 0.9; x += 1.4) o.boxMinMax(x - 0.04, yF + 0.08, zf - 0.47, x + 0.04, yS - 0.4, zf - 0.4, { tile: T.CHARCOAL });
  // frameless glass balcony railing (+ slim louver panel on 300)
  r.quadZ(ffL1 + 0.05, sx1 - 0.4, yF + 0.08, yF + 1.15, zf + cant - 0.1, {});
  if (cls === 300) o.boxMinMax(sx1 - 1.8, yF + 0.08, zf + cant - 0.2, sx1 - 0.38, yF + 1.15, zf + cant - 0.06, { tile: T.LOUVER });
  // side windows FF
  g.quadX(zr + 1.6, zr + 3.4, yF + 0.8, yS - 0.7, sx0 - 0.02, { color: GLASS, glow: 0.85 }, -1);
  g.quadX(zf - 3.2, zf - 1.6, yF + 0.8, yS - 0.7, sx0 - 0.02, { color: GLASS, glow: 0.9 }, -1);
  g.quadZ(sx0 + 1.0, sx0 + 2.8, yF + 0.8, yS - 0.7, zr - 0.02, { color: GLASS, glow: 0.8 }, -1);
  g.quadZ(sx1 - 3.0, sx1 - 1.2, yF + 0.8, yS - 0.7, zr - 0.02, { color: GLASS, glow: 0.85 }, -1);

  // ------------------------------------------------------------------ SF floor slab / terrace
  slab(sx0, yS - 0.22, zr, sx1, yS + 0.06, zf + cant, { tile: T.STUCCO, tiles: { py: T.PAVER, ny: T.TEAK } });
  // balcony soffit lights
  for (let x = ffL1 + 0.9; x < sx1 - 0.6; x += 1.6) g.boxMinMax(x - 0.1, yS - 0.26, zf + 0.25, x + 0.1, yS - 0.22, zf + 0.45, { color: LIGHT_FIXTURE, glow: 5 });
  // terrace parapet (left) + glass railing (right)
  o.boxMinMax(sx0, yS + 0.06, zf + cant - 0.24, ffL1, yS + 1.05, zf + cant, { tile: T.STUCCO });
  o.boxMinMax(sx0, yS + 0.06, zf - 0.6, sx0 + 0.22, yS + 1.05, zf + cant, { tile: T.STUCCO });
  r.quadZ(ffL1 + 0.05, sx1 - 0.4, yS + 0.06, yS + 1.1, zf + cant - 0.1, {});

  // ------------------------------------------------------------------ white stucco frame (FF balcony + SF verandah)
  const fz0 = zf - 1.9;
  const fz1 = zf + cant + 0.3;
  o.boxMinMax(sx1 - 0.35, yPl, fz0, sx1 + 0.05, yR + 0.5, fz1, { tile: T.STUCCO });
  o.boxMinMax(ffL1 - 0.05, yF - 0.42, fz0, ffL1 + 0.28, yR + 0.5, fz1, { tile: T.STUCCO });
  o.boxMinMax(ffL1 - 0.05, yR, fz0, sx1 + 0.05, yR + 0.5, fz1, { tile: T.STUCCO, tiles: { ny: T.TEAK } });
  for (let x = ffL1 + 0.8; x < sx1 - 0.5; x += 1.5) g.boxMinMax(x - 0.12, yR - 0.04, zf - 0.2, x + 0.12, yR, zf + 0.6, { color: LIGHT_FIXTURE, glow: 4.5 });

  // ------------------------------------------------------------------ second floor
  // left mass (bedroom / stair) — beige stone front
  o.boxMinMax(sx0, yS + 0.06, zr + 0.3, ffL1, yR - 0.05, zf - 0.65, { tile: T.STUCCO, tiles: { pz: big ? T.STONE_BEIGE : T.CHARCOAL }, skip: ['ny', 'py'] });
  g.quadZ(sx0 + 0.8, ffL1 - 0.8, yS + 0.75, yR - 0.7, zf - 0.62, { color: GLASS_WARM, glow: 1.15 });
  // multipurpose hall at the rear right with glazing onto the verandah
  const hallFront = zf - (big ? 3.6 : 4.2);
  o.boxMinMax(ffL1, yS + 0.06, zr + 0.3, sx1 - 0.35, yR - 0.05, hallFront, { tile: T.STUCCO, skip: ['ny', 'py', 'pz'] });
  g.quadZ(ffL1 + 0.15, sx1 - 0.5, yS + 0.06, yR - 0.35, hallFront, { color: GLASS_WARM, glow: 1.3 });
  g.quadX(zr + 1.2, zr + 2.8, yS + 0.8, yR - 0.7, sx0 - 0.02, { color: GLASS, glow: 0.8 }, -1);
  // SF roof slab with teak soffit overhang
  o.boxMinMax(sx0 - 0.3, yR - 0.05, zr + 0.05, ffL1 + 0.5, yR + 0.32, zf - 0.25, { tile: T.STUCCO, tiles: { ny: T.TEAK, py: T.CONCRETE } });
  o.boxMinMax(ffL1, yR - 0.05, zr + 0.3, sx1 - 0.35, yR + 0.32, hallFront, { tile: T.STUCCO, tiles: { py: T.CONCRETE } });
  g.boxMinMax(sx0 + 0.3, yR - 0.09, zf - 0.55, ffL1 - 0.2, yR - 0.05, zf - 0.35, { color: LIGHT_FIXTURE, glow: 3 });
  // rear terrace parapets
  o.boxMinMax(sx0, yS + 0.06, zr, sx1, yS + 1.0, zr + 0.25, { tile: T.STUCCO });

  // ------------------------------------------------------------------ roof: stair headroom + water tank
  o.boxMinMax(sx0 + 0.4, yR + 0.32, zr + 0.6, sx0 + 3.2, yR + 2.7, zr + 4.3, {
    tile: T.STUCCO,
    tiles: { pz: T.STONE_BEIGE, nx: T.STONE_BEIGE, py: T.CONCRETE },
  });
  o.boxMinMax(sx0 + 3.6, yR + 0.32, zr + 0.8, sx0 + 5.0, yR + 1.5, zr + 2.2, { tile: T.PLAIN, color: '#6B7075' });
  // roof parapet coping
  o.boxMinMax(sx0 - 0.3, yR + 0.32, zf - 0.55, ffL1 + 0.5, yR + 0.62, zf - 0.25, { tile: T.STUCCO });

  // ------------------------------------------------------------------ 300 class: stone pier
  if (cls === 300) {
    o.boxMinMax(sx0 - 0.25, yPl, zf - 0.6, sx0 + 0.35, yS + 1.05, zf + cant + 0.15, { tile: T.STONE_BEIGE });
  }

  const opaque = o.toGeometry({ tile: true, color: true });
  const lit = g.toGeometry({ glow: true, color: true });
  const rail = r.toGeometry({ color: false });
  return { opaque, lit, rail, W, D, height: yR + 2.7 };
}
