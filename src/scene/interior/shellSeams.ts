import * as THREE from 'three';
import type { Plan } from './plan';

/**
 * The archetype shell is modelled as abutting boxes, so where two boxes meet there are two
 * coincident, opposite faces: a zero-thickness seam. Seen from inside, such a seam slices through
 * rooms (e.g. through the kitchen, a passage or the family lounge). For the visited villa only,
 * this cuts the parts of seam faces that lie inside a room, between its floor and ceiling.
 * Everything else is kept as it is: exterior faces, real solid masses (fins, piers: their two
 * faces are apart) and the seam parts outside rooms — so the villa looks the same from outside.
 */
export function cutShellSeams(src: THREE.BufferGeometry, p: Plan): THREE.BufferGeometry {
  const geo = src.index ? src.toNonIndexed() : src.clone();
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const names = Object.keys(geo.attributes);
  const n = pos.count;

  type Face = { axis: 0 | 2; c: number; s: number; a0: number; a1: number; y0: number; y1: number };
  const faceOf = (t: number): Face | null => {
    const nx = nor.getX(t);
    const ny = nor.getY(t);
    const nz = nor.getZ(t);
    if (Math.abs(ny) > 0.1) return null;
    const axis = Math.abs(nx) > 0.99 ? 0 : Math.abs(nz) > 0.99 ? 2 : null;
    if (axis == null) return null;
    const get = (i: number, k: number) => (k === 0 ? pos.getX(i) : k === 1 ? pos.getY(i) : pos.getZ(i));
    const o = axis === 0 ? 2 : 0;
    const vs = [t, t + 1, t + 2];
    return {
      axis,
      c: get(t, axis),
      s: Math.sign(axis === 0 ? nx : nz),
      a0: Math.min(...vs.map((v) => get(v, o))),
      a1: Math.max(...vs.map((v) => get(v, o))),
      y0: Math.min(...vs.map((v) => get(v, 1))),
      y1: Math.max(...vs.map((v) => get(v, 1))),
    };
  };

  const faces: (Face | null)[] = [];
  for (let t = 0; t < n; t += 3) faces.push(faceOf(t));

  // bucket faces by plane so the seam test stays cheap
  const planeKey = (axis: number, c: number) => `${axis}:${Math.round(c * 200)}`;
  const byPlane = new Map<string, Face[]>();
  for (const f of faces) {
    if (!f) continue;
    for (const d of [-1, 0, 1]) {
      const key = planeKey(f.axis, f.c + d * 0.005);
      const list = byPlane.get(key) ?? [];
      if (!list.includes(f)) list.push(f);
      byPlane.set(key, list);
    }
  }
  /** a face is a seam where an opposite face sits on the same plane, overlapping it */
  const isSeam = (f: Face) =>
    (byPlane.get(planeKey(f.axis, f.c)) ?? []).some(
      (g) =>
        g &&
        g.axis === f.axis &&
        g.s === -f.s &&
        Math.abs(g.c - f.c) < 2e-3 &&
        g.a0 < f.a1 - 1e-3 &&
        g.a1 > f.a0 + 1e-3 &&
        g.y0 < f.y1 - 1e-3 &&
        g.y1 > f.y0 + 1e-3,
    );

  /** regions (along-wall × height) to remove on a seam plane: room interiors it passes through */
  const holes = (f: Face) => {
    const out: [number, number, number, number][] = [];
    for (const r of p.rooms) {
      if (r.kind === 'out') continue;
      const y0 = p.levels[r.floor] - 0.02;
      const y1 = p.ceilings[r.floor] + 0.02;
      for (const rc of r.rects) {
        const lo = f.axis === 0 ? rc.x0 : rc.z0;
        const hi = f.axis === 0 ? rc.x1 : rc.z1;
        if (f.c <= lo + 0.05 || f.c >= hi - 0.05) continue;
        const a0 = f.axis === 0 ? rc.z0 : rc.x0;
        const a1 = f.axis === 0 ? rc.z1 : rc.x1;
        out.push([a0, a1, y0, y1]);
      }
    }
    return out;
  };

  // ---- polygon clipping in the face plane (u: along wall, y), carrying all attributes
  type V = number[]; // flattened attribute values, in `names` order
  const sizes = names.map((k) => geo.attributes[k].itemSize);
  const offs: number[] = [];
  sizes.reduce((acc, sz, i) => ((offs[i] = acc), acc + sz), 0);
  const read = (i: number): V => {
    const v: number[] = [];
    names.forEach((k) => {
      const a = geo.attributes[k];
      for (let j = 0; j < a.itemSize; j++) v.push(a.getComponent(i, j));
    });
    return v;
  };
  const pi = names.indexOf('position');
  const coord = (v: V, k: number) => v[offs[pi] + k];
  const lerp = (a: V, b: V, t: number) => a.map((x, i) => x + (b[i] - x) * t);
  /** keep the part of a polygon where key(v) * sign >= lim * sign */
  const clip = (poly: V[], key: (v: V) => number, lim: number, keepAbove: boolean): V[] => {
    const out: V[] = [];
    const inside = (v: V) => (keepAbove ? key(v) >= lim : key(v) <= lim);
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const ia = inside(a);
      const ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) out.push(lerp(a, b, (lim - key(a)) / (key(b) - key(a))));
    }
    return out;
  };

  const result: V[] = [];
  const emit = (poly: V[]) => {
    for (let i = 1; i + 1 < poly.length; i++) result.push(poly[0], poly[i], poly[i + 1]);
  };

  let cut = 0;
  for (let t = 0; t < n; t += 3) {
    const tri = [read(t), read(t + 1), read(t + 2)];
    const f = faces[t / 3];
    const hs = f && isSeam(f) ? holes(f).filter((h) => h[0] < f.a1 && h[1] > f.a0 && h[2] < f.y1 && h[3] > f.y0) : [];
    if (!f || !hs.length) {
      result.push(...tri);
      continue;
    }
    cut++;
    const u = (v: V) => coord(v, f.axis === 0 ? 2 : 0);
    const y = (v: V) => coord(v, 1);
    // subtract each hole in turn: the outside of a rectangle as four disjoint pieces
    let polys: V[][] = [tri];
    for (const [a0, a1, y0, y1] of hs) {
      const next: V[][] = [];
      for (const poly of polys) {
        const left = clip(poly, u, a0, false);
        const right = clip(poly, u, a1, true);
        const mid = clip(clip(poly, u, a0, true), u, a1, false);
        const below = clip(mid, y, y0, false);
        const above = clip(mid, y, y1, true);
        for (const q of [left, right, below, above]) if (q.length >= 3) next.push(q);
      }
      polys = next;
    }
    polys.forEach(emit);
  }
  if (!cut) return src;

  const out = new THREE.BufferGeometry();
  names.forEach((k, i) => {
    const sz = sizes[i];
    const arr = new Float32Array(result.length * sz);
    result.forEach((v, j) => {
      for (let c = 0; c < sz; c++) arr[j * sz + c] = v[offs[i] + c];
    });
    out.setAttribute(k, new THREE.BufferAttribute(arr, sz));
  });
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/**
 * Drops the triangles lying wholly inside an axis-aligned box (villa-local). Used to lift the
 * shell's closed main-door leaf out of the visited villa, which gets its own leaf that swings open.
 */
