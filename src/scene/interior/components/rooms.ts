import { C, M, OPPOSITE, Placer, SIDES4, atWall, longest, solidSpans, type Ctx, type WallFrame } from '../kit/ctx';
import * as F from '../kit/furniture';
import type { Plan, Room, Side } from '../plan';

/**
 * Room furnishing modules. Each reads the room's actual walls (lengths, doors, archways,
 * windows) and lays furniture out only where it fits with walking clearance; anything that does
 * not fit is left out rather than forced in.
 */

export interface RoomCtx {
  k: Ctx;
  p: Plan;
  room: Room;
  y0: number;
  /** floor-to-ceiling height */
  H: number;
  /** height usable by wall-hugging joinery (under the false-ceiling band) */
  clearH: number;
  /** wall frames of rects[0] by side */
  frames: Record<Side, WallFrame>;
  /** wall frames of every rect */
  all: WallFrame[][];
  placer: Placer;
}

const len = (s: [number, number] | null) => (s ? s[1] - s[0] : 0);
const mid = (s: [number, number]) => (s[0] + s[1]) / 2;
const sideList = (r: RoomCtx) => SIDES4.map((s) => r.frames[s]);
const hasEntrance = (f: WallFrame) => f.openings.some((o) => o.kind !== 'window');
const PALETTES = [
  ['#EDE6DA', '#B86A48', '#4E6E6C'],
  ['#EFE9DF', '#C99A3E', '#46557A'],
  ['#ECE4D8', '#9AA58C', '#9C5536'],
];

/** art on the widest bare stretch of a wall above `minY` */
function artOn(r: RoomCtx, f: WallFrame, u: number, w: number, yc: number, pal: number) {
  const h = Math.min(0.9, w * 0.7);
  const blocked = f.openings.some(
    (o) => o.u1 > u - w / 2 - 0.05 && o.u0 < u + w / 2 + 0.05 && o.y1 > yc - h / 2 && o.y0 < yc + h / 2,
  );
  if (blocked || u - w / 2 < 0.1 || u + w / 2 > f.U - 0.1 || yc + h / 2 > r.clearH - 0.1) return;
  atWall(r.k, f, r.y0, u, 0, () => F.art(r.k, w, h, yc, PALETTES[pal % PALETTES.length]));
}

/** a plant in the first free corner */
function cornerPlant(r: RoomCtx, frames: WallFrame[] = sideList(r), h = 1.4) {
  for (const f of frames)
    for (const u of [0.3, f.U - 0.3]) {
      if (r.placer.take(f, u - 0.25, 0.03, u + 0.25, 0.53)) {
        atWall(r.k, f, r.y0, u, 0.28, () => F.plant(r.k, h));
        return true;
      }
    }
  return false;
}

