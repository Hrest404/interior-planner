// Итоговая проверка (этап 19.1/19.2, D-21): одноразовый скрипт, не тест проекта.
import { chromium } from '@playwright/test';

const log = (name, ok, detail = '') => console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
const shot = process.env.SHOTDIR;
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
p.on('pageerror', (e) => errors.push('PAGE ' + e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
const settle = (ms = 500) => p.waitForTimeout(ms);
const furn = () => p.evaluate(() => Object.values(window.__planner.project.getState().history.present.furniture).map((f) => ({ ...f })));
const planPt = (x, z) => p.evaluate(([px, pz]) => {
  const svg = document.querySelector('.plan-pane svg');
  const pt = svg.createSVGPoint(); pt.x = px; pt.y = pz;
  const s = pt.matrixTransform(svg.getScreenCTM());
  return { x: s.x, y: s.y };
}, [x, z]);

await p.goto('http://localhost:5173/');
await p.getByRole('radio', { name: /^2 комнат/ }).check({ force: true });
await p.getByLabel('Примерная площадь квартиры, м²').fill('70');
await p.getByRole('button', { name: 'Подобрать схему' }).click();
await p.locator('.scheme-card[data-template-id="2b"]').getByRole('button', { name: 'Выбрать' }).click();
await p.getByRole('button', { name: 'Перейти к интерьеру' }).click();
await settle(1500);
log('интерьер открылся, ошибок нет', errors.length === 0, errors.slice(0, 3).join(' | '));
if (shot) await p.screenshot({ path: `${shot}/f1-interior.png` });

// Каталог и размещение мышью.
await p.evaluate(() => window.__planner.nav.goToRoom('living', 'door-hall-living'));
await settle(1000);
await p.locator('.catalog-filter input').uncheck();
const card = await p.locator('.catalog-item[data-catalog-id="sofa-large"]').boundingBox();
const t = await planPt(200, 230);
await p.mouse.move(card.x + 40, card.y + 20);
await p.mouse.down();
await p.mouse.move(t.x, t.y, { steps: 12 });
const cand = await p.locator('[data-testid="plan-candidate"].is-valid').count();
await p.mouse.up();
await settle(500);
let fs = await furn();
log('14.1 перенос на план создаёт один предмет', fs.length === 1 && cand === 1, `${fs.length} шт., кандидат ${cand}`);
// Ручка поворота.
const handle = await p.locator('[data-testid="plan-rotate-handle"] circle').boundingBox().catch(() => null);
log('14.4 ручка поворота есть у выбранного предмета', !!handle);
if (handle) {
  await p.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await p.mouse.down();
  const r = await planPt(fs[0].xCm + 300, fs[0].zCm);
  await p.mouse.move(r.x, r.y, { steps: 10 });
  await p.mouse.up();
  await settle(300);
  fs = await furn();
  log('14.4 поворот ручкой на 90°', fs[0].rotationDeg === 90, `${fs[0].rotationDeg}`);
}
// Стрелки.
const x0 = fs[0].xCm;
await p.keyboard.press('ArrowRight');
await p.keyboard.press('Shift+ArrowRight');
fs = await furn();
log('D-10 стрелки: +1 и +10 см', Math.abs(fs[0].xCm - x0 - 11) < 0.01, `${x0} → ${fs[0].xCm}`);

// ТВ на стену.
await p.locator('.catalog-item[data-catalog-id="tv"]').scrollIntoViewIfNeeded();
const tvCard = await p.locator('.catalog-item[data-catalog-id="tv"]').boundingBox();
const tt = await planPt(440, 300);
await p.mouse.move(tvCard.x + 40, tvCard.y + 20);
await p.mouse.down();
await p.mouse.move(tt.x, tt.y, { steps: 10 });
const tvDrag = await p.evaluate(() => { const d = window.__planner.drag.getState().drag; return d && { rot: d.rotationDeg, el: d.elevationCm, valid: d.result?.valid }; });
await p.mouse.up();
await settle(400);
log('SPEC 11.3 ТВ скользит к стене: повёрнут к стене, высота 90, допустимо', [90, 270].includes(tvDrag?.rot) && tvDrag.el === 90 && tvDrag.valid === true, JSON.stringify(tvDrag));

// Время суток.
await p.getByRole('button', { name: 'Ночь' }).click();
await settle(800);
log('20.2 время суток 23:00', (await p.getByTestId('time-value').innerText()) === '23:00');
const hist = await p.evaluate(() => window.__planner.project.getState().history.past.length);
if (shot) await p.screenshot({ path: `${shot}/f2-night.png` });
await p.getByRole('button', { name: 'День' }).click();
await settle(600);
if (shot) await p.screenshot({ path: `${shot}/f3-day.png` });
log('20.2 время не попадает в историю', (await p.evaluate(() => window.__planner.project.getState().history.past.length)) === hist);

// Свет.
await p.getByRole('button', { name: 'Ночь' }).click();
await p.getByTestId('room-light-switch').click();
await settle(400);
log('21.1 выключатель комнаты', (await p.getByTestId('room-light-switch').innerText()).includes('выкл'));
await p.getByTestId('room-light-switch').click();

// Пол.
await p.locator('[data-floor-id="floor-laminate-oak"]').click();
await settle(600);
const floorSet = await p.evaluate(() => window.__planner.project.getState().history.present.floorMaterials);
log('23.3 покрытие пола назначено и в проекте', floorSet.living === 'floor-laminate-oak', JSON.stringify(floorSet));
log('23.3 цвет пола на плане', (await p.locator('.plan-floor-finish').count()) >= 1);
await p.keyboard.press('Control+KeyZ');
await settle(300);
log('23.1 отмена убирает покрытие', !(await p.evaluate(() => window.__planner.project.getState().history.present.floorMaterials.living)));
await p.locator('[data-floor-id="floor-carpet-sage"]').click();

if (shot) await p.screenshot({ path: `${shot}/f4-living.png` });

// Прогулка.
await p.getByRole('button', { name: 'День' }).click();
await p.getByTestId('walk-toggle').click();
await settle(1500);
const cam0 = await p.evaluate(() => window.__planner.scene.cameraPosition());
await p.keyboard.down('KeyW');
await p.waitForTimeout(1200);
await p.keyboard.up('KeyW');
const cam1 = await p.evaluate(() => window.__planner.scene.cameraPosition());
const moved = Math.hypot(cam1[0] - cam0[0], cam1[2] - cam0[2]);
log('24.1 прогулка: камера на высоте глаз 1,6 м', Math.abs(cam1[1] - 1.6) < 0.01, `${cam1[1]}`);
log('24.1 W двигает камеру', moved > 0.3, `${moved.toFixed(2)} м`);
const rooms = await p.evaluate(() => window.__planner.scene.count('ceiling:'));
log('24.2 в 3D потолки всех комнат', rooms === 5, `${rooms}`);
if (shot) await p.screenshot({ path: `${shot}/f5-walk.png` });
await p.keyboard.press('Escape');
await settle(800);
log('24.5 Esc выходит из прогулки в ту же комнату', !(await p.evaluate(() => window.__planner.ui.getState().walking)) && (await p.evaluate(() => window.__planner.ui.getState().activeRoomId)) === 'living');
log('24.5 проект при ходьбе не менялся', (await furn()).length === 2);

// Качественный снимок: запуск, прогресс, отмена.
await p.getByTestId('quality-open').click();
await settle(15000);
const prog = await p.getByTestId('quality-progress').innerText();
log('17.2 качественный снимок стартовал (прогресс или понятная ошибка)', /Выборок|Ошибка|Подготовка/.test(prog), prog);
if (shot) await p.screenshot({ path: `${shot}/f6-quality.png` });
await p.keyboard.press('Escape');
await settle(400);
await p.getByRole('button', { name: 'Закрыть' }).click().catch(() => {});

const real = errors.filter((e) => !/Failed to load resource/.test(e));
log('ошибок страницы и консоли нет', real.length === 0, real.slice(0, 5).join(' | '));
await b.close();
