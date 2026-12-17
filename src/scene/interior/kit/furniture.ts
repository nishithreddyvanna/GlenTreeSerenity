import { C, M, type Ctx } from './ctx';

/**
 * Procedural furniture and fittings at real-world sizes. Every piece is built in a piece frame:
 * x across (centred on 0), z out from the wall it backs onto (0 = wall), y up from the floor.
 * Pieces register their floor footprint (contact shading) and their own lamps (baked light).
 */

// ============================================================================ seating
export function sofa(k: Ctx, w: number, fabric: string, accent: string, d = 0.92) {
  const arm = 0.16;
  k.box(-w / 2 + 0.05, 0, 0.05, w / 2 - 0.05, 0.08, d - 0.06, M.walnut); // recessed plinth
  k.box(-w / 2, 0.08, 0, w / 2, 0.4, d, M.fabric(fabric)); // base
  k.box(-w / 2, 0.4, 0, w / 2, 0.78, 0.2, M.fabric(fabric)); // back
  k.box(-w / 2, 0.4, 0.2, -w / 2 + arm, 0.62, d, M.fabric(fabric)); // arms
  k.box(w / 2 - arm, 0.4, 0.2, w / 2, 0.62, d, M.fabric(fabric));
  const inner = w - 2 * arm;
  const n = Math.max(1, Math.round(inner / 0.72));
  for (let i = 0; i < n; i++) {
    const a = -inner / 2 + (i * inner) / n + 0.01;
    const b = -inner / 2 + ((i + 1) * inner) / n - 0.01;
    k.box(a, 0.4, 0.22, b, 0.5, d - 0.02, M.fabric(shadeHex(fabric, 1.04))); // seat cushion
    k.box(a + 0.02, 0.45, 0.18, b - 0.02, 0.84, 0.36, M.fabric(shadeHex(fabric, 1.06))); // back cushion
  }
  // throw cushions
  for (const s of [-1, 1]) {
    const x = s * (inner / 2 - 0.25);
    k.at(x, 0.5, 0.42, -s * 0.25, () => k.box(-0.21, 0, -0.07, 0.21, 0.4, 0.07, M.fabric(accent)), -0.25);
  }
  if (w > 2.2) k.at(0, 0.5, 0.42, 0.1, () => k.box(-0.18, 0, -0.06, 0.18, 0.34, 0.06, M.fabric(C.ivory)), -0.22);
  k.footprint(-w / 2, 0, w / 2, d);
}

export function armchair(k: Ctx, fabric: string, w = 0.78, d = 0.8) {
  for (const sx of [-1, 1])
    for (const sz of [0.08, d - 0.08]) k.box(sx * (w / 2 - 0.08) - 0.025, 0, sz - 0.025, sx * (w / 2 - 0.08) + 0.025, 0.2, sz + 0.025, M.walnut);
  k.box(-w / 2, 0.2, 0, w / 2, 0.42, d, M.fabric(fabric));
  k.box(-w / 2, 0.42, 0, w / 2, 0.82, 0.16, M.fabric(fabric));
  k.box(-w / 2, 0.42, 0.16, -w / 2 + 0.1, 0.62, d, M.walnut);
  k.box(w / 2 - 0.1, 0.42, 0.16, w / 2, 0.62, d, M.walnut);
  k.box(-w / 2 + 0.11, 0.42, 0.17, w / 2 - 0.11, 0.5, d - 0.02, M.fabric(shadeHex(fabric, 1.05)));
  k.footprint(-w / 2, 0, w / 2, d);
}

/** upholstered dining chair; front of the seat at +z */
export function diningChair(k: Ctx, fabric: string) {
  const w = 0.46;
  for (const sx of [-1, 1])
    for (const sz of [-0.2, 0.2]) k.box(sx * 0.19 - 0.02, 0, sz - 0.02, sx * 0.19 + 0.02, 0.44, sz + 0.02, M.walnut);
  k.box(-w / 2, 0.42, -0.23, w / 2, 0.5, 0.23, M.fabric(fabric));
  k.box(-w / 2 + 0.01, 0.5, -0.24, w / 2 - 0.01, 0.92, -0.18, M.fabric(fabric));
  k.box(-w / 2 + 0.03, 0.9, -0.245, w / 2 - 0.03, 0.93, -0.175, M.walnut);
}

export function stool(k: Ctx, fabric: string, h = 0.45, r = 0.2) {
  k.cyl(0, 0, 0, r * 0.75, r * 0.8, h - 0.08, M.walnut, 12);
  k.cyl(0, h - 0.08, 0, r, r, 0.08, M.fabric(fabric), 14);
}

// ============================================================================ tables
export function coffeeTable(k: Ctx, w: number, d: number) {
  k.box(-w / 2, 0.36, -d / 2, w / 2, 0.4, d / 2, M.walnut);
  k.box(-w / 2 + 0.08, 0.06, -d / 2 + 0.08, w / 2 - 0.08, 0.1, d / 2 - 0.08, M.walnut); // shelf
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * (w / 2 - 0.06) - 0.02, 0, sz * (d / 2 - 0.06) - 0.02, sx * (w / 2 - 0.06) + 0.02, 0.36, sz * (d / 2 - 0.06) + 0.02, M.brass);
  // styling: brass urli tray, books, small vase
  k.cyl(-w * 0.18, 0.4, 0, 0.16, 0.12, 0.05, M.brass, 16);
  for (let i = 0; i < 5; i++) k.blob(-w * 0.18 + Math.cos(i * 1.3) * 0.07, 0.45, Math.sin(i * 1.3) * 0.07, 0.035, 0.03, 0.035, M.paint(i % 2 ? '#E58A2E' : '#F2B33D'), 6, 4);
  k.box(w * 0.12, 0.4, -0.12, w * 0.12 + 0.24, 0.43, 0.06, M.paint('#3F5161'));
  k.box(w * 0.13, 0.43, -0.1, w * 0.13 + 0.21, 0.455, 0.05, M.paint('#D8CCB7'));
  k.footprint(-w / 2, -d / 2, w / 2, d / 2);
}

