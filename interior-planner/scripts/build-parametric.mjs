// Собственные параметрические модели каталога (D-20, лицензия — проекта): простые формы из параллелепипедов
// и цилиндров, метры, опора — центр основания, лицевая сторона смотрит в +Z.
// Запуск: node scripts/build-parametric.mjs   (после optimize-polyhaven.mjs)
// Выход: public/models/catalog/own-*.glb и src/catalog/measured.ts (габариты всех моделей каталога).
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { readFileSync, writeFileSync, statSync, mkdirSync } from 'node:fs';

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const C = {
  white: { c: '#f2f2ee', r: 0.35 }, offwhite: { c: '#e6e3dc', r: 0.5 }, wood: { c: '#b98a5b', r: 0.6 }, oak: { c: '#d3b48a', r: 0.65 },
  walnut: { c: '#6b4a32', r: 0.55 }, dark: { c: '#2b2b2e', r: 0.5 }, black: { c: '#16161a', r: 0.35 }, steel: { c: '#b9bcc2', r: 0.3, m: 0.9 },
  chrome: { c: '#d9dce1', r: 0.15, m: 1 }, glass: { c: '#cfe6ee', r: 0.05, a: 0.28 }, mirror: { c: '#cfe0ea', r: 0.08 },
  fabric: { c: '#8a94a3', r: 0.9 }, linen: { c: '#d9d2c3', r: 0.95 }, blue: { c: '#5f7d95', r: 0.9 }, sand: { c: '#c9b79c', r: 0.95 },
  green: { c: '#7e9a7b', r: 0.9 }, lamp: { c: '#fff1cf', r: 0.8, e: true }, tile: { c: '#dfe9ec', r: 0.2 },
};

const linear = (hex) => [1, 3, 5].map((k) => Math.pow(parseInt(hex.slice(k, k + 2), 16) / 255, 2.2)).concat(1);

// ---- геометрия: части объединяются по материалу ----
function box(w, h, d, x, y, z) {
  // y — низ параллелепипеда
  const hx = w / 2;
  const hz = d / 2;
  const p = [];
  const n = [];
  const i = [];
  const face = (nx, ny, nz, vs) => {
    const o = p.length / 3;
    for (const v of vs) {
      p.push(...v);
      n.push(nx, ny, nz);
    }
    i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const x0 = x - hx;
  const x1 = x + hx;
  const y0 = y;
  const y1 = y + h;
  const z0 = z - hz;
  const z1 = z + hz;
  face(0, 0, 1, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
  face(0, 0, -1, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]);
  face(1, 0, 0, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]);
  face(-1, 0, 0, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
  face(0, 1, 0, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]);
  face(0, -1, 0, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
  return { p, n, i };
}

/** Цилиндр: y — низ (ось Y); для осей x и z (x, y, z) — центр. */
function cyl(r, h, x, y, z, axis = 'y', seg = 28) {
  const p = [];
  const n = [];
  const i = [];
  const pt = (a, b, t) => (axis === 'y' ? [x + a, y + t, z + b] : axis === 'z' ? [x + a, y + b, z + t] : [x + t, y + a, z + b]);
  const nm = (a, b, t) => (axis === 'y' ? [a, t, b] : axis === 'z' ? [a, b, t] : [t, a, b]);
  const t0 = axis === 'y' ? 0 : -h / 2;
  const t1 = axis === 'y' ? h : h / 2;
  for (let s = 0; s <= seg; s++) {
    const th = (s / seg) * Math.PI * 2;
    const a = Math.cos(th);
    const b = Math.sin(th);
    p.push(...pt(a * r, b * r, t0), ...pt(a * r, b * r, t1));
    n.push(...nm(a, b, 0), ...nm(a, b, 0));
  }
  for (let s = 0; s < seg; s++) {
    const o = s * 2;
    i.push(o, o + 1, o + 3, o, o + 3, o + 2);
  }
  for (const top of [true, false]) {
    const t = top ? t1 : t0;
    const c = p.length / 3;
    p.push(...pt(0, 0, t));
    n.push(...nm(0, 0, top ? 1 : -1));
    for (let s = 0; s <= seg; s++) {
      const th = (s / seg) * Math.PI * 2;
      p.push(...pt(Math.cos(th) * r, Math.sin(th) * r, t));
      n.push(...nm(0, 0, top ? 1 : -1));
    }
    for (let s = 0; s < seg; s++) i.push(...(top ? [c, c + 2 + s, c + 1 + s] : [c, c + 1 + s, c + 2 + s]));
  }
  return { p, n, i };
}

function sizeOf(g) {
  const min = [1e9, 1e9, 1e9];
  const max = [-1e9, -1e9, -1e9];
  for (let k = 0; k < g.p.length; k += 3) {
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], g.p[k + a]);
      max[a] = Math.max(max[a], g.p[k + a]);
    }
  }
  return { min, max };
}