// ============================================================================ living / lounge / hall
export function LivingRoom(
  r: RoomCtx,
  o: {
    tv: boolean;
    jhoola?: boolean;
    library?: boolean;
    fabric?: string;
    accent?: string;
  },
) {
  const { k, placer, y0 } = r;
  const fabric = o.fabric ?? C.oat;
  const accent = o.accent ?? C.terracotta;
  let best: { f: WallFrame; span: [number, number]; score: number } | null = null;
  for (const f of sideList(r)) {
    if (f.V < 2.2) continue;
    const span = longest(solidSpans(f, 0.95));
    if (len(span) < 1.5) continue;
    const opp = r.frames[OPPOSITE[f.side]];
    const tv = longest(solidSpans(opp, Infinity));
    const score =
      Math.min(len(span), 3) +
      (o.tv ? Math.min(len(tv), 2.4) * 0.8 : 0) +
      (f.V >= 2.8 && f.V <= 5.2 ? 0.6 : 0) -
      (hasEntrance(f) ? 0.4 : 0);
    if (!best || score > best.score) best = { f, span: span!, score };
  }
  if (!best) {
    cornerPlant(r);
    return;
  }
  const { f, span } = best;
  let sofaW = 0;
  let su: number | null = null;
  for (const w of [Math.min(2.5, len(span) - 0.1, f.U - 0.5), 2.0, 1.6]) {
    if (w < 1.5) continue;
    su = placer.fit(f, [span], w, 0.95, mid(span));
    if (su != null) {
      sofaW = w;
      break;
    }
  }
  if (su == null) {
    cornerPlant(r);
    return;
  }
  atWall(k, f, y0, su, 0, () => F.sofa(k, sofaW, fabric, accent));

  // TV wall opposite
  const opp = r.frames[OPPOSITE[f.side]];
  let tvDepth = 0;
  if (o.tv && f.V >= 2.8) {
    const spans = solidSpans(opp, Infinity);
    const target = opp.U - su;
    const consoleW = Math.min(2.0, len(longest(spans)) - 0.1);
    if (consoleW >= 1.2) {
      const tu = placer.fit(opp, spans, consoleW, 0.48, target);
      if (tu != null) {
        const sp = spans.find(([a, b]) => tu >= a && tu <= b)!;
        const panelW = Math.min(consoleW + 1.1, 2 * Math.min(tu - sp[0], sp[1] - tu));
        atWall(k, opp, y0, tu, 0, () => F.tvWall(k, panelW, r.clearH, consoleW));
        tvDepth = 0.48;
      }
    }
  }
  // coffee table + rug
  const ctW = Math.min(1.2, sofaW * 0.5);
  const ctD = 0.6;
  const vc = 0.95 + 0.42 + ctD / 2;
  const roomForTable = f.V - tvDepth - (vc + ctD / 2) >= 0.55;
  if (roomForTable && placer.take(f, su - ctW / 2, vc - ctD / 2, su + ctW / 2, vc + ctD / 2)) {
    atWall(k, f, y0, su, vc, () => F.coffeeTable(k, ctW, ctD));
    const rugD = Math.min(f.V - tvDepth - 0.5, vc + ctD / 2 + 0.5) - 0.55;
    const rugW = Math.min(sofaW + 0.5, f.U - 0.3);
    atWall(k, f, y0, Math.min(Math.max(su, rugW / 2 + 0.1), f.U - rugW / 2 - 0.1), 0.55 + rugD / 2, () =>
      F.rug(k, rugW, rugD, '#E2D6C4', C.rust),
    );
    // armchairs either side of the table, facing it
    for (const s of [-1, 1]) {
      const back = su + s * (ctW / 2 + 0.35 + 0.8);
      const a = Math.min(back, back - s * 0.8);
      const b = Math.max(back, back - s * 0.8);
      if (placer.take(f, a, vc - 0.42, b, vc + 0.42))
        atWall(k, f, y0, back, vc, () => F.armchair(k, s < 0 ? C.sage : C.teal), s < 0 ? Math.PI / 2 : -Math.PI / 2);
    }
  }
  // side tables / floor lamp beside the sofa
  let lamp = false;
  for (const s of [-1, 1]) {
    const u = su + s * (sofaW / 2 + 0.3);
    if (!placer.take(f, u - 0.26, 0.05, u + 0.26, 0.57)) continue;
    if (!lamp) {
      atWall(k, f, y0, u, 0.3, () => F.floorLamp(k));
      lamp = true;
    } else atWall(k, f, y0, u, 0.3, () => F.sideTable(k));
  }
  // art over the sofa
  artOn(r, f, su, Math.min(1.4, sofaW * 0.6), 1.6, r.room.floor);
  // swing near the garden / balcony glass
  if (o.jhoola) {
    for (const g of sideList(r)) {
      if (g === f || g.V < 2.4) continue;
      const slide = g.openings.find((x) => x.kind === 'slide' || (x.kind === 'window' && x.y0 < 0.3));
      const prefer = slide ? (slide.u0 + slide.u1) / 2 : g.U / 2;
      const ju = placer.fit(g, [[0, g.U]], 1.3, 0.75, prefer, 1.0);
      if (ju != null) {
        atWall(k, g, y0, ju, 1.0 + 0.375, () => F.jhoola(k, r.H));
        break;
      }
    }
  }
  if (o.library) {
    for (const g of sideList(r)) {
      if (g === f || g === opp) continue;
      const spans = solidSpans(g, Infinity);
      const w = Math.min(1.8, len(longest(spans)) - 0.1);
      if (w < 0.9) continue;
      const u = placer.fit(g, spans, w, 0.38, g.U / 2);
      if (u != null) {
        atWall(k, g, y0, u, 0, () => F.shelfUnit(k, w, Math.min(2.2, r.clearH - 0.05)));
        break;
      }
    }
  }
  cornerPlant(r);
  // secondary rects of an L-shaped room: a plant / armchair corner
  for (let i = 1; i < r.all.length; i++) cornerPlant(r, r.all[i], 1.2);
}

