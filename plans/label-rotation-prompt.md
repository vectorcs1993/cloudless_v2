# Промпт: поворот префиксов маркировки (компоненты, провода, выводы/терминалы)

## Цель

Добавить пользователю возможность задавать **угол поворота текста маркировки независимо от поворота самого объекта** для трёх типов меток:

1. **Префикс / БЦО компонента** (текст под УГО, `ComponentShape.getBco()`) — поле `prefixRotation`.
2. **Подпись номера вывода (терминала)** (номера выводов у компонента, `pinLabelOffsets`) — поворот общий для всех подписей выводов компонента: поле `pinLabelRotation`.
3. **Подпись номера провода** (номер цепи на проводе, `WireShape.labelOffset`) — поле `labelRotation`.

Сейчас все эти метки жёстко ориентированы горизонтально: текст компонента рисуется с `ctx.rotate((-this.rotation * Math.PI) / 180)` (компенсация поворота, `src/pages/ShapeLibrary.js`, `ComponentShape.draw`, строки ~1008–1043), а подписи проводов — без трансформаций в `CanvasRenderer.drawWireLabels`. Нужно, чтобы к компенсации поворота добавлялся пользовательский угол метки.

## Требования к UX

- Угол задаётся в градусах, по часовой стрелке (как `shape.rotation` в canvas), хранится как число; нормализовать в диапазон `[0, 360)`.
- Значение по умолчанию `0` — поведение и внешний вид существующих схем **не должны измениться** (обратная совместимость при загрузке старых JSON: поля отсутствуют → 0).
- Поворот выполняется **вокруг точки привязки текста** (текущий якорь метки: для префикса — `getPrefixPosition()`, для провода — центр layout-бокса подписи, для вывода — якорь подписи пина). Смещения (`prefixOffsetX/Y`, `labelOffset`, `pinLabelOffsets`) при этом не меняются.
- Быстрые пресеты 0°/90°/180°/270° + свободный ввод числа в панели свойств — по образцу существующего блока «Поворот» (`src/components/PropertiesPanel.vue`, строки 52–60 и 230–237).

## Изменения по файлам

### 1. `src/pages/ShapeLibrary.js`

**ComponentShape:**
- В конструкторе добавить:
  `this.prefixRotation = normalizeDeg(data.prefixRotation);`
  `this.pinLabelRotation = normalizeDeg(data.pinLabelRotation);`
- В `loadFromJSON` — аналогично существующим полям (`if (data.prefixRotation !== undefined) ...`), в `toJSON` — экспортировать оба поля.
- В `draw()` (строки ~1008–1043): убрать полную компенсацию `ctx.rotate(-rotation)` и заменить на `ctx.rotate(((-this.rotation + this.prefixRotation) * Math.PI) / 180)` перед отрисовкой БЦО/номинала; для подписей выводов — `ctx.rotate(((-this.rotation + this.pinLabelRotation) * Math.PI) / 180)`. Важно: текст БЦО и текст номинала могут иметь разные якоря, но один общий `prefixRotation`; подписи выводов рисуются в одной повёрнутой системе координат, но каждая — вокруг своего якоря, поэтому корректнее для каждой подписи делать `save(); translate(pinX+offset.x, pinY+offset.y); rotate(rad); fillText(text, 0, 0); restore()` (то же для БЦО: `translate(ox, baseY+oy)`).
- Смещения подписей выводов задаются в мировых осях (см. комментарий в `getPinLabelPosition`) — сохранить это: поворот влияет только на ориентацию глифов, не на позицию якоря.

**WireShape:**
- Поле `labelRotation` (number, deg) — конструктор, `loadFromJSON`, `toJSON`.

**Хитбоксы и ручки** (функции `getPrefixHandle`, `getPinLabelHandles`, `markingHandleY`, `worldBox` в конце файла):
- Хитбокс текста должен учитывать поворот: для повёрнутой метки рассчитывать AABB повёрнутого прямоугольника текста (width ≈ длина текста, height ≈ высота шрифта — параметры уже есть в этих функциях). Квадратик ручки оставить **под не повёрнутым якорем** (как сейчас) — ручка перемещения не должна «уезжать» при повороте; опционально можно рисовать вторую ручку поворота метки, но это не обязательно.
- Добавить экспорт утилиты, например:
  ```js
  export function rotatedTextHitBox(cx, cy, w, h, deg, scale) { /* AABB повёрнутого rect */ }
  export function normalizeDeg(v) { const d = Number(v) % 360; return Number.isFinite(d) ? (d + 360) % 360 : 0; }
  ```

### 2. `src/pages/WireLabelLayout.js`

