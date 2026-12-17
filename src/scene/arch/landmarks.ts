import * as THREE from 'three';
import type { SerenityData } from '../../types/serenity';
import { GeoBuilder } from './GeoBuilder';
import { T } from './atlas';
import { CLUB_SERENE, FEATURE_WALL } from './layout';
import { SIGN_ROWS } from './textures';

const WHITE = '#F7F4EE';
const GLASS = '#3C4C5A';
const GLASS_WARM = '#46525A';
const FIX = '#F2E6D2';

/** Quad textured with one row of the signage atlas (flipY texture: row 0 at the top). */
function signQuad(s: GeoBuilder, x0: number, x1: number, y0: number, y1: number, z: number, row: number, facing: 1 | -1 = 1) {
  const v0 = 1 - (row + 1) / 4;
  const v1 = 1 - row / 4;
  const c = new THREE.Color(1, 1, 1);
  const base = s.vertexCount;
  const xs = facing === 1 ? [x0, x1, x1, x0] : [x1, x0, x0, x1];
  const us = [0, 1, 1, 0];
  const ys = [y0, y0, y1, y1];
  const vs = [v0, v0, v1, v1];
  for (let i = 0; i < 4; i++) s.vertex(xs[i], ys[i], z, 0, 0, facing, us[i], vs[i], c, 0, 0);
  s.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

export interface LandmarkBuilders {
  o: GeoBuilder; // opaque atlas
  g: GeoBuilder; // lit glass & fixtures
  r: GeoBuilder; // glass railings
  s: GeoBuilder; // signage (atlas uv)
}

// ---------------------------------------------------------------------------------------------
// Club Serene — G+3 (≈19.5 m): glass curtain wall + gold diagrid, grey stone fins, white frame,
// rooftop pergola with cove lighting, CLUB SERENE sign, pool deck.
// ---------------------------------------------------------------------------------------------
function clubSerene({ o, g, r, s }: LandmarkBuilders) {
  const L = [0.3, 5.0, 9.5, 14.0, 18.5];
  const tx0 = -13.5;
  const tx1 = 2.5;
  const tz0 = -13;
  const tz1 = 13;

  // podium + forecourt down to the boulevard
  o.boxMinMax(-13.5, 0, -13, 13.5, 0.3, 13, { tile: T.STONE_GREY, tiles: { py: T.PAVER }, skip: ['ny'] });
  o.boxMinMax(-15.5, 0, 13, 13.5, 0.1, 19.0, { tile: T.PAVER, skip: ['ny'] });
  for (const x of [-14.6, -5.0, 9.5]) o.boxMinMax(x - 1.6, 0.1, 15.6, x + 1.6, 0.75, 16.6, { tile: T.STONE_GREY, tiles: { py: T.HEDGE } });

  // ---- main tower
  // north + east stucco shell (behind glazing on other faces)
  o.boxMinMax(tx0 + 0.6, L[0], tz0, tx1 - 0.2, L[4], tz0 + 0.4, { tile: T.STUCCO, skip: ['ny', 'py'] });
  for (let i = 0; i < 4; i++) {
    g.quadZ(tx0 + 1.6, tx1 - 1.4, L[i] + 1.0, L[i + 1] - 0.9, tz0 - 0.02, { color: GLASS, glow: 0.9 }, -1);
  }
  // south curtain wall (lit) + gold diagrid
  g.quadZ(tx0 + 0.9, tx1 - 0.9, L[0], L[4], tz1 - 0.5, { color: GLASS_WARM, glow: 1.15 });
  const bw = (tx1 - 0.9 - (tx0 + 0.9)) / 4;
  for (let f = 0; f < 4; f++) {
    const y0 = L[f];
    const h = L[f + 1] - L[f];
    for (let m = 0; m < 4; m++) {
      const x0 = tx0 + 0.9 + m * bw;
      const len = Math.hypot(bw, h);
      const ang = Math.atan2(h, bw);
      for (const sgn of [1, -1]) {
        o.frame(x0 + bw / 2, y0 + h / 2, tz1 - 0.3, 0, () => o.box(0, 0, 0, len, 0.16, 0.14, { tile: T.GOLD }), { rotZ: sgn * ang });
      }
    }
  }
  // floor slabs (white bands) and the white C-frame
  for (let i = 1; i < 4; i++) o.boxMinMax(tx0 + 0.9, L[i] - 0.2, tz1 - 0.8, tx1 - 0.9, L[i] + 0.25, tz1 + 0.05, { tile: T.STUCCO, color: WHITE });
  o.boxMinMax(tx0, 0, tz1 - 1.0, tx0 + 0.9, 20.2, tz1 + 0.6, { tile: T.STUCCO, color: WHITE });
  o.boxMinMax(tx1 - 0.9, 0, tz1 - 1.0, tx1, 20.2, tz1 + 0.6, { tile: T.STUCCO, color: WHITE });
  o.boxMinMax(tx0, L[4], tz1 - 1.0, tx1, 20.2, tz1 + 0.6, { tile: T.STUCCO, color: WHITE, tiles: { ny: T.TEAK } });
  signQuad(s, -10.6, -0.4, 18.75, 20.0, tz1 + 0.62, SIGN_ROWS.clubSerene);
  // west face: glazing behind deep grey stone fins
  g.quadX(tz0 + 0.4, tz1 - 1.0, L[0], L[4], tx0 + 0.25, { color: GLASS, glow: 0.95 }, -1);
  for (let z = tz0 + 0.9; z < tz1 - 1.2; z += 1.5) o.boxMinMax(tx0 - 0.55, L[0], z - 0.17, tx0 + 0.25, L[4] + 0.6, z + 0.17, { tile: T.STONE_GREY });
  for (let i = 1; i < 4; i++) o.boxMinMax(tx0 - 0.6, L[i] - 0.2, tz0 + 0.4, tx0 + 0.25, L[i] + 0.2, tz1 - 1.0, { tile: T.STUCCO, color: WHITE });
  // east face above the SE block + beside the pool deck
  g.quadX(tz0 + 0.4, 1.6, L[0], L[4], tx1 - 0.2, { color: GLASS_WARM, glow: 1.05 });
  g.quadX(1.6, tz1 - 1.0, L[2], L[4], tx1 - 0.2, { color: GLASS, glow: 0.95 });
  for (let z = tz0 + 1.2; z < tz1 - 1.2; z += 1.8) o.boxMinMax(tx1 - 0.2, z < 1.6 ? L[0] : L[2], z - 0.15, tx1 + 0.45, L[4] + 0.6, z + 0.15, { tile: T.STONE_GREY });
  // roof: slab, parapet, plant room, roof pergola strip lights
  o.boxMinMax(tx0 + 0.25, L[4] - 0.25, tz0, tx1 - 0.2, L[4] + 0.15, tz1 - 0.5, { tile: T.CONCRETE, skip: ['ny'] });
  o.boxMinMax(tx0 + 0.25, L[4], tz0, tx1 - 0.2, L[4] + 1.0, tz0 + 0.3, { tile: T.STUCCO, color: WHITE });
  o.boxMinMax(tx0 + 3, L[4] + 0.15, tz0 + 1.5, tx0 + 8, L[4] + 2.6, tz0 + 6.5, { tile: T.STUCCO, tiles: { py: T.CONCRETE } });
  // entrance canopy with teak soffit + downlights
  o.boxMinMax(-10, 4.35, 12.6, -1.5, 4.7, 17.8, { tile: T.STUCCO, color: WHITE, tiles: { ny: T.TEAK } });
  for (const x of [-9.4, -2.1]) o.boxMinMax(x - 0.12, 0.3, 17.2, x + 0.12, 4.35, 17.45, { tile: T.CHARCOAL });
  for (let x = -9; x < -2; x += 1.6) for (const z of [14.2, 16.4]) g.boxMinMax(x - 0.15, 4.31, z - 0.15, x + 0.15, 4.35, z + 0.15, { color: FIX, glow: 6 });
  // facade uplights along the frame base
  for (const x of [tx0 + 0.45, tx1 - 0.45]) g.boxMinMax(x - 0.2, 0.3, tz1 + 0.6, x + 0.2, 0.42, tz1 + 0.8, { color: FIX, glow: 8 });
  g.boxMinMax(tx0 + 0.9, L[4] - 0.3, tz1 - 0.2, tx1 - 0.9, L[4] - 0.22, tz1 + 0.5, { color: FIX, glow: 4 });

  // ---- SE block (G+1) with roof terrace pergola
  const sx0 = tx1;
  const sx1 = 13.5;
  const sz0 = 1.6;
  const sz1 = 13;
  o.boxMinMax(sx0, L[0], sz0 + 0.3, sx1, L[2] - 0.3, sz1 - 0.4, { tile: T.STUCCO, tiles: { pz: T.STONE_GREY, px: T.STONE_GREY }, skip: ['ny', 'py', 'nz'] });
  g.quadZ(sx0 + 0.3, sx1 - 0.3, L[0], L[2] - 0.3, sz0 + 0.3, { color: GLASS_WARM, glow: 1.25 }, -1);
  for (let i = 0; i < 2; i++) g.quadZ(sx0 + 1.2, sx1 - 1.2, L[i] + 1.1, L[i + 1] - 0.9, sz1 - 0.38, { color: GLASS, glow: 1.0 });
  for (let x = sx0 + 1.2; x < sx1 - 1; x += 1.1) o.boxMinMax(x - 0.12, L[0], sz1 - 0.4, x + 0.12, L[2] - 0.3, sz1 + 0.15, { tile: T.STONE_GREY });
  o.boxMinMax(sx0, L[2] - 0.3, sz0, sx1 + 0.3, L[2] + 0.15, sz1, { tile: T.STUCCO, color: WHITE, tiles: { py: T.DECK, ny: T.TEAK } });
  r.quadZ(sx0, sx1, L[2] + 0.15, L[2] + 1.2, sz1 - 0.05, {});
  r.quadX(sz0, sz1, L[2] + 0.15, L[2] + 1.2, sx1 + 0.25, {});
  r.quadZ(sx0, sx1, L[2] + 0.15, L[2] + 1.2, sz0 + 0.05, {}, -1);
  // pergola: white posts, teak beams, cove-lit perimeter
  const py = L[2] + 3.1;
  for (const [x, z] of [
    [sx0 + 1.0, sz0 + 1.2],
    [sx1 - 0.8, sz0 + 1.2],
    [sx0 + 1.0, sz1 - 1.0],
    [sx1 - 0.8, sz1 - 1.0],
  ])
    o.boxMinMax(x - 0.18, L[2] + 0.15, z - 0.18, x + 0.18, py, z + 0.18, { tile: T.STUCCO, color: WHITE });
  o.boxMinMax(sx0 + 0.6, py, sz0 + 0.8, sx1 - 0.4, py + 0.35, sz0 + 1.6, { tile: T.STUCCO, color: WHITE });
  o.boxMinMax(sx0 + 0.6, py, sz1 - 1.4, sx1 - 0.4, py + 0.35, sz1 - 0.6, { tile: T.STUCCO, color: WHITE });
  for (let x = sx0 + 0.9; x < sx1 - 0.4; x += 0.55) o.boxMinMax(x - 0.07, py + 0.35, sz0 + 0.8, x + 0.07, py + 0.6, sz1 - 0.6, { tile: T.TEAK });
  g.boxMinMax(sx0 + 0.6, py - 0.06, sz0 + 1.0, sx1 - 0.4, py, sz0 + 1.4, { color: FIX, glow: 6 });
  g.boxMinMax(sx0 + 0.6, py - 0.06, sz1 - 1.2, sx1 - 0.4, py, sz1 - 0.8, { color: FIX, glow: 6 });
  // lounge furniture on the terrace
  for (let i = 0; i < 3; i++) o.boxMinMax(sx0 + 2 + i * 3, L[2] + 0.15, 6.5, sx0 + 3.6 + i * 3, L[2] + 0.6, 8.0, { tile: T.PLAIN, color: '#D9D2C4' });

  // ---- pool deck
  const d = CLUB_SERENE.deck;
  const p = CLUB_SERENE.pool;
  const dy = 0.45;
  o.boxMinMax(d.x0, 0.3, d.z0, p.x0, dy, d.z1, { tile: T.DECK, skip: ['ny'] });
  o.boxMinMax(p.x1, 0.3, d.z0, d.x1, dy, d.z1, { tile: T.DECK, skip: ['ny'] });
  o.boxMinMax(p.x0, 0.3, d.z0, p.x1, dy, p.z0, { tile: T.DECK, skip: ['ny'] });
  o.boxMinMax(p.x0, 0.3, p.z1, p.x1, dy, d.z1, { tile: T.DECK, skip: ['ny'] });
  // coping
  o.boxMinMax(p.x0 - 0.3, dy, p.z0 - 0.3, p.x1 + 0.3, dy + 0.04, p.z0, { tile: T.STONE_BEIGE });
  o.boxMinMax(p.x0 - 0.3, dy, p.z1, p.x1 + 0.3, dy + 0.04, p.z1 + 0.3, { tile: T.STONE_BEIGE });
  o.boxMinMax(p.x0 - 0.3, dy, p.z0, p.x0, dy + 0.04, p.z1, { tile: T.STONE_BEIGE });
  o.boxMinMax(p.x1, dy, p.z0, p.x1 + 0.3, dy + 0.04, p.z1, { tile: T.STONE_BEIGE });
  // basin walls just below the waterline (visible through the water edge)
  o.quadX(p.z0, p.z1, -0.4, dy, p.x0, { tile: T.PLAIN, color: '#7FC6D4' });
  o.quadX(p.z0, p.z1, -0.4, dy, p.x1, { tile: T.PLAIN, color: '#7FC6D4' }, -1);
  // loungers + umbrellas
  for (let i = 0; i < 5; i++) {
    const z = p.z0 + 1.2 + i * 2.2;
    o.frame(d.x0 + 1.9, dy, z, Math.PI / 2, () => {
      o.boxMinMax(-0.35, 0, -0.95, 0.35, 0.32, 0.95, { tile: T.TEAK });
      o.boxMinMax(-0.33, 0.32, -0.9, 0.33, 0.4, 0.4, { tile: T.PLAIN, color: '#F2EFE8' });
      o.frame(0, 0.36, 0.45, 0, () => o.boxMinMax(-0.33, 0, 0, 0.33, 0.08, 0.6, { tile: T.PLAIN, color: '#F2EFE8' }), { rotX: -0.9 });
    });
  }
  for (const z of [p.z0 + 2.3, p.z0 + 6.7]) {
    o.cylinder(d.x0 + 0.7, dy, z, 0.04, 0.04, 2.4, 6, { tile: T.CHARCOAL, caps: false });
    o.cylinder(d.x0 + 0.7, dy + 2.0, z, 0.05, 1.5, 0.5, 10, { tile: T.PLAIN, color: '#EDE6D6', caps: false });
  }
  // pool underwater lights
  for (let z = p.z0 + 1.5; z < p.z1 - 0.5; z += 2.5) {
    g.boxMinMax(p.x0 + 0.01, 0.12, z - 0.15, p.x0 + 0.04, 0.3, z + 0.15, { color: '#BFEFFF', glow: 5 });
    g.boxMinMax(p.x1 - 0.04, 0.12, z - 0.15, p.x1 - 0.01, 0.3, z + 0.15, { color: '#BFEFFF', glow: 5 });
  }
  // deck boundary glass fence
  r.quadX(d.z0, d.z1, dy, dy + 1.2, d.x1 - 0.05, {});
  r.quadZ(d.x0, d.x1, dy, dy + 1.2, d.z0 + 0.05, {}, -1);
}

// ---------------------------------------------------------------------------------------------
// Veranda Pavilion — checkerboard stone, angled fins, gold lit geometric side wall, glass atrium.
// ---------------------------------------------------------------------------------------------
function verandaPavilion({ o, g, r, s }: LandmarkBuilders) {
  const L = [0.3, 5.3, 10.3, 15.3];
  const x0 = -8;
  const x1 = 8;
  const z0 = -11;
  const zf = 6.4; // front of the main mass (atrium in front)
  const az1 = 11;

  o.boxMinMax(-9, 0, -11.5, 9, 0.3, 11.5, { tile: T.STONE_GREY, tiles: { py: T.PAVER }, skip: ['ny'] });
  o.boxMinMax(-6.5, 0, 11.5, 6.5, 0.12, 15.5, { tile: T.PAVER, skip: ['ny'] });
  for (let i = 0; i < 3; i++) o.boxMinMax(-3.2, 0.12 + i * 0.06, 11.5 - i * 0.4, 3.2, 0.18 + i * 0.06, 11.9 - i * 0.4, { tile: T.STONE_GREY });

  // main mass (checker stone sides, stucco rear)
  o.boxMinMax(x0, L[0], z0, x1, L[3], zf, { tile: T.CHECKER, tiles: { nz: T.STUCCO, pz: T.STUCCO }, skip: ['ny', 'py'] });
  for (let i = 0; i < 3; i++) {
    g.quadZ(x0 + 1.2, x1 - 1.2, L[i] + 1.1, L[i + 1] - 1.0, z0 - 0.02, { color: GLASS, glow: 0.9 }, -1);
    o.boxMinMax(x0 - 0.15, L[i + 1] - 0.25, z0 - 0.15, x1 + 0.15, L[i + 1] + 0.2, zf, { tile: T.STUCCO, color: WHITE });
  }
  // parapet + roof
  o.boxMinMax(x0 - 0.15, L[3] - 0.2, z0 - 0.15, x1 + 0.15, L[3] + 0.9, zf, { tile: T.STUCCO, color: WHITE, tiles: { py: T.CONCRETE } });
  // +X face: angled stone fins over glazing
  g.quadX(z0 + 0.5, zf - 0.5, L[0], L[3], x1 + 0.02, { color: GLASS, glow: 0.9 });
  for (let z = z0 + 0.8; z < zf - 0.4; z += 1.45) {
    o.frame(x1 + 0.55, (L[0] + L[3]) / 2, z, 0.62, () => o.box(0, 0, 0, 0.22, L[3] - L[0], 1.3, { tile: T.STONE_GREY }));
  }
  // −X face: gold geometric feature wall with lit triangle pattern
  o.boxMinMax(x0 - 0.35, L[0] + 0.6, z0 + 1.0, x0, L[3] - 0.6, zf - 1.0, { tile: T.GOLD });
  {
    const cz0 = z0 + 1.4;
    const cz1 = zf - 1.4;
    const cy0 = L[0] + 1.0;
    const cy1 = L[3] - 1.0;
    const cols = 5;
    const rows = 5;
    const cw = (cz1 - cz0) / cols;
    const ch = (cy1 - cy0) / rows;
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const zc = cz0 + (i + 0.5) * cw;
        const yc = cy0 + (j + 0.5) * ch;
        const len = Math.hypot(cw, ch);
        const ang = Math.atan2(ch, cw) * ((i + j) % 2 === 0 ? 1 : -1);
        g.frame(x0 - 0.37, yc, zc, Math.PI / 2, () => g.box(0, 0, 0, len, 0.07, 0.04, { color: '#FFD7A0', glow: 3.2 }), { rotZ: ang });
      }
    g.boxMinMax(x0 - 0.42, L[0] + 0.6, z0 + 1.0, x0 - 0.36, L[0] + 0.7, zf - 1.0, { color: FIX, glow: 6 });
  }
  // atrium glass box with mullions
  g.quadZ(-4.5, 4.5, L[0], L[3], az1, { color: GLASS_WARM, glow: 1.35 });
  g.quadX(zf, az1, L[0], L[3], 4.5, { color: GLASS_WARM, glow: 1.2 });
  g.quadX(zf, az1, L[0], L[3], -4.5, { color: GLASS_WARM, glow: 1.2 }, -1);
  for (let x = -4.5; x <= 4.51; x += 1.5) o.boxMinMax(x - 0.06, L[0], az1 - 0.06, x + 0.06, L[3], az1 + 0.1, { tile: T.CHARCOAL });
  for (const y of [L[1], L[2]]) o.boxMinMax(-4.55, y - 0.05, az1 - 0.06, 4.55, y + 0.05, az1 + 0.1, { tile: T.CHARCOAL });
  // atrium mezzanine edges (visible through glass)
  for (const y of [L[1], L[2]]) o.boxMinMax(-4.4, y - 0.3, zf, 4.4, y, zf + 1.8, { tile: T.STUCCO, color: WHITE });
  r.quadZ(-4.3, 4.3, L[1], L[1] + 1.1, zf + 1.8, {});
  r.quadZ(-4.3, 4.3, L[2], L[2] + 1.1, zf + 1.8, {});
  // canopy + sign fascia
  o.boxMinMax(-5.6, L[3], zf - 0.5, 5.6, L[3] + 0.6, az1 + 0.9, { tile: T.STUCCO, color: WHITE, tiles: { ny: T.TEAK } });
  o.boxMinMax(-4.9, L[3] + 0.6, az1 + 0.55, 4.9, 17.3, az1 + 0.85, { tile: T.STUCCO, color: WHITE });
  signQuad(s, -4.5, 4.5, 15.98, 17.1, az1 + 0.87, SIGN_ROWS.verandaPavilion);
  g.boxMinMax(-5.3, L[3] - 0.04, az1 + 0.2, 5.3, L[3], az1 + 0.6, { color: FIX, glow: 6 });
  for (const x of [-3, 0, 3]) g.boxMinMax(x - 0.2, 0.3, az1 + 0.4, x + 0.2, 0.4, az1 + 0.7, { color: FIX, glow: 7 });
}