/** Multipurpose hall: family media lounge + reading wall + carrom corner. */
export function MultipurposeHall(r: RoomCtx) {
  LivingRoom(r, {
    tv: true,
    library: true,
    fabric: '#CFC3B0',
    accent: C.indigo,
  });
  // carrom table with four stools, if the floor allows
  for (const f of sideList(r)) {
    if (f.V < 3.2) continue;
    for (let u = 1.2; u < f.U - 1.2; u += 0.2) {
      const v = f.V - 1.25;
      if (!r.placer.take(f, u - 0.95, v - 0.95, u + 0.95, v + 0.95)) continue;
      atWall(r.k, f, r.y0, u, v, () => {
        r.k.box(-0.42, 0.62, -0.42, 0.42, 0.68, 0.42, M.teak);
        r.k.box(-0.36, 0.68, -0.36, 0.36, 0.685, 0.36, M.lacquer('#E9D8B4'));
        for (const [x, z] of [
          [-0.35, -0.35],
          [0.35, -0.35],
          [-0.35, 0.35],
          [0.35, 0.35],
        ])
          r.k.cyl(x, 0.685, z, 0.03, 0.03, 0.004, M.blackMetal, 8);
        r.k.cyl(0, 0, 0, 0.05, 0.06, 0.62, M.teak, 10);
        for (const [x, z] of [
          [0, -0.72],
          [0, 0.72],
          [-0.72, 0],
          [0.72, 0],
        ])
          r.k.at(x, 0, z, 0, () => F.stool(r.k, C.mustard, 0.45, 0.17));
        r.k.footprint(-0.9, -0.9, 0.9, 0.9);
      });
      return;
    }
  }
}

