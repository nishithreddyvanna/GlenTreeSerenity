import { useRef } from 'react';
import { HalfFloatType } from 'three';
import { useFrame } from '@react-three/fiber';
import { Bloom, EffectComposer, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode, type BloomEffect } from 'postprocessing';
import { useTourStore } from '../store/useTourStore';
import { sharedUniforms } from './materials/archMaterials';

/**
 * HDR post chain (only when graphics.postProcessing): selective Bloom (threshold ≈ 1, so only
 * emissive signage / lit glazing / lamps bloom; strength rises with the dusk lightsFactor),
 * ACES tone mapping (EffectComposer disables renderer tone mapping while mounted, so there is
 * no double tone mapping and exposure still comes from gl.toneMappingExposure), a faint
 * vignette and SMAA. Disabled → renders nothing and the renderer's own ACES path is used.
 */
export function PostProcessingRig() {
  const enabled = useTourStore((s) => s.graphics.postProcessing);
  const bloomEnabled = useTourStore((s) => s.graphics.bloomEnabled);
  const smaaEnabled = useTourStore((s) => s.graphics.smaaEnabled);
  const bloomRef = useRef<BloomEffect>(null);

  useFrame(() => {
    const b = bloomRef.current;
    if (!b) return;
    const k = sharedUniforms.uLights.value;
    b.intensity = 0.32 + 0.95 * k;
    b.luminanceMaterial.threshold = 1.2 - 0.25 * k;
  });

  if (!enabled) return null;
  return (
    <EffectComposer multisampling={smaaEnabled ? 0 : 4} frameBufferType={HalfFloatType}>
      {bloomEnabled ? <Bloom ref={bloomRef} mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.2} intensity={0.35} radius={0.72} /> : <></>}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.32} darkness={0.3} eskil={false} />
      {smaaEnabled ? <SMAA /> : <></>}
    </EffectComposer>
  );
}
