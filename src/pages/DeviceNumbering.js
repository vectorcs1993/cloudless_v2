// ============================================================================
// DeviceNumbering.js — автомаркировка аппаратов (БЦО)
//  • настройки: префикс, начальный номер, шаг, ширина (нули), шаблон,
//    сохранение существующих, порядок обхода, политика конфликтов
// ============================================================================

import {
  formatNumberValue,
  validateTemplate,
  formatTemplate,
  effectiveTemplate,
} from './MarkingCore.js';

// ---------------------------------------------------------------------------
// Константы UI
// ---------------------------------------------------------------------------

export const DEVICE_NUMBERING_MODES = [
  { value: 'sequential', label: 'Последовательно' },
  { value: 'byTemplate', label: 'По шаблону' },
  { value: 'byCategory', label: 'По категории' },
  { value: 'byLayer', label: 'По слою' },
];

export const DEVICE_ORDER_MODES = [
  { value: 'leftRight', label: 'Слева направо' },
  { value: 'topDown', label: 'Сверху вниз' },
  { value: 'bco', label: 'По текущему БЦО' },
  { value: 'template', label: 'По шаблону' },
];

export const DEVICE_RESET_MODES = [
  { value: 'none', label: 'Не сбрасывать' },
  { value: 'template', label: 'По шаблону' },
  { value: 'category', label: 'По категории' },
  { value: 'layer', label: 'По слою' },
];

export const DEVICE_CONFLICT_POLICIES = [
  { value: 'nextFree', label: 'Искать следующий свободный' },
  { value: 'suffix', label: 'Добавлять суффикс' },
  { value: 'error', label: 'Сообщать об ошибке' },
];

// ---------------------------------------------------------------------------
// Значения по умолчанию
// ---------------------------------------------------------------------------

export function createDefaultDeviceSettings() {
  return {
    mode: 'sequential',
    scope: 'all',
    start: 1,
    step: 1,
    padding: 0,
    prefix: '',
    suffix: '',
    separator: '',
    template: '{prefix}{number}',
    reset: 'none',
    order: 'leftRight',
    preserveExisting: true,
    conflictPolicy: 'nextFree',
    showLabels: true,
  };
}

// ---------------------------------------------------------------------------
// Нормализация
// ---------------------------------------------------------------------------

export function normalizeDeviceSettings(raw) {
  const base = createDefaultDeviceSettings();
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    mode: DEVICE_NUMBERING_MODES.some((m) => m.value === src.mode) ? src.mode : base.mode,
    scope: ['all', 'selection', 'layer'].includes(src.scope) ? src.scope : base.scope,
    start: Number(src.start) || base.start,
    step: Number(src.step) || base.step || 1,
    padding: Math.max(0, Math.trunc(Number(src.padding) || base.padding)),
    prefix: src.prefix !== undefined ? String(src.prefix) : base.prefix,
    suffix: src.suffix !== undefined ? String(src.suffix) : base.suffix,
    separator: src.separator !== undefined ? String(src.separator) : base.separator,
    template: typeof src.template === 'string' && src.template ? src.template : base.template,
    reset: DEVICE_RESET_MODES.some((r) => r.value === src.reset) ? src.reset : base.reset,
    order: DEVICE_ORDER_MODES.some((o) => o.value === src.order) ? src.order : base.order,
    preserveExisting: src.preserveExisting !== false,
    conflictPolicy: DEVICE_CONFLICT_POLICIES.some((c) => c.value === src.conflictPolicy)
      ? src.conflictPolicy
      : base.conflictPolicy,
    showLabels: src.showLabels !== false,
  };
}

/**
 * Полное состояние подсистемы маркировки аппаратов.
 */
export function createDeviceNumberingState(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    settings: normalizeDeviceSettings(src.settings),
  };
}

// ---------------------------------------------------------------------------
// Сравнение устройств для сортировки
// ---------------------------------------------------------------------------

