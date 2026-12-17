import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { MathUtils, Matrix4, PerspectiveCamera, Vector2, Vector3, Vector4 } from 'three';
import maplibregl from 'maplibre-gl';
import { useData } from '../lib/data';
import { useTourStore } from '../store/useTourStore';
import { sceneBus } from '../lib/sceneBus';
import { headingFromForward } from '../lib/camera';
import { bearingDir, bearingTo, makeMercatorMatrix, toLngLat } from '../lib/mapGeo';
import { flyHome, flyToPoint, flyToShot, flyToVillaFront, is3D, keepVillaInView, mapView, northUp, projectCamera } from '../lib/mapView';
import type { SerenityData, Vec2, VillaRecord } from '../types/serenity';
import { createFlight, easeInOutCubic, stepFlight, type Flight } from './interaction/flight';
import { resolveWalkPoints, walkEvents, type WalkPoint } from './interaction/walkPoints';
import { getInteriorNav } from './interior/layout';
import { buildWallSegs, clipWalk, stopAtWalls } from './interaction/wallCollision';
import { compoundWallSegments } from './arch/compoundWall';
import { resolveRoads } from './arch/layout';
import { streetPose, type EyePose, type InteriorNav } from './interior/nav';

// ---- eye-level settings (reference project values) ----
export const EYE = 1.6;
const WALK_FOV = 70;
const WALK_SPEED = 4; // m/s
const SPRINT_SPEED = 6; // m/s with Shift
const NEAR_VILLA_SPEED = 2.6; // m/s on and around the visited villa
const ROUTE_SPEED = 2.1; // m/s when walking a click-path indoors
const TURN_SPEED = 1.6; // rad/s for arrow-key turning
const FOV_MIN = 30;
const FOV_MAX = 85;
const WALKER_RADIUS = 0.45;
/** closest the walker's eye gets to the compound wall's centre line (half its thickness + a margin) */
const WALL_CLEARANCE = 0.75;
/** a click / double-click beyond the wall stops this far short of it, so the view still clears the wall */
const WALL_CLICK_STOP = 2;

type RigMode = 'aerial' | 'toWalk' | 'walk';

interface Obstacle {
  villa: number | null;
  cx: number;
  cz: number;
  hw: number;
  hd: number;
  cos: number;
  sin: number;
  boundR2: number;
}

function buildObstacles(data: SerenityData): Obstacle[] {
  const out: Obstacle[] = [];
  const push = (villa: number | null, center: Vec2, size: Vec2, rot: number, inset: number) => {
    const hw = Math.max(0.5, size[0] / 2 - inset);
    const hd = Math.max(0.5, size[1] / 2 - inset);
    const r = Math.hypot(hw, hd) + WALKER_RADIUS + 1;
    out.push({ villa, cx: center[0], cz: center[1], hw, hd, cos: Math.cos(rot), sin: Math.sin(rot), boundR2: r * r });
  };
  for (const v of data.villas) push(v.villaNumber, v.positionXZ, v.footprintXZ, v.rotationY, 0.6);
  for (const c of data.clubhouses) push(null, c.positionXZ, c.footprintXZ, c.rotationY, 0);
  return out;
}

/** Pushes a walker position out of any obstacle footprint (in place), except the visited villa. */
function collide(p: Vector3, obstacles: Obstacle[], skipVilla: number | null) {
  for (const o of obstacles) {
    if (o.villa != null && o.villa === skipVilla) continue;
    const dx = p.x - o.cx;
    const dz = p.z - o.cz;
    if (dx * dx + dz * dz > o.boundR2) continue;
    let lx = dx * o.cos - dz * o.sin;
    let lz = dx * o.sin + dz * o.cos;
    const hx = o.hw + WALKER_RADIUS;
    const hz = o.hd + WALKER_RADIUS;
    if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
      const penX = hx - Math.abs(lx);
      const penZ = hz - Math.abs(lz);
      if (penX < penZ) lx = Math.sign(lx || 1) * hx;
      else lz = Math.sign(lz || 1) * hz;
      p.x = o.cx + lx * o.cos + lz * o.sin;
      p.z = o.cz - lx * o.sin + lz * o.cos;
    }
  }
}

const isTyping = () => {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
};

/** fov (degrees, vertical) the map camera currently uses */
function mapFov(): number {
  const t = (mapView.map as unknown as { transform?: { fov?: number } } | null)?.transform;
  return t?.fov ?? 36.87;
}

/** Imperative hooks other scene parts use to steer the walker. */
export const rigEvents = {
  /** walk (indoors: along a door-to-door route) to a clicked feet position */
  walkTo: (_p: Vector3) => {},
  /** walk the door-to-door route to a hotspot of the visited villa, then face `look` (world) */
  goTo: (_p: Vector3, _look: Vector3) => {},
  /** a click on a villa's house from outside: walk in through its main door to the ground floor */
  enterHouse: (_v: VillaRecord) => {},
};

