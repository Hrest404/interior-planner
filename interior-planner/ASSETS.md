# Реестр ассетов

Каждый файл в `public/models` и `public/textures` должен быть записан здесь с источником, автором, лицензией и датой получения (SPEC §12).

## Каталог мебели (этап 13)

Утверждён пользователем 23.11.2026: Poly Haven (CC0) + собственные параметрические модели. Технический набор FurniMesh этапа 4 удалён из проекта (лицензия не была подтверждена). Все файлы — GLB в `public/models/catalog`, единица — метр, опора — центр основания, лицевая сторона — +Z. Состав и размеры — `src/catalog/catalog.ts`, измеренные габариты — `src/catalog/measured.ts` (генерируется).

Конвейер:

```powershell
node scripts/inspect-polyhaven.mjs assets-src/polyhaven
node scripts/optimize-polyhaven.mjs assets-src/polyhaven public/models/catalog
node scripts/build-parametric.mjs
node scripts/render-previews.mjs   # при запущенном npm run dev
```

Исходные glTF Poly Haven (1k, скачаны 23.11.2026 с подтверждения пользователя, 23,9 МБ) лежат в `assets-src/polyhaven` и в сборку не попадают. Оптимизация: dedup, prune, weld, текстуры до 1024 px в WebP (качество 80), квантование и сжатие meshopt. После оптимизации — 5,4 МБ.

### Модели Poly Haven (CC0, https://polyhaven.com/license)

| Предмет в каталоге | Файл | Страница | Автор | Вес до → после, КБ |
|---|---|---|---|---|
| Диван трёхместный | sofa_03.glb | https://polyhaven.com/a/sofa_03 | Fran Calvente | 670 → 320 |
| Диван классический | Sofa_01.glb | https://polyhaven.com/a/Sofa_01 | Kirill Sannikov | 520 → 220 |
| Кресло с подлокотниками | modern_arm_chair_01.glb | https://polyhaven.com/a/modern_arm_chair_01 | Vibrant Nordic | 2700 → 350 |
| Кресло-реклайнер | mid_century_lounge_chair.glb | https://polyhaven.com/a/mid_century_lounge_chair | Kuutti Siitonen | 2090 → 310 |
| Журнальный столик | modern_coffee_table_01.glb | https://polyhaven.com/a/modern_coffee_table_01 | Amin | 1330 → 190 |
| Приставной столик | side_table_01.glb | https://polyhaven.com/a/side_table_01 | James Ray Cock | 510 → 200 |
| Обеденный стол | dining_table.glb | https://polyhaven.com/a/dining_table | Aron Łyczek | 2280 → 380 |
| Стул | dining_chair_02.glb | https://polyhaven.com/a/dining_chair_02 | James Ray Cock | 920 → 340 |
| Прикроватная тумба | painted_wooden_nightstand.glb | https://polyhaven.com/a/painted_wooden_nightstand | Kirill Sannikov | 2150 → 280 |
| Тумба под телевизор | modern_wooden_cabinet.glb | https://polyhaven.com/a/modern_wooden_cabinet | Patrik Pangerl | 2860 → 530 |
| Стеллаж узкий | Shelf_01.glb | https://polyhaven.com/a/Shelf_01 | Gabriel Radić | 610 → 320 |
| Стеллаж с ящиками | drawer_cabinet.glb | https://polyhaven.com/a/drawer_cabinet | Ulan Cabanilla | 1140 → 380 |
| Пуф | Ottoman_01.glb | https://polyhaven.com/a/Ottoman_01 | Caspian Fortune | 650 → 330 |
| Книжный шкаф | wooden_bookshelf_worn.glb | https://polyhaven.com/a/wooden_bookshelf_worn | Ulan Cabanilla | 2780 → 610 |
| Скамья для обуви | painted_wooden_bench.glb | https://polyhaven.com/a/painted_wooden_bench | Kirill Sannikov | 1990 → 260 |
| Консоль | ClassicConsole_01.glb | https://polyhaven.com/a/ClassicConsole_01 | Kirill Sannikov | 740 → 360 |

Размеры из поля `dimensions` API Poly Haven (мм) совпали с измеренными границами GLB. Журнальный столик в файле вытянут вдоль Z, в каталоге повёрнут на 90°. Обеденный стол в модели покрыт скатертью.

### Собственные модели (лицензия — проекта)

Файлы `public/models/catalog/own-*.glb`, генератор `scripts/build-parametric.mjs`: простые формы из параллелепипедов и цилиндров, цветные материалы без текстур, по 3–12 КБ (всего около 230 КБ). Предметы: кровати двуспальная и односпальная, шкафы распашной и в прихожую, письменный стол, кухонный модуль 60, мойка 80, навесной шкаф 60, плита, холодильник, ванна 170, душевая кабина 90, унитаз, тумба с раковиной, малая раковина, пенал, стиральная машина, зеркало, телевизор на стене, вешалка, ковёр, торшер, настольная лампа, потолочный светильник, бра настенное, люстры классическая и круглая современная, плафон потолочный (этап 21; свечение — эмиссивный материал). Размеры — типовые, не привязаны к бренду.

Превью `public/previews/*.webp` (128×128) отрисованы скриптом `scripts/render-previews.mjs` из этих же моделей.

## Обои (этап 12)

Роль обоев выполняют бесплатные текстуры тканей Poly Haven (решение пользователя, SPEC §13). Скачаны 23.11.2026 после подтверждения пользователя: цветовая карта и карта нормалей (OpenGL), 1k JPG. Лицензия CC0: указание авторства не требуется, распространение в веб-приложении разрешено (https://polyhaven.com/license). Размер повтора — поле `dimensions` API Poly Haven (мм), переведённое в см; используется для физического масштаба рисунка на стене (src/catalog/materials.ts).

| Материал | Файлы | Источник | Автор | Лицензия | Получено | Размер | Повтор, см |
|---|---|---|---|---|---|---|---|
| Хлопок с рисунком | public/textures/wallpaper/fabric-pattern-05-diff.jpg (вариант цвета col_01), …-nor.jpg | https://polyhaven.com/a/fabric_pattern_05 | Rob Tuytel | CC0 | 23.11.2026 | 779 + 882 КБ | 50 × 50 |
| Жаккард «четырёхлистник» | public/textures/wallpaper/quatrefoil-diff.jpg, …-nor.jpg | https://polyhaven.com/a/quatrefoil_jacquard_fabric | colormass, Rico Cilliers | CC0 | 23.11.2026 | 568 + 898 КБ | 28 × 28,4 |
| Грубый лён | public/textures/wallpaper/rough-linen-diff.jpg, …-nor.jpg | https://polyhaven.com/a/rough_linen | colormass, Rico Cilliers | CC0 | 23.11.2026 | 816 + 895 КБ | 27,1 × 27,1 |
| Цветочный жаккард | public/textures/wallpaper/floral-jacquard-diff.jpg, …-nor.jpg | https://polyhaven.com/a/floral_jacquard | colormass, Rico Cilliers | CC0 | 23.11.2026 | 1307 + 1449 КБ | 25,3 × 38,4 |

Прямые ссылки на файлы: `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/<id>/<id>_{diff|col_01|nor_gl}_1k.jpg`. Всего 8 файлов, 7,4 МБ.

## Краска

Двенадцать цветов краски заданы в коде (src/catalog/materials.ts), внешних файлов нет. Цвет на экране — ориентир, точное воспроизведение реальной краски не обещается (SPEC §13).
