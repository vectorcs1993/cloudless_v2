// ============================================================================
// WireNumbering.js — нумерация проводов: настройки, профили, правила,
// шаблоны, режимы (perWire / perNet / perSegment / perChain), конфликты.
// ============================================================================

import { getWireFullNumber } from './WireGraph.js';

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

export const KNOWN_TOKENS = new Set([
  'number', 'prefix', 'suffix', 'layer', 'section', 'net', 'device',
  'pin', 'phase', 'potential', 'index', 'count', 'custom',
]);

const TOKEN_RE = /\{([^{}]+)\}/g;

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
    reset: 'none',
    order: 'leftRight',
    preserveExisting: true,
    fillGaps: false,
    conflictPolicy: 'nextFree',
    showLabels: true,
    // Размер и цвет как у подписей выводов / префикса компонента
    fontSize: 9,
    labelColor: '#1d4ed8',
    defaultProfileId: 'default',
  };
}

export function createDefaultProfile() {
  return {
    id: 'default',
    name: 'По умолчанию',
    description: 'Базовый профиль нумерации',
    enabled: true,
    priority: 0,
    matcher: {
      layerIds: [],
      componentPrefixes: [],
      netClasses: [],
      colors: [],
      minStrokeWidth: null,
      maxStrokeWidth: null,
      customTags: [],
    },
    template: '{number}',
    prefix: '',
    suffix: '',
    start: 1,
    step: 1,
    padding: 0,
    reset: 'none',
    // null — наследовать режим из общих настроек
    mode: null,
  };
}

export function createDefaultTableState() {
  return {
    columns: [
      'number', 'netId', 'commonNode', 'start', 'end', 'layer',
      'section', 'color', 'phase', 'length', 'note', 'locked', 'status',
    ],
    hiddenColumns: [],
    sort: { key: 'number', descending: false },
    filters: { status: 'all', layerId: null, hasNumber: null, locked: null },
    groupBy: 'net',
    search: '',
  };
}

// ---------------------------------------------------------------------------
// Нормализация
// ---------------------------------------------------------------------------

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeMatcher(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const arr = (v) => (Array.isArray(v) ? v.map(String) : []);
  return {
    layerIds: arr(src.layerIds),
    componentPrefixes: arr(src.componentPrefixes),
    netClasses: arr(src.netClasses),
    colors: arr(src.colors),
    minStrokeWidth: src.minStrokeWidth === undefined || src.minStrokeWidth === null || src.minStrokeWidth === ''
      ? null
      : num(src.minStrokeWidth, null),
    maxStrokeWidth: src.maxStrokeWidth === undefined || src.maxStrokeWidth === null || src.maxStrokeWidth === ''
      ? null
      : num(src.maxStrokeWidth, null),
    customTags: arr(src.customTags),
  };
}

export function normalizeProfile(raw, index = 0) {
  const base = createDefaultProfile();
  const src = raw && typeof raw === 'object' ? raw : {};
  const matcher = normalizeMatcher(src.matcher);
  const template = typeof src.template === 'string' && src.template ? src.template : base.template;
  return {
    id: src.id ? String(src.id) : `profile_${Date.now()}_${index}`,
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
    reset: RESET_MODES.some((r) => r.value === src.reset) ? src.reset : 'none',
    // null — наследовать режим из настроек (по умолчанию perNet)
    mode: NUMBERING_MODES.some((m) => m.value === src.mode) ? src.mode : null,
  };
}

export function normalizeProfiles(raw) {
  if (!Array.isArray(raw) || !raw.length) return [createDefaultProfile()];
  const list = raw.map((p, i) => normalizeProfile(p, i));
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
    defaultProfileId: src.defaultProfileId ? String(src.defaultProfileId) : base.defaultProfileId,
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
    profileId: src.profileId ? String(src.profileId) : null,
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
  const settings = normalizeSettings(src.settings);
  const profiles = normalizeProfiles(src.profiles);
  if (!profiles.some((p) => p.id === settings.defaultProfileId)) {
    settings.defaultProfileId = profiles[0]?.id || 'default';
  }
  return {
    settings,
    profiles,
    nets: Array.isArray(src.nets) ? src.nets.map(normalizeNet).filter((n) => n.netId) : [],
    commonNodes: Array.isArray(src.commonNodes) ? src.commonNodes.map(normalizeCommonNode) : [],
    table: normalizeTableState(src.table),
    netCounter: Math.max(0, Math.trunc(num(src.netCounter, 0))),
  };
}