- В `computeLabelLayout` прокидывать в результат `rotation: wire.labelRotation || 0` (поле `rotation` в объекте layout).
- В `hitTestLabels` — для меток с `rotation !== 0` выполнять проверку попадания через обратный поворот точки вокруг центра метки `(label.x, label.y)` и тест осевого прямоугольника `width × height`. При `rotation === 0` — текущая быстрая ветка.
- В `createOccupancy`/`mark` можно оставить осевой bbox повёрнутой метки (упрощение допустимо).

### 3. `src/pages/CanvasRenderer.js`

- `drawWireLabels` (строки ~275–289): при `label.rotation` выполнять
  `save(); translate(label.x, label.y); rotate(rad); fillText(label.text, 0, 0); restore();`
  вместо `fillText(label.text, label.x, label.y)`.
- `drawWireLabelHandles`: центр хитбокса текста для повёрнутой метки — AABB (см. `rotatedTextHitBox`), позиция квадратика ручки — как сейчас под якорем.
- `drawPrefixHandle` / `drawPinLabelHandles` — ничего не ломать, они опираются на обновлённые `getPrefixHandle`/`getPinLabelHandles`.

### 4. `src/components/PropertiesPanel.vue`

- В секции компонента (после блока «Поворот», строки 52–60) добавить блок «Поворот маркировки» — пресеты 0/90/180/270 + числовое поле, пишет `upd('prefixRotation', deg)`; и рядом компактное поле/пресеты «Поворот номеров выводов» → `upd('pinLabelRotation', deg)`.
- В секции провода (рядом со «Смещение X/Y», строки 93–98) добавить «Поворот подписи»: пресеты + числовое поле → `upd('labelRotation', deg)`.
- Использовать существующие `PanelInput` (`type="number"`) и `q-btn`-пресеты, стиль — как у существующих блоков. Значения читать как `shape.prefixRotation || 0` и т.п.
- В `src/components/Tooltips.js` добавить ключи `PROPS_TOOLTIPS` (например `prefixRotation`, `pinLabelRotation`, `labelRotation`) и использовать `getPropsTooltip`.

### 5. `src/pages/ExportManager.js` (экспорт SVG)

- `shapeToSVG`, case `'component'`: сейчас метки компенсируют поворот через `transform="rotate(${-shape.rotation})"` (строки 152–157). Заменить на `rotate(${-shape.rotation + (shape.prefixRotation || 0)})` для БЦО/номинала. Номера выводов в SVG сейчас не экспортируются — если добавлять, использовать `pinLabelRotation`.
- `exportSVG`, блок номеров проводов (строки 216–221): добавить `transform="rotate(${rotation} ${x} ${y})"`, если у layout-метки есть `rotation`. Источник — `options.wireLabels` (в него попадает `rotation` из `computeLabelLayout` / `computeWorldLabelAnchors`; в `computeWorldLabelAnchors` тоже прокинуть `rotation`).

### 6. История/сохранение

- Обновление идёт через существующий `onShapeUpdate` (`IndexPage.vue`, `pushHistory(); Object.assign(shape, patch)`), отдельной работы нет. Убедиться, что дублирование (`duplicateSelected`) и групповые операции сохраняют новые поля — они работают через `toJSON/createShapeFromJSON`, т.е. достаточно корректной сериализации из п.1.

## Обратная совместимость и миграции

- Все новые поля опциональны, по умолчанию 0; старые файлы проектов загружаются без изменений. Отдельной миграции не нужно (паттерн как у `prefixOffsetX`: `Number(data.x) || 0`).

## Что НЕ менять

- Логику автомаркировки (`MarkingCore.js`, `WireNumbering.js`, `DeviceNumbering.js`), таблицы (`WireTable.js`), диалоги нумерации — их изменения не касаются.
- Поворот самих объектов (`shape.rotation`), ручки `rot` у `getShapeHandles`.
- Компенсацию поворота терминалов (белые кружки рисуются в повёрнутой системе — оставить как есть).

## Проверка (manual + lint)

1. `pnpm lint` (или `npx eslint src --ext .js,.vue`) — без ошибок.
2. Ручная проверка на холсте:
   - Компонент повёрнут на 90°, `prefixRotation = 0` → БЦО горизонтален (регрессия не сломана).
   - `prefixRotation = 90` → БЦО повёрнут на 90° вокруг своего якоря; drag ручки перемещения метки по-прежнему работает и пишет только offset.
   - Номер провода: выставить 90° — текст вертикальный, клик/drag по тексту захватывает метку (hitTest с учётом поворота), ручка под текстом доступна.
   - Номера выводов: `pinLabelRotation = 90` — все номера выводов повёрнуты, позиции якорей не сместились.
   - Сохранить JSON → перезагрузить → углы восстановлены.
   - Экспорт SVG → метки повёрнуты так же, как на холсте.
   - Ctrl+Z откатывает изменение угла из панели свойств.
