// Glentree Serenity — master plan digitizer.
// Converts hand-digitized coordinates from "Serenity master plan Aug2026.pdf" (PDF points, page 1008×612pt)
// into the local meter grid used by the 3D tour and writes /public/data/*.json.
//
// Coordinate system: 1 unit = 1 m, +X = East, -Z = North, Y = up.
// Origin = plan point (520, 270) pt (roughly the Sahavas central park). Scale 0.67 m/pt was calibrated
// from plot pitches (45' / 40' / 34'-5" frontages) and cross-checked against the 18-acre site area.
//
// Run: node scripts/generate-data.mjs

import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('public/data');
fs.mkdirSync(OUT, { recursive: true });

const S = 0.67;
const OX = 520;
const OY = 270;
const FT = 0.3048;
const SQYD_M2 = 0.83613;

const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;
/** plan point (pt) → [x, z] meters */
const P = (x, y) => [r2((x - OX) * S), r2((y - OY) * S)];
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// ---------------------------------------------------------------------------------------------
// Typologies (Brochure pp. 11–16)
// ---------------------------------------------------------------------------------------------
const TYPOLOGIES = {
  V200E: {
    label: '200 Sq. Yds. East Facing Villa',
    plotSqYds: 200, dimensionsFt: `34'-5" × 52'-6"`, facing: 'East', bhk: 3,
    bhkConfig: '3 BHK + Multipurpose Triplex Villa',
    floorBreakdown: { gf: 1246, ff: 1246, sf: 384 },
    villaNumbers: [...range(46, 49), 68, 74, ...range(84, 88), ...range(98, 101)],
    brochurePage: 11,
  },
  V200W: {
    label: '200 Sq. Yds. West Facing Villa',
    plotSqYds: 200, dimensionsFt: `34'-5" × 52'-6"`, facing: 'West', bhk: 3,
    bhkConfig: '3 BHK + Multipurpose Triplex Villa',
    floorBreakdown: { gf: 1196, ff: 1246, sf: 394 },
    villaNumbers: [...range(41, 43), ...range(51, 54), 61, 62, 65, 71, ...range(77, 81), ...range(91, 94)],
    brochurePage: 12,
  },
  V267E: {
    label: '267 Sq. Yds. East Facing Villa',
    plotSqYds: 267, dimensionsFt: `40' × 60'`, facing: 'East', bhk: 4,
    bhkConfig: '4 BHK + Multipurpose Triplex Villa',
    floorBreakdown: { gf: 1455, ff: 1404, sf: 856 },
    villaNumbers: [...range(15, 18), 26, 27, 122, 131, 132, ...range(144, 148), ...range(159, 162), ...range(171, 173), ...range(181, 184)],
    brochurePage: 13,
  },
  V267W: {
    label: '267 Sq. Yds. West Facing Villa',
    plotSqYds: 267, dimensionsFt: `40' × 60'`, facing: 'West', bhk: 4,
    bhkConfig: '4 BHK + Multipurpose Triplex Villa',
    floorBreakdown: { gf: 1409, ff: 1399, sf: 877 },
    villaNumbers: [...range(21, 23), 30, ...range(124, 126), ...range(135, 141), ...range(153, 156), ...range(165, 168), ...range(175, 178)],
    brochurePage: 14,
  },
  V300E: {
    label: '300 Sq. Yds. East Facing Triplex Villa',
    plotSqYds: 300, dimensionsFt: `45' × 60'`, facing: 'East', bhk: 4,
    bhkConfig: '4 BHK + Maid Room + Multipurpose Triplex Villa',
    floorBreakdown: { gf: 1697, ff: 1627, sf: 962 },
    villaNumbers: [...range(2, 6), 19, 28, 33, ...range(117, 121), 129, 130, 143, 158, 170, 180],
    brochurePage: 15,
  },
  V300W: {
    label: '300 Sq. Yds. West Facing Triplex Villa',
    plotSqYds: 300, dimensionsFt: `45' × 60'`, facing: 'West', bhk: 4,
    bhkConfig: '4 BHK + Maid Room + Multipurpose Triplex Villa',
    floorBreakdown: { gf: 1645, ff: 1613, sf: 1018 },
    villaNumbers: [...range(7, 11), 20, 29, ...range(109, 114), 127, 128, 142, 152, 157, 169, 179],
    brochurePage: 16,
  },
};

const FRONTAGE = { 200: (34 + 5 / 12) * FT, 267: 40 * FT, 300: 45 * FT };
const DEPTH = { 200: 52.5 * FT, 267: 60 * FT, 300: 60 * FT };

// Corner / custom plots read off the master plan (plot number → sq. yds.)
const CORNER_SQYDS = {
  1: 525, 12: 291, 13: 312, 14: 382, 24: 413, 25: 328, 31: 362, 32: 290, 34: 363,
  35: 230, 36: 214, 37: 220, 38: 227, 39: 306, 40: 287, 44: 222, 45: 222, 50: 209,
  55: 222, 56: 254, 57: 230, 58: 230, 59: 293, 60: 256, 63: 222, 64: 295, 66: 215,
  67: 215, 69: 272, 70: 235, 72: 215, 73: 215, 75: 212, 76: 202, 82: 332, 83: 275,
  89: 204, 90: 208, 95: 239, 96: 237, 97: 234, 102: 211, 103: 296, 104: 218, 105: 208,
  106: 199, 108: 303, 115: 342, 116: 573, 123: 278, 133: 207, 134: 249, 149: 247,
  150: 197, 151: 327, 163: 291, 164: 162, 174: 202, 185: 229,
};

