import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useData } from '../lib/data';
import type { SizeClass, VillaRecord } from '../types/serenity';
import { ARCHETYPE_DIMS } from './arch/villaArchetype';
import { villaScale } from './arch/villaPlacement';
import { noRaycast } from './materials/archMaterials';

/**
 * House-number plaques: one per villa on the gate pillar, facing the
 * street — navy plate, gold border, "VILLA" + the number in ivory — so a visitor standing in front
 * of a house can read which one it is. One instanced draw for all villas.
 */

const COLS = 8;
const CW = 256; // atlas cell (px), same 1.6 : 1 shape as the plaque
const CH = 160;
/** plaque size (m) */
const PW = 0.64;
const PH = 0.4;

/**
 * Plaque centre in the villa's scaled local frame (front at +Z), from villaArchetype.ts: the gate
 * pillar stands at x ∈ [px0-1.75, px0-1.45], z ∈ [D/2-0.6, D/2-0.15], 1.45 m tall — the plaque is
 * mounted on its street face, near the top, where it reads from the road at eye level.
 */
function plaqueLocal(cls: SizeClass, sx: number, sz: number): [number, number, number] {
  const { W, D } = ARCHETYPE_DIMS[cls];
  const sx1 = W / 2 - 0.75;
  const porchW = cls === 200 ? 4.9 : cls === 267 ? 5.6 : 5.9;
  const px0 = sx1 - porchW;
  return [(px0 - 1.6) * sx, 1.12, (D / 2 - 0.15) * sz + 0.03];
}

function drawAtlas(canvas: HTMLCanvasElement, villas: VillaRecord[]) {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  villas.forEach((v, i) => {
    const x = (i % COLS) * CW;
    const y = Math.floor(i / COLS) * CH;
    ctx.fillStyle = '#14213D';
    ctx.fillRect(x, y, CW, CH);
    ctx.strokeStyle = '#C9A86A';
    ctx.lineWidth = 6;
    ctx.strokeRect(x + 7, y + 7, CW - 14, CH - 14);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#C9A86A';
    ctx.font = '700 24px "Inter Variable", Inter, "Segoe UI", Arial, sans-serif';
    ctx.fillText('V I L L A', x + CW / 2, y + 36);
    ctx.fillStyle = '#F8F6F2';
    ctx.font = '800 84px "Inter Variable", Inter, "Segoe UI", Arial, sans-serif';
    ctx.fillText(String(v.villaNumber), x + CW / 2, y + CH / 2 + 22);
  });
}

export function VillaNumberPlates() {
  const { villas } = useData();
  const rows = Math.ceil(villas.length / COLS);

  const res = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = COLS * CW;
    canvas.height = rows * CH;
    drawAtlas(canvas, villas);
    const atlas = new THREE.CanvasTexture(canvas);
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.anisotropy = 8;

    // face: plane facing +Z with its atlas cell; edge: a thin dark box behind it
    const face = new THREE.PlaneGeometry(PW, PH);
    face.translate(0, 0, 0.026);
    const cell = new Float32Array(villas.length * 2);
    villas.forEach((_, i) => {
      cell[i * 2] = (i % COLS) / COLS;
      cell[i * 2 + 1] = 1 - (Math.floor(i / COLS) + 1) / rows;
    });
    face.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
    const faceMat = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.55, metalness: 0.1, emissive: '#ffffff', emissiveMap: atlas, emissiveIntensity: 0.55 });
    faceMat.onBeforeCompile = (sh) => {
      sh.uniforms.uGrid = { value: new THREE.Vector2(COLS, rows) };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aCell;\nuniform vec2 uGrid;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = aCell + uv / uGrid;\n#endif\n#ifdef USE_EMISSIVEMAP\nvEmissiveMapUv = aCell + uv / uGrid;\n#endif');
    };
    const back = new THREE.BoxGeometry(PW + 0.06, PH + 0.06, 0.05);
    const backMat = new THREE.MeshStandardMaterial({ color: '#2A2F38', roughness: 0.6, metalness: 0.3 });
    return { atlas, face, faceMat, back, backMat };
  }, [villas, rows]);

  useEffect(
    () => () => {
      res.atlas.dispose();
      res.face.dispose();
      res.faceMat.dispose();
      res.back.dispose();
      res.backMat.dispose();
    },
    [res],
  );

  // redraw once the web font is in
  useEffect(() => {
    let live = true;
    void document.fonts?.ready.then(() => {
      if (!live) return;
      drawAtlas(res.atlas.image as HTMLCanvasElement, villas);
      res.atlas.needsUpdate = true;
    });
    return () => {
      live = false;
    };
  }, [res, villas]);

  const faceRef = useRef<THREE.InstancedMesh>(null);
  const backRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    villas.forEach((v, i) => {
      const [sx, sz] = villaScale(v, ARCHETYPE_DIMS[v.sizeClass]);
      // placed in the villa's scaled frame, but the plaque itself is not stretched
      const [X, ly, Z] = plaqueLocal(v.sizeClass, sx, sz);
      const c = Math.cos(v.rotationY);
      const s = Math.sin(v.rotationY);
      p.set(v.positionXZ[0] + X * c + Z * s, ly, v.positionXZ[1] - X * s + Z * c);
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, v.rotationY);
      m.compose(p, q, one);
      faceRef.current?.setMatrixAt(i, m);
      backRef.current?.setMatrixAt(i, m);
    });
    for (const r of [faceRef.current, backRef.current]) {
      if (!r) continue;
      r.instanceMatrix.needsUpdate = true;
      r.computeBoundingSphere();
    }
  }, [villas, res]);

  return (
    <group>
      <instancedMesh ref={backRef} args={[res.back, res.backMat, villas.length]} raycast={noRaycast} castShadow receiveShadow />
      <instancedMesh ref={faceRef} args={[res.face, res.faceMat, villas.length]} raycast={noRaycast} receiveShadow />
    </group>
  );
}
