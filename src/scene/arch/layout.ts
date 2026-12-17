import type { ClubhouseRecord, RoadRecord, SerenityData, Vec2, VillaRecord } from '../../types/serenity';
import { distToPolyline, localToWorld, pointInPolygon, polygonCentroid, rectCorners } from '../../lib/geo';

/**
 * Shared spatial layout used by several scene layers (parks, water, landscaping) so that
 * e.g. the pool water and the pool deck, or the courts and the tree-rejection test, agree.
 */

export interface RectFeature {
  id: string;
  kind:
    | 'badminton'
    | 'volleyball'
    | 'basketball'
    | 'openGym'
    | 'cricket'
    | 'stage'
    | 'coveredStage'
    | 'seating'
    | 'pergola'
    | 'deck'
    | 'seniorSeating'
    | 'stoneBand'
    | 'play'
    | 'waterFeature'
    | 'amphitheatre';
  center: Vec2;
  /** [x, z] in the feature's local frame */
  size: Vec2;
  rotationY: number;
}

export interface CircleFeature {
  id: string;
  center: Vec2;
  radius: number;
}

export interface ParkLayout {
  features: RectFeature[];
  amphitheatre: { focus: Vec2; facingAngle: number; radii: number[]; halfArc: number } | null;
  mounds: CircleFeature[];
  steppingStones: Vec2[];
  pathways: { pts: Vec2[]; width: number }[];
  sahavasWater: CircleFeature | null;
  /** amenity codes whose 3D feature was moved to fit inside its park: where it is drawn now */
  moved: Record<string, Vec2>;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

function rectInside(center: Vec2, size: Vec2, rot: number, poly: Vec2[], margin = 0.6): boolean {
  const c = rectCorners(center, [size[0] + margin * 2, size[1] + margin * 2], rot);
  return c.every((p) => pointInPolygon(p, poly));
}

function rectsOverlap(a: RectFeature, b: RectFeature, margin = 1): boolean {
  // conservative circle test is enough for park furniture placement
  const ra = Math.hypot(a.size[0], a.size[1]) / 2;
  const rb = Math.hypot(b.size[0], b.size[1]) / 2;
  const d = Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1]);
  if (d > ra + rb + margin) return false;
  // separating axis on the two rectangles
  const corners = (r: RectFeature) => rectCorners(r.center, r.size, r.rotationY);
  const ca = corners(a);
  const cb = corners(b);
  const axes: Vec2[] = [];
  for (const cs of [ca, cb])
    for (let i = 0; i < 2; i++) {
      const e: Vec2 = [cs[i + 1][0] - cs[i][0], cs[i + 1][1] - cs[i][1]];
      const l = Math.hypot(e[0], e[1]);
      axes.push([-e[1] / l, e[0] / l]);
    }
  for (const ax of axes) {
    const proj = (cs: Vec2[]) => cs.map((p) => p[0] * ax[0] + p[1] * ax[1]);
    const pa = proj(ca);
    const pb = proj(cb);
    if (Math.max(...pa) + margin < Math.min(...pb) || Math.max(...pb) + margin < Math.min(...pa)) return false;
  }
  return true;
}

/**
 * Moves the stage + amphitheatre group (stage platform at the focus, tiers fanned towards the
 * amphitheatre) toward the park centroid until all of it lies inside the park with a margin —
 * its surveyed point sits at the park's edge, so the tiers would otherwise run onto the road.
 * The margin keeps it clear of the park's perimeter walkway too.
 */