// ---------------------------------------------------------------------------------------------
// Villa blocks digitized from the master plan. cols = [westColX, eastColX] in pt.
// rows = [westVillaNo | null, eastVillaNo | null, rowY(pt)], optional per-villa y overrides.
// West column villas face West (road on their west); east column villas face East.
// ---------------------------------------------------------------------------------------------
const BLOCKS = [
  { id: 'NE-A', cols: [796.9, 823.75], base: 300, rows: [[13, null, 68.4], [12, 1, 86.9, { 1: 84 }], [11, 2, 107.5], [10, 3, 128.75], [9, 4, 149.4], [8, 5, 168.1], [7, 6, 189.4]] },
  { id: 'NE-B', cols: [728.1, 754.6], base: 267, rows: [[null, 14, 97.5], [24, 15, 115.3], [23, 16, 133.75], [22, 17, 151.9], [21, 18, 170.6], [20, 19, 190]] },
  { id: 'NE-C', cols: [660, 686.25], base: 267, rows: [[null, 25, 133.75], [31, 26, 151.9], [30, 27, 170.6], [29, 28, 190]] },
  { id: 'N1', cols: [594.2, 619.2], base: 300, rows: [[null, 32, 171.7], [34, 33, 190.5]] },
  { id: 'N2-W', cols: [355, 380], base: 200, rows: [[60, 59, 150], [61, 58, 165.8], [62, 57, 181.7], [63, 56, 198.3]] },
  { id: 'N2-M', cols: [420, 443], base: 200, rows: [[null, 50, 119.2], [51, 49, 134.2], [52, 48, 150.8], [53, 47, 166.7], [54, 46, 181.7], [55, 45, 198.3]] },
  { id: 'N2-E', cols: [480.8, 504.2], base: 200, rows: [[40, 39, 134.2], [41, 38, 150.8], [42, 37, 166.7], [43, 36, 181.7], [44, 35, 198.3]] },
  { id: 'W1-A', cols: [86, 109], base: 200, rows: [[66, 67, 290], [65, 68, 306], [64, 69, 322]] },
  { id: 'W1-B', cols: [144, 168], base: 200, rows: [[72, 73, 290], [71, 74, 306], [70, 75, 322]] },
  { id: 'W2-A', cols: [209, 232.4], base: 200, rows: [[82, 83, 300], [81, 84, 318], [80, 85, 334], [79, 86, 350], [78, 87, 365], [77, 88, 381], [76, 89, 396]] },
  { id: 'W2-B', cols: [271, 294], base: 200, rows: [[96, null, 304], [95, 97, 318], [94, 98, 334], [93, 99, 350], [92, 100, 365], [91, 101, 381], [90, 102, 397]] },
  { id: 'C1', cols: [456, 483], base: 300, rows: [[115, 116, 290, { 116: 286 }], [114, 117, 311], [113, 118, 331], [112, 119, 351], [111, 120, 372], [110, 121, 392], [109, 122, 412], [108, null, 427]] },
  { id: 'C2', cols: [524, 551], base: 300, rows: [[128, 129, 311], [127, 130, 331], [126, 131, 350], [125, 132, 368], [124, 133, 387], [123, null, 401]] },
  { id: 'E1-A', cols: [592, 619], base: 267, rows: [[142, 143, 232], [141, 144, 252], [140, 145, 270], [139, 146, 288], [138, 147, 306], [137, 148, 325], [136, 149, 342], [135, 150, 360], [134, null, 375]] },
  { id: 'E1-B', cols: [661, 688], base: 267, rows: [[157, 158, 232], [156, 159, 252], [155, 160, 270], [154, 161, 288], [153, 162, 306], [152, 163, 325], [151, null, 340]] },
  { id: 'E2-A', cols: [729, 756], base: 267, rows: [[169, 170, 231], [168, 171, 252], [167, 172, 270], [166, 173, 289], [165, 174, 307], [164, null, 320]] },
  { id: 'E2-B', cols: [797, 824], base: 267, rows: [[179, 180, 231], [178, 181, 252], [177, 182, 270], [176, 183, 289], [175, 184, 307], [null, 185, 320]] },
];
// South block 103–106: plots face North onto the 30-ft road south of the W2 cluster.
const NORTH_FACING = [[103, 318.4, 418], [104, 334, 418], [105, 349.4, 418], [106, 365, 418]];

const typologyOf = {};
for (const [id, t] of Object.entries(TYPOLOGIES)) for (const n of t.villaNumbers) typologyOf[n] = id;

