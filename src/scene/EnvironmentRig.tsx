import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, Sky } from '@react-three/drei';
import { useTourStore } from '../store/useTourStore';
import { getSunState } from '../lib/sun';
import { sceneBus } from '../lib/sceneBus';
import { sharedUniforms } from './materials/archMaterials';

const SKY_DISTANCE = 4500;
const sunHourNow = () => useTourStore.getState().graphics.sunHour;
const LIGHT_DISTANCE = 650;

/** Sun position for the sky shader: real elevation, but never deeper than −2.5° so dusk keeps a glow. */
function skySunPosition(h: number): THREE.Vector3 {
  const s = getSunState(h);
  const elev = THREE.MathUtils.degToRad(Math.max(s.elevationDeg, -2.5));
  const az = s.azimuthRad;
  // same azimuth convention as lib/sun.ts (east at sunrise, south at noon)
  const horiz = Math.cos(elev);
  const v = new THREE.Vector3(Math.cos(az) * horiz, Math.sin(elev), (Math.sin(az) * 0.85 + 0.15) * horiz);
  return v.normalize();
}

/**
 * Sky, sun (one shadow-casting directional light whose frustum follows the orbit target),
 * hemisphere fill, procedural PMREM environment (Lightformers + sky, no network), fog and
 * exposure — all driven by getSunState(sunHour). Also ticks the shared shader uniforms.
 */
