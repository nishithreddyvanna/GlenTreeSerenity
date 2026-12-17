import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { useData } from '../lib/data';
import { useTourStore } from '../store/useTourStore';
import { distToPolyline } from '../lib/geo';
import type { RoadRecord, SerenityData, Vec2 } from '../types/serenity';
import { GeoBuilder } from './arch/GeoBuilder';
import { T } from './arch/atlas';
import { resolveRoads } from './arch/layout';
import { carriageHalf, extendPolyline, freeIntervals, joins, roadRank, segmentBox, segmentQuad, sidewalkWidth, skirt } from './arch/roadKit';
import { makeAsphaltTextures, makeGroundTexture, makeLawnTexture, useTextureOverride } from './arch/textures';
import { RoadNameMarkings } from './RoadNameMarkings';
import { compoundWallRuns } from './arch/compoundWall';
import { ParcelNameMarkings } from './ParcelNameMarkings';
import { acquireArchMaterials, noRaycast, releaseArchMaterials } from './materials/archMaterials';

const Y_GROUND = -0.05;
const Y_LAWN = 0;
const Y_ASPHALT = 0.035;
const Y_MARK = 0.045;
const SIDEWALK_TOP = 0.15;
/** owner-land frosted volume height */
const PARCEL_H = 4.5;
const TRACK_TOP = 0.1;

interface TerrainGeos {
  ground: THREE.BufferGeometry;
  lawn: THREE.BufferGeometry;
  asphalt: THREE.BufferGeometry;
  markings: THREE.BufferGeometry;
  arch: THREE.BufferGeometry;
  track: THREE.BufferGeometry;
  parcels: THREE.BufferGeometry;
  parcelEdges: THREE.BufferGeometry;
}