function sizeClassFor(sqyds) {
  if (sqyds <= 235) return 200;
  if (sqyds <= 285) return 267;
  return 300;
}
function hash01(n) {
  let h = (n * 2654435761) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
function statusFor(n) {
  const r = hash01(n * 7 + 3);
  if (r < 0.31) return 'sold';
  if (r < 0.45) return 'hold';
  return 'available';
}
function ftIn(m) {
  const totalIn = Math.round(m / FT * 12);
  const f = Math.floor(totalIn / 12);
  const i = totalIn % 12;
  return i ? `${f}'-${i}"` : `${f}'`;
}

const raw = []; // {n, x, y, col:'W'|'E'|'N', block, base}
for (const b of BLOCKS) {
  for (const row of b.rows) {
    const [w, e, y, over] = row;
    if (w != null) raw.push({ n: w, x: b.cols[0], y: over?.[w] ?? y, col: 'W', block: b.id, base: b.base });
    if (e != null) raw.push({ n: e, x: b.cols[1], y: over?.[e] ?? y, col: 'E', block: b.id, base: b.base });
  }
}
for (const [n, x, y] of NORTH_FACING) raw.push({ n, x, y, col: 'N', block: 'S1', base: 200 });

const nums = raw.map((r) => r.n).sort((a, b) => a - b);
const dupes = nums.filter((n, i) => nums[i - 1] === n);
if (dupes.length) throw new Error('Duplicate villa numbers: ' + dupes.join(','));
if (raw.length !== 184) throw new Error(`Expected 184 villas, got ${raw.length}`);

const villas = raw.map((r) => {
  const typId = typologyOf[r.n] ?? 'V_CORNER';
  const isCorner = typId === 'V_CORNER';
  const typ = TYPOLOGIES[typId];
  const plotSqYds = isCorner ? CORNER_SQYDS[r.n] : typ.plotSqYds;
  if (plotSqYds == null) throw new Error('Missing plot size for villa ' + r.n);
  const sizeClass = isCorner ? sizeClassFor(plotSqYds) : typ.plotSqYds;
  const facing = r.col === 'W' ? 'West' : r.col === 'E' ? 'East' : 'North';
  if (!isCorner && typ.facing !== facing) throw new Error(`Facing mismatch for villa ${r.n}: plan ${facing} vs brochure ${typ.facing}`);
  const rotationY = facing === 'East' ? Math.PI / 2 : facing === 'West' ? -Math.PI / 2 : Math.PI;

  // pitch available in the column (for frontage clamping)
  const sameCol = raw.filter((o) => o !== r && o.block === r.block && o.col === r.col);
  const pitchPt = sameCol.length ? Math.min(...sameCol.map((o) => Math.abs(o.y - r.y))) : 99;
  const pitchM = r.col === 'N' ? 15.4 * S : pitchPt * S;

  const depth = r.col === 'N' ? DEPTH[200] : DEPTH[r.base];
  let frontage = isCorner ? (plotSqYds * SQYD_M2) / depth : FRONTAGE[sizeClass];
  if (isCorner) frontage = Math.min(Math.max(frontage, FRONTAGE[200] * 0.8), pitchM - 0.25, FRONTAGE[300] * 1.35);
  else frontage = Math.min(frontage, pitchM - 0.1);

  let bhk = sizeClass === 200 ? 3 : 4;
  let bhkConfig; let floorBreakdown; let dimensionsFt;
  if (isCorner) {
    const baseId = `V${sizeClass}${facing === 'West' ? 'W' : 'E'}`;
    const base = TYPOLOGIES[baseId];
    const ratio = Math.min(Math.max(plotSqYds / base.plotSqYds, 0.85), 1.6);
    const k = 1 + (ratio - 1) * 0.55;
    floorBreakdown = {
      gf: Math.round(base.floorBreakdown.gf * k),
      ff: Math.round(base.floorBreakdown.ff * k),
      sf: Math.round(base.floorBreakdown.sf * k),
    };
    bhkConfig = sizeClass === 300 ? '4 BHK + Maid Room + Multipurpose Corner Triplex' : `${bhk} BHK + Multipurpose Corner Triplex`;
    dimensionsFt = `≈ ${ftIn(frontage)} × ${ftIn(depth)} (irregular)`;
  } else {
    floorBreakdown = { ...typ.floorBreakdown };
    bhkConfig = typ.bhkConfig;
    dimensionsFt = typ.dimensionsFt;
  }
  const builtUpSft = floorBreakdown.gf + floorBreakdown.ff + floorBreakdown.sf;
  const [x, z] = P(r.x, r.y);
  return {
    villaNumber: r.n,
    typologyId: typId,
    sizeClass,
    plotSqYds,
    dimensionsFt,
    facing,
    bhk,
    bhkConfig,
    builtUpSft,
    floorBreakdown,
    roadWidthFt: 30,
    status: statusFor(r.n),
    positionXZ: [x, z],
    rotationY: r3(rotationY),
    footprintXZ: [r2(frontage), r2(depth)],
    blockId: r.block,
    isCorner,
    hasMaidRoom: sizeClass === 300,
  };
}).sort((a, b) => a.villaNumber - b.villaNumber);

// sanity: brochure counts
for (const [id, t] of Object.entries(TYPOLOGIES)) {
  const c = villas.filter((v) => v.typologyId === id).length;
  if (c !== t.villaNumbers.length) throw new Error(`${id}: ${c} vs ${t.villaNumbers.length}`);
}

const typologies = [
  ...Object.entries(TYPOLOGIES).map(([id, t]) => ({
    id,
    label: t.label,
    plotSqYds: t.plotSqYds,
    sizeClass: t.plotSqYds,
    dimensionsFt: t.dimensionsFt,
    facing: t.facing,
    bhk: t.bhk,
    bhkConfig: t.bhkConfig,
    floorBreakdown: t.floorBreakdown,
    builtUpSft: t.floorBreakdown.gf + t.floorBreakdown.ff + t.floorBreakdown.sf,
    unitCount: t.villaNumbers.length,
    villaNumbers: t.villaNumbers,
    brochurePage: t.brochurePage,
  })),
  {
    id: 'V_CORNER',
    label: 'Corner / Custom Plot Triplex Villa',
    plotSqYds: 0,
    sizeClass: 267,
    dimensionsFt: 'Per Master Plan',
    facing: 'East',
    bhk: 4,
    bhkConfig: '3 or 4 BHK Corner Triplex',
    floorBreakdown: { gf: 0, ff: 0, sf: 0 },
    builtUpSft: 0,
    unitCount: villas.filter((v) => v.isCorner).length,
    villaNumbers: villas.filter((v) => v.isCorner).map((v) => v.villaNumber),
    brochurePage: null,
  },
];

// ---------------------------------------------------------------------------------------------
// Roads
// ---------------------------------------------------------------------------------------------
function offsetLine(points, d) {
  // Offset a line by d meters along n = (-dz, dx). With +X East and +Z South this is the
  // RIGHT-hand side of the travel direction on a north-up map (e.g. travelling North → East).
  const [a, b] = [points[0], points[points.length - 1]];
  const dx = b[0] - a[0]; const dz = b[1] - a[1];
  const L = Math.hypot(dx, dz);
  const nx = -dz / L; const nz = dx / L;
  return points.map(([x, z]) => [r2(x + nx * d), r2(z + nz * d)]);
}
// 150-ft road: digitized west (site-side) edge, shifted east by half the true width.
const w150 = [P(957.5 - 0.225 * (600 - 225), 600), P(957.5 - 0.225 * (-120 - 225), -120)];
// travel S→N; n points East, so +half-width moves the centreline East (away from the site)
const c150 = offsetLine(w150, (150 * FT) / 2);
// 120-ft road: drawn centreline (through the 60-ft junction at pt (190,150), slope -0.769),
// shifted north-west so its south-east edge sits on the plan's drawn edge.
const d120 = [P(-140, 403.8), P(520, -103.8)];
const c120 = offsetLine(d120, -13.5); // travel SW→NE; n points SE, negative = NW
const c60 = [P(197, 149), P(560, 610)];

const road = (id, name, label, widthFt, kind, ptPoints, extra = {}) => ({
  id, name, label, widthFt, widthM: r2(widthFt * FT), kind,
  points: ptPoints.map(([x, y]) => P(x, y)),
  ...extra,
});

const roads = [
  { id: 'mp-150', name: '150-ft Master Plan Road', label: '150 FT WIDE MASTER PLAN ROAD → ORR · SRISAILAM RD · AIRPORT', widthFt: 150, widthM: r2(150 * FT), kind: 'masterplan', points: c150, medianWidthM: 3, external: true },
  { id: 'mp-120', name: 'Proposed 120-ft HMDA Master Plan Road', label: 'PROPOSED 120 FT HMDA MASTER PLAN ROAD → SRISAILAM RD · HAYATHNAGAR', widthFt: 120, widthM: r2(120 * FT), kind: 'masterplan', points: c120, medianWidthM: 2.5, external: true },
  { id: 'mp-60', name: 'Proposed 60-ft HMDA Master Plan Road', label: 'PROPOSED 60 FT HMDA MASTER PLAN ROAD', widthFt: 60, widthM: r2(60 * FT), kind: 'masterplan', points: c60, medianWidthM: 2.4, external: true },
  road('spine-east', '40-ft Entrance Boulevard', '40 FT WIDE ROAD', 40, 'primary', [[966, 208], [566, 210]]),
  road('spine-west', '40-ft North Avenue', '40 FT WIDE ROAD', 40, 'primary', [[566, 210.5], [326, 215.5]]),
  road('spine-diagonal', '40-ft Park Avenue', '40 FT WIDE ROAD', 40, 'primary', [[566, 210], [342, 328]]),
  // NE cluster (north of the boulevard)
  road('ne-30-a', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[639, 208], [639, 152]]),
  road('ne-30-b', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[708, 208], [708, 104]]),
  road('ne-30-c', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[774, 208], [774, 66]]),
  road('ne-30-d', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[842, 208], [842, 64]]),
  // SE cluster (south of the boulevard)
  road('se-30-a', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[574, 210], [574, 386]]),
  road('se-30-b', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[641, 209], [641, 366]]),
  road('se-30-c', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[708, 209], [708, 348]]),
  road('se-30-d', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[776, 208], [776, 334]]),
  road('se-30-e', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[845, 208], [845, 320]]),
  // Central villas
  road('c-30-a', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[435, 279], [435, 446]]),
  road('c-30-b', '9.0 m Avenue (300 Sq.Yd. Avenue)', '9.0 M WIDE ROAD', 30, 'secondary', [[502, 244], [502, 420]]),
  // North (N2) cluster
  road('n2-30-a', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[334, 214], [334, 134]]),
  road('n2-30-b', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[399, 213], [399, 126]]),
  road('n2-30-c', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[461, 212], [461, 110]]),
  road('n2-30-d', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[524, 211], [524, 120]]),
  // West clusters
  road('w-30-top', '30-ft Street', '30 FT WIDE ROAD', 30, 'secondary', [[60, 274], [190, 277], [300, 293], [316, 296]]),
  road('w-30-a', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[66, 274], [66, 338]]),
  road('w-30-b', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[126, 275], [126, 338]]),
  road('w-30-c', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[187, 277], [187, 405]]),
  road('w-30-d', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[249, 286], [249, 405]]),
  road('w-30-e', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[308, 293], [308, 405]]),
  road('w-30-bottom', '30-ft Street', '30 FT ROAD', 30, 'secondary', [[300, 405], [398, 405]]),
];
// label anchor = midpoint of the longest segment
for (const rd of roads) {
  const a = rd.points[0]; const b = rd.points[rd.points.length - 1];
  rd.labelAtXZ = [r2((a[0] + b[0]) / 2), r2((a[1] + b[1]) / 2)];
  rd.labelRotationY = r3(-Math.atan2(b[1] - a[1], b[0] - a[0]));
}
// Push the long external road labels near the site
roads.find((r) => r.id === 'mp-150').labelAtXZ = P(985, 120);
roads.find((r) => r.id === 'mp-120').labelAtXZ = P(170, 150);
roads.find((r) => r.id === 'mp-60').labelAtXZ = P(330, 320);

