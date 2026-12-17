import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useData } from '../lib/data';
import { buildLandmarks } from './arch/landmarks';
import { makeSignageTexture } from './arch/textures';
import { acquireArchMaterials, noRaycast, releaseArchMaterials, sharedUniforms } from './materials/archMaterials';
import { modelOverride } from './ModelLoader';

/**
 * Club Serene (+ pool deck), Veranda Pavilion, security gate, entry arch and the waterfall
 * feature wall. One merged geometry per material: atlas, lit glass, railing glass, signage
 * → 4 draw calls. Landmarks with a /public/models GLB are skipped here (ModelLoader draws them).
 */
export function ClubhousesAndEntry() {
  const data = useData();
  const mats = useMemo(() => acquireArchMaterials(), []);
  useEffect(() => () => releaseArchMaterials(), [mats]);

  const geos = useMemo(
    () =>
      buildLandmarks(data, {
        club: !!modelOverride('club_serene'),
        veranda: !!modelOverride('veranda_pavilion'),
        entrance: !!modelOverride('entrance_feature_wall'),
      }),
    [data],
  );
  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose());
    },
    [geos],
  );

  const sign = useMemo(() => {
    const { texture, redraw } = makeSignageTexture();
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    return { texture, redraw, material };
  }, []);

  // canvas lettering uses the app's web fonts — redraw once they are available
  useEffect(() => {
    let alive = true;
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts) {
      Promise.all([fonts.load('600 64px "Inter Variable"'), fonts.load('300 64px "Inter Variable"'), fonts.load('600 64px "Cormorant Garamond"')])
        .catch(() => undefined)
        .then(() => alive && sign.redraw());
    }
    return () => {
      alive = false;
    };
  }, [sign]);

  useEffect(
    () => () => {
      sign.texture.dispose();
      sign.material.dispose();
    },
    [sign],
  );

  // day: printed lettering; dusk: backlit glow (> 1 so it blooms)
  useFrame(() => {
    const k = 0.92 + 3.4 * sharedUniforms.uLights.value;
    sign.material.color.setRGB(k, k * 0.97, k * 0.92);
  });

  return (
    <group name="clubhouses-and-entry">
      <mesh geometry={geos.opaque} material={mats.arch} castShadow receiveShadow raycast={noRaycast} />
      <mesh geometry={geos.lit} material={mats.lit} receiveShadow raycast={noRaycast} />
      <mesh geometry={geos.rail} material={mats.rail} renderOrder={1} raycast={noRaycast} />
      <mesh geometry={geos.sign} material={sign.material} renderOrder={2} raycast={noRaycast} />
    </group>
  );
}