function fitAmphitheatre(focus: Vec2, stageSize: Vec2, facing: number, outerR: number, halfArc: number, poly: Vec2[], margin = 3.4): Vec2 {
  const target = polygonCentroid(poly);
  const edge = (p: Vec2) => {
    let d = Infinity;
    for (let i = 0; i < poly.length; i++) d = Math.min(d, distToPolyline(p, [poly[i], poly[(i + 1) % poly.length]]));
    return d;
  };
  const outline = (c: Vec2): Vec2[] => {
    const pts: Vec2[] = rectCorners(c, stageSize, 0);
    for (let k = 0; k <= 16; k++) {
      const a = facing - halfArc + (2 * halfArc * k) / 16;
      pts.push([c[0] + Math.cos(a) * outerR, c[1] + Math.sin(a) * outerR]);
    }
    return pts;
  };
  const fits = (c: Vec2) => outline(c).every((p) => pointInPolygon(p, poly) && edge(p) >= margin);
  let c: Vec2 = [...focus];
  for (let i = 0; i < 200 && !fits(c); i++) {
    const dx = target[0] - c[0];
    const dz = target[1] - c[1];
    const L = Math.hypot(dx, dz);
    if (L < 0.25) break;
    c = [c[0] + (dx / L) * 0.25, c[1] + (dz / L) * 0.25];
  }
  return c;
}

/** Moves a rect toward the polygon centroid until it fits and doesn't overlap already placed rects. */
function fitRect(f: RectFeature, poly: Vec2[], placed: RectFeature[]): RectFeature {
  const target = polygonCentroid(poly);
  const out = { ...f, center: [...f.center] as Vec2 };
  for (let i = 0; i < 160; i++) {
    const ok = rectInside(out.center, out.size, out.rotationY, poly) && !placed.some((p) => rectsOverlap(out, p));
    if (ok) return out;
    const dx = target[0] - out.center[0];
    const dz = target[1] - out.center[1];
    const L = Math.hypot(dx, dz);
    if (L < 0.5) {
      // at the centroid and still colliding: nudge away from the overlapping feature
      const other = placed.find((p) => rectsOverlap(out, p));
      if (!other) return out;
      const ox = out.center[0] - other.center[0];
      const oz = out.center[1] - other.center[1];
      const ol = Math.hypot(ox, oz) || 1;
      out.center = [out.center[0] + (ox / ol) * 0.5, out.center[1] + (oz / ol) * 0.5];
      continue;
    }
    out.center = [out.center[0] + (dx / L) * 0.5, out.center[1] + (dz / L) * 0.5];
  }
  return out;
}