// ---------------------------------------------------------------------------------------------
// Entrance: security gate (cabin + boom barriers + pillars), entry arch, waterfall feature wall
// ---------------------------------------------------------------------------------------------
function gateComplex({ o, g }: LandmarkBuilders) {
  // island (local X = across the road, local Z = along it, +Z = outward)
  o.boxMinMax(-1.15, 0, -4.2, 1.15, 0.22, 4.2, { tile: T.CONCRETE, tiles: { py: T.PAVER } });
  // cabin
  o.boxMinMax(-0.95, 0.22, -1.6, 0.95, 0.9, 1.6, { tile: T.STONE_GREY });
  o.boxMinMax(-0.95, 0.9, -1.6, -0.75, 2.85, 1.6, { tile: T.STUCCO, color: WHITE });
  o.boxMinMax(0.75, 0.9, -1.6, 0.95, 2.85, 1.6, { tile: T.STUCCO, color: WHITE });
  g.quadX(-1.5, 1.5, 0.95, 2.75, 0.96, { color: GLASS_WARM, glow: 1.4 });
  g.quadX(-1.5, 1.5, 0.95, 2.75, -0.96, { color: GLASS_WARM, glow: 1.4 }, -1);
  g.quadZ(-0.75, 0.75, 0.95, 2.75, 1.61, { color: GLASS_WARM, glow: 1.4 });
  g.quadZ(-0.75, 0.75, 0.95, 2.75, -1.61, { color: GLASS_WARM, glow: 1.4 }, -1);
  o.boxMinMax(-1.5, 2.85, -2.3, 1.5, 3.15, 2.3, { tile: T.STUCCO, color: WHITE, tiles: { ny: T.TEAK } });
  g.boxMinMax(-1.4, 2.81, -2.2, 1.4, 2.85, -1.9, { color: FIX, glow: 6 });
  g.boxMinMax(-1.4, 2.81, 1.9, 1.4, 2.85, 2.2, { color: FIX, glow: 6 });
  // boom barriers (one per carriageway)
  for (const side of [1, -1]) {
    const px = side * 1.45;
    const pz = side * 3.2;
    o.boxMinMax(px - 0.2, 0.22, pz - 0.2, px + 0.2, 1.15, pz + 0.2, { tile: T.PLAIN, color: '#E1B12C' });
    for (let k = 0; k < 7; k++) {
      const a = px + side * (0.15 + k * 0.42);
      const b = a + side * 0.42;
      o.boxMinMax(Math.min(a, b), 0.98, pz - 0.05, Math.max(a, b), 1.08, pz + 0.05, { tile: T.PLAIN, color: k % 2 ? '#F3F3F0' : '#C8352B' });
    }
    g.boxMinMax(px - 0.08, 1.15, pz - 0.08, px + 0.08, 1.25, pz + 0.08, { color: '#FF4B2B', glow: 4 });
  }
  // gate pillars with lanterns (just outside the right-of-way)
  for (const side of [1, -1]) {
    const x = side * 7.0;
    o.boxMinMax(x - 0.65, 0, -0.65, x + 0.65, 4.6, 0.65, { tile: T.STONE_BEIGE });
    o.boxMinMax(x - 0.8, 4.6, -0.8, x + 0.8, 4.85, 0.8, { tile: T.CHARCOAL });
    g.boxMinMax(x - 0.28, 4.85, -0.28, x + 0.28, 5.55, 0.28, { color: '#FFE2B8', glow: 6 });
    o.boxMinMax(x - 0.36, 5.55, -0.36, x + 0.36, 5.68, 0.36, { tile: T.CHARCOAL });
  }
}