// Cycling track: a continuous loop around the SE villa district. Along roads it is a painted
// terracotta lane on the road edge; along the south it runs through the perimeter green belt.
function intersect([a1, a2], [b1, b2]) {
  const d1 = [a2[0] - a1[0], a2[1] - a1[1]]; const d2 = [b2[0] - b1[0], b2[1] - b1[1]];
  const den = d1[0] * d2[1] - d1[1] * d2[0];
  const t = ((b1[0] - a1[0]) * d2[1] - (b1[1] - a1[1]) * d2[0]) / den;
  return [r2(a1[0] + d1[0] * t), r2(a1[1] + d1[1] * t)];
}
const trackSpine = offsetLine([P(966, 208), P(566, 210)], -4.6);
const trackDiag = offsetLine([P(566, 210), P(342, 328)], -4.6);
const trackWest = offsetLine([P(435, 279), P(435, 446)], -3.2);
const trackEast = offsetLine([P(845, 208), P(845, 320)], -3.2);
const beltPt = [[445, 461], [490, 440], [575, 398], [725, 358], [850, 331]];
const beltSegs = [];
for (let i = 0; i < beltPt.length - 1; i++) beltSegs.push(offsetLine([P(...beltPt[i]), P(...beltPt[i + 1])], -3.8));
const beltInner = [];
for (let i = 0; i < beltSegs.length - 1; i++) beltInner.push(intersect(beltSegs[i], beltSegs[i + 1]));
const cyclingTrack = {
  id: 'cycling-loop',
  name: 'Dedicated Cycling Track',
  widthM: 2.2,
  closed: true,
  points: [
    intersect(trackSpine, trackDiag),
    intersect(trackDiag, trackWest),
    intersect(trackWest, beltSegs[0]),
    ...beltInner,
    intersect(beltSegs[beltSegs.length - 1], trackEast),
    intersect(trackEast, trackSpine),
  ],
};

// ---------------------------------------------------------------------------------------------
// Site context
// ---------------------------------------------------------------------------------------------
const boundaryPt = [
  [52, 345], [52, 266], [118, 236], [180, 206], [228, 168], [236, 142], [318, 108], [540, 106],
  [548, 200], [575, 196], [600, 165], [700, 100], [790, 52], [850, 60], [906, 102], [906, 194],
  [952, 196], [952, 228], [850, 232], [850, 331], [725, 358], [575, 398], [490, 440], [445, 461],
  [392, 440], [300, 434], [300, 410], [180, 409], [180, 342],
];
const boundaryXZ = boundaryPt.map(([x, y]) => P(x, y));

const site = {
  description: 'Local meter grid digitized from Serenity Master Plan (Aug 2026). 1 unit = 1 m. +X East, -Z North.',
  originPlanPt: [OX, OY],
  metersPerPlanPoint: S,
  northAxis: '-Z',
  areaAcres: 18,
  boundaryXZ,
  wallGaps: [
    { id: 'main-gate', centerXZ: P(952, 210), widthM: 16 },
    { id: 'mp-60-north', centerXZ: P(214, 186), widthM: 30 },
    { id: 'mp-60-south', centerXZ: P(424, 448), widthM: 30 },
  ],
  futureDevelopment: [
    { id: 'owner-land-north', label: 'Owner Land · For Future Development', polygonXZ: [P(910, 142), P(966, 142), P(956, 191), P(910, 191)] },
    { id: 'owner-land-south', label: 'Owner Land · For Future Development', polygonXZ: [P(853, 238), P(946, 238), P(924, 334), P(853, 334)] },
  ],
  lake: { name: 'Nadergul Lake', centerXZ: [-210, -360], radiusXZ: [230, 110], rotationY: 0.42 },
  entrance: {
    gateXZ: P(940, 208),
    gateRotationY: r3(Math.PI / 2),
    archXZ: P(912, 208),
    featureWallXZ: P(948, 232),
    // wall faces the 150-ft road (east-north-east)
    featureWallRotationY: r3(Math.atan2(0.976, 0.219)),
    poolXZ: P(952.5, 233),
  },
  extentXZ: { min: [-330, -190], max: [345, 140] },
};