export function computeParkLayout(data: SerenityData): ParkLayout {
  const am = new Map(data.amenities.map((a) => [a.code, a]));
  const park = new Map(data.parks.map((p) => [p.id, p]));
  const features: RectFeature[] = [];
  const moved: Record<string, Vec2> = {};
  const pos = (code: string): Vec2 | null => am.get(code)?.positionXZ ?? null;

  // ---- Veer Garden courts, fitted inside the triangle ----
  const veer = park.get('veer-garden');
  if (veer) {
    const placed: RectFeature[] = [];
    const specs: [string, RectFeature['kind'], Vec2][] = [
      ['16', 'badminton', [15, 8]],
      ['17', 'volleyball', [20, 11]],
      ['19', 'basketball', [12, 11]],
      ['18', 'openGym', [10, 8]],
    ];
    for (const [code, kind, size] of specs) {
      const p = pos(code);
      if (!p) continue;
      const f = fitRect({ id: `court-${code}`, kind, center: p, size, rotationY: 0 }, veer.polygonXZ, placed);
      placed.push(f);
      features.push(f);
    }
  }
  // Cricket practice net — aligned with the 120-ft road in the NW sports pocket.
  const cricket = pos('21');
  if (cricket) {
    // align the 24 m net tunnel with the nearest compound-wall run and keep it clear of the wall
    const B = data.site.boundaryXZ;
    let best = { d: Infinity, a: B[0], b: B[1] };
    for (let i = 0; i < B.length; i++) {
      const a = B[i];
      const b = B[(i + 1) % B.length];
      const d = distToPolyline(cricket, [a, b]);
      if (d < best.d) best = { d, a, b };
    }
    const ex = best.b[0] - best.a[0];
    const ez = best.b[1] - best.a[1];
    const el = Math.hypot(ex, ez);
    const rot = -Math.atan2(ez, ex);
    let center: Vec2 = [...cricket];
    // inward normal = the side the site centroid is on
    const sc = polygonCentroid(B);
    let nx = -ez / el;
    let nz = ex / el;
    if ((sc[0] - best.a[0]) * nx + (sc[1] - best.a[1]) * nz < 0) {
      nx = -nx;
      nz = -nz;
    }
    const need = 4.5 - best.d;
    if (need > 0) center = [center[0] + nx * need, center[1] + nz * need];
    features.push({ id: 'cricket-net', kind: 'cricket', center, size: [24, 4], rotationY: rot });
  }

  // ---- Sahavas ----
  let amphitheatre: ParkLayout['amphitheatre'] = null;
  let sahavasWater: CircleFeature | null = null;
  const sah = park.get('sahavas');
  const stage = pos('07');
  const amph = pos('13');
  if (sah && stage && amph) {
    const facingAngle = Math.atan2(amph[1] - stage[1], amph[0] - stage[0]);
    const radii = [5.2, 6.4, 7.6, 8.8, 10.0];
    const halfArc = rad(62);
    const stageSize: Vec2 = [6, 6];
    const focus = fitAmphitheatre(stage, stageSize, facingAngle, radii[radii.length - 1] + 1.15, halfArc, sah.polygonXZ);
    amphitheatre = { focus, facingAngle, radii, halfArc };
    features.push({ id: 'stage-07', kind: 'stage', center: focus, size: stageSize, rotationY: 0 });
    if (focus[0] !== stage[0] || focus[1] !== stage[1]) {
      moved['07'] = focus;
      moved['13'] = [amph[0] + focus[0] - stage[0], amph[1] + focus[1] - stage[1]];
    }
  }
  const cstage = pos('14');
  if (cstage) {
    const placedSah = features.filter((f) => f.id === 'stage-07');
    const f = { id: 'covered-stage-14', kind: 'coveredStage' as const, center: cstage, size: [10, 6] as Vec2, rotationY: Math.PI };
    const fitted = sah ? fitRect(f, sah.polygonXZ, placedSah) : f;
    features.push(fitted);
    if (fitted.center[0] !== cstage[0] || fitted.center[1] !== cstage[1]) moved['14'] = fitted.center;
  }
  const seat08 = pos('08');
  if (seat08) features.push({ id: 'seating-08', kind: 'seating', center: seat08, size: [7, 5], rotationY: 0.4 });
  if (sah) {
    const [cx, cz] = polygonCentroid(sah.polygonXZ);
    // small water feature in the park's north-east lobe (plan legend 10 inside Sahavas)
    const wf: Vec2 = [cx + 8, cz - 15];
    if (pointInPolygon(wf, sah.polygonXZ)) sahavasWater = { id: 'sahavas-water', center: wf, radius: 2.4 };
  }

  // ---- Ekaanth ----
  const p03 = pos('03');
  if (p03) features.push({ id: 'pergola-03', kind: 'pergola', center: p03, size: [6.5, 4], rotationY: 0.45 });
  const p20 = pos('20');
  if (p20) features.push({ id: 'deck-20', kind: 'deck', center: p20, size: [6, 5], rotationY: 0.45 });
  const p23 = pos('23');
  if (p23) features.push({ id: 'senior-23', kind: 'seniorSeating', center: p23, size: [5, 3.5], rotationY: 0.45 });
  const p15 = pos('15');
  if (p15) features.push({ id: 'stone-band-15', kind: 'stoneBand', center: p15, size: [26, 1.4], rotationY: 0.6 });

  // ---- Ananda Vana ----
  const p04 = pos('04');
  if (p04) features.push({ id: 'play-04', kind: 'play', center: p04, size: [9, 6.5], rotationY: 0 });

  // ---- Mounds, stepping stones, pathways ----
  const mounds: CircleFeature[] = [];
  const p05 = pos('05');
  if (p05) {
    mounds.push({ id: 'mound-a', center: [p05[0] - 6, p05[1] + 1], radius: 4.2 });
    mounds.push({ id: 'mound-b', center: [p05[0] + 5, p05[1] - 0.5], radius: 3.4 });
  }
  const ana = park.get('ananda-vana');
  if (ana) {
    const [cx, cz] = polygonCentroid(ana.polygonXZ);
    mounds.push({ id: 'mound-ananda', center: [cx - 6, cz - 2], radius: 4 });
  }
  const steppingStones: Vec2[] = [];
  const p09 = pos('09');
  if (p09) for (let i = -5; i <= 5; i++) steppingStones.push([p09[0] + i * 1.15, p09[1] + Math.sin(i * 0.7) * 0.9]);

  const pathways: ParkLayout['pathways'] = [];
  const aranya = park.get('aranya');
  if (aranya) {
    const [a, b, c, d] = aranya.polygonXZ;
    const mid = (p: Vec2, q: Vec2): Vec2 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const s = mid(a, d);
    const e = mid(b, c);
    const pts: Vec2[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const x = s[0] + (e[0] - s[0]) * t;
      const z = s[1] + (e[1] - s[1]) * t + Math.sin(t * Math.PI * 7) * 2.2;
      pts.push([x, z]);
    }
    pathways.push({ pts, width: 1.6 });
  }
  if (ana) {
    const c = polygonCentroid(ana.polygonXZ);
    const inset = ana.polygonXZ.map((p) => [p[0] + (c[0] - p[0]) * 0.22, p[1] + (c[1] - p[1]) * 0.22] as Vec2);
    pathways.push({ pts: [...inset, inset[0]], width: 1.8 });
  }
  const ek = park.get('ekaanth');
  if (ek && p03 && p20 && p23 && p15) {
    pathways.push({ pts: [p23, p20, p03, p15], width: 1.6 });
  }
  if (sah) {
    const c = polygonCentroid(sah.polygonXZ);
    const inset = sah.polygonXZ.map((p) => [p[0] + (c[0] - p[0]) * 0.12, p[1] + (c[1] - p[1]) * 0.12] as Vec2);
    pathways.push({ pts: [...inset, inset[0]], width: 2 });
  }

  return { features, amphitheatre, mounds, steppingStones, pathways, sahavasWater, moved };
}