// ---- предметы (метры) ----
const items = {};
const def = (id, fn) => {
  items[id] = fn;
};
const B = (m, w, h, d, x, y, z) => [m, box(w, h, d, x, y, z)];
const Y = (m, r, h, x, y, z, axis, seg) => [m, cyl(r, h, x, y, z, axis, seg)];

def('bed-double', () => [
  B('wood', 1.6, 0.18, 2.1, 0, 0.12, 0), B('dark', 1.5, 0.12, 2.0, 0, 0, 0),
  B('linen', 1.5, 0.22, 2.0, 0, 0.3, 0.02), B('wood', 1.64, 0.9, 0.08, 0, 0, -1.01),
  B('white', 0.62, 0.12, 0.38, -0.38, 0.52, -0.75), B('white', 0.62, 0.12, 0.38, 0.38, 0.52, -0.75),
  B('blue', 1.52, 0.05, 1.25, 0, 0.5, 0.35),
]);
def('bed-single', () => [
  B('wood', 0.9, 0.18, 2.0, 0, 0.12, 0), B('dark', 0.82, 0.12, 1.92, 0, 0, 0),
  B('linen', 0.82, 0.2, 1.92, 0, 0.3, 0.02), B('wood', 0.92, 0.85, 0.07, 0, 0, -0.965),
  B('white', 0.55, 0.12, 0.35, 0, 0.5, -0.72), B('green', 0.84, 0.05, 1.2, 0, 0.48, 0.3),
]);
const wardrobe = (w, d, h) => () => {
  const parts = [B('oak', w, h, d - 0.02, 0, 0, -0.01), B('offwhite', w - 0.04, h - 0.1, 0.02, 0, 0.05, d / 2 - 0.01)];
  const doors = Math.max(2, Math.round(w / 0.5));
  for (let k = 1; k < doors; k++) parts.push(B('dark', 0.006, h - 0.1, 0.022, -w / 2 + (w * k) / doors, 0.05, d / 2 - 0.009));
  for (let k = 0; k + 1 < doors; k += 2) {
    const cx = -w / 2 + (w * (k + 1)) / doors;
    parts.push(B('steel', 0.016, 0.3, 0.02, cx - 0.04, h * 0.45, d / 2 + 0.01), B('steel', 0.016, 0.3, 0.02, cx + 0.04, h * 0.45, d / 2 + 0.01));
  }
  return parts;
};
def('wardrobe-3', wardrobe(1.5, 0.6, 2.2));
def('wardrobe-hall', wardrobe(1.0, 0.4, 2.1));
def('desk', () => [
  B('oak', 1.2, 0.03, 0.6, 0, 0.72, 0), B('white', 0.04, 0.72, 0.56, -0.56, 0, 0), B('white', 0.04, 0.72, 0.56, 0.56, 0, 0),
  B('white', 1.08, 0.5, 0.02, 0, 0.2, -0.28), B('oak', 0.4, 0.2, 0.5, 0.34, 0.5, 0), B('steel', 0.1, 0.012, 0.015, 0.34, 0.62, 0.26),
]);
const baseCab = (w, extra) => () => {
  const p = [B('dark', w, 0.08, 0.56, 0, 0, -0.02), B('offwhite', w, 0.73, 0.6, 0, 0.08, 0), B('wood', w, 0.04, 0.6, 0, 0.81, 0)];
  const dw = w > 0.7 ? 2 : 1;
  for (let k = 0; k < dw; k++) {
    const cx = -w / 2 + (w * (k + 0.5)) / dw;
    p.push(B('white', w / dw - 0.01, 0.7, 0.02, cx, 0.1, 0.29), B('steel', 0.1, 0.012, 0.015, cx, 0.72, 0.31));
  }
  return p.concat(extra ?? []);
};
def('kitchen-base', baseCab(0.6));
def('kitchen-sink', baseCab(0.8, [B('steel', 0.5, 0.012, 0.4, -0.08, 0.85, 0), Y('chrome', 0.012, 0.2, 0.17, 0.85, -0.22, 'y'), B('chrome', 0.02, 0.02, 0.12, 0.17, 1.03, -0.17)]));
def('kitchen-wall', () => [
  B('offwhite', 0.6, 0.7, 0.35, 0, 0, 0), B('white', 0.29, 0.66, 0.02, -0.15, 0.02, 0.17), B('white', 0.29, 0.66, 0.02, 0.15, 0.02, 0.17),
  B('steel', 0.012, 0.12, 0.015, -0.03, 0.1, 0.19), B('steel', 0.012, 0.12, 0.015, 0.03, 0.1, 0.19),
]);
def('fridge', () => [
  B('white', 0.6, 1.85, 0.62, 0, 0, -0.015), B('offwhite', 0.58, 0.55, 0.03, 0, 1.25, 0.31), B('offwhite', 0.58, 1.2, 0.03, 0, 0.02, 0.31),
  B('steel', 0.02, 0.35, 0.03, 0.22, 1.35, 0.34), B('steel', 0.02, 0.5, 0.03, 0.22, 0.55, 0.34),
]);
def('stove', () => [
  B('white', 0.6, 0.85, 0.6, 0, 0, 0), B('black', 0.6, 0.012, 0.6, 0, 0.85, 0),
  Y('dark', 0.08, 0.012, -0.14, 0.86, -0.13, 'y'), Y('dark', 0.06, 0.012, 0.14, 0.86, -0.13, 'y'),
  Y('dark', 0.06, 0.012, -0.14, 0.86, 0.14, 'y'), Y('dark', 0.08, 0.012, 0.14, 0.86, 0.14, 'y'),
  B('black', 0.5, 0.4, 0.02, 0, 0.2, 0.3), B('steel', 0.46, 0.02, 0.03, 0, 0.64, 0.325),
]);
def('bathtub', () => [
  B('white', 1.7, 0.58, 0.06, 0, 0, 0.345), B('white', 1.7, 0.58, 0.06, 0, 0, -0.345), B('white', 0.06, 0.58, 0.63, -0.82, 0, 0), B('white', 0.06, 0.58, 0.63, 0.82, 0, 0),
  B('white', 1.58, 0.14, 0.63, 0, 0, 0), B('tile', 1.58, 0.01, 0.63, 0, 0.14, 0), Y('chrome', 0.014, 0.12, 0.7, 0.58, -0.3, 'y'),
]);
def('toilet', () => [
  B('white', 0.38, 0.38, 0.2, 0, 0.4, -0.29), B('white', 0.34, 0.4, 0.46, 0, 0, 0.1), B('offwhite', 0.38, 0.04, 0.46, 0, 0.4, 0.12),
  B('white', 0.36, 0.03, 0.44, 0, 0.44, 0.13), Y('chrome', 0.02, 0.01, 0.12, 0.78, -0.29, 'y'),
]);
def('vanity', () => [
  B('wood', 0.6, 0.72, 0.46, 0, 0, 0), B('white', 0.6, 0.04, 0.46, 0, 0.72, 0), B('tile', 0.4, 0.012, 0.3, 0, 0.76, 0.03),
  Y('chrome', 0.012, 0.18, 0, 0.76, -0.17, 'y'), B('chrome', 0.02, 0.02, 0.1, 0, 0.94, -0.12),
  B('dark', 0.56, 0.01, 0.02, 0, 0.5, 0.231), B('steel', 0.1, 0.012, 0.015, 0, 0.6, 0.235),
]);
def('handbasin', () => [
  B('white', 0.4, 0.14, 0.3, 0, 0, 0), B('tile', 0.32, 0.02, 0.2, 0, 0.14, 0.03), B('chrome', 0.02, 0.1, 0.02, 0, 0.14, -0.1), B('chrome', 0.02, 0.02, 0.09, 0, 0.22, -0.06),
]);
def('washer', () => [
  B('white', 0.6, 0.85, 0.55, 0, 0, 0), B('dark', 0.56, 0.1, 0.01, 0, 0.74, 0.276), Y('steel', 0.22, 0.02, 0, 0.38, 0.28, 'z'),
  Y('glass', 0.17, 0.025, 0, 0.38, 0.29, 'z'), Y('chrome', 0.015, 0.012, 0.2, 0.79, 0.285, 'z'),
]);
def('shower', () => [
  B('white', 0.9, 0.12, 0.9, 0, 0, 0), B('tile', 0.8, 0.01, 0.8, 0, 0.12, 0),
  B('steel', 0.03, 2.0, 0.03, 0.435, 0, 0.435), B('steel', 0.03, 2.0, 0.03, -0.435, 0, 0.435), B('steel', 0.03, 2.0, 0.03, 0.435, 0, -0.435),
  B('glass', 0.86, 1.88, 0.012, 0, 0.12, 0.435), B('glass', 0.012, 1.88, 0.86, 0.435, 0.12, 0), B('steel', 0.9, 0.03, 0.03, 0, 1.97, 0.435),
  Y('chrome', 0.1, 0.01, 0, 1.9, -0.3, 'y'),
]);
def('bath-cabinet', () => [
  B('white', 0.4, 1.8, 0.3, 0, 0, 0), B('offwhite', 0.38, 0.85, 0.02, 0, 0.9, 0.151), B('offwhite', 0.38, 0.8, 0.02, 0, 0.05, 0.151),
  B('steel', 0.012, 0.12, 0.015, 0.15, 1.0, 0.17), B('steel', 0.012, 0.12, 0.015, 0.15, 0.7, 0.17),
]);
def('mirror', () => [B('dark', 0.6, 0.8, 0.025, 0, 0, 0), B('mirror', 0.54, 0.74, 0.01, 0, 0.03, 0.013)]);
def('tv', () => [B('black', 1.2, 0.7, 0.04, 0, 0, 0), B('dark', 1.16, 0.66, 0.01, 0, 0.02, 0.02)]);
def('hooks', () => [
  B('walnut', 0.6, 0.12, 0.02, 0, 0.06, 0),
  ...[-0.22, -0.073, 0.073, 0.22].flatMap((x) => [Y('steel', 0.008, 0.06, x, 0.1, 0.05, 'z'), Y('steel', 0.016, 0.01, x, 0.1, 0.085, 'z')]),
]);
def('floor-lamp', () => [Y('black', 0.15, 0.025, 0, 0, 0, 'y'), Y('black', 0.011, 1.3, 0, 0.025, 0, 'y'), Y('lamp', 0.17, 0.3, 0, 1.3, 0, 'y')]);
def('table-lamp', () => [Y('walnut', 0.08, 0.03, 0, 0, 0, 'y'), Y('walnut', 0.012, 0.22, 0, 0.03, 0, 'y'), Y('lamp', 0.125, 0.2, 0, 0.25, 0, 'y')]);
def('ceiling-lamp', () => [Y('white', 0.06, 0.04, 0, 0.21, 0, 'y'), Y('white', 0.008, 0.12, 0, 0.1, 0, 'y'), Y('lamp', 0.25, 0.1, 0, 0, 0, 'y')]);
def('sconce', () => [
  B('dark', 0.1, 0.24, 0.02, 0, 0.02, -0.05), B('black', 0.02, 0.02, 0.06, 0, 0.12, -0.01), Y('lamp', 0.045, 0.16, 0, 0.1, 0.015, 'y'),
]);
def('chandelier-classic', () => [
  Y('white', 0.05, 0.04, 0, 0.56, 0, 'y'), Y('steel', 0.006, 0.22, 0, 0.34, 0, 'y'), Y('walnut', 0.05, 0.06, 0, 0.28, 0, 'y'),
  Y('steel', 0.008, 0.5, 0, 0.3, 0, 'x'), Y('steel', 0.008, 0.5, 0, 0.3, 0, 'z'),
  Y('lamp', 0.035, 0.1, 0.25, 0.31, 0, 'y'), Y('lamp', 0.035, 0.1, -0.25, 0.31, 0, 'y'),
  Y('lamp', 0.035, 0.1, 0, 0.31, 0.25, 'y'), Y('lamp', 0.035, 0.1, 0, 0.31, -0.25, 'y'), Y('lamp', 0.04, 0.12, 0, 0.34, 0, 'y'),
]);
def('chandelier-round', () => [
  Y('white', 0.05, 0.03, 0, 0.27, 0, 'y'), Y('chrome', 0.006, 0.12, 0, 0.15, 0, 'y'), Y('chrome', 0.25, 0.015, 0, 0.14, 0, 'y'), Y('lamp', 0.24, 0.06, 0, 0.08, 0, 'y'),
]);
def('plafond', () => [Y('white', 0.175, 0.04, 0, 0.1, 0, 'y'), Y('lamp', 0.16, 0.1, 0, 0, 0, 'y')]);
def('rug', () => [B('sand', 2.0, 0.01, 1.4, 0, 0, 0), B('blue', 1.7, 0.012, 1.1, 0, 0, 0)]);