// ---------------------------------------------------------------------------------------------
// Parks & amenities
// ---------------------------------------------------------------------------------------------
const parks = [
  {
    id: 'sahavas', name: 'SAHAVAS', subtitle: 'The Social Park',
    centerXZ: P(540, 262),
    polygonXZ: [P(548, 222), P(567, 243), P(563, 294), P(513, 294), P(512, 245)],
    amenityCodes: ['13', '14', '06', '07', '08', '10'],
    description: 'The community\'s social heart — a stepped amphitheatre and covered stage framing a central event lawn, with shaded seating and a calming water feature for celebrations, performances and evening gatherings.',
    areaSqFt: 24500, accent: '#C9A86A',
  },
  {
    id: 'veer-garden', name: 'VEER GARDEN', subtitle: 'The Sports Park',
    centerXZ: P(406, 345),
    polygonXZ: [P(363, 330), P(426, 300), P(428, 420)],
    amenityCodes: ['16', '17', '18', '19', '21'],
    description: 'An active triangle of colour-coded courts — badminton, volleyball, basketball and an open gym — paired with a cricket practice net in the north-west sports pocket.',
    areaSqFt: 21800, accent: '#D9475E',
  },
  {
    id: 'aranya', name: 'ARANYA', subtitle: 'Forest Park',
    centerXZ: P(430, 113),
    polygonXZ: [P(318, 109), P(540, 107), P(541, 121), P(325, 124)],
    amenityCodes: ['12', '05', '02', '09'],
    description: 'A dense canopy plantation belt along the northern edge with sculpted mounds, a meandering pathway and stepping-stone trails through layered native planting.',
    areaSqFt: 14200, accent: '#4F8A4B',
  },
  {
    id: 'ekaanth', name: 'EKAANTH', subtitle: 'Serene Garden',
    centerXZ: P(112, 250),
    polygonXZ: [P(56, 266), P(118, 238), P(180, 208), P(200, 214), P(190, 268), P(60, 270)],
    amenityCodes: ['03', '20', '23', '15'],
    description: 'A quiet retreat of pergola-shaded seating, a viewing deck and senior citizens\' seating, threaded together by a textured stone band and soft ornamental grasses.',
    areaSqFt: 11600, accent: '#7FA7A2',
  },
  {
    id: 'ananda-vana', name: 'ANANDA VANA', subtitle: 'Wellness Garden',
    centerXZ: P(888, 116),
    polygonXZ: [P(853, 70), P(955, 140), P(851, 141)],
    amenityCodes: ['04', '06', '02'],
    description: 'The Club Serene garden — a wellness lawn, children\'s play area and looping garden pathway beside the clubhouse, with a western green pocket for morning walks.',
    areaSqFt: 12400, accent: '#9BBF6A',
  },
];

const amenity = (code, name, parkId, zoneLabel, category, pt, extra = {}) => ({
  code, name, parkId, zoneLabel, category, positionXZ: P(pt[0], pt[1]), ...extra,
});
const amenities = [
  amenity('01', 'Entrance Gate', null, 'Main Entrance', 'entrance', [940, 208]),
  amenity('02', 'Pathway', 'aranya', 'Aranya · Forest Park', 'landscape', [400, 116]),
  amenity('03', 'Seating Under Pergola', 'ekaanth', 'Ekaanth · Serene Garden', 'wellness', [122, 246]),
  amenity('04', "Children's Play Area", 'ananda-vana', 'Ananda Vana · Wellness Garden', 'kids', [926, 134]),
  amenity('05', 'Mound', 'aranya', 'Aranya · Forest Park', 'landscape', [470, 113]),
  amenity('06', 'Lawn', 'sahavas', 'Sahavas · The Social Park', 'social', [538, 270]),
  amenity('07', 'Stage', 'sahavas', 'Sahavas · The Social Park', 'social', [517, 268]),
  amenity('08', 'Seating Area', 'sahavas', 'Sahavas · The Social Park', 'social', [556, 252]),
  amenity('09', 'Stepping Stone', 'aranya', 'Aranya · Forest Park', 'landscape', [360, 117]),
  amenity('10', 'Water Feature', null, 'Main Entrance', 'water', [953, 236], { panoramaId: 'waterfall-entrance' }),
  amenity('11', 'Feature Wall', null, 'Main Entrance', 'entrance', [948, 230], { panoramaId: 'waterfall-entrance' }),
  amenity('12', 'Plantation', 'aranya', 'Aranya · Forest Park', 'landscape', [512, 113]),
  amenity('13', 'Amphitheatre', 'sahavas', 'Sahavas · The Social Park', 'social', [522, 250], { panoramaId: 'sahavas-amphitheatre' }),
  amenity('14', 'Covered Stage', 'sahavas', 'Sahavas · The Social Park', 'social', [537, 290]),
  amenity('15', 'Stone Band', 'ekaanth', 'Ekaanth · Serene Garden', 'landscape', [152, 234]),
  amenity('16', 'Badminton Court', 'veer-garden', 'Veer Garden · The Sports Park', 'sports', [415, 317]),
  amenity('17', 'Volleyball Court', 'veer-garden', 'Veer Garden · The Sports Park', 'sports', [395, 328], { panoramaId: 'veer-garden' }),
  amenity('18', 'Open Gym', 'veer-garden', 'Veer Garden · The Sports Park', 'sports', [403, 362]),
  amenity('19', 'Basketball Court', 'veer-garden', 'Veer Garden · The Sports Park', 'sports', [419, 380]),
  amenity('20', 'Viewing Deck', 'ekaanth', 'Ekaanth · Serene Garden', 'wellness', [91, 258]),
  amenity('21', 'Cricket Practice Net', 'veer-garden', 'Veer Garden · NW Sports Pocket', 'sports', [278, 128]),
  amenity('22', 'Entry Arch', null, 'Main Entrance', 'entrance', [912, 208]),
  amenity('23', 'Senior Citizens Seating Area', 'ekaanth', 'Ekaanth · Serene Garden', 'wellness', [76, 262]),
];
for (const a of amenities) if (a.panoramaId) a.panoramaUrl = `/panoramas/${a.panoramaId}.jpg`;