export function sideTable(k: Ctx, h = 0.5, r = 0.24) {
  k.cyl(0, 0, 0, 0.12, 0.16, 0.02, M.brass, 16);
  k.cyl(0, 0.02, 0, 0.025, 0.025, h - 0.05, M.brass, 8);
  k.cyl(0, h - 0.03, 0, r, r, 0.03, M.marble, 20);
}

/** table lamp standing at (0, top, 0) */
export function tableLamp(k: Ctx, top: number) {
  k.cyl(0, top, 0, 0.06, 0.09, 0.22, M.ceramic, 12);
  k.cyl(0, top + 0.22, 0, 0.12, 0.17, 0.2, M.glow(C.lamp, 1.2), 16);
  k.light(0, top + 0.3, 0, 0.35, 'omni', 1.1);
}

export function floorLamp(k: Ctx) {
  k.cyl(0, 0, 0, 0.16, 0.16, 0.025, M.brass, 16);
  k.cyl(0, 0.025, 0, 0.012, 0.012, 1.45, M.brass, 6);
  k.cyl(0, 1.42, 0, 0.17, 0.22, 0.26, M.glow(C.lamp, 1.1), 16);
  k.light(0, 1.5, 0, 0.45, 'omni', 1.3);
  k.footprint(-0.16, -0.16, 0.16, 0.16);
}

// ============================================================================ decor
export function plant(k: Ctx, h = 1.3, pot = '#8B5E44') {
  k.cyl(0, 0, 0, 0.19, 0.15, 0.42, M.lacquer(pot), 14);
  k.cyl(0, 0.4, 0, 0.17, 0.17, 0.02, M.paint('#4A3A2C'), 12);
  // areca-style fronds: stacked, splayed ellipsoids
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 0.12 + (i % 3) * 0.04;
    const y = 0.42 + (h - 0.42) * (0.45 + (i % 3) * 0.18);
    k.blob(Math.cos(a) * r, y, Math.sin(a) * r, 0.16, (h - 0.42) * 0.32, 0.16, M.foliage(i % 2 ? '#FFFFFF' : '#D8E8C8'), 7, 5);
  }
  k.blob(0, 0.42 + (h - 0.42) * 0.55, 0, 0.2, (h - 0.42) * 0.42, 0.2, M.foliage(), 7, 5);
  k.footprint(-0.2, -0.2, 0.2, 0.2);
}

/** framed abstract canvas on a wall (back at z = 0), centred at height yc */
export function art(k: Ctx, w: number, h: number, yc: number, palette: string[]) {
  k.box(-w / 2, yc - h / 2, 0, w / 2, yc + h / 2, 0.035, M.walnut);
  k.box(-w / 2 + 0.04, yc - h / 2 + 0.04, 0.035, w / 2 - 0.04, yc + h / 2 - 0.04, 0.04, M.paint(palette[0]));
  // colour fields
  k.box(-w / 2 + 0.09, yc - h / 2 + 0.09, 0.04, -w / 2 + 0.09 + (w - 0.18) * 0.55, yc + h * 0.12, 0.045, M.paint(palette[1]));
  k.box(-w / 2 + 0.09 + (w - 0.18) * 0.35, yc - h * 0.05, 0.041, w / 2 - 0.09, yc + h / 2 - 0.09, 0.047, M.paint(palette[2]));
  k.box(-w / 2 + 0.09 + (w - 0.18) * 0.62, yc - h / 2 + 0.12, 0.046, -w / 2 + 0.09 + (w - 0.18) * 0.7, yc + h * 0.3, 0.05, M.brass);
}

/** dhurrie rug centred on the origin */
export function rug(k: Ctx, w: number, d: number, field: string, border: string) {
  k.box(-w / 2, 0.012, -d / 2, w / 2, 0.022, d / 2, M.rug(field));
  const b = 0.09;
  k.box(-w / 2, 0.022, -d / 2, w / 2, 0.024, -d / 2 + b, M.rug(border));
  k.box(-w / 2, 0.022, d / 2 - b, w / 2, 0.024, d / 2, M.rug(border));
  k.box(-w / 2, 0.022, -d / 2 + b, -w / 2 + b, 0.024, d / 2 - b, M.rug(border));
  k.box(w / 2 - b, 0.022, -d / 2 + b, w / 2, 0.024, d / 2 - b, M.rug(border));
}

/** curtain stack (one side of a window): pleated drape hanging from `top`, centred on x = 0 */
export function drape(k: Ctx, w: number, top: number, color: string) {
  const n = Math.max(3, Math.round(w / 0.09));
  for (let i = 0; i < n; i++) {
    const x0 = -w / 2 + (i * w) / n;
    const x1 = x0 + w / n + 0.01;
    const z = i % 2 ? 0.11 : 0.05;
    k.box(x0, 0.015, z, x1, top, z + 0.04, M.fabric(shadeHex(color, i % 2 ? 0.94 : 1.02)));
  }
}

export function curtainRod(k: Ctx, w: number, y: number) {
  k.box(-w / 2, y - 0.012, 0.07, w / 2, y + 0.012, 0.1, M.blackMetal);
}

/** pendant light: cord from the ceiling (ceil = height above floor) to a shade at `drop` below it */
export function pendant(k: Ctx, ceil: number, drop: number, r = 0.18, i = 0.55) {
  const y = ceil - drop;
  k.cyl(0, y + 0.18, 0, 0.004, 0.004, drop - 0.18, M.blackMetal, 4);
  k.cyl(0, ceil - 0.02, 0, 0.06, 0.06, 0.02, M.brass, 10);
  k.cyl(0, y, 0, 0.03, r, 0.18, M.brass, 18); // dome
  k.cyl(0, y - 0.003, 0, r * 0.92, r * 0.92, 0.004, M.glow(C.lamp, 2.2), 18);
  k.light(0, y - 0.05, 0, i, 'down', 1.5);
}

