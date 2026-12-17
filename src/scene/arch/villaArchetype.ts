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
  // (its ashlar front is drawn round the entrance opening below)
  o.boxMinMax(sx0, yG, zr, px0, yF - 0.25, zf, { tile: T.STUCCO, skip: ['ny', 'py', 'pz'] });
  // rear block behind the car porch
  o.boxMinMax(px0, yG, zr, sx1, yF - 0.25, zb, { tile: T.STUCCO, tiles: { pz: T.STONE_GREY }, skip: ['ny', 'py'] });
  // GF picture window (with charcoal reveal)
  const gw0 = sx0 + 0.6;
  const gw1 = Math.max(gw0 + 1.2, px0 - 2.1);
  g.quadZ(gw0, gw1, yG + 0.45, yF - 0.6, zf + 0.03, { color: GLASS, glow: 1.0 });
  o.boxMinMax(gw0 - 0.12, yF - 0.6, zf, gw1 + 0.12, yF - 0.45, zf + 0.14, { tile: T.CHARCOAL });
  o.boxMinMax(gw0 - 0.12, yG + 0.3, zf, gw1 + 0.12, yG + 0.45, zf + 0.18, { tile: T.CHARCOAL });
  // entrance: a tall opening in the ashlar front, a projecting charcoal portal and a grooved teak
  // pivot door with a full-height brass pull (the visited villa's stands open, see ActiveVilla)
  {
    const E = mainEntrance(cls);
    const stone = { tile: T.STONE_BEIGE };
    o.quadZ(sx0, E.x0, yG, yF - 0.25, zf, stone);
    o.quadZ(E.x1, px0, yG, yF - 0.25, zf, stone);
    o.quadZ(E.x0, E.x1, yG + E.h, yF - 0.25, zf, stone);
    const fr = 0.12;
    const zb0 = zf - 0.07; // portal reveal reaches the interior lining
    const zb1 = zf + 0.18;
    const portal = { tile: T.CHARCOAL };
    o.boxMinMax(E.x0 - fr, yG, zb0, E.x0, yG + E.h + fr, zb1, portal);
    o.boxMinMax(E.x1, yG, zb0, E.x1 + fr, yG + E.h + fr, zb1, portal);
    o.boxMinMax(E.x0, yG + E.h, zb0, E.x1, yG + E.h + fr, zb1, portal);
    // warm downlight strip in the portal head
    g.boxMinMax(E.x0 + 0.15, yG + E.h - 0.012, zf + 0.04, E.x1 - 0.15, yG + E.h, zf + 0.12, { color: LIGHT_FIXTURE, glow: 6 });
    // the door stands open on every villa (pivoted 0.3 m in from its left edge, turned into the foyer)
    const D = openMainDoor(cls);
    o.frame(D.pivot[0], yG, D.pivot[2], D.angle, () => pivotDoorLeaf(o, -D.off, 0, -0.035, E.x1 - E.x0, E.h));
    // a warm foyer behind it (the visited villa draws its real interior instead, see ActiveVilla)
    const V = vestibule(cls);
    const wall = { tile: T.STUCCO };
    o.boxMinMax(V.x0, yG, V.z0, V.x1, yG + V.h, V.z0 + 0.05, wall);
    o.boxMinMax(V.x0, yG, V.z0, V.x0 + 0.05, yG + V.h, V.z1, wall);
    o.boxMinMax(V.x1 - 0.05, yG, V.z0, V.x1, yG + V.h, V.z1, wall);
    o.boxMinMax(V.x0, yG + V.h - 0.05, V.z0, V.x1, yG + V.h, V.z1, { tile: T.TEAK });
    o.boxMinMax(V.x0, yG - 0.02, V.z0, V.x1, yG + 0.005, V.z1, { tile: T.STONE_BEIGE });
    g.boxMinMax((V.x0 + V.x1) / 2 - 0.2, yG + 1.7, V.z0 + 0.05, (V.x0 + V.x1) / 2 + 0.2, yG + 2.1, V.z0 + 0.09, { color: LIGHT_FIXTURE, glow: 3 });
  }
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
  // SF roof slab with teak soffit overhang (the visited villa's has the stair opening)
  const rt = roofTerraceLayout(cls);
  const roofSlab = (x0: number, z0: number, x1: number, z1: number, o2: Parameters<GeoBuilder['boxMinMax']>[6]) => {
    const h = opts.stairHole;
    const y0 = yR - 0.05;
    const y1 = yR + 0.32;
    if (!h || h[0] >= x1 || h[2] <= x0 || h[1] >= z1 || h[3] <= z0) return o.boxMinMax(x0, y0, z0, x1, y1, z1, o2);
    const [hx0, hz0, hx1, hz1] = h;
    if (hz0 > z0) o.boxMinMax(x0, y0, z0, x1, y1, hz0, o2);
    o.boxMinMax(x0, y0, hz1, x1, y1, z1, o2);
    if (hx0 > x0) o.boxMinMax(x0, y0, hz0, hx0, y1, hz1, o2);
    o.boxMinMax(hx1, y0, hz0, x1, y1, hz1, o2);
  };
  roofSlab(sx0 - 0.3, zr + 0.05, ffL1 + 0.5, zf - 0.25, { tile: T.STUCCO, tiles: { ny: T.TEAK, py: T.PAVER } });
  roofSlab(ffL1, zr + 0.3, sx1 - 0.35, hallFront, { tile: T.STUCCO, tiles: { py: T.PAVER } });
  g.boxMinMax(sx0 + 0.3, yR - 0.09, zf - 0.55, ffL1 - 0.2, yR - 0.05, zf - 0.35, { color: LIGHT_FIXTURE, glow: 3 });
  // rear terrace parapets
  o.boxMinMax(sx0, yS + 0.06, zr, sx1, yS + 1.0, zr + 0.25, { tile: T.STUCCO });

  // ------------------------------------------------------------------ roof terrace
  const yD = yR + 0.32; // deck (paver finish on the slab)
  const yP = yD + 1.05; // parapet / railing top
  const coping = { tile: T.STONE_GREY };
  /** solid stucco parapet with a stone coping */
  const parapet = (x0: number, z0: number, x1: number, z1: number) => {
    o.boxMinMax(x0, yD, z0, x1, yP - 0.05, z1, { tile: T.STUCCO });
    o.boxMinMax(x0 - 0.03, yP - 0.05, z0 - 0.03, x1 + 0.03, yP, z1 + 0.03, coping);
  };
  /** front edge: stucco upstand + frameless glass + slim teak handrail */
  const glassRail = (x0: number, x1: number, z0: number, z1: number) => {
    o.boxMinMax(x0, yD, z0, x1, yD + 0.15, z1, { tile: T.STUCCO });
    const zm = (z0 + z1) / 2;
    r.quadZ(x0 + 0.02, x1 - 0.02, yD + 0.15, yP - 0.06, zm, {});
    o.boxMinMax(x0, yP - 0.06, zm - 0.04, x1, yP, zm + 0.04, { tile: T.TEAK });
  };
  const L = rt.left;
  const R = rt.hall;
  parapet(L.x0, L.z0, L.x0 + 0.15, L.z1 - 0.15); // left side
  parapet(L.x0, L.z0, L.x1, L.z0 + 0.15); // rear (left block)
  parapet(L.x1 - 0.15, L.z0, L.x1, R.z0 + 0.15); // rear step to the hall roof
  parapet(L.x1, R.z0, R.x1, R.z0 + 0.15); // rear (hall roof)
  parapet(R.x1 - 0.15, R.z0, R.x1, R.z1); // right side
  parapet(rt.edgeX - 0.15, R.z1 - 0.15, rt.edgeX, L.z1 - 0.15); // over the verandah
  glassRail(L.x0, rt.edgeX, L.z1 - 0.15, L.z1); // front
  glassRail(rt.edgeX, R.x1 - 0.15, R.z1 - 0.15, R.z1); // looking down onto the verandah
  // stair headroom: a walled box round the staircase with a door onto the terrace
  {
    const H = rt.headroom;
    const yT = yD + 2.45;
    const wall = { tile: T.STUCCO, tiles: { pz: T.STONE_BEIGE, nx: T.STONE_BEIGE } };
    o.boxMinMax(H.x0, yD, H.z0, H.x0 + 0.15, yT, H.z1, wall);
    o.boxMinMax(H.x1 - 0.15, yD, H.z0, H.x1, yT, H.z1, wall);
    o.boxMinMax(H.x0 + 0.15, yD, H.z0, H.x1 - 0.15, yT, H.z0 + 0.15, wall);
    const d = rt.door;
    o.boxMinMax(H.x0 + 0.15, yD, H.z1 - 0.15, d.x0, yT, H.z1, wall);
    o.boxMinMax(d.x1, yD, H.z1 - 0.15, H.x1 - 0.15, yT, H.z1, wall);
    o.boxMinMax(d.x0, yD + 2.15, H.z1 - 0.15, d.x1, yT, H.z1, wall);
    // flat roof with a thin teak fascia and a light over the door
    o.boxMinMax(H.x0 - 0.1, yT, H.z0 - 0.1, H.x1 + 0.1, yT + 0.18, H.z1 + 0.25, { tile: T.STUCCO, tiles: { pz: T.TEAK, ny: T.TEAK } });
    g.boxMinMax(d.x0 + 0.3, yT - 0.05, H.z1 + 0.05, d.x1 - 0.3, yT, H.z1 + 0.2, { color: LIGHT_FIXTURE, glow: 4 });
    // teak door leaf (closed; the visited villa swaps it for an open one)
    o.boxMinMax(d.x0, yD, H.z1 - 0.06, d.x1, yD + 2.13, H.z1, { tile: T.TEAK });
  }
  // water tank on its plinth
  o.boxMinMax(rt.tank.x0, yD, rt.tank.z0, rt.tank.x1, yD + 1.2, rt.tank.z1, { tile: T.PLAIN, color: '#6B7075' });
  // teak pergola over the hall roof, on charcoal posts
  {
    const P = rt.pergola;
    const yB = yD + 2.45;
    for (const [x, z] of [
      [P.x0, P.z0],
      [P.x1, P.z0],
      [P.x0, P.z1],
      [P.x1, P.z1],
    ])
      o.boxMinMax(x - 0.06, yD, z - 0.06, x + 0.06, yB, z + 0.06, { tile: T.CHARCOAL });
    for (const z of [P.z0, P.z1]) o.boxMinMax(P.x0 - 0.2, yB, z - 0.05, P.x1 + 0.2, yB + 0.16, z + 0.05, { tile: T.TEAK });
    const n = Math.max(4, Math.round((P.x1 - P.x0) / 0.45));
    for (let i = 0; i <= n; i++) {
      const x = P.x0 + ((P.x1 - P.x0) * i) / n;
      o.boxMinMax(x - 0.03, yB + 0.16, P.z0 - 0.25, x + 0.03, yB + 0.26, P.z1 + 0.25, { tile: T.TEAK });
    }
    // timber deck under it
    o.boxMinMax(P.x0 - 0.3, yD, P.z0 - 0.3, P.x1 + 0.3, yD + 0.025, P.z1 + 0.3, { tile: T.DECK, skip: ['ny'] });
  }
  // planters with hedges along the parapets
  for (const b of rt.planters) {
    o.boxMinMax(b.x0, yD, b.z0, b.x1, yD + 0.45, b.z1, { tile: T.STONE_GREY });
    o.sphere((b.x0 + b.x1) / 2, yD + 0.45, (b.z0 + b.z1) / 2, (b.x1 - b.x0) / 2, 0.35, (b.z1 - b.z0) / 2, 7, 4, { tile: T.HEDGE, hemi: true });
  }

  // ------------------------------------------------------------------ 300 class: stone pier
  if (cls === 300) {
    o.boxMinMax(sx0 - 0.25, yPl, zf - 0.6, sx0 + 0.35, yS + 1.05, zf + cant + 0.15, { tile: T.STONE_BEIGE });
  }

  const opaque = o.toGeometry({ tile: true, color: true });
  const lit = g.toGeometry({ glow: true, color: true });
  const rail = r.toGeometry({ color: false });
  return { opaque, lit, rail, W, D, height: yR + 0.32 + 2.63 };
}