// ============================================================================ bedroom
export function Bedroom(r: RoomCtx, o: { master: boolean; maid?: boolean; throwColor: string }) {
  const { k, placer, y0 } = r;
  const sizes: [number, number][] = o.maid
    ? [[0.95, 2.0]]
    : o.master
      ? [
          [1.95, 2.15],
          [1.65, 2.15],
          [1.35, 2.1],
          [1.2, 1.98],
        ]
      : [
          [1.65, 2.15],
          [1.35, 2.1],
          [1.2, 1.98],
          [0.95, 1.95],
        ];
  const door = sideList(r).find((f) => f.openings.some((x) => x.kind === 'door'));
  const order = sideList(r).sort(
    (a, b) => (b.side === (door ? OPPOSITE[door.side] : 'z0') ? 1 : 0) - (a.side === (door ? OPPOSITE[door.side] : 'z0') ? 1 : 0),
  );
  let placed: {
    f: WallFrame;
    u: number;
    w: number;
    L: number;
    span: [number, number];
  } | null = null;
  // first respect every door / archway clearance; a compact room may then use the soft zones
  for (const tight of [false, true]) {
    placer.tight = tight;
    for (const [w, L] of sizes) {
      for (const f of order) {
        // walk-by space at the foot: 0.5 m, or 0.4 m for a compact bed in a small room
        if (f.V < L + (w <= 1.25 ? 0.4 : 0.5)) continue;
        const spans = solidSpans(f, 1.05);
        const u = placer.fit(f, spans, w + 0.12, L + 0.03, f.U / 2, 0, false);
        if (u == null) continue;
        // a bed needs a way round it: at least 0.5 m on one side
        const sideFree = [u - w / 2 - 0.06 - 0.5, u + w / 2 + 0.06].some((a) => placer.take(f, a, 0.3, a + 0.5, L, false));
        if (!sideFree && w > 1.1) continue;
        placer.reserve(f, u - w / 2 - 0.06, 0, u + w / 2 + 0.06, L + 0.03);
        placed = {
          f,
          u,
          w,
          L,
          span: spans.find(([a, b]) => u >= a && u <= b)!,
        };
        break;
      }
      if (placed) break;
    }
    placer.tight = false;
    if (placed) break;
  }
  if (!placed && !o.maid) {
    // too small for a bed: a sofa-cum-bed (day bed) against the longest bare wall
    for (const f of sideList(r).sort((a, b) => len(longest(solidSpans(b, 0.95))) - len(longest(solidSpans(a, 0.95))))) {
      const spans = solidSpans(f, 0.95);
      const w = Math.min(1.9, len(longest(spans)) - 0.05);
      if (w < 1.4 || f.V < 0.92 + 0.6) continue;
      const u = placer.fit(f, spans, w, 0.92, f.U / 2);
      if (u == null) continue;
      atWall(k, f, y0, u, 0, () => F.sofa(k, w, C.oat, o.throwColor, 0.92));
      artOn(r, f, u, Math.min(1.0, w * 0.6), 1.6, 1);
      break;
    }
  }
  if (placed) {
    const { f, u, w, L, span } = placed;
    // nightstands
    const stands: number[] = [];
    for (const s of [-1, 1]) {
      const c = u + s * (w / 2 + 0.06 + 0.3);
      if (!o.maid && placer.take(f, c - 0.25, 0, c + 0.25, 0.44)) stands.push(c);
    }
    // headboard feature wall: walnut flutes across bed + stands, to the ceiling band
    const lo = Math.max(span[0], Math.min(u - w / 2 - 0.2, ...stands.map((c) => c - 0.35)));
    const hi = Math.min(span[1], Math.max(u + w / 2 + 0.2, ...stands.map((c) => c + 0.35)));
    if (!o.maid)
      atWall(k, f, y0, 0, 0, () => {
        for (let x = lo; x < hi - 0.03; x += 0.06) k.box(x, 0, 0, Math.min(hi, x + 0.05), r.clearH, 0.03, M.walnut);
        k.box(lo, r.clearH - 0.04, 0.03, hi, r.clearH - 0.02, 0.06, M.glow(C.warmGlow, 3));
        k.light((lo + hi) / 2, r.clearH - 0.2, 0.2, 0.25, 'omni', 1.2);
      });
    atWall(k, f, y0, u, 0.03, () => F.bed(k, w, L, o.throwColor));
    for (const c of stands) atWall(k, f, y0, c, 0.03, () => F.nightstand(k));
    if (!o.maid) {
      const rugW = Math.min(w + 1.2, f.U - 0.2);
      atWall(k, f, y0, Math.min(Math.max(u, rugW / 2 + 0.1), f.U - rugW / 2 - 0.1), L * 0.62 + 0.03, () =>
        F.rug(k, rugW, Math.min(L * 0.7 + 0.6, f.V - L * 0.27 - 0.1), '#E7DDCE', C.taupe),
      );
    }
    // wall TV facing the bed (master)
    if (o.master) {
      const opp = r.frames[OPPOSITE[f.side]];
      const tu = placer.fit(opp, solidSpans(opp, Infinity), 1.45, 0.06, opp.U - u);
      if (tu != null) atWall(k, opp, y0, tu, 0, () => F.wallTv(k, 1.2, 1.3));
    }
  }
  // wardrobe on the best remaining wall (any rect of the room)
  const others = r.all.flat().filter((f) => !placed || f !== placed.f);
  let wardrobe = false;
  for (const f of others.sort((a, b) => len(longest(solidSpans(b, Infinity))) - len(longest(solidSpans(a, Infinity))))) {
    const spans = solidSpans(f, Infinity);
    const w = Math.min(o.master ? 2.7 : 2.1, len(longest(spans)) - 0.05);
    if (w < (o.maid ? 0.8 : 1.0) || f.V < 0.62 + 0.75) continue;
    const u = placer.fit(f, spans, w, 0.62, f.U / 2);
    if (u == null) continue;
    atWall(k, f, y0, u, 0, () => F.wardrobe(k, w, r.clearH, o.master ? '#E9E1D4' : '#DCD3C4'));
    wardrobe = true;
    break;
  }
  void wardrobe;
  // dressing table (master) or study desk
  if (!o.maid) {
    for (const f of r.all.flat()) {
      if (placed && f === placed.f) continue;
      const spans = solidSpans(f, 0.9);
      if (o.master) {
        const u = placer.fit(f, spans, 1.0, 0.82, f.U / 2);
        if (u != null) {
          atWall(k, f, y0, u, 0, () => F.dressingTable(k, 1.0, r.clearH));
          break;
        }
      } else {
        const u = placer.fit(f, spans, 1.1, 0.95, f.U / 2);
        if (u != null) {
          atWall(k, f, y0, u, 0, () => F.desk(k, 1.1, r.clearH, 0.55));
          break;
        }
      }
    }
    cornerPlant(r, r.all.flat(), 1.2);
  }
}

