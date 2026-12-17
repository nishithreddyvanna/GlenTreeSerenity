import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Vec2 } from '../types/serenity';
import { noRaycast } from './materials/archMaterials';

/**
 * "Owner land · For future development" laid flat on top of each owner-land parcel, fitted inside
 * the parcel (never spilling over its edges), instead of a floating label.
 */

/** canvas pixels per first-line letter height */
export const PX = 120;

export interface InkStyle {
  fill: string;
  stroke: string;
}
/** navy on the pale frosted parcel top */
const NAVY_INK: InkStyle = { fill: '#14213D', stroke: 'rgba(255, 255, 255, 0.35)' };

/** stacked lines, the first large and the rest smaller, each centred */
export function makeTexture(lines: string[], ink: InkStyle = NAVY_INK): { tex: THREE.CanvasTexture; aspect: number } {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  const big = `800 ${PX}px "Inter Variable", Inter, "Segoe UI", Arial, sans-serif`;
  const small = `700 ${PX * 0.66}px "Inter Variable", Inter, "Segoe UI", Arial, sans-serif`;
  const fonts = lines.map((_, i) => (i === 0 ? big : small));
  const spacing = lines.map((_, i) => (i === 0 ? PX * 0.1 : PX * 0.08));
  const widthOf = (t: string, i: number) => {
    ctx.font = fonts[i];
    return [...t].reduce((w, ch) => w + ctx.measureText(ch).width + spacing[i], 0);
  };
  const w = Math.ceil(Math.max(...lines.map((t, i) => widthOf(t, i))) + PX * 0.4);
  const lineH = lines.map((_, i) => (i === 0 ? PX * 1.15 : PX * 0.82));
  c.width = Math.min(4096, w);
  c.height = Math.round(lineH.slice(0, lines.length).reduce((a, b) => a + b, 0) + PX * 0.2);
  const k = c.width / w;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink.fill;
  ctx.strokeStyle = ink.stroke;
  ctx.lineWidth = PX * (ink === NAVY_INK ? 0.07 : 0.12);
  ctx.lineJoin = 'round';
  let y = PX * 0.1;
  lines.forEach((t, i) => {
    ctx.save();
    ctx.scale(k, 1);
    ctx.font = fonts[i];
    let x = (w - widthOf(t, i)) / 2;
    const cy = y + lineH[i] / 2;
    for (const ch of t) {
      ctx.strokeText(ch, x, cy);
      ctx.fillText(ch, x, cy);
      x += ctx.measureText(ch).width + spacing[i];
    }
    ctx.restore();
    y += lineH[i];
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, aspect: c.width / c.height };
}

/** largest text box (given width / height aspect) inside a polygon, over a few reading directions */
export function fitBest(poly: Vec2[], aspect: number) {
  const dirs: Vec2[] = [
    [1, 0],
    [0, -1],
  ];
  let longest = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > longest) {
      longest = l;
      dirs[2] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    }
  }
  let best: (ReturnType<typeof fit> & { len: number; h: number }) | null = null;
  for (const d of dirs) {
    const f = fit(poly, d);
    // as large as fits: 85 % of the room along, 80 % across
    const len = Math.min(f.L * 0.85, f.W * 0.8 * aspect);
    if (!best || len > best.len) best = { ...f, len, h: len / aspect };
  }
  return best!;
}

/** label rectangle fitted inside a polygon for one reading direction: centre, angle, room along/across */
function fit(poly: Vec2[], dir: Vec2) {
  let [dx, dz] = dir;
  if (dx < -1e-3 || (Math.abs(dx) <= 1e-3 && dz > 0)) [dx, dz] = [-dx, -dz];
  // extent in that frame
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const [x, z] of poly) {
    const u = x * dx + z * dz;
    const v = x * dz - z * dx;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const uc = (u0 + u1) / 2;
  const vc = (v0 + v1) / 2;
  // shrink the box until its corners are inside the polygon (handles slanted / tapered parcels)
  const inside = (x: number, z: number) => {
    let r = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i];
      const [xj, zj] = poly[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) r = !r;
    }
    return r;
  };
  const toXZ = (u: number, v: number): Vec2 => [u * dx + v * dz, u * dz - v * dx];
  let L = u1 - u0;
  let W = v1 - v0;
  for (let s = 0; s < 40; s++) {
    const ok = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].every(([a, b]) => inside(...toXZ(uc + (a * L) / 2, vc + (b * W) / 2)));
    if (ok) break;
    L *= 0.93;
    W *= 0.93;
  }
  return { center: toXZ(uc, vc), angle: Math.atan2(-dz, dx), L, W };
}

/** `overlay`: drawn over everything (the 2D plan, where the 3D model is hidden) */
export function ParcelNameMarkings({ parcels, label, y, visible, overlay = false }: { parcels: Vec2[][]; label: string; y: number; visible: boolean; overlay?: boolean }) {
  // stacked to suit the near-square parcels: OWNER LAND / FOR FUTURE / DEVELOPMENT
  const lines = useMemo(() => {
    const [a, b] = label.split('·').map((t) => t.trim().toUpperCase());
    if (!b) return [a];
    const words = b.split(/\s+/);
    const cut = Math.ceil(words.length / 2);
    return words.length > 2 ? [a, words.slice(0, cut).join(' '), words.slice(cut).join(' ')] : [a, b];
  }, [label]);
  const tex = useMemo(() => makeTexture(lines), [lines]);
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: tex.tex,
        transparent: true,
        opacity: 0.9,
        roughness: 0.9,
        depthWrite: false,
        depthTest: !overlay,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    [tex, overlay],
  );
  const plane = useMemo(() => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), []);
  const items = useMemo(
    () =>
      parcels.map((p) => fitBest(p, tex.aspect)),
    [parcels, tex],
  );
  useEffect(
    () => () => {
      tex.tex.dispose();
      mat.dispose();
      plane.dispose();
    },
    [tex, mat, plane],
  );

  return (
    <group visible={visible}>
      {items.map((it, i) => (
        <mesh
          key={i}
          geometry={plane}
          material={mat}
          position={[it.center[0], y, it.center[1]]}
          rotation={[0, it.angle, 0]}
          scale={[it.len, 1, it.h]}
          renderOrder={overlay ? 19 : 3}
          raycast={noRaycast}
        />
      ))}
    </group>
  );
}