function entryArch({ o, g, s }: LandmarkBuilders) {
  for (const side of [1, -1]) {
    const x = side * 7.4;
    o.boxMinMax(x - 0.85, 0, -1.1, x + 0.85, 7.6, 1.1, { tile: T.BASALT });
    o.boxMinMax(x - 1.0, 0, -1.25, x + 1.0, 0.6, 1.25, { tile: T.STONE_GREY });
    g.boxMinMax(x - 0.5, 0.6, 1.25, x + 0.5, 0.7, 1.45, { color: FIX, glow: 8 });
    g.boxMinMax(x - 0.5, 0.6, -1.45, x + 0.5, 0.7, -1.25, { color: FIX, glow: 8 });
  }
  o.boxMinMax(-8.4, 7.6, -1.0, 8.4, 9.5, 1.0, { tile: T.STUCCO, color: WHITE, tiles: { ny: T.TEAK } });
  o.boxMinMax(-8.6, 9.5, -1.15, 8.6, 9.75, 1.15, { tile: T.GOLD });
  signQuad(s, -5.2, 5.2, 7.9, 9.2, 1.02, SIGN_ROWS.arch);
  signQuad(s, -5.2, 5.2, 7.9, 9.2, -1.02, SIGN_ROWS.arch, -1);
  for (let x = -5.5; x <= 5.5; x += 1.8) g.boxMinMax(x - 0.2, 7.56, -0.4, x + 0.2, 7.6, 0.4, { color: FIX, glow: 7 });
}

