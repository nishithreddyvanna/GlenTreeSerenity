import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import { SafeHtml as Html } from './interaction/SafeHtml';
import {
  BoxGeometry,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  ShaderMaterial,
  Vector3,
  type CanvasTexture,
} from 'three';
import { useData } from '../lib/data';
import { useTourStore } from '../store/useTourStore';
import { filtersActive, matchingVillaSet } from '../lib/filters';
import { rectCorners } from '../lib/geo';
import { clipToHalfPlanes } from '../lib/plots';
import { headingFromForward } from '../lib/camera';
import { BRAND, STATUS_COLORS, STATUS_LABELS } from '../lib/theme';
import { sceneBus } from '../lib/sceneBus';
import { rigEvents } from './CameraRig';
import type { VillaRecord } from '../types/serenity';
import {
  ATLAS_COLS,
  ATLAS_ROWS,
  createCurtainGeometry,
  createCurtainMaterial,
  createFlatQuad,
  createNumberAtlas,
  createNumberMaterial,
  createPlotPadMaterial,
  createRingMaterial,
  drawNumberAtlas,
} from './interaction/plotMaterials';

const VILLA_HEIGHT = 12;
const PLOT_BLOCK_HEIGHT = 1.2;
const DIM_TARGET = new Color('#2A3350');
const IVORY_BLOCK = new Color('#EDE6D6');
const BOUNDARY_COLOR = new Color('#EBD9B0');

const _obj = new Object3D();
const _col = new Color();
const _dir = new Vector3();
const _up = new Vector3();

/** per-plot wall clip line k (nx, nz, c) from VillaRecord.plotClip; zeros = none */
function clipAttr(villas: VillaRecord[], k: number): InstancedBufferAttribute {
  const a = new Float32Array(villas.length * 3);
  villas.forEach((v, i) => {
    const h = v.plotClip?.[k];
    if (h) a.set([h.nx, h.nz, h.c], i * 3);
  });
  return new InstancedBufferAttribute(a, 3);
}

function setCursor(el: HTMLElement, pointer: boolean) {
  el.style.cursor = pointer ? 'pointer' : '';
}

/**
 * Villa picking, hover/selection highlights, status overlay, plot boundaries, plot-only blocks and
 * villa-number labels. Draw calls: ≤ 7 (proxies are invisible and cost none).
 */
