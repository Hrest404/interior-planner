// Проверка прогулки: полный экран, прыжок, двери по E, выход на улицу. Одноразовый скрипт.
import { chromium } from '@playwright/test';

const log = (name, ok, detail = '') => console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
const shot = process.env.SHOTDIR;
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
p.on('pageerror', (e) => errors.push('PAGE ' + e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
const ws = () => p.evaluate(() => window.__planner.scene.walkState());
await p.goto('http://localhost:5173/');
await p.locator('label.room-count-option').nth(1).click();
await p.getByLabel('Примерная площадь квартиры, м²').fill('70');
await p.getByRole('button', { name: 'Подобрать схему' }).click();
await p.locator('.scheme-card[data-template-id="2b"]').getByRole('button', { name: 'Выбрать' }).click();
await p.getByRole('button', { name: 'Перейти к интерьеру' }).click();
await p.waitForTimeout(1500);
await p.evaluate(() => window.__planner.nav.goToRoom('hall', 'entrance'));
await p.waitForTimeout(600);

await p.getByTestId('walk-toggle').click();
await p.waitForTimeout(1500);
const box = await p.getByTestId('scene-root').boundingBox();
log('прогулка на весь экран', box && box.x === 0 && box.y === 0 && box.width === 1920 && box.height === 1080, JSON.stringify(box));
const leaves = await p.evaluate(() => window.__planner.scene.count('door-leaf:'));
log('створки всех дверей в прогулке', leaves === 5, `${leaves}`);

// Прыжок.
await p.keyboard.press('Space');
await p.waitForTimeout(250);
const up = (await ws()).jump;
await p.waitForTimeout(1500);
const down = (await ws()).jump;
const still = await p.evaluate(() => window.__planner.ui.getState().walking);
log('пробел — прыжок и приземление, прогулка не закрылась', up > 20 && down === 0 && still, `высота ${up.toFixed(0)} → ${down}`);
if (shot) await p.screenshot({ path: `${shot}/w1-walk.png` });

// Входная дверь: встать перед ней лицом наружу.
const door = await p.evaluate(() => {
  const a = window.__planner.project.getState().history.present;
  const o = a.openings.entrance;
  const w = a.walls[o.wallId];
  const va = a.vertices[w.a];
  const vb = a.vertices[w.b];
  const len = Math.hypot(vb.xCm - va.xCm, vb.zCm - va.zCm);
  const u = [(vb.xCm - va.xCm) / len, (vb.zCm - va.zCm) / len];
  const n = [u[1], -u[0]];
  const sgn = o.swing === 'left' ? 1 : -1;
  const t = o.offsetCm + o.widthCm / 2;
  return { c: [va.xCm + u[0] * t, va.zCm + u[1] * t], n: [n[0] * sgn, n[1] * sgn] };
});
const yaw = Math.atan2(-door.n[0], -door.n[1]);
await p.evaluate(([x, z, y]) => window.__planner.scene.walkTeleport(x, z, y), [door.c[0] - door.n[0] * 80, door.c[1] - door.n[1] * 80, yaw]);
await p.waitForTimeout(400);
const hint = await p.getByTestId('walk-door-hint').innerText().catch(() => '');
log('подсказка E у входной двери', /E — открыть дверь на улицу/.test(hint), hint);
const along = async () => { const s = await ws(); return (s.x - door.c[0]) * door.n[0] + (s.z - door.c[1]) * door.n[1]; };
await p.keyboard.down('KeyW');
await p.waitForTimeout(1500);
await p.keyboard.up('KeyW');
const blocked = await along();
log('закрытая входная дверь не пропускает', blocked < 0, `${blocked.toFixed(0)} см от оси стены`);
await p.keyboard.press('KeyE');
await p.waitForTimeout(900);
if (shot) await p.screenshot({ path: `${shot}/w2-door-open.png` });
await p.keyboard.down('KeyW');
await p.waitForTimeout(3000);
await p.keyboard.up('KeyW');
const out = await along();
const outside = await p.evaluate(() => document.querySelector('[data-testid="walk-door-hint"]')?.textContent ?? '');
log('после E игрок выходит на улицу', out > 150, `${out.toFixed(0)} см за стеной; подсказка: ${outside || '—'}`);
// Обернуться к дому.
await p.evaluate(([y]) => { const s = window.__planner.scene.walkState(); window.__planner.scene.walkTeleport(s.x + Math.sin(y) * 400, s.z + Math.cos(y) * 400, y); }, [yaw + Math.PI]);
await p.waitForTimeout(600);
if (shot) await p.screenshot({ path: `${shot}/w3-outside.png` });
await p.evaluate(([y]) => { const s = window.__planner.scene.walkState(); window.__planner.scene.walkTeleport(s.x, s.z, y); }, [yaw]);
await p.waitForTimeout(600);
if (shot) await p.screenshot({ path: `${shot}/w4-street.png` });

await p.keyboard.press('Escape');
await p.waitForTimeout(600);
log('Esc выходит из прогулки', !(await p.evaluate(() => window.__planner.ui.getState().walking)));
const real = errors.filter((e) => !/Failed to load resource/.test(e));
log('ошибок страницы и консоли нет', real.length === 0, real.slice(0, 4).join(' | '));
await b.close();