// ---------------------------------------------------------------------------
// Шаблоны
// ---------------------------------------------------------------------------

export function formatNumberValue(value, fmt) {
  const n = Number(value);
  const safe = Number.isFinite(n) ? n : 0;
  if (!fmt) return String(safe);
  // Поддержка {number:03} и {number:3}
  const m = /^0*(\d+)$/.exec(fmt);
  if (m) {
    const width = Math.max(0, parseInt(m[1], 10) || 0);
    const sign = safe < 0 ? '-' : '';
    return sign + String(Math.abs(safe)).padStart(width, '0');
  }
  return String(safe);
}

export function validateTemplate(template) {
  const unknown = [];
  if (!template) return { ok: true, unknown };
  const s = String(template).replace(/\{\{/g, '\u0001').replace(/\}\}/g, '\u0002');
  let m;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(s))) {
    const raw = m[1].trim();
    const idx = raw.indexOf(':');
    const name = idx === -1 ? raw : raw.slice(0, idx);
    if (!KNOWN_TOKENS.has(name)) unknown.push(raw);
  }
  return { ok: unknown.length === 0, unknown };
}

/**
 * Подстановка токенов шаблона.
 * Поддерживаются: {number}, {number:03}, {prefix}, {suffix}, {layer}, {section},
 * {net}, {device}, {pin}, {phase}, {potential}, {index}, {count}, {custom:tag}.
 */
export function formatTemplate(template, context = {}) {
  if (template === undefined || template === null || template === '') return '';
  const ctx = context || {};
  const OPEN = '\u0001';
  const CLOSE = '\u0002';
  const source = String(template).replace(/\{\{/g, OPEN).replace(/\}\}/g, CLOSE);
  const result = source.replace(TOKEN_RE, (match, raw) => {
    const trimmed = String(raw).trim();
    const idx = trimmed.indexOf(':');
    const name = idx === -1 ? trimmed : trimmed.slice(0, idx);
    const fmt = idx === -1 ? '' : trimmed.slice(idx + 1);
    let value;
    if (name === 'custom') {
      const tags = ctx.custom || {};
      value = tags[fmt];
    } else if (name === 'number') {
      value = formatNumberValue(ctx.number, fmt);
    } else {
      value = ctx[name];
    }
    return value === undefined || value === null ? '' : String(value);
  });
  return result.split(OPEN).join('{').split(CLOSE).join('}');
}

// ---------------------------------------------------------------------------
// Профили и правила
// ---------------------------------------------------------------------------

export function profileMatches(profile, context = {}) {
  if (!profile || profile.enabled === false) return false;
  const m = profile.matcher || {};
  const ctx = context || {};
  if (Array.isArray(m.layerIds) && m.layerIds.length) {
    if (!ctx.layerId || !m.layerIds.includes(String(ctx.layerId))) return false;
  }
  if (Array.isArray(m.componentPrefixes) && m.componentPrefixes.length) {
    const prefixes = (ctx.componentPrefixes || []).map(String);
    if (!prefixes.some((p) => m.componentPrefixes.includes(p))) return false;
  }
  if (Array.isArray(m.colors) && m.colors.length) {
    const colors = (ctx.colors || []).map((c) => String(c).toLowerCase());
    const wanted = m.colors.map((c) => String(c).toLowerCase());
    if (!wanted.some((c) => colors.includes(c))) return false;
  }
  const sw = Number(ctx.strokeWidth);
  if (m.minStrokeWidth !== null && m.minStrokeWidth !== undefined && Number.isFinite(sw)) {
    if (sw < Number(m.minStrokeWidth)) return false;
  }
  if (m.maxStrokeWidth !== null && m.maxStrokeWidth !== undefined && Number(m.maxStrokeWidth) > 0) {
    if (Number.isFinite(sw) && sw > Number(m.maxStrokeWidth)) return false;
  }
  if (Array.isArray(m.customTags) && m.customTags.length) {
    const tags = (ctx.customTags || []).map(String);
    if (!m.customTags.some((t) => tags.includes(String(t)))) return false;
  }
  return true;
}

