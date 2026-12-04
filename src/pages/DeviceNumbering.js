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
  num,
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
    start: num(src.start, base.start),
    step: num(src.step, base.step) || 1,
    padding: Math.max(0, Math.trunc(num(src.padding, base.padding))),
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
// Режим сброса
// ---------------------------------------------------------------------------

function deviceResetKey(settings, device) {
  const reset = settings.reset || 'none';
  if (reset === 'template') return String(device.templateId || '');
  if (reset === 'category') {
    const tpl = device._template;
    return String(tpl?.category || 'power');
  }
  if (reset === 'layer') return String(device._layerId || '');
  return '__all__';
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
// Основная функция маркировки аппаратов
// ---------------------------------------------------------------------------

/**
 * Автоматическая маркировка аппаратов (БЦО).
 *
 * @param {Array} devices - массив устройств (Device) с дополнительными полями _x, _y, _layerId, _template, _templateName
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
  const deviceById = new Map(devices.map((d) => [d.deviceId, d]));
  const selected = new Set(selectedIds || []);

  // Фильтрация по области
  const list = devices.filter((device) => {
    if (effectiveScope === 'selection') {
      return selected.has(device.deviceId);
    }
    if (effectiveScope === 'layer') {
      if (activeLayerId) {
        return device._layerId === activeLayerId;
      }
    }
    return true;
  });

  const assignments = [];
  const conflicts = [];
  const used = new Set();
  const counters = new Map();

  // Резервируем существующие БЦО (заблокированные или при preserveExisting)
  for (const device of list) {
    const bco = String(device.bco || '').trim();
    if (!bco) continue;
    if (!device.bcoLocked && !settings.preserveExisting) continue;
    used.add(bco.toUpperCase());
  }

  // Сортировка устройств
  const sorted = [...list].sort(compareDevices(settings.order));

  for (const device of sorted) {
    const template = device._template || {};
    const groupKey = deviceResetKey(settings, device);

    const existingBco = String(device.bco || '').trim();

    // Если БЦО заблокирован — пропускаем
    if (device.bcoLocked) {
      continue;
    }

    // Если сохраняем существующие и БЦО уже есть — пропускаем
    if (existingBco && settings.preserveExisting) {
      continue;
    }

    // Определяем префикс: шаблон → настройки
    const templatePrefix = String(template.defaultBcoPrefix || 'X');
    const settingsPrefix = String(settings.prefix || '');
    const effectivePrefix = templatePrefix || settingsPrefix || 'X';

    const baseTpl = effectiveTemplate(settings.template, effectivePrefix, settings.suffix || '');

    let value = counters.has(groupKey) ? counters.get(groupKey) : settings.start;
    if (settings.fillGaps) value = Math.min(value, settings.start);

    let bco = '';
    for (let guard = 0; guard < 100000; guard++) {
      const ctx = {
        number: value,
        prefix: effectivePrefix,
        suffix: settings.suffix || '',
        layer: device._layerName || device._layerId || '',
        device: template.name || '',
        index: value,
        count: sorted.length,
        custom: {},
      };
      let candidate = formatTemplate(baseTpl, ctx);
      if (!candidate) {
        candidate = `${effectivePrefix}${formatNumberValue(value, settings.padding)}${settings.suffix || ''}`;
      }

      const upperCandidate = candidate.toUpperCase();
      if (!used.has(upperCandidate)) {
        bco = candidate;
        counters.set(groupKey, value + settings.step);
        used.add(upperCandidate);
        break;
      }

      if (settings.conflictPolicy === 'suffix') {
        let n = 2;
        let suffixed = `${candidate}-${n}`;
        while (used.has(suffixed.toUpperCase()) && n < 10000) {
          n += 1;
          suffixed = `${candidate}-${n}`;
        }
        bco = suffixed;
        counters.set(groupKey, value + settings.step);
        used.add(bco.toUpperCase());
        break;
      }
      if (settings.conflictPolicy === 'error') {
        conflicts.push({ type: 'duplicate', bco: candidate, deviceId: device.deviceId });
        counters.set(groupKey, value + settings.step);
        break;
      }
      value += settings.step;
    }

    if (!bco) continue;

    assignments.push({
      deviceId: device.deviceId,
      bco,
    });
  }

  return {
    assignments,
    conflicts,
    duplicates: [],
    processed: list.length,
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
