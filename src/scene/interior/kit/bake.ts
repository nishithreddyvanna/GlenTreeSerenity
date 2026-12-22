import * as THREE from 'three';
import type { GeoBuilder, PrimOpts } from '../../arch/GeoBuilder';
import type { BakeLight, Box2 } from './ctx';

/**
 * Baked interior lighting and contact shading.
 *
 * Big surfaces (floors, walls, ceilings) are emitted as subdivided grids so per-vertex light
 * reads as soft pools under downlights and scallops on walls. Each room bakes only its own
 * lights, so light never leaks through walls.
 */

const _c = new THREE.Color();

/**
 * Subdivided quad: origin p0, edge vectors du, dv (metres), facing n, cell ≈ step. `uvBase` is the
 * metre UV of p0; uv advance along du / dv. `ao(i, j)` (0..1 grid coords) darkens vertex colour.
 */
export function plane(
  b: GeoBuilder,
  p0: [number, number, number],
  du: [number, number, number],
  dv: [number, number, number],
  n: [number, number, number],
  opts: PrimOpts,
  step = 0.4,
  uvBase: [number, number] = [0, 0],
  ao?: (s: number, t: number) => number,
) {
  const lu = Math.hypot(...du);
  const lv = Math.hypot(...dv);
  if (lu < 1e-3 || lv < 1e-3) return;
  const nu = Math.max(1, Math.round(lu / step));
  const nv = Math.max(1, Math.round(lv / step));
  const base = b.vertexCount;
  const tile = opts.tile ?? 0;
  const glow = opts.glow ?? 0;
  const col = new THREE.Color(opts.color ?? 0xffffff);
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const s = i / nu;
      const t = j / nv;
      const k = ao ? ao(s, t) : 1;
      _c.copy(col).multiplyScalar(k);
      b.vertex(p0[0] + du[0] * s + dv[0] * t, p0[1] + du[1] * s + dv[1] * t, p0[2] + du[2] * s + dv[2] * t, n[0], n[1], n[2], uvBase[0] + lu * s, uvBase[1] + lv * t, _c, tile, glow);
    }
  // du × dv vs n decides the winding
  const cx = du[1] * dv[2] - du[2] * dv[1];
  const cy = du[2] * dv[0] - du[0] * dv[2];
  const cz = du[0] * dv[1] - du[1] * dv[0];
  const flip = cx * n[0] + cy * n[1] + cz * n[2] < 0;
  const row = nu + 1;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = base + j * row + i;
      if (!flip) b.indices.push(a, a + 1, a + row + 1, a, a + row + 1, a + row);
      else b.indices.push(a, a + row + 1, a + 1, a, a + row, a + row + 1);
    }
}

/** Baked warm light for vertices [start, end) of a builder from the given lights. */
export function bakeLights(b: GeoBuilder, out: number[], start: number, end: number, lights: BakeLight[], ambient: number) {
  const P = b.positions;
  const N = b.normals;
  for (let v = start; v < end; v++) {
    const px = P[v * 3];
    const py = P[v * 3 + 1];
    const pz = P[v * 3 + 2];
    const nx = N[v * 3];
    const ny = N[v * 3 + 1];
    const nz = N[v * 3 + 2];
    // room bounce: floors and ceilings catch a little more inter-reflected light than walls
    let sum = ambient * (1.0 + 0.12 * Math.abs(ny));
    for (const L of lights) {
      const dx = L.x - px;
      const dy = L.y - py;
      const dz = L.z - pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      const d = Math.sqrt(d2) || 1e-3;
      let ndl = (nx * dx + ny * dy + nz * dz) / d;
      // half-wrap so edges facing away still get some bounce
      ndl = Math.max(0, ndl * 0.85 + 0.15);
      let spot = 1;
      if (L.kind === 'down') {
        const c = dy / d; // cos of angle below the fixture
        spot = c <= 0.05 ? 0.06 : 0.06 + 0.94 * Math.pow(Math.min(1, (c - 0.05) / 0.75), 0.7);
      }
      sum += (L.i * ndl * spot) / (1 + d2 / (L.r * L.r));
    }
    out[v] = Math.min(2.2, sum);
  }
}

/** Darken floor vertices near walls and under / around furniture footprints (contact shading). */
export function floorShade(b: GeoBuilder, start: number, end: number, inner: Box2, feet: Box2[]) {
  const P = b.positions;
  const Cl = b.colors;
  for (let v = start; v < end; v++) {
    const x = P[v * 3];
    const z = P[v * 3 + 2];
    const dw = Math.min(x - inner.x0, inner.x1 - x, z - inner.z0, inner.z1 - z);
    let k = 0.8 + 0.2 * smooth(Math.max(0, dw) / 0.35);
    for (const f of feet) {
      const ex = Math.max(f.x0 - x, 0, x - f.x1);
      const ez = Math.max(f.z0 - z, 0, z - f.z1);
      const e = Math.hypot(ex, ez);
      if (e < 0.3) k *= 0.62 + 0.38 * smooth(e / 0.3);
    }
    Cl[v * 3] *= k;
    Cl[v * 3 + 1] *= k;
    Cl[v * 3 + 2] *= k;
  }
}

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
