import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useData } from '../lib/data';
import { mapView } from '../lib/mapView';
import { fmtInt } from '../lib/theme';
import { useTourStore } from '../store/useTourStore';
import type { Vec2 } from '../types/serenity';
import { PLAN_AMENITY_MARKS } from '../lib/planAmenityMarks';
import { noRaycast } from './materials/archMaterials';
import { fitBest, makeTexture, ParcelNameMarkings, PX, type InkStyle } from './ParcelNameMarkings';

/**
 * 2D plan only: park, clubhouse and amenity names painted flat on the ground (like "Owner land ·
 * For future development"), in place of the floating labels. The 3D model is hidden in 2D, so the
 * owner-land text it carries is painted here as well (the plan image already prints the road names).
 *  - park names sit in their park, clubhouse names on the roof, upright to the viewer; zoomed out
 *    they grow to stay readable, zoomed in they settle back inside the park / roof
 *  - zooming in, the park names give way to the amenities: the plan image prints their numbers
 *    (red circles), so only the legend name is painted, beside each printed number where there is
 *    room (a name that would cover another, or a number, is left out until you zoom closer)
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

  // ---- amenities: the plan image prints each number (a red circle); the legend name goes beside it ----
  const amenities = useMemo(() => {
    const names = new Map(data.amenities.map((a) => [a.code, a.name]));
    return PLAN_AMENITY_MARKS.filter((p) => names.has(p.code)).map((p, i) => {
      const name = makeTexture([names.get(p.code)!.toUpperCase()], IVORY);
      return { key: `${p.code}-${i}`, p, name, nameMat: flatMaterial(name.tex) };
    });
  }, [data]);

  const plane = useMemo(() => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), []);
  const areaMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const nameMeshes = useRef<(THREE.Mesh | null)[]>([]);

  useFrame(() => {
    if (!visible) return;
    const m = mapView.map;
    if (!m) return;
    const zoom = m.getZoom();
    // screen px per metre (512 px tiles)
    const pxPerM = (512 * 2 ** zoom) / (40075016.686 * Math.cos(THREE.MathUtils.degToRad(m.getCenter().lat)));
    // park names until you zoom in on a park, then its amenities take over
    // one after the other, never both: a park name would cover the numbers printed in the park
    const parkO = fadeOut(zoom, 18.1, 18.35);
    const amenO = 1 - fadeOut(zoom, 18.3, 18.55);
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
    const gap = h * 0.3;
    // the printed circles (a little margin), so no name covers another number
    const discs: Box[] = amenities.map(({ p }) => {
      const [x, z] = p.at;
      const r = p.r * 1.1;
      return { u: x * R[0] + z * R[1], v: x * D[0] + z * D[1], hw: r, hh: r };
    });
    // names also keep clear of the park / clubhouse names still showing
    const placed: Box[] = amenO > 0.01 ? taken.slice() : [];
    amenities.forEach((am, i) => {
      const nm = nameMeshes.current[i];
      if (!nm) return;
      am.nameMat.opacity = amenO;
      const nh = h * 1.35;
      const nw = nh * am.name.aspect;
      const d = discs[i];
      const tries: Box[] = [
        { u: d.u + d.hw + gap + nw / 2, v: d.v, hw: nw / 2, hh: nh / 2 },
        { u: d.u - d.hw - gap - nw / 2, v: d.v, hw: nw / 2, hh: nh / 2 },
        { u: d.u, v: d.v + d.hh + gap * 0.5 + nh / 2, hw: nw / 2, hh: nh / 2 },
        { u: d.u, v: d.v - d.hh - gap * 0.5 - nh / 2, hw: nw / 2, hh: nh / 2 },
      ];
      const spot = tries.find((t) => !discs.some((o, j) => j !== i && hits(t, o)) && !placed.some((o) => hits(t, o)));
      nm.visible = !!spot && amenO > 0.01;
      if (!spot) return;
      placed.push(spot);
      const du = spot.u - d.u;
      const dv = spot.v - d.v;
      const [x, z] = am.p.at;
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
        am.name.tex.dispose();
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
          <mesh
            key={am.key}
            ref={(mm) => {
              nameMeshes.current[i] = mm;
            }}
            geometry={plane}
            material={am.nameMat}
            renderOrder={21}
            raycast={noRaycast}
          />
        ))}
    </group>
  );
}
