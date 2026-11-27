// Измерение GLB без зависимостей: габариты (с учётом трансформаций узлов), треугольники,
// материалы, текстуры, расширения. Запуск: node scripts/measure-model.mjs <file.glb> [...]
import { readFileSync, statSync } from 'node:fs';

function readGlbJson(path) {
  const buf = readFileSync(path);
  if (buf.toString('ascii', 0, 4) !== 'glTF') throw new Error(`${path}: не GLB`);
  const jsonLen = buf.readUInt32LE(12);
  if (buf.toString('ascii', 16, 20) !== 'JSON') throw new Error(`${path}: нет JSON-чанка`);
  return JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
}

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const r = Array.from({ length: 16 }, () => 0);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++)
    for (let k = 0; k < 4; k++) r[c * 4 + row] += a[k * 4 + row] * b[c * 4 + k];
  return r;
}
function trs(node) {
  if (node.matrix) return node.matrix;
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}
function apply(m, [x, y, z]) {
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
}

export function measure(path) {
  const g = readGlbJson(path);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let triangles = 0;
  const visit = (idx, parent) => {
    const node = g.nodes[idx];
    const m = mul(parent, trs(node));
    if (node.mesh !== undefined) {
      for (const prim of g.meshes[node.mesh].primitives) {
        const acc = g.accessors[prim.attributes.POSITION];
        const count = prim.indices !== undefined ? g.accessors[prim.indices].count : acc.count;
        if ((prim.mode ?? 4) === 4) triangles += count / 3;
        const [a, b] = [acc.min, acc.max];
        for (const corner of [[a[0], a[1], a[2]], [a[0], a[1], b[2]], [a[0], b[1], a[2]], [a[0], b[1], b[2]],
          [b[0], a[1], a[2]], [b[0], a[1], b[2]], [b[0], b[1], a[2]], [b[0], b[1], b[2]]]) {
          const p = apply(m, corner);
          for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]); }
        }
      }
    }
    for (const c of node.children ?? []) visit(c, m);
  };
  const scene = g.scenes[g.scene ?? 0];
  for (const n of scene.nodes) visit(n, I);
  return {
    file: path,
    bytes: statSync(path).size,
    size: max.map((v, i) => +(v - min[i]).toFixed(4)),
    min: min.map((v) => +v.toFixed(4)),
    max: max.map((v) => +v.toFixed(4)),
    triangles,
    meshes: g.meshes.length,
    materials: (g.materials ?? []).map((m) => m.name ?? '(без имени)'),
    textures: (g.images ?? []).map((im) => im.mimeType ?? im.uri),
    extensions: g.extensionsUsed ?? [],
    generator: g.asset?.generator ?? null,
  };
}

if (process.argv[1]?.endsWith('measure-model.mjs')) {
  for (const p of process.argv.slice(2)) console.log(JSON.stringify(measure(p), null, 2));
}