export function VillaInteractionLayer() {
  const data = useData();
  const villas = data.villas;
  const gl = useThree((s) => s.gl);

  const layers = useTourStore((s) => s.layers);
  const filters = useTourStore((s) => s.filters);
  const hovered = useTourStore((s) => s.hoveredVilla);
  const selected = useTourStore((s) => s.selectedVilla);

  // flat 2D plan view (satellite map, no 3D): coloured plots, outlines and numbers on the ground
  const flat = useTourStore((s) => s.mapView === '2d');
  const plotOnly = !layers.villas3D && !flat;
  const low = plotOnly || flat;
  const showPads = (layers.statusOverlay && !plotOnly) || flat;
  // at eye level the floating numbers would cover the view: hide them (the villa is named in the HUD)
  const walking = useTourStore((s) => s.viewMode === 'streetWalk');
  const showNumbers = (layers.villaNumbers && !walking) || flat;
  const matchSet = useMemo(() => matchingVillaSet(villas, filters), [villas, filters]);
  const anyFilter = filtersActive(filters);
  const matchRef = useRef(matchSet);
  matchRef.current = matchSet;

  // ---------------------------------------------------------------------------------------------
  // geometry / materials (created once)
  // ---------------------------------------------------------------------------------------------
  const res = useMemo(() => {
    const n = villas.length;
    const boxGeo = new BoxGeometry(1, 1, 1);
    const proxyMat = new MeshBasicMaterial();

    const padGeo = createFlatQuad();
    padGeo.setAttribute('aColor', new InstancedBufferAttribute(new Float32Array(n * 3), 3));
    padGeo.setAttribute('aAlpha', new InstancedBufferAttribute(new Float32Array(n), 1));
    padGeo.setAttribute('aSize', new InstancedBufferAttribute(new Float32Array(n * 2), 2));
    padGeo.setAttribute('aClipA', clipAttr(villas, 0));
    padGeo.setAttribute('aClipB', clipAttr(villas, 1));
    const padMat = createPlotPadMaterial({ fillAlpha: 0.34, edgeAlpha: 0.95, edgePx: 1.6 });

    const lineGeo = createFlatQuad();
    lineGeo.setAttribute('aColor', new InstancedBufferAttribute(new Float32Array(n * 3), 3));
    lineGeo.setAttribute('aAlpha', new InstancedBufferAttribute(new Float32Array(n), 1));
    lineGeo.setAttribute('aSize', new InstancedBufferAttribute(new Float32Array(n * 2), 2));
    lineGeo.setAttribute('aClipA', clipAttr(villas, 0));
    lineGeo.setAttribute('aClipB', clipAttr(villas, 1));
    const lineMat = createPlotPadMaterial({ fillAlpha: 0.0, edgeAlpha: 0.9, edgePx: 0.9, edgeBoost: 1 });

    const blockMat = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.82, metalness: 0 });

    const numGeo = createFlatQuad();
    numGeo.setAttribute('aCell', new InstancedBufferAttribute(new Float32Array(n * 2), 2));
    numGeo.setAttribute('aAlpha', new InstancedBufferAttribute(new Float32Array(n), 1));
    const atlas: CanvasTexture = createNumberAtlas(villas);
    const numMat = createNumberMaterial(atlas);

    const curtainGeo = createCurtainGeometry();
    const curtainMat = createCurtainMaterial(BRAND.gold);
    const ringGeo = createFlatQuad();
    const ringMat = createRingMaterial(BRAND.goldSoft);
    return { boxGeo, proxyMat, padGeo, padMat, lineGeo, lineMat, blockMat, numGeo, numMat, atlas, curtainGeo, curtainMat, ringGeo, ringMat };
  }, [villas]);

  useEffect(
    () => () => {
      Object.values(res).forEach((r) => {
        if (r && typeof (r as { dispose?: () => void }).dispose === 'function') (r as { dispose: () => void }).dispose();
      });
    },
    [res],
  );

  // redraw the number atlas once the web font is ready
  useEffect(() => {
    let alive = true;
    document.fonts?.ready.then(() => {
      if (!alive) return;
      drawNumberAtlas(res.atlas.image as HTMLCanvasElement, villas);
      res.atlas.needsUpdate = true;
    });
    return () => {
      alive = false;
    };
  }, [res, villas]);

  // ---------------------------------------------------------------------------------------------
  // refs
  // ---------------------------------------------------------------------------------------------
  const proxyRef = useRef<InstancedMesh>(null);
  const padRef = useRef<InstancedMesh>(null);
  const lineRef = useRef<InstancedMesh>(null);
  const blockRef = useRef<InstancedMesh>(null);
  const numRef = useRef<InstancedMesh>(null);
  const curtainRef = useRef<Mesh>(null);
  const ringRef = useRef<Mesh>(null);

  const labelProxyRef = useRef<InstancedMesh>(null);
  const proxyHeight = flat ? 0.6 : plotOnly ? PLOT_BLOCK_HEIGHT + 0.2 : VILLA_HEIGHT;
  const overlayY = flat ? 0.3 : plotOnly ? PLOT_BLOCK_HEIGHT + 0.06 : 0.22;
  const numberY = flat ? 0.9 : plotOnly ? PLOT_BLOCK_HEIGHT + 0.3 : VILLA_HEIGHT + 0.4;

  // ---- raycast proxies ----
  useLayoutEffect(() => {
    const mesh = proxyRef.current;
    if (!mesh) return;
    villas.forEach((v, i) => {
      _obj.position.set(v.positionXZ[0], proxyHeight / 2, v.positionXZ[1]);
      _obj.rotation.set(0, v.rotationY, 0);
      _obj.scale.set(v.footprintXZ[0] * 0.94, proxyHeight, v.footprintXZ[1] * 0.94);
      _obj.updateMatrix();
      mesh.setMatrixAt(i, _obj.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [villas, proxyHeight]);

  // 2D: near-solid tiles hide the plot number / area printed on the master plan underneath, so each
  // plot shows its number once (ours, readable at every zoom)
  useEffect(() => {
    (res.padMat as ShaderMaterial).uniforms.uFillAlpha.value = flat ? 0.88 : 0.34;
  }, [res, flat]);

  // ---- status pads ----
  useLayoutEffect(() => {
    const mesh = padRef.current;
    if (!mesh) return;
    const aColor = res.padGeo.getAttribute('aColor') as InstancedBufferAttribute;
    const aAlpha = res.padGeo.getAttribute('aAlpha') as InstancedBufferAttribute;
    const aSize = res.padGeo.getAttribute('aSize') as InstancedBufferAttribute;
    villas.forEach((v, i) => {
      const w = v.footprintXZ[0] * 0.97;
      const d = v.footprintXZ[1] * 0.97;
      _obj.position.set(v.positionXZ[0], overlayY, v.positionXZ[1]);
      _obj.rotation.set(0, v.rotationY, 0);
      _obj.scale.set(w, 1, d);
      _obj.updateMatrix();
      mesh.setMatrixAt(i, _obj.matrix);
      _col.set(STATUS_COLORS[v.status]);
      aColor.setXYZ(i, _col.r, _col.g, _col.b);
      aAlpha.setX(i, matchSet.has(v.villaNumber) ? 1 : 0.16);
      aSize.setXY(i, w, d);
    });
    mesh.instanceMatrix.needsUpdate = true;
    aColor.needsUpdate = true;
    aAlpha.needsUpdate = true;
    aSize.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [villas, res, matchSet, overlayY, showPads, plotOnly]);

  // ---- plot boundaries ----
  useLayoutEffect(() => {
    const mesh = lineRef.current;
    if (!mesh) return;
    const aColor = res.lineGeo.getAttribute('aColor') as InstancedBufferAttribute;
    const aAlpha = res.lineGeo.getAttribute('aAlpha') as InstancedBufferAttribute;
    const aSize = res.lineGeo.getAttribute('aSize') as InstancedBufferAttribute;
    villas.forEach((v, i) => {
      const [w, d] = v.footprintXZ;
      _obj.position.set(v.positionXZ[0], overlayY + 0.04, v.positionXZ[1]);
      _obj.rotation.set(0, v.rotationY, 0);
      _obj.scale.set(w, 1, d);
      _obj.updateMatrix();
      mesh.setMatrixAt(i, _obj.matrix);
      aColor.setXYZ(i, BOUNDARY_COLOR.r, BOUNDARY_COLOR.g, BOUNDARY_COLOR.b);
      aAlpha.setX(i, matchSet.has(v.villaNumber) ? 1 : 0.3);
      aSize.setXY(i, w, d);
    });
    mesh.instanceMatrix.needsUpdate = true;
    aColor.needsUpdate = true;
    aAlpha.needsUpdate = true;
    aSize.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [villas, res, matchSet, overlayY, layers.plotBoundaries]);

  // ---- plot-only blocks ----
  useLayoutEffect(() => {
    const mesh = blockRef.current;
    if (!mesh) return;
    villas.forEach((v, i) => {
      _obj.position.set(v.positionXZ[0], PLOT_BLOCK_HEIGHT / 2, v.positionXZ[1]);
      _obj.rotation.set(0, v.rotationY, 0);
      _obj.scale.set(v.footprintXZ[0] * 0.92, PLOT_BLOCK_HEIGHT, v.footprintXZ[1] * 0.92);
      _obj.updateMatrix();
      mesh.setMatrixAt(i, _obj.matrix);
      if (layers.statusOverlay) _col.set(STATUS_COLORS[v.status]);
      else _col.copy(IVORY_BLOCK);
      if (!matchSet.has(v.villaNumber)) _col.lerp(DIM_TARGET, 0.72);
      mesh.setColorAt(i, _col);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [villas, matchSet, layers.statusOverlay, plotOnly]);

  // ---- villa numbers ----
  useLayoutEffect(() => {
    const mesh = numRef.current;
    if (!mesh) return;
    const aCell = res.numGeo.getAttribute('aCell') as InstancedBufferAttribute;
    const aAlpha = res.numGeo.getAttribute('aAlpha') as InstancedBufferAttribute;
    const y = numberY;
    villas.forEach((v, i) => {
      const col = i % ATLAS_COLS;
      const row = Math.floor(i / ATLAS_COLS);
      _obj.position.set(v.positionXZ[0], y, v.positionXZ[1]);
      _obj.rotation.set(0, 0, 0);
      _obj.scale.set(5.6, 1, 5.6);
      _obj.updateMatrix();
      mesh.setMatrixAt(i, _obj.matrix);
      aCell.setXY(i, col, ATLAS_ROWS - 1 - row);
      aAlpha.setX(i, !anyFilter || matchSet.has(v.villaNumber) ? 1 : 0.14);
    });
    mesh.instanceMatrix.needsUpdate = true;
    aCell.needsUpdate = true;
    aAlpha.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [villas, res, matchSet, anyFilter, numberY, showNumbers]);

  // ---- number hit areas (follow the on-screen label scale set in the shader) ----
  const labelScale = useRef(-1);
  const placeLabelProxies = (scale: number) => {
    const mesh = labelProxyRef.current;
    if (!mesh) return;
    const s = 5.6 * scale * 0.82;
    villas.forEach((v, i) => {
      _obj.position.set(v.positionXZ[0], numberY, v.positionXZ[1]);
      _obj.rotation.set(0, 0, 0);
      _obj.scale.set(s, 0.4, s);
      _obj.updateMatrix();
      mesh.setMatrixAt(i, _obj.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    labelScale.current = scale;
  };
  useLayoutEffect(() => {
    placeLabelProxies(res.numMat.uniforms.uScale.value as number);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [villas, numberY, showNumbers]);

  // clear hover when the hovered villa no longer matches the filters
  useEffect(() => {
    const st = useTourStore.getState();
    if (st.hoveredVilla != null && !matchSet.has(st.hoveredVilla)) {
      st.setHoveredVilla(null);
      setCursor(gl.domElement, false);
    }
  }, [matchSet, gl]);

  // Esc deselects
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const st = useTourStore.getState();
      if (st.selectedVilla != null && st.activeModal == null) {
        e.preventDefault(); // one Esc = one step back (deselect before leaving Street Walk)
        st.selectVilla(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // reset cursor on unmount
  useEffect(() => () => setCursor(gl.domElement, false), [gl]);

  // ---------------------------------------------------------------------------------------------
  // animation: number orientation/scale, curtain shimmer, selection pulse
  // ---------------------------------------------------------------------------------------------
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    if (showNumbers) {
      state.camera.getWorldDirection(_dir);
      _up.set(0, 1, 0).applyQuaternion(state.camera.quaternion);
      const heading = (headingFromForward(_dir.x + _up.x, _dir.z + _up.z) * Math.PI) / 180;
      const u = res.numMat.uniforms;
      u.uYaw.value = -heading;
      const target = Math.min(2.4, Math.max(0.7, sceneBus.cameraDistance / 170));
      u.uScale.value += (target - u.uScale.value) * Math.min(1, dt * 6);
      if (Math.abs(u.uScale.value - labelScale.current) > 0.02 * labelScale.current) placeLabelProxies(u.uScale.value);
    }
    (res.curtainMat as ShaderMaterial).uniforms.uTime.value = t;
    (res.ringMat as ShaderMaterial).uniforms.uTime.value = t;
  });

  // ---------------------------------------------------------------------------------------------
  // pointer handlers
  // ---------------------------------------------------------------------------------------------
  const villaFromEvent = (e: ThreeEvent<PointerEvent | MouseEvent>): VillaRecord | null => {
    const id = e.instanceId;
    if (id == null) return null;
    const v = villas[id];
    if (!v || !matchRef.current.has(v.villaNumber)) return null;
    // walking inside this villa (e.g. on its roof terrace, above the proxy's top): its floor rings
    // take the click, not "enter the house" (which walks back to the ground-floor door)
    if (useTourStore.getState().walkVilla === v.villaNumber) {
      const c = sceneBus.cameraPosition;
      const dx = c.x - v.positionXZ[0];
      const dz = c.z - v.positionXZ[1];
      const cos = Math.cos(v.rotationY);
      const sin = Math.sin(v.rotationY);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) < v.footprintXZ[0] / 2 + 0.5 && Math.abs(lz) < v.footprintXZ[1] / 2 + 0.5) return null;
    }
    return v;
  };

  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.buttons) return; // orbiting / dragging
    const v = villaFromEvent(e);
    const st = useTourStore.getState();
    if (!v) {
      if (st.hoveredVilla != null) st.setHoveredVilla(null);
      setCursor(gl.domElement, false);
      return;
    }
    e.stopPropagation();
    st.setHoveredVilla(v.villaNumber);
    setCursor(gl.domElement, true);
  };
  const onPointerOut = () => {
    useTourStore.getState().setHoveredVilla(null);
    setCursor(gl.domElement, false);
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return;
    const v = villaFromEvent(e);
    if (!v) return;
    e.stopPropagation();
    const st = useTourStore.getState();
    if (st.viewMode === 'streetWalk') {
      // reference: clicking a villa from away takes you to the road in front of it; nearby, a click on
      // the house walks in through its main door (no details drawer over the view)
      const far = Math.hypot(sceneBus.cameraPosition.x - v.positionXZ[0], sceneBus.cameraPosition.z - v.positionXZ[1]) > Math.max(...v.footprintXZ) * 0.5 + 14;
      if (far && st.walkVilla !== v.villaNumber) {
        st.selectVilla(v.villaNumber, { fly: false });
        st.enterVilla(v.villaNumber, 'street');
      } else rigEvents.enterHouse(v);
    } else st.selectVilla(v.villaNumber); // three-quarter view of the villa front
  };
  /** double-click a villa: stand on the road in front of it (reference: navigate → enter 'gate') */
  const onDoubleClick = (e: ThreeEvent<MouseEvent>) => {
    const v = villaFromEvent(e);
    const st = useTourStore.getState();
    if (!v || st.viewMode === 'streetWalk' || st.mapView === '2d') return;
    e.stopPropagation();
    st.selectVilla(v.villaNumber, { fly: false });
    st.enterVilla(v.villaNumber, 'street');
  };
  /** villa number labels: click → select + three-quarter front view */
  const onLabelClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5 || e.instanceId == null) return;
    const v = villas[e.instanceId];
    if (!v) return;
    e.stopPropagation();
    const st = useTourStore.getState();
    st.selectVilla(v.villaNumber, { fly: st.viewMode !== 'streetWalk' });
  };
  const onLabelMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.buttons || e.instanceId == null) return;
    const v = villas[e.instanceId];
    if (!v) return;
    e.stopPropagation();
    useTourStore.getState().setHoveredVilla(v.villaNumber);
    setCursor(gl.domElement, true);
  };

  // ---------------------------------------------------------------------------------------------
  // hover / selection visuals
  // ---------------------------------------------------------------------------------------------
  const hoveredVilla = hovered != null ? data.villaByNumber.get(hovered) ?? null : null;
  const selectedVilla = selected != null ? data.villaByNumber.get(selected) ?? null : null;
  const lineY = overlayY + 0.12;

  const outline = (v: VillaRecord, inflate: number): [number, number, number][] => {
    const pts = clipToHalfPlanes(rectCorners(v.positionXZ, [v.footprintXZ[0] + inflate, v.footprintXZ[1] + inflate], v.rotationY), v.plotClip);
    const out = pts.map(([x, z]) => [x, lineY, z] as [number, number, number]);
    out.push(out[0]);
    return out;
  };
  const hoverPoints = useMemo(() => (hoveredVilla ? outline(hoveredVilla, 0.2) : null), [hoveredVilla, lineY]); // eslint-disable-line react-hooks/exhaustive-deps
  const selectPoints = useMemo(() => (selectedVilla ? outline(selectedVilla, 0.6) : null), [selectedVilla, lineY]); // eslint-disable-line react-hooks/exhaustive-deps
  const curtainHeight = low ? 4.5 : VILLA_HEIGHT + 1.5;

  return (
    <group>
      {/* invisible raycast proxies — no draw call */}
      <instancedMesh
        ref={proxyRef}
        args={[res.boxGeo, res.proxyMat, villas.length]}
        visible={false}
        onPointerMove={onPointerMove}
        onPointerOut={onPointerOut}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
      />

      {/* invisible hit areas of the villa numbers (on top of everything, so a number click wins) */}
      <instancedMesh
        ref={labelProxyRef}
        args={[res.boxGeo, res.proxyMat, villas.length]}
        visible={false}
        raycast={showNumbers ? undefined : () => null}
        onPointerMove={onLabelMove}
        onPointerOut={onPointerOut}
        onClick={onLabelClick}
        onDoubleClick={onDoubleClick}
      />

      {/* plot-only blocks */}
      <instancedMesh
        ref={blockRef}
        args={[res.boxGeo, res.blockMat, villas.length]}
        visible={plotOnly}
        castShadow
        receiveShadow
      />

      {/* status overlay pads (3D mode; plot-only mode colours the blocks instead) */}
      <instancedMesh
        ref={padRef}
        args={[res.padGeo, res.padMat, villas.length]}
        visible={showPads}
        renderOrder={4}
        frustumCulled={false}
      />

      {/* plot boundary outlines */}
      <instancedMesh
        ref={lineRef}
        args={[res.lineGeo, res.lineMat, villas.length]}
        visible={layers.plotBoundaries || flat}
        renderOrder={5}
        frustumCulled={false}
      />

      {/* villa numbers — 1 draw call */}
      <instancedMesh
        ref={numRef}
        args={[res.numGeo, res.numMat, villas.length]}
        visible={showNumbers}
        renderOrder={12}
        frustumCulled={false}
      />

      {/* hover highlight */}
      {hoveredVilla && hoverPoints && (
        <>
          <Line points={hoverPoints} color={BRAND.gold} lineWidth={2.6} transparent opacity={0.98} toneMapped={false} renderOrder={14} />
          <mesh
            ref={curtainRef}
            geometry={res.curtainGeo}
            material={res.curtainMat}
            position={[hoveredVilla.positionXZ[0], low ? 0 : 0.05, hoveredVilla.positionXZ[1]]}
            rotation={[0, hoveredVilla.rotationY, 0]}
            scale={[hoveredVilla.footprintXZ[0] + 0.2, curtainHeight, hoveredVilla.footprintXZ[1] + 0.2]}
            renderOrder={13}
          />
          <Html
            position={[hoveredVilla.positionXZ[0], (low ? PLOT_BLOCK_HEIGHT : VILLA_HEIGHT) + 2.4, hoveredVilla.positionXZ[1]]}
            center
            zIndexRange={[20, 0]}
            style={{ pointerEvents: 'none' }}
          >
            <VillaTooltip v={hoveredVilla} />
          </Html>
        </>
      )}

      {/* selection highlight */}
      {selectedVilla && selectPoints && (
        <>
          <Line points={selectPoints} color={BRAND.goldSoft} lineWidth={3.4} transparent opacity={1} toneMapped={false} renderOrder={15} />
          <mesh
            ref={ringRef}
            geometry={res.ringGeo}
            material={res.ringMat}
            position={[selectedVilla.positionXZ[0], lineY + 0.02, selectedVilla.positionXZ[1]]}
            scale={[Math.max(...selectedVilla.footprintXZ) * 1.7, 1, Math.max(...selectedVilla.footprintXZ) * 1.7]}
            renderOrder={11}
          />
        </>
      )}
    </group>
  );
}

function VillaTooltip({ v }: { v: VillaRecord }) {
  return (
    <div className="glass pointer-events-none flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-medium text-ivory">
      <span className="font-semibold text-gold">Villa #{v.villaNumber}</span>
      <span className="text-gold/60">•</span>
      <span>{v.plotSqYds} Sq. Yds.</span>
      <span className="text-gold/60">•</span>
      <span>
        {v.bhk} BHK {v.facing}
      </span>
      <span className="text-gold/60">•</span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-2 w-2 rounded-full" style={{ background: STATUS_COLORS[v.status], boxShadow: `0 0 8px ${STATUS_COLORS[v.status]}` }} />
        {STATUS_LABELS[v.status]}
      </span>
    </div>
  );
}
