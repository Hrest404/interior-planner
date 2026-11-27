// Вид за окном — Ташкент: снимки из окна (день, ночь) и с улицы в четыре стороны. Одноразовый прогон.
import { chromium } from '@playwright/test';

const shot = process.env.SHOTDIR ?? 'docs/final';
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
p.on('pageerror', (e) => errors.push('PAGE ' + e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
await p.goto('http://localhost:5173/');
await p.locator('label.room-count-option').nth(1).click();
await p.getByLabel('Примерная площадь квартиры, м²').fill('70');
await p.getByRole('button', { name: 'Подобрать схему' }).click();
await p.locator('.scheme-card[data-template-id="2b"]').getByRole('button', { name: 'Выбрать' }).click();
await p.getByRole('button', { name: 'Перейти к интерьеру' }).click();
await p.waitForTimeout(1500);
await p.evaluate(() => window.__planner.nav.goToRoom('living', 'door-hall-living'));
await p.waitForTimeout(800);
await p.screenshot({ path: `${shot}/t0-editor.png` });

await p.getByTestId('walk-toggle').click();
await p.waitForTimeout(1500);
const c = await p.evaluate(() => {
  const a = window.__planner.project.getState().history.present;
  const xs = Object.values(a.vertices).map((v) => v.xCm);
  const zs = Object.values(a.vertices).map((v) => v.zCm);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, z0: Math.min(...zs), x0: Math.min(...xs) };
});
// У окна гостиной (северная стена), взгляд на север.
await p.evaluate(([x, z]) => window.__planner.scene.walkTeleport(x, z, 0), [c.x0 + 240, c.z0 + 120]);
await p.getByRole('button', { name: 'День' }).click({ force: true }).catch(() => {});
await p.evaluate(() => { /* время задаётся кнопками редактора, они скрыты прогулкой */ });
await p.waitForTimeout(900);
await p.screenshot({ path: `${shot}/t1-window-day.png` });

// Ночь: время меняем через хранилище времени (панель редактора скрыта полноэкранной прогулкой).
const setHour = (h) => p.evaluate((hh) => {
  const input = document.querySelector('[data-testid="time-slider"]');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(input, String(hh));
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}, h);
await setHour(22);
await p.waitForTimeout(900);
await p.screenshot({ path: `${shot}/t2-window-night.png` });
await setHour(13);
await p.waitForTimeout(600);

// Улица: на дороге к северу от дома, четыре стороны света.
const yaws = { north: 0, west: Math.PI / 2, south: Math.PI, east: -Math.PI / 2 };
const R = Math.hypot(c.x - c.x0, c.z - c.z0);
for (const [name, yaw] of Object.entries(yaws)) {
  await p.evaluate(([x, z, y]) => window.__planner.scene.walkTeleport(x, z, y), [c.x, c.z - R - 1100, yaw]);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${shot}/t3-street-${name}.png` });
}
await setHour(21);
await p.evaluate(([x, z, y]) => window.__planner.scene.walkTeleport(x, z, y), [c.x, c.z - R - 1100, Math.PI]);
await p.waitForTimeout(900);
await p.screenshot({ path: `${shot}/t4-street-night.png` });
const real = errors.filter((e) => !/Failed to load resource/.test(e));
console.log(real.length ? 'ОШИБКИ: ' + real.slice(0, 5).join(' | ') : 'ошибок страницы и консоли нет');
await b.close();