/** Dev-only QA access to the rig's internal state (the house walk-through tester drives it). */
export const rigDebug: { rig: { current: unknown } | null } = { rig: null };

/** within this distance (m) of a villa's front door, its interior opens up to the walker */
const DOOR_REACH = 11;

const _pos = new Vector3();
const _tgt = new Vector3();
const _dir = new Vector3();
const _up = new Vector3();
const _a = new Vector3();
const _b = new Vector3();
const _v4 = new Vector4();
const Ptot = new Matrix4();
const Pinv = new Matrix4();

/**
 * Camera system.
 * - Aerial: the satellite map IS the camera. Every map frame, the 3D camera is rebuilt from the
 *   map's projection matrix (exactly as the reference project does), then the scene is rendered.
 *   All aerial moves (home, villa front, tilt, rotate, 2D/3D, presets) are map flights.
 * - Eye level: a first-person rig (reference speeds: 4 m/s, Shift 6, 2.6 near the villa, turn
 *   1.6 rad/s, drag-to-look, wheel = lens zoom, scroll out past 85° or Esc to go back to the map),
 *   with floors, stairs and walls inside the visited villa.
 */
export function CameraRig() {
  const data = useData();
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const advance = useThree((s) => s.advance);

  const viewMode = useTourStore((s) => s.viewMode);
  const cameraRequest = useTourStore((s) => s.cameraRequest);
  const northSnapNonce = useTourStore((s) => s.northSnapNonce);
  const sceneReady = useTourStore((s) => s.sceneReady);
  const mapViewMode = useTourStore((s) => s.mapView);

  const MERC = useMemo(() => makeMercatorMatrix(), []);
  const walkPoints = useMemo(() => resolveWalkPoints(data), [data]);
  const obstacles = useMemo(() => buildObstacles(data), [data]);
  const walls = useMemo(() => buildWallSegs(compoundWallSegments(data, resolveRoads(data))), [data]);
  const bounds = useMemo(() => {
    const { min, max } = data.site.extentXZ;
    return { walkMin: new Vector2(min[0] - 25, min[1] - 25), walkMax: new Vector2(max[0] + 25, max[1] + 25) };
  }, [data]);

  const rig = useRef({
    mode: 'aerial' as RigMode,
    flight: null as Flight | null,
    fovFrom: WALK_FOV,
    fovTo: WALK_FOV,
    lastNonce: -1,
    lastNorthNonce: 0,
    introDone: false,
    /** the map view the visitor had before going to eye level */
    camMem: null as maplibregl.FlyToOptions | null,
    nav: null as InteriorNav | null,
    frame: 0,
    lastSpotHint: 0,
    walk: {
      pos: new Vector3(), // feet
      heading: 0,
      pitch: 0,
      fov: WALK_FOV,
      vel: new Vector2(),
      route: [] as Vector3[],
      keys: new Set<string>(),
      dragging: false,
      lastX: 0,
      lastY: 0,
      outAcc: 0,
      lastHint: 0,
      snapHeading: null as number | null,
      /** drag fling (rad/s), as in the reference: let go mid-drag and the view keeps turning, easing out */
      vHeading: 0,
      vPitch: 0,
      lastMoveT: 0,
      pointers: new Map<number, [number, number]>(),
      pinch: null as { d: number; fov: number } | null,
      /** click-to-go outdoors: a short eased glide, keeping the view direction (reference: glideTo) */
      glide: null as { from: Vector3; to: Vector3; t: number; dur: number } | null,
    },
  });

  if (import.meta.env.DEV) rigDebug.rig = rig;

  // ---------------------------------------------------------------------------------------------
  // helpers
  // ---------------------------------------------------------------------------------------------
  const setPerspective = (lens: number) => {
    const aspect = size.width / Math.max(1, size.height);
    // portrait (phones): open the lens so the view across stays wide enough to read a room
    // (at least ~0.72 of the lens across, up to 100° up and down)
    let fov = lens;
    if (aspect < 1) {
      const across = (0.72 * lens * Math.PI) / 180;
      const need = (2 * Math.atan(Math.tan(across / 2) / aspect) * 180) / Math.PI;
      fov = Math.min(100, Math.max(lens, need));
    }
    if (camera.fov !== fov || camera.aspect !== aspect || camera.near !== 0.08) {
      camera.fov = fov;
      camera.aspect = aspect;
      camera.near = 0.08;
      camera.far = 6000;
      camera.updateProjectionMatrix();
    }
  };

  /** eye + look target of the walker */
  const walkShot = (outEye: Vector3, outTgt: Vector3) => {
    const w = rig.current.walk;
    outEye.set(w.pos.x, w.pos.y + EYE, w.pos.z);
    outTgt.set(
      outEye.x + Math.sin(w.heading) * Math.cos(w.pitch),
      outEye.y + Math.sin(w.pitch),
      outEye.z - Math.cos(w.heading) * Math.cos(w.pitch),
    );
  };

  /** Rebuild the 3D camera from the map's projection matrix (reference: syncMapCamera). */
  const syncFromMap = (matrix: ArrayLike<number>) => {
    const m = mapView.map;
    if (!m) return;
    Ptot.fromArray(matrix as number[]).multiply(MERC);
    Pinv.copy(Ptot).invert();
    _v4.set(0, 0, 1, 0).applyMatrix4(Pinv);
    _pos.set(_v4.x / _v4.w, _v4.y / _v4.w, _v4.z / _v4.w);
    _a.set(0, 0, -1).applyMatrix4(Pinv);
    _b.set(0, 0, 1).applyMatrix4(Pinv);
    const t = Math.abs(_b.y - _a.y) > 1e-6 ? -_a.y / (_b.y - _a.y) : 0.5;
    _tgt.copy(_a).lerp(_b, MathUtils.clamp(t, 0, 1));
    const [ux, uz] = bearingDir(m.getBearing());
    camera.position.copy(_pos);
    camera.up.set(ux, 0, uz);
    camera.lookAt(_tgt);
    camera.updateMatrixWorld(true);
    camera.projectionMatrix.copy(Ptot).multiply(camera.matrixWorld);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    sceneBus.controlsTarget.copy(_tgt);
  };

  const setDriver = (d: 'map' | 'rig') => useTourStore.getState().setCameraDriver(d);

  /** Start (or continue) eye level: fly / walk the camera to a pose. */
  const goEye = (pose: EyePose, duration: number) => {
    const r = rig.current;
    const w = r.walk;
    const m = mapView.map;
    // where the camera is now
    if (r.mode === 'aerial') {
      _a.copy(camera.position);
      _b.copy(sceneBus.controlsTarget);
      r.fovFrom = mapFov();
      if (m) r.camMem = { center: m.getCenter(), zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing(), padding: { top: 0, bottom: 0, left: 0, right: 0 } };
    } else {
      walkShot(_a, _b);
      r.fovFrom = w.fov;
    }
    // where the walker will stand
    const [lx, ly, lz] = pose.look;
    w.pos.set(pose.eye[0], pose.eye[1] - EYE, pose.eye[2]);
    const dx = lx - pose.eye[0];
    const dy = ly - pose.eye[1];
    const dz = lz - pose.eye[2];
    w.heading = Math.atan2(dx, -dz);
    w.pitch = Math.atan2(dy, Math.hypot(dx, dz) || 1);
    w.fov = pose.fov;
    w.vel.set(0, 0);
    w.route = [];
    w.snapHeading = null;
    w.outAcc = 0;
    r.fovTo = pose.fov;
    walkShot(_pos, _tgt);
    r.flight = createFlight(_a.clone(), _b.clone(), _pos.clone(), _tgt.clone(), duration, () => {
      r.mode = 'walk';
    });
    r.mode = 'toWalk';
    setDriver('rig');
    const st = useTourStore.getState();
    if (st.viewMode !== 'streetWalk') st.setViewMode('streetWalk');
  };

  /** Leave eye level at once: put the map camera roughly where the walker is (reference: leaveWalk). */
  const leaveWalk = () => {
    const r = rig.current;
    if (r.mode === 'aerial') return;
    const w = r.walk;
    const m = mapView.map;
    const fx = Math.sin(w.heading);
    const fz = -Math.cos(w.heading);
    if (m) {
      m.jumpTo({
        center: toLngLat(w.pos.x + fx * 40, w.pos.z + fz * 40),
        zoom: 19.6,
        pitch: 72,
        bearing: bearingTo(fx, fz),
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
      });
    }
    r.flight = null;
    r.mode = 'aerial';
    r.nav = null;
    w.keys.clear();
    setDriver('map');
    const st = useTourStore.getState();
    if (st.viewMode !== 'aerial') st.setViewMode('aerial');
    st.setWalkVilla(null);
    st.setWalkRoom(null);
  };

  /** Back up to the map from eye level (reference: toMap). */
  const toMap = () => {
    const r = rig.current;
    if (r.mode === 'aerial') return;
    const back = r.camMem;
    const w = r.walk;
    const fx = Math.sin(w.heading);
    const fz = -Math.cos(w.heading);
    const ahead = toLngLat(w.pos.x + fx * 25, w.pos.z + fz * 25);
    leaveWalk();
    const m = mapView.map;
    if (!m) return;
    if (back) {
      mapView.tilt3d = back.pitch ?? mapView.tilt3d;
      m.flyTo({ ...back, duration: 1500, essential: true });
    } else {
      mapView.tilt3d = 55;
      m.flyTo({ center: ahead, zoom: 18.4, pitch: 55, bearing: bearingTo(fx, fz), duration: 1800, essential: true });
    }
  };

  const enterVilla = (v: VillaRecord, spot: Parameters<InteriorNav['pose']>[0]) => {
    const r = rig.current;
    const st = useTourStore.getState();
    const nav = getInteriorNav(v);
    r.nav = nav;
    st.setWalkVilla(v.villaNumber);
    const pose = spot === 'street' || !nav ? streetPose(v) : nav.pose(spot);
    // already walking in this villa: walk there through doors and up the stairs
    if (r.mode === 'walk' && nav && nav.contains(r.walk.pos.x, r.walk.pos.z) && spot !== 'street') {
      const to = new Vector3(pose.eye[0], pose.eye[1] - EYE, pose.eye[2]);
      const path = nav.route(r.walk.pos, to);
      if (path.length) {
        r.walk.route = path;
        r.walk.snapHeading = Math.atan2(pose.look[0] - pose.eye[0], -(pose.look[2] - pose.eye[2]));
        return;
      }
    }
    if (r.mode === 'aerial') _a.copy(camera.position);
    else walkShot(_a, _b);
    const dist = _a.distanceTo(new Vector3(...pose.eye));
    goEye(pose, dist > 60 ? 2.6 : 1.3);
  };

  // ---------------------------------------------------------------------------------------------
  // map-driven rendering
  // ---------------------------------------------------------------------------------------------
  useEffect(() => {
    (camera as unknown as { manual: boolean }).manual = true;
    mapView.onRender = (matrix) => {
      if (rig.current.mode !== 'aerial') return;
      syncFromMap(matrix);
      advance(performance.now());
    };
    return () => {
      mapView.onRender = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, advance]);

  // intro: swing in to the whole project once the scene has rendered
  useEffect(() => {
    const r = rig.current;
    if (!sceneReady || r.introDone) return;
    const start = () => {
      const m = mapView.map;
      const cam = projectCamera(is3D());
      if (!m || !cam || r.introDone) return false;
      r.introDone = true;
      if (r.mode !== 'aerial') return true;
      // start just above the final view (only the site's tiles are loaded at start)
      m.jumpTo({ center: cam.center, zoom: (cam.zoom ?? 16) - 0.35, bearing: (cam.bearing ?? 0) - 40, pitch: 0 });
      m.flyTo({ ...cam, duration: 2200, essential: true });
      return true;
    };
    if (start()) return;
    const id = window.setInterval(() => {
      if (start()) window.clearInterval(id);
    }, 100);
    return () => window.clearInterval(id);
  }, [sceneReady]);

  // ---------------------------------------------------------------------------------------------
  // camera requests
  // ---------------------------------------------------------------------------------------------
  useEffect(() => {
    const r = rig.current;
    if (!cameraRequest || cameraRequest.nonce === r.lastNonce) return;
    r.lastNonce = cameraRequest.nonce;
    r.introDone = true;
    const req = cameraRequest;
    switch (req.kind) {
      case 'shot':
        leaveWalk();
        flyToShot(req.position, req.target, req.duration);
        break;
      case 'villa': {
        const v = data.villaByNumber.get(req.villaNumber);
        if (!v) break;
        leaveWalk();
        if (req.how === 'front') flyToVillaFront(v);
        else keepVillaInView(v, is3D() ? 18.4 : 18.2);
        break;
      }
      case 'point':
        leaveWalk();
        flyToPoint(req.xz[0], req.xz[1], req.distance);
        break;
      case 'home':
        leaveWalk();
        flyHome(1800);
        break;
      case 'enter': {
        const v = data.villaByNumber.get(req.villaNumber);
        if (v) enterVilla(v, req.spot);
        break;
      }
      case 'eye': {
        const [x, z] = req.xz;
        const [dx, dz] = req.dir;
        const l = Math.hypot(dx, dz) || 1;
        useTourStore.getState().setWalkVilla(null);
        rig.current.nav = null;
        goEye({ eye: [x, EYE, z], look: [x + (dx / l) * 10, EYE - 0.3, z + (dz / l) * 10], fov: WALK_FOV }, 2.2);
        break;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraRequest]);

  // Street Walk toggle (top bar) and exit
  useEffect(() => {
    const r = rig.current;
    if (viewMode === 'streetWalk' && r.mode === 'aerial') {
      const p = walkPoints[0];
      goEye(walkPointPose(p), 2.4);
    } else if (viewMode === 'aerial' && r.mode !== 'aerial') {
      toMap();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode]);

  // 2D view: never at eye level
  useEffect(() => {
    if (mapViewMode === '2d' && rig.current.mode !== 'aerial') leaveWalk();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapViewMode]);

  // teleports from WalkModeHud
  useEffect(
    () =>
      walkEvents.onTeleport((id) => {
        const point = walkPoints.find((p) => p.id === id);
        if (!point) return;
        useTourStore.getState().setWalkVilla(null);
        rig.current.nav = null;
        goEye(walkPointPose(point), rig.current.mode === 'walk' ? 1.5 : 2.2);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [walkPoints],
  );

  // clicks on the ground, and on the hotspots of the visited villa
  useEffect(() => {
    rigEvents.goTo = (p: Vector3, look: Vector3) => {
      const r = rig.current;
      if (r.mode !== 'walk') return;
      const walkVilla = useTourStore.getState().walkVilla;
      const v = walkVilla != null ? data.villaByNumber.get(walkVilla) : null;
      if (!r.nav && v) r.nav = getInteriorNav(v);
      if (!r.nav) return;
      const w = r.walk;
      const path = r.nav.route(w.pos, p);
      if (!path.length) return;
      w.route = path;
      w.glide = null;
      w.snapHeading = Math.atan2(look.x - p.x, -(look.z - p.z));
      w.vHeading = 0;
      w.vPitch = 0;
      // level the view on the way
      w.pitch = MathUtils.clamp(w.pitch, -0.25, 0.15);
    };
    rigEvents.walkTo = (p: Vector3) => {
      const r = rig.current;
      if (r.mode !== 'walk') return;
      const w = r.walk;
      // inside the rooms, the floor hotspots are the way to move (no walking into corners / furniture):
      // a click on a room's floor goes to its nearest hotspot. The click lands on the ground plane, so
      // find where the view ray crosses the walker's own floor first.
      const c = camera.position;
      const h = w.pos.y;
      const k = c.y - p.y > 0.05 ? MathUtils.clamp((c.y - h) / (c.y - p.y), 0, 1) : 1;
      const q = new Vector3(c.x + (p.x - c.x) * k, h, c.z + (p.z - c.z) * k);
      if (r.nav && r.nav.contains(q.x, q.z) && r.nav.indoors(q)) {
        const spot = r.nav.spotFor(q);
        if (spot) {
          rigEvents.goTo(spot.feet, spot.look);
          return;
        }
        if (performance.now() - r.lastSpotHint > 6000) {
          r.lastSpotHint = performance.now();
          useTourStore.getState().showToast('Click a circle on the floor to move inside the house');
        }
        return;
      }
      if (r.nav && (r.nav.contains(p.x, p.z) || r.nav.contains(w.pos.x, w.pos.z))) {
        w.route = r.nav.route(w.pos, p);
        w.glide = null;
      } else {
        // outdoors: glide there quickly, view direction unchanged (reference: 110 ms per metre, 0.38–1.2 s)
        w.route = [];
        // a target beyond the compound wall: walk up to the wall (openings let you through)
        const [tx, tz] = clipWalk([w.pos.x, w.pos.z], [p.x, p.z], walls, WALL_CLICK_STOP);
        const to = new Vector3(tx, w.pos.y, tz);
        w.glide = { from: w.pos.clone(), to, t: 0, dur: MathUtils.clamp(w.pos.distanceTo(to) * 0.11, 0.38, 1.2) };
      }
    };
    rigEvents.enterHouse = (v: VillaRecord) => {
      const r = rig.current;
      if (r.mode !== 'walk') return;
      const nav = getInteriorNav(v);
      if (!nav) return;
      const st = useTourStore.getState();
      if (st.walkVilla !== v.villaNumber) st.setWalkVilla(v.villaNumber);
      r.nav = nav;
      // the ground-floor spot inside the main door, looking into the living room
      const g = nav.pose('g');
      const feetY = nav.groundY(g.eye[0], g.eye[2], g.eye[1] - 1.6);
      rigEvents.goTo(new Vector3(g.eye[0], feetY, g.eye[2]), new Vector3(g.look[0], feetY, g.look[2]));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walls, data]);

  // North snap
  useEffect(() => {
    const r = rig.current;
    if (northSnapNonce === r.lastNorthNonce) return;
    r.lastNorthNonce = northSnapNonce;
    if (r.mode === 'walk') {
      const twoPi = Math.PI * 2;
      r.walk.snapHeading = Math.round(r.walk.heading / twoPi) * twoPi;
      return;
    }
    if (r.mode === 'aerial') northUp();
  }, [northSnapNonce]);

  // ---------------------------------------------------------------------------------------------
  // eye-level input: drag to look, wheel = lens zoom (scroll out to leave), keys, Esc
  // ---------------------------------------------------------------------------------------------
  useEffect(() => {
    const el = gl.domElement;
    const r = rig.current;
    const w = r.walk;

    // drag turns the scene with the pointer (grab-and-turn, as in the reference); two fingers pinch the lens
    const onPointerDown = (e: PointerEvent) => {
      if (r.mode !== 'walk') return;
      w.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (w.pointers.size === 2) {
        const [p1, p2] = [...w.pointers.values()];
        w.pinch = { d: Math.hypot(p1[0] - p2[0], p1[1] - p2[1]), fov: w.fov };
        w.dragging = false;
        return;
      }
      w.dragging = true;
      w.lastX = e.clientX;
      w.lastY = e.clientY;
      w.lastMoveT = performance.now();
      w.vHeading = 0;
      w.vPitch = 0;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (r.mode !== 'walk') return;
      if (w.pointers.has(e.pointerId)) w.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (w.pinch && w.pointers.size === 2) {
        const [p1, p2] = [...w.pointers.values()];
        const want = (w.pinch.fov * w.pinch.d) / Math.max(20, Math.hypot(p1[0] - p2[0], p1[1] - p2[1]));
        if (want > 108) {
          w.pinch = null;
          w.pointers.clear();
          toMap();
          return;
        }
        w.fov = MathUtils.clamp(want, FOV_MIN, FOV_MAX);
        return;
      }
      if (!w.dragging) return;
      const dx = e.clientX - w.lastX;
      const dy = e.clientY - w.lastY;
      w.lastX = e.clientX;
      w.lastY = e.clientY;
      const now = performance.now();
      const ms = Math.max(8, now - w.lastMoveT);
      w.lastMoveT = now;
      const k = (w.fov / 70) * (e.pointerType === 'touch' ? 0.0062 : 0.0048);
      w.heading -= dx * k;
      w.pitch = MathUtils.clamp(w.pitch + dy * k, -1.35, 1.35);
      w.vHeading = ((-dx * k) / ms) * 1000;
      w.vPitch = ((dy * k) / ms) * 1000;
      if (Math.abs(dx) + Math.abs(dy) > 0) {
        w.snapHeading = null;
        w.glide = null;
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      w.pointers.delete(e.pointerId);
      if (w.pointers.size < 2) w.pinch = null;
      // released after holding still: no fling
      if (performance.now() - w.lastMoveT > 80) {
        w.vHeading = 0;
        w.vPitch = 0;
      }
      w.dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      if (r.mode !== 'walk') return;
      e.preventDefault();
      w.fov = MathUtils.clamp(w.fov * Math.exp(e.deltaY * 0.0012), FOV_MIN, FOV_MAX);
      if (e.deltaY > 0 && w.fov >= FOV_MAX - 0.1) {
        w.outAcc += e.deltaY;
        if (w.outAcc > 160) {
          w.outAcc = 0;
          toMap();
        } else if (performance.now() - w.lastHint > 4000) {
          w.lastHint = performance.now();
          useTourStore.getState().showToast('Scroll out once more to go back to the map');
        }
      } else if (e.deltaY < 0) w.outAcc = 0;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping()) return;
      const st = useTourStore.getState();
      if (e.key === 'Escape' && !e.defaultPrevented && r.mode === 'walk' && st.selectedVilla == null && st.activeModal == null) {
        toMap();
        return;
      }
      if (r.mode !== 'walk' && r.mode !== 'toWalk') return;
      if (e.code.startsWith('Arrow')) e.preventDefault();
      w.keys.add(e.code);
      w.route = [];
    };
    const onKeyUp = (e: KeyboardEvent) => {
      w.keys.delete(e.code);
    };
    const onBlur = () => {
      w.keys.clear();
      w.dragging = false;
    };

    el.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      el.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl]);

  // ---------------------------------------------------------------------------------------------
  // per-frame driver (eye level and transitions; the map drives aerial frames)
  // ---------------------------------------------------------------------------------------------
  useFrame((_, rawDt) => {
    const r = rig.current;
    if (r.mode === 'aerial') return;
    const dt = Math.min(rawDt, 0.1);

    if (r.flight) {
      const f = r.flight;
      const done = stepFlight(f, dt, _pos, _tgt);
      const k = easeInOutCubic(f.elapsed / f.duration);
      setPerspective(MathUtils.lerp(r.fovFrom, r.fovTo, k));
      camera.up.set(0, 1, 0);
      camera.position.copy(_pos);
      camera.lookAt(_tgt);
      if (done) {
        r.flight = null;
        f.onDone?.();
      }
      return;
    }

    updateWalk(dt);
    setPerspective(r.walk.fov);
    walkShot(_pos, _tgt);
    camera.up.set(0, 1, 0);
    camera.position.copy(_pos);
    camera.lookAt(_tgt);

    // room / floor name for the walk bar
    if (++r.frame % 6 === 0) {
      const room = r.nav && r.nav.contains(r.walk.pos.x, r.walk.pos.z) ? r.nav.room(r.walk.pos) : null;
      useTourStore.getState().setWalkRoom(room);
      // walked up to a villa's front door: open up its interior (walk in through the door)
      if (r.mode === 'walk' && !r.walk.route.length && !(r.nav && r.nav.contains(r.walk.pos.x, r.walk.pos.z))) {
        const near = frontDoorVilla(r.walk.pos);
        if (near && near.villa !== r.nav?.villa) {
          const cur = r.nav ? r.nav.frontDoor.distanceTo(_a.set(r.walk.pos.x, 0, r.walk.pos.z)) : Infinity;
          if (near.d < cur - 1.5) {
            r.nav = near.nav;
            useTourStore.getState().setWalkVilla(near.villa.villaNumber);
          }
        }
      }
      // strolled well away from the visited villa: back to a plain street walk
      if (r.nav && !r.walk.route.length) {
        const [vx, vz] = r.nav.villa.positionXZ;
        if (Math.hypot(r.walk.pos.x - vx, r.walk.pos.z - vz) > 45) {
          r.nav = null;
          useTourStore.getState().setWalkVilla(null);
        }
      }
    }
  }, -2);

  function updateWalk(dt: number) {
    const r = rig.current;
    const w = r.walk;
    const k = w.keys;
    const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const strafe = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const turn = (k.has('ArrowRight') || k.has('KeyE') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyQ') ? 1 : 0);
    if (turn) {
      w.heading += turn * TURN_SPEED * dt;
      w.snapHeading = null;
    }
    // drag fling
    if (!w.dragging && (Math.abs(w.vHeading) > 0.002 || Math.abs(w.vPitch) > 0.002)) {
      w.heading += w.vHeading * dt;
      w.pitch = MathUtils.clamp(w.pitch + w.vPitch * dt, -1.35, 1.35);
      const decay = Math.exp(-dt * 5);
      w.vHeading *= decay;
      w.vPitch *= decay;
    }
    // click-to-go glide (any key takes over)
    if (w.glide) {
      if (k.size) w.glide = null;
      else {
        const g = w.glide;
        const gx = w.pos.x;
        const gz = w.pos.z;
        g.t = Math.min(1, g.t + dt / g.dur);
        const e = 1 - Math.pow(1 - g.t, 3);
        w.pos.x = MathUtils.lerp(g.from.x, g.to.x, e);
        w.pos.z = MathUtils.lerp(g.from.z, g.to.z, e);
        w.vel.set(0, 0);
        if (g.t >= 1) w.glide = null;
        collide(w.pos, obstacles, useTourStore.getState().walkVilla);
        stopAtWalls(gx, gz, w.pos, walls, WALL_CLEARANCE);
        w.pos.y += (0 - w.pos.y) * Math.min(1, dt * 14);
        return;
      }
    }
    const nav = r.nav;
    const indoors = !!nav && nav.contains(w.pos.x, w.pos.z);
    const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? SPRINT_SPEED : indoors ? NEAR_VILLA_SPEED : WALK_SPEED;
    const fx = Math.sin(w.heading);
    const fz = -Math.cos(w.heading);
    const rx = Math.cos(w.heading);
    const rz = Math.sin(w.heading);
    let vx = fx * fwd + rx * strafe;
    let vz = fz * fwd + rz * strafe;
    const len = Math.hypot(vx, vz);
    if (len > 1) {
      vx /= len;
      vz /= len;
    }
    vx *= speed;
    vz *= speed;

    // click-path (through doors / up the stairs)
    if (!fwd && !strafe && w.route.length) {
      const next = w.route[0];
      const gx = next.x - w.pos.x;
      const gz = next.z - w.pos.z;
      const d = Math.hypot(gx, gz);
      // pass waypoints on the way (stop exactly only at the last one)
      if (d < (w.route.length > 1 ? 0.3 : 0.06)) {
        w.route.shift();
      } else {
        // ease out only towards the end of the whole route (not at every waypoint on the way)
        let rest = d;
        for (let i = 1; i < w.route.length; i++) rest += Math.hypot(w.route[i].x - w.route[i - 1].x, w.route[i].z - w.route[i - 1].z);
        const s = Math.min(indoors ? ROUTE_SPEED : WALK_SPEED * 1.4, rest * 3);
        vx = (gx / d) * s;
        vz = (gz / d) * s;
        // face the way we walk unless a final heading is pending
        if (w.route.length > 1 || w.snapHeading == null) {
          const want = Math.atan2(gx, -gz);
          let dh = want - w.heading;
          dh = Math.atan2(Math.sin(dh), Math.cos(dh));
          w.heading += dh * Math.min(1, dt * 5);
        }
      }
    }
    if (w.snapHeading != null && !w.route.length) {
      let dh = w.snapHeading - w.heading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      w.heading += dh * Math.min(1, dt * 6);
      if (Math.abs(dh) < 0.002) w.snapHeading = null;
    }

    w.vel.x = MathUtils.damp(w.vel.x, vx, 9, dt);
    w.vel.y = MathUtils.damp(w.vel.y, vz, 9, dt);
    const sx = w.pos.x;
    const sz = w.pos.z;
    w.pos.x += w.vel.x * dt;
    w.pos.z += w.vel.y * dt;
    const visited = useTourStore.getState().walkVilla;
    collide(w.pos, obstacles, visited);
    stopAtWalls(sx, sz, w.pos, walls, WALL_CLEARANCE);
    if (nav && nav.contains(w.pos.x, w.pos.z)) {
      nav.collide(w.pos, !w.route.length);
      const gy = nav.groundY(w.pos.x, w.pos.z, w.pos.y);
      w.pos.y += (gy - w.pos.y) * Math.min(1, dt * 14);
    } else {
      w.pos.y += (0 - w.pos.y) * Math.min(1, dt * 14);
    }
    w.pos.x = MathUtils.clamp(w.pos.x, bounds.walkMin.x, bounds.walkMax.x);
    w.pos.z = MathUtils.clamp(w.pos.z, bounds.walkMin.y, bounds.walkMax.y);
  }

  /** the villa whose front door the walker is nearest to, within reach */
  function frontDoorVilla(pos: Vector3): { villa: VillaRecord; nav: InteriorNav; d: number } | null {
    let best: { villa: VillaRecord; nav: InteriorNav; d: number } | null = null;
    for (const v of data.villas) {
      const [vx, vz] = v.positionXZ;
      if (Math.hypot(pos.x - vx, pos.z - vz) > DOOR_REACH + 14) continue;
      const nav = getInteriorNav(v);
      if (!nav) continue;
      const d = Math.hypot(pos.x - nav.frontDoor.x, pos.z - nav.frontDoor.z);
      if (d > DOOR_REACH) continue;
      // in front of the house, not beside or behind it
      const fx = Math.sin(v.rotationY);
      const fz = Math.cos(v.rotationY);
      if ((pos.x - vx) * fx + (pos.z - vz) * fz < v.footprintXZ[1] / 2 - 2) continue;
      if (!best || d < best.d) best = { villa: v, nav, d };
    }
    return best;
  }

  // ---------------------------------------------------------------------------------------------
  // publish camera state — compass, sceneBus
  // ---------------------------------------------------------------------------------------------
  useFrame(() => {
    const r = rig.current;
    if (r.mode !== 'aerial') {
      _dir.set(0, 0, -1).applyQuaternion(camera.quaternion);
      sceneBus.controlsTarget.copy(camera.position).addScaledVector(_dir, 1);
    }
    sceneBus.cameraPosition.copy(camera.position);
    sceneBus.cameraDistance = camera.position.distanceTo(sceneBus.controlsTarget);
    sceneBus.transitioning = r.flight != null;

    camera.getWorldDirection(_dir);
    _up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const hx = _dir.x + _up.x;
    const hz = _dir.z + _up.z;
    if (Math.abs(hx) + Math.abs(hz) > 1e-5) useTourStore.getState().setCompassHeading(headingFromForward(hx, hz));
  });

  // ---------------------------------------------------------------------------------------------
  // ground: click to walk there (eye level), double-click to go down to eye level (aerial 3D)
  // ---------------------------------------------------------------------------------------------
  const onGroundClick = (e: ThreeEvent<MouseEvent>) => {
    if (rig.current.mode !== 'walk' || e.delta > 4) return;
    e.stopPropagation();
    rigEvents.walkTo(new Vector3(e.point.x, 0, e.point.z));
  };
  const onGroundDoubleClick = (e: ThreeEvent<MouseEvent>) => {
    if (rig.current.mode !== 'aerial' || !is3D()) return;
    e.stopPropagation();
    camera.getWorldDirection(_dir);
    let dx = _dir.x;
    let dz = _dir.z;
    if (Math.hypot(dx, dz) < 1e-3) [dx, dz] = bearingDir(mapView.map?.getBearing() ?? 0);
    useTourStore.getState().eyeAt([e.point.x, e.point.z], [dx, dz]);
  };

  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.02} visible={false} onClick={onGroundClick} onDoubleClick={onGroundDoubleClick}>
      <planeGeometry args={[4000, 4000]} />
      <meshBasicMaterial />
    </mesh>
  );
}

/** Eye-level pose of a named street-walk start point. */
function walkPointPose(p: WalkPoint): EyePose {
  const h = (p.headingDeg * Math.PI) / 180;
  const [x, z] = p.position;
  return { eye: [x, EYE, z], look: [x + Math.sin(h) * 10, EYE - 0.04 * 10, z - Math.cos(h) * 10], fov: WALK_FOV };
}


