import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useData } from '../lib/data';
import { useTourStore } from '../store/useTourStore';
import { distToPolyline, localToWorld, mulberry32, pointInPolygon, polygonBounds, samplePolyline } from '../lib/geo';
import type { RoadRecord, SerenityData, Vec2 } from '../types/serenity';
import { GeoBuilder } from './arch/GeoBuilder';
import { T } from './arch/atlas';
import { buildOccupancy, computeParkLayout, resolveRoads } from './arch/layout';
import { carriageHalf, sidewalkWidth } from './arch/roadKit';
import { makeLightPoolTexture, makePalmFrondTexture } from './arch/textures';
import { acquireArchMaterials, noRaycast, releaseArchMaterials, sharedUniforms } from './materials/archMaterials';

interface Inst {
  p: Vec2;
  rot: number;
  s: [number, number, number];
  color?: THREE.Color;
}

// ---------------------------------------------------------------------------------------------
// Geometry (built once, shared by every instance)
// ---------------------------------------------------------------------------------------------
const PALM_H = 8.2;

function palmTrunkGeo() {
  const b = new GeoBuilder();
  b.cylinder(0, 0, 0, 0.17, 0.26, PALM_H - 0.9, 7, { tile: T.CONCRETE, color: '#8F877A', caps: false });
  b.cylinder(0, PALM_H - 0.9, 0, 0.2, 0.17, 0.9, 7, { tile: T.HEDGE, color: '#7E9A52', caps: false });
  b.cylinder(0, -0.05, 0, 0.42, 0.42, 0.12, 8, { tile: T.CONCRETE, color: '#A69F92' });
  return b.toGeometry({ tile: true, color: true });
}

function palmFrondGeo() {
  const b = new GeoBuilder();
  const col = new THREE.Color(1, 1, 1);
  const fronds = 13;
  for (let k = 0; k < fronds; k++) {
    const th = (k / fronds) * Math.PI * 2 + (k % 2) * 0.18;
    const up = k % 3 === 0 ? 0.55 : 0.15; // some fronds rise, most arch
    const len = 3.4 - (k % 3 === 0 ? 0.7 : 0);
    const cx = Math.cos(th);
    const cz = Math.sin(th);
    const px = -cz;
    const pz = cx;
    const segs = 4;
    const base = b.vertexCount;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const r = t * len;
      const y = PALM_H + up * r - 0.42 * r * r * (0.35 + (1 - up));
      const w = 0.62 * Math.sin(Math.min(1, t * 1.15) * Math.PI) + 0.08;
      const x = cx * r;
      const z = cz * r;
      // slight V fold: wing tips drop
      const ny = 1;
      b.vertex(x + px * w, y - 0.12 * w, z + pz * w, 0, ny, 0, t, 1, col, 0, 0);
      b.vertex(x - px * w, y - 0.12 * w, z - pz * w, 0, ny, 0, t, 0, col, 0, 0);
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 2;
      b.indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const g = b.toGeometry({ color: false });
  g.computeVertexNormals();
  return g;
}

function treeGeo() {
  const b = new GeoBuilder();
  b.cylinder(0, 0, 0, 0.16, 0.26, 3.4, 6, { tile: T.CONCRETE, color: '#6E5A48', caps: false });
  b.cylinder(0.3, 2.6, 0.1, 0.05, 0.1, 1.6, 5, { tile: T.CONCRETE, color: '#6E5A48', caps: false });
  const blobs: [number, number, number, number, number][] = [
    [0, 5.0, 0, 2.6, 2.1],
    [1.5, 4.3, 0.6, 1.8, 1.5],
    [-1.3, 4.5, -0.5, 1.9, 1.6],
    [0.3, 4.2, -1.5, 1.7, 1.4],
    [-0.4, 6.1, 0.5, 1.6, 1.3],
  ];
  const shades = ['#A6CC84', '#B4D690', '#98C078', '#BFDC98', '#A2C77E'];
  blobs.forEach(([x, y, z, r, ry], i) => b.sphere(x, y, z, r, ry, r, 8, 5, { tile: T.HEDGE, color: shades[i] }));
  return b.toGeometry({ tile: true, color: true });
}

function shrubGeo() {
  const b = new GeoBuilder();
  b.sphere(0, -0.05, 0, 0.75, 0.75, 0.75, 7, 3, { tile: T.HEDGE, hemi: true, color: '#A9D08A' });
  b.sphere(0.45, -0.05, 0.25, 0.5, 0.55, 0.5, 6, 3, { tile: T.HEDGE, hemi: true, color: '#B6D894' });
  return b.toGeometry({ tile: true, color: true });
}

function lampPoleGeo() {
  const b = new GeoBuilder();
  b.cylinder(0, 0, 0, 0.065, 0.1, 6.2, 6, { tile: T.CHARCOAL, caps: false });
  b.cylinder(0, 0, 0, 0.18, 0.2, 0.5, 6, { tile: T.CHARCOAL });
  b.boxMinMax(0, 6.05, -0.04, 1.25, 6.13, 0.04, { tile: T.CHARCOAL });
  b.boxMinMax(1.0, 5.95, -0.16, 1.55, 6.12, 0.16, { tile: T.CHARCOAL });
  return b.toGeometry({ tile: true, color: true });
}

function lampHeadGeo() {
  const b = new GeoBuilder();
  b.boxMinMax(1.04, 5.92, -0.12, 1.51, 5.95, 0.12, { color: '#FFE6C2', glow: 7 });
  return b.toGeometry({ glow: true, color: true });
}

// ---------------------------------------------------------------------------------------------
// Placement
// ---------------------------------------------------------------------------------------------
class PoissonGrid {
  private cells = new Map<string, Vec2[]>();
  constructor(private cell: number) {}
  private key(x: number, z: number) {
    return `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`;
  }
  ok(p: Vec2, minD: number) {
    const cx = Math.floor(p[0] / this.cell);
    const cz = Math.floor(p[1] / this.cell);
    const r = Math.ceil(minD / this.cell);
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) {
        const arr = this.cells.get(`${cx + i},${cz + j}`);
        if (arr?.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < minD)) return false;
      }
    return true;
  }
  add(p: Vec2) {
    const k = this.key(p[0], p[1]);
    const arr = this.cells.get(k) ?? [];
    arr.push(p);
    this.cells.set(k, arr);
  }
}

