// ============================================================================
// WireNumbering.js — нумерация проводов: настройки, шаблоны,
// режимы (perWire / perNet / perSegment / perChain), конфликты.
// ============================================================================

import { getWireFullNumber } from './WireGraph.js';
import {
  formatNumberValue,
  validateTemplate,
  formatTemplate,
  effectiveTemplate,
  num,
  KNOWN_TOKENS,
} from './MarkingCore.js';

export const NUMBERING_MODES = [
  { value: 'perWire', label: 'Каждый провод' },
  { value: 'perNet', label: 'Одна цепь — один номер' },
  { value: 'perSegment', label: 'Каждый сегмент' },
  { value: 'perChain', label: 'Последовательно вдоль цепи' },
];

export const RESET_MODES = [
  { value: 'none', label: 'Не сбрасывать' },
  { value: 'layer', label: 'По слою' },
  { value: 'page', label: 'По странице' },
  { value: 'net', label: 'По цепи' },
];

export const ORDER_MODES = [
  { value: 'leftRight', label: 'Слева направо' },
  { value: 'topDown', label: 'Сверху вниз' },
  { value: 'net', label: 'По цепи' },
];

export const CONFLICT_POLICIES = [
  { value: 'nextFree', label: 'Искать следующий свободный' },
  { value: 'suffix', label: 'Добавлять суффикс' },
  { value: 'error', label: 'Сообщать об ошибке' },
];

// ---------------------------------------------------------------------------
// Значения по умолчанию
// ---------------------------------------------------------------------------

export function createDefaultSettings() {
  return {
    mode: 'perNet',
    scope: 'all',
    start: 1,
    step: 1,
    padding: 0,
    prefix: '',
    suffix: '',
    separator: '',
    template: '{number}',
    reset: 'none',
    order: 'leftRight',
    preserveExisting: false,
    fillGaps: false,
    conflictPolicy: 'nextFree',
    showLabels: true,
    // Размер и цвет как у подписей выводов / префикса компонента
    fontSize: 9,
    labelColor: '#1d4ed8',
  };
}

// ---------------------------------------------------------------------------
// Нормализация
// ---------------------------------------------------------------------------

export function normalizeSettings(raw) {
  const base = createDefaultSettings();
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    mode: NUMBERING_MODES.some((m) => m.value === src.mode) ? src.mode : base.mode,
    scope: ['all', 'selection', 'layer'].includes(src.scope) ? src.scope : base.scope,
    start: num(src.start, base.start),
    step: num(src.step, base.step) || 1,
    padding: Math.max(0, Math.trunc(num(src.padding, base.padding))),
    prefix: src.prefix !== undefined ? String(src.prefix) : base.prefix,
    suffix: src.suffix !== undefined ? String(src.suffix) : base.suffix,
    separator: src.separator !== undefined ? String(src.separator) : base.separator,
    template: typeof src.template === 'string' && src.template ? src.template : base.template,
    reset: RESET_MODES.some((r) => r.value === src.reset) ? src.reset : base.reset,
    order: ORDER_MODES.some((o) => o.value === src.order) ? src.order : base.order,
    preserveExisting: src.preserveExisting !== false,
    fillGaps: src.fillGaps === true,
    conflictPolicy: CONFLICT_POLICIES.some((c) => c.value === src.conflictPolicy)
      ? src.conflictPolicy
      : base.conflictPolicy,
    showLabels: src.showLabels !== false,
    fontSize: Math.max(8, num(src.fontSize, base.fontSize)),
    labelColor: src.labelColor ? String(src.labelColor) : base.labelColor,
  };
}

export function normalizeNet(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    netId: src.netId ? String(src.netId) : '',
    wireIds: Array.isArray(src.wireIds) ? [...src.wireIds] : [],
    nodeKeys: Array.isArray(src.nodeKeys) ? [...src.nodeKeys] : [],
    commonNodeIds: Array.isArray(src.commonNodeIds) ? [...src.commonNodeIds] : [],
    bounds: src.bounds && typeof src.bounds === 'object' ? { ...src.bounds } : null,
    attributes: src.attributes && typeof src.attributes === 'object' ? { ...src.attributes } : {},
    number: src.number !== undefined ? String(src.number) : '',
    numberLocked: src.numberLocked === true,
  };
}

