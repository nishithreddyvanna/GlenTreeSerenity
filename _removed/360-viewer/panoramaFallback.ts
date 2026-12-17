import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import type { PanoramaHotspot } from '../../types/serenity';
import { mulberry32 } from '../../lib/geo';

/*
 * Procedural equirectangular preview (4096×2048) shown until a real panorama is dropped into
 * /public/panoramas/<id>.jpg. Mapping matches the inverted sphere used by the viewer:
 *   u = ((heading − 90) mod 360) / 360   (heading 0 = North, 90 = East)
 *   v: canvas top = zenith, middle row = horizon, bottom = nadir.
 */
const W = 4096;
const H = 2048;
const HORIZON = H / 2;
const EYE = 1.7;

const xFor = (headingDeg: number) => ((((headingDeg - 90) % 360) + 360) % 360) / 360 * W;
const yForElev = (elevDeg: number) => HORIZON - (elevDeg / 180) * H;
const deg = (rad: number) => (rad * 180) / Math.PI;
const elevOf = (height: number, dist: number) => deg(Math.atan2(height - EYE, dist));
const halfWidthPx = (width: number, dist: number) => (deg(Math.atan2(width / 2, dist)) / 360) * W;

type Kind = 'entrance' | 'club' | 'pavilion' | 'park' | 'sports' | 'interior';

function kindFor(id: string): Kind {
  if (id.includes('waterfall')) return 'entrance';
  if (id.includes('club')) return 'club';
  if (id.includes('veranda')) return 'pavilion';
  if (id.includes('veer')) return 'sports';
  if (id.includes('villa')) return 'interior';
  return 'park';
}

/** Draws `fn` at x and its wrapped copies so shapes crossing the seam stay continuous. */
function wrapDraw(_ctx: CanvasRenderingContext2D, cx: number, halfW: number, fn: (x: number) => void) {
  fn(cx);
  if (cx - halfW < 0) fn(cx + W);
  if (cx + halfW > W) fn(cx - W);
}