// ============================================================================ living
/** TV wall: honed stone panel with walnut flutes, floating console, 55–65" screen */
export function tvWall(k: Ctx, panelW: number, ceil: number, consoleW: number) {
  const screen = Math.min(1.45, Math.max(1.0, consoleW * 0.72));
  const sh = screen * 0.5625;
  // stone panel
  k.box(-panelW / 2, 0, 0, panelW / 2, ceil, 0.03, M.stone);
  // walnut fluted strips at the sides
  const flute = Math.min(0.5, (panelW - screen) / 2 - 0.1);
  if (flute > 0.15)
    for (const s of [-1, 1]) {
      const x0 = s * (panelW / 2 - flute);
      for (let x = 0; x < flute - 0.01; x += 0.045) {
        const a = s < 0 ? -panelW / 2 + x : x0 + x;
        k.box(a, 0, 0.03, a + 0.035, ceil, 0.055, M.walnut);
      }
    }
  // floating console
  k.box(-consoleW / 2, 0.22, 0.03, consoleW / 2, 0.58, 0.45, M.walnut);
  k.box(-consoleW / 2 + 0.02, 0.29, 0.451, consoleW / 2 - 0.02, 0.3, 0.453, M.blackMetal); // shutter line
  k.box(-consoleW / 2 + 0.05, 0.2, 0.05, consoleW / 2 - 0.05, 0.215, 0.42, M.glow(C.warmGlow, 2.5)); // under-glow
  k.light(0, 0.1, 0.3, 0.25, 'omni', 0.8);
  // screen
  k.box(-screen / 2, 1.05, 0.03, screen / 2, 1.05 + sh, 0.065, M.blackGlass);
  // decor on console
  k.cyl(consoleW / 2 - 0.25, 0.58, 0.25, 0.07, 0.09, 0.3, M.ceramic, 12);
  k.box(-consoleW / 2 + 0.15, 0.58, 0.15, -consoleW / 2 + 0.45, 0.66, 0.35, M.paint('#5B4A3A'));
  k.blob(-consoleW / 2 + 0.3, 0.74, 0.25, 0.08, 0.08, 0.08, M.brass, 8, 6);
  k.footprint(-consoleW / 2, 0, consoleW / 2, 0.45);
}

/** open display / book shelf with walnut frame */
export function shelfUnit(k: Ctx, w: number, h: number, d = 0.35) {
  k.box(-w / 2, 0, 0, -w / 2 + 0.03, h, d, M.walnut);
  k.box(w / 2 - 0.03, 0, 0, w / 2, h, d, M.walnut);
  k.box(-w / 2, 0, 0, w / 2, 0.08, d, M.walnut);
  k.box(-w / 2, 0, 0, w / 2, h, 0.015, M.lacquer('#E9E1D4'));
  const rows = Math.max(3, Math.round(h / 0.38));
  for (let r = 1; r <= rows; r++) {
    const y = 0.08 + ((h - 0.08) * r) / rows;
    k.box(-w / 2, y - 0.025, 0, w / 2, y, d, M.walnut);
    if (r === rows) continue;
    // books / objects
    let x = -w / 2 + 0.06;
    let i = r * 3;
    while (x < w / 2 - 0.12) {
      if (i % 5 === 3) {
        k.cyl(x + 0.07, y, d / 2, 0.05, 0.07, 0.2, M.ceramic, 10);
        x += 0.2;
      } else {
        const bw = 0.025 + ((i * 7) % 4) * 0.008;
        const bh = 0.2 + ((i * 3) % 4) * 0.025;
        k.box(x, y, 0.04, x + bw, y + bh, d - 0.05, M.paint(BOOKS[i % BOOKS.length]));
        x += bw + 0.004;
        if (i % 7 === 6) x += 0.12;
      }
      i++;
    }
  }
  k.footprint(-w / 2, 0, w / 2, d);
}
const BOOKS = ['#7D4E3A', '#3F5161', '#C8B79A', '#6E7B5A', '#A3553B', '#2F3A40', '#D9CFBF', '#8A6E4B'];

/** wooden swing (jhoola) hung from the ceiling, facing +z */
export function jhoola(k: Ctx, ceil: number, w = 1.2) {
  const seatY = 0.45;
  k.box(-w / 2, seatY - 0.06, -0.3, w / 2, seatY, 0.3, M.teak);
  k.box(-w / 2, seatY, -0.3, w / 2, seatY + 0.45, -0.26, M.teak);
  k.box(-w / 2 + 0.05, seatY, -0.26, w / 2 - 0.05, seatY + 0.08, 0.28, M.fabric(C.mustard));
  k.box(-w / 2 + 0.1, seatY + 0.08, -0.25, -w / 2 + 0.5, seatY + 0.4, -0.12, M.fabric(C.terracotta));
  for (const sx of [-1, 1])
    for (const sz of [-0.27, 0.27]) k.cyl(sx * (w / 2 - 0.04), seatY, sz, 0.008, 0.008, ceil - seatY, M.brass, 5);
  k.footprint(-w / 2, -0.3, w / 2, 0.3);
}

