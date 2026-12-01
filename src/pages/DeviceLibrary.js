// ============================================================================
// DeviceLibrary.js — библиотека шаблонов составных аппаратов
//  • встроенные шаблоны (пускатель, контактор, реле)
//  • пользовательские шаблоны (localStorage)
//  • утилиты автонумерации БЦО
//
// Шаблон аппарата не содержит графики. Он описывает набор частей, каждая из
// которых ссылается на symbolId из ComponentLibrary и список активных выводов.
// ============================================================================

const STORAGE_TEMPLATES = 'cad_device_templates_v1';

// ---------------------------------------------------------------------------
// Встроенные шаблоны аппаратов
// ---------------------------------------------------------------------------

export const BUILTIN_DEVICE_TEMPLATES = {
  lc1d09: {
    templateId: 'lc1d09',
    name: 'Пускатель Schneider LC1D09',
    defaultBcoPrefix: 'KM',
    category: 'power',
    isBuiltin: true,
    parts: [
      {
        partId: 'coil',
        name: 'Катушка',
        symbolId: 'coil_km',
        activePins: ['A1', 'A2'],
        role: 'coil',
      },
      {
        partId: 'main',
        name: 'Главный контакт',
        symbolId: 'contact_no',
        activePins: ['1', '2'],
        role: 'mainContact',
      },
      {
        partId: 'aux',
        name: 'Вспомогательный контакт',
        symbolId: 'contact_aux_no',
        activePins: ['13', '14'],
        role: 'auxContact',
      },
    ],
  },
  contactor_simple: {
    templateId: 'contactor_simple',
    name: 'Контактор трёхфазный',
    defaultBcoPrefix: 'KM',
    category: 'power',
    isBuiltin: true,
    parts: [
      {
        partId: 'coil',
        name: 'Катушка',
        symbolId: 'coil_km',
        activePins: ['A1', 'A2'],
        role: 'coil',
      },
      {
        partId: 'main1',
        name: 'Главный контакт 1',
        symbolId: 'contact_no',
        activePins: ['1', '2'],
        role: 'mainContact',
      },
      {
        partId: 'main2',
        name: 'Главный контакт 2',
        symbolId: 'contact_no',
        activePins: ['1', '2'],
        role: 'mainContact',
      },
      {
        partId: 'aux',
        name: 'Вспомогательный контакт',
        symbolId: 'contact_aux_no',
        activePins: ['13', '14'],
        role: 'auxContact',
      },
    ],
  },
  relay_k: {
    templateId: 'relay_k',
    name: 'Реле управления',
    defaultBcoPrefix: 'K',
    category: 'control',
    isBuiltin: true,
    parts: [
      {
        partId: 'coil',
        name: 'Катушка реле',
        symbolId: 'coil_k',
        activePins: ['A1', 'A2'],
        role: 'coil',
      },
      {
        partId: 'contact_no',
        name: 'Замыкающий контакт',
        symbolId: 'contact_aux_no',
        activePins: ['13', '14'],
        role: 'auxContact',
      },
      {
        partId: 'contact_nc',
        name: 'Размыкающий контакт',
        symbolId: 'contact_aux_nc',
        activePins: ['13', '14'],
        role: 'auxContact',
      },
    ],
  },
};

export const DEVICE_CATEGORIES = [
  { id: 'all', name: 'Все' },
  { id: 'power', name: 'Силовые' },
  { id: 'control', name: 'Управление' },
  { id: 'custom', name: 'Мои' },
];

// ---------------------------------------------------------------------------
// Состояние
// ---------------------------------------------------------------------------

let customTemplates = [];
let initialized = false;
const listeners = new Set();

function notify() {
  listeners.forEach((fn) => {
    try { fn(); } catch (e) { console.warn(e); }
  });
}