export function normalizeCommonNode(raw, index = 0) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    id: src.id ? String(src.id) : `common_${Date.now()}_${index}`,
    name: src.name ? String(src.name) : `Общий узел ${index + 1}`,
    x: num(src.x, 0),
    y: num(src.y, 0),
    kind: ['junction', 'bus', 'terminalBlock', 'ground', 'custom'].includes(src.kind) ? src.kind : 'custom',
    memberNodeKeys: Array.isArray(src.memberNodeKeys) ? src.memberNodeKeys.map(String) : [],
    number: src.number !== undefined ? String(src.number) : '',
    numberLocked: src.numberLocked === true,
    note: src.note !== undefined ? String(src.note) : '',
  };
}

export function createDefaultTableState() {
  return {
    columns: [
      'fullNumber', 'start', 'end', 'netNumber', 'netId', 'commonNode',
      'phase', 'layer', 'section', 'color', 'length', 'note', 'locked', 'status',
    ],
    hiddenColumns: [],
    sort: { key: 'fullNumber', descending: false },
    filters: { status: 'all', layerId: null, hasNumber: null, locked: null },
    groupBy: 'net',
    search: '',
  };
}

export function normalizeTableState(raw) {
  const base = createDefaultTableState();
  const src = raw && typeof raw === 'object' ? raw : {};
  const sort = src.sort && typeof src.sort === 'object' ? src.sort : base.sort;
  const filters = src.filters && typeof src.filters === 'object' ? src.filters : base.filters;
  return {
    columns: Array.isArray(src.columns) && src.columns.length ? src.columns.map(String) : base.columns,
    hiddenColumns: Array.isArray(src.hiddenColumns) ? src.hiddenColumns.map(String) : [],
    sort: { key: sort.key ? String(sort.key) : base.sort.key, descending: sort.descending === true },
    filters: {
      status: ['all', 'ok', 'empty', 'duplicate', 'conflict'].includes(filters.status) ? filters.status : 'all',
      layerId: filters.layerId ? String(filters.layerId) : null,
      hasNumber: filters.hasNumber === true || filters.hasNumber === false ? filters.hasNumber : null,
      locked: filters.locked === true || filters.locked === false ? filters.locked : null,
    },
    groupBy: ['net', 'commonNode', 'none'].includes(src.groupBy) ? src.groupBy : base.groupBy,
    search: src.search ? String(src.search) : '',
  };
}

/**
 * Полное состояние подсистемы нумерации (сохраняется в проекте).
 */
export function createWireNumberingState(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    settings: normalizeSettings(src.settings),
    nets: Array.isArray(src.nets) ? src.nets.map(normalizeNet).filter((n) => n.netId) : [],
    commonNodes: Array.isArray(src.commonNodes) ? src.commonNodes.map(normalizeCommonNode) : [],
    table: normalizeTableState(src.table),
    netCounter: Math.max(0, Math.trunc(num(src.netCounter, 0))),
  };
}

// ---------------------------------------------------------------------------
// Рэ-экспорт общих утилит из MarkingCore
// ---------------------------------------------------------------------------

export {
  formatNumberValue,
  validateTemplate,
  formatTemplate,
  effectiveTemplate,
};

// ---------------------------------------------------------------------------
// Нумерация
// ---------------------------------------------------------------------------

function resetKey(settings, net, wire) {
  const reset = settings.reset || 'none';
  if (reset === 'layer') return String((net.attributes && net.attributes.layerId) || wire?.layerId || '');
  if (reset === 'page') return String((net.attributes && net.attributes.section) || wire?.section || '1');
  if (reset === 'net') return String(net.netId || '');
  return '__all__';
}

