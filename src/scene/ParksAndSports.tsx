import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useData } from '../lib/data';
import type { SerenityData, Vec2 } from '../types/serenity';
import { GeoBuilder } from './arch/GeoBuilder';
import { T } from './arch/atlas';
import { computeParkLayout, type RectFeature } from './arch/layout';
import { skirt } from './arch/roadKit';
import { makeCourtTexture, makeNetTexture } from './arch/textures';
import { acquireArchMaterials, noRaycast, releaseArchMaterials } from './materials/archMaterials';

const FIX = '#F2E6D2';
const WHITE = '#F5F2EA';

/** Court surface quad mapped to one quadrant of the court atlas (flipY: canvas top = v 1). */
function courtTop(c: GeoBuilder, sx: number, sz: number, y: number, q: [number, number]) {
  const u0 = q[0] * 0.5;
  const u1 = u0 + 0.5;
  const v1 = 1 - q[1] * 0.5;
  const v0 = v1 - 0.5;
  const col = new THREE.Color(1, 1, 1);
  const base = c.vertexCount;
  const P: [number, number, number, number][] = [
    [-sx / 2, sz / 2, u0, v0],
    [sx / 2, sz / 2, u1, v0],
    [sx / 2, -sz / 2, u1, v1],
    [-sx / 2, -sz / 2, u0, v1],
  ];
  for (const [x, z, u, v] of P) c.vertex(x, y, z, 0, 1, 0, u, v, col, 0, 0);
  c.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function bench(o: GeoBuilder, x: number, z: number, rot: number, len = 1.8) {
  o.frame(x, 0, z, rot, () => {
    o.boxMinMax(-len / 2, 0.42, -0.22, len / 2, 0.48, 0.22, { tile: T.TEAK });
    o.boxMinMax(-len / 2, 0.48, -0.24, len / 2, 0.86, -0.18, { tile: T.TEAK });
    for (const sx of [-len / 2 + 0.15, len / 2 - 0.15]) o.boxMinMax(sx - 0.05, 0, -0.22, sx + 0.05, 0.42, 0.22, { tile: T.CHARCOAL });
  });
}

function bollard(o: GeoBuilder, g: GeoBuilder, x: number, z: number) {
  o.cylinder(x, 0, z, 0.08, 0.09, 0.85, 6, { tile: T.CHARCOAL });
  g.boxMinMax(x - 0.07, 0.62, z - 0.07, x + 0.07, 0.78, z + 0.07, { color: FIX, glow: 5 });
}

function inFrame(b: GeoBuilder[], f: RectFeature, fn: () => void) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(f.center[0], 0, f.center[1]),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), f.rotationY),
    new THREE.Vector3(1, 1, 1),
  );
  b.forEach((q) => q.push(m));
  fn();
  b.forEach((q) => q.pop());
}