export function subscribeDeviceTemplates(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function makePartId() {
  return `part_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

function normalizePins(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((p) => String(p === undefined || p === null ? '' : p).trim())
    .filter(Boolean);
}

export function normalizeDeviceTemplate(data = {}) {
  const parts = (Array.isArray(data.parts) ? data.parts : [])
    .map((part, index) => ({
      partId: String(part.partId || `part_${index + 1}`),
      name: String(part.name || `Часть ${index + 1}`),
      symbolId: String(part.symbolId || ''),
      activePins: normalizePins(part.activePins),
      role: String(part.role || 'auxContact'),
    }))
    .filter((part) => !!part.symbolId);

  return {
    templateId: String(data.templateId || ''),
    name: String(data.name || 'Аппарат'),
    defaultBcoPrefix: String(data.defaultBcoPrefix || 'KM').trim() || 'KM',
    category: String(data.category || 'power'),
    isBuiltin: data.isBuiltin === true,
    parts,
  };
}

export function initDeviceLibrary() {
  if (initialized) return;
  initialized = true;
  try {
    const raw = localStorage.getItem(STORAGE_TEMPLATES);
    if (raw) {
      const parsed = JSON.parse(raw);
      customTemplates = Array.isArray(parsed) ? parsed.map(normalizeDeviceTemplate) : [];
    }
  } catch (e) {
    customTemplates = [];
  }
  notify();
}

function persist() {
  try {
    localStorage.setItem(STORAGE_TEMPLATES, JSON.stringify(customTemplates));
  } catch (e) { /* ignore */ }
}

// ---------------------------------------------------------------------------
// Доступ
// ---------------------------------------------------------------------------

export function getAllDeviceTemplates() {
  const builtins = Object.values(BUILTIN_DEVICE_TEMPLATES).map(clone);
  const customs = customTemplates.map(clone);
  return [...builtins, ...customs];
}

export function getDeviceTemplate(templateId) {
  if (!templateId) return null;
  if (BUILTIN_DEVICE_TEMPLATES[templateId]) {
    return clone(BUILTIN_DEVICE_TEMPLATES[templateId]);
  }
  const found = customTemplates.find((t) => t.templateId === templateId);
  return found ? clone(found) : null;
}

export function getDeviceTemplatePart(template, partId) {
  if (!template || !Array.isArray(template.parts)) return null;
  return template.parts.find((p) => p.partId === partId) || null;
}

export function getDefaultDevicePart(template) {
  if (!template || !Array.isArray(template.parts) || !template.parts.length) return null;
  return template.parts.find((p) => p.role === 'coil') || template.parts[0];
}

export function getDeviceTemplatesSnapshot() {
  return clone(customTemplates);
}

export function restoreDeviceTemplatesSnapshot(snapshot) {
  customTemplates = Array.isArray(snapshot)
    ? snapshot.map(normalizeDeviceTemplate)
    : [];
  persist();
  notify();
}

// ---------------------------------------------------------------------------
// Изменение
// ---------------------------------------------------------------------------

export function createDeviceTemplate(data) {
  const templateId = `dt_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const template = normalizeDeviceTemplate({
    ...data,
    templateId,
    isBuiltin: false,
  });
  customTemplates.push(template);
  persist();
  notify();
  return templateId;
}

export function updateDeviceTemplate(templateId, data) {
  const index = customTemplates.findIndex((t) => t.templateId === templateId);
  if (index < 0) return false;
  customTemplates[index] = normalizeDeviceTemplate({
    ...customTemplates[index],
    ...data,
    templateId,
    isBuiltin: false,
  });
  persist();
  notify();
  return true;
}

export function deleteDeviceTemplate(templateId) {
  const before = customTemplates.length;
  customTemplates = customTemplates.filter((t) => t.templateId !== templateId);
  if (customTemplates.length === before) return false;
  persist();
  notify();
  return true;
}

export function duplicateDeviceTemplate(templateId) {
  const source = getDeviceTemplate(templateId);
  if (!source) return null;
  return createDeviceTemplate({
    ...source,
    name: `${source.name} (копия)`,
    templateId: undefined,
    isBuiltin: false,
  });
}

// ---------------------------------------------------------------------------
// БЦО
// ---------------------------------------------------------------------------

export function nextBco(prefix, usedBcos) {
  const safePrefix = String(prefix || 'X').trim() || 'X';
  const used = new Set(
    (usedBcos || []).map((b) => String(b || '').trim().toUpperCase())
  );
  let n = 1;
  while (used.has(`${safePrefix}${n}`.toUpperCase())) n += 1;
  return `${safePrefix}${n}`;
}
