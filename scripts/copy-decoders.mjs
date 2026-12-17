// Copies the Draco + Basis (KTX2) decoders shipped with three.js into /public so
// GLTF/KTX2 loaders work fully offline on localhost.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('node_modules/three/examples/jsm/libs');
const jobs = [
  ['draco', ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js']],
  ['basis', ['basis_transcoder.js', 'basis_transcoder.wasm']],
];
for (const [dir, files] of jobs) {
  const dest = path.resolve('public', dir);
  fs.mkdirSync(dest, { recursive: true });
  for (const f of files) {
    const src = path.join(root, dir, f);
    if (!fs.existsSync(src)) {
      console.warn(`[decoders] missing ${src}`);
      continue;
    }
    fs.copyFileSync(src, path.join(dest, f));
  }
  console.log(`[decoders] ${dir} → public/${dir}`);
}