type Rect2 = { x0: number; z0: number; x1: number; z1: number };

/** main entrance opening on the GF front (villa-local; matches interior/plan.ts doorX ± 0.5) */
export function mainEntrance(cls: SizeClass) {
  const { W } = ARCHETYPE_DIMS[cls];
  const sx1 = W / 2 - 0.75;
  const porchW = cls === 200 ? 4.9 : cls === 267 ? 5.6 : 5.9;
  const px0 = sx1 - porchW;
  return { x0: px0 - 1.55, x1: px0 - 0.55, h: 2.6 };
}

/** the main door standing open: pivot (villa-local, at the GF level) and turn about it */
export function openMainDoor(cls: SizeClass) {
  const E = mainEntrance(cls);
  const off = 0.3;
  const zf = ARCHETYPE_DIMS[cls].D / 2 - (cls !== 200 ? 5.1 : 4.6);
  return { off, angle: 1.4, pivot: [E.x0 + off, 0.5, zf - 0.035] as [number, number, number], zf };
}

/** the small foyer box seen through the open door of a villa that is not being visited */
export function vestibule(cls: SizeClass) {
  const E = mainEntrance(cls);
  const { zf } = openMainDoor(cls);
  return { x0: E.x0 - 0.5, x1: E.x1 + 0.5, z0: zf - 2.2, z1: zf - 0.08, h: 2.95 };
}

