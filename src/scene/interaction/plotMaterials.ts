import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  LinearMipmapLinearFilter,
  PlaneGeometry,
  SRGBColorSpace,
  ShaderMaterial,
} from 'three';
import type { VillaRecord } from '../../types/serenity';

/**
 * Plot pad material: instanced flat quad per plot with per-instance colour (aColor), opacity (aAlpha)
 * and plot size in meters (aSize). Draws a translucent fill plus an anti-aliased, constant-pixel-width
 * border (fwidth-based) — crisp from street level up to the full aerial overview.
 */
export function createPlotPadMaterial(opts: { fillAlpha: number; edgeAlpha: number; edgePx: number; edgeBoost?: number }) {
  return new ShaderMaterial({
    uniforms: {
      uFillAlpha: { value: opts.fillAlpha },
      uEdgeAlpha: { value: opts.edgeAlpha },
      uEdgePx: { value: opts.edgePx },
      uEdgeBoost: { value: opts.edgeBoost ?? 1.25 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aAlpha;
      attribute vec2 aSize;
      // optional world clip lines (nx, nz, c): keep nx*x + nz*z + c >= 0; a zero normal = none
      attribute vec3 aClipA;
      attribute vec3 aClipB;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      varying vec2 vSize;
      varying vec2 vW;
      varying vec3 vClipA;
      varying vec3 vClipB;
      void main() {
        vUv = uv;
        vColor = aColor;
        vAlpha = aAlpha;
        vSize = aSize;
        vClipA = aClipA;
        vClipB = aClipB;
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vW = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFillAlpha;
      uniform float uEdgeAlpha;
      uniform float uEdgePx;
      uniform float uEdgeBoost;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      varying vec2 vSize;
      varying vec2 vW;
      varying vec3 vClipA;
      varying vec3 vClipB;
      void main() {
        vec2 p = (vUv - 0.5) * vSize;
        float d = min(vSize.x * 0.5 - abs(p.x), vSize.y * 0.5 - abs(p.y));
        // a plot the compound wall cuts ends at the wall, with its border along it
        if (dot(vClipA.xy, vClipA.xy) > 0.5) d = min(d, dot(vClipA.xy, vW) + vClipA.z);
        if (dot(vClipB.xy, vClipB.xy) > 0.5) d = min(d, dot(vClipB.xy, vW) + vClipB.z);
        if (d < 0.0) discard;
        float fw = max(fwidth(d), 1e-4);
        float edge = 1.0 - smoothstep(uEdgePx * fw, (uEdgePx + 1.0) * fw, d);
        float a = mix(uFillAlpha, uEdgeAlpha, edge) * vAlpha;
        if (a < 0.003) discard;
        vec3 col = mix(vColor, min(vColor * uEdgeBoost, vec3(1.0)), edge);
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });
}

/** Flat unit quad in the XZ plane (normal +Y), UV v=1 toward -Z. */
export function createFlatQuad(): PlaneGeometry {
  const g = new PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Gold light-curtain: open unit box (4 walls, no caps), y ∈ [0,1], vertical alpha gradient. */
export function createCurtainGeometry(): BufferGeometry {
  const h = 0.5;
  const corners: [number, number][] = [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ];
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i];
    const [bx, bz] = corners[(i + 1) % 4];
    const base = pos.length / 3;
    pos.push(ax, 0, az, bx, 0, bz, bx, 1, bz, ax, 1, az);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}

export function createCurtainMaterial(color: string) {
  return new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uOpacity: { value: 0.38 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float fade = pow(1.0 - vUv.y, 2.2);
        float scan = 0.85 + 0.15 * sin(vUv.y * 40.0 - uTime * 3.0);
        float a = fade * uOpacity * scan;
        gl_FragColor = vec4(uColor * a, a);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    toneMapped: false,
  });
}

export function createRingMaterial(color: string) {
  return new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float r = length(vUv - 0.5) * 2.0;           // 0 center → 1 edge
        float wave = fract(uTime * 0.45);
        float ring = smoothstep(0.06, 0.0, abs(r - wave)) * (1.0 - wave);
        float halo = smoothstep(1.0, 0.82, r) * smoothstep(0.7, 0.86, r) * 0.55;
        float a = clamp(ring * 0.9 + halo, 0.0, 1.0);
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor * a, a);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
  });
}

// ---------------------------------------------------------------------------------------------
// Villa number atlas
// ---------------------------------------------------------------------------------------------
export const ATLAS_COLS = 16;
export const ATLAS_ROWS = 12;
const CELL = 128;

/** One canvas atlas cell per villa (sorted order), navy pill + ivory numerals + gold hairline. */
export function createNumberAtlas(villas: VillaRecord[]): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * CELL;
  canvas.height = ATLAS_ROWS * CELL;
  drawNumberAtlas(canvas, villas);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** (Re)draws the atlas — call again once web fonts have loaded, then set texture.needsUpdate. */
export function drawNumberAtlas(canvas: HTMLCanvasElement, villas: VillaRecord[]) {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  villas.forEach((v, i) => {
    const col = i % ATLAS_COLS;
    const row = Math.floor(i / ATLAS_COLS);
    const x = col * CELL;
    const y = row * CELL;
    const w = 112;
    const h = 62;
    const px = x + (CELL - w) / 2;
    const py = y + (CELL - h) / 2;
    const r = h / 2;
    ctx.beginPath();
    ctx.moveTo(px + r, py);
    ctx.lineTo(px + w - r, py);
    ctx.arc(px + w - r, py + r, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(px + r, py + h);
    ctx.arc(px + r, py + r, r, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(11,22,54,0.88)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(201,168,106,0.95)';
    ctx.stroke();
    ctx.fillStyle = '#F8F6F2';
    ctx.font = '700 40px "Inter Variable", Inter, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(v.villaNumber), x + CELL / 2, y + CELL / 2 + 2);
  });
}

export function createNumberMaterial(atlas: CanvasTexture) {
  return new ShaderMaterial({
    uniforms: {
      uAtlas: { value: atlas },
      uYaw: { value: 0 },
      uScale: { value: 1 },
      uGrid: { value: [ATLAS_COLS, ATLAS_ROWS] },
    },
    vertexShader: /* glsl */ `
      uniform float uYaw;
      uniform float uScale;
      uniform vec2 uGrid;
      attribute vec2 aCell;
      attribute float aAlpha;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        vUv = (uv + aCell) / uGrid;
        vAlpha = aAlpha;
        vec3 p = position * vec3(uScale, 1.0, uScale);
        float c = cos(uYaw);
        float s = sin(uYaw);
        p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
        vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        vec4 t = texture2D(uAtlas, vUv);
        float a = t.a * vAlpha;
        if (a < 0.02) discard;
        gl_FragColor = vec4(t.rgb, a);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}