// ============================================================================ bedroom
/** bed with headboard against the wall (z = 0); w × len frame */
export function bed(k: Ctx, w: number, len: number, throwColor: string, fabric = C.oat) {
  k.box(-w / 2 - 0.05, 0, 0, w / 2 + 0.05, 1.15, 0.1, M.fabric(fabric)); // upholstered headboard
  for (let i = 1; i < 6; i++) k.box(-w / 2 - 0.05 + ((w + 0.1) * i) / 6 - 0.005, 0.1, 0.1, -w / 2 - 0.05 + ((w + 0.1) * i) / 6 + 0.005, 1.15, 0.102, M.fabric(shadeHex(fabric, 0.9)));
  k.box(-w / 2 + 0.06, 0, 0.16, w / 2 - 0.06, 0.08, len - 0.06, M.walnut); // recessed plinth
  k.box(-w / 2, 0.08, 0.1, w / 2, 0.32, len, M.walnut); // frame
  k.box(-w / 2 + 0.04, 0.32, 0.12, w / 2 - 0.04, 0.55, len - 0.04, M.fabric(C.linen)); // mattress
  k.box(-w / 2 + 0.02, 0.5, len * 0.4, w / 2 - 0.02, 0.58, len - 0.02, M.fabric('#EEE7DC')); // duvet
  k.box(-w / 2 + 0.01, 0.56, len * 0.72, w / 2 - 0.01, 0.6, len * 0.9, M.fabric(throwColor)); // runner
  const pw = w > 1.3 ? (w - 0.2) / 2 : w - 0.16;
  const n = w > 1.3 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const x0 = -w / 2 + 0.08 + i * (pw + 0.04);
    k.box(x0, 0.55, 0.14, x0 + pw, 0.7, 0.5, M.fabric('#FAF8F4'));
  }
  if (w > 1.3) k.at(0, 0.6, 0.56, 0, () => k.box(-0.22, 0, -0.06, 0.22, 0.3, 0.06, M.fabric(throwColor)), -0.3);
  k.footprint(-w / 2, 0, w / 2, len);
}

export function nightstand(k: Ctx, w = 0.5, lamp = true) {
  k.box(-w / 2, 0.12, 0, w / 2, 0.52, 0.42, M.walnut);
  k.box(-w / 2 + 0.03, 0.31, 0.42, w / 2 - 0.03, 0.315, 0.425, M.blackMetal);
  k.box(-0.08, 0.4, 0.42, 0.08, 0.41, 0.44, M.brass);
  for (const s of [-1, 1]) k.box(s * (w / 2 - 0.04) - 0.015, 0, 0.04, s * (w / 2 - 0.04) + 0.015, 0.12, 0.38, M.brass);
  if (lamp) {
    k.at(0, 0, 0.2, 0, () => tableLamp(k, 0.52));
  }
  k.footprint(-w / 2, 0, w / 2, 0.42);
}

/** full-height wardrobe with loft; w wide, d deep, to `h` */
export function wardrobe(k: Ctx, w: number, h: number, shutter: string, d = 0.6) {
  k.box(-w / 2, 0, 0, w / 2, 0.08, d - 0.04, M.paint('#5A4A3C'));
  k.box(-w / 2, 0.08, 0, w / 2, h, d - 0.02, M.lacquer(shutter));
  const n = Math.max(2, Math.round(w / 0.5));
  const sw = w / n;
  const loft = h - 0.6;
  for (let i = 0; i <= n; i++) k.box(-w / 2 + i * sw - 0.004, 0.08, d - 0.021, -w / 2 + i * sw + 0.004, h, d - 0.016, M.paint('#8C8074'));
  k.box(-w / 2, loft - 0.004, d - 0.021, w / 2, loft + 0.004, d - 0.016, M.paint('#8C8074'));
  // walnut accent shutters at the ends + vertical brass profile handles
  for (const i of [0, n - 1]) k.box(-w / 2 + i * sw + 0.005, 0.08, d - 0.02, -w / 2 + (i + 1) * sw - 0.005, loft, d - 0.012, M.walnut);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i % 2 ? i * sw + 0.04 : (i + 1) * sw - 0.04);
    k.box(x - 0.008, 0.85, d - 0.016, x + 0.008, 1.45, d + 0.005, M.brass);
  }
  k.footprint(-w / 2, 0, w / 2, d);
}

export function dressingTable(k: Ctx, w: number, ceil: number) {
  k.box(-w / 2, 0.45, 0, w / 2, 0.75, 0.42, M.walnut);
  k.box(-w / 2, 0.75, 0, w / 2, 0.77, 0.44, M.marble);
  k.box(-w * 0.32, 0.9, 0, w * 0.32, Math.min(ceil - 0.3, 2.0), 0.02, M.mirror);
  k.box(-w * 0.32 - 0.015, 0.9, 0.005, -w * 0.32, Math.min(ceil - 0.3, 2.0), 0.03, M.glow(C.lamp, 2));
  k.box(w * 0.32, 0.9, 0.005, w * 0.32 + 0.015, Math.min(ceil - 0.3, 2.0), 0.03, M.glow(C.lamp, 2));
  k.light(0, 1.5, 0.15, 0.25, 'omni', 0.9);
  k.cyl(-w * 0.25, 0.77, 0.22, 0.03, 0.035, 0.12, M.brass, 8);
  k.cyl(w * 0.2, 0.77, 0.25, 0.04, 0.04, 0.08, M.ceramic, 10);
  k.at(0, 0, 0.62, 0, () => stool(k, C.sand, 0.45, 0.19));
  k.footprint(-w / 2, 0, w / 2, 0.8);
}

/** wall-mounted TV with slim walnut backing */
export function wallTv(k: Ctx, w: number, yc: number) {
  const h = w * 0.5625;
  k.box(-w / 2 - 0.15, yc - h / 2 - 0.15, 0, w / 2 + 0.15, yc + h / 2 + 0.15, 0.02, M.walnut);
  k.box(-w / 2, yc - h / 2, 0.02, w / 2, yc + h / 2, 0.055, M.blackGlass);
}