function sky(ctx: CanvasRenderingContext2D, rand: () => number, sunHeading: number) {
  const g = ctx.createLinearGradient(0, 0, 0, HORIZON);
  g.addColorStop(0, '#070E24');
  g.addColorStop(0.42, '#14214A');
  g.addColorStop(0.7, '#3D3D72');
  g.addColorStop(0.86, '#9C6A80');
  g.addColorStop(0.95, '#E39A63');
  g.addColorStop(1, '#F6C68A');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, HORIZON);
  // stars
  for (let i = 0; i < 420; i++) {
    const x = rand() * W;
    const y = Math.pow(rand(), 1.6) * HORIZON * 0.55;
    const r = rand() * 1.4 + 0.3;
    ctx.globalAlpha = 0.25 + rand() * 0.6;
    ctx.fillStyle = '#F8F6F2';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // afterglow where the sun has set
  const sx = xFor(sunHeading);
  wrapDraw(ctx, sx, 900, (x) => {
    const rg = ctx.createRadialGradient(x, HORIZON, 10, x, HORIZON, 900);
    rg.addColorStop(0, 'rgba(255,206,140,0.75)');
    rg.addColorStop(0.35, 'rgba(240,150,100,0.28)');
    rg.addColorStop(1, 'rgba(240,150,100,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - 900, HORIZON - 900, 1800, 900);
  });
  // distant hills
  ctx.fillStyle = '#1A1F3E';
  ctx.beginPath();
  ctx.moveTo(0, HORIZON);
  for (let x = 0; x <= W; x += 32) {
    const h = 10 + Math.sin(x * 0.0021) * 9 + Math.sin(x * 0.0077 + 1.3) * 6 + rand() * 3;
    ctx.lineTo(x, HORIZON - h);
  }
  ctx.lineTo(W, HORIZON);
  ctx.closePath();
  ctx.fill();
}

function ground(ctx: CanvasRenderingContext2D, interior: boolean) {
  const g = ctx.createLinearGradient(0, HORIZON, 0, H);
  if (interior) {
    g.addColorStop(0, '#6B4A2E');
    g.addColorStop(0.5, '#8A6240');
    g.addColorStop(1, '#5A3C24');
  } else {
    g.addColorStop(0, '#3A3634');
    g.addColorStop(0.35, '#5B544D');
    g.addColorStop(1, '#2B2826');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, HORIZON, W, H - HORIZON);
  // concentric paving joints (rings on the ground) + radial joints
  ctx.strokeStyle = interior ? 'rgba(40,24,12,0.35)' : 'rgba(230,220,200,0.12)';
  ctx.lineWidth = 2;
  for (let r = 0.9; r < 80; r *= 1.16) {
    const y = HORIZON + (deg(Math.atan2(EYE, r)) / 180) * H;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  const step = interior ? 4 : 6;
  for (let h = 0; h < 360; h += step) {
    const x = xFor(h);
    ctx.beginPath();
    ctx.moveTo(x, HORIZON + 6);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
}

function compassRing(ctx: CanvasRenderingContext2D) {
  const r = 2.6;
  const y = HORIZON + (deg(Math.atan2(EYE, r)) / 180) * H;
  ctx.strokeStyle = 'rgba(201,168,106,0.85)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, y);
  ctx.lineTo(W, y);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(201,168,106,0.45)';
  const y2 = HORIZON + (deg(Math.atan2(EYE, r * 0.82)) / 180) * H;
  ctx.beginPath();
  ctx.moveTo(0, y2);
  ctx.lineTo(W, y2);
  ctx.stroke();
  const labels: [string, number][] = [
    ['N', 0],
    ['E', 90],
    ['S', 180],
    ['W', 270],
  ];
  ctx.fillStyle = '#E3CB98';
  ctx.font = '600 54px "Cormorant Garamond", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [t, h] of labels) ctx.fillText(t, xFor(h), (y + y2) / 2);
  for (let h = 0; h < 360; h += 15) {
    if (h % 90 === 0) continue;
    const x = xFor(h);
    ctx.fillRect(x - 1.5, y - 10, 3, 20);
  }
}

function litWindows(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, cols: number, rows: number, rand: () => number, warm = true) {
  const cw = w / cols;
  const rh = h / rows;
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      if (rand() < 0.25) continue;
      const a = 0.55 + rand() * 0.45;
      ctx.fillStyle = warm ? `rgba(255,196,120,${a})` : `rgba(170,205,235,${a * 0.7})`;
      ctx.fillRect(x0 + c * cw + cw * 0.18, y0 + r * rh + rh * 0.2, cw * 0.64, rh * 0.6);
    }
  }
}

function villa(ctx: CanvasRenderingContext2D, heading: number, dist: number, rand: () => number) {
  const cx = xFor(heading);
  const hw = halfWidthPx(12, dist);
  const top = yForElev(elevOf(11.5, dist));
  const mid = yForElev(elevOf(7.2, dist));
  const low = yForElev(elevOf(3.6, dist));
  const base = yForElev(elevOf(0, dist));
  wrapDraw(ctx, cx, hw, (x) => {
    // ground floor beige stone
    ctx.fillStyle = '#8E7B62';
    ctx.fillRect(x - hw, low, hw * 2, base - low);
    // first floor charcoal + louvers
    ctx.fillStyle = '#2E2F36';
    ctx.fillRect(x - hw, mid, hw * 2, low - mid);
    ctx.fillStyle = 'rgba(80,82,92,0.9)';
    for (let i = 0; i < 9; i++) ctx.fillRect(x - hw + (i / 9) * hw * 0.9, mid, hw * 0.035, low - mid);
    // second floor white frame
    ctx.fillStyle = '#C9C6C0';
    ctx.fillRect(x - hw * 0.7, top, hw * 1.4, mid - top);
    ctx.fillStyle = '#E9E5DD';
    ctx.fillRect(x - hw * 1.05, mid - (mid - top) * 0.08, hw * 2.1, (mid - top) * 0.08);
    // teak soffit band
    ctx.fillStyle = '#9A6A3E';
    ctx.fillRect(x - hw, low - (low - mid) * 0.12, hw * 2, (low - mid) * 0.12);
    litWindows(ctx, x - hw * 0.2, mid + (low - mid) * 0.18, hw * 1.1, (low - mid) * 0.6, 3, 1, rand);
    litWindows(ctx, x - hw * 0.9, low + (base - low) * 0.15, hw * 0.8, (base - low) * 0.55, 2, 1, rand);
    litWindows(ctx, x - hw * 0.5, top + (mid - top) * 0.25, hw * 1.0, (mid - top) * 0.55, 2, 1, rand);
  });
}

function palm(ctx: CanvasRenderingContext2D, heading: number, dist: number) {
  const x0 = xFor(heading);
  const top = yForElev(elevOf(7.5, dist));
  const base = yForElev(elevOf(0, dist));
  const spread = halfWidthPx(5, dist);
  wrapDraw(ctx, x0, spread, (x) => {
    ctx.strokeStyle = '#1B1A22';
    ctx.lineWidth = Math.max(2, spread * 0.08);
    ctx.beginPath();
    ctx.moveTo(x, base);
    ctx.quadraticCurveTo(x + spread * 0.15, (top + base) / 2, x, top);
    ctx.stroke();
    ctx.fillStyle = '#16191F';
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * spread * 0.45, top + Math.sin(a) * spread * 0.12 + spread * 0.05, spread * 0.5, spread * 0.09, a * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function canopyTree(ctx: CanvasRenderingContext2D, heading: number, dist: number, rand: () => number) {
  const x0 = xFor(heading);
  const top = yForElev(elevOf(8 + rand() * 4, dist));
  const base = yForElev(elevOf(0, dist));
  const rad = halfWidthPx(6 + rand() * 3, dist);
  wrapDraw(ctx, x0, rad, (x) => {
    ctx.fillStyle = '#16191F';
    ctx.fillRect(x - rad * 0.06, top + rad * 0.6, rad * 0.12, base - top - rad * 0.6);
    ctx.fillStyle = '#1C2524';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(x + (rand() - 0.5) * rad, top + rad * 0.45 + (rand() - 0.5) * rad * 0.4, rad * (0.45 + rand() * 0.25), 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function heroEntrance(ctx: CanvasRenderingContext2D, heading: number) {
  const dist = 11;
  const cx = xFor(heading);
  const hw = halfWidthPx(10, dist);
  const top = yForElev(elevOf(4.6, dist));
  const base = yForElev(elevOf(0.4, dist));
  wrapDraw(ctx, cx, hw, (x) => {
    // basalt wall
    const g = ctx.createLinearGradient(0, top, 0, base);
    g.addColorStop(0, '#2B2D33');
    g.addColorStop(1, '#17181C');
    ctx.fillStyle = g;
    ctx.fillRect(x - hw, top, hw * 2, base - top);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(x - hw, top + ((base - top) * i) / 6);
      ctx.lineTo(x + hw, top + ((base - top) * i) / 6);
      ctx.stroke();
    }
    // water sheet
    const ww = hw * 0.36;
    const wg = ctx.createLinearGradient(0, top, 0, base);
    wg.addColorStop(0, 'rgba(200,225,240,0.55)');
    wg.addColorStop(1, 'rgba(255,214,150,0.65)');
    ctx.fillStyle = wg;
    ctx.fillRect(x - ww, top + 6, ww * 2, base - top - 6);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 40; i++) {
      const sx = x - ww + (i / 40) * ww * 2;
      ctx.beginPath();
      ctx.moveTo(sx, top + 8);
      ctx.lineTo(sx + 2, base);
      ctx.stroke();
    }
    // backlit signage
    ctx.save();
    ctx.shadowColor = 'rgba(255,190,90,0.95)';
    ctx.shadowBlur = 38;
    ctx.fillStyle = '#FFD592';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 34px "Inter Variable", Inter, sans-serif';
    ctx.fillText('G L E N T R E E', x, top + (base - top) * 0.36);
    ctx.font = '600 92px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('SERENITY', x, top + (base - top) * 0.52);
    ctx.restore();
    // glow line + pool
    ctx.fillStyle = 'rgba(255,190,110,0.9)';
    ctx.fillRect(x - hw * 0.95, base - 6, hw * 1.9, 6);
    const poolBottom = yForElev(elevOf(0, 6.5));
    const pg = ctx.createLinearGradient(0, base, 0, poolBottom);
    pg.addColorStop(0, 'rgba(255,190,110,0.55)');
    pg.addColorStop(1, 'rgba(10,16,30,0.95)');
    ctx.fillStyle = pg;
    ctx.fillRect(x - hw * 1.15, base, hw * 2.3, poolBottom - base);
  });
}

function heroBuilding(ctx: CanvasRenderingContext2D, heading: number, name: string, rand: () => number, pavilion: boolean) {
  const dist = 26;
  const cx = xFor(heading);
  const hw = halfWidthPx(pavilion ? 18 : 27, dist);
  const top = yForElev(elevOf(pavilion ? 17 : 19.5, dist));
  const base = yForElev(elevOf(0, dist));
  wrapDraw(ctx, cx, hw, (x) => {
    ctx.fillStyle = pavilion ? '#B9AD99' : '#D9D6CF';
    ctx.fillRect(x - hw, top, hw * 2, base - top);
    if (pavilion) {
      // checkerboard stone
      const cols = 10;
      const rows = 8;
      for (let c = 0; c < cols; c++)
        for (let r = 0; r < rows; r++) {
          if ((c + r) % 2) continue;
          ctx.fillStyle = 'rgba(110,104,96,0.55)';
          ctx.fillRect(x - hw + (c / cols) * hw * 2, top + (r / rows) * (base - top), (hw * 2) / cols, (base - top) / rows);
        }
    }
    // glass curtain wall
    const gx = x - hw * (pavilion ? 0.45 : 0.95);
    const gw = hw * (pavilion ? 0.9 : 1.1);
    const gg = ctx.createLinearGradient(0, top, 0, base);
    gg.addColorStop(0, 'rgba(120,150,190,0.85)');
    gg.addColorStop(1, 'rgba(255,190,120,0.85)');
    ctx.fillStyle = gg;
    ctx.fillRect(gx, top + (base - top) * 0.08, gw, (base - top) * 0.82);
    ctx.strokeStyle = 'rgba(201,168,106,0.9)';
    ctx.lineWidth = 2.5;
    // diagrid mullions
    const n = 7;
    for (let i = 0; i <= n; i++) {
      const sx = gx + (gw * i) / n;
      ctx.beginPath();
      ctx.moveTo(sx, top + (base - top) * 0.08);
      ctx.lineTo(sx + gw / n, base - (base - top) * 0.1);
      ctx.moveTo(sx + gw / n, top + (base - top) * 0.08);
      ctx.lineTo(sx, base - (base - top) * 0.1);
      ctx.stroke();
    }
    // stone fins
    ctx.fillStyle = 'rgba(120,118,114,0.9)';
    for (let i = 0; i < 10; i++) {
      const fx = x + hw * 0.2 + (i / 10) * hw * 0.75;
      ctx.fillRect(fx, top + (base - top) * 0.15, hw * 0.025, (base - top) * 0.6);
    }
    litWindows(ctx, x + hw * 0.2, top + (base - top) * 0.15, hw * 0.75, (base - top) * 0.7, 6, 4, rand);
    // signage
    ctx.save();
    ctx.shadowColor = 'rgba(255,200,120,0.9)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#FFE2B0';
    ctx.font = '600 58px "Cormorant Garamond", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(name.toUpperCase(), x + hw * 0.45, top + (base - top) * 0.92);
    ctx.restore();
    // white frame
    ctx.strokeStyle = '#F2EFE9';
    ctx.lineWidth = 10;
    ctx.strokeRect(x - hw, top, hw * 2, base - top);
  });
}

function heroPark(ctx: CanvasRenderingContext2D, heading: number, sports: boolean, rand: () => number) {
  if (sports) {
    // colourful court surfaces + fence
    const near = yForElev(elevOf(0, 6));
    const far = yForElev(elevOf(0, 34));
    const cx = xFor(heading);
    const hw = halfWidthPx(30, 14);
    wrapDraw(ctx, cx, hw, (x) => {
      const cols = ['#B83A6A', '#E08A3C', '#1F6F63', '#C74E8E'];
      cols.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.fillRect(x - hw + (i / cols.length) * hw * 2, far, (hw * 2) / cols.length, near - far);
      });
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x - hw * 0.8, far + (near - far) * 0.15, hw * 1.6, (near - far) * 0.7);
      const fenceTop = yForElev(elevOf(3.5, 34));
      ctx.strokeStyle = 'rgba(30,34,44,0.6)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 80; i++) {
        const fx = x - hw + (i / 80) * hw * 2;
        ctx.beginPath();
        ctx.moveTo(fx, fenceTop);
        ctx.lineTo(fx, far);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(x - hw, fenceTop);
      ctx.lineTo(x + hw, fenceTop);
      ctx.stroke();
    });
  } else {
    // amphitheatre steps + covered stage
    const cx = xFor(heading);
    for (let i = 0; i < 6; i++) {
      const dist = 9 + i * 1.6;
      const hw = halfWidthPx(26, dist);
      const y = yForElev(elevOf(0.45 * i, dist));
      wrapDraw(ctx, cx, hw, (x) => {
        ctx.fillStyle = i % 2 ? '#CDBFA6' : '#B8A88D';
        ctx.fillRect(x - hw, y - 10, hw * 2, 12);
      });
    }
    const dist = 22;
    const hw = halfWidthPx(14, dist);
    const top = yForElev(elevOf(6, dist));
    const base = yForElev(elevOf(0, dist));
    wrapDraw(ctx, cx + W / 2 > W ? cx - W / 2 : cx + W / 2, hw, (x) => {
      ctx.fillStyle = '#3A2E26';
      ctx.fillRect(x - hw, top, hw * 2, (base - top) * 0.12);
      ctx.fillStyle = 'rgba(255,196,130,0.55)';
      ctx.fillRect(x - hw * 0.9, top + (base - top) * 0.12, hw * 1.8, (base - top) * 0.88);
    });
  }
  for (let i = 0; i < 26; i++) canopyTree(ctx, rand() * 360, 30 + rand() * 50, rand);
}

function interior(ctx: CanvasRenderingContext2D, heading: number, rand: () => number) {
  // walls (ivory) from horizon up to ceiling; ceiling cove light; double-height windows
  const roomR = 5.2;
  const ceilTop = yForElev(elevOf(6.4, roomR));
  ctx.fillStyle = '#2A2622';
  ctx.fillRect(0, 0, W, ceilTop);
  const wg = ctx.createLinearGradient(0, ceilTop, 0, HORIZON + 260);
  wg.addColorStop(0, '#E9E1D3');
  wg.addColorStop(1, '#BFB29C');
  ctx.fillStyle = wg;
  ctx.fillRect(0, ceilTop, W, HORIZON + 260 - ceilTop);
  // cove light
  ctx.save();
  ctx.shadowColor = 'rgba(255,200,130,1)';
  ctx.shadowBlur = 40;
  ctx.fillStyle = '#FFD9A0';
  ctx.fillRect(0, ceilTop + 6, W, 10);
  ctx.restore();
  // tall windows with twilight
  const cx = xFor(heading);
  const hw = halfWidthPx(6.5, roomR);
  const wTop = yForElev(elevOf(6.0, roomR));
  const wBot = yForElev(elevOf(0.2, roomR));
  wrapDraw(ctx, cx, hw, (x) => {
    const sg = ctx.createLinearGradient(0, wTop, 0, wBot);
    sg.addColorStop(0, '#1B2A5C');
    sg.addColorStop(0.7, '#C98466');
    sg.addColorStop(1, '#F2C28A');
    ctx.fillStyle = sg;
    ctx.fillRect(x - hw, wTop, hw * 2, wBot - wTop);
    ctx.fillStyle = '#26231F';
    for (let i = 0; i <= 4; i++) ctx.fillRect(x - hw + (i / 4) * hw * 2 - 4, wTop, 8, wBot - wTop);
    ctx.fillRect(x - hw, wTop + (wBot - wTop) * 0.5 - 4, hw * 2, 8);
  });
  // sofa + rug silhouettes opposite the window
  const sx = xFor(heading + 180);
  const shw = halfWidthPx(3.4, 3.2);
  const sTop = yForElev(elevOf(0.85, 3.2));
  const sBot = yForElev(elevOf(0.1, 3.2));
  wrapDraw(ctx, sx, shw, (x) => {
    ctx.fillStyle = '#4C4A52';
    ctx.fillRect(x - shw, sTop, shw * 2, sBot - sTop);
    ctx.fillStyle = 'rgba(201,168,106,0.6)';
    ctx.fillRect(x - shw * 0.9, sTop + 6, shw * 0.4, (sBot - sTop) * 0.45);
  });
  // art frames / pendant
  for (let i = 0; i < 3; i++) {
    const h = heading + 90 + i * 60 + rand() * 10;
    const fx = xFor(h);
    const fhw = halfWidthPx(1.2, roomR);
    const fTop = yForElev(elevOf(3.2, roomR));
    const fBot = yForElev(elevOf(2.0, roomR));
    wrapDraw(ctx, fx, fhw, (x) => {
      ctx.fillStyle = '#7A5A3C';
      ctx.fillRect(x - fhw, fTop, fhw * 2, fBot - fTop);
      ctx.fillStyle = 'rgba(201,168,106,0.75)';
      ctx.fillRect(x - fhw * 0.8, fTop + 6, fhw * 1.6, fBot - fTop - 12);
    });
  }
}

function caption(ctx: CanvasRenderingContext2D, p: PanoramaHotspot, heading: number) {
  const y = HORIZON + (deg(Math.atan2(EYE, 1.6)) / 180) * H;
  ctx.fillStyle = 'rgba(248,246,242,0.55)';
  ctx.font = '500 30px "Inter Variable", Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const off of [0, 120, 240]) {
    ctx.fillText(`GLENTREE SERENITY  ·  ${p.name.toUpperCase()}  ·  360° PREVIEW`, xFor(heading + off), y);
  }
}

/** Builds the procedural preview texture for a hotspot. */
export function createPanoramaFallback(p: PanoramaHotspot): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  let seed = 0;
  for (const ch of p.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = mulberry32(seed);
  const heading = p.initialYawDeg ?? 0;
  const kind = kindFor(p.id);

  if (kind === 'interior') {
    ground(ctx, true);
    interior(ctx, heading, rand);
  } else {
    sky(ctx, rand, 270);
    ground(ctx, false);
    // ring of villas / trees around the viewer
    for (let i = 0; i < 18; i++) {
      const h = (i / 18) * 360 + rand() * 8;
      if (Math.abs(((h - heading + 540) % 360) - 180) < 40) continue; // keep hero clear
      if (rand() < 0.65) villa(ctx, h, 34 + rand() * 30, rand);
      else canopyTree(ctx, h, 28 + rand() * 20, rand);
    }
    for (let i = 0; i < 14; i++) {
      const h = rand() * 360;
      if (Math.abs(((h - heading + 540) % 360) - 180) < 30) continue;
      palm(ctx, h, 14 + rand() * 16);
    }
    if (kind === 'entrance') heroEntrance(ctx, heading);
    else if (kind === 'club') heroBuilding(ctx, heading, 'Club Serene', rand, false);
    else if (kind === 'pavilion') heroBuilding(ctx, heading, 'Veranda Pavilion', rand, true);
    else heroPark(ctx, heading, kind === 'sports', rand);
    compassRing(ctx);
  }
  caption(ctx, p, heading + 180);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