function compareDevices(order) {
  if (order === 'topDown') {
    return (a, b) => {
      const ay = a._y || 0;
      const by = b._y || 0;
      if (ay !== by) return ay - by;
      return (a._x || 0) - (b._x || 0);
    };
  }
  if (order === 'bco') {
    return (a, b) => String(a.bco || '').localeCompare(String(b.bco || ''), undefined, { numeric: true });
  }
  if (order === 'template') {
    return (a, b) => {
      const ta = String(a._templateName || '').toLowerCase();
      const tb = String(b._templateName || '').toLowerCase();
      return ta.localeCompare(tb);
    };
  }
  // leftRight (default)
  return (a, b) => {
    const ax = a._x || 0;
    const bx = b._x || 0;
    if (ax !== bx) return ax - bx;
    return (a._y || 0) - (b._y || 0);
  };
}

// ---------------------------------------------------------------------------
// Основная функция маркировки аппаратов — ПРОСТАЯ линейная нумерация
// ---------------------------------------------------------------------------

/**
 * Автоматическая маркировка аппаратов.
 * Простая последовательная нумерация: отсортировал → присвоил 1, 2, 3...
 *
 * @param {Array} devices - массив устройств с полями deviceId, bco, _x, _y, _template
 * @param {Object} settings - настройки маркировки
 * @param {string} scope - область: 'all', 'selection', 'layer'
 * @param {Array} selectedIds - ID выделенных устройств
 * @param {string} activeLayerId - ID активного слоя
 * @returns {{ assignments: Array, conflicts: Array, duplicates: Array, processed: number }}
 */
export function markDevices({
  devices = [],
  settings: rawSettings,
  scope = null,
  selectedIds = [],
  activeLayerId = null,
} = {}) {
  const settings = normalizeDeviceSettings(rawSettings);
  const effectiveScope = scope || settings.scope || 'all';
  const selected = new Set(selectedIds || []);

  // 1. Фильтрация по области
  const list = devices.filter((device) => {
    if (effectiveScope === 'selection') return selected.has(device.deviceId);
    if (effectiveScope === 'layer' && activeLayerId) return device._layerId === activeLayerId;
    return true;
  });

  // 2. Сортировка
  const sorted = [...list].sort(compareDevices(settings.order));

  // 3. Собираем ВСЕ существующие БЦО на схеме (чтобы не дублировать)
  const used = new Set();
  for (const d of sorted) {
    const bco = String(d.bco || '').trim().toUpperCase();
    if (bco) used.add(bco);
  }

  // 4. Простая линейная нумерация
  const assignments = [];
  let nextNum = settings.start || 1;

  for (const device of sorted) {
    // Пропускаем заблокированные
    if (device.bcoLocked) continue;

    // Определяем префикс: из шаблона или из настроек
    const templatePrefix = String(device._template?.defaultBcoPrefix || '').trim();
    const settingsPrefix = String(settings.prefix || '').trim();
    const prefix = templatePrefix || settingsPrefix || 'КМ';

    // Ищем следующий свободный номер
    let bco = '';
    let attempts = 0;
    while (attempts < 10000) {
      const candidate = `${prefix}${nextNum}`;
      if (!used.has(candidate.toUpperCase())) {
        bco = candidate;
        used.add(candidate.toUpperCase());
        break;
      }
      nextNum += settings.step || 1;
      attempts++;
    }

    if (bco) {
      assignments.push({ deviceId: device.deviceId, bco });
      nextNum += settings.step || 1;
    }
  }

  return {
    assignments,
    conflicts: [],
    duplicates: [],
    processed: sorted.length,
  };
}

// ---------------------------------------------------------------------------
// Предпросмотр номера для диалога настроек
// ---------------------------------------------------------------------------

export function previewDeviceNumber(settings, value = 1, extra = {}) {
  const normalizedSettings = normalizeDeviceSettings(settings);
  const templatePrefix = String(extra.templatePrefix || normalizedSettings.prefix || 'X');
  const suffix = normalizedSettings.suffix || '';
  const ctx = {
    number: value,
    prefix: templatePrefix,
    suffix,
    layer: extra.layer || '',
    device: extra.device || '',
    index: extra.index || 1,
    count: extra.count || 1,
    custom: extra.custom || {},
  };
  const template = effectiveTemplate(normalizedSettings.template, templatePrefix, suffix);
  const text = formatTemplate(template, ctx);
  if (text) return text;
  return `${templatePrefix}${formatNumberValue(value, normalizedSettings.padding)}${suffix}`;
}