// ============================================================================ study
export function desk(k: Ctx, w: number, ceil: number, d = 0.58) {
  k.box(-w / 2, 0.72, 0, w / 2, 0.76, d, M.walnut);
  k.box(-w / 2, 0, 0.04, -w / 2 + 0.04, 0.72, d - 0.04, M.blackMetal);
  k.box(w / 2 - 0.04, 0, 0.04, w / 2, 0.72, d - 0.04, M.blackMetal);
  k.box(w / 2 - 0.46, 0.04, 0.02, w / 2 - 0.05, 0.7, d - 0.04, M.lacquer('#E4DACB')); // drawer pedestal
  // wall shelves
  for (const y of [1.25, 1.65]) if (y + 0.3 < ceil) k.box(-w / 2, y, 0, w / 2, y + 0.03, 0.26, M.walnut);
  for (let i = 0; i < 8; i++) k.box(-w / 2 + 0.1 + i * 0.035, 1.28, 0.03, -w / 2 + 0.13 + i * 0.035, 1.5 + (i % 3) * 0.02, 0.22, M.paint(BOOKS[i % BOOKS.length]));
  // laptop + task lamp
  k.box(-0.18, 0.76, 0.2, 0.18, 0.775, 0.45, M.metal('#9EA2A6'));
  k.at(0, 0.775, 0.2, 0, () => k.box(-0.18, 0, -0.005, 0.18, 0.24, 0.005, M.metal('#9EA2A6')), -0.3);
  k.cyl(w / 2 - 0.2, 0.76, 0.15, 0.06, 0.07, 0.02, M.blackMetal, 10);
  k.cyl(w / 2 - 0.2, 0.78, 0.15, 0.01, 0.01, 0.42, M.blackMetal, 6);
  k.cyl(w / 2 - 0.2, 1.15, 0.22, 0.04, 0.09, 0.1, M.glow(C.lamp, 1.2), 12);
  k.light(w / 2 - 0.2, 1.1, 0.25, 0.3, 'down', 0.9);
  // task chair
  k.at(0, 0, d + 0.25, 0, () => {
    k.cyl(0, 0, 0, 0.28, 0.28, 0.04, M.blackMetal, 5);
    k.cyl(0, 0.04, 0, 0.025, 0.025, 0.38, M.blackMetal, 6);
    k.box(-0.24, 0.42, -0.22, 0.24, 0.5, 0.22, M.fabric(C.charcoal));
    k.box(-0.22, 0.52, 0.2, 0.22, 0.95, 0.25, M.fabric(C.charcoal));
  });
  k.footprint(-w / 2, 0, w / 2, d + 0.5);
}

// ============================================================================ dining
/** dining table centred on the origin, long side along x; chairs per long side; end chairs */
export function diningSet(k: Ctx, L: number, W: number, perSide: number, sides: 1 | 2, ends: boolean, chair: string) {
  k.box(-L / 2, 0.72, -W / 2, L / 2, 0.76, W / 2, M.marble);
  k.box(-L / 2 + 0.01, 0.69, -W / 2 + 0.01, L / 2 - 0.01, 0.72, W / 2 - 0.01, M.walnut);
  for (const s of [-1, 1]) {
    const x = s * (L / 2 - 0.35);
    k.box(x - 0.05, 0, -W / 2 + 0.15, x + 0.05, 0.69, W / 2 - 0.15, M.walnut); // slab legs
  }
  const zs = sides === 2 ? [-1, 1] : [1];
  for (const sz of zs)
    for (let i = 0; i < perSide; i++) {
      const x = -L / 2 + (L * (i + 0.5)) / perSide;
      k.at(x, 0, sz * (W / 2 + 0.12), sz > 0 ? Math.PI : 0, () => diningChair(k, chair));
    }
  if (ends)
    for (const s of [-1, 1]) k.at(s * (L / 2 + 0.12), 0, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2, () => diningChair(k, chair));
  // centrepiece: brass bowl with marigolds + runner
  k.box(-L * 0.3, 0.76, -0.16, L * 0.3, 0.763, 0.16, M.fabric(C.rust));
  k.cyl(0, 0.763, 0, 0.14, 0.09, 0.08, M.brass, 16);
  for (let i = 0; i < 6; i++) k.blob(Math.cos(i) * 0.07, 0.85, Math.sin(i) * 0.07, 0.04, 0.035, 0.04, M.paint(i % 2 ? '#F0A12B' : '#E9762B'), 6, 4);
  const ez = ends ? 0.55 : 0;
  k.footprint(-L / 2 - ez, -W / 2 - (sides === 2 ? 0.5 : 0), L / 2 + ez, W / 2 + 0.5);
}

/** crockery unit: closed base, glass-fronted upper with lit shelves */
export function crockeryUnit(k: Ctx, w: number, ceil: number) {
  const top = Math.min(ceil - 0.05, 2.4);
  k.box(-w / 2, 0.1, 0, w / 2, 0.85, 0.45, M.walnut);
  k.box(-w / 2, 0, 0.02, w / 2, 0.1, 0.42, M.paint('#3A3027'));
  k.box(-w / 2 - 0.01, 0.85, 0, w / 2 + 0.01, 0.88, 0.47, M.marble);
  k.box(-w / 2, 1.2, 0, w / 2, top, 0.35, M.walnut);
  k.box(-w / 2 + 0.03, 1.23, 0.02, w / 2 - 0.03, top - 0.03, 0.33, M.lacquer('#E8DFD1'));
  for (let y = 1.6; y < top - 0.2; y += 0.38) {
    k.box(-w / 2 + 0.03, y, 0.02, w / 2 - 0.03, y + 0.015, 0.33, M.glow(C.warmGlow, 1.6));
    for (let x = -w / 2 + 0.15; x < w / 2 - 0.1; x += 0.18) k.cyl(x, y + 0.015, 0.18, 0.06, 0.04, 0.03, M.ceramic, 10);
  }
  k.glass(-w / 2 + 0.03, 1.23, 0.34, w / 2 - 0.03, top - 0.03, 0.35);
  k.light(0, 1.8, 0.4, 0.2, 'omni', 0.9);
  k.footprint(-w / 2, 0, w / 2, 0.45);
}

// ============================================================================ kitchen
export interface RunOpts {
  sink?: number; // x of the sink centre
  hob?: number; // x of the hob centre
  windows?: [number, number][]; // x spans with windows (no wall cabinets)
  fridgeEnd?: -1 | 1; // tall fridge unit at this end
  ceil: number;
  shutter: string;
  upperShutter: string;
}

