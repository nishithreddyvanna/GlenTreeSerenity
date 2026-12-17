import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { RoadRecord, Vec2 } from '../types/serenity';
import { carriageHalf } from './arch/roadKit';
import { noRaycast } from './materials/archMaterials';

/**
 * Road widths painted on the asphalt like road markings (white letters along the carriageway,
 * sized to the road so they read from above), instead of floating labels. A master-plan road with a
 * destination carries both as one two-line block centred on the road ("150 FT WIDE MASTER PLAN ROAD"
 * over "TO ORR · SRISAILAM RD · AIRPORT"), the same wording at every zoom.
 */

const Y = 0.052; // just above the lane markings
const PX = 96; // canvas pixels per text line height

interface Marking {
  key: string;
  text: string;
  /** second, smaller line under the text (the destination) */
  sub?: string;
  pos: Vec2;
  angle: number;
  /** letter height that fits the carriageway (m) */
  height: number;
  /** smallest on-screen letter height (px): the text grows past the road edges when zoomed out */
  minPx: number;
  /** most it may grow, × the fitting height */
  maxGrow: number;
  /** longest the text may run along the road (m) */
  maxLen: number;
  /** divided roads: road centre, and whether this is the second carriageway's line */
  center?: Vec2;
  second?: boolean;
  /** 'far': shown from the top, fades away when zoomed in; 'near': 30 ft lanes, only once zoomed in */
  show: 'far' | 'near';
}

/** "150 FT WIDE MASTER PLAN ROAD → ORR · …" → name; "9.0 M WIDE ROAD" → feet like the others */
function roadTexts(r: RoadRecord): [string, string | null] {
  const [name, dest] = r.label.split('→').map((t) => t.trim());
  const main = r.kind === 'masterplan' ? name : `${r.widthFt} FT ROAD`;
  return [main.toUpperCase(), dest ? `TO ${dest.toUpperCase()}` : null];
}

/** point on the polyline nearest to p, with the unit direction of that segment */
function nearestOnPolyline(pts: Vec2[], p: Vec2): { at: Vec2; dir: Vec2; len: number } {
  let best = { d: Infinity, at: pts[0], dir: [1, 0] as Vec2 };
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const ex = bx - ax;
    const ez = bz - az;
    const l = Math.hypot(ex, ez) || 1e-6;
    len += l;
    const t = Math.max(0.15, Math.min(0.85, ((p[0] - ax) * ex + (p[1] - az) * ez) / (l * l)));
    const q: Vec2 = [ax + ex * t, az + ez * t];
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < best.d) best = { d, at: q, dir: [ex / l, ez / l] };
  }
  return { at: best.at, dir: best.dir, len };
}

/** second line's letter size, × the first */
const SUB = 0.78;
const SUB_GAP = 0.3; // × PX between the lines

/**
 * Road text on a canvas: one line, or two centred lines (name + destination). `lines` is the
 * canvas height in first-line letter heights, so the plane is h·lines tall for letters h tall.
 */
function makeTexture(text: string, sub?: string): { tex: THREE.CanvasTexture; aspect: number; lines: number } {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  const font = (px: number) => `800 ${px}px "Inter Variable", Inter, "Segoe UI", Arial, sans-serif`;
  const spacing = PX * 0.08;
  const widthOf = (t: string, px: number) => {
    ctx.font = font(px);
    return ctx.measureText(t).width + spacing * (px / PX) * t.length;
  };
  const w1 = widthOf(text, PX);
  const w2 = sub ? widthOf(sub, PX * SUB) : 0;
  const w = Math.ceil(Math.max(w1, w2) + PX * 0.4);
  c.width = Math.min(4096, w);
  const lines = sub ? 1.25 + SUB_GAP + SUB * 1.1 : 1.25;
  c.height = Math.round(PX * lines);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F4F2EA';
  ctx.strokeStyle = 'rgba(14, 20, 34, 0.55)';
  ctx.lineJoin = 'round';
  const k = c.width / w;
  // letter by letter so the spacing works in every browser; each line centred
  const draw = (t: string, px: number, y: number, tw: number) => {
    ctx.font = font(px);
    ctx.lineWidth = px * 0.09;
    let x = (w - tw) / 2;
    for (const ch of t) {
      ctx.strokeText(ch, x, y);
      ctx.fillText(ch, x, y);
      x += ctx.measureText(ch).width + spacing * (px / PX);
    }
  };
  ctx.save();
  ctx.scale(k, 1);
  draw(text, PX, PX * 0.625, w1);
  if (sub) draw(sub, PX * SUB, PX * (1.25 + SUB_GAP + SUB * 0.55), w2);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, aspect: c.width / c.height, lines };
}

const texKey = (k: Marking) => (k.sub ? `${k.text}\n${k.sub}` : k.text);

/** screen px per metre where road names are fully shown / gone (zooming in hides them) */
const FADE_FROM = 1.0;
const FADE_TO = 1.6;

/**
 * The 30 ft lanes come in groups (ne-30-a…d, w-30-a…e, …): one name per group, on its longest lane,
 * instead of the same "30 FT ROAD" on every lane.
 */
function labelledRoads(roads: RoadRecord[]): RoadRecord[] {
  const length = (r: RoadRecord) => r.points.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - r.points[i][0], p[1] - r.points[i][1]), 0);
  const best = new Map<string, RoadRecord>();
  const out: RoadRecord[] = [];
  for (const r of roads) {
    if (r.kind !== 'secondary') {
      out.push(r);
      continue;
    }
    const group = r.id.replace(/-[^-]+$/, '');
    const cur = best.get(group);
    if (!cur || length(r) > length(cur)) best.set(group, r);
  }
  return [...out, ...best.values()];
}

