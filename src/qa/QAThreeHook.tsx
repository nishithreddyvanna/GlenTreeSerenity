import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';

/** Dev-only: hands the R3F scene / camera / renderer to the QA scripts (src/qa/houseWalker.ts). */
export function QAThreeHook() {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    (window as unknown as { __three: unknown }).__three = { scene, camera, gl };
  }, [scene, camera, gl]);
  return null;
}
