import * as THREE from 'three';
import { GeoBuilder } from '../arch/GeoBuilder';
import { T } from '../arch/atlas';
import type { Plan, Room } from './plan';
import { SIDES } from './plan';
import { bakeLights, floorShade } from './kit/bake';
import { Ctx, M, Placer, innerRect, wallFrame, type Box2, type WallFrame } from './kit/ctx';
import { circulationSpots, roomSpots, type Hotspot } from './hotspots';
import {
  FC_DROP,
  InteriorCeiling,
  InteriorDoors,
  InteriorFlooring,
  InteriorWalls,
  InteriorWindows,
  LiftDoor,
  StaircaseInterior,
  finishOf,
  hasFalseCeiling,
} from './components/architecture';
import {
  Bathroom,
  Bedroom,
  DiningArea,
  Foyer,
  LivingRoom,
  ModularKitchen,
  MultipurposeHall,
  Passage,
  PoojaRoom,
  Store,
  Study,
  Utility,
  WalkInCloset,
  type RoomCtx,
} from './components/rooms';

/**
 * Interior of the visited villa (villa-local, the frame of villaArchetype.ts), built inside the
 * plan's rooms only — nothing reaches outside the shell. Indoor rooms use the interior material
 * (one draw call, baked warm light, see materials/interiorMaterial.ts) plus one glass mesh.
 * Balconies, verandah and terrace keep their existing furnishing on the shared exterior material.
 */

export interface InteriorGeometry {
  /** indoor surfaces, furniture and fittings (interior material) */
  surface: THREE.BufferGeometry;
  /** shower partitions, window panes, cabinet glass (interior glass) */
  glass: THREE.BufferGeometry;
  /** outdoor decks and their furniture (shared exterior material) */
  outOpaque: THREE.BufferGeometry;
  /** outdoor lamps (shared lit material) */
  outLit: THREE.BufferGeometry;
  /** what was placed per room (floor, name, number of furniture pieces) — for checks / docs */
  report: { floor: number; name: string; kind: string; size: string; pieces: number }[];
  /** click-to-go spots (villa-local) */
  spots: Hotspot[];
  /** furniture footprints per floor (villa-local), for walking collisions */
  furniture: (Box2 & { floor: number })[];
}

/** rooms thinner than this are unusable slivers of the indicative plan: built solid */
const MIN_ROOM = 0.6;
const THROWS = ['#B86A48', '#4E6E6C', '#C99A3E', '#46557A', '#9C5536'];