/** straight modular kitchen run from x = -L/2..L/2 against the wall */
export function kitchenRun(k: Ctx, L: number, o: RunOpts) {
  const D = 0.6;
  let x0 = -L / 2;
  let x1 = L / 2;
  if (o.fridgeEnd) {
    const fw = 0.75;
    const fx0 = o.fridgeEnd < 0 ? x0 : x1 - fw;
    k.box(fx0, 0, 0, fx0 + fw, Math.min(o.ceil - 0.02, 2.4), 0.64, M.lacquer(o.upperShutter));
    k.box(fx0 + 0.04, 0.1, 0.64, fx0 + fw - 0.04, 1.85, 0.66, M.steel);
    k.box(fx0 + 0.04, 1.15, 0.66, fx0 + fw - 0.04, 1.16, 0.665, M.blackMetal);
    k.box(fx0 + (o.fridgeEnd < 0 ? fw - 0.1 : 0.08), 0.5, 0.66, fx0 + (o.fridgeEnd < 0 ? fw - 0.08 : 0.1), 1.6, 0.69, M.blackMetal);
    if (o.fridgeEnd < 0) x0 += fw;
    else x1 -= fw;
  }
  if (x1 - x0 < 0.4) return;
  // base cabinets
  k.box(x0, 0, 0.04, x1, 0.12, D - 0.06, M.paint('#3A3632')); // toe kick
  k.box(x0, 0.12, 0, x1, 0.86, D - 0.02, M.lacquer(o.shutter));
  const n = Math.max(1, Math.round((x1 - x0) / 0.6));
  const sw = (x1 - x0) / n;
  for (let i = 0; i <= n; i++) k.box(x0 + i * sw - 0.003, 0.12, D - 0.021, x0 + i * sw + 0.003, 0.86, D - 0.016, M.paint('#7C756D'));
  k.box(x0, 0.74, D - 0.021, x1, 0.745, D - 0.016, M.paint('#7C756D')); // drawer line
  for (let i = 0; i < n; i++) k.box(x0 + i * sw + 0.08, 0.8, D - 0.017, x0 + (i + 1) * sw - 0.08, 0.812, D + 0.003, M.blackMetal); // handle profile
  // granite countertop + backsplash
  k.box(x0, 0.86, 0, x1, 0.9, D + 0.02, M.granite);
  const winAt = (x: number) => (o.windows ?? []).some(([a, b]) => x > a && x < b);
  // backsplash between counter and wall cabinets (or window sill)
  for (const [a, b] of splitByWindows(x0, x1, o.windows ?? [])) k.box(a, 0.9, 0, b, 1.5, 0.012, M.wallTile);
  // sink
  if (o.sink != null) {
    const s = o.sink;
    k.box(s - 0.4, 0.88, 0.1, s + 0.4, 0.905, 0.5, M.steel);
    k.box(s - 0.36, 0.7, 0.13, s + 0.36, 0.88, 0.47, M.metal('#8F9396'));
    k.cyl(s, 0.9, 0.06, 0.02, 0.022, 0.32, M.steel, 8);
    k.box(s - 0.012, 1.18, 0.06, s + 0.012, 1.2, 0.24, M.steel);
  }
  // hob + chimney
  if (o.hob != null) {
    const h = o.hob;
    k.box(h - 0.38, 0.9, 0.08, h + 0.38, 0.912, 0.54, M.blackGlass);
    for (const [bx, bz] of [[-0.2, 0.2], [0.2, 0.2], [-0.2, 0.42], [0.2, 0.42]]) {
      k.cyl(h + bx, 0.912, bz, 0.06, 0.07, 0.02, M.brass, 12);
      k.cyl(h + bx, 0.932, bz, 0.09, 0.09, 0.012, M.blackMetal, 12);
    }
    const hy = 1.55;
    k.box(h - 0.45, hy, 0, h + 0.45, hy + 0.08, 0.5, M.blackGlass); // hood
    k.box(h - 0.45, hy - 0.01, 0.1, h + 0.45, hy, 0.48, M.metal('#555'));
    k.box(h - 0.15, hy + 0.08, 0, h + 0.15, Math.min(o.ceil - 0.01, 2.4), 0.3, M.blackMetal); // duct cover
    k.box(h - 0.3, hy - 0.012, 0.2, h + 0.3, hy - 0.004, 0.3, M.glow(C.lamp, 2));
  }
  // wall cabinets (skip windows and the chimney)
  const top = Math.min(o.ceil - 0.02, 2.2);
  const skip: [number, number][] = [...(o.windows ?? [])];
  if (o.hob != null) skip.push([o.hob - 0.48, o.hob + 0.48]);
  for (const [a, b] of splitByWindows(x0, x1, skip)) {
    if (b - a < 0.3) continue;
    k.box(a, 1.55, 0, b, top, 0.35, M.lacquer(o.upperShutter));
    const m = Math.max(1, Math.round((b - a) / 0.5));
    for (let i = 0; i <= m; i++) k.box(a + ((b - a) * i) / m - 0.003, 1.55, 0.35, a + ((b - a) * i) / m + 0.003, top, 0.355, M.paint('#8C8478'));
    k.box(a + 0.02, 1.535, 0.05, b - 0.02, 1.55, 0.3, M.glow(C.warmGlow, 2.4)); // under-cabinet LED
    for (let x = a + 0.3; x < b - 0.1; x += 0.6) k.light(x, 1.45, 0.3, 0.32, 'down', 0.9);
  }
  // countertop styling: canisters, chopping board, brass kalash
  const free = [x0 + 0.15, x1 - 0.15].filter((x) => (o.sink == null || Math.abs(x - o.sink) > 0.5) && (o.hob == null || Math.abs(x - o.hob) > 0.5) && !winAt(x));
  for (const x of free.slice(0, 1)) for (let i = 0; i < 3; i++) k.cyl(x + (i - 1) * 0.1 * Math.sign(-x || 1), 0.9, 0.12, 0.045, 0.045, 0.16 + i * 0.03, i === 1 ? M.brass : M.ceramic, 10);
  k.footprint(-L / 2, 0, L / 2, D + 0.02);
}

