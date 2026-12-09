// ============================================================================
// WireTable.js — модель централизованной таблицы проводов
//  • строки по проводам с разрешением устройств и выводов
//  • группировка по цепи и общему узлу
//  • фильтрация, сортировка, статусы, итоги, CSV
// ============================================================================

import { getRefPinName, getWireFullNumber } from './WireGraph.js';

export const DEFAULT_COLUMNS = [
  // Идентификатор
  { key: 'fullNumber', label: 'Маркировка', width: 110, editable: true },
  // Соединение
  { key: 'start', label: 'Начало', width: 150 },
  { key: 'end', label: 'Конец', width: 150 },
  // Потенциал / цепь
  { key: 'netNumber', label: '№ цепи', width: 80 },
  { key: 'netId', label: 'Цепь', width: 100 },
  { key: 'commonNode', label: 'Общий узел', width: 120 },
  // Электрические параметры
  { key: 'phase', label: 'Фаза', width: 70, editable: true },
  { key: 'layer', label: 'Слой', width: 100 },
  { key: 'section', label: 'Сечение', width: 80, editable: true },
  { key: 'color', label: 'Цвет', width: 80 },
  // Метаданные
  { key: 'length', label: 'Длина, мм', width: 90 },
  { key: 'note', label: 'Примечание', width: 150, editable: true },
  { key: 'locked', label: 'Блок', width: 60 },
  { key: 'status', label: 'Статус', width: 90 },
];

export const STATUS_LABELS = {
  ok: 'ок',
  empty: 'пусто',
  duplicate: 'дубликат',
  conflict: 'конфликт',
};

function wireLength(wire) {
  const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
  let length = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    length += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return length;
}

function endpointInfo(ref, shapeById) {
  if (!ref) return { device: '', pin: '', text: '—' };
  if (ref.shapeId !== undefined && ref.shapeId !== null) {
    const shape = shapeById.get(ref.shapeId);
    if (!shape) return { device: `#${ref.shapeId}`, pin: '', text: `#${ref.shapeId}` };
    const device = shape.type === 'component'
      ? (typeof shape.getBco === 'function' ? shape.getBco() : shape.label) || ''
      : '';
    const pin = getRefPinName(shape, ref);
    return { device, pin, text: device ? `${device}:${pin}` : pin };
  }
  if (Number.isFinite(Number(ref.x)) && Number.isFinite(Number(ref.y))) {
    return { device: '', pin: '', text: `(${Math.round(ref.x)}; ${Math.round(ref.y)})` };
  }
  return { device: '', pin: '', text: '—' };
}

/**
 * Построение строк таблицы.
 */