// ============================================================================ dining
export function DiningArea(r: RoomCtx) {
  const { k, placer, y0 } = r;
  const longF = sideList(r).filter((f) => f.U >= f.V - 1e-6);
  const options: [number, number, number, 1 | 2, boolean][] = [
    [2.4, 1.0, 4, 2, true],
    [1.8, 0.9, 3, 2, false],
    [1.5, 0.85, 2, 2, true],
    [1.2, 0.8, 2, 2, false],
    [1.2, 0.75, 2, 1, true],
    [0.9, 0.75, 1, 1, true],
  ];
  let done: { f: WallFrame; u: number; v: number; L: number } | null = null;
  for (const [L, W, per, sides, ends] of options) {
    for (const f of longF) {
      const reachV = sides === 2 ? W + 2 * 0.58 : W + 0.58;
      const reachU = L + (ends ? 2 * 0.58 : 0.1);
      if (f.V < reachV || f.U < reachU) continue;
      if (sides === 1 && hasEntrance(f)) continue;
      const v = sides === 2 ? f.V / 2 : W / 2 + 0.02;
      for (const du of [0, -0.3, 0.3, -0.6, 0.6]) {
        const u = f.U / 2 + du;
        if (
          placer.take(
            f,
            u - reachU / 2,
            v - (sides === 2 ? reachV / 2 : W / 2 + 0.02),
            u + reachU / 2,
            v + (sides === 2 ? reachV / 2 : W / 2 + 0.58),
          )
        ) {
          atWall(k, f, y0, u, v, () => F.diningSet(k, L, W, per, sides, ends, '#C9B79C'));
          done = { f, u, v, L };
          break;
        }
      }
      if (done) break;
    }
    if (done) break;
  }
  if (done) {
    const { f, u, v, L } = done;
    const n = L >= 1.6 ? 3 : L >= 1.1 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const pu = u - L / 2 + (L * (i + 0.5)) / n;
      atWall(k, f, y0, pu, v, () => F.pendant(k, r.H, Math.max(0.6, r.H - 1.6), 0.17, 0.5));
    }
  }
  // crockery unit on the best free wall
  for (const f of sideList(r)) {
    const spans = solidSpans(f, Infinity);
    const w = Math.min(1.6, len(longest(spans)) - 0.1);
    if (w < 0.9) continue;
    const u = placer.fit(f, spans, w, 0.47, f.U / 2);
    if (u != null) {
      atWall(k, f, y0, u, 0, () => F.crockeryUnit(k, w, r.clearH));
      break;
    }
  }
  for (const f of sideList(r)) {
    const sp = longest(solidSpans(f, Infinity));
    if (len(sp) > 1.4 && !f.openings.length) {
      artOn(r, f, mid(sp!), 1.0, 1.65, 2);
      break;
    }
  }
}

// ============================================================================ kitchen
export function ModularKitchen(r: RoomCtx) {
  KitchenRuns(r);
}

function KitchenRuns(r: RoomCtx, tight = false) {
  const { k, placer, y0 } = r;
  placer.tight = tight;
  const D = 0.62;
  const cands = sideList(r).sort((a, b) => len(longest(solidSpans(b, 0.88))) - len(longest(solidSpans(a, 0.88))));
  const runs: { f: WallFrame; u0: number; u1: number }[] = [];
  for (const f of cands) {
    if (runs.length >= 3) break;
    if (runs.some((x) => x.f.side === OPPOSITE[f.side]) && f.V < 2 * D + 0.9) continue;
    if (f.V < D + (tight ? 0.55 : 0.8)) continue;
    let best: [number, number] | null = null;
    for (const [a, b] of solidSpans(f, 0.88, 0.02)) {
      let s: number | null = null;
      for (let u = a; u + 0.05 <= b + 1e-6; u += 0.05) {
        if (placer.take(f, u, 0, u + 0.05, D, false)) {
          if (s == null) s = u;
          if (!best || u + 0.05 - s > best[1] - best[0]) best = [s, u + 0.05];
        } else s = null;
      }
    }
    if (!best || best[1] - best[0] < (runs.length ? 0.9 : tight ? 0.9 : 1.2)) continue;
    placer.reserve(f, best[0], 0, best[1], D);
    runs.push({ f, u0: best[0], u1: best[1] });
  }
  if (!runs.length) {
    // compact kitchen: let the counter flank the archway
    if (!tight) KitchenRuns(r, true);
    placer.tight = false;
    return;
  }
  placer.tight = false;
  // sink under a window if possible, hob on the longest run away from it
  let sink: { run: number; u: number } | null = null;
  runs.forEach((run, i) => {
    if (sink) return;
    const w = run.f.openings.find((x) => x.kind === 'window' && x.y0 >= 0.86 && x.u1 > run.u0 + 0.45 && x.u0 < run.u1 - 0.45);
    if (w)
      sink = {
        run: i,
        u: Math.min(Math.max((w.u0 + w.u1) / 2, run.u0 + 0.45), run.u1 - 0.45),
      };
  });
  const r0 = runs[0];
  if (!sink)
    sink = {
      run: runs.length > 1 ? 1 : 0,
      u: runs.length > 1 ? (runs[1].u0 + runs[1].u1) / 2 : r0.u0 + Math.min(0.6, (r0.u1 - r0.u0) * 0.25),
    };
  const s = sink as { run: number; u: number };
  let hob: { run: number; u: number } | null = null;
  for (let i = 0; i < runs.length && !hob; i++) {
    const run = runs[i];
    for (let u = run.u1 - 0.5; u >= run.u0 + 0.45; u -= 0.05) {
      if (s.run === i && Math.abs(u - s.u) < 1.0) continue;
      const win = run.f.openings.some((x) => x.kind === 'window' && x.u1 > u - 0.5 && x.u0 < u + 0.5);
      if (win) continue;
      hob = { run: i, u };
      break;
    }
  }
  runs.forEach((run, i) => {
    const L = run.u1 - run.u0;
    const c = (run.u0 + run.u1) / 2;
    const fridge = i === 0 && L >= 2.6 && !(hob?.run === 0 && hob.u > run.u1 - 1.3) && !(s.run === 0 && s.u > run.u1 - 1.3);
    const windows = run.f.openings
      .filter((x) => x.kind === 'window' && x.y0 < 2.2)
      .map((x) => [x.u0 - c - 0.05, x.u1 - c + 0.05] as [number, number]);
    atWall(k, run.f, y0, c, 0, () =>
      F.kitchenRun(k, L, {
        sink: s.run === i ? s.u - c : undefined,
        hob: hob?.run === i ? hob.u - c : undefined,
        windows,
        fridgeEnd: fridge ? 1 : undefined,
        ceil: r.H,
        shutter: '#E8E0D2',
        upperShutter: '#7A5A42',
      }),
    );
  });
}