function compareNets(order) {
  if (order === 'topDown') {
    return (a, b) => (a.bounds?.y || 0) - (b.bounds?.y || 0) || (a.bounds?.x || 0) - (b.bounds?.x || 0);
  }
  if (order === 'net') {
    return (a, b) => String(a.netId).localeCompare(String(b.netId), undefined, { numeric: true });
  }
  return (a, b) => (a.bounds?.x || 0) - (b.bounds?.x || 0) || (a.bounds?.y || 0) - (b.bounds?.y || 0);
}

function netContext(net, wire, extra = {}) {
  const attributes = net.attributes || {};
  return {
    layerId: attributes.layerId || wire?.layerId || '',
    colors: [attributes.color || wire?.stroke || ''].filter(Boolean),
    strokeWidth: Number.isFinite(Number(attributes.strokeWidth))
      ? Number(attributes.strokeWidth)
      : Number(wire?.strokeWidth) || 0,
    customTags: Array.isArray(wire?.customTags) ? wire.customTags : [],
    componentPrefixes: extra.componentPrefixes || [],
  };
}

/**
 * Основная функция нумерации.
 * Нумерует ВСЕ провода (не заблокированные) — старые номера перезаписываются.
 *
 * @returns {{ assignments: Array, netNumbers: Array, conflicts: Array, duplicates: Array, processed: number }}
 */