// ---------------------------------------------------------------------------------------------
// Clubhouses
// ---------------------------------------------------------------------------------------------
const clubhouses = [
  {
    id: 'club-serene', name: 'Club Serene', tagline: 'A thoughtfully designed space for relaxation, entertainment, and meaningful social gatherings.',
    areaSft: 29479, floors: 'G+3', heightM: 19.5,
    positionXZ: P(876, 170), rotationY: 0, footprintXZ: [27, 26],
    pool: { positionXZ: P(892, 161), sizeXZ: [7, 15] },
    offerings: [
      'Triple-Height Entrance Lobby', 'Reception', 'Guest Lounge', 'Pre-Function Lounge', 'Banquet Hall', 'Café (Provision)',
      'Outdoor Seating', 'Covered Terrace Area', 'Grocery Provision Store', 'Salon & Spa', 'Gymnasium', 'Yoga / Aerobics Studio',
      'Swimming Pool', 'Poolside Deck', 'Barbeque Terrace', "Indoor Kids' Play Area", 'Gaming Zone', 'Library', 'Crèche',
      'Co-Working Area', 'Guest House Suites (3 Nos.)', 'Office Space', 'Facility Office', 'Pantry Area', 'Toilets',
    ],
    panoramaId: 'club-serene-lobby', panoramaUrl: '/panoramas/club-serene-lobby.jpg',
  },
  {
    id: 'veranda-pavilion', name: 'Veranda Pavilion', tagline: 'A dedicated hub for fitness, sports, and active recreation.',
    areaSft: 12866, floors: 'G+3', heightM: 17.5,
    positionXZ: P(328, 380), rotationY: r3(Math.PI), footprintXZ: [16, 22],
    offerings: ['Double-Height Entrance Lobby', 'Gym / Multipurpose Hall', 'Badminton Courts (2)', 'Squash Court', 'Indoor Games Area', 'Board Games Zone', 'Toilets'],
    panoramaId: 'veranda-pavilion', panoramaUrl: '/panoramas/veranda-pavilion.jpg',
  },
];

// ---------------------------------------------------------------------------------------------
// 360° panoramas
// ---------------------------------------------------------------------------------------------
const v117 = villas.find((v) => v.villaNumber === 117);
const panoramas = [
  { id: 'waterfall-entrance', name: 'Waterfall Entrance', subtitle: 'Glentree Serenity Feature Wall', positionXZ: P(962, 226), elevationM: 1.7, panoramaUrl: '/panoramas/waterfall-entrance.jpg', initialYawDeg: 250 },
  { id: 'club-serene-lobby', name: 'Club Serene Lobby', subtitle: 'Triple-Height Entrance Lobby', positionXZ: P(872, 178), elevationM: 1.7, panoramaUrl: '/panoramas/club-serene-lobby.jpg', initialYawDeg: 0 },
  { id: 'club-serene-pool', name: 'Club Serene Pool Deck', subtitle: 'Swimming Pool & Poolside Deck', positionXZ: P(892, 176), elevationM: 1.7, panoramaUrl: '/panoramas/club-serene-pool.jpg', initialYawDeg: 0 },
  { id: 'veranda-pavilion', name: 'Veranda Pavilion', subtitle: 'Double-Height Lobby & Sports Hub', positionXZ: P(328, 360), elevationM: 1.7, panoramaUrl: '/panoramas/veranda-pavilion.jpg', initialYawDeg: 180 },
  { id: 'sahavas-amphitheatre', name: 'Sahavas Amphitheatre', subtitle: 'The Social Park', positionXZ: P(530, 262), elevationM: 1.7, panoramaUrl: '/panoramas/sahavas-amphitheatre.jpg', initialYawDeg: 0 },
  { id: 'veer-garden', name: 'Veer Garden', subtitle: 'The Sports Park', positionXZ: P(410, 340), elevationM: 1.7, panoramaUrl: '/panoramas/veer-garden.jpg', initialYawDeg: 0 },
  { id: 'villa-300-living', name: 'Sample 300 Sq.Yd. Villa', subtitle: `Double-Height Living Room · Villa #${v117.villaNumber}`, positionXZ: v117.positionXZ, elevationM: 1.7, panoramaUrl: '/panoramas/villa-300-living.jpg', initialYawDeg: 90 },
];

// ---------------------------------------------------------------------------------------------
// Camera presets
// ---------------------------------------------------------------------------------------------
const wall = site.entrance.featureWallXZ;
const cs = clubhouses[0].positionXZ;
const vp = clubhouses[1].positionXZ;
const sah = parks[0].centerXZ;
const veer = parks[1].centerXZ;
const avenueX = P(502, 0)[0];
const cameraPresets = [
  { id: 'aerial', name: 'Aerial Overview', description: '18-acre master plan', position: [30, 330, 390], target: [10, 0, -18] },
  { id: 'entrance', name: 'Waterfall Entrance', description: 'Feature wall & gate', position: [r2(wall[0] + 30), 7, r2(wall[1] + 16)], target: [wall[0], 3, wall[1]] },
  { id: 'club-serene', name: 'Club Serene & Pool', description: '29,479 Sq. Ft. clubhouse', position: [r2(cs[0] - 42), 26, r2(cs[1] + 44)], target: [cs[0], 8, cs[1]] },
  { id: 'veranda-pavilion', name: 'Veranda Pavilion', description: '12,866 Sq. Ft. sports hub', position: [r2(vp[0] + 32), 18, r2(vp[1] - 40)], target: [vp[0], 7, vp[1]] },
  { id: 'sahavas', name: 'Sahavas (Social Park)', description: 'Amphitheatre & lawn', position: [r2(sah[0] + 48), 46, r2(sah[1] + 52)], target: [sah[0], 0, sah[1]] },
  { id: 'veer-garden', name: 'Veer Garden (Sports)', description: 'Courts & open gym', position: [r2(veer[0] + 52), 52, r2(veer[1] + 58)], target: [veer[0], 0, veer[1]] },
  { id: 'avenue-300', name: '300 Sq.Yd. Avenue', description: 'Villas 109–133 street view', position: [avenueX, 11, 112], target: [avenueX, 4, 30] },
];

// ---------------------------------------------------------------------------------------------
// Connectivity (Brochure p.6)
// ---------------------------------------------------------------------------------------------
const C = (category, list) => list.map(([name, driveMins]) => ({ name, category, driveMins }));
const connectivity = [
  ...C('Major Connectivity', [['Adibatla IT Hub', 12], ['Karmanghat', 24], ['Rajiv Gandhi International Airport', 24], ['LB Nagar', 28]]),
  ...C('Employment & Growth Hubs', [['TSIIC Aerospace SEZ', 5], ['TCS Adibatla', 12], ['Foxconn (KK Park)', 20], ['Fab City', 23], ['DRDO', 24], ['Future City', 45]]),
  ...C('Educational Institutions', [['DPS Nadergul', 5], ['MVSR Engineering College', 5], ['Spoorthy Engineering College', 10], ['Narayana Institutions', 15], ['Sri Chaitanya Institutions', 15], ['Velocity International School', 27], ['Sri Sri Academy', 27], ['Aga Khan Academy', 30], ['GMR School of Business', 30]]),
  ...C('Hospitals & Healthcare', [['Apollo Clinics (Diagnostics)', 10], ['Diagnostic Centres', 10], ['Government Hospital', 18], ['Owaisi Hospital', 24], ['Kamineni Hospital', 29], ["Rainbow Children's Hospital", 29], ['Yashoda Hospital', 39]]),
  ...C('Entertainment & Lifestyle', [['Wonderla', 16], ['Eco Tourism Park', 26], ['LB Nagar Shopping & Entertainment Hub', 28], ['Ramoji Film City', 30], ['Mahavir Harina Vanasthali National Park', 32], ['Statue of Equality', 38], ['Nehru Zoological Park', 42]]),
  ...C('Hotels & Hospitality', [['Airport Hospitality Corridor', 27], ['Airport Business Hotels', 27]]),
];

