import * as THREE from 'three';
import { mulberry32 } from '../../lib/geo';

/**
 * Procedural architectural texture atlas (4×4 tiles, 512 px each). Every opaque architectural
 * surface in the scene samples one tile via the `aTile` vertex attribute, so villas, clubhouses,
 * walls and park furniture all share ONE material.
 */
export const T = {
  STONE_BEIGE: 0,
  CHARCOAL: 1,
  STUCCO: 2,
  TEAK: 3,
  LOUVER: 4,
  PAVER: 5,
  LAWN: 6,
  HEDGE: 7,
  CONCRETE: 8,
  BASALT: 9,
  STONE_GREY: 10,
  CHECKER: 11,
  PEBBLE: 12,
  PLAIN: 13,
  DECK: 14,
  GOLD: 15,
} as const;

/** Per tile: meters per repeat (u, v), roughness, metalness. */
export const TILE_PARAMS: [number, number, number, number][] = [
  [2.4, 1.8, 0.86, 0.0], // stone beige ashlar
  [2.4, 1.2, 0.78, 0.0], // charcoal textured stone
  [3.0, 3.0, 0.88, 0.0], // white stucco
  [2.4, 1.2, 0.52, 0.0], // teak
  [1.2, 1.0, 0.45, 0.35], // fluted louvers
  [1.6, 1.6, 0.86, 0.0], // pavers
  [5.0, 5.0, 0.96, 0.0], // lawn
  [1.6, 1.6, 0.95, 0.0], // hedge
  [4.0, 4.0, 0.9, 0.0], // concrete
  [2.2, 2.2, 0.62, 0.0], // basalt
  [2.0, 2.0, 0.8, 0.0], // grey stone
  [3.2, 3.2, 0.78, 0.0], // checker stone
  [1.0, 1.0, 0.85, 0.0], // pebbles
  [1.0, 1.0, 0.55, 0.0], // plain (vertex tinted)
  [2.0, 1.0, 0.68, 0.0], // timber deck
  [1.0, 1.0, 0.32, 1.0], // brushed gold
];

const TILE = 512;
const GRID = 4;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(hex: string, k: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c * k)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

type Painter = (ctx: CanvasRenderingContext2D, rnd: () => number) => void;

/** Draws a rect with horizontal wrap-around so tiles repeat seamlessly. */
function wrapRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillRect(x, y, w, h);
  if (x + w > TILE) ctx.fillRect(x - TILE, y, w, h);
  if (x < 0) ctx.fillRect(x + TILE, y, w, h);
}