function featureWall({ o, g, s }: LandmarkBuilders) {
  const W = FEATURE_WALL.wallHalfWidth;
  const H = FEATURE_WALL.wallHeight;
  const p = FEATURE_WALL.pool;
  const f = FEATURE_WALL.fall;
  // basalt wall with a stepped top and a recessed waterfall panel
  o.boxMinMax(-W, 0, -0.9, f.x0 - 0.2, H, 0.6, { tile: T.BASALT });
  o.boxMinMax(-W, H, -0.9, -W + 4.5, H + 0.7, 0.6, { tile: T.BASALT });
  o.boxMinMax(f.x0 - 0.2, 0, -0.9, f.x1 + 0.2, H, 0.45, { tile: T.BASALT, color: '#9A9A9A' });
  o.boxMinMax(f.x1 + 0.2, 0, -0.9, W, H - 0.4, 0.6, { tile: T.BASALT });
  // stainless spill lip
  o.boxMinMax(f.x0 - 0.1, f.top - 0.06, 0.4, f.x1 + 0.1, f.top + 0.06, 0.9, { tile: T.PLAIN, color: '#B9BEC2' });
  // golden backlit lettering + cove line
  signQuad(s, -7.4, 2.2, 2.55, 3.75, 0.62, SIGN_ROWS.featureWall);
  g.boxMinMax(-7.3, 2.35, 0.6, 2.1, 2.42, 0.75, { color: '#FFC27A', glow: 7 });
  g.boxMinMax(-7.3, 3.9, 0.6, 2.1, 3.96, 0.72, { color: '#FFC27A', glow: 4 });
  // pebble-edged reflection pool rim
  o.boxMinMax(p.x0 - 0.5, 0, p.z1, p.x1 + 0.5, 0.48, p.z1 + 0.55, { tile: T.PEBBLE, tiles: { py: T.STONE_GREY } });
  o.boxMinMax(p.x0 - 0.5, 0, p.z0 - 0.15, p.x0, 0.48, p.z1, { tile: T.PEBBLE, tiles: { py: T.STONE_GREY } });
  o.boxMinMax(p.x1, 0, p.z0 - 0.15, p.x1 + 0.5, 0.48, p.z1, { tile: T.PEBBLE, tiles: { py: T.STONE_GREY } });
  o.boxMinMax(p.x0, 0, p.z0, p.x1, 0.3, p.z1, { tile: T.PEBBLE });
  // pool light line + wall uplights
  for (let x = -6.5; x <= 6.5; x += 1.6) g.boxMinMax(x - 0.15, 0.3, p.z1 - 0.12, x + 0.15, 0.4, p.z1 - 0.02, { color: FIX, glow: 6 });
  // uplit bamboo clumps behind the wall ends + ornamental grasses along the rim
  const rnd = (i: number) => (Math.sin(i * 91.7 + 13.1) * 43758.5453) % 1;
  for (const side of [1, -1]) {
    const cx = side * (W + 1.3);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const rr = 0.35 + Math.abs(rnd(i + side * 7)) * 0.55;
      const x = cx + Math.cos(a) * rr;
      const z = -0.2 + Math.sin(a) * rr;
      const h = 5.2 + Math.abs(rnd(i * 3 + side)) * 2.2;
      o.cylinder(x, 0, z, 0.035, 0.05, h, 5, { tile: T.PLAIN, color: '#8C9A42', caps: false });
      o.sphere(x, h - 0.4, z, 0.55, 0.9, 0.55, 6, 4, { tile: T.HEDGE, color: '#A8C070' });
    }
    g.boxMinMax(cx - 0.3, 0, 0.9, cx + 0.3, 0.12, 1.1, { color: FIX, glow: 8 });
    for (let k = 0; k < 6; k++) {
      const x = side * (W - 0.6 - k * 1.1);
      o.sphere(x, 0.45, p.z1 + 1.0, 0.5, 0.55, 0.4, 6, 3, { tile: T.HEDGE, color: '#C9C27A', hemi: true });
    }
  }
}