function buildTerrain(data: SerenityData, roads: RoadRecord[]): TerrainGeos {
  // ---------------------------------------------------------------- ground + site lawn
  const ground = new THREE.CircleGeometry(3400, 72);
  ground.rotateX(-Math.PI / 2);
  ground.translate(0, Y_GROUND, 0);
  {
    // world-space UVs in meters
    const pos = ground.attributes.position;
    const uv = ground.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), -pos.getZ(i));
  }

  const lawnB = new GeoBuilder();
  lawnB.polygon(data.site.boundaryXZ, Y_LAWN, {});
  const lawn = lawnB.toGeometry({ color: false });

  // ---------------------------------------------------------------- asphalt
  const asphaltB = new GeoBuilder();
  for (const r of roads) {
    const ch = carriageHalf(r);
    asphaltB.ribbon(r.points, Y_ASPHALT, ch, ch, {});
  }
  const asphalt = asphaltB.toGeometry({ color: false });

  // ---------------------------------------------------------------- blocking helpers
  const track = data.roads.cyclingTrack;
  const trackPts = track.points;
  const gate = data.site.entrance.gateXZ;
  const others = (r: RoadRecord) => roads.filter((o) => o !== r);
  const inOtherCarriage = (r: RoadRecord, p: Vec2, pad: number) =>
    others(r).some((o) => {
      const pts = joins(o, r) ? extendPolyline(o.points, r.widthM / 2 + 2) : o.points;
      return distToPolyline(p, pts) < carriageHalf(o) + pad;
    });

  // ---------------------------------------------------------------- markings
  const markB = new GeoBuilder();
  const WHITE = '#F2F2EC';
  const YELLOW = '#E8C25A';
  const dashLine = (r: RoadRecord, off: number, dash: number, gap: number, w: number, color: string) => {
    for (let i = 0; i < r.points.length - 1; i++) {
      const a = r.points[i];
      const b = r.points[i + 1];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dx = (b[0] - a[0]) / L;
      const dz = (b[1] - a[1]) / L;
      for (let s = gap / 2; s + dash < L; s += dash + gap) {
        const m: Vec2 = [a[0] + dx * (s + dash / 2) + dz * off, a[1] + dz * (s + dash / 2) - dx * off];
        if (inOtherCarriage(r, m, 1.2)) continue;
        if (Math.hypot(m[0] - gate[0], m[1] - gate[1]) < 9) continue;
        segmentQuad(markB, a, b, s, s + dash, off - w / 2, off + w / 2, Y_MARK, { color });
      }
    }
  };
  const solidLine = (r: RoadRecord, off: number, w: number, color: string) => {
    for (let i = 0; i < r.points.length - 1; i++) {
      const a = r.points[i];
      const b = r.points[i + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const L = Math.hypot(dx, dz);
      const blocked = (p: Vec2) => {
        const q: Vec2 = [p[0] + (dz / L) * off, p[1] - (dx / L) * off];
        return inOtherCarriage(r, q, 0.8);
      };
      for (const [s0, s1] of freeIntervals(a, b, blocked, 0.8)) segmentQuad(markB, a, b, s0, s1, off - w / 2, off + w / 2, Y_MARK, { color });
    }
  };

  for (const r of roads) {
    const ch = carriageHalf(r);
    if (r.kind === 'masterplan') {
      const med = (r.medianWidthM ?? 0) / 2;
      for (const side of [1, -1]) {
        solidLine(r, side * (med + 0.35), 0.15, YELLOW);
        solidLine(r, side * (ch - 0.45), 0.15, WHITE);
        for (let o = med + 0.35 + 3.5; o < ch - 2.5; o += 3.5) dashLine(r, side * o, 3, 6, 0.13, WHITE);
      }
    } else if (r.kind === 'primary') {
      dashLine(r, 0, 3, 4.5, 0.13, WHITE);
    }
  }

  // zebra crossings + stop lines at T junctions (minor road mouth) and across the boulevard at the gate
  const zebra = (r: RoadRecord, end: 0 | 1, setback: number) => {
    const pts = r.points;
    const a = end === 0 ? pts[0] : pts[pts.length - 1];
    const b = end === 0 ? pts[1] : pts[pts.length - 2];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < setback + 6) return;
    const ch = carriageHalf(r);
    for (let o = -ch + 0.35; o + 0.5 <= ch - 0.2; o += 1.0) segmentQuad(markB, a, b, setback, setback + 3, o, o + 0.5, Y_MARK, { color: WHITE });
    // stop line on the inbound half (traffic approaching the junction keeps left in India)
    segmentQuad(markB, a, b, setback + 4.2, setback + 4.5, -ch + 0.2, 0, Y_MARK, { color: WHITE });
  };
  for (const r of roads) {
    if (r.external) continue;
    for (const end of [0, 1] as const) {
      const p = end === 0 ? r.points[0] : r.points[r.points.length - 1];
      const host = roads.find((o) => o !== r && roadRank(o) > roadRank(r) && distToPolyline(p, o.points) < o.widthM / 2 + 1.5);
      if (host) zebra(r, end, host.widthM / 2 + 1.2);
    }
  }
  const markings = markB.toGeometry({ color: true });

  // ---------------------------------------------------------------- arch: sidewalks, kerbs, medians, wall, parcel earth
  const archB = new GeoBuilder();
  const trackBlock = (p: Vec2) => distToPolyline(p, trackPts, track.closed) < track.widthM / 2 + 0.2;
  roads.forEach((r, ri) => {
    const sw = sidewalkWidth(r);
    const ch = carriageHalf(r);
    for (let i = 0; i < r.points.length - 1; i++) {
      const a = r.points[i];
      const b = r.points[i + 1];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const nx = (b[1] - a[1]) / L;
      const nz = -(b[0] - a[0]) / L;
      for (const side of [1, -1]) {
        const off = side * (ch + sw / 2);
        const blocked = (p: Vec2) => {
          const q: Vec2 = [p[0] + nx * off, p[1] + nz * off];
          if (trackBlock(q)) return true;
          return roads.some((o, oi) => {
            if (o === r) return false;
            const d = distToPolyline(q, o.points);
            // lower index road owns shared corners; otherwise only yield to its carriageway
            return oi < ri ? d < o.widthM / 2 + 0.05 : d < carriageHalf(o) + 0.25;
          });
        };
        for (const [s0, s1] of freeIntervals(a, b, blocked, 0.7))
          segmentBox(archB, a, b, s0, s1, off, sw, 0, SIDEWALK_TOP, { tile: T.CONCRETE, tiles: { py: T.PAVER }, skip: ['ny'] });
      }
      // raised planted median with kerbs (master-plan roads), opened at junctions
      if (r.medianWidthM) {
        const blocked = (p: Vec2) => inOtherCarriage(r, p, 4);
        for (const [s0, s1] of freeIntervals(a, b, blocked, 1))
          segmentBox(archB, a, b, s0, s1, 0, r.medianWidthM, 0, 0.22, { tile: T.CONCRETE, tiles: { py: T.HEDGE }, skip: ['ny'], color: '#E8EDE0' });
      }
    }
  });

  // compound wall with gaps (gate & master-plan crossings) and plinth / coping / pillars
  for (const { a, b, s0, s1 } of compoundWallRuns(data, roads)) {
    segmentBox(archB, a, b, s0, s1, 0, 0.26, 0, 0.45, { tile: T.STONE_GREY, skip: ['ny'] });
    segmentBox(archB, a, b, s0, s1, 0, 0.22, 0.45, 2.05, { tile: T.STUCCO, color: '#EFE6D6', skip: ['ny', 'py'] });
    segmentBox(archB, a, b, s0, s1, 0, 0.32, 2.05, 2.14, { tile: T.CONCRETE, color: '#B9B2A6', skip: ['ny'] });
    for (let s = s0 + 0.25; s <= s1 - 0.2; s += Math.max(3, (s1 - s0) / Math.max(1, Math.round((s1 - s0) / 3.6)))) {
      segmentBox(archB, a, b, s, Math.min(s1, s + 0.42), 0, 0.42, 0, 2.3, { tile: T.STUCCO, color: '#F4ECDD', skip: ['ny'] });
    }
  }

  // bare-earth pads under the future-development parcels
  for (const f of data.site.futureDevelopment) archB.polygon(f.polygonXZ, Y_LAWN + 0.02, { tile: T.CONCRETE, color: '#C7A981' });

  const arch = archB.toGeometry({ tile: true, color: true });

  // ---------------------------------------------------------------- cycling track (terracotta lane with white edges)
  const trackB = new GeoBuilder();
  const hw = track.widthM / 2;
  const tp = trackPts;
  trackB.ribbon(tp, TRACK_TOP, hw, -(hw - 0.12), { closed: track.closed, tile: T.PLAIN, color: '#F3F1EA' });
  trackB.ribbon(tp, TRACK_TOP, hw - 0.12, hw - 0.12, { closed: track.closed, tile: T.PLAIN, color: '#B4553A' });
  trackB.ribbon(tp, TRACK_TOP, -(hw - 0.12), hw, { closed: track.closed, tile: T.PLAIN, color: '#F3F1EA' });
  skirt(trackB, tp, hw, 0, TRACK_TOP, track.closed, { tile: T.CONCRETE, color: '#A79C8E' });
  skirt(trackB, tp, -hw, 0, TRACK_TOP, track.closed, { tile: T.CONCRETE, color: '#A79C8E' });
  // painted bicycle chevrons every ~25 m
  const n = tp.length;
  for (let i = 0; i < (track.closed ? n : n - 1); i++) {
    const a = tp[i];
    const b = tp[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 8; s < L - 4; s += 25) {
      segmentQuad(trackB, a, b, s, s + 0.35, -0.6, 0.6, TRACK_TOP + 0.004, { tile: T.PLAIN, color: '#F3F1EA' });
      segmentQuad(trackB, a, b, s + 0.9, s + 1.25, -0.6, 0.6, TRACK_TOP + 0.004, { tile: T.PLAIN, color: '#F3F1EA' });
    }
  }
  const trackGeo = trackB.toGeometry({ tile: true, color: true });

  // ---------------------------------------------------------------- owner land frosted volumes
  const parcelB = new GeoBuilder();
  const edgePts: number[] = [];
  const H = PARCEL_H;
  for (const f of data.site.futureDevelopment) {
    parcelB.prism(f.polygonXZ, 0.05, H, {});
    const P = f.polygonXZ;
    for (let i = 0; i < P.length; i++) {
      const a = P[i];
      const b = P[(i + 1) % P.length];
      edgePts.push(a[0], H, a[1], b[0], H, b[1], a[0], 0.06, a[1], b[0], 0.06, b[1], a[0], 0.06, a[1], a[0], H, a[1]);
    }
  }
  const parcels = parcelB.toGeometry({ color: false });
  const parcelEdges = new THREE.BufferGeometry();
  parcelEdges.setAttribute('position', new THREE.Float32BufferAttribute(edgePts, 3));

  return { ground, lawn, asphalt, markings, arch, track: trackGeo, parcels, parcelEdges };
}