const TREE_TINTS = ['#FFFFFF', '#E9F2D8', '#D7E6C2', '#F3F7E8', '#CFE0B8', '#FFFFFF', '#F7D2A0', '#F1B8C8'];
const SHRUB_TINTS = ['#FFFFFF', '#E5EFD6', '#F4D6E0', '#F6E3B4', '#DCE9C9'];

function placeAll(data: SerenityData) {
  const rnd = mulberry32(20240611);
  const roads = resolveRoads(data);
  const layout = computeParkLayout(data);
  const occ = buildOccupancy(data, layout, roads);
  const e = data.site.entrance;
  const otherCarriage = (r: RoadRecord, p: Vec2, pad: number) => roads.some((o) => o !== r && distToPolyline(p, o.points) < carriageHalf(o) + pad);

  const palms: Inst[] = [];
  const trees: Inst[] = [];
  const shrubs: Inst[] = [];
  const lamps: Inst[] = [];
  const grid = new PoissonGrid(4);

  const tint = (list: string[]) => new THREE.Color(list[Math.floor(rnd() * list.length)]);
  const addTree = (p: Vec2, minD: number, scale = 1, list: Inst[] = trees) => {
    if (!grid.ok(p, minD)) return false;
    grid.add(p);
    const s = scale * (0.8 + rnd() * 0.45);
    list.push({ p, rot: rnd() * Math.PI * 2, s: [s * (0.85 + rnd() * 0.3), s * (0.85 + rnd() * 0.35), s * (0.85 + rnd() * 0.3)], color: tint(TREE_TINTS) });
    return true;
  };
  const freeForPlanting = (p: Vec2, roadPad = 1) =>
    !occ.inVillaPlot(p, 0.8) &&
    !occ.onRoad(p, roadPad) &&
    !occ.inClubhouse(p, 1) &&
    !occ.inFeature(p, 1.5) &&
    !occ.onCyclingTrack(p, 1.2) &&
    !occ.nearEntrance(p, 13) &&
    !occ.inParcel(p);

  // ---- palms: 40-ft avenues (on the sidewalk tree pits)
  for (const r of roads) {
    if (r.kind === 'primary') {
      const off = carriageHalf(r) + sidewalkWidth(r) / 2;
      for (const side of [1, -1]) {
        for (const { p, t } of samplePolyline(r.points, 13, { startOffset: 8 + (side > 0 ? 0 : 6.5) })) {
          const q: Vec2 = [p[0] + t[1] * off * side, p[1] - t[0] * off * side];
          if (otherCarriage(r, q, 2.5) || occ.onCyclingTrack(q, 0.6) || occ.nearEntrance(q, 12) || occ.inVillaPlot(q, 0.2)) continue;
          palms.push({ p: q, rot: rnd() * 6.28, s: [1, 0.9 + rnd() * 0.25, 1].map((v) => v * (0.92 + rnd() * 0.12)) as [number, number, number], color: tint(['#FFFFFF', '#EEF5DE', '#E4EDD0']) });
        }
      }
    }
  }

  // ---- dense Aranya forest
  const aranya = data.parks.find((p) => p.id === 'aranya');
  if (aranya) {
    const { min, max } = polygonBounds(aranya.polygonXZ);
    for (let i = 0; i < 1400; i++) {
      const p: Vec2 = [min[0] + rnd() * (max[0] - min[0]), min[1] + rnd() * (max[1] - min[1])];
      if (!pointInPolygon(p, aranya.polygonXZ)) continue;
      if (occ.inFeature(p, 1) || layout.pathways.some((w) => distToPolyline(p, w.pts) < w.width / 2 + 1.4)) continue;
      if (layout.steppingStones.some((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) < 2)) continue;
      addTree(p, 3.6, 0.95);
    }
  }
  // ---- other parks: scattered canopy + shrub clusters around the edges
  for (const park of data.parks) {
    if (park.id === 'aranya') continue;
    const { min, max } = polygonBounds(park.polygonXZ);
    const tries = park.id === 'veer-garden' ? 220 : 380;
    for (let i = 0; i < tries; i++) {
      const p: Vec2 = [min[0] + rnd() * (max[0] - min[0]), min[1] + rnd() * (max[1] - min[1])];
      if (!pointInPolygon(p, park.polygonXZ) || !freeForPlanting(p, 1.5)) continue;
      if (layout.pathways.some((w) => distToPolyline(p, w.pts) < w.width / 2 + 1.5)) continue;
      // keep lawns open: trees hug the park boundary
      const edgeD = distToPolyline(p, park.polygonXZ, true);
      if (edgeD < 7) addTree(p, 7.5);
      else if (edgeD < 10 && rnd() < 0.5 && grid.ok(p, 2.5)) shrubs.push({ p, rot: rnd() * 6.28, s: [1, 1, 1].map(() => 0.8 + rnd() * 0.6) as [number, number, number], color: tint(SHRUB_TINTS) });
    }
  }

  // ---- perimeter planting just inside the compound wall
  const B = data.site.boundaryXZ;
  const inset = (p: Vec2, t: Vec2, d: number): Vec2[] => [
    [p[0] + t[1] * d, p[1] - t[0] * d],
    [p[0] - t[1] * d, p[1] + t[0] * d],
  ];
  for (const { p, t } of samplePolyline(B, 8.5, { closed: true, startOffset: 3 })) {
    for (const q of inset(p, t, 2.6)) {
      if (!occ.inSite(q) || !freeForPlanting(q, 1.5)) continue;
      if (addTree(q, 6.5, 0.9)) break;
    }
  }
  for (const { p, t } of samplePolyline(B, 3.2, { closed: true, startOffset: 1 })) {
    for (const q of inset(p, t, 1.1)) {
      if (!occ.inSite(q) || !freeForPlanting(q, 1) || !grid.ok(q, 1.6)) continue;
      shrubs.push({ p: q, rot: rnd() * 6.28, s: [1, 1, 1].map(() => 0.75 + rnd() * 0.5) as [number, number, number], color: tint(SHRUB_TINTS) });
      break;
    }
  }

  // ---- avenue trees on secondary roads (verge trees, alternating sides)
  for (const r of roads) {
    if (r.kind !== 'secondary') continue;
    const off = r.widthM / 2 + 1.2;
    let side = 1;
    for (const { p, t } of samplePolyline(r.points, 16, { startOffset: 10 })) {
      side = -side;
      const q: Vec2 = [p[0] + t[1] * off * side, p[1] - t[0] * off * side];
      if (!occ.inSite(q) || !freeForPlanting(q, 0.6)) continue;
      addTree(q, 7, 0.8);
    }
  }

  // ---- one ornamental tree in every villa's front garden (left of the driveway)
  for (const v of data.villas) {
    const W = v.sizeClass === 200 ? 10.49 : v.sizeClass === 267 ? 12.19 : 13.72;
    const D = v.sizeClass === 200 ? 16.0 : 18.29;
    const sx = Math.min(1.35, Math.max(0.75, v.footprintXZ[0] / W));
    const sz = Math.min(1.2, Math.max(0.85, v.footprintXZ[1] / D));
    const q = localToWorld(v.positionXZ, v.rotationY, [(-W / 2 + 1.9) * sx, (D / 2 - 2.0) * sz]);
    const s = 0.42 + rnd() * 0.12;
    trees.push({ p: q, rot: rnd() * 6.28, s: [s, s * (1.05 + rnd() * 0.2), s], color: tint(TREE_TINTS) });
  }

  // ---- entrance plaza & club forecourt shrubs
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 11 + rnd() * 7;
    const q: Vec2 = [e.featureWallXZ[0] + Math.cos(a) * d, e.featureWallXZ[1] + Math.sin(a) * d];
    if (occ.onRoad(q, 0.5) || !grid.ok(q, 1.8)) continue;
    shrubs.push({ p: q, rot: rnd() * 6.28, s: [1, 1, 1].map(() => 0.8 + rnd() * 0.5) as [number, number, number], color: tint(SHRUB_TINTS) });
  }

  // ---- street lamps every ~28 m (internal roads alternate sides; master-plan roads both sides)
  for (const r of roads) {
    const off = carriageHalf(r) + 0.45;
    const spacing = r.kind === 'masterplan' ? 34 : 28;
    const sides = r.kind === 'masterplan' ? [1, -1] : [1];
    let alt = 1;
    for (const side0 of sides) {
      for (const { p, t } of samplePolyline(r.points, spacing, { startOffset: 9 + (side0 < 0 ? spacing / 2 : 0) })) {
        const side = r.kind === 'masterplan' ? side0 : (alt = -alt);
        const q: Vec2 = [p[0] + t[1] * off * side, p[1] - t[0] * off * side];
        if (otherCarriage(r, q, 1.5) || occ.inVillaPlot(q, 0) || occ.onCyclingTrack(q, 0.3) || occ.nearEntrance(q, 8)) continue;
        if (r.external && Math.hypot(q[0] - e.gateXZ[0], q[1] - e.gateXZ[1]) < 30) continue;
        // arm points over the carriageway: local +X → toward the road centre
        const dirX = -t[1] * side;
        const dirZ = t[0] * side;
        lamps.push({ p: q, rot: Math.atan2(-dirZ, dirX), s: [1, 1, 1] });
      }
    }
  }

  // planting only inside the layout (compound wall), never on the surrounding land or outer roads
  const inside = (list: Inst[]) => list.filter((it) => occ.inSite(it.p));
  return { palms: inside(palms), trees: inside(trees), shrubs: inside(shrubs), lamps };
}

