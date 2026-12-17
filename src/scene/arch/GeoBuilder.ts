import * as THREE from 'three';
import type { Vec2 } from '../../types/serenity';

/**
 * Lightweight procedural geometry accumulator. Every primitive is appended into flat arrays
 * so a whole building / district becomes ONE BufferGeometry per material (one draw call).
 *
 * Attributes produced:
 *   position, normal
 *   uv     — surface coordinates in METERS (pre-transform), used for tiling textures
 *   color  — per-vertex tint (white by default)
 *   aTile  — atlas tile index (see atlas.ts) for the shared architectural material
 *   aGlow  — emissive weight for the lit-glass / lighting material
 */
export type FaceKey = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';

export interface PrimOpts {
  tile?: number;
  /** per-face tile overrides */
  tiles?: Partial<Record<FaceKey, number>>;
  color?: THREE.ColorRepresentation;
  glow?: number;
  /** faces to omit (e.g. hidden bottoms) */
  skip?: FaceKey[];
}

const FACES: { key: FaceKey; n: [number, number, number]; a: [number, number, number]; b: [number, number, number] }[] = [
  { key: 'px', n: [1, 0, 0], a: [0, 0, -1], b: [0, 1, 0] },
  { key: 'nx', n: [-1, 0, 0], a: [0, 0, 1], b: [0, 1, 0] },
  { key: 'py', n: [0, 1, 0], a: [1, 0, 0], b: [0, 0, -1] },
  { key: 'ny', n: [0, -1, 0], a: [1, 0, 0], b: [0, 0, 1] },
  { key: 'pz', n: [0, 0, 1], a: [1, 0, 0], b: [0, 1, 0] },
  { key: 'nz', n: [0, 0, -1], a: [-1, 0, 0], b: [0, 1, 0] },
];

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