export function cutBox(src: THREE.BufferGeometry, b: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }) {
  const geo = src.index ? src.toNonIndexed() : src.clone();
  const pos = geo.attributes.position;
  const keep: number[] = [];
  const inside = (i: number) => {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && z >= b.z0 && z <= b.z1;
  };
  for (let t = 0; t < pos.count; t += 3) if (!(inside(t) && inside(t + 1) && inside(t + 2))) keep.push(t, t + 1, t + 2);
  if (keep.length === pos.count) return { geo: src, cut: 0 };
  const out = new THREE.BufferGeometry();
  for (const k of Object.keys(geo.attributes)) {
    const a = geo.attributes[k];
    const arr = new Float32Array(keep.length * a.itemSize);
    keep.forEach((v, j) => {
      for (let c = 0; c < a.itemSize; c++) arr[j * a.itemSize + c] = a.getComponent(v, c);
    });
    out.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize));
  }
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return { geo: out, cut: (pos.count - keep.length) / 3 };
}

/**
 * Punches an axis-aligned rectangular hole through flat, axis-aligned faces (glass panes, glazed
 * walls) that cross a thin box (villa-local): triangles on a plane x = c or z = c inside the box's
 * thickness are clipped to the parts outside the box's (along, y) rectangle. Other triangles are
 * kept as they are. Vertex attributes are interpolated.
 */