// ---------------------------------------------------------------------------------------------
// Club Serene / entrance local layouts
// ---------------------------------------------------------------------------------------------

/** Club Serene local layout (frame: club position/rotation; +Z = south facade). */
export const CLUB_SERENE = {
  half: [13.5, 13] as Vec2,
  /** pool deck zone (NE quadrant, behind the tower) */
  deck: { x0: 2.5, x1: 13.5, z0: -13, z1: 1.6 },
  pool: { x0: 6.4, x1: 12.6, z0: -12.0, z1: 0.0 },
  waterY: 0.36,
};

export function clubPoolWorld(club: ClubhouseRecord): Vec2[] {
  const p = CLUB_SERENE.pool;
  return ([
    [p.x0, p.z0],
    [p.x1, p.z0],
    [p.x1, p.z1],
    [p.x0, p.z1],
  ] as Vec2[]).map((q) => localToWorld(club.positionXZ, club.rotationY, q));
}

/** Entrance reflection pool (frame: feature wall position/rotation; +Z = signage face). */
export const FEATURE_WALL = {
  pool: { x0: -7.6, x1: 7.6, z0: 0.75, z1: 3.9 },
  waterY: 0.42,
  wallHalfWidth: 8,
  wallHeight: 5.6,
  /** water sheet on the right-hand panel (lettering sits on the left) */
  fall: { x0: 3.0, x1: 6.8, z: 0.7, top: 5.0, bottom: 0.42 },
};

// ---------------------------------------------------------------------------------------------
// Road corrections
// ---------------------------------------------------------------------------------------------