export class GeoBuilder {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];
  tiles: number[] = [];
  glows: number[] = [];
  indices: number[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  private normalMatrix = new THREE.Matrix3();

  get vertexCount() {
    return this.positions.length / 3;
  }

  private get matrix() {
    return this.stack[this.stack.length - 1];
  }

  /** Push a transform (applied to everything until pop). */
  push(m: THREE.Matrix4): this {
    this.stack.push(this.matrix.clone().multiply(m));
    this.normalMatrix.getNormalMatrix(this.matrix);
    return this;
  }

  pop(): this {
    if (this.stack.length > 1) this.stack.pop();
    this.normalMatrix.getNormalMatrix(this.matrix);
    return this;
  }

  /** Run fn with a translate + rotate(Y) (+ optional X/Z rotation & scale) frame pushed. */
  frame(x: number, y: number, z: number, rotY: number, fn: () => void, extra?: { rotX?: number; rotZ?: number; scale?: [number, number, number] }) {
    _e.set(extra?.rotX ?? 0, rotY, extra?.rotZ ?? 0, 'YXZ');
    _q.setFromEuler(_e);
    _s.set(...(extra?.scale ?? [1, 1, 1]));
    _m.compose(new THREE.Vector3(x, y, z), _q, _s);
    this.push(_m.clone());
    fn();
    this.pop();
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, color: THREE.Color, tile: number, glow: number): number {
    _p.set(x, y, z).applyMatrix4(this.matrix);
    _n.set(nx, ny, nz).applyMatrix3(this.normalMatrix).normalize();
    this.positions.push(_p.x, _p.y, _p.z);
    this.normals.push(_n.x, _n.y, _n.z);
    this.uvs.push(u, v);
    this.colors.push(color.r, color.g, color.b);
    this.tiles.push(tile);
    this.glows.push(glow);
    return this.positions.length / 3 - 1;
  }

  private colorOf(opts?: PrimOpts): THREE.Color {
    return _c.set(opts?.color ?? 0xffffff).clone();
  }

  /** Axis-aligned (in the current frame) box from center + size. */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, opts: PrimOpts = {}): this {
    const color = this.colorOf(opts);
    const glow = opts.glow ?? 0;
    const h = [sx / 2, sy / 2, sz / 2];
    for (const f of FACES) {
      if (opts.skip?.includes(f.key)) continue;
      const tile = opts.tiles?.[f.key] ?? opts.tile ?? 0;
      const center = [cx + f.n[0] * h[0], cy + f.n[1] * h[1], cz + f.n[2] * h[2]];
      const ha = Math.abs(f.a[0]) * h[0] + Math.abs(f.a[1]) * h[1] + Math.abs(f.a[2]) * h[2];
      const hb = Math.abs(f.b[0]) * h[0] + Math.abs(f.b[1]) * h[1] + Math.abs(f.b[2]) * h[2];
      const base = this.vertexCount;
      const corners: [number, number][] = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
      for (const [sa, sb] of corners) {
        const x = center[0] + f.a[0] * ha * sa + f.b[0] * hb * sb;
        const y = center[1] + f.a[1] * ha * sa + f.b[1] * hb * sb;
        const z = center[2] + f.a[2] * ha * sa + f.b[2] * hb * sb;
        const u = x * f.a[0] + y * f.a[1] + z * f.a[2];
        const v = x * f.b[0] + y * f.b[1] + z * f.b[2];
        this.vertex(x, y, z, f.n[0], f.n[1], f.n[2], u, v, color, tile, glow);
      }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return this;
  }

  /** Box from min/max corners. */
  boxMinMax(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, opts: PrimOpts = {}): this {
    return this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), opts);
  }

  /** Vertical quad facing +Z in the current frame (x span, y span) at depth z. */
  quadZ(x0: number, x1: number, y0: number, y1: number, z: number, opts: PrimOpts = {}, facing: 1 | -1 = 1): this {
    const color = this.colorOf(opts);
    const tile = opts.tile ?? 0;
    const glow = opts.glow ?? 0;
    const base = this.vertexCount;
    const xs = facing === 1 ? [x0, x1, x1, x0] : [x1, x0, x0, x1];
    const ys = [y0, y0, y1, y1];
    for (let i = 0; i < 4; i++) this.vertex(xs[i], ys[i], z, 0, 0, facing, facing * xs[i], ys[i], color, tile, glow);
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    return this;
  }

  /** Vertical quad facing +X in the current frame (z span, y span) at x. */
  quadX(z0: number, z1: number, y0: number, y1: number, x: number, opts: PrimOpts = {}, facing: 1 | -1 = 1): this {
    const color = this.colorOf(opts);
    const tile = opts.tile ?? 0;
    const glow = opts.glow ?? 0;
    const base = this.vertexCount;
    const zs = facing === 1 ? [z1, z0, z0, z1] : [z0, z1, z1, z0];
    const ys = [y0, y0, y1, y1];
    for (let i = 0; i < 4; i++) this.vertex(x, ys[i], zs[i], facing, 0, 0, -facing * zs[i], ys[i], color, tile, glow);
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    return this;
  }

  /** Horizontal quad (facing +Y) from 4 XZ corners (any winding). */
  flatQuad(pts: Vec2[], y: number, opts: PrimOpts = {}): this {
    const color = this.colorOf(opts);
    const tile = opts.tile ?? 0;
    const glow = opts.glow ?? 0;
    const base = this.vertexCount;
    for (const [x, z] of pts) this.vertex(x, y, z, 0, 1, 0, x, -z, color, tile, glow);
    // ensure upward winding
    const [a, b, c] = pts;
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (cross < 0) this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else this.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    return this;
  }

  /** Flat polygon (triangulated) facing +Y at height y. */
  polygon(pts: Vec2[], y: number, opts: PrimOpts = {}): this {
    const color = this.colorOf(opts);
    const tile = opts.tile ?? 0;
    const glow = opts.glow ?? 0;
    const contour = pts.map(([x, z]) => new THREE.Vector2(x, z));
    if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    const base = this.vertexCount;
    for (const p of contour) this.vertex(p.x, y, p.y, 0, 1, 0, p.x, -p.y, color, tile, glow);
    // contour is CCW in (x,z); with +Y up that faces down, so flip each triangle
    for (const [a, b, c] of tris) this.indices.push(base + a, base + c, base + b);
    return this;
  }

  /** Extruded polygon slab between y0 and y1 (top + sides, optional bottom). */
  prism(pts: Vec2[], y0: number, y1: number, opts: PrimOpts & { bottom?: boolean; sideTile?: number } = {}): this {
    this.polygon(pts, y1, opts);
    const color = this.colorOf(opts);
    const tile = opts.sideTile ?? opts.tile ?? 0;
    const glow = opts.glow ?? 0;
    const contour = pts.map(([x, z]) => new THREE.Vector2(x, z));
    if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
    let run = 0;
    for (let i = 0; i < contour.length; i++) {
      const a = contour[i];
      const b = contour[(i + 1) % contour.length];
      const len = a.distanceTo(b);
      if (len < 1e-5) continue;
      // outward normal for CCW (x,z) contour
      const nx = (b.y - a.y) / len;
      const nz = -(b.x - a.x) / len;
      const base = this.vertexCount;
      this.vertex(a.x, y0, a.y, nx, 0, nz, run, y0, color, tile, glow);
      this.vertex(b.x, y0, b.y, nx, 0, nz, run + len, y0, color, tile, glow);
      this.vertex(b.x, y1, b.y, nx, 0, nz, run + len, y1, color, tile, glow);
      this.vertex(a.x, y1, a.y, nx, 0, nz, run, y1, color, tile, glow);
      // CCW contour in x/z with outward normal → winding check
      this.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
      run += len;
    }
    if (opts.bottom) {
      const tris = THREE.ShapeUtils.triangulateShape(contour, []);
      const base = this.vertexCount;
      for (const p of contour) this.vertex(p.x, y0, p.y, 0, -1, 0, p.x, p.y, color, tile, glow);
      for (const [a, b, c] of tris) this.indices.push(base + a, base + b, base + c);
    }
    return this;
  }

  /** Cylinder / cone along +Y. */
  cylinder(cx: number, cy: number, cz: number, rTop: number, rBot: number, h: number, segs = 8, opts: PrimOpts & { caps?: boolean } = {}): this {
    const color = this.colorOf(opts);
    const tile = opts.tile ?? 0;
    const glow = opts.glow ?? 0;
    const base = this.vertexCount;
    const slope = (rBot - rTop) / h;
    for (let i = 0; i <= segs; i++) {
      const t = (i / segs) * Math.PI * 2;
      const cs = Math.cos(t);
      const sn = Math.sin(t);
      const nl = Math.hypot(1, slope);
      const u = t * Math.max(rTop, rBot);
      this.vertex(cx + cs * rBot, cy, cz + sn * rBot, cs / nl, slope / nl, sn / nl, u, cy, color, tile, glow);
      this.vertex(cx + cs * rTop, cy + h, cz + sn * rTop, cs / nl, slope / nl, sn / nl, u, cy + h, color, tile, glow);
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 2;
      this.indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
    if (opts.caps !== false && rTop > 0) {
      const c0 = this.vertex(cx, cy + h, cz, 0, 1, 0, cx, -cz, color, tile, glow);
      const ring = this.vertexCount;
      for (let i = 0; i <= segs; i++) {
        const t = (i / segs) * Math.PI * 2;
        const x = cx + Math.cos(t) * rTop;
        const z = cz + Math.sin(t) * rTop;
        this.vertex(x, cy + h, z, 0, 1, 0, x, -z, color, tile, glow);
      }
      for (let i = 0; i < segs; i++) this.indices.push(c0, ring + i + 1, ring + i);
    }
    return this;
  }

  /** Low-poly sphere / ellipsoid (for mounds, foliage blobs). */
  sphere(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, wSegs = 10, hSegs = 6, opts: PrimOpts & { hemi?: boolean } = {}): this {
    const color = this.colorOf(opts);
    const tile = opts.tile ?? 0;
    const glow = opts.glow ?? 0;
    const base = this.vertexCount;
    const maxPhi = opts.hemi ? Math.PI / 2 : Math.PI;
    for (let j = 0; j <= hSegs; j++) {
      const phi = (j / hSegs) * maxPhi;
      for (let i = 0; i <= wSegs; i++) {
        const th = (i / wSegs) * Math.PI * 2;
        const nx = Math.sin(phi) * Math.cos(th);
        const ny = Math.cos(phi);
        const nz = Math.sin(phi) * Math.sin(th);
        const x = cx + nx * rx;
        const y = cy + ny * ry;
        const z = cz + nz * rz;
        this.vertex(x, y, z, nx / rx, ny / ry, nz / rz, th * rx, phi * ry, color, tile, glow);
      }
    }
    const row = wSegs + 1;
    for (let j = 0; j < hSegs; j++) {
      for (let i = 0; i < wSegs; i++) {
        const a = base + j * row + i;
        this.indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
      }
    }
    return this;
  }

  /** Flat ribbon along a polyline (facing +Y), mitred joins. Width split by offsets [left, right]. */
  ribbon(pts: Vec2[], y: number, offL: number, offR: number, opts: PrimOpts & { closed?: boolean } = {}): this {
    const color = this.colorOf(opts);
    const tile = opts.tile ?? 0;
    const glow = opts.glow ?? 0;
    const n = pts.length;
    const closed = !!opts.closed;
    if (n < 2) return this;
    const normals: Vec2[] = [];
    for (let i = 0; i < n; i++) {
      const prev = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
      const next = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      const cur = pts[i];
      let d1x = cur[0] - prev[0];
      let d1z = cur[1] - prev[1];
      let d2x = next[0] - cur[0];
      let d2z = next[1] - cur[1];
      const l1 = Math.hypot(d1x, d1z) || 1;
      const l2 = Math.hypot(d2x, d2z) || 1;
      d1x /= l1; d1z /= l1; d2x /= l2; d2z /= l2;
      if (!closed && i === 0) { d1x = d2x; d1z = d2z; }
      if (!closed && i === n - 1) { d2x = d1x; d2z = d1z; }
      // left normal (x,z) of direction (dx,dz) is (dz, -dx)
      const n1: Vec2 = [d1z, -d1x];
      const n2: Vec2 = [d2z, -d2x];
      let mx = n1[0] + n2[0];
      let mz = n1[1] + n2[1];
      const ml = Math.hypot(mx, mz) || 1;
      mx /= ml; mz /= ml;
      const dot = mx * n1[0] + mz * n1[1];
      const k = 1 / Math.max(0.35, dot);
      normals.push([mx * k, mz * k]);
    }
    const count = closed ? n + 1 : n;
    const base = this.vertexCount;
    let run = 0;
    for (let i = 0; i < count; i++) {
      const idx = i % n;
      const p = pts[idx];
      if (i > 0) {
        const q = pts[(i - 1) % n];
        run += Math.hypot(p[0] - q[0], p[1] - q[1]);
      }
      const nm = normals[idx];
      const lx = p[0] + nm[0] * offL;
      const lz = p[1] + nm[1] * offL;
      const rx = p[0] - nm[0] * offR;
      const rz = p[1] - nm[1] * offR;
      this.vertex(lx, y, lz, 0, 1, 0, offL, run, color, tile, glow);
      this.vertex(rx, y, rz, 0, 1, 0, -offR, run, color, tile, glow);
    }
    for (let i = 0; i < count - 1; i++) {
      const a = base + i * 2;
      // left=a, right=a+1, next left=a+2, next right=a+3 ; ensure upward facing
      this.indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
    return this;
  }

  /** Build the BufferGeometry. */
  toGeometry(attrs: { tile?: boolean; glow?: boolean; color?: boolean } = { tile: true, color: true }): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    if (attrs.color !== false) g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    if (attrs.tile) g.setAttribute('aTile', new THREE.Float32BufferAttribute(this.tiles, 1));
    if (attrs.glow) g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glows, 1));
    g.setIndex(this.indices);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

export function disposeGeometries(geos: (THREE.BufferGeometry | null | undefined)[]) {
  for (const g of geos) g?.dispose();
}