/**
 * Modern pivot door leaf: teak with fine horizontal grooves and a full-height brass pull bar on
 * both faces. Spans x0..x0+w, y0..y0+h, its slab z0..z0+0.07 (pulls stand off either face).
 */
export function pivotDoorLeaf(o: GeoBuilder, x0: number, y0: number, z0: number, w: number, h: number) {
  const t = 0.07;
  o.boxMinMax(x0, y0, z0, x0 + w, y0 + h, z0 + t, { tile: T.TEAK });
  for (let y = y0 + 0.32; y < y0 + h - 0.2; y += 0.32) {
    o.boxMinMax(x0 + 0.03, y, z0 + t, x0 + w - 0.03, y + 0.012, z0 + t + 0.004, { tile: T.CHARCOAL });
    o.boxMinMax(x0 + 0.03, y, z0 - 0.004, x0 + w - 0.03, y + 0.012, z0, { tile: T.CHARCOAL });
  }
  const px = x0 + w - 0.16;
  for (const [za, zb, zs0, zs1] of [
    [z0 + t + 0.045, z0 + t + 0.075, z0 + t, z0 + t + 0.045],
    [z0 - 0.075, z0 - 0.045, z0 - 0.045, z0],
  ]) {
    o.boxMinMax(px - 0.02, y0 + 0.45, za, px + 0.02, y0 + h - 0.45, zb, { tile: T.GOLD });
    for (const y of [y0 + 0.6, y0 + h - 0.6]) o.boxMinMax(px - 0.012, y - 0.012, zs0, px + 0.012, y + 0.012, zs1, { tile: T.GOLD });
  }
}