export function numberWires({
  wires = [],
  nets = [],
  settings: rawSettings,
  scope = null,
  selectedIds = [],
  activeLayerId = null,
  layerNames = {},
  netPrefixes = new Map(),
} = {}) {
  const settings = normalizeSettings(rawSettings);
  const effectiveScope = scope || settings.scope || 'all';
  const selected = new Set(selectedIds || []);
  const baseTemplate = effectiveTemplate(settings.template, settings.prefix, settings.suffix);

  // ---------------------------------------------------------------------------
  // 1. Фильтрация проводов по scope
  // ---------------------------------------------------------------------------
  let targetWires = Array.from(wires || []);

  if (effectiveScope === 'selection') {
    targetWires = targetWires.filter((w) => selected.has(w.id));
  } else if (effectiveScope === 'layer' && activeLayerId) {
    targetWires = targetWires.filter((w) => w.layerId === activeLayerId);
  }

  // ---------------------------------------------------------------------------
  // 2. Группировка проводов по netId (для perNet) или по слоям (для reset)
  // ---------------------------------------------------------------------------
  const netById = new Map((nets || []).map((n) => [n.netId, n]));
  const used = new Set();
  const counters = new Map();
  const assignments = [];
  const netNumbers = [];
  const conflicts = [];

  // Резервируем номера заблокированных проводов (чтобы не дублировать)
  for (const wire of targetWires) {
    if (wire.numberLocked) {
      const val = getWireFullNumber(wire).trim();
      if (val) used.add(val);
    }
  }

  const mode = settings.mode || 'perNet';

  // ---------------------------------------------------------------------------
  // perNet: группируем провода по netId, всем проводам цепи — ОДИН номер
  // ---------------------------------------------------------------------------
  if (mode === 'perNet') {
    // Группируем провода по netId
    const netsMap = new Map(); // netId -> [wires]
    for (const wire of targetWires) {
      const key = wire.netId || '__noNet__';
      if (!netsMap.has(key)) netsMap.set(key, []);
      netsMap.get(key).push(wire);
    }

    // Сортируем группы: сначала с netId, затем без
    const sortedKeys = [...netsMap.keys()].sort((a, b) => {
      if (a === '__noNet__') return 1;
      if (b === '__noNet__') return -1;
      const wiresA = netsMap.get(a);
      const wiresB = netsMap.get(b);
      // Получаем bounds из первого провода каждой группы
      const boundsA = typeof wiresA[0].getBounds === 'function' ? wiresA[0].getBounds() : {};
      const boundsB = typeof wiresB[0].getBounds === 'function' ? wiresB[0].getBounds() : {};
      return compareNets(settings.order)({ bounds: boundsA }, { bounds: boundsB });
    });

    for (const netId of sortedKeys) {
      const netWires = netsMap.get(netId);
      if (!netWires.length) continue;

      const net = netId !== '__noNet__' ? netById.get(netId) : null;
      const firstWire = netWires[0];
      const context = netContext(net || {}, firstWire, {
        componentPrefixes: netPrefixes.get(netId) || [],
      });
      const groupKey = resetKey(settings, net || {}, firstWire);
      const count = netWires.length;

      // Конфликт: заблокированные провода цепи имеют разные номера
      const lockedWires = netWires.filter((w) => w.numberLocked && getWireFullNumber(w).trim());
      if (lockedWires.length > 1) {
        const lockedNumbers = new Set(lockedWires.map((w) => getWireFullNumber(w).trim()));
        if (lockedNumbers.size > 1) {
          conflicts.push({
            type: 'locked_conflict',
            number: lockedWires.map((w) => getWireFullNumber(w).trim()).join(', '),
            netId: netId === '__noNet__' ? null : netId,
          });
        }
      }

      // Определяем номер для цепи
      let netNumber = lockedWires.length ? getWireFullNumber(lockedWires[0]).trim() : '';

      if (!netNumber) {
        const wire = firstWire;
        const wirePrefix = String(wire.numberPrefix || '');
        const effectivePrefix = wirePrefix || settings.prefix || '';
        const effectiveSuffix = settings.suffix || '';
        const ctx = {
          ...context,
          number: 0,
          prefix: effectivePrefix,
          suffix: effectiveSuffix,
          layer: layerNames[context.layerId] || context.layerId || '',
          section: (net && net.attributes && net.attributes.section) || wire.section || '',
          net: netId === '__noNet__' ? '' : netId,
          device: '',
          pin: '',
          phase: (net && net.attributes && net.attributes.phase) || wire.phase || '',
          potential: wire.potential || '',
          index: 1,
          count,
          custom: wire.customTags && typeof wire.customTags === 'object' ? wire.customTags : {},
        };

        let value = counters.has(groupKey) ? counters.get(groupKey) : settings.start;
        if (settings.fillGaps) value = Math.min(value, settings.start);

        for (let guard = 0; guard < 100000; guard++) {
          ctx.number = value;
          let candidate = formatTemplate(baseTemplate, ctx);
          if (!candidate) {
            candidate = `${effectivePrefix}${formatNumberValue(value, settings.padding)}${effectiveSuffix}`;
          }
          if (!used.has(candidate)) {
            netNumber = candidate;
            counters.set(groupKey, value + settings.step);
            break;
          }
          if (settings.conflictPolicy === 'suffix') {
            let n = 2;
            let suffixed = `${candidate}-${n}`;
            while (used.has(suffixed) && n < 10000) {
              n += 1;
              suffixed = `${candidate}-${n}`;
            }
            netNumber = suffixed;
            counters.set(groupKey, value + settings.step);
            break;
          }
          if (settings.conflictPolicy === 'error') {
            conflicts.push({ type: 'duplicate', number: candidate, netId: netId === '__noNet__' ? null : netId, wireId: firstWire.id });
            counters.set(groupKey, value + settings.step);
            break;
          }
          value += settings.step;
        }
      }

      if (netNumber) {
        used.add(netNumber);
        netNumbers.push({ netId: netId === '__noNet__' ? null : netId, number: netNumber });
        // Присваиваем номер ВСЕМ проводам цепи (кроме заблокированных)
        for (const wire of netWires) {
          if (wire.numberLocked) continue;
          assignments.push({
            wireId: wire.id,
            netId: netId === '__noNet__' ? null : netId,
            number: netNumber,
            locked: false,
            perNet: true,
          });
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Режимы perWire / perSegment / perChain — нумерация каждого провода отдельно
  // ---------------------------------------------------------------------------
  if (mode !== 'perNet') {
    // Сортируем все провода
    targetWires.sort((a, b) => {
      const ptsA = typeof a.getPoints === 'function' ? a.getPoints() : [];
      const ptsB = typeof b.getPoints === 'function' ? b.getPoints() : [];
      const ax = ptsA[0]?.x ?? 0;
      const ay = ptsA[0]?.y ?? 0;
      const bx = ptsB[0]?.x ?? 0;
      const by = ptsB[0]?.y ?? 0;
      if (settings.order === 'topDown') return ay - by || ax - bx;
      return ax - bx || ay - by;
    });

    const groupKeys = new Map(); // reset key -> counter
    for (let i = 0; i < targetWires.length; i++) {
      const wire = targetWires[i];
      if (wire.numberLocked) continue;

      const net = wire.netId ? netById.get(wire.netId) : null;
      const context = netContext(net || {}, wire, {
        componentPrefixes: netPrefixes.get(wire.netId) || [],
      });
      const groupKey = resetKey(settings, net || {}, wire);
      const count = targetWires.length;

      const wirePrefix = String(wire.numberPrefix || '');
      const effectivePrefix = wirePrefix || settings.prefix || '';
      const effectiveSuffix = settings.suffix || '';
      const ctx = {
        ...context,
        number: 0,
        prefix: effectivePrefix,
        suffix: effectiveSuffix,
        layer: layerNames[context.layerId] || context.layerId || '',
        section: (net && net.attributes && net.attributes.section) || wire.section || '',
        net: wire.netId || '',
        device: '',
        pin: '',
        phase: (net && net.attributes && net.attributes.phase) || wire.phase || '',
        potential: wire.potential || '',
        index: i + 1,
        count,
        custom: wire.customTags && typeof wire.customTags === 'object' ? wire.customTags : {},
      };

      let value = groupKeys.has(groupKey) ? groupKeys.get(groupKey) : settings.start;
      if (settings.fillGaps) value = Math.min(value, settings.start);

      let number = '';
      for (let guard = 0; guard < 100000; guard++) {
        ctx.number = value;
        let candidate = formatTemplate(baseTemplate, ctx);
        if (!candidate) {
          candidate = `${effectivePrefix}${formatNumberValue(value, settings.padding)}${effectiveSuffix}`;
        }
        if (!used.has(candidate)) {
          number = candidate;
          groupKeys.set(groupKey, value + settings.step);
          break;
        }
        if (settings.conflictPolicy === 'suffix') {
          let n = 2;
          let suffixed = `${candidate}-${n}`;
          while (used.has(suffixed) && n < 10000) {
            n += 1;
            suffixed = `${candidate}-${n}`;
          }
          number = suffixed;
          groupKeys.set(groupKey, value + settings.step);
          break;
        }
        if (settings.conflictPolicy === 'error') {
          conflicts.push({ type: 'duplicate', number: candidate, netId: wire.netId, wireId: wire.id });
          groupKeys.set(groupKey, value + settings.step);
          break;
        }
        value += settings.step;
      }

      if (number) {
        used.add(number);
        assignments.push({ wireId: wire.id, netId: wire.netId, number, locked: false, perNet: false });
      }
    }
  }

  return {
    assignments,
    netNumbers,
    conflicts,
    duplicates: [],
    processed: targetWires.length,
  };
}

/**
 * Предпросмотр номера для диалога настроек.
 */
export function previewNumber(settings, value = 1, extra = {}) {
  const normalizedSettings = normalizeSettings(settings);
  const prefix = extra.prefix || normalizedSettings.prefix || '';
  const suffix = normalizedSettings.suffix || '';
  const ctx = {
    number: value,
    prefix,
    suffix,
    layer: extra.layer || '',
    section: extra.section || '',
    net: extra.net || '',
    device: extra.device || '',
    pin: extra.pin || '',
    phase: extra.phase || '',
    potential: extra.potential || '',
    index: extra.index || 1,
    count: extra.count || 1,
    custom: extra.custom || {},
  };
  const template = effectiveTemplate(normalizedSettings.template, prefix, suffix);
  const text = formatTemplate(template, ctx);
  if (text) return text;
  return `${prefix}${formatNumberValue(value, normalizedSettings.padding)}${suffix}`;
}