export function buildInteriorGeometry(p: Plan): InteriorGeometry {
  const k = new Ctx();
  const light: number[] = [];
  const oo = new GeoBuilder();
  const og = new GeoBuilder();
  const usable = (r: Room) => r.rects.length > 0 && Math.min(r.rects[0].x1 - r.rects[0].x0, r.rects[0].z1 - r.rects[0].z0) >= MIN_ROOM;
  const pujaUsable = p.rooms.some((r) => r.kind === 'puja' && usable(r));
  let bedIdx = 0;
  const report: InteriorGeometry['report'] = [];
  const spots: Hotspot[] = [];
  const furniture: InteriorGeometry['furniture'] = [];

  for (const room of p.rooms) {
    const f = room.floor;
    const y0 = p.levels[f];
    const y1 = p.ceilings[f];
    if (room.kind === 'out') {
      if (f > 0) for (const rc of room.rects) oo.boxMinMax(rc.x0, y0 - 0.01, rc.z0, rc.x1, y0 + 0.012, rc.z1, { tile: f === 2 && /Terrace/i.test(room.name) ? T.PAVER : T.DECK, skip: ['ny'] });
      const feetOut = furnishOutdoor(oo, og, room, y0);
      if (f > 0) spots.push(...roomSpots(p, room, feetOut));
      for (const b of feetOut) furniture.push({ ...b, floor: f });
      continue;
    }
    const v0 = k.o.vertexCount;
    const l0 = k.lights.length;
    const fp0 = k.footprints.length;
    if (!usable(room)) {
      // a sliver too thin to use: solid wall mass (its neighbours' linings face it)
      for (const rc of room.rects) k.box(rc.x0, y0, rc.z0, rc.x1, y1, rc.z1, M.paint('#EFE7DA'));
      bakeLights(k.o, light, v0, k.o.vertexCount, [], 0.15);
      continue;
    }
    const fin = finishOf(room);
    const isStair = room.kind === 'stair';
    const floors: [number, number][] = [];
    room.rects.forEach((rc, i) => {
      if (!isStair || f === 0) floors.push(InteriorFlooring(k, rc, y0, fin));
      if (!isStair || f === 2) InteriorCeiling(k, room, rc, i, y1);
      const fc = hasFalseCeiling(room, rc, i);
      for (const s of SIDES) InteriorWalls(k, p, room, i, rc, s, y0, y1, fin, fc);
    });
    const all: WallFrame[][] = room.rects.map((_, i) => SIDES.map((s) => wallFrame(p, room, i, s)));
    const frames = Object.fromEntries(all[0].map((fr) => [fr.side, fr])) as RoomCtx['frames'];
    const placer = new Placer(p, room);
    const fc0 = hasFalseCeiling(room, room.rects[0], 0);
    const r: RoomCtx = { k, p, room, y0, H: y1 - y0, clearH: y1 - y0 - (fc0 ? FC_DROP + 0.01 : 0.01), frames, all, placer };

    if (room.kind === 'lift') LiftDoor(k, p, room, y0);
    else if (!isStair) {
      InteriorDoors(k, p, room, all, y0);
      furnish(r, pujaUsable, () => THROWS[bedIdx++ % THROWS.length]);
      InteriorWindows(k, room, all, y0, r.clearH, placer);
    }
    const r0 = room.rects[0];
    report.push({ floor: f, name: room.name || '(alcove)', kind: room.kind, size: `${(r0.x1 - r0.x0).toFixed(2)}×${(r0.z1 - r0.z0).toFixed(2)}`, pieces: k.footprints.length - fp0 });
    // bake this room's light (only its own fixtures) + contact shading on its floors
    const lights = k.lights.slice(l0);
    bakeLights(k.o, light, v0, k.o.vertexCount, lights, room.kind === 'circ' ? 0.2 : 0.16);
    const feet = k.footprints.slice(fp0);
    for (const b of feet) furniture.push({ ...b, floor: f });
    if (!isStair && room.kind !== 'lift') spots.push(...roomSpots(p, room, feet));
    room.rects.forEach((rc, i) => {
      if (floors[i]) floorShade(k.o, floors[i][0], floors[i][1], innerRect(rc), feet);
    });
  }

  const sv0 = k.o.vertexCount;
  const sl0 = k.lights.length;
  StaircaseInterior(k, p);
  bakeLights(k.o, light, sv0, k.o.vertexCount, k.lights.slice(sl0), 0.2);

  const surface = k.o.toGeometry({ tile: true, color: true, glow: true });
  const aLight = new Float32Array(k.o.vertexCount);
  for (let i = 0; i < aLight.length; i++) aLight[i] = light[i] ?? 0;
  surface.setAttribute('aLight', new THREE.BufferAttribute(aLight, 1));
  return {
    surface,
    glass: k.gl.toGeometry({ color: false }),
    outOpaque: oo.toGeometry({ tile: true, color: true }),
    outLit: og.toGeometry({ glow: true, color: true }),
    report,
    spots: [...spots, ...circulationSpots(p, spots)],
    furniture,
  };
}