function buildParks(data: SerenityData) {
  const layout = computeParkLayout(data);
  const o = new GeoBuilder(); // atlas
  const g = new GeoBuilder(); // lit
  const c = new GeoBuilder(); // court surfaces
  const n = new GeoBuilder(); // nets
  const all = [o, g, c, n];

  for (const f of layout.features) {
    const [sx, sz] = f.size;
    inFrame(all, f, () => {
      switch (f.kind) {
        case 'badminton':
        case 'volleyball':
        case 'basketball':
        case 'openGym': {
          const q: [number, number] = f.kind === 'badminton' ? [0, 0] : f.kind === 'volleyball' ? [1, 0] : f.kind === 'basketball' ? [0, 1] : [1, 1];
          o.boxMinMax(-sx / 2, 0, -sz / 2, sx / 2, 0.08, sz / 2, { tile: T.CONCRETE, skip: ['ny', 'py'] });
          courtTop(c, sx, sz, 0.08, q);
          if (f.kind === 'badminton' || f.kind === 'volleyball') {
            const netW = f.kind === 'badminton' ? 6.1 : 9.5;
            const top = f.kind === 'badminton' ? 1.55 : 2.43;
            const bot = f.kind === 'badminton' ? 0.79 : 1.43;
            for (const s of [1, -1]) o.cylinder(0, 0.08, s * (netW / 2 + 0.25), 0.04, 0.04, top + 0.05, 6, { tile: T.PLAIN, color: '#D8D8D8' });
            n.quadX(-netW / 2, netW / 2, bot, top, 0, {});
            o.boxMinMax(-0.02, top - 0.05, -netW / 2, 0.02, top, netW / 2, { tile: T.PLAIN, color: '#FFFFFF' });
            // perimeter fence posts for the volleyball court
          }
          if (f.kind === 'basketball') {
            const zb = -sz / 2 + 0.5;
            o.boxMinMax(-0.12, 0, zb - 1.0, 0.12, 3.35, zb - 0.76, { tile: T.PLAIN, color: '#2B3E57' });
            o.boxMinMax(-0.12, 3.05, zb - 0.9, 0.12, 3.2, zb + 0.6, { tile: T.PLAIN, color: '#2B3E57' });
            o.boxMinMax(-0.9, 2.9, zb + 0.6, 0.9, 3.95, zb + 0.66, { tile: T.PLAIN, color: '#F4F4F4' });
            o.cylinder(0, 3.05, zb + 0.9, 0.24, 0.24, 0.03, 10, { tile: T.PLAIN, color: '#E0582A', caps: false });
          }
          if (f.kind === 'openGym') {
            // pull-up / parallel bars, benches, cross trainers
            for (const [x, h] of [
              [-3.2, 2.3],
              [-2.0, 2.0],
            ] as [number, number][]) {
              for (const z of [-0.8, 0.8]) o.boxMinMax(x - 0.05, 0.08, z - 0.05, x + 0.05, h, z + 0.05, { tile: T.PLAIN, color: '#2F6E9C' });
              o.boxMinMax(x - 0.04, h - 0.08, -0.85, x + 0.04, h, 0.85, { tile: T.PLAIN, color: '#C9CED4' });
            }
            for (let i = 0; i < 3; i++) {
              const x = 0.4 + i * 1.5;
              o.boxMinMax(x - 0.3, 0.08, -2.4, x + 0.3, 0.55, -1.2, { tile: T.PLAIN, color: '#2F6E9C' });
              o.boxMinMax(x - 0.08, 0.55, -2.4, x + 0.08, 1.45, -2.2, { tile: T.PLAIN, color: '#2F6E9C' });
            }
            for (let i = 0; i < 3; i++) bench(o, -2.5 + i * 2.6, 2.6, 0, 1.2);
            // shade sail
            o.frame(0, 3.2, 0, 0, () => o.boxMinMax(-4.5, -0.02, -3.5, 4.5, 0.02, 3.5, { tile: T.PLAIN, color: '#EDE7DA' }), { rotX: 0.08 });
            for (const [x, z] of [
              [-4.4, -3.4],
              [4.4, -3.4],
              [-4.4, 3.4],
              [4.4, 3.4],
            ])
              o.cylinder(x, 0, z, 0.06, 0.07, 3.4, 6, { tile: T.PLAIN, color: '#9BA3AA' });
          }
          // court lights (4 poles)
          for (const [x, z] of [
            [-sx / 2 - 0.4, -sz / 2 - 0.4],
            [sx / 2 + 0.4, -sz / 2 - 0.4],
            [-sx / 2 - 0.4, sz / 2 + 0.4],
            [sx / 2 + 0.4, sz / 2 + 0.4],
          ] as [number, number][]) {
            if (f.kind === 'openGym') continue;
            o.cylinder(x, 0, z, 0.07, 0.09, 6.5, 6, { tile: T.CHARCOAL });
            g.boxMinMax(x - 0.3, 6.4, z - 0.15, x + 0.3, 6.6, z + 0.15, { color: FIX, glow: 6 });
          }
          break;
        }
        case 'cricket': {
          o.boxMinMax(-sx / 2, 0, -sz / 2 + 0.4, sx / 2, 0.06, sz / 2 - 0.4, { tile: T.PLAIN, color: '#4E8247' });
          o.boxMinMax(-sx / 2 + 2, 0.06, -1.0, -sx / 2 + 2.08, 0.065, 1.0, { tile: T.PLAIN, color: '#FFFFFF' });
          o.boxMinMax(sx / 2 - 2.08, 0.06, -1.0, sx / 2 - 2, 0.065, 1.0, { tile: T.PLAIN, color: '#FFFFFF' });
          for (let x = -sx / 2; x <= sx / 2 + 0.01; x += sx / 6)
            for (const z of [-sz / 2, sz / 2]) o.cylinder(x, 0, z, 0.04, 0.05, 3.4, 5, { tile: T.PLAIN, color: '#8E9499' });
          o.boxMinMax(-sx / 2, 3.34, -sz / 2 - 0.03, sx / 2, 3.4, -sz / 2 + 0.03, { tile: T.PLAIN, color: '#8E9499' });
          o.boxMinMax(-sx / 2, 3.34, sz / 2 - 0.03, sx / 2, 3.4, sz / 2 + 0.03, { tile: T.PLAIN, color: '#8E9499' });
          n.quadZ(-sx / 2, sx / 2, 0, 3.4, sz / 2, {});
          n.quadZ(-sx / 2, sx / 2, 0, 3.4, -sz / 2, {}, -1);
          n.flatQuad(
            [
              [-sx / 2, -sz / 2],
              [sx / 2, -sz / 2],
              [sx / 2, sz / 2],
              [-sx / 2, sz / 2],
            ],
            3.4,
            {},
          );
          n.quadX(-sz / 2, sz / 2, 0, 3.4, -sx / 2, {}, -1);
          break;
        }
        case 'stage': {
          o.cylinder(0, 0, 0, 3.0, 3.1, 0.55, 20, { tile: T.STONE_GREY, color: '#E6E1D6' });
          o.cylinder(0, 0.55, 0, 2.85, 2.85, 0.02, 20, { tile: T.DECK });
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            g.boxMinMax(Math.cos(a) * 3.05 - 0.08, 0.1, Math.sin(a) * 3.05 - 0.08, Math.cos(a) * 3.05 + 0.08, 0.22, Math.sin(a) * 3.05 + 0.08, { color: FIX, glow: 6 });
          }
          break;
        }
        case 'coveredStage': {
          o.boxMinMax(-sx / 2, 0, -sz / 2, sx / 2, 0.9, sz / 2, { tile: T.STONE_GREY, tiles: { py: T.DECK } });
          for (let i = 0; i < 3; i++) o.boxMinMax(-2, 0, sz / 2 + i * 0.35, 2, 0.9 - (i + 1) * 0.3, sz / 2 + (i + 1) * 0.35, { tile: T.STONE_GREY });
          o.boxMinMax(-sx / 2, 0.9, -sz / 2, sx / 2, 5.0, -sz / 2 + 0.3, { tile: T.TEAK });
          for (const x of [-sx / 2 + 0.3, sx / 2 - 0.3]) for (const z of [-sz / 2 + 0.3, sz / 2 - 0.4]) o.boxMinMax(x - 0.2, 0.9, z - 0.2, x + 0.2, 5.2, z + 0.2, { tile: T.STUCCO, color: WHITE });
          o.frame(0, 5.25, 0, 0, () => o.boxMinMax(-sx / 2 - 0.6, 0, -sz / 2 - 0.4, sx / 2 + 0.6, 0.35, sz / 2 + 0.8, { tile: T.STUCCO, color: WHITE, tiles: { ny: T.TEAK } }), { rotX: -0.06 });
          for (let x = -sx / 2 + 1; x < sx / 2; x += 2) g.boxMinMax(x - 0.15, 5.18, -0.15, x + 0.15, 5.22, 0.15, { color: FIX, glow: 7 });
          g.boxMinMax(-sx / 2 + 0.4, 0.9, -sz / 2 + 0.31, sx / 2 - 0.4, 1.0, -sz / 2 + 0.36, { color: FIX, glow: 5 });
          break;
        }
        case 'seating': {
          for (let i = 0; i < 5; i++) {
            const a = -0.9 + i * 0.45;
            bench(o, Math.sin(a) * 2.8, Math.cos(a) * 2.8 - 1.2, a + Math.PI);
          }
          o.cylinder(0, 0, -1.2, 0.9, 1.0, 0.5, 14, { tile: T.STONE_BEIGE, tiles: {} });
          o.sphere(0, 0.5, -1.2, 0.8, 0.6, 0.8, 8, 4, { tile: T.HEDGE, hemi: true, color: '#E7A6B8' });
          break;
        }
        case 'pergola': {
          o.boxMinMax(-sx / 2 - 0.5, 0, -sz / 2 - 0.5, sx / 2 + 0.5, 0.08, sz / 2 + 0.5, { tile: T.PAVER });
          for (const x of [-sx / 2, 0, sx / 2]) for (const z of [-sz / 2, sz / 2]) o.boxMinMax(x - 0.15, 0.08, z - 0.15, x + 0.15, 2.9, z + 0.15, { tile: T.STUCCO, color: WHITE });
          for (const z of [-sz / 2, sz / 2]) o.boxMinMax(-sx / 2 - 0.3, 2.9, z - 0.12, sx / 2 + 0.3, 3.15, z + 0.12, { tile: T.TEAK });
          for (let x = -sx / 2; x <= sx / 2 + 0.01; x += 0.5) o.boxMinMax(x - 0.06, 3.15, -sz / 2 - 0.4, x + 0.06, 3.35, sz / 2 + 0.4, { tile: T.TEAK });
          for (const z of [-sz / 2, sz / 2]) g.boxMinMax(-sx / 2, 2.84, z - 0.06, sx / 2, 2.9, z + 0.06, { color: FIX, glow: 5 });
          bench(o, -1.2, 0, 0, 2);
          bench(o, 1.2, 0, Math.PI, 2);
          break;
        }
        case 'deck': {
          o.boxMinMax(-sx / 2, 0, -sz / 2, sx / 2, 0.75, sz / 2, { tile: T.CONCRETE, tiles: { py: T.DECK } });
          for (let i = 0; i < 3; i++) o.boxMinMax(-1, 0, sz / 2 + i * 0.3, 1, 0.75 - (i + 1) * 0.25, sz / 2 + (i + 1) * 0.3, { tile: T.DECK });
          for (let x = -sx / 2; x <= sx / 2 + 0.01; x += 1) {
            o.boxMinMax(x - 0.05, 0.75, -sz / 2, x + 0.05, 1.8, -sz / 2 + 0.1, { tile: T.TEAK });
          }
          o.boxMinMax(-sx / 2, 1.75, -sz / 2, sx / 2, 1.85, -sz / 2 + 0.12, { tile: T.TEAK });
          for (const sgn of [1, -1]) o.boxMinMax(sgn * sx / 2 - 0.06, 0.75, -sz / 2, sgn * sx / 2 + 0.06, 1.85, sz / 2, { tile: T.TEAK });
          g.boxMinMax(-sx / 2, 0.66, sz / 2, sx / 2, 0.72, sz / 2 + 0.04, { color: FIX, glow: 5 });
          break;
        }
        case 'seniorSeating': {
          o.boxMinMax(-sx / 2, 0, -sz / 2, sx / 2, 0.08, sz / 2, { tile: T.PAVER });
          bench(o, 0, -0.6, 0, 2.2);
          bench(o, -1.8, 0.6, Math.PI / 2, 1.6);
          bench(o, 1.8, 0.6, -Math.PI / 2, 1.6);
          for (const x of [-sx / 2 + 0.2, sx / 2 - 0.2]) for (const z of [-sz / 2 + 0.2, sz / 2 - 0.2]) o.boxMinMax(x - 0.08, 0.08, z - 0.08, x + 0.08, 2.7, z + 0.08, { tile: T.CHARCOAL });
          o.boxMinMax(-sx / 2 - 0.2, 2.7, -sz / 2 - 0.2, sx / 2 + 0.2, 2.82, sz / 2 + 0.2, { tile: T.STUCCO, color: WHITE, tiles: { ny: T.TEAK } });
          g.boxMinMax(-0.3, 2.66, -0.3, 0.3, 2.7, 0.3, { color: FIX, glow: 6 });
          break;
        }
        case 'stoneBand': {
          o.boxMinMax(-sx / 2, 0, -sz / 2, sx / 2, 0.45, sz / 2, { tile: T.STONE_BEIGE, tiles: { py: T.STONE_GREY } });
          g.boxMinMax(-sx / 2, 0.05, sz / 2, sx / 2, 0.1, sz / 2 + 0.03, { color: FIX, glow: 3 });
          break;
        }
        case 'play': {
          o.boxMinMax(-sx / 2, 0, -sz / 2, sx / 2, 0.07, sz / 2, { tile: T.PLAIN, color: '#C8573E' });
          o.cylinder(-2.4, 0.07, 1.2, 1.6, 1.6, 0.005, 16, { tile: T.PLAIN, color: '#3A8DBA' });
          // slide tower + slide
          o.boxMinMax(1.4, 0.07, -2.2, 2.6, 1.6, -1.0, { tile: T.PLAIN, color: '#E5B23A' });
          o.boxMinMax(1.3, 1.6, -2.3, 2.7, 1.7, -0.9, { tile: T.PLAIN, color: '#2E7D5B' });
          o.frame(2.0, 0.85, 0.6, 0, () => o.box(0, 0, 0, 0.7, 0.06, 3.3, { tile: T.PLAIN, color: '#D2463A' }), { rotX: 0.5 });
          // swings
          for (const x of [-3.4, -1.6]) {
            o.frame(x, 0, -2.0, 0, () => o.box(0, 1.1, 0, 0.08, 2.3, 0.08, { tile: T.PLAIN, color: '#2B3E57' }), { rotZ: 0.18 });
          }
          o.boxMinMax(-3.6, 2.2, -2.06, -1.4, 2.28, -1.94, { tile: T.PLAIN, color: '#2B3E57' });
          for (const x of [-3.0, -2.0]) o.boxMinMax(x - 0.25, 0.5, -2.1, x + 0.25, 0.56, -1.9, { tile: T.PLAIN, color: '#E5B23A' });
          // climbing dome + see-saw
          o.sphere(-2.4, 0.07, 1.2, 1.2, 1.1, 1.2, 10, 4, { tile: T.PLAIN, color: '#E9C34F', hemi: true });
          o.frame(2.4, 0.4, 2.0, 0, () => o.box(0, 0, 0, 3.0, 0.08, 0.3, { tile: T.PLAIN, color: '#3A8DBA' }), { rotZ: 0.12 });
          o.boxMinMax(2.3, 0.07, 1.9, 2.5, 0.38, 2.1, { tile: T.PLAIN, color: '#2B3E57' });
          break;
        }
        default:
          break;
      }
    });
  }

  // amphitheatre tiers facing the stage (07)
  const amph = layout.amphitheatre;
  if (amph) {
    const segs = 18;
    amph.radii.forEach((r0, i) => {
      const r1 = r0 + 1.15;
      const top = 0.42 * (i + 1);
      const pts: Vec2[] = [];
      for (let k = 0; k <= segs; k++) {
        const a = amph.facingAngle - amph.halfArc + (2 * amph.halfArc * k) / segs;
        pts.push([amph.focus[0] + Math.cos(a) * r1, amph.focus[1] + Math.sin(a) * r1]);
      }
      for (let k = segs; k >= 0; k--) {
        const a = amph.facingAngle - amph.halfArc + (2 * amph.halfArc * k) / segs;
        pts.push([amph.focus[0] + Math.cos(a) * r0, amph.focus[1] + Math.sin(a) * r0]);
      }
      o.prism(pts, 0, top, { tile: T.STONE_BEIGE, sideTile: T.STONE_GREY });
      // step-edge LED lines
      for (let k = 1; k < segs; k += 3) {
        const a = amph.facingAngle - amph.halfArc + (2 * amph.halfArc * k) / segs;
        const x = amph.focus[0] + Math.cos(a) * (r0 - 0.02);
        const z = amph.focus[1] + Math.sin(a) * (r0 - 0.02);
        g.boxMinMax(x - 0.12, top - 0.12, z - 0.12, x + 0.12, top - 0.06, z + 0.12, { color: FIX, glow: 4 });
      }
    });
  }

  // Sahavas water-feature basin rim + central sculpture
  if (layout.sahavasWater) {
    const wc = layout.sahavasWater;
    const rim: Vec2[] = [];
    for (let i = 0; i < 28; i++) {
      const t = (i / 28) * Math.PI * 2;
      const x = Math.cos(t) * wc.radius;
      const z = Math.sin(t) * wc.radius * 0.75;
      const c = Math.cos(0.3);
      const s = Math.sin(0.3);
      rim.push([wc.center[0] + x * c + z * s, wc.center[1] - x * s + z * c]);
    }
    for (let i = 0; i < rim.length; i++) {
      const a = rim[i];
      const b = rim[(i + 1) % rim.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const mx = (a[0] + b[0]) / 2;
      const mz = (a[1] + b[1]) / 2;
      const ul = Math.hypot(mx - wc.center[0], mz - wc.center[1]) || 1;
      const ux = (mx - wc.center[0]) / ul;
      const uz = (mz - wc.center[1]) / ul;
      o.frame(mx + ux * 0.17, 0, mz + uz * 0.17, Math.atan2(-(b[1] - a[1]), b[0] - a[0]), () =>
        o.box(0, 0.17, 0, L + 0.08, 0.34, 0.36, { tile: T.STONE_BEIGE, skip: ['ny'] }),
      );
    }
    o.cylinder(wc.center[0], 0.2, wc.center[1], 0.25, 0.45, 1.3, 8, { tile: T.BASALT });
    g.boxMinMax(wc.center[0] - 0.5, 0.24, wc.center[1] - 0.06, wc.center[0] + 0.5, 0.29, wc.center[1] + 0.06, { color: '#BFEFFF', glow: 6 });
  }

  // mounds & stepping stones
  for (const m of layout.mounds) o.sphere(m.center[0], -0.05, m.center[1], m.radius, 1.1, m.radius * 0.8, 12, 4, { tile: T.LAWN, hemi: true, color: '#B9D39A' });
  for (const s of layout.steppingStones) o.cylinder(s[0], 0, s[1], 0.42, 0.45, 0.09, 9, { tile: T.STONE_GREY });

  // pathways (raised paver slabs with low kerbs) + bollard lights
  for (const p of layout.pathways) {
    const hw = p.width / 2;
    o.ribbon(p.pts, 0.07, hw, hw, { tile: T.PAVER, color: '#E9DCC8' });
    skirt(o, p.pts, hw, 0, 0.07, false, { tile: T.STONE_GREY });
    skirt(o, p.pts, -hw, 0, 0.07, false, { tile: T.STONE_GREY });
    let acc = 0;
    for (let i = 1; i < p.pts.length; i++) {
      const a = p.pts[i - 1];
      const b = p.pts[i];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      acc += L;
      if (acc > 11) {
        acc = 0;
        const nx = (b[1] - a[1]) / L;
        const nz = -(b[0] - a[0]) / L;
        bollard(o, g, b[0] + nx * (hw + 0.35), b[1] + nz * (hw + 0.35));
      }
    }
  }

  return {
    opaque: o.toGeometry({ tile: true, color: true }),
    lit: g.toGeometry({ glow: true, color: true }),
    courts: c.toGeometry({ color: false }),
    nets: n.toGeometry({ color: false }),
  };
}

