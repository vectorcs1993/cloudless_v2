/**
 * Подсказки (tooltips) для всего интерфейса.
 * Формат: { displayText: 'описание при наведении' }
 */

// ===========================================================================
// Инструменты — единый источник для тулбара, меню и статусной строки
// ===========================================================================
export const TOOL_TOOLTIPS = {
  select: 'Выделение объектов на холсте (V)',
  line: 'Линия: клик — начало, клик — конец (L)',
  rect: 'Прямоугольник: клик — угол, тяните для размера (R)',
  circle: 'Круг: клик — центр, тяните для радиуса (C)',
  ellipse: 'Эллипс: клик — центр, тяните для размеров (E)',
  text: 'Текст: клик — размещение, введите текст (T)',
  polyline: 'Ломаная: клик — точки, двойной клик / Enter — завершение (P)',
  freehand: 'Кривая: тяните от руки, отпустите — завершение (F)',
  wire: 'Провод (КОМПАС-стиль): клик — начало/вершина, клик по терминалу — завершение. Пробел/Shift — сменить направление, Esc — отмена (W)',
};

// ===========================================================================
// Статусная строка
// ===========================================================================
export const STATUS_TOOLTIPS = {
  tool: TOOL_TOOLTIPS,

  coordX: 'Координата X курсора (пиксели / миллиметры)',
  coordY: 'Координата Y курсора (пиксели / миллиметры)',
  zoom: 'Масштаб холста. Колёсико мыши для изменения',
  grid: 'Шаг сетки привязки в пикселях',
  snap: 'Шаг привязки к узлам сетки и объектам',
  shapes: 'Общее количество фигур на холсте',
  selection: 'Количество выбранных объектов',
  snapOn: 'Привязка активна',
  snapOff: 'Привязка неактивна',
  pendingWire: 'Прокладка провода: клик — вершина, клик по терминалу или проводу — завершение. Пробел/Shift — направление, Enter — завершить, Esc — отмена',
};

// ===========================================================================
// Типы привязки
// ===========================================================================
export const SNAP_LABELS = {
  grid: 'сетка',
  endpoint: 'конец отрезка',
  corner: 'угол',
  midpoint: 'середина отрезка',
  center: 'центр фигуры',
  terminal: 'терминал компонента',
  intersection: 'пересечение',
  waypoint: 'точка изгиба провода',
  default: '—',
};

// ===========================================================================
// Панель инструментов (ToolbarPanel)
// ===========================================================================
export const TOOLBAR_TOOLTIPS = {
  tool_select: TOOL_TOOLTIPS.select,
  tool_line: TOOL_TOOLTIPS.line,
  tool_rect: TOOL_TOOLTIPS.rect,
  tool_circle: TOOL_TOOLTIPS.circle,
  tool_ellipse: TOOL_TOOLTIPS.ellipse,
  tool_text: TOOL_TOOLTIPS.text,
  tool_polyline: TOOL_TOOLTIPS.polyline,
  tool_freehand: TOOL_TOOLTIPS.freehand,
  tool_wire: TOOL_TOOLTIPS.wire,
  undo: 'Отменить последнее действие (Ctrl+Z)',
  redo: 'Повторить отменённое действие (Ctrl+Shift+Z)',
  rotate: 'Повернуть выделенное на 90° (Shift+R)',
  duplicate: 'Дублировать выделенное (Ctrl+D)',
  delete: 'Удалить выделенное (Delete)',
  zoomIn: 'Приблизить',
  zoomOut: 'Отдалить',
  zoomFit: 'Вписать всё в окно',
  toggleGrid: 'Показать/скрыть сетку',
  toggleSnap: 'Включить/выключить привязку',
  settings: 'Настройки сетки и привязки',
  toggleDark: 'Переключить тёмную тему',
  alignLeft: 'Выровнять по левому краю',
  alignCenter: 'Выровнять по центру',
  alignRight: 'Выровнять по правому краю',
  alignTop: 'Выровнять по верху',
  alignMiddle: 'Выровнять по середине',
  alignBottom: 'Выровнять по низу',
  distributeH: 'Распределить по горизонтали',
  distributeV: 'Распределить по вертикали',
  group: 'Группировать выделенные объекты (Ctrl+G)',
  ungroup: 'Разгруппировать (Ctrl+Shift+G)',
  noFill: 'Убрать заливку',
};

