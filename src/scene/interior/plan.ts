import type { FloorKey, RoomSpec, SizeClass } from '../../types/serenity';
import { ARCHETYPE_DIMS } from '../arch/villaArchetype';

/**
 * Indicative interior layout of a villa archetype, in villa-local metres (frontage along X, front
 * at +Z — the frame of villaArchetype.ts). Rooms are the brochure room schedule
 * (public/data/floorplans.json) fitted into the archetype's shell: a dog-leg stair at the rear
 * left on every floor, a passage in front of it, rooms off the passage, and the outdoor balcony,
 * verandah and terrace where the shell has them.
 */

export type Side = 'x0' | 'x1' | 'z0' | 'z1';
export type RoomKind =
  | 'living'
  | 'dining'
  | 'kitchen'
  | 'bed'
  | 'wet'
  | 'closet'
  | 'study'
  | 'puja'
  | 'store'
  | 'hall'
  | 'circ'
  | 'stair'
  | 'lift'
  | 'out';

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface Room {
  id: string;
  name: string;
  size?: string;
  floor: number;
  kind: RoomKind;
  outdoor: boolean;
  rects: Rect[];
  /** edge of rects[0] the room is entered from (furniture faces away from it) */
  door: Side;
  /** show a room label */
  label: boolean;
}

/** An opening in one side of one rect of a room (door, open archway, sliding glass door). */
export interface Gap {
  room: string;
  rect: number;
  side: Side;
  t0: number;
  t1: number;
  kind: 'door' | 'open' | 'slide';
  /** door head height above the floor (default 2.15, sliding 2.4) */
  head?: number;
}

/** Walkable link between two rects (or a rect and the garden), with the points either side of it. */
export interface Link {
  a: string; // `${roomId}#${rect}` or 'out'
  b: string;
  pts: [number, number][];
}

export interface Window {
  axis: 'x' | 'z'; // line is x = const ('x') or z = const ('z')
  line: number;
  t0: number;
  t1: number;
  y0: number;
  y1: number;
}

export interface Wall {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  y0: number;
  y1: number;
}

export interface Plan {
  cls: SizeClass;
  W: number;
  D: number;
  /** finished floor level and ceiling per floor (G, 1, 2) */
  levels: number[];
  ceilings: number[];
  rooms: Room[];
  gaps: Gap[];
  links: Link[];
  windows: Window[];
  /** extra collision walls (stair divider, closet under the stair, guard rails) */
  walls: Wall[];
  stair: { rect: Rect; sw: number; landing: number; mids: number[] };
  /** the staircase opening in the first and second floor slabs */
  hole: [number, number, number, number];
  key: {
    foyer: Rect;
    lounge: Rect;
    hall: Rect;
    balcony: Rect;
    terrace: Rect;
    /** front-left part of the roof terrace, in front of the stair headroom */
    roof: Rect;
    living: Rect | null;
    doorX: number;
    zf: number;
    porch: Rect;
  };
}

const FT = 0.3048;
const MINOR_SQFT = 70;