// ---------------------------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------------------------
function useInstances(ref: RefObject<THREE.InstancedMesh | null>, items: Inst[], y = 0) {
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    items.forEach((it, i) => {
      q.setFromAxisAngle(up, it.rot);
      m.compose(new THREE.Vector3(it.p[0], y, it.p[1]), q, new THREE.Vector3(...it.s));
      mesh.setMatrixAt(i, m);
      if (it.color) mesh.setColorAt(i, it.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [ref, items, y]);
}

/**
 * Strictly instanced vegetation & street furniture: palms (trunk + fronds), canopy trees,
 * shrubs, street lamps (pole + glowing head) and dusk light pools → 8 draw calls.
 */
export function InstancedLandscaping() {
  const data = useData();
  const showTrees = useTourStore((s) => s.layers.trees);
  const mats = useMemo(() => acquireArchMaterials(), []);
  useEffect(() => () => releaseArchMaterials(), [mats]);

  const placed = useMemo(() => placeAll(data), [data]);
  const geos = useMemo(() => {
    const pool = new THREE.PlaneGeometry(1, 1);
    pool.rotateX(-Math.PI / 2);
    return { trunk: palmTrunkGeo(), fronds: palmFrondGeo(), tree: treeGeo(), shrub: shrubGeo(), pole: lampPoleGeo(), head: lampHeadGeo(), pool };
  }, []);
  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose());
    },
    [geos],
  );
  const own = useMemo(() => {
    const frondTex = makePalmFrondTexture();
    const poolTex = makeLightPoolTexture();
    const fronds = new THREE.MeshStandardMaterial({ map: frondTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, envMapIntensity: 0.6 });
    const pool = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      color: new THREE.Color(1.0, 0.84, 0.64),
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
    });
    return { frondTex, poolTex, fronds, pool };
  }, []);
  useEffect(
    () => () => {
      own.frondTex.dispose();
      own.poolTex.dispose();
      own.fronds.dispose();
      own.pool.dispose();
    },
    [own],
  );

  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const frondRef = useRef<THREE.InstancedMesh>(null);
  const treeRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const poolRef = useRef<THREE.InstancedMesh>(null);

  useInstances(trunkRef, placed.palms);
  useInstances(frondRef, placed.palms);
  useInstances(treeRef, placed.trees);
  useInstances(shrubRef, placed.shrubs);
  useInstances(poleRef, placed.lamps);
  useInstances(headRef, placed.lamps);
  const poolItems = useMemo(
    () =>
      placed.lamps.map((l) => ({
        p: [l.p[0] + Math.cos(l.rot) * 1.3, l.p[1] - Math.sin(l.rot) * 1.3] as Vec2,
        rot: 0,
        s: [8.5, 1, 8.5] as [number, number, number],
      })),
    [placed],
  );
  useInstances(poolRef, poolItems, 0.17);

  useFrame(() => {
    const k = sharedUniforms.uLights.value;
    own.pool.opacity = 0.32 * k;
    if (poolRef.current) poolRef.current.visible = k > 0.02;
  });

  return (
    <group name="landscaping">
      <group visible={showTrees}>
        <instancedMesh ref={trunkRef} args={[geos.trunk, mats.arch, placed.palms.length]} castShadow receiveShadow raycast={noRaycast} />
        <instancedMesh ref={frondRef} args={[geos.fronds, own.fronds, placed.palms.length]} castShadow raycast={noRaycast} />
        <instancedMesh ref={treeRef} args={[geos.tree, mats.arch, placed.trees.length]} castShadow receiveShadow raycast={noRaycast} />
        <instancedMesh ref={shrubRef} args={[geos.shrub, mats.arch, placed.shrubs.length]} receiveShadow raycast={noRaycast} />
      </group>
      <instancedMesh ref={poleRef} args={[geos.pole, mats.arch, placed.lamps.length]} raycast={noRaycast} />
      <instancedMesh ref={headRef} args={[geos.head, mats.lit, placed.lamps.length]} raycast={noRaycast} />
      <instancedMesh ref={poolRef} args={[geos.pool, own.pool, poolItems.length]} renderOrder={4} raycast={noRaycast} />
    </group>
  );
}