export function EnvironmentRig() {
  const sunHour = useTourStore((s) => s.graphics.sunHour);
  const shadowsEnabled = useTourStore((s) => s.graphics.shadowsEnabled);
  const shadowMapSize = useTourStore((s) => s.graphics.shadowMapSize);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  // sky and fog only at eye level: from the air the satellite map shows through
  const eyeLevel = useTourStore((s) => s.cameraDriver === 'rig');

  const sun = useMemo(() => getSunState(sunHour), [sunHour]);
  // the PMREM capture only re-runs when this quantised hour changes
  const envHour = Math.round(sunHour * 4) / 4;
  const envSun = useMemo(() => getSunState(envHour), [envHour]);
  const envSunPos = useMemo(() => skySunPosition(envHour), [envHour]);
  const skySunPos = useMemo(() => skySunPosition(sunHour), [sunHour]);

  const lightRef = useRef<THREE.DirectionalLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);

  // ---------------------------------------------------------------- fog (owned here)
  const fog = useMemo(() => new THREE.Fog('#dce6ee', 400, 2600), []);
  useLayoutEffect(() => {
    const prev = scene.fog;
    scene.fog = eyeLevel ? fog : null;
    return () => {
      scene.fog = prev;
    };
  }, [scene, fog, eyeLevel]);

  // ---------------------------------------------------------------- shadow map
  useLayoutEffect(() => {
    const light = lightRef.current;
    if (!light) return;
    light.castShadow = shadowsEnabled;
    if (light.shadow.mapSize.x !== shadowMapSize) {
      light.shadow.mapSize.set(shadowMapSize, shadowMapSize);
      if (light.shadow.map) {
        light.shadow.map.dispose();
        light.shadow.map = null;
      }
    }
  }, [shadowsEnabled, shadowMapSize]);

  useEffect(() => {
    const light = lightRef.current;
    return () => {
      light?.shadow.map?.dispose();
    };
  }, []);

  // ---------------------------------------------------------------- per-frame updates
  const state = useMemo(
    () => ({
      halfSize: 0,
      lightView: new THREE.Matrix4(),
      lightViewInv: new THREE.Matrix4(),
      tmp: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      up: new THREE.Vector3(0, 1, 0),
    }),
    [],
  );

  useFrame((frameState) => {
    sharedUniforms.uTime.value = frameState.clock.elapsedTime;
    const s = getSunState(useTourStore.getState().graphics.sunHour);
    sharedUniforms.uLights.value = s.lightsFactor;

    gl.toneMappingExposure = s.exposure * (1 + 0.25 * THREE.MathUtils.smoothstep(sunHourNow(), 18.4, 19.6));

    fog.color.set(s.fogColor);
    const dist = sceneBus.cameraDistance;
    fog.near = Math.max(320, dist * 1.25);
    fog.far = fog.near + 2400;

    const light = lightRef.current;
    if (!light) return;
    light.color.set(s.color);
    light.intensity = s.intensity;

    // frustum size follows zoom (quantised to ~8 % steps to avoid continual reprojection)
    const want = THREE.MathUtils.clamp(dist * 0.85, 55, 430);
    const q = Math.pow(1.08, Math.round(Math.log(want) / Math.log(1.08)));
    const cam = light.shadow.camera;
    if (Math.abs(q - state.halfSize) > 1e-3) {
      state.halfSize = q;
      cam.left = -q;
      cam.right = q;
      cam.top = q;
      cam.bottom = -q;
      cam.near = 10;
      cam.far = LIGHT_DISTANCE + 600;
      cam.updateProjectionMatrix();
      const texel = (2 * q) / light.shadow.mapSize.x;
      light.shadow.bias = -0.00018 - texel * 0.00012;
      light.shadow.normalBias = 0.02 + texel * 0.9;
    }

    // texel-snapped target in light space so shadows don't crawl while panning
    state.dir.set(...s.direction).normalize();
    const target = sceneBus.controlsTarget;
    state.lightView.lookAt(state.tmp.set(0, 0, 0), state.dir.clone().negate(), state.up);
    state.lightViewInv.copy(state.lightView).invert();
    const texel = (2 * state.halfSize) / light.shadow.mapSize.x;
    state.tmp.set(target.x, 0, target.z).applyMatrix4(state.lightViewInv);
    state.tmp.x = Math.round(state.tmp.x / texel) * texel;
    state.tmp.y = Math.round(state.tmp.y / texel) * texel;
    state.tmp.applyMatrix4(state.lightView);
    light.target.position.copy(state.tmp);
    light.position.copy(state.tmp).addScaledVector(state.dir, LIGHT_DISTANCE);
    light.target.updateMatrixWorld();

    const hemi = hemiRef.current;
    if (hemi) {
      hemi.color.set(s.hemiSkyColor);
      hemi.groundColor.set(s.hemiGroundColor);
      // twilight keeps a soft blue fill (night is dusk, never black)
      const nightK = THREE.MathUtils.smoothstep(sunHourNow(), 18.2, 19.4);
      hemi.intensity = s.hemiIntensity * THREE.MathUtils.lerp(0.45, 1.6, nightK);
    }
  });

  // ---------------------------------------------------------------- environment (PMREM, local only)
  const dayK = THREE.MathUtils.clamp((envSun.elevationDeg + 4) / 30, 0, 1);
  const night = 1 - THREE.MathUtils.clamp((envSun.elevationDeg + 6) / 10, 0, 1);
  const envChildren = useMemo(
    () => (
      <>
        <Sky
          distance={450}
          sunPosition={envSunPos}
          turbidity={envSun.skyTurbidity}
          rayleigh={envSun.skyRayleigh}
          mieCoefficient={envSun.skyMieCoefficient}
          mieDirectionalG={envSun.skyMieDirectionalG}
        />
        {/* soft overcast key from above */}
        <Lightformer form="rect" intensity={0.15 + 0.35 * dayK} color="#f4f7ff" position={[0, 80, 0]} rotation-x={Math.PI / 2} scale={[160, 160, 1]} />
        {/* warm sun-side panel (broad glossy highlight on glass) */}
        <Lightformer
          form="rect"
          intensity={0.5 + 1.4 * (1 - dayK) * (1 - night)}
          color={envSun.color}
          position={[envSunPos.x * 120, Math.max(8, envSunPos.y * 120), envSunPos.z * 120]}
          target={[0, 0, 0]}
          scale={[140, 40, 1]}
        />
        {/* cool twilight dome after sunset */}
        <Lightformer form="rect" intensity={1.4 * night} color="#4b5f9a" position={[0, 80, 0]} rotation-x={Math.PI / 2} scale={[220, 220, 1]} />
        {/* ground bounce */}
        <Lightformer form="rect" intensity={0.12 + 0.18 * dayK} color="#7d7458" position={[0, -20, 0]} rotation-x={-Math.PI / 2} scale={[400, 400, 1]} />
      </>
    ),
    [envSun, envSunPos, dayK, night],
  );

  return (
    <>
      {eyeLevel && (
        <Sky
          distance={SKY_DISTANCE}
          sunPosition={skySunPos}
          turbidity={sun.skyTurbidity}
          rayleigh={sun.skyRayleigh}
          mieCoefficient={sun.skyMieCoefficient}
          mieDirectionalG={sun.skyMieDirectionalG}
        />
      )}
      <Environment resolution={256} frames={1} environmentIntensity={0.45 + 0.3 * dayK}>
        {envChildren}
      </Environment>
      <hemisphereLight ref={hemiRef} args={['#cfe3ff', '#6b5a44', 0.8]} />
      <directionalLight ref={lightRef} castShadow={shadowsEnabled} intensity={3} shadow-mapSize={[shadowMapSize, shadowMapSize]} />
    </>
  );
}
