// ============================================================================
// DeviceNumbering.js — автомаркировка аппаратов (БЦО)
//  • настройки: префикс, начальный номер, шаг, ширина (нули), сохранение
//    существующих, порядок обхода, политика конфликтов
//  • профили: правила для разных типов аппаратов (по шаблону, категории)
//  • шаблоны: {number}, {prefix}, {suffix}, {device}, {index}, {count},
//    {custom:tag} и другие
//  • основная функция markDevices() — возвращает назначения БЦО
// ============================================================================

import {
  formatNumberValue,
  validateTemplate,
  formatTemplate,
  effectiveTemplate,
  profileMatches,
  selectProfile,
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
    reset: 'none',
    order: 'leftRight',
    preserveExisting: true,
    conflictPolicy: 'nextFree',
    defaultProfileId: 'default',
  };
}

export function createDefaultDeviceProfile() {
  return {
    id: 'default',
    name: 'По умолчанию',
    description: 'Базовый профиль маркировки аппаратов',
    enabled: true,
    priority: 0,
    matcher: {
      templateIds: [],
      categories: [],
      prefixes: [],
      layerIds: [],
    },
    template: '{prefix}{number}',
    prefix: '',
    suffix: '',
    start: 1,
    step: 1,
    padding: 0,
    reset: 'none',
    mode: null,
  };
}

// ---------------------------------------------------------------------------
// Нормализация
// ---------------------------------------------------------------------------

export function normalizeDeviceMatcher(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const arr = (v) => (Array.isArray(v) ? v.map(String) : []);
  return {
    templateIds: arr(src.templateIds),
    categories: arr(src.categories),
    prefixes: arr(src.prefixes),
    layerIds: arr(src.layerIds),
  };
}

export function normalizeDeviceProfile(raw, index = 0) {
  const base = createDefaultDeviceProfile();
  const src = raw && typeof raw === 'object' ? raw : {};
  const matcher = normalizeDeviceMatcher(src.matcher);
  const template = typeof src.template === 'string' && src.template ? src.template : base.template;
  return {
    id: src.id ? String(src.id) : `dprofile_${Date.now()}_${index}`,
    name: src.name ? String(src.name) : `Профиль ${index + 1}`,
    description: src.description ? String(src.description) : '',
    enabled: src.enabled !== false,
    priority: num(src.priority, 0),
    matcher,
    template,
    prefix: src.prefix !== undefined ? String(src.prefix) : '',
    suffix: src.suffix !== undefined ? String(src.suffix) : '',
    start: num(src.start, 1),
    step: num(src.step, 1) || 1,
    padding: Math.max(0, Math.trunc(num(src.padding, 0))),
    reset: DEVICE_RESET_MODES.some((r) => r.value === src.reset) ? src.reset : 'none',
    mode: DEVICE_NUMBERING_MODES.some((m) => m.value === src.mode) ? src.mode : null,
  };
}

export function normalizeDeviceProfiles(raw) {
  if (!Array.isArray(raw) || !raw.length) return [createDefaultDeviceProfile()];
  const list = raw.map((p, i) => normalizeDeviceProfile(p, i));
  const ids = new Set();
  for (const p of list) {
    let id = p.id;
    let n = 1;
    while (ids.has(id)) {
      id = `${p.id}_${n++}`;
    }
    p.id = id;
    ids.add(id);
  }
  return list;
}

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
    reset: DEVICE_RESET_MODES.some((r) => r.value === src.reset) ? src.reset : base.reset,
    order: DEVICE_ORDER_MODES.some((o) => o.value === src.order) ? src.order : base.order,
    preserveExisting: src.preserveExisting !== false,
    conflictPolicy: DEVICE_CONFLICT_POLICIES.some((c) => c.value === src.conflictPolicy)
      ? src.conflictPolicy
      : base.conflictPolicy,
    defaultProfileId: src.defaultProfileId ? String(src.defaultProfileId) : base.defaultProfileId,
  };
}

/**
 * Полное состояние подсистемы маркировки аппаратов.
 */
export function createDeviceNumberingState(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const settings = normalizeDeviceSettings(src.settings);
  const profiles = normalizeDeviceProfiles(src.profiles);
  if (!profiles.some((p) => p.id === settings.defaultProfileId)) {
    settings.defaultProfileId = profiles[0]?.id || 'default';
  }
  return {
    settings,
    profiles,
  };
}

// ---------------------------------------------------------------------------
// Режим профиля
// ---------------------------------------------------------------------------

