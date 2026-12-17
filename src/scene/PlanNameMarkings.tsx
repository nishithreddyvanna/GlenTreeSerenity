import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useData } from '../lib/data';
import { mapView } from '../lib/mapView';
import { fmtInt } from '../lib/theme';
import { useTourStore } from '../store/useTourStore';
import type { Vec2 } from '../types/serenity';
import { noRaycast } from './materials/archMaterials';
import { fitBest, makeTexture, ParcelNameMarkings, PX, type InkStyle } from './ParcelNameMarkings';

/**
 * 2D plan only: park, clubhouse and amenity names painted flat on the ground (like "Owner land ·
 * For future development"), in place of the floating labels. The 3D model is hidden in 2D, so the
 * owner-land text it carries is painted here as well (the plan image already prints the road names).
 *  - park names sit in their park, clubhouse names on the roof, upright to the viewer; zoomed out
 *    they grow to stay readable, zoomed in they settle back inside the park / roof
 *  - zooming in, the park names give way to the numbered amenities, each named beside its number
 *    where there is room (a name that would cover another is left out until you zoom closer)
 */

const IVORY: InkStyle = { fill: '#F4F2EA', stroke: 'rgba(14, 20, 34, 0.75)' };
const PARK_Y = 0.08;

/** 1 below `a`, 0 above `b` (smooth) */
function fadeOut(x: number, a: number, b: number) {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return 1 - t * t * (3 - 2 * t);
}

function flatMaterial(map: THREE.Texture) {
  // always drawn over trees and roofs: the plan is seen straight from the top
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
}

/** numbered disc, like the 3D pins: navy with a gold ring and a gold number */
function discTexture(code: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 33, 61, 0.95)';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#C9A86A';
  ctx.stroke();
  ctx.fillStyle = '#E3CB98';
  ctx.font = '800 58px "Inter Variable", Inter, "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

interface Box {
  u: number;
  v: number;
  hw: number;
  hh: number;
}
const hits = (a: Box, b: Box) => Math.abs(a.u - b.u) < a.hw + b.hw && Math.abs(a.v - b.v) < a.hh + b.hh;

