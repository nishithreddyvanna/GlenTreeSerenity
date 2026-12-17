import * as THREE from 'three';
import { mulberry32 } from '../../../lib/geo';

/**
 * Procedural texture atlas for villa INTERIORS (4×4 tiles, 512 px each), separate from the
 * exterior atlas (arch/atlas.ts) so the exterior material and its look stay untouched. Every
 * interior surface samples one tile through the `aTile` attribute: the whole interior is one
 * material and one draw call.
 *
 * Finishes follow a contemporary Indian residential palette: ivory Italian marble and vitrified
 * tiles, light oak and walnut, teak veneer, matte off-white paint, linen, honed travertine,
 * black granite countertops, matte lacquer shutters, dhurrie rugs, brushed brass / steel.
 */
export const IT = {
  MARBLE: 0,
  VITRIFIED: 1,
  OAK: 2,
  WALNUT: 3,
  TEAK: 4,
  PAINT: 5,
  FABRIC: 6,
  WALL_TILE: 7,
  STONE: 8,
  GRANITE: 9,
  LACQUER: 10,
  RUG: 11,
  METAL: 12,
  CERAMIC: 13,
  MIRROR: 14,
  FOLIAGE: 15,
} as const;

/** Per tile: metres per repeat (u, v), roughness, metalness. */
export const INTERIOR_TILE_PARAMS: [number, number, number, number][] = [
  [2.4, 2.4, 0.16, 0.0], // ivory marble (1.2 m slabs)
  [1.6, 1.6, 0.32, 0.0], // vitrified 800×800
  [1.6, 1.52, 0.48, 0.0], // light oak planks
  [1.2, 2.4, 0.5, 0.0], // walnut veneer, vertical grain
  [1.6, 0.8, 0.46, 0.0], // teak veneer, horizontal grain
  [2.0, 2.0, 0.92, 0.0], // matte paint (vertex tinted)
  [0.3, 0.3, 0.96, 0.0], // linen weave (vertex tinted)
  [1.2, 1.2, 0.22, 0.0], // bathroom wall tile 300×600
  [1.2, 2.4, 0.58, 0.0], // honed travertine slabs
  [0.9, 0.9, 0.2, 0.0], // black granite
  [1.0, 1.0, 0.38, 0.0], // matte lacquer (vertex tinted)
  [0.8, 0.8, 1.0, 0.0], // dhurrie field (vertex tinted)
  [1.0, 1.0, 0.32, 1.0], // brushed metal (vertex tinted: brass / steel / black)
  [1.0, 1.0, 0.1, 0.0], // glazed ceramic / sanitaryware
  [1.0, 1.0, 0.04, 1.0], // mirror / black glass (vertex tinted)
  [0.6, 0.6, 0.82, 0.0], // foliage
];

const TILE = 512;
const GRID = 4;

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(hex: string, k: number, a = 1): string {
  const [r, g, b] = rgb(hex);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c * k)));
  return `rgba(${f(r)},${f(g)},${f(b)},${a})`;
}

type Painter = (ctx: CanvasRenderingContext2D, rnd: () => number) => void;

/** soft meandering vein (marble / stone) */
function vein(ctx: CanvasRenderingContext2D, rnd: () => number, x: number, y: number, len: number, ang: number, color: string, width: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  let a = ang;
  for (let s = 0; s < len; s += 8) {
    a += (rnd() - 0.5) * 0.5;
    x += Math.cos(a) * 8;
    y += Math.sin(a) * 8;
    ctx.lineTo(x, y);
  }
  ctx.stroke();
}