// ============================================================================ bathroom
export function Bathroom(r: RoomCtx) {
  const { k, placer, y0 } = r;
  const powder = /Powder/i.test(r.room.name);
  const sides = sideList(r);
  const ends = sides.filter((f) => f.U <= f.V + 1e-6); // short walls (u across the width)
  const longs = sides.filter((f) => f.U > f.V + 1e-6);
  const doorF = sides.find((f) => f.openings.some((o) => o.kind === 'door'));
  const doorXZ = doorF
    ? (() => {
        const o = doorF.openings.find((x) => x.kind === 'door')!;
        return doorF.xz((o.u0 + o.u1) / 2, 0);
      })()
    : null;
  const dist = (f: WallFrame) => {
    if (!doorXZ) return 0;
    const [x, z] = f.xz(f.U / 2, 0);
    return Math.hypot(x - doorXZ[0], z - doorXZ[1]);
  };
  const showerEnd = !powder && ends.length ? [...ends].sort((a, b) => dist(b) - dist(a))[0] : null;
  const pool = longs.length ? [...longs, ...ends] : sides;
  /** WC near the shower end, vanity near the door */
  const prefer = (f: WallFrame, toShower: boolean) => {
    if (!showerEnd) return toShower ? f.U * 0.7 : f.U * 0.3;
    const [sx, sz] = showerEnd.xz(showerEnd.U / 2, 0);
    const d0 = Math.hypot(f.xz(0, 0)[0] - sx, f.xz(0, 0)[1] - sz);
    const d1 = Math.hypot(f.xz(f.U, 0)[0] - sx, f.xz(f.U, 0)[1] - sz);
    const nearEnd = d0 < d1 ? 0 : f.U;
    return toShower ? Math.abs(nearEnd - 1.2) : Math.abs(f.U - nearEnd - 0.4);
  };
  // try layouts from the most generous shower zone to none; keep the first where the WC fits
  const depths = showerEnd && !hasEntrance(showerEnd) ? [Math.min(1.05, showerEnd.V * 0.42), 0.85, 0] : [0];
  type Pick = { f: WallFrame; u: number };
  let shower = 0;
  let wcAt: Pick | null = null;
  let vanityAt: (Pick & { w: number }) | null = null;
  for (const d of depths) {
    const mark = placer.blocks.length;
    if (d > 0 && !(showerEnd!.V - d >= 0.75 && placer.take(showerEnd!, 0, 0, showerEnd!.U, d))) continue;
    wcAt = null;
    for (const f of pool) {
      const u = placer.fit(f, solidSpans(f, 1.2), 0.62, 0.65, prefer(f, true));
      if (u != null) {
        wcAt = { f, u };
        break;
      }
    }
    if (!wcAt && d > 0) {
      placer.blocks.length = mark;
      continue;
    }
    shower = d;
    break;
  }
  for (const w of [1.0, 0.8, 0.6, 0.45]) {
    for (const f of pool) {
      const u = placer.fit(f, solidSpans(f, 1.9), w, 0.5, prefer(f, false));
      if (u != null) {
        vanityAt = { f, u, w };
        break;
      }
    }
    if (vanityAt) break;
  }
  if (showerEnd && !powder) {
    const e = showerEnd;
    // a reserved zone gets a glass partition; otherwise a wall-mounted shower over a sloped wet floor
    atWall(k, e, y0, e.U / 2, 0, () =>
      F.shower(k, e.U, shower || Math.min(0.9, e.V * 0.4), r.H, shower > 0 && e.V >= 1.9 && e.U >= 0.9),
    );
  }
  if (wcAt) {
    const { f, u } = wcAt;
    atWall(k, f, y0, u, 0, () => F.wc(k));
  }
  if (vanityAt) {
    const { f, u, w } = vanityAt;
    atWall(k, f, y0, u, 0, () => F.vanity(k, w, r.H));
  }
}