export function PlanNameMarkings({ visible }: { visible: boolean }) {
  const data = useData();
  const showParks = useTourStore((s) => s.layers.parkLabels);
  const showAmenities = useTourStore((s) => s.layers.amenityPins);
  const showFuture = useTourStore((s) => s.layers.futureDevelopment);
  const parcels = useMemo(() => data.site.futureDevelopment.map((f) => f.polygonXZ), [data]);

  // ---- parks and clubhouses: fitted once, like the owner-land text ----
  const areas = useMemo(() => {
    const parks = data.parks.map((p) => {
      const t = makeTexture([p.name.toUpperCase(), p.subtitle.toUpperCase()], IVORY);
      return { key: p.id, kind: 'park' as const, t, y: PARK_Y, fit: fitBest(p.polygonXZ, t.aspect), minPx: 19 };
    });
    const clubs = data.clubhouses.map((c) => {
      const t = makeTexture([c.name.toUpperCase(), `${fmtInt(c.areaSft)} SQ. FT.`], IVORY);
      const [w, d] = c.footprintXZ;
      const cos = Math.cos(c.rotationY);
      const sin = Math.sin(c.rotationY);
      const roof: Vec2[] = [
        [-w / 2, -d / 2],
        [w / 2, -d / 2],
        [w / 2, d / 2],
        [-w / 2, d / 2],
      ].map(([lx, lz]) => [c.positionXZ[0] + lx * cos + lz * sin, c.positionXZ[1] - lx * sin + lz * cos]);
      return { key: c.id, kind: 'club' as const, t, y: c.heightM + 0.1, fit: fitBest(roof, t.aspect), minPx: 14 };
    });
    return [...parks, ...clubs];
  }, [data]);
  const areaMats = useMemo(() => areas.map((a) => flatMaterial(a.t.tex)), [areas]);

  // ---- amenities: a numbered disc, and the name beside it where it fits ----
  const amenities = useMemo(
    () =>
      data.amenities.map((a) => {
        const disc = discTexture(a.code);
        const name = makeTexture([a.name.toUpperCase()], IVORY);
        return { a, disc, name, discMat: flatMaterial(disc), nameMat: flatMaterial(name.tex) };
      }),
    [data],
  );

  const plane = useMemo(() => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), []);
  const areaMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const discMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const nameMeshes = useRef<(THREE.Mesh | null)[]>([]);

  useFrame(() => {
    if (!visible) return;
    const m = mapView.map;
    if (!m) return;
    const zoom = m.getZoom();
    // screen px per metre (512 px tiles)
    const pxPerM = (512 * 2 ** zoom) / (40075016.686 * Math.cos(THREE.MathUtils.degToRad(m.getCenter().lat)));
    // park names until you zoom in on a park, then its amenities take over
    const parkO = fadeOut(zoom, 18.6, 19.0);
    const amenO = 1 - fadeOut(zoom, 18.2, 18.5);
    const b = THREE.MathUtils.degToRad(m.getBearing());
    const R: Vec2 = [Math.cos(b), Math.sin(b)]; // screen right, in world x/z
    const D: Vec2 = [-Math.sin(b), Math.cos(b)]; // screen down
    // parks first, then clubhouses: a name that would cover another one waits until you zoom in
    const taken: Box[] = [];
    areas.forEach((a, i) => {
      const o = a.kind === 'park' ? parkO : 1;
      areaMats[i].opacity = 0.95 * o;
      const mesh = areaMeshes.current[i];
      if (!mesh) return;
      mesh.visible = o > 0.01;
      // the size that fits inside, or larger when that would be too small to read
      const lines = (a.t.tex.image as HTMLCanvasElement).height / PX; // plane height in letter heights
      const h = Math.min(30, Math.max(a.fit.h / lines, a.minPx / pxPerM));
      const w = h * lines * a.t.aspect;
      mesh.scale.set(w, 1, h * lines);
      mesh.rotation.y = -b;
      const [x, z] = a.fit.center;
      const box = { u: x * R[0] + z * R[1], v: x * D[0] + z * D[1], hw: w * 0.48 + 4 / pxPerM, hh: h * lines * 0.5 + 4 / pxPerM };
      if (taken.some((t) => hits(box, t))) mesh.visible = false;
      else if (mesh.visible) taken.push(box);
    });

    // amenity text faces the screen and keeps a readable size until it reaches its painted size
    const h = THREE.MathUtils.clamp(13 / pxPerM, 1.2, 3.2); // letter height (m)
    const disc = h * 1.9;
    const gap = h * 0.3;
    const discs: Box[] = amenities.map(({ a }) => {
      const [x, z] = a.positionXZ;
      return { u: x * R[0] + z * R[1], v: x * D[0] + z * D[1], hw: disc / 2, hh: disc / 2 };
    });
    const placed: Box[] = [];
    amenities.forEach((am, i) => {
      const dm = discMeshes.current[i];
      const nm = nameMeshes.current[i];
      if (!dm || !nm) return;
      am.discMat.opacity = amenO;
      am.nameMat.opacity = amenO;
      dm.visible = amenO > 0.01;
      dm.scale.set(disc, 1, disc);
      dm.rotation.y = -b;
      const nh = h * 1.35;
      const nw = nh * am.name.aspect;
      const d = discs[i];
      const tries: Box[] = [
        { u: d.u + disc / 2 + gap + nw / 2, v: d.v, hw: nw / 2, hh: nh / 2 },
        { u: d.u - disc / 2 - gap - nw / 2, v: d.v, hw: nw / 2, hh: nh / 2 },
        { u: d.u, v: d.v + disc / 2 + gap * 0.5 + nh / 2, hw: nw / 2, hh: nh / 2 },
        { u: d.u, v: d.v - disc / 2 - gap * 0.5 - nh / 2, hw: nw / 2, hh: nh / 2 },
      ];
      const spot = tries.find((t) => !discs.some((o, j) => j !== i && hits(t, o)) && !placed.some((o) => hits(t, o)));
      nm.visible = !!spot && amenO > 0.01;
      if (!spot) return;
      placed.push(spot);
      const du = spot.u - d.u;
      const dv = spot.v - d.v;
      const [x, z] = am.a.positionXZ;
      nm.position.set(x + du * R[0] + dv * D[0], PARK_Y + 0.02, z + du * R[1] + dv * D[1]);
      nm.rotation.y = -b;
      nm.scale.set(nw, 1, nh);
    });
  });

  useEffect(
    () => () => {
      areas.forEach((a) => a.t.tex.dispose());
      areaMats.forEach((mm) => mm.dispose());
      amenities.forEach((am) => {
        am.disc.dispose();
        am.name.tex.dispose();
        am.discMat.dispose();
        am.nameMat.dispose();
      });
      plane.dispose();
    },
    [areas, areaMats, amenities, plane],
  );

  return (
    <group visible={visible}>
      {showFuture && parcels.length > 0 && (
        <ParcelNameMarkings parcels={parcels} label={data.site.futureDevelopment[0].label} y={0.1} visible overlay />
      )}
      {areas.map((a, i) =>
        a.kind === 'park' && !showParks ? null : (
          <mesh
            key={a.key}
            ref={(mm) => {
              areaMeshes.current[i] = mm;
            }}
            geometry={plane}
            material={areaMats[i]}
            position={[a.fit.center[0], a.y, a.fit.center[1]]}
            renderOrder={20}
            raycast={noRaycast}
          />
        ),
      )}
      {showAmenities &&
        amenities.map((am, i) => (
          <group key={am.a.code}>
            <mesh
              ref={(mm) => {
                discMeshes.current[i] = mm;
              }}
              geometry={plane}
              material={am.discMat}
              position={[am.a.positionXZ[0], PARK_Y + 0.04, am.a.positionXZ[1]]}
              renderOrder={22}
              raycast={noRaycast}
            />
            <mesh
              ref={(mm) => {
                nameMeshes.current[i] = mm;
              }}
              geometry={plane}
              material={am.nameMat}
              renderOrder={21}
              raycast={noRaycast}
            />
          </group>
        ))}
    </group>
  );
}
