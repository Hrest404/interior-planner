// Одноразовый осмотр скачанных моделей Poly Haven: габариты, треугольники, текстуры.
import { NodeIO } from '@gltf-transform/core';
import { getBounds } from '@gltf-transform/functions';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];
const io = new NodeIO();
for (const id of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
  const dir = join(root, id);
  const f = readdirSync(dir).find((n) => n.endsWith('.gltf'));
  const doc = await io.read(join(dir, f));
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  const b = getBounds(scene);
  let tris = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
  const size = b.max.map((v, i) => v - b.min[i]);
  console.log(id.padEnd(28), 'size(m)', size.map((v) => v.toFixed(3)).join('x'), 'min', b.min.map((v) => v.toFixed(2)).join(','), 'tris', Math.round(tris),
    'mats', doc.getRoot().listMaterials().length, 'tex', doc.getRoot().listTextures().map((t) => t.getMimeType().split('/')[1]).join('/'));
}