// ---------------------------------------------------------------------------------------------
// Specifications & project info (Brochure pp. 3, 17–19)
// ---------------------------------------------------------------------------------------------
const specifications = {
  project: {
    developer: 'Glentree Homes',
    llp: 'Glentree Villas LLP',
    tagline: 'Built on Promise',
    project: 'GLENTREE SERENITY',
    subtitle: 'Premium 3 & 4 BHK Triplex Villas @ Nadergul, Hyderabad',
    location: 'Nadergul, Hyderabad',
    acres: 18,
    villas: 184,
    greenSpacesSqFt: '83,000+',
    parks: 5,
    clubhouseSqFt: '42,000+',
    amenities: '85+',
    certification: 'IGBC Gold Pre-Certified (Proposed)',
    reraNo: 'P02400010707',
    hmdaPermitNo: '012013/LO/HMDA/3194/SMD/2024',
    architect: 'VAC Architects',
    corporateAddress: 'Glentree Villas LLP, H. No. 8-2-293/82/A/1130 & 1130/1, Plot No. 1130, Ground Floor, Shreya Towers, Jubilee Hills, Road No. 36, Hyderabad – 500033.',
    siteAddress: 'Sy. No. 578, Nadergul Village, Balapur, Ranga Reddy, Balapur Mandal, Hyderabad, Telangana – 501510.',
    email: 'sales@glentreehomes.in',
    phone: '96466 44644',
    reraWebsite: 'https://rera.telangana.gov.in',
  },
  highlights: [
    'Spread across 18 acres with 184 Premium Villas',
    '83,000+ Sq. Ft. of lush green spaces with Five Themed Parks',
    '85+ thoughtfully curated amenities for all age groups',
    'Two Grand Clubhouses spanning over 42,000 Sq. Ft.',
    'Project located right on a 150 Ft. wide road',
    'Dedicated parking for every villa',
    'A dedicated cycling track for active living',
    'A serene lakeside living experience',
    'HMDA Master Plan roads of 150 Ft, 120 Ft & 60 Ft passing through the project',
  ],
  sections: [
    { id: 'structure', title: 'Structure', items: [
      { label: 'Framed Structure', text: 'RCC framed structure designed to withstand wind and seismic loads.' },
      { label: 'Super Structure', text: '8" thick solid blockwork for external walls and 4" thick solid blockwork for internal walls.' },
      { label: 'Plastering', text: 'Double coat cement plaster with smooth finish for internal and external walls.' },
    ] },
    { id: 'doors-windows', title: 'Doors & Windows', items: [
      { label: 'Main Door', text: 'Teak wood door frame and veneer shutter finished with melamine polish and premium hardware.' },
      { label: 'Internal Doors', text: 'Hard wood door frame and designer shutters with premium hardware.' },
      { label: 'French Doors', text: 'UPVC frame and shutters with toughened glass and provision for mosquito mesh.' },
      { label: 'Windows', text: 'UPVC frame and shutters with provision for mosquito mesh.' },
    ] },
    { id: 'painting', title: 'Painting', items: [
      { label: 'Internal Walls', text: 'Two coats of acrylic emulsion paint over smooth putty finish of reputed make.' },
      { label: 'External Walls', text: 'Combination of texture and putty finish with two coats of weatherproof exterior emulsion paint as per elevation.' },
    ] },
    { id: 'flooring', title: 'Flooring & Dado', items: [
      { label: 'Drawing / Living / Dining / Kitchen / Bedrooms', text: '800 × 800 mm double charged vitrified tiles.' },
      { label: 'Home Theater', text: 'Wooden finish flooring.' },
      { label: 'Toilets', text: 'Glazed vitrified tiles 600 × 1200 mm for walls and anti-skid vitrified tiles for flooring.' },
      { label: 'Staircase', text: 'Granite flooring.' },
      { label: 'Sit-out & Balconies', text: 'Anti-skid vitrified tiles.' },
      { label: 'Parking and Setbacks', text: 'Paver tiles / natural stone.' },
    ] },
    { id: 'bathrooms', title: 'Bathrooms', items: [
      { text: 'Wall-hung EWC of Jaquar / Grohe or equivalent with concealed flush tank / valve.' },
      { text: 'Wash basin of Grohe / Jaquar or equivalent.' },
      { text: 'Single-lever hot and cold diverter with shower from Grohe / Jaquar or equivalent.' },
      { text: 'All CP fittings of Grohe / Jaquar or equivalent.' },
      { text: 'Provision for geysers in all bathrooms.' },
    ] },
    { id: 'kitchen', title: 'Kitchen', items: [
      { text: 'Granite platform with stainless steel sink.' },
      { text: 'Provision for electrical points of all appliances like refrigerator, microwave oven, mixer grinders, chimney and water purifier.' },
      { text: 'Provision for municipal / softener water and domestic water.' },
    ] },
    { id: 'electrical', title: 'Electrical', items: [
      { text: '3 phase electrical supply for each villa.' },
      { text: 'Concealed copper wiring of Finolex / Polycab / Havells or equivalent.' },
      { text: 'Elegant designer modular electrical switches of reputed make — Legrand / Havells or equivalent.' },
      { text: 'Electrical and communication distribution board with MCBs as per design — Legrand or equivalent.' },
      { text: 'Power points for geysers in all bathrooms.' },
      { label: 'Air Conditioning', text: 'Provision for air conditioners in all rooms.' },
    ] },
    { id: 'communication', title: 'Communication · Cable TV & Internet', items: [
      { text: 'Intercom facility for all villas connecting security.' },
      { text: 'Provision for internet for each villa.' },
      { text: 'Provision of cable connection in all bedrooms, living area and multipurpose room.' },
    ] },
    { id: 'utilities', title: 'Utilities & Services', items: [
      { text: '100% power backup for all villas through acoustic DG sets (excluding ACs and geysers).' },
      { text: 'Thoughtfully designed landscaping and parks for the entire community.' },
      { text: 'Sewage treatment plant (STP) of adequate capacity as per norms; treated water used for landscaping.' },
      { text: 'Sophisticated round-the-clock security with compound wall for the entire community, CCTV surveillance in common areas and continuous monitoring.' },
      { text: 'Rainwater harvesting system as per norms.' },
    ] },
    { id: 'lift', title: 'Lift', items: [
      { label: 'Lift', text: 'Space provision for the installation of a hydraulic lift is provided.' },
    ] },
  ],
};