mkdirSync('public/models/catalog', { recursive: true });
const measured = JSON.parse(readFileSync('scripts/out/catalog-manifest.json', 'utf8'));
for (const [id, build] of Object.entries(items)) {
  const doc = new Document();
  const buf = doc.createBuffer();
  const scene = doc.createScene(id);
  const node = doc.createNode(id);
  scene.addChild(node);
  const mesh = doc.createMesh(id);
  node.setMesh(mesh);
  const byMat = new Map();
  for (const [m, g] of build()) {
    if (!byMat.has(m)) byMat.set(m, { p: [], n: [], i: [] });
    const t = byMat.get(m);
    const o = t.p.length / 3;
    t.p.push(...g.p);
    t.n.push(...g.n);
    t.i.push(...g.i.map((k) => k + o));
  }
  const all = { p: [] };
  for (const [m, g] of byMat) {
    const d = C[m];
    const mat = doc.createMaterial(m).setBaseColorFactor(linear(d.c)).setRoughnessFactor(d.r).setMetallicFactor(d.m ?? 0);
    if (d.a) {
      const bc = mat.getBaseColorFactor();
      mat.setAlphaMode('BLEND').setBaseColorFactor([bc[0], bc[1], bc[2], d.a]).setDoubleSided(true);
    }
    if (d.e) mat.setEmissiveFactor([1, 0.89, 0.66]);
    const pos = doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.p)).setBuffer(buf);
    const nor = doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.n)).setBuffer(buf);
    const idx = doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(g.i)).setBuffer(buf);
    mesh.addPrimitive(doc.createPrimitive().setAttribute('POSITION', pos).setAttribute('NORMAL', nor).setIndices(idx).setMaterial(mat));
    all.p.push(...g.p);
  }
  const { min, max } = sizeOf(all);
  await doc.transform(prune(), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const file = `public/models/catalog/own-${id}.glb`;
  await io.write(file, doc);
  measured[`own-${id}`] = { min, max, afterBytes: statSync(file).size };
  console.log(id.padEnd(16), max.map((v, k) => ((v - min[k]) * 100).toFixed(1)).join(' x '), 'см', (statSync(file).size / 1024).toFixed(0), 'КБ');
}
const r = (v) => Math.round(v * 10000) / 10000;
const out =
  '// Сгенерировано scripts/build-parametric.mjs: габариты моделей каталога в метрах (до нормализации), оси файла.\n' +
  'export const measured: Record<string, { min: [number, number, number]; max: [number, number, number]; kb: number }> = {\n' +
  Object.entries(measured)
    .map(([id, m]) => `  '${id}': { min: [${m.min.map(r).join(', ')}], max: [${m.max.map(r).join(', ')}], kb: ${Math.round(m.afterBytes / 1024)} },`)
    .join('\n') +
  '\n};\n';
writeFileSync('src/catalog/measured.ts', out);