/** All five parks' hardscape, sports courts, nets, amphitheatre, stages, play area, mounds and paths (4 draws). */
export function ParksAndSports() {
  const data = useData();
  const mats = useMemo(() => acquireArchMaterials(), []);
  useEffect(() => () => releaseArchMaterials(), [mats]);
  const geos = useMemo(() => buildParks(data), [data]);
  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose());
    },
    [geos],
  );
  const own = useMemo(() => {
    const courtTex = makeCourtTexture();
    const netTex = makeNetTexture();
    netTex.repeat.set(1 / 0.45, 1 / 0.45);
    const court = new THREE.MeshStandardMaterial({ map: courtTex, roughness: 0.78, envMapIntensity: 0.7 });
    const net = new THREE.MeshStandardMaterial({ map: netTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9, color: '#f0f0f0' });
    return { courtTex, netTex, court, net };
  }, []);
  useEffect(
    () => () => {
      own.courtTex.dispose();
      own.netTex.dispose();
      own.court.dispose();
      own.net.dispose();
    },
    [own],
  );

  return (
    <group name="parks-and-sports">
      <mesh geometry={geos.opaque} material={mats.arch} castShadow receiveShadow raycast={noRaycast} />
      <mesh geometry={geos.lit} material={mats.lit} raycast={noRaycast} />
      <mesh geometry={geos.courts} material={own.court} receiveShadow raycast={noRaycast} />
      <mesh geometry={geos.nets} material={own.net} raycast={noRaycast} />
    </group>
  );
}