// ---------------------------------------------------------------------------------------------
// Floor plan room schedules (indicative, from brochure plans; 300 E read directly from p.15)
// ---------------------------------------------------------------------------------------------
const R = (name, size) => ({ name, size });
const floorplans = {
  note: 'Room schedules are indicative and based on the brochure floor plans. Drop official plan images into /public/floorplans/ to display them.',
  plans: {
    200: {
      gf: [R('Car Parking (2 cars)', `13'-6" × 16'-0"`), R('Foyer', `6'-0" × 7'-6"`), R('Living (Double Ht.)', `14'-0" × 12'-0"`), R('Dining', `12'-6" × 10'-6"`), R('Kitchen', `12'-6" × 7'-6"`), R('Utility', `5'-0" × 7'-6"`), R('Guest Bedroom', `12'-0" × 11'-6"`), R('Toilet', `5'-0" × 8'-0"`), R('Puja', `4'-6" × 4'-0"`), R('Powder Room', `4'-0" × 5'-0"`), R('Lift Provision', `5'-3" × 4'-9"`)],
      ff: [R('Master Bedroom', `13'-0" × 14'-0"`), R('Walk-in Closet', `6'-0" × 7'-0"`), R('Master Toilet', `5'-6" × 9'-0"`), R('Bedroom 3', `12'-0" × 11'-6"`), R('Toilet', `5'-0" × 8'-0"`), R('Family Lounge', `13'-0" × 12'-0"`), R('Balcony / Sit-out', `13'-0" × 4'-0"`), R('Lift Provision', `5'-3" × 4'-9"`)],
      sf: [R('Multipurpose Hall', `15'-0" × 12'-6"`), R('Powder Room', `4'-6" × 5'-0"`), R('Verandah', `13'-0" × 6'-0"`), R('Open Terrace', `34'-0" × 14'-0"`), R('Lift Provision', `5'-3" × 4'-9"`)],
    },
    267: {
      gf: [R('Car Parking (2 cars)', `15'-0" × 16'-6"`), R('Foyer', `6'-6" × 7'-6"`), R('Living (Double Ht.)', `16'-6" × 12'-6"`), R('Drawing', `15'-0" × 11'-6"`), R('Dining', `14'-6" × 11'-6"`), R('Kitchen', `14'-6" × 7'-9"`), R('Utility', `5'-6" × 7'-9"`), R('Bedroom 1', `14'-0" × 12'-6"`), R('Toilet', `5'-6" × 8'-0"`), R('Puja', `5'-0" × 4'-6"`), R('Store', `5'-6" × 5'-6"`), R('Lift Provision', `5'-3" × 4'-9"`)],
      ff: [R('Master Bedroom 2', `15'-0" × 13'-0"`), R('Walk-in Closet', `7'-0" × 11'-0"`), R('Master Toilet', `8'-6" × 7'-0"`), R('Bedroom 3', `15'-0" × 12'-6"`), R('Toilet', `5'-6" × 10'-0"`), R('Study', `9'-6" × 7'-6"`), R('Family Lounge', `15'-0" × 16'-0"`), R('Sit-out', `15'-0" × 3'-6"`), R('Lift Provision', `5'-3" × 4'-9"`)],
      sf: [R('Bedroom 4', `12'-6" × 13'-0"`), R('Toilet', `5'-0" × 8'-0"`), R('Multipurpose Hall', `17'-0" × 13'-0"`), R('Powder Room', `5'-6" × 5'-0"`), R('Verandah', `18'-0" × 6'-6"`), R('Open Terrace', `40'-0" × 14'-0"`), R('Lift Provision', `5'-3" × 4'-9"`)],
    },
    300: {
      gf: [R('Car Parking (2 cars)', `16'-6" × 14'-6"`), R('Living (Double Ht.)', `17'-6" × 12'-6"`), R('Drawing', `17'-2" × 11'-10"`), R('Dining', `16'-6" × 12'-6"`), R('Kitchen', `16'-6" × 7'-11"`), R('Utility', `5'-0" × 11'-0"`), R('Bedroom 1', `15'-6" × 13'-0"`), R('Toilet', `6'-0" × 8'-0"`), R('Maid Room', `6'-6" × 8'-0"`), R('Maid Toilet', `4'-6" × 5'-8"`), R('Puja', `5'-0" × 4'-6"`), R('Store', `5'-10" × 5'-11"`), R('Kitchen Garden', `16'-6" × 6'-0"`), R('Lift Provision', `5'-3" × 4'-9"`)],
      ff: [R('Master Bedroom 2', `16'-6" × 13'-0"`), R('Walk-in Closet', `7'-6" × 13'-4"`), R('Dress', `9'-0" × 5'-0"`), R('Master Toilet', `9'-0" × 7'-6"`), R('Study', `10'-7" × 7'-8"`), R('Bedroom 3', `16'-6" × 13'-0"`), R('Walk-in Closet', `10'-4" × 7'-1"`), R('Toilet', `5'-10" × 10'-6"`), R('Family Lounge', `16'-6" × 17'-2"`), R('Sit-out', `16'-6" × 3'-6"`), R('Lift Provision', `5'-3" × 4'-9"`)],
      sf: [R('Bedroom 4', `13'-0" × 13'-9"`), R('Toilet', `5'-2" × 8'-4"`), R('Powder Room', `5'-10" × 5'-1"`), R('Multipurpose Hall', `18'-6" × 13'-9"`), R('Verandah', `19'-6" × 7'-0"`), R('Open Terrace', `47'-2" × 14'-6"`), R('Lift Provision', `5'-3" × 4'-9"`)],
    },
  },
};

// ---------------------------------------------------------------------------------------------
const write = (name, data) => {
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 2) + '\n');
  console.log('wrote', name);
};
write('villas.json', { source: 'Serenity master plan Aug2026 + Brochure pp.11–16', count: villas.length, typologies, villas });
write('parks.json', parks);
write('amenities.json', amenities);
write('clubhouses.json', clubhouses);
write('roads.json', { roads, cyclingTrack });
write('site.json', site);
write('connectivity.json', connectivity);
write('specifications.json', specifications);
write('cameraPresets.json', cameraPresets);
write('panoramas.json', panoramas);
write('floorplans.json', floorplans);

const counts = {};
for (const v of villas) counts[v.typologyId] = (counts[v.typologyId] ?? 0) + 1;
console.log('villas', villas.length, counts);
const st = {}; for (const v of villas) st[v.status] = (st[v.status] ?? 0) + 1; console.log('status', st);
const xs = villas.map((v) => v.positionXZ[0]); const zs = villas.map((v) => v.positionXZ[1]);
console.log('extent x', Math.min(...xs), Math.max(...xs), 'z', Math.min(...zs), Math.max(...zs));