export function buildWireTable({
  wires = [],
  nets = [],
  commonNodes = [],
  layers = [],
  shapes = [],
  settings = {},
  mmPerPx = 1,
} = {}) {
  const shapeById = new Map((shapes || []).map((s) => [s.id, s]));
  const netById = new Map((nets || []).map((n) => [n.netId, n]));
  const commonById = new Map((commonNodes || []).map((n) => [n.id, n]));
  const layerById = new Map((layers || []).map((l) => [l.id, l]));

  // Дубликат — одинаковое ПОЛНОЕ имя (префикс + номер) в РАЗНЫХ цепях.
  // Провода одной цепи/узла — один и тот же провод, они не дубликаты.
  const numberNets = new Map();
  for (const wire of wires) {
    const value = getWireFullNumber(wire).trim();
    if (!value) continue;
    const netKey = wire.netId ? `net:${wire.netId}` : `wire:${wire.id}`;
    if (!numberNets.has(value)) numberNets.set(value, new Set());
    numberNets.get(value).add(netKey);
  }

  const rows = (wires || []).map((wire) => {
    const net = netById.get(wire.netId) || null;
    const commonNode = wire.commonNodeId ? commonById.get(wire.commonNodeId) : null;
    const start = endpointInfo(wire.a, shapeById);
    const end = endpointInfo(wire.b, shapeById);
    const layerId = wire.layerId || null;
    const layer = layerId ? layerById.get(layerId) : null;
    const number = String(wire.number || '');
    const fullNumber = getWireFullNumber(wire);
    let status = 'ok';
    if (!fullNumber.trim()) status = 'empty';
    else if ((numberNets.get(fullNumber) || new Set()).size > 1) status = 'duplicate';
    const lengthPx = wireLength(wire);
    return {
      id: wire.id,
      wireId: wire.id,
      number,
      fullNumber,
      prefix: wire.numberPrefix || '',
      numberLocked: wire.numberLocked === true,
      netId: wire.netId || '',
      netNumber: net ? net.number || '' : '',
      commonNodeId: wire.commonNodeId || '',
      commonNodeName: commonNode ? commonNode.name : '',
      start: start.text,
      startDevice: start.device,
      startPin: start.pin,
      end: end.text,
      endDevice: end.device,
      endPin: end.pin,
      layerId,
      layerName: layer ? layer.name : '',
      section: wire.section || '',
      color: wire.stroke || '',
      phase: wire.phase || '',
      length: Math.round(lengthPx * (Number(mmPerPx) || 1) * 10) / 10,
      note: wire.note || '',
      locked: wire.numberLocked === true,
      status,
      labelVisible: wire.labelVisible !== false,
    };
  });

  return {
    rows,
    stats: computeStats(rows, nets),
    columns: DEFAULT_COLUMNS,
  };
}

export function computeStats(rows, nets = []) {
  let noNumber = 0;
  let duplicates = 0;
  let locked = 0;
  for (const row of rows) {
    if (!String(row.fullNumber || '').trim()) noNumber += 1;
    if (row.status === 'duplicate') duplicates += 1;
    if (row.locked) locked += 1;
  }
  const netIds = new Set(rows.map((r) => r.netId).filter(Boolean));
  return {
    total: rows.length,
    nets: netIds.size || (nets || []).length,
    noNumber,
    duplicates,
    locked,
    conflicts: rows.filter((r) => r.status === 'conflict').length,
  };
}

export function filterRows(rows, tableState = {}) {
  const filters = tableState.filters || {};
  const search = String(tableState.search || '').trim().toLowerCase();
  return (rows || []).filter((row) => {
    if (filters.status && filters.status !== 'all' && row.status !== filters.status) return false;
    if (filters.layerId && row.layerId !== filters.layerId) return false;
    if (filters.hasNumber === true && !String(row.fullNumber || '').trim()) return false;
    if (filters.hasNumber === false && String(row.fullNumber || '').trim()) return false;
    if (filters.locked === true && !row.locked) return false;
    if (filters.locked === false && row.locked) return false;
    if (search) {
      const haystack = [
        row.fullNumber, row.number, row.prefix, row.netId, row.netNumber, row.commonNodeName,
        row.start, row.end, row.startDevice, row.endDevice, row.layerName, row.section,
        row.phase, row.note,
      ].join(' ').toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}

export function sortRows(rows, sort = {}) {
  const key = sort.key || 'fullNumber';
  const dir = sort.descending ? -1 : 1;
  const value = (row) => {
    if (key === 'length') return Number(row.length) || 0;
    if (key === 'locked') return row.locked ? 1 : 0;
    return String(row[key] ?? '').toLowerCase();
  };
  return [...(rows || [])].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (typeof va === 'number' && typeof vb === 'number') {
      return (va - vb) * dir || a.id - b.id;
    }
    return String(va).localeCompare(String(vb), 'ru', { numeric: true }) * dir || a.id - b.id;
  });
}

/**
 * Группировка строк: по цепи, по общему узлу или без группировки.
 */
export function groupRows(rows, groupBy = 'net', commonNodes = [], nets = []) {
  if (!groupBy || groupBy === 'none') {
    return [{
      key: '__all__',
      label: 'Все провода',
      rows: [...rows],
      stats: computeStats(rows, nets),
      netId: null,
      commonNodeId: null,
    }];
  }
  const commonById = new Map((commonNodes || []).map((n) => [n.id, n]));
  const netById = new Map((nets || []).map((n) => [n.netId, n]));
  const groups = new Map();
  for (const row of rows) {
    let key;
    let label;
    if (groupBy === 'commonNode') {
      key = row.commonNodeId || '__none__';
      const node = commonById.get(row.commonNodeId);
      label = node ? `Общий узел: ${node.name}` : 'Без общего узла';
    } else {
      key = row.netId || '__none__';
      const net = netById.get(row.netId);
      const number = net && net.number ? ` · №${net.number}` : '';
      label = row.netId ? `Цепь ${row.netId}${number}` : 'Без цепи';
    }
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        label,
        rows: [],
        stats: null,
        netId: groupBy === 'net' ? row.netId || null : null,
        commonNodeId: groupBy === 'commonNode' ? row.commonNodeId || null : null,
      });
    }
    groups.get(key).rows.push(row);
  }
  const list = Array.from(groups.values());
  for (const group of list) {
    group.stats = computeStats(group.rows, nets);
    const withNumbers = group.rows.filter((r) => String(r.fullNumber || '').trim());
    if (groupBy === 'net' && withNumbers.length) {
      group.label = `Цепь ${group.netId || ''} · ${withNumbers[0].fullNumber}`.replace('  ', ' ');
    }
  }
  return list.sort((a, b) => String(a.key).localeCompare(String(b.key), 'ru', { numeric: true }));
}