/**
 * Roof terrace layout of an archetype (villa-local): the two roof slabs, the stair headroom round
 * the staircase (the same stair rect as interior/plan.ts) with its door, the water tank, pergola and
 * planters. Shared by the shell (drawn on every villa) and the visited villa's interior (walking
 * collisions, furniture, hotspots).
 */
export function roofTerraceLayout(cls: SizeClass) {
  const { W, D } = ARCHETYPE_DIMS[cls];
  const big = cls !== 200;
  const sx0 = -W / 2 + 0.75;
  const sx1 = W / 2 - 0.75;
  const zf = D / 2 - (big ? 5.1 : 4.6);
  const zr = -D / 2 + 1.5;
  const porchW = cls === 200 ? 4.9 : cls === 267 ? 5.6 : 5.9;
  const px0 = sx1 - porchW;
  const zb = zf - 5.2;
  const ffL1 = px0 + 0.3;
  const hallFront = zf - (big ? 3.6 : 4.2);
  // staircase (interior/plan.ts)
  const zR = zr + 0.3;
  const sw = 2.5;
  const zh0 = zR + Math.min(4.2, zb - zR - 1.1);
  const stair: Rect2 = { x0: sx0, z0: zR, x1: sx0 + sw, z1: zh0 };
  const left: Rect2 = { x0: sx0 - 0.3, z0: zr + 0.05, x1: ffL1 + 0.5, z1: zf - 0.25 };
  const hall: Rect2 = { x0: ffL1, z0: zr + 0.3, x1: sx1 - 0.35, z1: hallFront };
  /** inner edge of the terrace over the verandah (clear of the stucco frame's top) */
  const edgeX = ffL1 - 0.05;
  const headroom: Rect2 = { x0: stair.x0 - 0.15, z0: stair.z0 - 0.15, x1: stair.x1 + 0.15, z1: stair.z1 + 0.15 };
  const xl = sx0 + sw / 4;
  const door = { x0: xl - 0.45, x1: xl + 0.45 };
  const tank: Rect2 = { x0: headroom.x1 + 0.35, z0: zr + 0.45, x1: Math.min(headroom.x1 + 1.55, edgeX - 0.3), z1: zr + 1.65 };
  // pergola over the hall roof, set in from its parapets
  const pz0 = hall.z0 + 0.75;
  const pergola: Rect2 = { x0: hall.x0 + 0.6, z0: pz0, x1: hall.x1 - 0.75, z1: Math.min(hall.z1 - 0.9, pz0 + 3.2) };
  // planters: along the left parapet in front of the headroom, and the hall roof's right parapet
  const planters: Rect2[] = [];
  const pl = (x0: number, z0: number, x1: number, z1: number) => {
    if (x1 - x0 > 0.3 && z1 - z0 > 0.3) planters.push({ x0, z0, x1, z1 });
  };
  for (let z = headroom.z1 + 0.6; z + 0.9 < left.z1 - 0.5; z += 1.6) pl(left.x0 + 0.15, z, left.x0 + 0.65, z + 0.9);
  pl(hall.x1 - 0.65, pergola.z1 + 0.3, hall.x1 - 0.15, Math.min(hall.z1 - 0.3, pergola.z1 + 1.3));
  return { stair, left, hall, edgeX, headroom, door, tank, pergola, planters, deckY: 10.4 + 0.32 };
}