export function punchBox(src: THREE.BufferGeometry, b: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }) {
  const geo = src.index ? src.toNonIndexed() : src.clone();
  const pos = geo.attributes.position;
  const names = Object.keys(geo.attributes);
  const out: Record<string, number[]> = Object.fromEntries(names.map((k) => [k, []]));
  let changed = false;
  type V = { u: number; v: number; w: number[] }; // in-plane coords + barycentric weights of the source tri
  const push = (t: number, poly: V[]) => {
    for (let i = 1; i + 1 < poly.length; i++)
      for (const p of [poly[0], poly[i], poly[i + 1]])
        for (const k of names) {
          const a = geo.attributes[k];
          for (let c = 0; c < a.itemSize; c++) out[k].push(p.w[0] * a.getComponent(t, c) + p.w[1] * a.getComponent(t + 1, c) + p.w[2] * a.getComponent(t + 2, c));
        }
  };
  const copy = (t: number) => {
    for (const k of names) {
      const a = geo.attributes[k];
      for (let j = 0; j < 3; j++) for (let c = 0; c < a.itemSize; c++) out[k].push(a.getComponent(t + j, c));
    }
  };
  /** clip a polygon to u·s >= lim·s on coordinate `key` */
  const clip = (poly: V[], key: 'u' | 'v', lim: number, keepAbove: boolean): V[] => {
    const res: V[] = [];
    const inside = (p: V) => (keepAbove ? p[key] >= lim : p[key] <= lim);
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const c = poly[(i + 1) % poly.length];
      const ia = inside(a);
      const ic = inside(c);
      if (ia) res.push(a);
      if (ia !== ic) {
        const t = (lim - a[key]) / (c[key] - a[key]);
        res.push({ u: a.u + (c.u - a.u) * t, v: a.v + (c.v - a.v) * t, w: a.w.map((x, j) => x + (c.w[j] - x) * t) });
      }
    }
    return res;
  };
  for (let t = 0; t < pos.count; t += 3) {
    const xs = [pos.getX(t), pos.getX(t + 1), pos.getX(t + 2)];
    const ys = [pos.getY(t), pos.getY(t + 1), pos.getY(t + 2)];
    const zs = [pos.getZ(t), pos.getZ(t + 1), pos.getZ(t + 2)];
    const flatZ = Math.max(...zs) - Math.min(...zs) < 1e-4 && zs[0] >= b.z0 && zs[0] <= b.z1;
    const flatX = Math.max(...xs) - Math.min(...xs) < 1e-4 && xs[0] >= b.x0 && xs[0] <= b.x1;
    if (!flatZ && !flatX) {
      copy(t);
      continue;
    }
    const us = flatZ ? xs : zs;
    const u0 = flatZ ? b.x0 : b.z0;
    const u1 = flatZ ? b.x1 : b.z1;
    if (Math.max(...us) <= u0 || Math.min(...us) >= u1 || Math.max(...ys) <= b.y0 || Math.min(...ys) >= b.y1) {
      copy(t);
      continue;
    }
    changed = true;
    const tri: V[] = [0, 1, 2].map((j) => ({ u: us[j], v: ys[j], w: [j === 0 ? 1 : 0, j === 1 ? 1 : 0, j === 2 ? 1 : 0] }));
    push(t, clip(tri, 'u', u0, false)); // left of the hole
    push(t, clip(tri, 'u', u1, true)); // right of it
    const mid = clip(clip(tri, 'u', u0, true), 'u', u1, false);
    push(t, clip(mid, 'v', b.y0, false)); // below
    push(t, clip(mid, 'v', b.y1, true)); // above
  }
  if (!changed) return src;
  const res = new THREE.BufferGeometry();
  for (const k of names) res.setAttribute(k, new THREE.BufferAttribute(new Float32Array(out[k]), geo.attributes[k].itemSize));
  res.computeBoundingSphere();
  res.computeBoundingBox();
  return res;
}
