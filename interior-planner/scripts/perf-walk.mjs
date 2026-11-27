// Замер плавности: кадры в прогулке (комната, у окна, улица), смена времени через сумерки, выключатель света,
// проход по квартире (смена ближайших ламп). Печатает среднюю частоту, 1 % худших кадров и самый долгий кадр.
import { chromium } from '@playwright/test';

const b = await chromium.launch({ channel: 'chrome', args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto('http://localhost:5173/');
await p.locator('label.room-count-option').nth(1).click();
await p.getByLabel('Примерная площадь квартиры, м²').fill('70');
await p.getByRole('button', { name: 'Подобрать схему' }).click();
await p.locator('.scheme-card[data-template-id="2b"]').getByRole('button', { name: 'Выбрать' }).click();
await p.getByRole('button', { name: 'Перейти к интерьеру' }).click();
await p.waitForTimeout(1500);
await p.evaluate(() => window.__planner.nav.goToRoom('living', 'door-hall-living'));
await p.waitForTimeout(1000);

/** Запустить действие и собрать интервалы кадров за `ms`. */
const measure = (ms, action = '') => p.evaluate(async ([durMs, code]) => {
  const dts = [];
  let last = performance.now();
  const end = last + durMs;
  const act = code ? new Function(code) : null;
  await new Promise((resolve) => {
    let started = false;
    const tick = (now) => {
      dts.push(now - last);
      last = now;
      if (!started && act) { started = true; act(); }
      if (now < end) requestAnimationFrame(tick); else resolve();
    };
    requestAnimationFrame(tick);
  });
  dts.shift();
  const sorted = dts.toSorted((a, c) => c - a);
  const avg = dts.reduce((a, c) => a + c, 0) / dts.length;
  const p1 = sorted.slice(0, Math.max(1, Math.floor(dts.length / 100)));
  const s = window.__planner.scene.stats();
  return { fps: 1000 / avg, low1: 1000 / (p1.reduce((a, c) => a + c, 0) / p1.length), worstMs: sorted[0], frames: dts.length, calls: s.calls, programs: s.programs };
}, [ms, action]);
const fmt = (name, r) => console.log(`${name.padEnd(34)} ${r.fps.toFixed(1).padStart(6)} к/с · 1% худших ${r.low1.toFixed(1).padStart(6)} к/с · худший кадр ${r.worstMs.toFixed(0).padStart(4)} мс · вызовов ${r.calls} · программ ${r.programs}`);

fmt('редактор, гостиная', await measure(3000));
await p.getByTestId('walk-toggle').click();
await p.waitForTimeout(2500);
const c = await p.evaluate(() => {
  const a = window.__planner.project.getState().history.present;
  const xs = Object.values(a.vertices).map((v) => v.xCm);
  const zs = Object.values(a.vertices).map((v) => v.zCm);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
});
await p.evaluate(([x, z]) => window.__planner.scene.walkTeleport(x, z, 0), [c.x0 + 240, c.z0 + 200]);
await p.waitForTimeout(800);
fmt('прогулка: у окна, стоим', await measure(3000));

// Проход по квартире по прямой: смена ближайших ламп.
const walk = `const s=window.__planner.scene; const t0=performance.now(); const f=()=>{const k=(performance.now()-t0)/3000; if(k>1) return; s.walkTeleport(${c.x0 + 100}+k*${c.x1 - c.x0 - 200}, ${c.z0 + 200}+k*${(c.z1 - c.z0) / 2}, -1.2); requestAnimationFrame(f);}; f();`;
fmt('прогулка: проход по квартире', await measure(3200, walk));

// Выключатель: свет комнаты через хранилище (панель скрыта прогулкой).
const toggle = `const l=window.__planner.light; if(l) l.getState().toggleRoom('living');`;
fmt('прогулка: выключатель света', await measure(1500, toggle));

// Время через сумерки: 17 → 21 ч за 2 с.
const dusk = `const i=document.querySelector('[data-testid="time-slider"]'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; const t0=performance.now(); const f=()=>{const k=(performance.now()-t0)/2000; set.call(i,String(Math.min(21,17+k*4))); i.dispatchEvent(new Event('input',{bubbles:true})); if(k<1) requestAnimationFrame(f);}; f();`;
fmt('прогулка: время 17→21 ч (сумерки)', await measure(2500, dusk));

await p.evaluate(([x, z]) => window.__planner.scene.walkTeleport(x, z, Math.PI), [(c.x0 + c.x1) / 2, c.z0 - 1100]);
await p.waitForTimeout(800);
fmt('прогулка: улица, вид на дом', await measure(3000));
await p.evaluate(([x, z]) => window.__planner.scene.walkTeleport(x, z, 0), [(c.x0 + c.x1) / 2, c.z0 - 1100]);
await p.waitForTimeout(500);
fmt('прогулка: улица, вид на город', await measure(3000));
console.log(errors.length ? 'ОШИБКИ: ' + errors.slice(0, 3).join(' | ') : 'ошибок страницы нет');
await b.close();
