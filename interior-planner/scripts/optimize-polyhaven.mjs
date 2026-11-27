// Конвейер ассетов (задача 13.2–13.3): glTF Poly Haven -> один GLB на предмет.
// Шаги: dedup, prune, weld, текстуры до 1024 px в WebP, квантование и сжатие meshopt.
// Выход: public/models/catalog/<id>.glb и scripts/out/catalog-manifest.json (габариты исходника, вес до/после).
// Запуск: node scripts/optimize-polyhaven.mjs assets-src/polyhaven public/models/catalog
import { NodeIO } from '@gltf-transform/core';
import { EXTTextureWebP, KHRMeshQuantization, EXTMeshoptCompression, ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, quantize, textureCompress, getBounds, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [src, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptDecoder,
});
void EXTTextureWebP; void KHRMeshQuantization; void EXTMeshoptCompression;

const dirSize = (dir) => readdirSync(dir, { withFileTypes: true }).reduce(
  (s, e) => s + (e.isDirectory() ? dirSize(join(dir, e.name)) : statSync(join(dir, e.name)).size), 0);

const manifest = {};
for (const id of readdirSync(src, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
  const dir = join(src, id);
  const doc = await io.read(join(dir, readdirSync(dir).find((n) => n.endsWith('.gltf'))));
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  const b = getBounds(scene);
  await doc.transform(
    dedup(), prune(), weld(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 80 }),
    quantize(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  const file = join(out, `${id}.glb`);
  await io.write(file, doc);
  manifest[id] = { min: b.min, max: b.max, beforeBytes: dirSize(dir), afterBytes: statSync(file).size };
  console.log(id.padEnd(28), (manifest[id].beforeBytes / 1e6).toFixed(2), '->', (manifest[id].afterBytes / 1e6).toFixed(2), 'MB');
}
const tot = Object.values(manifest).reduce((s, m) => [s[0] + m.beforeBytes, s[1] + m.afterBytes], [0, 0]);
console.log('итого', (tot[0] / 1e6).toFixed(1), '->', (tot[1] / 1e6).toFixed(1), 'MB');
mkdirSync('scripts/out', { recursive: true });
writeFileSync('scripts/out/catalog-manifest.json', JSON.stringify(manifest, null, 1));