// ============================================================================ closets, study, utility, store, pooja
export function WalkInCloset(r: RoomCtx, dress: boolean) {
  const { k, placer, y0 } = r;
  if (dress) {
    for (const f of sideList(r)) {
      const u = placer.fit(f, solidSpans(f, 0.9), 1.0, 0.82, f.U / 2);
      if (u != null) {
        atWall(k, f, y0, u, 0, () => F.dressingTable(k, 1.0, r.clearH));
        break;
      }
    }
  }
  const sorted = sideList(r).sort((a, b) => len(longest(solidSpans(b, Infinity))) - len(longest(solidSpans(a, Infinity))));
  let n = 0;
  for (const f of sorted) {
    if (n >= (dress ? 1 : 2)) break;
    if (f.V < 0.6 + 0.65) continue;
    const spans = solidSpans(f, Infinity);
    const w = Math.min(3.0, len(longest(spans)) - 0.05);
    if (w < 0.8) continue;
    const u = placer.fit(f, spans, w, 0.6, f.U / 2);
    if (u == null) continue;
    atWall(k, f, y0, u, 0, () => F.wardrobe(k, w, r.clearH, '#EDE6DB'));
    n++;
  }
  // full-length mirror / ottoman
  for (const f of sideList(r)) {
    const u = placer.fit(f, solidSpans(f, Infinity), 0.6, 0.05, f.U / 2);
    if (u != null) {
      atWall(k, f, y0, u, 0, () => {
        k.box(-0.3, 0.05, 0, 0.3, 1.95, 0.02, M.walnut);
        k.box(-0.27, 0.08, 0.02, 0.27, 1.92, 0.025, M.mirror);
      });
      break;
    }
  }
  const f0 = r.frames.z0;
  if (f0.U > 1.6 && f0.V > 1.6 && placer.take(f0, f0.U / 2 - 0.3, f0.V / 2 - 0.3, f0.U / 2 + 0.3, f0.V / 2 + 0.3))
    atWall(k, f0, y0, f0.U / 2, f0.V / 2, () => F.stool(k, C.sand, 0.45, 0.28));
}

export function Study(r: RoomCtx) {
  const { k, placer, y0 } = r;
  const sorted = sideList(r).sort((a, b) => len(longest(solidSpans(b, 0.72))) - len(longest(solidSpans(a, 0.72))));
  let deskF: WallFrame | null = null;
  for (const f of sorted) {
    const spans = solidSpans(f, 0.72);
    const w = Math.min(1.5, len(longest(spans)) - 0.05);
    if (w < 0.9 || f.V < 0.9) continue;
    const u = placer.fit(f, spans, w, Math.min(0.55 + 0.4, f.V), f.U / 2);
    if (u == null) continue;
    atWall(k, f, y0, u, 0, () => F.desk(k, w, r.clearH, 0.55));
    deskF = f;
    break;
  }
  for (const f of sorted) {
    if (f === deskF) continue;
    const spans = solidSpans(f, Infinity);
    const w = Math.min(1.8, len(longest(spans)) - 0.05);
    if (w < 0.8 || f.V < 0.36 + 0.6) continue;
    const u = placer.fit(f, spans, w, 0.36, f.U / 2);
    if (u != null) {
      atWall(k, f, y0, u, 0, () => F.shelfUnit(k, w, Math.min(2.2, r.clearH - 0.05)));
      break;
    }
  }
  cornerPlant(r, sideList(r), 1.0);
}