/** "15'-0\" × 16'-6\"" → [15, 16.5] feet */
export function parseFeet(size: string): [number, number] | null {
  const m = size.match(/(\d+)'\s*-?\s*(\d+)?"?\s*[×x]\s*(\d+)'\s*-?\s*(\d+)?"?/);
  if (!m) return null;
  return [Number(m[1]) + Number(m[2] ?? 0) / 12, Number(m[3]) + Number(m[4] ?? 0) / 12];
}
const sqft = (s: RoomSpec) => {
  const f = parseFeet(s.size);
  return f ? f[0] * f[1] : 60;
};

export function kindOf(name: string): RoomKind {
  if (/Living|Drawing|Family Lounge/i.test(name)) return 'living';
  if (/Dining/i.test(name)) return 'dining';
  if (/Kitchen Garden/i.test(name)) return 'out';
  if (/Kitchen/i.test(name)) return 'kitchen';
  if (/Bedroom|Maid Room/i.test(name)) return 'bed';
  if (/Toilet|Powder/i.test(name)) return 'wet';
  if (/Closet|Dress/i.test(name)) return 'closet';
  if (/Study/i.test(name)) return 'study';
  if (/Puja/i.test(name)) return 'puja';
  if (/Store|Utility/i.test(name)) return 'store';
  if (/Hall/i.test(name)) return 'hall';
  if (/Lift/i.test(name)) return 'lift';
  if (/Balcony|Sit-out|Verandah|Terrace|Parking/i.test(name)) return 'out';
  if (/Foyer/i.test(name)) return 'circ';
  return 'store';
}

const len = (r: Rect, axis: 'x' | 'z') => (axis === 'x' ? r.x1 - r.x0 : r.z1 - r.z0);

export function buildPlan(cls: SizeClass, fp: Record<FloorKey, RoomSpec[]>): Plan {
  const { W, D } = ARCHETYPE_DIMS[cls];
  const big = cls !== 200;
  // ---- shell lines (same as villaArchetype.ts)
  const sx0 = -W / 2 + 0.75;
  const sx1 = W / 2 - 0.75;
  const zf = D / 2 - (big ? 5.1 : 4.6);
  const zr = -D / 2 + 1.5;
  const porchW = cls === 200 ? 4.9 : cls === 267 ? 5.6 : 5.9;
  const px0 = sx1 - porchW;
  const zb = zf - 5.2;
  const cant = 1.0;
  const ffL1 = px0 + 0.3;
  const hallFront = zf - (big ? 3.6 : 4.2);
  const yG = 0.5;
  const yF = 3.8;
  const yS = 7.1;
  const yR = 10.4;
  /** roof terrace deck (on the roof slab, top at yR + 0.32) and the stair headroom's ceiling */
  const yDeck = yR + 0.35;
  const levels = [yG, yF + 0.08, yS + 0.06, yDeck];
  const ceilings = [yF - 0.25, yS - 0.22, yR - 0.05, yDeck + 2.4];

  // ---- layout lines
  const a = sx0;
  const cG = sx1;
  const c = sx1 - 0.35;
  const b = px0;
  const b1 = ffL1;
  const zR = zr + 0.3;
  const sw = 2.5;
  const sd = Math.min(4.2, zb - zR - 1.1);
  const zh0 = zR + sd;
  const zh1 = zh0 + (big ? 1.25 : 1.1);
  const fw = 1.5;
  const landing = 1.0;
  const mids = [(levels[0] + levels[1]) / 2, (levels[1] + levels[2]) / 2, (levels[2] + levels[3]) / 2];
  const S: Rect = { x0: a, z0: zR, x1: a + sw, z1: zh0 };

  const rooms: Room[] = [];
  const gaps: Gap[] = [];
  const links: Link[] = [];
  const walls: Wall[] = [];
  let uid = 0;

  const add = (name: string, floor: number, rects: Rect[], door: Side, extra: Partial<Room> = {}): Room => {
    const kind = extra.kind ?? kindOf(name);
    const room: Room = {
      id: `r${uid++}`,
      name,
      floor,
      kind,
      outdoor: kind === 'out',
      rects: rects.filter((r) => r.x1 - r.x0 > 0.05 && r.z1 - r.z0 > 0.05),
      door,
      label: true,
      ...extra,
    };
    rooms.push(room);
    // rects of one room open into each other
    for (let i = 0; i < room.rects.length; i++) for (let j = i + 1; j < room.rects.length; j++) join(room, i, room, j, 'open');
    return room;
  };

  /** find the longest shared edge between two rooms' rects */
  type Touch = { i: number; j: number; sa: Side; sb: Side; line: number; o0: number; o1: number; n: [number, number] };
  function touch(A: Room, B: Room): Touch | null {
    let best = null as Touch | null;
    A.rects.forEach((ra, i) =>
      B.rects.forEach((rb, j) => {
        const cands: [Side, Side, number, number, number, [number, number]][] = [];
        if (Math.abs(ra.x1 - rb.x0) < 0.03) cands.push(['x1', 'x0', ra.x1, Math.max(ra.z0, rb.z0), Math.min(ra.z1, rb.z1), [1, 0]]);
        if (Math.abs(ra.x0 - rb.x1) < 0.03) cands.push(['x0', 'x1', ra.x0, Math.max(ra.z0, rb.z0), Math.min(ra.z1, rb.z1), [-1, 0]]);
        if (Math.abs(ra.z1 - rb.z0) < 0.03) cands.push(['z1', 'z0', ra.z1, Math.max(ra.x0, rb.x0), Math.min(ra.x1, rb.x1), [0, 1]]);
        if (Math.abs(ra.z0 - rb.z1) < 0.03) cands.push(['z0', 'z1', ra.z0, Math.max(ra.x0, rb.x0), Math.min(ra.x1, rb.x1), [0, -1]]);
        for (const [sa, sb, line, o0, o1, n] of cands) if (o1 - o0 > 0.3 && (!best || o1 - o0 > best.o1 - best.o0)) best = { i, j, sa, sb, line, o0, o1, n };
      }),
    );
    return best;
  }

  function opening(A: Room, i: number, B: Room, j: number, sa: Side, sb: Side, line: number, t0: number, t1: number, n: [number, number], kind: Gap['kind']) {
    gaps.push({ room: A.id, rect: i, side: sa, t0, t1, kind }, { room: B.id, rect: j, side: sb, t0, t1, kind });
    const tc = (t0 + t1) / 2;
    const along = sa[0] === 'x'; // line is x = const → points vary in x
    const p = (d: number): [number, number] => (along ? [line + n[0] * d, tc] : [tc, line + n[1] * d]);
    links.push({ a: `${A.id}#${i}`, b: `${B.id}#${j}`, pts: [p(-0.45), p(0.45)] });
  }

  function join(A: Room, i: number, B: Room, j: number, kind: Gap['kind']) {
    const t = touchRects(A.rects[i], B.rects[j]);
    if (t) opening(A, i, B, j, t.sa, t.sb, t.line, t.o0, t.o1, t.n, kind);
  }
  function touchRects(ra: Rect, rb: Rect) {
    const A = { rects: [ra] } as Room;
    const B = { rects: [rb] } as Room;
    return touch(A, B);
  }

  /** door / opening between two rooms on their longest shared edge */
  function link(A: Room | undefined, B: Room | undefined, kind: Gap['kind'], width?: number, at?: number) {
    if (!A || !B) return;
    const t = touch(A, B);
    if (!t) return;
    let t0 = t.o0;
    let t1 = t.o1;
    if (kind !== 'open' || width) {
      const w = Math.min(width ?? 0.9, t.o1 - t.o0 - 0.2);
      const cMid = Math.min(t.o1 - 0.1 - w / 2, Math.max(t.o0 + 0.1 + w / 2, at ?? (t.o0 + t.o1) / 2));
      t0 = cMid - w / 2;
      t1 = cMid + w / 2;
    }
    opening(A, t.i, B, t.j, t.sa, t.sb, t.line, t0, t1, t.n, kind);
  }

  /** opening from a room rect side to the garden */
  function toGarden(A: Room, i: number, side: Side, t0: number, t1: number, kind: Gap['kind'], head?: number) {
    const r = A.rects[i];
    gaps.push({ room: A.id, rect: i, side, t0, t1, kind, head });
    const tc = (t0 + t1) / 2;
    const n = side === 'x0' ? [-1, 0] : side === 'x1' ? [1, 0] : side === 'z0' ? [0, -1] : [0, 1];
    const line = side === 'x0' ? r.x0 : side === 'x1' ? r.x1 : side === 'z0' ? r.z0 : r.z1;
    const p = (d: number): [number, number] => (side[0] === 'x' ? [line + n[0] * d, tc] : [tc, line + n[1] * d]);
    links.push({ a: `${A.id}#${i}`, b: 'out', pts: [p(-0.45), p(1.1)] });
  }

  /**
   * Fill a band (rect with an entrance side) with rooms side by side along that side. Small wet
   * rooms / closets nest at the far side of a host room when one is given.
   */
  function band(
    rect: Rect,
    floor: number,
    door: Side,
    from: 'lo' | 'hi',
    specs: (RoomSpec & { fixed?: number })[],
    hostOf: (s: RoomSpec, i: number) => number | null,
  ): Room[] {
    const along: 'x' | 'z' = door[0] === 'x' ? 'z' : 'x';
    const L = len(rect, along);
    const depth = len(rect, along === 'x' ? 'z' : 'x');
    const majors: { s: RoomSpec & { fixed?: number }; nooks: RoomSpec[] }[] = [];
    const orphans: RoomSpec[] = [];
    specs.forEach((s, i) => {
      const h = s.fixed ? null : hostOf(s, i);
      if (h != null && specs[h]) return; // nested later
      majors.push({ s, nooks: [] });
    });
    specs.forEach((s, i) => {
      const h = s.fixed ? null : hostOf(s, i);
      if (h == null || !specs[h]) return;
      const host = majors.find((m) => m.s === specs[h]);
      if (host) host.nooks.push(s);
      else orphans.push(s);
    });
    for (const o of orphans) majors.push({ s: o, nooks: [] });
    if (!majors.length) return [];

    const fixedSum = majors.reduce((t, m) => t + (m.s.fixed ?? 0), 0);
    const free = Math.max(0, L - fixedSum);
    const weight = (m: (typeof majors)[number]) => sqft(m.s) + m.nooks.reduce((t, n) => t + sqft(n), 0);
    const anyMajor = majors.some((m) => !m.s.fixed && sqft(m.s) >= MINOR_SQFT);
    const flex = majors.filter((m) => !m.s.fixed);
    const total = flex.reduce((t, m) => t + weight(m), 0) || 1;
    let lens = majors.map((m) => (m.s.fixed ? m.s.fixed : (free * weight(m)) / total));
    if (!anyMajor) {
      // only small rooms: their brochure size, the rest stays passage
      lens = majors.map((m) => {
        if (m.s.fixed) return m.s.fixed;
        const f = parseFeet(m.s.size);
        return Math.min((free * weight(m)) / total, Math.max(1.4, f ? Math.max(f[0], f[1]) * FT : 1.6));
      });
    }

    const out: Room[] = [];
    const lo = along === 'x' ? rect.x0 : rect.z0;
    const hi = along === 'x' ? rect.x1 : rect.z1;
    let cur = from === 'lo' ? lo : hi;
    const sub = (t0: number, t1: number, d0: number, d1: number): Rect => {
      // t along the door side, d measured from the door side inwards
      const [ta, tb] = t0 < t1 ? [t0, t1] : [t1, t0];
      if (along === 'x') {
        const [za, zb2] = door === 'z1' ? [rect.z1 - d1, rect.z1 - d0] : [rect.z0 + d0, rect.z0 + d1];
        return { x0: ta, x1: tb, z0: za, z1: zb2 };
      }
      const [xa, xb] = door === 'x1' ? [rect.x1 - d1, rect.x1 - d0] : [rect.x0 + d0, rect.x0 + d1];
      return { x0: xa, x1: xb, z0: ta, z1: tb };
    };
    majors.forEach((m, k) => {
      const l = lens[k];
      const t0 = cur;
      const t1 = from === 'lo' ? cur + l : cur - l;
      cur = t1;
      const tl = Math.min(t0, t1);
      const th = Math.max(t0, t1);
      if (m.s.fixed && /Lift/i.test(m.s.name)) {
        out.push(add(m.s.name, floor, [sub(tl, th, 0, Math.min(depth, 1.7))], door, { size: m.s.size, kind: 'lift' }));
        return;
      }
      if (!m.nooks.length) {
        out.push(add(m.s.name, floor, [sub(tl, th, 0, depth)], door, { size: m.s.size }));
        return;
      }
      // nooks along the far side
      const nd = Math.min(depth * 0.46, Math.max(1.35, ...m.nooks.map((n) => Math.min(...(parseFeet(n.size) ?? [5, 5])) * FT)));
      const wantLens = m.nooks.map((n) => Math.max(1.25, Math.max(...(parseFeet(n.size) ?? [6, 6])) * FT));
      const scale = Math.min(1, (th - tl) / wantLens.reduce((t, x) => t + x, 0));
      let t = tl;
      const hostRects: Rect[] = [sub(tl, th, 0, depth - nd)];
      const nookRooms: Room[] = [];
      m.nooks.forEach((n, j) => {
        const nl = wantLens[j] * scale;
        nookRooms.push(add(n.name, floor, [sub(t, t + nl, depth - nd, depth)], door, { size: n.size }));
        t += nl;
      });
      if (th - t > 0.5) hostRects.push(sub(t, th, depth - nd, depth));
      const host = add(m.s.name, floor, hostRects, door, { size: m.s.size });
      out.push(host);
      for (const nr of nookRooms) {
        link(nr, host, 'door', 0.75);
        out.push(nr);
      }
    });
    // leftover (only-small-rooms bands): an unlabeled alcove of the passage
    const rest = from === 'lo' ? hi - cur : cur - lo;
    if (rest > 0.3) {
      const t0 = from === 'lo' ? cur : lo;
      const t1 = from === 'lo' ? hi : cur;
      out.push(add('', floor, [sub(t0, t1, 0, depth)], door, { kind: 'circ', label: false }));
    }
    return out;
  }

  const byName = (list: RoomSpec[], re: RegExp) => list.filter((s) => re.test(s.name));
  const lift = (list: RoomSpec[]) => {
    const s = list.find((x) => /Lift/i.test(x.name));
    return s ? [{ ...s, fixed: 1.55 }] : [];
  };
  const doorKind = (r: Room): Gap['kind'] => (r.kind === 'living' || r.kind === 'dining' || r.kind === 'circ' ? 'open' : 'door');
  const doorWidth = (r: Room) => (r.kind === 'living' || r.kind === 'dining' ? 2.2 : r.kind === 'kitchen' ? 1.2 : r.kind === 'circ' ? undefined : 0.9);
  const linkAll = (rs: Room[], to: Room) => {
    for (const r of rs) {
      if (r.kind === 'lift') continue;
      if (rooms.some((x) => x !== r && gaps.some((g) => g.room === r.id) && false)) continue;
      // nooks are entered through their host
      if (gaps.some((g) => g.room === r.id && g.kind === 'door') && /Toilet|Powder|Closet|Dress|Utility/i.test(r.name) && !touch(r, to))
        continue;
      if (/Toilet|Closet|Dress/i.test(r.name) && gaps.some((g) => g.room === r.id)) continue;
      const k = r.kind === 'kitchen' ? 'open' : doorKind(r);
      link(r, to, k, doorWidth(r));
    }
  };

  // ============================================================= GROUND FLOOR
  const gf = fp.gf ?? [];
  const S0 = add('Staircase', 0, [S], 'z1', { kind: 'stair', label: false });
  const H0 = add('Passage', 0, [{ x0: a, z0: zh0, x1: cG, z1: zh1 }, { x0: b, z0: zh1, x1: cG, z1: zb }], 'z0', { kind: 'circ', label: false });
  const foyerSpec = gf.find((s) => /Foyer/i.test(s.name));
  const foyer = add('Foyer', 0, [{ x0: b - fw, z0: zh1, x1: b, z1: zf }], 'z1', { kind: 'circ', size: foyerSpec?.size });
  const fbG = band({ x0: a, z0: zh1, x1: b - fw, z1: zf }, 0, 'x1', 'hi', byName(gf, /Living|Drawing/), () => null);
  const rbSpecsG = [...lift(gf), ...gf.filter((s) => !/Living|Drawing|Car Parking|Foyer|Lift|Kitchen Garden/i.test(s.name))];
  const hostG = (s: RoomSpec): number | null => {
    if (/Maid Toilet/i.test(s.name)) return rbSpecsG.findIndex((x) => /Maid Room/i.test(x.name));
    if (/Toilet/i.test(s.name)) return rbSpecsG.findIndex((x) => /Bedroom/i.test(x.name));
    if (/Utility/i.test(s.name)) return rbSpecsG.findIndex((x) => /Kitchen/i.test(x.name));
    return null;
  };
  const rbG = band({ x0: a + sw, z0: zR, x1: cG, z1: zh0 }, 0, 'z1', 'lo', rbSpecsG, (s) => {
    const h = hostG(s);
    return h != null && h >= 0 ? h : null;
  });
  const parkSpec = gf.find((s) => /Car Parking/i.test(s.name));
  const porch = add(parkSpec?.name ?? 'Car Parking', 0, [{ x0: b, z0: zb, x1: cG, z1: zf + cant }], 'z1', { kind: 'out', size: parkSpec?.size });
  link(S0, H0, 'open');
  link(foyer, H0, 'open');
  linkAll(fbG, foyer);
  linkAll(rbG, H0);
  // (no side door from the car porch: the main pivot door is the house's one entrance)
  const doorX = b - 1.05;
  toGarden(foyer, 0, 'z1', doorX - 0.5, doorX + 0.5, 'door', 2.6); // the shell's tall pivot door (villaArchetype mainEntrance)
  links.push({ a: `${porch.id}#0`, b: 'out', pts: [[(b + cG) / 2, zf + cant - 0.4], [(b + cG) / 2, zf + cant + 0.9]] });

  // ============================================================= FIRST FLOOR
  const ff = fp.ff ?? [];
  const S1 = add('Staircase', 1, [S], 'z1', { kind: 'stair', label: false });
  const H1 = add('Passage', 1, [{ x0: a, z0: zh0, x1: c, z1: zh1 }], 'z0', { kind: 'circ', label: false });
  const loungeSpec = ff.find((s) => /Lounge/i.test(s.name));
  const lounge = add(
    loungeSpec?.name ?? 'Family Lounge',
    1,
    [
      { x0: b1 - fw, z0: zh1, x1: c, z1: zf - 0.45 },
      { x0: b1 - fw, z0: zf - 0.45, x1: b1, z1: zf + cant },
    ],
    'z0',
    { kind: 'living', size: loungeSpec?.size },
  );
  const fbSpecsF = ff.filter((s, i) => /Master|Study|Dress/i.test(s.name) || (/Walk-in Closet/i.test(s.name) && ff.findIndex((x) => /Walk-in Closet/i.test(x.name)) === i));
  const fbF = band({ x0: a, z0: zh1, x1: b1 - fw, z1: zf + cant }, 1, 'x1', 'hi', fbSpecsF, (s) => {
    if (/Closet|Dress|Master Toilet/i.test(s.name)) return fbSpecsF.findIndex((x) => /Master Bedroom/i.test(x.name));
    return null;
  });
  const rbSpecsF = [...lift(ff), ...ff.filter((s) => !fbSpecsF.includes(s) && !/Lounge|Balcony|Sit-out|Lift/i.test(s.name))];
  const rbF = band({ x0: a + sw, z0: zR, x1: c, z1: zh0 }, 1, 'z1', 'lo', rbSpecsF, (s) => {
    if (/Toilet|Closet/i.test(s.name)) return rbSpecsF.findIndex((x) => /Bedroom/i.test(x.name));
    return null;
  });
  const balSpec = ff.find((s) => /Balcony|Sit-out/i.test(s.name));
  const balcony = add(balSpec?.name ?? 'Balcony', 1, [{ x0: b1, z0: zf - 0.45, x1: c, z1: zf + cant - 0.3 }], 'z0', { kind: 'out', size: balSpec?.size });
  link(S1, H1, 'open');
  link(lounge, H1, 'open');
  linkAll(fbF, lounge);
  linkAll(rbF, H1);
  link(lounge, balcony, 'slide', 1.6);

  // ============================================================= SECOND FLOOR
  const sf = fp.sf ?? [];
  const S2 = add('Staircase', 2, [S], 'z1', { kind: 'stair', label: false });
  const H2 = add('Landing', 2, [{ x0: a, z0: zh0, x1: b1, z1: zh1 }], 'z0', { kind: 'circ', label: false });
  const hallSpec = sf.find((s) => /Hall/i.test(s.name));
  const fbSpecsS = sf.filter((s) => /Bedroom|Toilet/i.test(s.name));
  const hasBed = fbSpecsS.some((s) => /Bedroom/i.test(s.name));
  const fbRectS: Rect = { x0: a, z0: zh1, x1: b1, z1: zf - 0.65 };
  const hall = add(hallSpec?.name ?? 'Multipurpose Hall', 2, [{ x0: b1, z0: zR, x1: c, z1: hallFront }, ...(hasBed ? [] : [fbRectS])], 'x0', {
    kind: 'hall',
    size: hallSpec?.size,
  });
  const fbS = hasBed
    ? band(fbRectS, 2, 'z0', 'lo', fbSpecsS, (s) => (/Toilet/i.test(s.name) ? fbSpecsS.findIndex((x) => /Bedroom/i.test(x.name)) : null))
    : [];
  const rbSpecsS = [...lift(sf), ...sf.filter((s) => !fbSpecsS.includes(s) || !hasBed).filter((s) => /Powder|Toilet/i.test(s.name) && !(hasBed && /Toilet/i.test(s.name)))];
  const rbS = band({ x0: a + sw, z0: zR, x1: b1, z1: zh0 }, 2, 'z1', 'lo', rbSpecsS, () => null);
  const verSpec = sf.find((s) => /Verandah/i.test(s.name));
  const terSpec = sf.find((s) => /Terrace/i.test(s.name));
  const verandah = add(verSpec?.name ?? 'Verandah', 2, [{ x0: b1, z0: hallFront, x1: c, z1: zf - 0.2 }], 'z0', { kind: 'out', size: verSpec?.size });
  // the brochure's second-floor "terrace" is a front balcony; the terrace is on the roof (below)
  const terrace = add(
    'Balcony',
    2,
    [
      { x0: a, z0: zf - 0.65, x1: b1, z1: zf + cant - 0.3 },
      { x0: b1, z0: zf - 0.2, x1: c, z1: zf + cant - 0.3 },
    ],
    'z0',
    { kind: 'out', size: terSpec?.size },
  );
  link(S2, H2, 'open');
  link(hall, H2, 'open');
  linkAll(fbS, H2);
  linkAll(rbS, H2);
  link(hall, verandah, 'slide', 1.8);
  link(verandah, terrace, 'open');
  const bed4 = fbS.find((r) => r.kind === 'bed');
  if (bed4) link(bed4, terrace, 'slide', 1.5);

  // ============================================================= ROOF TERRACE
  // the stair rises on into a headroom on the roof; the terrace is the roof slab inside its
  // parapets (front-left in front of the headroom, beside it, and over the hall), see villaArchetype
  const S3 = add('Staircase', 3, [S], 'z1', { kind: 'stair', label: false });
  const roof = add(
    'Terrace',
    3,
    [
      { x0: a - 0.15, z0: zh0, x1: b1 - 0.05, z1: zf - 0.4 },
      { x0: a + sw + 0.15, z0: zr + 0.2, x1: b1 - 0.05, z1: zh0 },
      { x0: b1 - 0.05, z0: zr + 0.45, x1: c - 0.15, z1: hallFront - 0.15 },
    ],
    'z0',
    { kind: 'out' },
  );
  link(S3, roof, 'door', 0.9, a + sw / 4);

  // ============================================================= stairs + guards
  const xm = a + sw / 2;
  walls.push({ x0: xm, z0: zR + landing, x1: xm, z1: zh0, y0: levels[0], y1: ceilings[3] }); // central wall
  walls.push({ x0: a, z0: zh0, x1: xm, z1: zh0, y0: levels[0], y1: levels[1] - 0.3 }); // closet under the upper flight
  // stair links between passages (up the right half, across the landing, down... the left half)
  const xr = a + (3 * sw) / 4;
  const xl = a + sw / 4;
  const flight = (k: number, A: Room, B: Room) =>
    links.push({
      a: `${A.id}#0`,
      b: `${B.id}#0`,
      pts: [
        [xr, zh0 + 0.35],
        [xr, zh0 - 0.2],
        [xr, zR + landing / 2],
        [xl, zR + landing / 2],
        [xl, zh0 - 0.2],
        [xl, zh0 + 0.4],
      ],
    }) && k;
  flight(0, H0, H1);
  flight(1, H1, H2);
  flight(2, H2, roof);

  // ============================================================= exterior windows (from the shell)
  const gw0 = sx0 + 0.6;
  const gw1 = Math.max(gw0 + 1.2, px0 - 2.1);
  const fw0 = sx0 + 0.7;
  const fw1 = ffL1 - 0.6;
  const windows: Window[] = [
    { axis: 'z', line: zf, t0: gw0, t1: gw1, y0: yG + 0.45, y1: yF - 0.6 },
    { axis: 'z', line: zb, t0: px0 + 0.8, t1: sx1 - 0.9, y0: yG + 0.9, y1: yF - 0.7 },
    { axis: 'x', line: sx0, t0: zr + 1.6, t1: zr + 3.4, y0: yG + 0.9, y1: yF - 0.7 },
    { axis: 'z', line: zr, t0: sx0 + 1.2, t1: sx0 + 3.0, y0: yG + 0.9, y1: yF - 0.7 },
    ...(big ? [{ axis: 'x' as const, line: sx1, t0: zr + 1.4, t1: zr + 3.0, y0: yG + 0.9, y1: yF - 0.7 }] : []),
    { axis: 'z', line: zf + cant, t0: fw0, t1: fw1, y0: yF + 0.75, y1: yS - 0.75 },
    { axis: 'z', line: zf - 0.45, t0: ffL1 + 0.2, t1: sx1 - 0.55, y0: yF + 0.1, y1: yS - 0.45 },
    { axis: 'x', line: sx0, t0: zr + 1.6, t1: zr + 3.4, y0: yF + 0.8, y1: yS - 0.7 },
    { axis: 'x', line: sx0, t0: zf - 3.2, t1: zf - 1.6, y0: yF + 0.8, y1: yS - 0.7 },
    { axis: 'z', line: zr, t0: sx0 + 1.0, t1: sx0 + 2.8, y0: yF + 0.8, y1: yS - 0.7 },
    { axis: 'z', line: zr, t0: sx1 - 3.0, t1: sx1 - 1.2, y0: yF + 0.8, y1: yS - 0.7 },
    { axis: 'z', line: zf - 0.62, t0: sx0 + 0.8, t1: ffL1 - 0.8, y0: yS + 0.75, y1: yR - 0.7 },
    { axis: 'z', line: hallFront, t0: ffL1 + 0.15, t1: sx1 - 0.5, y0: yS + 0.06, y1: yR - 0.35 },
    { axis: 'x', line: sx0, t0: zr + 1.2, t1: zr + 2.8, y0: yS + 0.8, y1: yR - 0.7 },
  ];

  /** removes a link and the gap pair it passes through (the opening becomes wall) */
  const dropLink = (l: Link) => {
    links.splice(links.indexOf(l), 1);
    const ends = [l.a, l.b].filter((n) => n !== 'out');
    const mid = l.pts.reduce((a, b) => [a[0] + b[0] / l.pts.length, a[1] + b[1] / l.pts.length], [0, 0]);
    for (let j = gaps.length - 1; j >= 0; j--) {
      const g = gaps[j];
      if (!ends.includes(`${g.room}#${g.rect}`)) continue;
      const room = rooms.find((r) => r.id === g.room)!;
      const seg = sideSeg(room.rects[g.rect], g.side);
      const tMid = seg.axis === 'x' ? mid[1] : mid[0];
      const lineD = Math.abs((seg.axis === 'x' ? mid[0] : mid[1]) - seg.line);
      if (lineD < 0.1 && tMid >= g.t0 - 0.01 && tMid <= g.t1 + 0.01) gaps.splice(j, 1);
    }
  };
  const nodeRoom = (n: string) => (n === 'out' ? null : rooms.find((r) => r.id === n.split('#')[0]) ?? null);

  // ---- shell piers standing in the front decks (villaArchetype): solid for walking, and no way
  // through them (the second-floor front balcony is two decks either side of the frame pier)
  const piers: { x0: number; z0: number; x1: number; z1: number; y0: number; y1: number }[] = [
    { x0: ffL1 - 0.05, z0: zf - 1.9, x1: ffL1 + 0.28, z1: zf + cant + 0.3, y0: yF - 0.42, y1: yR + 0.5 }, // white stucco frame
    { x0: sx1 - 0.35, z0: zf - 1.9, x1: sx1 + 0.05, z1: zf + cant + 0.3, y0: yF - 0.42, y1: yR + 0.5 },
    ...(cls === 300 ? [{ x0: sx0 - 0.25, z0: zf - 0.6, x1: sx0 + 0.35, z1: zf + cant + 0.15, y0: yG, y1: yS + 1.05 }] : []), // stone pier
  ];
  for (const { x0, z0, x1, z1, y0, y1 } of piers) {
    walls.push({ x0, z0, x1, z1: z0, y0, y1 }, { x0, z0: z1, x1, z1, y0, y1 }, { x0, z0, x1: x0, z1, y0, y1 }, { x0: x1, z0, x1, z1, y0, y1 });
  }
  const crossesPier = (l: Link, floor: number) => {
    const y = levels[floor] + 1;
    const [a, b] = [l.pts[0], l.pts[l.pts.length - 1]];
    return piers.some((q) => {
      if (y < q.y0 || y > q.y1) return false;
      for (let k = 0; k <= 20; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / 20;
        const z = a[1] + ((b[1] - a[1]) * k) / 20;
        if (x > q.x0 - 0.05 && x < q.x1 + 0.05 && z > q.z0 - 0.05 && z < q.z1 + 0.05) return true;
      }
      return false;
    });
  };
  for (const l of [...links]) {
    const ra = nodeRoom(l.a);
    const rb = nodeRoom(l.b);
    const floor = ra?.floor ?? rb?.floor ?? 0;
    if ((!ra || !rb || ra.floor === rb.floor) && crossesPier(l, floor)) dropLink(l);
  }

  // ---- rooms too thin to use are drawn as solid wall mass (interiorGeometry): no doors into them
  const MIN_ROOM = 0.6;
  const sliver = new Set(
    rooms.filter((r) => r.kind !== 'stair' && r.rects.length && Math.min(r.rects[0].x1 - r.rects[0].x0, r.rects[0].z1 - r.rects[0].z0) < MIN_ROOM).map((r) => r.id),
  );
  for (const l of [...links]) if ([l.a, l.b].some((n) => sliver.has(n.split('#')[0]))) dropLink(l);

  const centre = (r: Rect): Rect => r;
  return {
    cls,
    W,
    D,
    levels,
    ceilings,
    rooms,
    gaps,
    links,
    windows,
    walls,
    stair: { rect: S, sw, landing, mids },
    hole: [S.x0, S.z0, S.x1, S.z1],
    key: {
      foyer: foyer.rects[0],
      lounge: lounge.rects[0],
      hall: hall.rects[0],
      balcony: balcony.rects[0],
      terrace: terrace.rects[0],
      roof: roof.rects[0],
      living: centre(fbG[0]?.rects[0] ?? null as unknown as Rect) ?? null,
      doorX,
      zf,
      porch: porch.rects[0],
    },
  };
}

/** Sides of a rect as segments: [x0, z0, x1, z1], plus the inward normal. */
export function sideSeg(r: Rect, s: Side): { line: number; t0: number; t1: number; axis: 'x' | 'z'; n: [number, number] } {
  switch (s) {
    case 'x0':
      return { line: r.x0, t0: r.z0, t1: r.z1, axis: 'x', n: [1, 0] };
    case 'x1':
      return { line: r.x1, t0: r.z0, t1: r.z1, axis: 'x', n: [-1, 0] };
    case 'z0':
      return { line: r.z0, t0: r.x0, t1: r.x1, axis: 'z', n: [0, 1] };
    default:
      return { line: r.z1, t0: r.x0, t1: r.x1, axis: 'z', n: [0, -1] };
  }
}

/** Solid pieces of a side after removing gap intervals. */
export function subtract(t0: number, t1: number, cuts: [number, number][]): [number, number][] {
  let parts: [number, number][] = [[t0, t1]];
  for (const [c0, c1] of cuts) {
    const next: [number, number][] = [];
    for (const [p0, p1] of parts) {
      if (c1 <= p0 || c0 >= p1) {
        next.push([p0, p1]);
        continue;
      }
      if (c0 > p0) next.push([p0, c0]);
      if (c1 < p1) next.push([c1, p1]);
    }
    parts = next;
  }
  return parts.filter(([p0, p1]) => p1 - p0 > 0.02);
}

export const SIDES: Side[] = ['x0', 'x1', 'z0', 'z1'];