function splitByWindows(a: number, b: number, wins: [number, number][]): [number, number][] {
  let parts: [number, number][] = [[a, b]];
  for (const [c0, c1] of wins) {
    const next: [number, number][] = [];
    for (const [p0, p1] of parts) {
      if (c1 <= p0 || c0 >= p1) next.push([p0, p1]);
      else {
        if (c0 > p0) next.push([p0, c0]);
        if (c1 < p1) next.push([c1, p1]);
      }
    }
    parts = next;
  }
  return parts.filter(([p, q]) => q - p > 0.05);
}

// ============================================================================ bathroom
/** wall-hung vanity with vessel basin and backlit mirror */
export function vanity(k: Ctx, w: number, ceil: number) {
  k.box(-w / 2, 0.45, 0, w / 2, 0.8, 0.48, M.walnut);
  k.box(-w / 2 + 0.02, 0.62, 0.48, w / 2 - 0.02, 0.625, 0.482, M.blackMetal);
  k.box(-w / 2, 0.8, 0, w / 2, 0.83, 0.5, M.stone);
  k.cyl(0, 0.83, 0.27, 0.19, 0.15, 0.13, M.ceramic, 20);
  k.cyl(0, 0.94, 0.27, 0.16, 0.16, 0.005, M.metal('#B9C3C6'), 16);
  k.cyl(0, 0.83, 0.05, 0.015, 0.015, 0.28, M.blackMetal, 8);
  k.box(-0.01, 1.08, 0.05, 0.01, 1.1, 0.18, M.blackMetal);
  const mw = Math.min(w, 0.9);
  const mt = Math.min(ceil - 0.25, 1.95);
  k.box(-mw / 2, 1.05, 0, mw / 2, mt, 0.025, M.mirror);
  k.box(-mw / 2 + 0.02, 1.07, -0.001, mw / 2 - 0.02, mt - 0.02, 0.012, M.glow(C.lamp, 3.2)); // halo behind the mirror
  k.light(0, 1.6, 0.2, 0.35, 'omni', 0.9);
  // towel ring + soap
  k.cyl(w / 2 - 0.12, 0.83, 0.12, 0.04, 0.04, 0.06, M.ceramic, 8);
  k.footprint(-w / 2, 0, w / 2, 0.5);
}

/** wall-hung WC with concealed cistern panel; seat front at +z */
export function wc(k: Ctx) {
  k.box(-0.3, 0, 0, 0.3, 1.1, 0.16, M.stone); // ledge over the concealed cistern
  k.box(-0.11, 0.85, 0.16, 0.11, 1.0, 0.17, M.steel); // flush plate
  k.box(-0.18, 0.18, 0.16, 0.18, 0.42, 0.62, M.ceramic);
  k.box(-0.19, 0.42, 0.16, 0.19, 0.44, 0.62, M.ceramic);
  k.footprint(-0.3, 0, 0.3, 0.62);
}

/** shower: rain head, mixer and niche at the wall (z = 0); glass partition at z = depth */
export function shower(k: Ctx, w: number, depth: number, ceil: number, glass: boolean) {
  k.box(-w / 2, 0.005, 0, w / 2, 0.012, depth, M.vitrified('#8E877E'));
  k.box(-0.05, 0.012, depth / 2 - 0.05, 0.05, 0.014, depth / 2 + 0.05, M.steel); // drain
  const head = Math.min(ceil - 0.1, 2.2);
  k.cyl(0, head, 0.35, 0.15, 0.15, 0.012, M.blackMetal, 18);
  k.box(-0.01, head, 0, 0.01, head + 0.02, 0.35, M.blackMetal);
  k.cyl(0, 1.0, 0.0, 0.05, 0.05, 0.1, M.blackMetal, 10);
  k.box(w / 2 - 0.45, 1.25, 0, w / 2 - 0.15, 1.55, 0.012, M.paint('#2E2E30')); // niche
  if (glass) {
    const gw = Math.min(w - 0.1, Math.max(0.6, w * 0.6));
    k.glass(-w / 2, 0.02, depth - 0.006, -w / 2 + gw, 2.0, depth + 0.006);
    k.box(-w / 2, 2.0, depth - 0.012, -w / 2 + gw, 2.02, depth + 0.012, M.blackMetal);
    k.box(-w / 2 + gw - 0.012, 0.02, depth - 0.012, -w / 2 + gw, 2.0, depth + 0.012, M.blackMetal);
    k.box(-w / 2, 0.02, depth - 0.012, -w / 2 + gw, 0.035, depth + 0.012, M.blackMetal);
  }
}