export function Utility(r: RoomCtx) {
  const { k, placer, y0 } = r;
  const sorted = sideList(r).sort((a, b) => len(longest(solidSpans(b, 0.9))) - len(longest(solidSpans(a, 0.9))));
  for (const f of sorted) {
    if (f.V < 1.2) continue;
    const spans = solidSpans(f, 0.9);
    const L = len(longest(spans));
    if (L >= 1.45) {
      const u = placer.fit(f, spans, 1.45, 0.6, f.U / 2);
      if (u != null) {
        atWall(k, f, y0, u - 0.4, 0, () => F.washer(k));
        atWall(k, f, y0, u + 0.33, 0, () => F.utilityCounter(k, 0.78));
        return;
      }
    }
    if (L >= 0.65) {
      const u = placer.fit(f, spans, 0.62, 0.6, f.U / 2);
      if (u != null) {
        atWall(k, f, y0, u, 0, () => F.washer(k));
        return;
      }
    }
  }
}

export function Store(r: RoomCtx) {
  const { k, placer, y0 } = r;
  let n = 0;
  for (const f of sideList(r)) {
    if (n >= 2 || f.V < 0.4 + 0.6) continue;
    const spans = solidSpans(f, Infinity);
    const w = Math.min(1.8, len(longest(spans)) - 0.05);
    if (w < 0.6) continue;
    const u = placer.fit(f, spans, w, 0.4, f.U / 2);
    if (u != null) {
      atWall(k, f, y0, u, 0, () => F.storeRack(k, w, Math.min(2.1, r.H - 0.2)));
      n++;
    }
  }
}

export function PoojaRoom(r: RoomCtx) {
  const { k, placer, y0 } = r;
  const door = sideList(r).find((f) => hasEntrance(f));
  const back = door ? r.frames[OPPOSITE[door.side]] : sideList(r)[0];
  const w = Math.min(1.2, back.U - 0.1);
  if (w >= 0.6 && back.V >= 0.9) {
    const u = placer.fit(back, solidSpans(back, Infinity), w, 0.5, back.U / 2);
    if (u != null) atWall(k, back, y0, u, 0, () => F.mandir(k, w, r.H));
  }
  // brass urli on the floor + rangoli-toned mat
  if (back.V > 1.4) atWall(k, back, y0, back.U / 2, 0.95, () => F.rug(k, Math.min(0.9, back.U - 0.3), 0.5, '#E9C77A', C.rust));
}

/** Foyer: shoe cabinet console, pooja niche when the plan has no usable pooja room, plant, art. */
export function Foyer(r: RoomCtx, niche: boolean) {
  const { k, placer, y0 } = r;
  const sorted = sideList(r).sort((a, b) => len(longest(solidSpans(b, Infinity))) - len(longest(solidSpans(a, Infinity))));
  const f = sorted[0];
  const spans = solidSpans(f, Infinity);
  let used: [number, number] | null = null;
  if (niche && f.V >= 1.2) {
    const w = Math.min(1.1, len(longest(spans)) - 0.1);
    if (w >= 0.7) {
      const u = placer.fit(f, spans, w, 0.5, f.U * 0.65);
      if (u != null) {
        atWall(k, f, y0, u, 0, () => F.mandir(k, w, r.H));
        used = [u - w / 2, u + w / 2];
      }
    }
  }
  if (f.V >= 1.1) {
    const w = Math.min(1.2, len(longest(spans)) - 0.1);
    if (w >= 0.7) {
      const u = placer.fit(f, spans, w, 0.37, used ? f.U * 0.2 : f.U / 2);
      if (u != null) atWall(k, f, y0, u, 0, () => F.foyerConsole(k, w, r.H));
    }
  }
  cornerPlant(r, sideList(r), 1.5);
}

/** Passages and landings: art on long bare walls, a plant at a dead end. */
export function Passage(r: RoomCtx) {
  let n = 0;
  for (const f of r.all.flat()) {
    if (n >= 2) break;
    for (const sp of solidSpans(f, Infinity)) {
      if (sp[1] - sp[0] < 1.6 || n >= 2) continue;
      artOn(r, f, mid(sp), Math.min(1.2, sp[1] - sp[0] - 0.4), 1.6, n + r.room.floor);
      n++;
    }
  }
  const f = r.frames.x0.V > 1.0 ? r.frames.x0 : null;
  if (f && r.placer.take(f, f.U / 2 - 0.25, 0.03, f.U / 2 + 0.25, 0.5))
    atWall(r.k, f, r.y0, f.U / 2, 0.27, () => F.plant(r.k, 1.3));
}