/** Road records used by the scene (the generator places the master-plan roads correctly). */
export function resolveRoads(data: SerenityData): RoadRecord[] {
  return data.roads.roads;
}

// ---------------------------------------------------------------------------------------------
// Occupancy (placement rejection for trees, lamps, sidewalks)
// ---------------------------------------------------------------------------------------------

export interface Occupancy {
  inVillaPlot(p: Vec2, margin?: number): boolean;
  onRoad(p: Vec2, margin?: number): boolean;
  inClubhouse(p: Vec2, margin?: number): boolean;
  inPark(p: Vec2): boolean;
  inParcel(p: Vec2): boolean;
  inSite(p: Vec2): boolean;
  inFeature(p: Vec2, margin?: number): boolean;
  nearEntrance(p: Vec2, r?: number): boolean;
  onCyclingTrack(p: Vec2, margin?: number): boolean;
}

function inRotRect(p: Vec2, center: Vec2, size: Vec2, rot: number, margin: number): boolean {
  const dx = p[0] - center[0];
  const dz = p[1] - center[1];
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) <= size[0] / 2 + margin && Math.abs(lz) <= size[1] / 2 + margin;
}

export function buildOccupancy(data: SerenityData, layout: ParkLayout, roads: RoadRecord[] = resolveRoads(data)): Occupancy {
  // spatial hash for villas
  const CELL = 24;
  const grid = new Map<string, VillaRecord[]>();
  const key = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  for (const v of data.villas) {
    const r = Math.hypot(v.footprintXZ[0], v.footprintXZ[1]) / 2 + 3;
    const [vx, vz] = v.positionXZ;
    for (let gx = Math.floor((vx - r) / CELL); gx <= Math.floor((vx + r) / CELL); gx++)
      for (let gz = Math.floor((vz - r) / CELL); gz <= Math.floor((vz + r) / CELL); gz++) {
        const k = `${gx},${gz}`;
        const arr = grid.get(k) ?? [];
        arr.push(v);
        grid.set(k, arr);
      }
  }
  const e = data.site.entrance;
  return {
    inVillaPlot(p, margin = 0) {
      const arr = grid.get(key(p[0], p[1]));
      if (!arr) return false;
      return arr.some((v) => inRotRect(p, v.positionXZ, v.footprintXZ, v.rotationY, margin));
    },
    onRoad(p, margin = 0) {
      return roads.some((r) => distToPolyline(p, r.points) <= r.widthM / 2 + margin);
    },
    inClubhouse(p, margin = 0) {
      return data.clubhouses.some((c) => inRotRect(p, c.positionXZ, c.footprintXZ, c.rotationY, margin + (c.id === 'club-serene' ? 3.5 : 3)));
    },
    inPark(p) {
      return data.parks.some((k) => pointInPolygon(p, k.polygonXZ));
    },
    inParcel(p) {
      return data.site.futureDevelopment.some((f) => pointInPolygon(p, f.polygonXZ));
    },
    inSite(p) {
      return pointInPolygon(p, data.site.boundaryXZ);
    },
    inFeature(p, margin = 0) {
      if (layout.features.some((f) => inRotRect(p, f.center, f.size, f.rotationY, margin))) return true;
      if (layout.amphitheatre) {
        const a = layout.amphitheatre;
        const d = Math.hypot(p[0] - a.focus[0], p[1] - a.focus[1]);
        if (d < a.radii[a.radii.length - 1] + 1 + margin) return true;
      }
      if (layout.mounds.some((m) => Math.hypot(p[0] - m.center[0], p[1] - m.center[1]) < m.radius * 0.6)) return true;
      return false;
    },
    nearEntrance(p, r = 14) {
      return [e.featureWallXZ, e.gateXZ, e.archXZ].some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < r);
    },
    onCyclingTrack(p, margin = 0) {
      const t = data.roads.cyclingTrack;
      return distToPolyline(p, t.closed ? [...t.points, t.points[0]] : t.points) <= t.widthM / 2 + margin;
    },
  };
}