function csvEscape(value, delimiter) {
  const text = value === undefined || value === null ? '' : String(value);
  if (text.includes('"') || text.includes(delimiter) || text.includes('\n')) {
    return `"${text.split('"').join('""')}"`;
  }
  return text;
}

/**
 * Экспорт строк таблицы в CSV.
 */
export function rowsToCSV(rows, columns = DEFAULT_COLUMNS, options = {}) {
  const delimiter = options.delimiter || ';';
  const cols = columns && columns.length ? columns : DEFAULT_COLUMNS;
  const header = cols.map((c) => csvEscape(c.label, delimiter)).join(delimiter);
  const lines = [header];
  for (const row of rows || []) {
    const values = cols.map((col) => {
      let value;
      switch (col.key) {
        case 'commonNode':
          value = row.commonNodeName || '';
          break;
        case 'layer':
          value = row.layerName || '';
          break;
        case 'locked':
          value = row.locked ? 'да' : 'нет';
          break;
        case 'status':
          value = STATUS_LABELS[row.status] || row.status;
          break;
        default:
          value = row[col.key] ?? '';
      }
      return csvEscape(value, delimiter);
    });
    lines.push(values.join(delimiter));
  }
  return lines.join('\r\n');
}

/**
 * Ключи цепей для профилей по префиксам устройств на концах проводов.
 */
export function collectNetPrefixes(wires, shapes) {
  const shapeById = new Map((shapes || []).map((s) => [s.id, s]));
  const map = new Map();
  for (const wire of wires || []) {
    const netId = wire.netId;
    if (!netId) continue;
    if (!map.has(netId)) map.set(netId, new Set());
    const bucket = map.get(netId);
    for (const ref of [wire.a, wire.b]) {
      if (!ref || ref.shapeId === undefined || ref.shapeId === null) continue;
      const shape = shapeById.get(ref.shapeId);
      if (!shape || shape.type !== 'component') continue;
      const prefix = String(shape.getBco ? shape.getBco() : shape.label || '').replace(/\d+$/, '');
      if (prefix) bucket.add(prefix);
    }
  }
  const out = new Map();
  for (const [netId, set] of map.entries()) out.set(netId, Array.from(set));
  return out;
}