/**
 * Выбор профиля по приоритету: первое совпадение выигрывает.
 */
export function selectProfile(profiles, context = {}, fallbackId = null) {
  const list = (Array.isArray(profiles) ? profiles : []).filter((p) => p && p.enabled !== false);
  const sorted = [...list].sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0));
  for (const profile of sorted) {
    if (profileMatches(profile, context)) return profile;
  }
  if (fallbackId) {
    const found = list.find((p) => p.id === fallbackId);
    if (found) return found;
  }
  return list[0] || null;
}

// ---------------------------------------------------------------------------
// Нумерация
// ---------------------------------------------------------------------------

function profileMode(profile, settings) {
  return (profile && profile.mode) || settings.mode || 'perNet';
}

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
 *
 * @returns {{ assignments: Array, netNumbers: Array, conflicts: Array, duplicates: Array, processed: number }}
 */
export function numberWires({
  wires = [],
  nets = [],
  settings: rawSettings,
  profiles: rawProfiles,
  scope = null,
  selectedIds = [],
  activeLayerId = null,
  layerNames = {},
  netPrefixes = new Map(),
} = {}) {
  const settings = normalizeSettings(rawSettings);
  const profiles = normalizeProfiles(rawProfiles);
  const effectiveScope = scope || settings.scope || 'all';
  const wireById = new Map((wires || []).map((w) => [w.id, w]));
  const selected = new Set(selectedIds || []);
  const list = (Array.isArray(nets) ? nets : []).filter((net) => (net.wireIds || []).length);

  const scopeNets = list.filter((net) => {
    if (effectiveScope === 'selection') {
      return net.wireIds.some((id) => selected.has(id));
    }
    if (effectiveScope === 'layer') {
      if (activeLayerId) {
        return net.wireIds.some((id) => {
          const wire = wireById.get(id);
          return wire && wire.layerId === activeLayerId;
        });
      }
    }
    return true;
  });

  const assignments = [];
  const netNumbers = [];
  const conflicts = [];
  const numberNets = new Map();
  const used = new Set();
  const counters = new Map();
  const targetWires = new Set();
  for (const net of scopeNets) for (const id of net.wireIds) targetWires.add(id);

  // Резервируем заблокированные номера и (при сохранении) существующие.
  // Уникальность — по полному имени (префикс + номер).
  // Провода одной цепи/узла не считаются дубликатами.
  for (const id of targetWires) {
    const wire = wireById.get(id);
    if (!wire) continue;
    const value = getWireFullNumber(wire).trim();
    if (!value) continue;
    if (!(wire.numberLocked || settings.preserveExisting)) continue;
    used.add(value);
    const netKey = wire.netId ? `net:${wire.netId}` : `wire:${wire.id}`;
    if (!numberNets.has(value)) numberNets.set(value, new Set());
    numberNets.get(value).add(netKey);
  }

  const sortedNets = [...scopeNets].sort(compareNets(settings.order));

  for (const net of sortedNets) {
    const netWires = (net.wireIds || []).map((id) => wireById.get(id)).filter(Boolean);
    if (!netWires.length) continue;
    const firstWire = netWires[0];
    const context = netContext(net, firstWire, { componentPrefixes: netPrefixes.get(net.netId) || [] });
    const profile = selectProfile(profiles, context, settings.defaultProfileId) || createDefaultProfile();
    const mode = profileMode(profile, settings);
    const groupKey = resetKey(settings, net, firstWire);
    const count = netWires.length;

    // Режим perNet: вся цепь (все провода на одном узле/потенциале) — ОДИН номер.
    // Если у проводов цепи разные существующие номера, они объединяются в один.
    if (mode === 'perNet') {
      const lockedWires = netWires.filter((w) => w.numberLocked && getWireFullNumber(w).trim());
      const existing = new Set(
        netWires
          .filter((w) => !w.numberLocked)
          .map((w) => getWireFullNumber(w).trim())
          .filter(Boolean)
      );
      let netNumber = lockedWires.length ? getWireFullNumber(lockedWires[0]).trim() : '';

      if (!netNumber) {
        if (settings.preserveExisting && existing.size === 1) {
          netNumber = [...existing][0];
        } else {
          const wire = firstWire;
          const wirePrefix = String(wire.numberPrefix || '');
          const effectivePrefix = wirePrefix || profile.prefix || settings.prefix || '';
          const effectiveSuffix = profile.suffix || settings.suffix || '';
          const ctx = {
            ...context,
            number: 0,
            prefix: effectivePrefix,
            suffix: effectiveSuffix,
            layer: layerNames[context.layerId] || context.layerId || '',
            section: (net.attributes && net.attributes.section) || wire.section || '',
            net: net.netId,
            device: '',
            pin: '',
            phase: (net.attributes && net.attributes.phase) || wire.phase || '',
            potential: wire.potential || '',
            index: 1,
            count,
            custom: wire.customTags && typeof wire.customTags === 'object' ? wire.customTags : {},
          };
          const start = Number.isFinite(Number(profile.start)) ? Number(profile.start) : settings.start;
          const step = Number(profile.step) || settings.step || 1;
          let value = counters.has(groupKey) ? counters.get(groupKey) : start;
          if (settings.fillGaps) value = Math.min(value, start);
          const baseTemplate = effectiveTemplate(profile.template, effectivePrefix, effectiveSuffix);
          for (let guard = 0; guard < 100000; guard++) {
            ctx.number = value;
            let candidate = formatTemplate(baseTemplate, ctx);
            if (!candidate) {
              candidate = `${effectivePrefix}${formatNumberValue(value, profile.padding || settings.padding)}${effectiveSuffix}`;
            }
            if (!used.has(candidate)) {
              netNumber = candidate;
              counters.set(groupKey, value + step);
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
              counters.set(groupKey, value + step);
              break;
            }
            if (settings.conflictPolicy === 'error') {
              conflicts.push({ type: 'duplicate', number: candidate, netId: net.netId, wireId: firstWire.id });
              counters.set(groupKey, value + step);
              break;
            }
            value += step;
          }
          if (netNumber) {
            used.add(netNumber);
            assignments.push({
              wireId: firstWire.id,
              netId: net.netId,
              number: netNumber,
              profileId: profile.id,
              locked: false,
              perNet: true,
            });
          }
        }
      }

      if (netNumber) {
        netNumbers.push({ netId: net.netId, number: netNumber, profileId: profile.id });
      }
      continue;
    }

    let netNumber = '';
    let index = 0;

    for (const wire of netWires) {
      index += 1;
      const existing = String(wire.number || '').trim();
      if (wire.numberLocked) {
        if (!netNumber && existing) netNumber = existing;
        continue;
      }
      if (mode === 'perNet') {
        if (existing && settings.preserveExisting && netWires.every((w) => !w.number || w.number === existing)) {
          netNumber = existing;
          continue;
        }
      }
      if (existing && settings.preserveExisting && mode !== 'perNet') {
        if (!netNumber) netNumber = existing;
        continue;
      }
      if (existing && settings.preserveExisting && mode === 'perNet' && netNumber) {
        // Разные номера внутри цепи при perNet — оставляем как есть
        continue;
      }

      // Приоритет префикса: провод → профиль → настройки
      const wirePrefix = String(wire.numberPrefix || '');
      const effectivePrefix = wirePrefix || profile.prefix || settings.prefix || '';
      const effectiveSuffix = profile.suffix || settings.suffix || '';
      const ctx = {
        ...context,
        number: 0,
        prefix: effectivePrefix,
        suffix: effectiveSuffix,
        layer: layerNames[context.layerId] || context.layerId || '',
        section: (net.attributes && net.attributes.section) || wire.section || '',
        net: net.netId,
        device: '',
        pin: '',
        phase: (net.attributes && net.attributes.phase) || wire.phase || '',
        potential: wire.potential || '',
        index,
        count,
        custom: wire.customTags && typeof wire.customTags === 'object' ? wire.customTags : {},
      };

      let number = '';
      if (mode === 'perNet' && netNumber) {
        number = netNumber;
      } else {
        const start = Number.isFinite(Number(profile.start)) ? Number(profile.start) : settings.start;
        const step = Number(profile.step) || settings.step || 1;
        let value = counters.has(groupKey) ? counters.get(groupKey) : start;
        if (settings.fillGaps) value = Math.min(value, start);
        const baseTemplate = effectiveTemplate(profile.template, effectivePrefix, effectiveSuffix);
        for (let guard = 0; guard < 100000; guard++) {
          ctx.number = value;
          let candidate = formatTemplate(baseTemplate, ctx);
          if (!candidate) {
            const padded = formatNumberValue(value, profile.padding || settings.padding);
            candidate = `${effectivePrefix}${padded}${effectiveSuffix}`;
          }
          if (!used.has(candidate)) {
            number = candidate;
            counters.set(groupKey, value + step);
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
            counters.set(groupKey, value + step);
            break;
          }
          if (settings.conflictPolicy === 'error') {
            conflicts.push({ type: 'duplicate', number: candidate, netId: net.netId, wireId: wire.id });
            counters.set(groupKey, value + step);
            break;
          }
          value += step;
        }
      }

      if (!number) continue;
      used.add(number);
      assignments.push({
        wireId: wire.id,
        netId: net.netId,
        number,
        profileId: profile.id,
        locked: false,
        perNet: mode === 'perNet',
      });
      if (!netNumber) netNumber = number;
      if (mode === 'perNet') break;
    }

    if (netNumber) {
      netNumbers.push({ netId: net.netId, number: netNumber, profileId: profile.id });
    }
  }

  const duplicates = [];
  for (const [number, netSet] of numberNets.entries()) {
    if (netSet.size <= 1) continue;
    const nets = Array.from(netSet);
    duplicates.push({ number, nets });
    conflicts.push({ type: 'duplicate', number, nets });
  }

  return {
    assignments,
    netNumbers,
    conflicts,
    duplicates,
    processed: scopeNets.length,
  };
}

/**
 * Эффективный шаблон: если в шаблоне нет токена {prefix}/{suffix},
 * но префикс/суффикс задан (например, пользовательский L1), он добавляется.
 */
export function effectiveTemplate(template, prefix, suffix) {
  let tpl = template || '{number}';
  if (prefix && !tpl.includes('{prefix')) tpl = `{prefix}${tpl}`;
  if (suffix && !tpl.includes('{suffix')) tpl = `${tpl}{suffix}`;
  return tpl;
}

/**
 * Предпросмотр номера для диалога настроек.
 */
export function previewNumber(settings, profiles, value = 1, extra = {}) {
  const normalizedSettings = normalizeSettings(settings);
  const normalizedProfiles = normalizeProfiles(profiles);
  const profile = selectProfile(normalizedProfiles, extra, normalizedSettings.defaultProfileId)
    || createDefaultProfile();
  const prefix = extra.prefix || profile.prefix || normalizedSettings.prefix || '';
  const suffix = profile.suffix || normalizedSettings.suffix || '';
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
  const template = effectiveTemplate(profile.template, prefix, suffix);
  const text = formatTemplate(template, ctx);
  if (text) return text;
  return `${prefix}${formatNumberValue(value, normalizedSettings.padding)}${suffix}`;
}