/** wood grain stripes along one axis; `vertical` = grain runs along the tile's v (height) */
function grain(ctx: CanvasRenderingContext2D, rnd: () => number, base: string, dark: string, planks: number, vertical: boolean, joints: boolean) {
  const pw = TILE / planks;
  for (let p = 0; p < planks; p++) {
    ctx.fillStyle = shade(base, 0.9 + rnd() * 0.18);
    if (vertical) ctx.fillRect(p * pw, 0, pw, TILE);
    else ctx.fillRect(0, p * pw, TILE, pw);
    const n = 26;
    for (let i = 0; i < n; i++) {
      ctx.strokeStyle = shade(dark, 0.8 + rnd() * 0.4, 0.1 + rnd() * 0.18);
      ctx.lineWidth = 0.6 + rnd() * 1.6;
      const off = p * pw + rnd() * pw;
      const amp = 0.6 + rnd() * 2.4;
      const ph = rnd() * 6;
      const fr = 1 + Math.floor(rnd() * 3);
      ctx.beginPath();
      for (let s = 0; s <= TILE; s += 12) {
        const w = off + Math.sin((s / TILE) * Math.PI * 2 * fr + ph) * amp;
        if (vertical) ctx.lineTo(w, s);
        else ctx.lineTo(s, w);
      }
      ctx.stroke();
    }
    // a cathedral figure now and then
    if (rnd() > 0.45) {
      ctx.strokeStyle = shade(dark, 1, 0.16);
      ctx.lineWidth = 1.2;
      const c = p * pw + pw / 2;
      const at = rnd() * TILE;
      for (let k = 1; k < 5; k++) {
        ctx.beginPath();
        if (vertical) ctx.ellipse(c, at, pw * 0.08 * k, pw * 0.5 * k, 0, 0, Math.PI * 2);
        else ctx.ellipse(at, c, pw * 0.5 * k, pw * 0.08 * k, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (joints) {
      ctx.fillStyle = 'rgba(40,24,12,0.45)';
      if (vertical) ctx.fillRect(p * pw, 0, 1.5, TILE);
      else ctx.fillRect(0, p * pw, TILE, 1.5);
    }
  }
}

const painters: Painter[] = [
  // 0 ivory Italian marble: 2×2 slabs, soft grey / honey veins, hairline joints
  (ctx, rnd) => {
    const s = TILE / 2;
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 2; c++) {
        const g = ctx.createLinearGradient(c * s, r * s, c * s + s, r * s + s);
        g.addColorStop(0, shade('#F1EADF', 0.98 + rnd() * 0.03));
        g.addColorStop(1, shade('#E9E0D2', 0.98 + rnd() * 0.03));
        ctx.fillStyle = g;
        ctx.fillRect(c * s, r * s, s, s);
      }
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, TILE, TILE);
    ctx.clip();
    for (let i = 0; i < 14; i++) vein(ctx, rnd, rnd() * TILE, rnd() * TILE, 200 + rnd() * 400, 0.6 + rnd() * 0.5, `rgba(150,140,128,${0.08 + rnd() * 0.12})`, 0.8 + rnd() * 2.2);
    for (let i = 0; i < 6; i++) vein(ctx, rnd, rnd() * TILE, rnd() * TILE, 120 + rnd() * 200, 0.7 + rnd() * 0.4, `rgba(190,160,110,${0.1 + rnd() * 0.1})`, 0.6 + rnd());
    ctx.restore();
    ctx.fillStyle = 'rgba(160,150,135,0.5)';
    for (let i = 0; i <= 2; i++) {
      ctx.fillRect(i * s - 0.75, 0, 1.5, TILE);
      ctx.fillRect(0, i * s - 0.75, TILE, 1.5);
    }
  },
  // 1 vitrified 800×800: warm beige, faint cloudy print, thin grout
  (ctx, rnd) => {
    const s = TILE / 2;
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 2; c++) {
        ctx.fillStyle = shade('#DCCFBC', 0.97 + rnd() * 0.05);
        ctx.fillRect(c * s, r * s, s, s);
        for (let i = 0; i < 40; i++) {
          ctx.fillStyle = `rgba(${rnd() > 0.5 ? 245 : 185},${rnd() > 0.5 ? 236 : 172},${rnd() > 0.5 ? 220 : 150},0.06)`;
          ctx.beginPath();
          ctx.arc(c * s + rnd() * s, r * s + rnd() * s, 8 + rnd() * 40, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    ctx.fillStyle = 'rgba(150,135,115,0.7)';
    for (let i = 0; i <= 2; i++) {
      ctx.fillRect(i * s - 1, 0, 2, TILE);
      ctx.fillRect(0, i * s - 1, TILE, 2);
    }
  },
  // 2 light oak planks (8 planks across, staggered butt joints)
  (ctx, rnd) => {
    grain(ctx, rnd, '#C9A578', '#7A5532', 8, false, true);
    const ph = TILE / 8;
    ctx.fillStyle = 'rgba(60,38,18,0.5)';
    for (let p = 0; p < 8; p++) {
      const x = ((p * 0.37) % 1) * TILE;
      ctx.fillRect(x, p * ph, 1.5, ph);
    }
  },
  // 3 walnut veneer, vertical grain
  (ctx, rnd) => grain(ctx, rnd, '#6E4A31', '#2E1C10', 4, true, false),
  // 4 teak veneer, horizontal grain
  (ctx, rnd) => grain(ctx, rnd, '#A06A3E', '#4E2C12', 4, false, false),
  // 5 matte paint: near-white with a faint roller stipple (colour comes from the vertex tint)
  (ctx, rnd) => {
    ctx.fillStyle = '#F4F4F4';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = `rgba(${rnd() > 0.5 ? 255 : 205},${rnd() > 0.5 ? 255 : 205},${rnd() > 0.5 ? 255 : 205},0.05)`;
      ctx.beginPath();
      ctx.arc(rnd() * TILE, rnd() * TILE, 6 + rnd() * 26, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  // 6 linen weave
  (ctx, rnd) => {
    ctx.fillStyle = '#ECECEC';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let y = 0; y < TILE; y += 4) {
      ctx.fillStyle = `rgba(150,150,150,${0.08 + rnd() * 0.12})`;
      ctx.fillRect(0, y, TILE, 1.5);
    }
    for (let x = 0; x < TILE; x += 4) {
      ctx.fillStyle = `rgba(150,150,150,${0.06 + rnd() * 0.1})`;
      ctx.fillRect(x, 0, 1.5, TILE);
    }
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = `rgba(120,120,120,${0.05 + rnd() * 0.08})`;
      ctx.fillRect(rnd() * TILE, rnd() * TILE, 20 + rnd() * 60, 1.2);
    }
  },
  // 7 bathroom wall tile 300×600 (portrait), pale stone print
  (ctx, rnd) => {
    const w = TILE / 4;
    const h = TILE / 2;
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = shade('#E8E1D6', 0.97 + rnd() * 0.05);
        ctx.fillRect(c * w, r * h, w, h);
      }
    ctx.save();
    for (let i = 0; i < 8; i++) vein(ctx, rnd, rnd() * TILE, rnd() * TILE, 80 + rnd() * 160, 1.2 + rnd() * 0.6, `rgba(160,150,138,${0.08 + rnd() * 0.1})`, 0.7 + rnd());
    ctx.restore();
    ctx.fillStyle = 'rgba(175,165,150,0.85)';
    for (let c = 0; c <= 4; c++) ctx.fillRect(c * w - 1, 0, 2, TILE);
    for (let r = 0; r <= 2; r++) ctx.fillRect(0, r * h - 1, TILE, 2);
  },
  // 8 honed travertine: horizontal bands, pores, slab joints
  (ctx, rnd) => {
    ctx.fillStyle = '#D2BE9F';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let y = 0; y < TILE; y += 3) {
      ctx.fillStyle = shade('#C2AB88', 0.92 + rnd() * 0.16, 0.25 + rnd() * 0.3);
      ctx.fillRect(0, y, TILE, 1 + rnd() * 3);
    }
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = `rgba(120,98,70,${0.2 + rnd() * 0.3})`;
      ctx.fillRect(rnd() * TILE, rnd() * TILE, 2 + rnd() * 10, 1 + rnd() * 1.5);
    }
    ctx.fillStyle = 'rgba(110,92,66,0.6)';
    ctx.fillRect(0, 0, TILE, 1.5);
    ctx.fillRect(0, TILE / 2, TILE, 1.5);
    ctx.fillRect(0, 0, 1.5, TILE);
  },
  // 9 black granite with mica speckle
  (ctx, rnd) => {
    ctx.fillStyle = '#17171A';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 2600; i++) {
      const k = rnd();
      ctx.fillStyle = k > 0.93 ? `rgba(210,200,180,${0.4 + rnd() * 0.4})` : k > 0.6 ? `rgba(60,60,66,${0.4 + rnd() * 0.4})` : `rgba(5,5,6,0.5)`;
      ctx.fillRect(rnd() * TILE, rnd() * TILE, 1 + rnd() * 3, 1 + rnd() * 3);
    }
  },
  // 10 matte lacquer
  (ctx, rnd) => {
    ctx.fillStyle = '#F2F2F2';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `rgba(${rnd() > 0.5 ? 255 : 220},${rnd() > 0.5 ? 255 : 220},${rnd() > 0.5 ? 255 : 220},0.04)`;
      ctx.fillRect(0, rnd() * TILE, TILE, 4 + rnd() * 20);
    }
  },
  // 11 dhurrie field: woven stripes with a small diamond motif
  (ctx, rnd) => {
    ctx.fillStyle = '#EFEFEF';
    ctx.fillRect(0, 0, TILE, TILE);
    const band = TILE / 8;
    for (let b = 0; b < 8; b++) {
      ctx.fillStyle = b % 2 ? 'rgba(120,120,120,0.16)' : 'rgba(255,255,255,0.1)';
      ctx.fillRect(0, b * band, TILE, band);
      if (b % 2 === 0) {
        ctx.fillStyle = 'rgba(70,70,70,0.22)';
        for (let x = 0; x < TILE; x += band) {
          ctx.beginPath();
          const cx = x + band / 2;
          const cy = b * band + band / 2;
          ctx.moveTo(cx, cy - band * 0.32);
          ctx.lineTo(cx + band * 0.32, cy);
          ctx.lineTo(cx, cy + band * 0.32);
          ctx.lineTo(cx - band * 0.32, cy);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    for (let y = 0; y < TILE; y += 3) {
      ctx.fillStyle = `rgba(90,90,90,${0.04 + rnd() * 0.06})`;
      ctx.fillRect(0, y, TILE, 1);
    }
  },
  // 12 brushed metal
  (ctx, rnd) => {
    ctx.fillStyle = '#E2E2E2';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 600; i++) {
      ctx.fillStyle = `rgba(${rnd() > 0.5 ? 255 : 150},${rnd() > 0.5 ? 255 : 150},${rnd() > 0.5 ? 255 : 150},0.07)`;
      ctx.fillRect(0, rnd() * TILE, TILE, 1);
    }
  },
  // 13 glazed ceramic
  (ctx) => {
    ctx.fillStyle = '#F7F7F5';
    ctx.fillRect(0, 0, TILE, TILE);
  },
  // 14 mirror / glass
  (ctx) => {
    ctx.fillStyle = '#E8ECEE';
    ctx.fillRect(0, 0, TILE, TILE);
  },
  // 15 foliage
  (ctx, rnd) => {
    ctx.fillStyle = '#2E5222';
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 900; i++) {
      const k = rnd();
      ctx.fillStyle = `rgba(${45 + k * 70},${95 + k * 85},${30 + k * 30},0.6)`;
      ctx.beginPath();
      ctx.ellipse(rnd() * TILE, rnd() * TILE, 4 + rnd() * 10, 2 + rnd() * 4, rnd() * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  },
];

function addGrain(ctx: CanvasRenderingContext2D, size: number, rnd: () => number) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  const TABLE = 65536;
  const noise = new Float32Array(TABLE);
  for (let i = 0; i < TABLE; i++) noise[i] = (rnd() - 0.5) * 7;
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

/** Shared interior atlas (ref-counted; pair with releaseInteriorAtlas). */
export function acquireInteriorAtlas(): THREE.CanvasTexture {
  if (atlasRef) {
    atlasRef.users += 1;
    return atlasRef.texture;
  }
  const size = TILE * GRID;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const rnd = mulberry32(2718);
  painters.forEach((paint, i) => {
    ctx.save();
    ctx.translate((i % GRID) * TILE, Math.floor(i / GRID) * TILE);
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

export function releaseInteriorAtlas() {
  if (!atlasRef) return;
  atlasRef.users -= 1;
  if (atlasRef.users <= 0) {
    atlasRef.texture.dispose();
    atlasRef = null;
  }
}

export const INTERIOR_ATLAS_GRID = GRID;