function furnish(r: RoomCtx, pujaUsable: boolean, nextThrow: () => string) {
  const { room } = r;
  const name = room.name;
  switch (room.kind) {
    case 'living':
      if (/Lounge/i.test(name)) LivingRoom(r, { tv: true, jhoola: true, fabric: '#D3C6B2', accent: C_ACCENT.mustard });
      else if (/Drawing/i.test(name)) LivingRoom(r, { tv: false, fabric: '#CDBFA8', accent: C_ACCENT.teal });
      else LivingRoom(r, { tv: true, fabric: '#D8CBB6', accent: C_ACCENT.terracotta });
      break;
    case 'hall':
      MultipurposeHall(r);
      break;
    case 'dining':
      DiningArea(r);
      break;
    case 'kitchen':
      ModularKitchen(r);
      break;
    case 'bed':
      Bedroom(r, { master: /Master/i.test(name), maid: /Maid/i.test(name), throwColor: nextThrow() });
      break;
    case 'wet':
      Bathroom(r);
      break;
    case 'closet':
      WalkInCloset(r, /Dress/i.test(name));
      break;
    case 'study':
      Study(r);
      break;
    case 'puja':
      PoojaRoom(r);
      break;
    case 'store':
      if (/Utility/i.test(name)) Utility(r);
      else Store(r);
      break;
    case 'circ':
      if (/Foyer/i.test(name)) Foyer(r, !pujaUsable && room.floor === 0);
      else if (room.label || /Passage|Landing/i.test(name)) Passage(r);
      break;
  }
}

const C_ACCENT = { terracotta: '#B86A48', teal: '#4E6E6C', mustard: '#C99A3E' };

// ------------------------------------------------------------------------------------ outdoor
// Balcony / verandah / terrace furnishing: unchanged from the original build (exterior material).
const FABRIC = '#D6CBBB';
const LAMP = '#FFE2B8';

/** outdoor deck furniture (unchanged); returns its footprints */
function furnishOutdoor(o: GeoBuilder, g: GeoBuilder, room: Room, y: number): Box2[] {
  if (room.floor === 0) return [];
  const rc = room.rects[0];
  const w = rc.x1 - rc.x0;
  const d = rc.z1 - rc.z0;
  const cx = (rc.x0 + rc.x1) / 2;
  if (/Terrace/i.test(room.name)) {
    for (let i = 0; i < 3; i++) {
      const x = rc.x0 + ((i + 0.5) * w) / 3;
      o.boxMinMax(x - 0.45, y, rc.z1 - 0.55, x + 0.45, y + 0.5, rc.z1 - 0.1, { tile: T.STONE_GREY });
      o.sphere(x, y + 0.5, rc.z1 - 0.32, 0.45, 0.4, 0.22, 7, 4, { tile: T.HEDGE, hemi: true });
    }
    const feet: Box2[] = [{ x0: rc.x0, z0: rc.z1 - 0.55, x1: rc.x1, z1: rc.z1 }];
    if (d > 1.6) {
      o.boxMinMax(cx - 0.5, y + 0.7, rc.z0 + 0.4, cx + 0.5, y + 0.74, rc.z0 + 1.2, { tile: T.TEAK });
      o.boxMinMax(cx - 0.05, y, rc.z0 + 0.75, cx + 0.05, y + 0.7, rc.z0 + 0.85, { tile: T.CHARCOAL });
      feet.push({ x0: cx - 0.5, z0: rc.z0 + 0.4, x1: cx + 0.5, z1: rc.z0 + 1.2 });
    }
    return feet;
  }
  if (d < 0.9 || w < 2) return [];
  for (const sgn of [-1, 1]) {
    const x = cx + sgn * 0.75;
    o.boxMinMax(x - 0.32, y, rc.z0 + 0.15, x + 0.32, y + 0.4, rc.z0 + 0.8, { tile: T.PLAIN, color: FABRIC });
    o.boxMinMax(x - 0.32, y + 0.4, rc.z0 + 0.1, x + 0.32, y + 0.8, rc.z0 + 0.2, { tile: T.TEAK });
  }
  o.boxMinMax(cx - 0.2, y, rc.z0 + 0.3, cx + 0.2, y + 0.45, rc.z0 + 0.7, { tile: T.TEAK });
  if (/Verandah/i.test(room.name)) g.boxMinMax(cx - 0.1, y + 0.45, rc.z0 + 0.45, cx + 0.1, y + 0.6, rc.z0 + 0.55, { color: LAMP, glow: 4 });
  return [{ x0: cx - 1.07, z0: rc.z0 + 0.1, x1: cx + 1.07, z1: rc.z0 + 0.8 }];
}