// ============================================================================ pooja, foyer, utility
/** mandir unit with backlit jaali panel, diya, bell and marigold toran */
export function mandir(k: Ctx, w: number, ceil: number) {
  const top = Math.min(ceil - 0.1, 2.3);
  k.box(-w / 2, 0, 0, w / 2, 0.1, 0.42, M.paint('#3A3027'));
  k.box(-w / 2, 0.1, 0, w / 2, 0.8, 0.45, M.teak);
  for (const s of [-1, 1]) k.cyl(s * w * 0.22, 0.45, 0.455, 0.025, 0.025, 0.02, M.brass, 10);
  k.box(-w / 2 - 0.01, 0.8, 0, w / 2 + 0.01, 0.84, 0.47, M.marble);
  // backlit jaali panel
  k.box(-w / 2 + 0.05, 0.84, 0, w / 2 - 0.05, top - 0.25, 0.02, M.glow('#FFD49A', 2.2));
  const step = 0.12;
  for (let x = -w / 2 + 0.05; x < w / 2 - 0.05; x += step) k.box(x, 0.84, 0.02, x + 0.025, top - 0.25, 0.045, M.teak);
  for (let y = 0.84; y < top - 0.25; y += step) k.box(-w / 2 + 0.05, y, 0.02, w / 2 - 0.05, y + 0.025, 0.045, M.teak);
  // canopy
  k.box(-w / 2, top - 0.25, 0, w / 2, top, 0.5, M.teak);
  k.box(-w / 2 + 0.03, top - 0.27, 0.05, w / 2 - 0.03, top - 0.25, 0.45, M.glow(C.lamp, 2));
  // side pillars
  for (const s of [-1, 1]) k.box(s * w / 2 - (s > 0 ? 0.06 : 0), 0.84, 0, s * w / 2 + (s > 0 ? 0 : 0.06), top - 0.25, 0.48, M.teak);
  // brass idol niche, diyas, bell
  k.box(-0.12, 0.84, 0.1, 0.12, 0.9, 0.3, M.brass);
  k.cyl(0, 0.9, 0.2, 0.05, 0.07, 0.22, M.brass, 12);
  k.blob(0, 1.15, 0.2, 0.06, 0.06, 0.06, M.brass, 8, 6);
  for (const s of [-1, 1]) {
    k.cyl(s * 0.25, 0.84, 0.32, 0.04, 0.03, 0.03, M.brass, 10);
    k.blob(s * 0.25, 0.895, 0.32, 0.012, 0.025, 0.012, M.glow('#FFB34D', 6), 6, 4);
  }
  k.light(0, 1.0, 0.35, 0.3, 'omni', 0.8);
  k.cyl(w / 2 - 0.15, top - 0.6, 0.35, 0.05, 0.07, 0.09, M.brass, 10);
  k.cyl(w / 2 - 0.15, top - 0.51, 0.35, 0.004, 0.004, 0.26, M.brass, 4);
  // marigold toran under the canopy
  const n = Math.max(6, Math.round(w / 0.07));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = -w / 2 + 0.08 + t * (w - 0.16);
    const y = top - 0.3 - Math.sin(t * Math.PI) * 0.12;
    k.blob(x, y, 0.47, 0.03, 0.03, 0.03, M.paint(i % 3 === 1 ? '#F3B32A' : '#E8722A'), 6, 4);
  }
  k.footprint(-w / 2, 0, w / 2, 0.5);
}

/** foyer console / shoe cabinet with mirror and brass urli */
export function foyerConsole(k: Ctx, w: number, ceil: number) {
  k.box(-w / 2, 0.15, 0, w / 2, 0.9, 0.35, M.walnut);
  for (let i = 1; i < 3; i++) k.box(-w / 2 + (w * i) / 3 - 0.003, 0.15, 0.35, -w / 2 + (w * i) / 3 + 0.003, 0.9, 0.354, M.blackMetal);
  k.box(-w / 2 + 0.05, 0.13, 0.02, w / 2 - 0.05, 0.15, 0.32, M.glow(C.warmGlow, 2));
  k.box(-w / 2 - 0.01, 0.9, 0, w / 2 + 0.01, 0.93, 0.37, M.marble);
  k.cyl(-w * 0.15, 0.93, 0.18, 0.15, 0.1, 0.07, M.brass, 16);
  for (let i = 0; i < 7; i++) k.blob(-w * 0.15 + Math.cos(i * 0.9) * 0.08, 1.0, 0.18 + Math.sin(i * 0.9) * 0.08, 0.035, 0.025, 0.035, M.paint(i % 2 ? '#F2B33D' : '#E5652B'), 6, 4);
  k.cyl(w * 0.28, 0.93, 0.18, 0.05, 0.07, 0.28, M.ceramic, 12);
  const mt = Math.min(ceil - 0.35, 2.0);
  k.box(-w * 0.35, 1.15, 0, w * 0.35, mt, 0.03, M.brass);
  k.box(-w * 0.35 + 0.03, 1.18, 0.03, w * 0.35 - 0.03, mt - 0.03, 0.035, M.mirror);
  k.footprint(-w / 2, 0, w / 2, 0.37);
}

export function washer(k: Ctx) {
  k.box(-0.3, 0, 0, 0.3, 0.85, 0.58, M.ceramic);
  k.box(-0.3, 0.75, 0.58, 0.3, 0.85, 0.585, M.paint('#D8DADC'));
  k.at(0, 0.4, 0.58, 0, () => {
    k.cyl(0, 0, 0, 0.2, 0.2, 0.02, M.metal('#9EA3A8'), 18);
    k.cyl(0, 0.02, 0, 0.16, 0.16, 0.01, M.blackGlass, 18);
  }, Math.PI / 2);
  k.footprint(-0.3, 0, 0.3, 0.58);
}

export function utilityCounter(k: Ctx, w: number) {
  k.box(-w / 2, 0.12, 0, w / 2, 0.86, 0.55, M.lacquer('#D9D3C8'));
  k.box(-w / 2, 0.86, 0, w / 2, 0.9, 0.58, M.granite);
  k.box(-0.25, 0.88, 0.12, 0.25, 0.905, 0.48, M.steel);
  k.cyl(0, 0.9, 0.06, 0.018, 0.02, 0.28, M.steel, 8);
  for (const y of [1.5, 1.85]) k.box(-w / 2, y, 0, w / 2, y + 0.025, 0.3, M.lacquer('#E6E0D6'));
  k.footprint(-w / 2, 0, w / 2, 0.58);
}

export function storeRack(k: Ctx, w: number, h: number, d = 0.4) {
  for (const s of [-1, 1]) k.box(s * w / 2 - 0.02, 0, 0, s * w / 2 + 0.02, h, d, M.metal('#8A8D90'));
  for (let y = 0.15; y < h; y += 0.42) {
    k.box(-w / 2, y, 0, w / 2, y + 0.02, d, M.metal('#A9ACAF'));
    for (let x = -w / 2 + 0.06; x < w / 2 - 0.25; x += 0.32) k.box(x, y + 0.02, 0.05, x + 0.26, y + 0.2 + ((x * 10) % 2 > 1 ? 0.05 : 0), d - 0.06, M.lacquer(((x * 7) % 2 > 1 ? '#C9B79B' : '#DCD3C6')));
  }
  k.footprint(-w / 2, 0, w / 2, d);
}

// ============================================================================ helpers
export function shadeHex(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c * k)));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}