function deviceProfileMode(profile, settings) {
  return (profile && profile.mode) || settings.mode || 'sequential';
}

function deviceResetKey(settings, device, profile) {
  const reset = (profile && profile.reset) || settings.reset || 'none';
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
// Контекст для профиля
// ---------------------------------------------------------------------------

function deviceContext(device, template) {
  return {
    layerId: device._layerId || '',
    componentPrefixes: [template?.defaultBcoPrefix || 'X'],
    colors: [],
    strokeWidth: 0,
    customTags: [],
    category: template?.category || 'power',
    templateId: device.templateId || '',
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
 * @param {Array} profiles - профили маркировки
 * @param {string} scope - область: 'all', 'selection', 'layer'
 * @param {Array} selectedIds - ID выделенных устройств
 * @param {string} activeLayerId - ID активного слоя
 * @returns {{ assignments: Array, conflicts: Array, duplicates: Array, processed: number }}
 */
export function markDevices({
  devices = [],
  settings: rawSettings,
  profiles: rawProfiles,
  scope = null,
  selectedIds = [],
  activeLayerId = null,
} = {}) {
  const settings = normalizeDeviceSettings(rawSettings);
  const profiles = normalizeDeviceProfiles(rawProfiles);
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
    const context = deviceContext(device, template);
    const profile = selectProfile(profiles, context, settings.defaultProfileId) || createDefaultDeviceProfile();
    const mode = deviceProfileMode(profile, settings);
    const groupKey = deviceResetKey(settings, device, profile);

    const existingBco = String(device.bco || '').trim();

    // Если БЦО заблокирован — пропускаем
    if (device.bcoLocked) {
      continue;
    }

    // Если сохраняем существующие и БЦО уже есть — пропускаем
    if (existingBco && settings.preserveExisting) {
      continue;
    }

    // Определяем префикс: профиль → шаблон → настройки
    const profilePrefix = String(profile.prefix || '');
    const templatePrefix = String(template.defaultBcoPrefix || 'X');
    const settingsPrefix = String(settings.prefix || '');
    const effectivePrefix = profilePrefix || templatePrefix || settingsPrefix || 'X';

    const start = Number.isFinite(Number(profile.start)) ? Number(profile.start) : settings.start;
    const step = Number(profile.step) || settings.step || 1;
    let value = counters.has(groupKey) ? counters.get(groupKey) : start;
    if (settings.fillGaps) value = Math.min(value, start);

    let bco = '';
    for (let guard = 0; guard < 100000; guard++) {
      const ctx = {
        number: value,
        prefix: effectivePrefix,
        suffix: profile.suffix || settings.suffix || '',
        layer: device._layerName || device._layerId || '',
        device: template.name || '',
        index: value,
        count: sorted.length,
        custom: {},
      };
      const baseTpl = effectiveTemplate(profile.template, effectivePrefix, profile.suffix || settings.suffix || '');
      let candidate = formatTemplate(baseTpl, ctx);
      if (!candidate) {
        candidate = `${effectivePrefix}${formatNumberValue(value, profile.padding || settings.padding)}${profile.suffix || settings.suffix || ''}`;
      }

      const upperCandidate = candidate.toUpperCase();
      if (!used.has(upperCandidate)) {
        bco = candidate;
        counters.set(groupKey, value + step);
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
        counters.set(groupKey, value + step);
        used.add(bco.toUpperCase());
        break;
      }
      if (settings.conflictPolicy === 'error') {
        conflicts.push({ type: 'duplicate', bco: candidate, deviceId: device.deviceId });
        counters.set(groupKey, value + step);
        break;
      }
      value += step;
    }

    if (!bco) continue;

    assignments.push({
      deviceId: device.deviceId,
      bco,
      profileId: profile.id,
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

export function previewDeviceNumber(settings, profiles, value = 1, extra = {}) {
  const normalizedSettings = normalizeDeviceSettings(settings);
  const normalizedProfiles = normalizeDeviceProfiles(profiles);
  const profile = selectProfile(normalizedProfiles, extra, normalizedSettings.defaultProfileId)
    || createDefaultDeviceProfile();
  const templatePrefix = String(extra.templatePrefix || profile.prefix || normalizedSettings.prefix || 'X');
  const suffix = profile.suffix || normalizedSettings.suffix || '';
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
  const template = effectiveTemplate(profile.template, templatePrefix, suffix);
  const text = formatTemplate(template, ctx);
  if (text) return text;
  return `${templatePrefix}${formatNumberValue(value, normalizedSettings.padding)}${suffix}`;
}