export function RoadNameMarkings({ roads, visible }: { roads: RoadRecord[]; visible: boolean }) {
  const markings = useMemo(() => {
    const out: Marking[] = [];
    for (const r of labelledRoads(roads)) {
      const [main, dest] = roadTexts(r);
      const { at, dir, len } = nearestOnPolyline(r.points, r.labelAtXZ);
      const near = r.kind === 'secondary';
      const show = near ? ('near' as const) : ('far' as const);
      const minPx = r.kind === 'masterplan' ? 20 : near ? 14 : 16;
      // 30 ft lanes: painted at (about) road size — they are only shown up close
      const maxGrow = r.kind === 'masterplan' ? 8 : r.kind === 'primary' ? 6 : 1.4;
      const maxLen = len * 0.8;
      // read left→right in a north-up view (or bottom→top for north–south roads)
      let [dx, dz] = dir;
      if (dx < -1e-3 || (Math.abs(dx) <= 1e-3 && dz > 0)) [dx, dz] = [-dx, -dz];
      const angle = Math.atan2(-dz, dx);
      const nx = dz; // the text's "up" (left of the reading direction)
      const nz = -dx;
      const half = carriageHalf(r);
      const median = r.medianWidthM ?? 0;
      if (dest) {
        // name over destination, one block centred on the road, the same wording at every zoom
        out.push({ key: r.id, text: main, sub: dest, pos: at, angle, height: half * 2 * 0.36, minPx, maxGrow, maxLen, show });
      } else if (median > 0) {
        // one line per carriageway (the name on both)
        const cw = half - median / 2;
        const off = median / 2 + cw / 2;
        const h = cw * 0.72;
        out.push({ key: `${r.id}-a`, text: main, pos: [at[0] + nx * off, at[1] + nz * off], angle, height: h, minPx, maxGrow, maxLen, center: at, show });
        out.push({ key: `${r.id}-b`, text: main, pos: [at[0] - nx * off, at[1] - nz * off], angle, height: h, minPx, maxGrow, maxLen, center: at, second: true, show });
      } else {
        out.push({ key: r.id, text: main, pos: at, angle, height: half * 2 * 0.7, minPx, maxGrow, maxLen, show });
      }
    }
    return out;
  }, [roads]);

  const textures = useMemo(() => {
    const m = new Map<string, ReturnType<typeof makeTexture>>();
    for (const k of markings) if (!m.has(texKey(k))) m.set(texKey(k), makeTexture(k.text, k.sub));
    return m;
  }, [markings]);
  // one material per marking: each fades on its own as the view zooms in
  const materials = useMemo(
    () =>
      markings.map(
        (k) =>
          new THREE.MeshStandardMaterial({
            map: textures.get(texKey(k))!.tex,
          transparent: true,
          opacity: 0.92,
          roughness: 0.85,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          }),
      ),
    [markings, textures],
  );
  const plane = useMemo(() => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), []);

  // keep the letters readable from above: at least minPx tall on screen (measured at each label)
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const tmp = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3() }), []);
  useFrame(({ camera, size }) => {
    if (!visible) return;
    markings.forEach((k, i) => {
      const mesh = meshes.current[i];
      if (!mesh) return;
      const { aspect, lines } = textures.get(texKey(k))!;
      const ca = Math.cos(k.angle);
      const sa = Math.sin(k.angle);
      // screen pixels per metre, averaged along the text's length and height axes
      tmp.a.set(k.pos[0], Y, k.pos[1]).project(camera);
      tmp.b.set(k.pos[0] + ca, Y, k.pos[1] - sa).project(camera);
      tmp.c.set(k.pos[0] - sa, Y, k.pos[1] - ca).project(camera);
      const px = (v: THREE.Vector3) => Math.hypot(((v.x - tmp.a.x) * size.width) / 2, ((v.y - tmp.a.y) * size.height) / 2);
      const pxPerM = (px(tmp.b) + px(tmp.c)) / 2;
      let h = k.height;
      if (tmp.a.z < 1 && pxPerM > 1e-4) h = Math.min(k.height * k.maxGrow, Math.max(k.height, k.minPx / pxPerM));
      h = Math.min(h, k.maxLen / (lines * aspect));
      mesh.scale.set(h * lines * aspect, 1, h * lines);
      // main roads fade away as you zoom in; the narrow 30 ft lanes fade in (unreadable from the top)
      const t = THREE.MathUtils.clamp((pxPerM - FADE_FROM) / (FADE_TO - FADE_FROM), 0, 1);
      const s = t * t * (3 - 2 * t);
      const fade = tmp.a.z < 1 ? (k.show === 'near' ? s : 1 - s) : 0;
      materials[i].opacity = 0.92 * fade;
      let show = fade > 0.01;
      // divided road seen from far: one line down the middle instead of two colliding ones
      if (k.center) {
        const far = h > k.height * 1.3;
        if (far && k.second) show = false;
        const p = far ? k.center : k.pos;
        mesh.position.set(p[0], Y, p[1]);
      }
      mesh.visible = show;
    });
  });

  useEffect(
    () => () => {
      textures.forEach(({ tex }) => tex.dispose());
      materials.forEach((m) => m.dispose());
      plane.dispose();
    },
    [textures, materials, plane],
  );

  return (
    <group visible={visible}>
      {markings.map((k, i) => {
        const { aspect, lines } = textures.get(texKey(k))!;
        return (
          <mesh
            key={k.key}
            ref={(m) => {
              meshes.current[i] = m;
            }}
            geometry={plane}
            material={materials[i]}
            position={[k.pos[0], Y, k.pos[1]]}
            rotation={[0, k.angle, 0]}
            scale={[k.height * lines * aspect, 1, k.height * lines]}
            renderOrder={3}
            receiveShadow
            raycast={noRaycast}
          />
        );
      })}
    </group>
  );
}