// ===========================================================================
// Панель свойств (PropertiesPanel)
// ===========================================================================
export const PROPS_TOOLTIPS = {
  delete: 'Удалить объект',
  edit: 'Редактировать символ компонента',
  rotation0: 'Повернуть на 0°',
  rotation90: 'Повернуть на 90°',
  rotation180: 'Повернуть на 180°',
  rotation270: 'Повернуть на 270°',
  noFill: 'Убрать заливку',
  wireHint: 'Провода ортогональны. Тяните точку изгиба для изменения маршрута. Двойной клик по проводу добавляет точку, клик по проводу в режиме выделения создаёт узел.',
  componentHint: 'Терминалы соединяются кликом по ним в режиме «Провод» или «Выделение».',
  bringFront: 'Переместить на передний план',
  sendBack: 'Переместить на задний план',
  duplicate: 'Дублировать объект',
  prefixRotation: 'Поворот текста маркировки компонента (БЦО/номинал) независимо от поворота объекта',
  pinLabelRotation: 'Поворот номеров выводов компонента независимо от поворота объекта',
  labelRotation: 'Поворот подписи номера провода независимо от поворота объекта',
};

// ===========================================================================
// Диспетчер слоёв (LayerPanel)
// ===========================================================================
export const LAYER_TOOLTIPS = {
  addLayer: 'Добавить новый слой',
  expandAll: 'Развернуть все узлы',
  collapseAll: 'Свернуть все узлы',
  search: 'Поиск элементов по названию',
  toggleLayerVisible: 'Показать/скрыть слой',
  toggleLayerLocked: 'Заблокировать/разблокировать слой',
  removeLayer: 'Удалить слой',
  toggleElementVisible: 'Показать/скрыть элемент',
  toggleElementLocked: 'Заблокировать/разблокировать элемент',
  deleteElement: 'Удалить элемент',
  renameLayer: 'Переименовать активный слой',
};

// ===========================================================================
// Палитра компонентов (ComponentPalette)
// ===========================================================================
export const PALETTE_TOOLTIPS = {
  search: 'Поиск компонента по названию',
  create: 'Создать новый пользовательский компонент',
  edit: 'Редактировать символ компонента',
  deleteCustom: 'Удалить компонент из библиотеки',
  help: 'Двойной клик — разместить компонент. Провод: клик — начало, клики — вершины, клик по терминалу — завершение. Пробел/Shift — направление.',
};

// ===========================================================================
// Общие рабочие подсказки (ToolbarPanel, холст)
// ===========================================================================
export const WORKFLOW_HINT = 'Компонент: двойной клик в палитре, затем клик на холсте. Провод: клик — начало, клики — вершины, клик по терминалу — завершение. Пробел/Shift — направление сегмента.';

// ===========================================================================
// Вспомогательные функции
// ===========================================================================

/**
 * Map: key -> computed tooltip text для StatusBar.
 */
export function createTooltipMap(props) {
  const toolLabel = props.tool || 'select';

  return {
    toolTooltip: STATUS_TOOLTIPS.tool[toolLabel] || '',
    coordXTooltip: STATUS_TOOLTIPS.coordX,
    coordYTooltip: STATUS_TOOLTIPS.coordY,
    zoomTooltip: STATUS_TOOLTIPS.zoom,
    gridTooltip: STATUS_TOOLTIPS.grid,
    snapTooltip: STATUS_TOOLTIPS.snap,
    shapesTooltip: STATUS_TOOLTIPS.shapes,
    selectionTooltip: STATUS_TOOLTIPS.selection,
    snapStatusTooltip: props.snapped
      ? `Привязка активна: ${SNAP_LABELS[props.snapType] || SNAP_LABELS.default}`
      : STATUS_TOOLTIPS.snapOff,
    pendingWireTooltip: STATUS_TOOLTIPS.pendingWire,
    wireTooltip: STATUS_TOOLTIPS.tool.wire,
  };
}

/**
 * Получает tooltip для ToolbarPanel по ключу.
 */
export function getToolbarTooltip(key) {
  return TOOLBAR_TOOLTIPS[key] || '';
}

/**
 * Получает tooltip для PropertiesPanel по ключу.
 */
export function getPropsTooltip(key) {
  return PROPS_TOOLTIPS[key] || '';
}

/**
 * Получает tooltip для LayerPanel по ключу.
 */
export function getLayerTooltip(key) {
  return LAYER_TOOLTIPS[key] || '';
}

/**
 * Получает tooltip для ComponentPalette по ключу.
 */
export function getPaletteTooltip(key) {
  return PALETTE_TOOLTIPS[key] || '';
}