export interface LandmarkGeos {
  opaque: THREE.BufferGeometry;
  lit: THREE.BufferGeometry;
  rail: THREE.BufferGeometry;
  sign: THREE.BufferGeometry;
}

/** Builds all landmarks into one geometry per material. Skips any that are replaced by a GLB. */
export function buildLandmarks(data: SerenityData, skip: { club: boolean; veranda: boolean; entrance: boolean }): LandmarkGeos {
  const b: LandmarkBuilders = { o: new GeoBuilder(), g: new GeoBuilder(), r: new GeoBuilder(), s: new GeoBuilder() };
  const club = data.clubhouses.find((c) => c.id === 'club-serene');
  const veranda = data.clubhouses.find((c) => c.id === 'veranda-pavilion');
  const e = data.site.entrance;
  const all = [b.o, b.g, b.r, b.s];
  const place = (x: number, z: number, rot: number, fn: () => void) => {
    all.forEach((q) => q.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(1, 1, 1))));
    fn();
    all.forEach((q) => q.pop());
  };
  if (club && !skip.club) place(club.positionXZ[0], club.positionXZ[1], club.rotationY, () => clubSerene(b));
  if (veranda && !skip.veranda) place(veranda.positionXZ[0], veranda.positionXZ[1], veranda.rotationY, () => verandaPavilion(b));
  place(e.gateXZ[0], e.gateXZ[1], e.gateRotationY, () => gateComplex(b));
  place(e.archXZ[0], e.archXZ[1], e.gateRotationY, () => entryArch(b));
  if (!skip.entrance) place(e.featureWallXZ[0], e.featureWallXZ[1], e.featureWallRotationY, () => featureWall(b));
  return {
    opaque: b.o.toGeometry({ tile: true, color: true }),
    lit: b.g.toGeometry({ glow: true, color: true }),
    rail: b.r.toGeometry({ color: false }),
    sign: b.s.toGeometry({ color: false }),
  };
}
