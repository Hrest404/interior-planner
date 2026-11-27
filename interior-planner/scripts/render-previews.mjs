// Превью каталога (13.5): скрипт рендерит каждую модель в 256×256 (прозрачный фон) и сохраняет WebP в public/previews.
// Запуск при работающем `npm run dev` (порт 5173): node scripts/render-previews.mjs
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { mkdirSync, statSync } from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:5173';
mkdirSync('public/previews', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 300, height: 300 } });
page.on('pageerror', (e) => console.log('ОШИБКА СТРАНИЦЫ', e.message));
await page.goto(`${base}/scripts/previews/previews.html`);
await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 });
const ids = await page.evaluate(() => window.catalogIds);
let total = 0;
for (const id of ids) {
  const url = await page.evaluate((i) => window.renderPreview(i), id);
  const out = `public/previews/${id}.webp`;
  await sharp(Buffer.from(url.split(',')[1], 'base64')).resize(128, 128).webp({ quality: 82 }).toFile(out);
  total += statSync(out).size;
}
console.log(`превью: ${ids.length}, ${(total / 1024).toFixed(0)} КБ`);
await browser.close();