const painters: Painter[] = [
  // 0 beige ashlar stone: 4 courses of random-length blocks
  (ctx, rnd) => {
    ctx.fillStyle = '#A38D69';
    ctx.fillRect(0, 0, TILE, TILE);
    const courses = 4;
    const ch = TILE / courses;
    for (let r = 0; r < courses; r++) {
      let x = rnd() * 120;
      const start = x;
      while (x < start + TILE) {
        const w = 150 + rnd() * 170;
        const k = 0.9 + rnd() * 0.16;
        ctx.fillStyle = shade('#CDB892', k);
        wrapRect(ctx, x + 3, r * ch + 3, Math.min(w, start + TILE - x) - 6, ch - 6);
        x += w;
      }
    }
  },
  // 1 charcoal horizontal textured stone
  (ctx, rnd) => {
    ctx.fillStyle = '#2B2C30';
    ctx.fillRect(0, 0, TILE, TILE);
    const rows = 8;
    const rh = TILE / rows;
    for (let r = 0; r < rows; r++) {
      let x = rnd() * 200;
      const start = x;
      while (x < start + TILE) {
        const w = 180 + rnd() * 240;
        ctx.fillStyle = shade('#45474C', 0.82 + rnd() * 0.3);
        wrapRect(ctx, x + 2, r * rh + 2, Math.min(w, start + TILE - x) - 4, rh - 4);
        x += w;
      }
      for (let i = 0; i < 14; i++) {
        ctx.fillStyle = `rgba(20,20,24,${0.15 + rnd() * 0.2})`;
        wrapRect(ctx, rnd() * TILE, r * rh + 4 + rnd() * (rh - 10), 40 + rnd() * 160, 1 + rnd() * 2);
      }
    }
  },
  // 2 white stucco (fine trowel mottling)
  (ctx, rnd) => {
    ctx.fillStyle = '#DEDAD2';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 220; i++) {
      ctx.fillStyle = `rgba(${rnd() > 0.5 ? 255 : 170},${rnd() > 0.5 ? 250 : 165},${rnd() > 0.5 ? 240 : 160},0.05)`;
      ctx.beginPath();
      ctx.arc(rnd() * TILE, rnd() * TILE, 10 + rnd() * 40, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  // 3 teak wood: horizontal planks with grain
  (ctx, rnd) => {
    const planks = 8;
    const ph = TILE / planks;
    for (let p = 0; p < planks; p++) {
      ctx.fillStyle = shade('#8B5A33', 0.85 + rnd() * 0.25);
      ctx.fillRect(0, p * ph, TILE, ph);
      for (let i = 0; i < 18; i++) {
        ctx.strokeStyle = `rgba(${60 + rnd() * 30},${30 + rnd() * 20},10,${0.18 + rnd() * 0.22})`;
        ctx.lineWidth = 1 + rnd() * 1.5;
        const y = p * ph + rnd() * ph;
        const amp = 1 + rnd() * 3;
        const ph0 = rnd() * 6;
        ctx.beginPath();
        for (let x = 0; x <= TILE; x += 16) ctx.lineTo(x, y + Math.sin((x / TILE) * Math.PI * 2 * 2 + ph0) * amp);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(40,20,8,0.7)';
      ctx.fillRect(0, p * ph, TILE, 2);
    }
  },
  // 4 fluted louvers (vertical)
  (ctx) => {
    const flutes = 8;
    const fw = TILE / flutes;
    for (let f = 0; f < flutes; f++) {
      const g = ctx.createLinearGradient(f * fw, 0, (f + 1) * fw, 0);
      g.addColorStop(0, '#1C1D20');
      g.addColorStop(0.35, '#55585E');
      g.addColorStop(0.6, '#3B3D42');
      g.addColorStop(1, '#17181B');
      ctx.fillStyle = g;
      ctx.fillRect(f * fw, 0, fw, TILE);
    }
  },
  // 5 pavers
  (ctx, rnd) => {
    ctx.fillStyle = '#7E776C';
    ctx.fillRect(0, 0, TILE, TILE);
    const n = 4;
    const s = TILE / n;
    for (let r = 0; r < n * 2; r++) {
      for (let c = 0; c < n; c++) {
        const off = r % 2 ? s / 2 : 0;
        ctx.fillStyle = shade('#BDB4A4', 0.86 + rnd() * 0.2);
        wrapRect(ctx, c * s + off + 3, (r * s) / 2 + 3, s - 6, s / 2 - 6);
      }
    }
  },
  // 6 lawn
  (ctx, rnd) => {
    ctx.fillStyle = '#557F35';
    ctx.fillRect(0, 0, TILE, TILE);
    ctx.fillStyle = 'rgba(120,160,70,0.12)';
    ctx.fillRect(0, 0, TILE / 2, TILE);
    for (let i = 0; i < 1100; i++) {
      ctx.fillStyle = `rgba(${40 + rnd() * 60},${80 + rnd() * 70},${20 + rnd() * 30},0.35)`;
      ctx.fillRect(rnd() * TILE, rnd() * TILE, 1 + rnd() * 2, 3 + rnd() * 5);
    }
  },
  // 7 hedge foliage
  (ctx, rnd) => {
    ctx.fillStyle = '#3E6A2C';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 1400; i++) {
      const k = rnd();
      ctx.fillStyle = `rgba(${55 + k * 80},${100 + k * 80},${30 + k * 35},0.55)`;
      ctx.beginPath();
      const x = rnd() * TILE;
      const y = rnd() * TILE;
      ctx.ellipse(x, y, 3 + rnd() * 6, 2 + rnd() * 4, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  // 8 concrete
  (ctx, rnd) => {
    ctx.fillStyle = '#C4C2BC';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = `rgba(${120 + rnd() * 60},${120 + rnd() * 60},${115 + rnd() * 60},0.12)`;
      ctx.beginPath();
      ctx.arc(rnd() * TILE, rnd() * TILE, 2 + rnd() * 18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(80,80,80,0.35)';
    ctx.fillRect(0, 0, TILE, 2);
    ctx.fillRect(0, 0, 2, TILE);
  },
  // 9 basalt (dark chiselled)
  (ctx, rnd) => {
    ctx.fillStyle = '#26252A';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 900; i++) {
      const k = rnd();
      ctx.fillStyle = k > 0.5 ? `rgba(70,68,72,${0.25 + rnd() * 0.3})` : `rgba(10,10,12,${0.3 + rnd() * 0.3})`;
      wrapRect(ctx, rnd() * TILE, rnd() * TILE, 10 + rnd() * 70, 2 + rnd() * 4);
    }
  },
  // 10 grey stone
  (ctx, rnd) => {
    ctx.fillStyle = '#8D8A85';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = `rgba(${90 + rnd() * 80},${90 + rnd() * 75},${85 + rnd() * 70},0.22)`;
      wrapRect(ctx, rnd() * TILE, rnd() * TILE, 2 + rnd() * 4, 20 + rnd() * 90);
    }
  },
  // 11 checker stone (beige / grey squares)
  (ctx, rnd) => {
    const s = TILE / 2;
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 2; c++) {
        ctx.fillStyle = (r + c) % 2 ? shade('#9E9A94', 0.95 + rnd() * 0.08) : shade('#DACBB0', 0.95 + rnd() * 0.08);
        ctx.fillRect(c * s, r * s, s, s);
      }
    ctx.fillStyle = 'rgba(60,55,50,0.6)';
    for (let i = 0; i <= 2; i++) {
      ctx.fillRect(i * s - 2, 0, 4, TILE);
      ctx.fillRect(0, i * s - 2, TILE, 4);
    }
  },
  // 12 river pebbles
  (ctx, rnd) => {
    ctx.fillStyle = '#3A3936';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 520; i++) {
      const k = 0.55 + rnd() * 0.6;
      const tint = rnd() > 0.7 ? '#B7A48A' : '#9C9C98';
      ctx.fillStyle = shade(tint, k);
      ctx.beginPath();
      const x = rnd() * TILE;
      const y = rnd() * TILE;
      ctx.ellipse(x, y, 7 + rnd() * 12, 5 + rnd() * 8, rnd() * 3.14, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  // 13 plain white
  (ctx) => {
    ctx.fillStyle = '#E6E6E6';
    ctx.fillRect(0, 0, TILE, TILE);
  },
  // 14 timber deck
  (ctx, rnd) => {
    const planks = 8;
    const ph = TILE / planks;
    for (let p = 0; p < planks; p++) {
      ctx.fillStyle = shade('#9C6B43', 0.85 + rnd() * 0.25);
      ctx.fillRect(0, p * ph, TILE, ph);
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = `rgba(70,40,20,${0.15 + rnd() * 0.2})`;
        ctx.fillRect(0, p * ph + rnd() * ph, TILE, 1);
      }
      ctx.fillStyle = 'rgba(30,18,8,0.8)';
      ctx.fillRect(0, p * ph, TILE, 3);
    }
  },
  // 15 brushed gold
  (ctx, rnd) => {
    ctx.fillStyle = '#C9A86A';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(${rnd() > 0.5 ? 255 : 120},${rnd() > 0.5 ? 230 : 90},${rnd() > 0.5 ? 170 : 50},0.08)`;
      ctx.fillRect(0, rnd() * TILE, TILE, 1);
    }
  },
];

/** Adds fine per-pixel grain to the whole atlas (tileable by construction). */
function addGrain(ctx: CanvasRenderingContext2D, size: number, rnd: () => number) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  // 64k-entry noise table walked with a per-row stride: no RNG call per pixel
  const TABLE = 65536;
  const noise = new Float32Array(TABLE);
  for (let i = 0; i < TABLE; i++) noise[i] = (rnd() - 0.5) * 18;
  for (let y = 0; y < size; y++) {
    let j = (y * 7919) & (TABLE - 1);
    const row = y * size * 4;
    for (let x = 0; x < size; x++) {
      const n = noise[j];
      j = (j + 1) & (TABLE - 1);
      const i = row + x * 4;
      d[i] += n;
      d[i + 1] += n;
      d[i + 2] += n;
    }
  }
  ctx.putImageData(img, 0, 0);
}

let atlasRef: { texture: THREE.CanvasTexture; users: number } | null = null;

/** Shared atlas texture (ref-counted; call releaseArchAtlas when done). */
export function acquireArchAtlas(): THREE.CanvasTexture {
  if (atlasRef) {
    atlasRef.users += 1;
    return atlasRef.texture;
  }
  const size = TILE * GRID;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const rnd = mulberry32(1337);
  painters.forEach((paint, i) => {
    const col = i % GRID;
    const row = Math.floor(i / GRID);
    ctx.save();
    ctx.translate(col * TILE, row * TILE);
    ctx.beginPath();
    ctx.rect(0, 0, TILE, TILE);
    ctx.clip();
    paint(ctx, rnd);
    ctx.restore();
  });
  addGrain(ctx, size, rnd);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.flipY = false;
  texture.needsUpdate = true;
  atlasRef = { texture, users: 1 };
  return texture;
}

export function releaseArchAtlas() {
  if (!atlasRef) return;
  atlasRef.users -= 1;
  if (atlasRef.users <= 0) {
    atlasRef.texture.dispose();
    atlasRef = null;
  }
}

export const ATLAS_GRID = GRID;
