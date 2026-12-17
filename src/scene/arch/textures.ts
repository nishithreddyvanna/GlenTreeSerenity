import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { mulberry32 } from '../../lib/geo';
import { BASIS_PATH, findTexture } from '../../lib/assets';

/** Procedural canvas textures (no external files). Callers own and dispose the returned textures. */

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function finish(c: HTMLCanvasElement, opts: { srgb?: boolean; repeat?: boolean; aniso?: number } = {}): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat !== false) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  t.anisotropy = opts.aniso ?? 8;
  t.needsUpdate = true;
  return t;
}

function grain(ctx: CanvasRenderingContext2D, w: number, h: number, amt: number, rnd: () => number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amt;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

type RGB = [number, number, number];

/** Fast pixel-level speckles (wrapping), much cheaper than thousands of fillRect calls. */
function speckle(
  ctx: CanvasRenderingContext2D,
  S: number,
  n: number,
  rnd: () => number,
  pick: () => RGB,
  alpha: number,
  w: [number, number],
  h: [number, number],
) {
  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < n; i++) {
    const [r, g, b] = pick();
    const x0 = (rnd() * S) | 0;
    const y0 = (rnd() * S) | 0;
    const ww = w[0] + ((rnd() * (w[1] - w[0] + 1)) | 0);
    const hh = h[0] + ((rnd() * (h[1] - h[0] + 1)) | 0);
    for (let yy = 0; yy < hh; yy++) {
      const y = (y0 + yy) % S;
      for (let xx = 0; xx < ww; xx++) {
        const k = (y * S + ((x0 + xx) % S)) * 4;
        d[k] += (r - d[k]) * alpha;
        d[k + 1] += (g - d[k + 1]) * alpha;
        d[k + 2] += (b - d[k + 2]) * alpha;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Asphalt colour + matching roughness map. */
export function makeAsphaltTextures(): { map: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  const S = 512;
  const rnd = mulberry32(7);
  const [c, ctx] = canvas(S, S);
  ctx.fillStyle = '#45474B';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(${rnd() > 0.5 ? 30 : 80},${rnd() > 0.5 ? 32 : 82},${rnd() > 0.5 ? 36 : 86},0.08)`;
    ctx.beginPath();
    ctx.arc(rnd() * S, rnd() * S, 20 + rnd() * 70, 0, Math.PI * 2);
    ctx.fill();
  }
  speckle(ctx, S, 9000, rnd, () => {
    const v = rnd() > 0.55 ? 130 + rnd() * 70 : 20 + rnd() * 30;
    return [v, v, v + 4];
  }, 0.55, [1, 2], [1, 2]);
  grain(ctx, S, S, 14, rnd);
  const map = finish(c);

  const [c2, ctx2] = canvas(S, S);
  ctx2.fillStyle = 'rgb(225,225,225)';
  ctx2.fillRect(0, 0, S, S);
  speckle(ctx2, S, 5000, rnd, () => {
    const v = 150 + rnd() * 90;
    return [v, v, v];
  }, 1, [1, 2], [1, 2]);
  const roughness = finish(c2, { srgb: false });
  return { map, roughness };
}

/** Context terrain: Deccan scrub — patchy green/olive grass with dry earth and rock. */
export function makeGroundTexture(): THREE.CanvasTexture {
  const S = 1024;
  const rnd = mulberry32(21);
  const [c, ctx] = canvas(S, S);
  ctx.fillStyle = '#6E7A45';
  ctx.fillRect(0, 0, S, S);
  const blot = (x: number, y: number, r: number, style: string) => {
    ctx.fillStyle = style;
    for (const dx of [-S, 0, S])
      for (const dy of [-S, 0, S]) {
        ctx.beginPath();
        ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2);
        ctx.fill();
      }
  };
  for (let i = 0; i < 320; i++) {
    const k = rnd();
    const style =
      k > 0.72
        ? `rgba(${140 + rnd() * 25},${112 + rnd() * 20},${78 + rnd() * 18},0.22)` // dry earth
        : k > 0.3
          ? `rgba(${70 + rnd() * 30},${100 + rnd() * 35},${45 + rnd() * 20},0.2)` // green grass
          : `rgba(${120 + rnd() * 30},${120 + rnd() * 25},${70 + rnd() * 20},0.18)`; // straw
    blot(rnd() * S, rnd() * S, 25 + rnd() * 120, style);
  }
  speckle(ctx, S, 26000, rnd, () => [60 + rnd() * 80, 80 + rnd() * 70, 35 + rnd() * 35], 0.35, [1, 1], [2, 4]);
  grain(ctx, S, S, 16, rnd);
  return finish(c);
}

/** Manicured community lawn with faint mowing stripes. */
export function makeLawnTexture(): THREE.CanvasTexture {
  const S = 512;
  const rnd = mulberry32(33);
  const [c, ctx] = canvas(S, S);
  ctx.fillStyle = '#5B8A37';
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = 'rgba(150,190,90,0.08)';
  ctx.fillRect(0, 0, S / 2, S);
  speckle(ctx, S, 16000, rnd, () => [40 + rnd() * 70, 90 + rnd() * 80, 20 + rnd() * 30], 0.4, [1, 1], [2, 5]);
  grain(ctx, S, S, 10, rnd);
  return finish(c);
}

/** Tileable water normal map from periodic noise. */
export function makeWaterNormalTexture(): THREE.CanvasTexture {
  const S = 256;
  const rnd = mulberry32(5);
  const NW = 12;
  const fx = new Float32Array(NW);
  const fy = new Float32Array(NW);
  const ph = new Float32Array(NW);
  const amp = new Float32Array(NW);
  for (let i = 0; i < NW; i++) {
    fx[i] = Math.floor(rnd() * 9) - 4;
    fy[i] = Math.floor(rnd() * 9) - 4;
    ph[i] = rnd() * Math.PI * 2;
    amp[i] = (0.4 + rnd()) / (1 + Math.sqrt(fx[i] * fx[i] + fy[i] * fy[i]) * 0.3);
  }
  const h = new Float32Array(S * S);
  const k = (Math.PI * 2) / S;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      let v = 0;
      for (let i = 0; i < NW; i++) v += Math.sin((fx[i] * x + fy[i] * y) * k + ph[i]) * amp[i];
      h[y * S + x] = v;
    }
  const [c, ctx] = canvas(S, S);
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const hx = h[y * S + ((x + 1) % S)] - h[y * S + ((x - 1 + S) % S)];
      const hy = h[((y + 1) % S) * S + x] - h[((y - 1 + S) % S) * S + x];
      const nx = -hx * 0.9;
      const ny = -hy * 0.9;
      const nz = 1;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      const i = (y * S + x) * 4;
      img.data[i] = ((nx / l) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((ny / l) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((nz / l) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return finish(c, { srgb: false, aniso: 4 });
}

/** Sports net mesh (alpha). */
export function makeNetTexture(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = canvas(S, S);
  ctx.clearRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(245,245,245,0.95)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo((i * S) / 4, 0);
    ctx.lineTo((i * S) / 4, S);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, (i * S) / 4);
    ctx.lineTo(S, (i * S) / 4);
    ctx.stroke();
  }
  return finish(c, { aniso: 4 });
}

/** Soft radial light pool for street lamp ground decals (additive). */
export function makeLightPoolTexture(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = canvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,200,130,1)');
  g.addColorStop(0.35, 'rgba(255,170,90,0.45)');
  g.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return finish(c, { repeat: false, aniso: 1 });
}

/** Palm frond leaf card (alpha-tested). Frond runs along +U, leaflets fan out. */
export function makePalmFrondTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 128;
  const rnd = mulberry32(99);
  const [c, ctx] = canvas(W, H);
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = '#6A7A3A';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, H / 2);
  ctx.lineTo(W, H / 2);
  ctx.stroke();
  for (let i = 4; i < W - 6; i += 5) {
    const t = i / W;
    const len = Math.sin(t * Math.PI) * (H * 0.46) * (0.85 + rnd() * 0.15);
    for (const s of [-1, 1]) {
      ctx.strokeStyle = `rgb(${50 + rnd() * 30},${100 + rnd() * 40},${35 + rnd() * 20})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(i, H / 2);
      ctx.quadraticCurveTo(i + len * 0.35, H / 2 + s * len * 0.6, i + len * 0.5, H / 2 + s * len);
      ctx.stroke();
    }
  }
  return finish(c, { repeat: false, aniso: 4 });
}

/** Court surfaces atlas (2×2): badminton | volleyball / basketball half | open-gym rubber. */
export function makeCourtTexture(): THREE.CanvasTexture {
  const S = 1024;
  const Q = S / 2;
  const rnd = mulberry32(12);
  const [c, ctx] = canvas(S, S);
  const line = (x0: number, y0: number, x1: number, y1: number, w = 4) => {
    ctx.strokeStyle = '#F7F7F2';
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  // Badminton 15 × 8 m area → quadrant (0,0). Court 13.4 × 6.1, centred.
  {
    const sx = Q / 15;
    const sy = Q / 8;
    ctx.fillStyle = '#2F7D5B';
    ctx.fillRect(0, 0, Q, Q);
    ctx.fillStyle = '#3B9A70';
    const cx0 = (15 - 13.4) / 2;
    const cy0 = (8 - 6.1) / 2;
    ctx.fillRect(cx0 * sx, cy0 * sy, 13.4 * sx, 6.1 * sy);
    const X = (m: number) => (cx0 + m) * sx;
    const Y = (m: number) => (cy0 + m) * sy;
    line(X(0), Y(0), X(13.4), Y(0));
    line(X(0), Y(6.1), X(13.4), Y(6.1));
    line(X(0), Y(0), X(0), Y(6.1));
    line(X(13.4), Y(0), X(13.4), Y(6.1));
    line(X(0), Y(0.46), X(13.4), Y(0.46));
    line(X(0), Y(5.64), X(13.4), Y(5.64));
    line(X(6.7 - 1.98), Y(0), X(6.7 - 1.98), Y(6.1));
    line(X(6.7 + 1.98), Y(0), X(6.7 + 1.98), Y(6.1));
    line(X(0.76), Y(0), X(0.76), Y(6.1));
    line(X(12.64), Y(0), X(12.64), Y(6.1));
    line(X(0), Y(3.05), X(6.7 - 1.98), Y(3.05));
    line(X(6.7 + 1.98), Y(3.05), X(13.4), Y(3.05));
    line(X(6.7), Y(0), X(6.7), Y(6.1), 6);
  }
  // Volleyball 20 × 11 → quadrant (1,0). Court 18 × 9.
  {
    const ox = Q;
    const sx = Q / 20;
    const sy = Q / 11;
    ctx.fillStyle = '#2C5D8F';
    ctx.fillRect(ox, 0, Q, Q);
    ctx.fillStyle = '#D9783E';
    ctx.fillRect(ox + 1 * sx, 1 * sy, 18 * sx, 9 * sy);
    const X = (m: number) => ox + (1 + m) * sx;
    const Y = (m: number) => (1 + m) * sy;
    line(X(0), Y(0), X(18), Y(0), 6);
    line(X(0), Y(9), X(18), Y(9), 6);
    line(X(0), Y(0), X(0), Y(9), 6);
    line(X(18), Y(0), X(18), Y(9), 6);
    line(X(9), Y(0), X(9), Y(9), 6);
    line(X(6), Y(0), X(6), Y(9), 4);
    line(X(12), Y(0), X(12), Y(9), 4);
  }
  // Basketball half court 12 × 11 → quadrant (0,1)
  {
    const oy = Q;
    const sx = Q / 12;
    const sy = Q / 11;
    ctx.fillStyle = '#7A2E6A';
    ctx.fillRect(0, oy, Q, Q);
    ctx.fillStyle = '#B23A7A';
    ctx.fillRect(0.5 * sx, oy + 0.5 * sy, 11 * sx, 10 * sy);
    const X = (m: number) => (0.5 + m) * sx;
    const Y = (m: number) => oy + (0.5 + m) * sy;
    ctx.fillStyle = '#1F6E8C';
    ctx.fillRect(X(5.5 - 2.45), Y(0), 4.9 * sx, 5.8 * sy);
    ctx.strokeStyle = '#F7F7F2';
    ctx.lineWidth = 5;
    ctx.strokeRect(X(0), Y(0), 11 * sx, 10 * sy);
    ctx.strokeRect(X(5.5 - 2.45), Y(0), 4.9 * sx, 5.8 * sy);
    ctx.beginPath();
    ctx.ellipse(X(5.5), Y(5.8), 1.8 * sx, 1.8 * sy, 0, 0, Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(X(5.5), Y(1.575), 6.75 * sx, 6.75 * sy, 0, 0.12, Math.PI - 0.12);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(X(5.5), Y(10), 1.8 * sx, 1.8 * sy, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  // Open gym rubber floor → quadrant (1,1)
  {
    ctx.fillStyle = '#B5553C';
    ctx.fillRect(Q, Q, Q, Q);
    for (let i = 0; i < 700; i++) {
      const k = rnd();
      ctx.fillStyle = k > 0.8 ? 'rgba(240,200,120,0.5)' : k > 0.6 ? 'rgba(40,40,40,0.35)' : 'rgba(200,90,60,0.4)';
      ctx.fillRect(Q + rnd() * Q, Q + rnd() * Q, 2, 2);
    }
    ctx.strokeStyle = 'rgba(255,235,200,0.6)';
    ctx.lineWidth = 6;
    ctx.strokeRect(Q + 12, Q + 12, Q - 24, Q - 24);
  }
  grain(ctx, S, S, 8, rnd);
  return finish(c, { repeat: false });
}

/** Rows of the illuminated signage atlas (UV v ranges). */
export const SIGN_ROWS = {
  featureWall: 0,
  clubSerene: 1,
  verandaPavilion: 2,
  arch: 3,
} as const;

function drawTreeIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, 0);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = color;
  const bands = 6;
  for (let i = 0; i < bands; i++) {
    const y = cy - r + (i * r) / bands;
    ctx.fillRect(cx - r, y, r * 2, (r / bands) * 0.62);
  }
  ctx.restore();
  ctx.fillStyle = color;
  ctx.fillRect(cx - r * 0.07, cy - r * 0.1, r * 0.14, r * 0.75);
}

/**
 * Signage atlas (2048 × 1024, 4 rows of 256 px). Transparent background; glyphs are drawn
 * bright so an emissive multiplier > 1 makes them bloom at dusk.
 */
export function makeSignageTexture(): { texture: THREE.CanvasTexture; redraw: () => void } {
  const W = 2048;
  const H = 1024;
  const RH = H / 4;
  const [c, ctx] = canvas(W, H);
  const draw = () => {
    ctx.clearRect(0, 0, W, H);
    const sans = '"Inter Variable", "Inter", "Segoe UI", Arial, sans-serif';
    // Row 0: feature wall — "GLENTREE" + tree icon / "SERENITY"
    {
      const y0 = 0;
      ctx.save();
      ctx.shadowColor = 'rgba(255,190,90,0.95)';
      ctx.shadowBlur = 26;
      ctx.fillStyle = '#FFD28A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `600 56px ${sans}`;
      if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '10px';
      ctx.fillText('GLENTREE', W / 2 - 60, y0 + 92);
      ctx.font = `300 132px ${sans}`;
      if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '14px';
      ctx.fillText('SERENITY', W / 2, y0 + 226);
      drawTreeIcon(ctx, W / 2 + 230, y0 + 96, 46, '#FFD28A');
      ctx.restore();
    }
    // Row 1: CLUB SERENE — navy letters with warm halo
    {
      const y0 = RH;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = `700 150px ${sans}`;
      if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '6px';
      ctx.shadowColor = 'rgba(255,200,120,1)';
      ctx.shadowBlur = 34;
      ctx.fillStyle = '#1C3A7A';
      ctx.fillText('CLUB SERENE', W / 2, y0 + 190);
      ctx.shadowBlur = 0;
      ctx.fillText('CLUB SERENE', W / 2, y0 + 190);
      ctx.restore();
    }
    // Row 2: VERANDA PAVILION — ivory
    {
      const y0 = RH * 2;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = `600 118px "Cormorant Garamond", Georgia, serif`;
      if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '8px';
      ctx.shadowColor = 'rgba(255,214,150,1)';
      ctx.shadowBlur = 22;
      ctx.fillStyle = '#FFF4DE';
      ctx.fillText('VERANDA PAVILION', W / 2, y0 + 170);
      ctx.restore();
    }
    // Row 3: arch — GLENTREE SERENITY single line
    {
      const y0 = RH * 3;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = `400 120px ${sans}`;
      if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '22px';
      ctx.shadowColor = 'rgba(255,190,90,0.9)';
      ctx.shadowBlur = 20;
      ctx.fillStyle = '#FFD28A';
      ctx.fillText('GLENTREE  SERENITY', W / 2, y0 + 168);
      ctx.restore();
    }
  };
  draw();
  const texture = finish(c, { repeat: false });
  const redraw = () => {
    draw();
    texture.needsUpdate = true;
  };
  return { texture, redraw };
}

// ---------------------------------------------------------------------------------------------
// Local drop-in texture overrides (/public/textures/<name>.ktx2|jpg|webp|png)
// ---------------------------------------------------------------------------------------------

let ktx2: { loader: KTX2Loader; gl: THREE.WebGLRenderer; users: number } | null = null;

/** Shared KTX2 loader (one transcoder worker pool) using the local /basis/ decoder. */
export function acquireKTX2Loader(gl: THREE.WebGLRenderer): KTX2Loader {
  if (ktx2 && ktx2.gl === gl) {
    ktx2.users += 1;
    return ktx2.loader;
  }
  const loader = new KTX2Loader().setTranscoderPath(BASIS_PATH).detectSupport(gl);
  ktx2 = { loader, gl, users: 1 };
  return loader;
}

export function releaseKTX2Loader() {
  if (!ktx2) return;
  ktx2.users -= 1;
  if (ktx2.users <= 0) {
    ktx2.loader.dispose();
    ktx2 = null;
  }
}

/**
 * Loads /textures/<name>.* if (and only if) it exists in the local asset manifest.
 * Returns null otherwise — no network request is made for missing files.
 */
export function useTextureOverride(name: string, gl: THREE.WebGLRenderer, srgb = true): THREE.Texture | null {
  const url = useMemo(() => findTexture(name), [name]);
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    let loaded: THREE.Texture | null = null;
    const done = (t: THREE.Texture) => {
      if (cancelled) {
        t.dispose();
        return;
      }
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      t.needsUpdate = true;
      loaded = t;
      setTex(t);
    };
    const fail = () => {
      if (!cancelled) setTex(null);
    };
    let usedKtx2 = false;
    if (url.toLowerCase().endsWith('.ktx2')) {
      usedKtx2 = true;
      acquireKTX2Loader(gl).load(url, done, undefined, fail);
    } else {
      new THREE.TextureLoader().load(url, done, undefined, fail);
    }
    return () => {
      cancelled = true;
      loaded?.dispose();
      setTex(null);
      if (usedKtx2) releaseKTX2Loader();
    };
  }, [url, gl, srgb]);
  return tex;
}