/**
 * Context terrain, site lawn, road network (asphalt, markings, kerbs, sidewalks, medians),
 * cycling track, compound wall, owner-land volumes and road labels.
 */
export function TerrainAndRoads() {
  const data = useData();
  const layers = useTourStore((s) => s.layers);
  const gl = useThree((s) => s.gl);
  const roads = useMemo(() => resolveRoads(data), [data]);
  const geos = useMemo(() => buildTerrain(data, roads), [data, roads]);
  const mats = useMemo(() => acquireArchMaterials(), []);

  const eyeLevel = useTourStore((s) => s.cameraDriver === 'rig');
  const groundOverride = useTextureOverride('ground', gl);
  const grassOverride = useTextureOverride('grass', gl);
  const asphaltOverride = useTextureOverride('asphalt', gl);

  const own = useMemo(() => {
    const groundTex = makeGroundTexture();
    groundTex.repeat.set(1 / 46, 1 / 46);
    const lawnTex = makeLawnTexture();
    lawnTex.repeat.set(1 / 9, 1 / 9);
    const asphalt = makeAsphaltTextures();
    asphalt.map.repeat.set(1 / 7, 1 / 7);
    asphalt.roughness.repeat.set(1 / 7, 1 / 7);
    // depth layering: context ground is pushed back, lawn is the reference, paint pulled forward
    const groundMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: 1,
      color: '#c9cbb6',
      envMapIntensity: 0.6,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 4,
    });
    const lawnMat = new THREE.MeshStandardMaterial({ map: lawnTex, roughness: 0.97, color: '#a8b996', envMapIntensity: 0.6 });
    const asphaltMat = new THREE.MeshStandardMaterial({
      map: asphalt.map,
      roughnessMap: asphalt.roughness,
      roughness: 0.92,
      color: '#ffffff',
      envMapIntensity: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const markMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -6,
    });
    const parcelMat = new THREE.MeshStandardMaterial({
      color: '#f3f6fa',
      roughness: 0.3,
      metalness: 0,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const edgeMat = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.65 });
    return { groundTex, lawnTex, asphalt, groundMat, lawnMat, asphaltMat, markMat, parcelMat, edgeMat };
  }, []);

  // optional /public/textures overrides (tiling textures in meters)
  useEffect(() => {
    if (groundOverride) {
      groundOverride.repeat.set(1 / 24, 1 / 24);
      own.groundMat.map = groundOverride;
      own.groundMat.needsUpdate = true;
    }
    if (grassOverride) {
      grassOverride.repeat.set(1 / 6, 1 / 6);
      own.lawnMat.map = grassOverride;
      own.lawnMat.color.set('#ffffff');
      own.lawnMat.needsUpdate = true;
    }
    if (asphaltOverride) {
      asphaltOverride.repeat.set(1 / 6, 1 / 6);
      own.asphaltMat.map = asphaltOverride;
      own.asphaltMat.needsUpdate = true;
    }
  }, [own, groundOverride, grassOverride, asphaltOverride]);

  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose());
    },
    [geos],
  );
  useEffect(
    () => () => {
      own.groundTex.dispose();
      own.lawnTex.dispose();
      own.asphalt.map.dispose();
      own.asphalt.roughness.dispose();
      [own.groundMat, own.lawnMat, own.asphaltMat, own.markMat, own.parcelMat, own.edgeMat].forEach((m) => m.dispose());
      releaseArchMaterials();
    },
    [own],
  );

  // road widths are painted on the roads, owner-land names inside the parcels
  const parcelPolys = useMemo(() => data.site.futureDevelopment.map((f) => f.polygonXZ), [data]);

  return (
    <group name="terrain-and-roads">
      {/* made-up countryside: only at eye level; from the air the real satellite map is the ground */}
      <mesh geometry={geos.ground} material={own.groundMat} receiveShadow raycast={noRaycast} visible={eyeLevel} />
      <mesh geometry={geos.lawn} material={own.lawnMat} receiveShadow raycast={noRaycast} />
      <mesh geometry={geos.asphalt} material={own.asphaltMat} receiveShadow raycast={noRaycast} />
      <mesh geometry={geos.markings} material={own.markMat} receiveShadow raycast={noRaycast} />
      <RoadNameMarkings roads={roads} visible={layers.roadLabels} />
      <mesh geometry={geos.arch} material={mats.arch} castShadow receiveShadow raycast={noRaycast} />
      <mesh geometry={geos.track} material={mats.arch} receiveShadow visible={layers.cyclingTrack} raycast={noRaycast} />
      <group visible={layers.futureDevelopment}>
        <mesh geometry={geos.parcels} material={own.parcelMat} renderOrder={2} raycast={noRaycast} />
        <lineSegments geometry={geos.parcelEdges} material={own.edgeMat} raycast={noRaycast} />
        {parcelPolys.length > 0 && (
          <ParcelNameMarkings parcels={parcelPolys} label={data.site.futureDevelopment[0].label} y={PARCEL_H + 0.02} visible />
        )}
      </group>
    </group>
  );
}
