// ============================================================================
// WireGraph.js — граф электрических соединений и цепи (net)
//  • union-find по выводам, узлам (junction), свободным концам и общим узлам
//  • внутренние связи компонентов (pinGroups / throughPins)
//  • стабильные netId между пересчётами
//  • сложность близкая к линейной, рассчитано на 2000+ проводов
// ============================================================================

// Расстояние от точки до отрезка (локальная копия, чтобы не тянуть импорт)
function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Простая реализация union-find (система непересекающихся множеств).
 */
export class UnionFind {
  constructor() {
    this.parent = new Map();
    this.rank = new Map();
  }

  add(key) {
    if (!this.parent.has(key)) {
      this.parent.set(key, key);
      this.rank.set(key, 0);
    }
    return key;
  }

  find(key) {
    if (!this.parent.has(key)) return this.add(key);
    let root = key;
    while (this.parent.get(root) !== root) root = this.parent.get(root);
    // сжатие путей
    let node = key;
    while (this.parent.get(node) !== root) {
      const next = this.parent.get(node);
      this.parent.set(node, root);
      node = next;
    }
    return root;
  }

  union(a, b) {
    if (a === undefined || a === null || b === undefined || b === null) return false;
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return false;
    const rankA = this.rank.get(ra) || 0;
    const rankB = this.rank.get(rb) || 0;
    if (rankA < rankB) this.parent.set(ra, rb);
    else if (rankA > rankB) this.parent.set(rb, ra);
    else {
      this.parent.set(rb, ra);
      this.rank.set(ra, rankA + 1);
    }
    return true;
  }

  connected(a, b) {
    return this.find(a) === this.find(b);
  }

  /** Возвращает Map: корень → массив ключей */
  groups() {
    const out = new Map();
    for (const key of this.parent.keys()) {
      const root = this.find(key);
      if (!out.has(root)) out.set(root, []);
      out.get(root).push(key);
    }
    return out;
  }
}

/**
 * Полное отображаемое имя номера провода: префикс + номер.
 * Уникальность проверяется по полному имени (L1 и 1 — разные номера).
 */
export function getWireFullNumber(wire) {
  if (!wire) return '';
  const prefix = String(wire.numberPrefix || '');
  const number = String(wire.number || '');
  if (!prefix) return number;
  if (!number) return prefix;
  return number.startsWith(prefix) ? number : `${prefix}${number}`;
}

/**
 * Записывает полное имя номера в провод, не дублируя префикс:
 * при numberPrefix = "L" и full = "L1" в wire.number попадёт "1".
 */
export function applyWireFullNumber(wire, full) {
  if (!wire) return;
  const prefix = String(wire.numberPrefix || '');
  const text = full === undefined || full === null ? '' : String(full);
  wire.number = prefix && text.startsWith(prefix) && text.length > prefix.length
    ? text.slice(prefix.length)
    : text;
}

export function roundCoord(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1000) / 1000;
}

export function pointKey(x, y) {
  return `P:${roundCoord(x)}:${roundCoord(y)}`;
}

export function terminalKey(shapeId, pinName) {
  return `T:${shapeId}:${pinName}`;
}

export function commonNodeKey(commonNodeId) {
  return `C:${commonNodeId}`;
}

/**
 * Имя вывода по ссылке провода { shapeId, terminal, pin }.
 */
export function getRefPinName(shape, ref) {
  if (!shape || !ref) return '';
  if (ref.pin !== undefined && ref.pin !== null) return String(ref.pin);
  const pins = typeof shape.getPins === 'function' ? shape.getPins() : [];
  const idx = Number(ref.terminal);
  const pin = Number.isFinite(idx) ? pins[idx] : null;
  if (pin) return String(pin.name);
  return String(ref.terminal !== undefined && ref.terminal !== null ? ref.terminal : 0);
}

/**
 * Индекс мировых позиций выводов для «примагничивания» свободных концов.
 */
function buildTerminalIndex(components, cellSize = 4) {
  const cells = new Map();
  for (const shape of components) {
    if (typeof shape.getPins !== 'function' || typeof shape.getTerminalPosition !== 'function') continue;
    const pins = shape.getPins();
    for (const pin of pins) {
      const pos = shape.getTerminalPosition(pin.name);
      if (!pos) continue;
      const cx = Math.floor(pos.x / cellSize);
      const cy = Math.floor(pos.y / cellSize);
      const key = `${cx}:${cy}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push({ x: pos.x, y: pos.y, key: terminalKey(shape.id, pin.name) });
    }
  }
  return { cells, cellSize };
}

function findTerminalKeyAt(x, y, index, tolerance = 1.2) {
  if (!index) return null;
  const { cells, cellSize } = index;
  const cx = Math.floor(x / cellSize);
  const cy = Math.floor(y / cellSize);
  let best = null;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const bucket = cells.get(`${cx + dx}:${cy + dy}`);
      if (!bucket) continue;
      for (const item of bucket) {
        const d = Math.hypot(item.x - x, item.y - y);
        if (d <= tolerance && (!best || d < best.d)) best = { key: item.key, d };
      }
    }
  }
  return best ? best.key : null;
}

function wireBounds(wires) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const wire of wires) {
    const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function maxNetCounter(nets) {
  let max = 0;
  for (const net of nets || []) {
    const m = /(\d+)$/.exec(String(net.netId || ''));
    if (m) max = Math.max(max, Number(m[1]) || 0);
  }
  return max;
}

/**
 * Построение графа соединений.
 *
 * @param {Array} shapes — все фигуры проекта
 * @param {Object} options
 * @param {Array} options.commonNodes — общие узлы проекта
 * @param {Array} options.previousNets — предыдущий реестр цепей (для стабильных netId)
 * @param {number} options.netCounter — текущий счётчик цепей
 * @returns {{ nets: Array, netByWireId: Map, netById: Map, wireEnds: Map, nodeMeta: Map, netCounter: number }}
 */
export function buildWireGraph(shapes, options = {}) {
  const list = Array.isArray(shapes) ? shapes : [];
  const wires = list.filter((s) => s && s.type === 'wire');
  const components = list.filter((s) => s && s.type === 'component');
  const componentById = new Map(components.map((c) => [c.id, c]));
  const terminalIndex = buildTerminalIndex(components);
  const commonNodes = Array.isArray(options.commonNodes) ? options.commonNodes : [];
  const previousNets = Array.isArray(options.previousNets) ? options.previousNets : [];

  const uf = new UnionFind();
  const nodeMeta = new Map();

  const registerNode = (key, meta) => {
    uf.add(key);
    if (meta && !nodeMeta.has(key)) nodeMeta.set(key, meta);
    return key;
  };

  const resolveRef = (ref, wire) => {
    if (!ref) return null;
    if (ref.shapeId !== undefined && ref.shapeId !== null) {
      const shape = componentById.get(ref.shapeId);
      if (!shape) {
        // Висячая ссылка: не сливаем с другими концами
        return registerNode(`X:${wire.id}:${ref.shapeId}:${ref.terminal ?? 0}`, {
          kind: 'dangling',
          shapeId: ref.shapeId,
        });
      }
      const pin = getRefPinName(shape, ref);
      const isJunction = shape.componentType === 'junction';
      return registerNode(terminalKey(shape.id, pin), {
        kind: isJunction ? 'junction' : 'terminal',
        shapeId: shape.id,
        pin,
      });
    }
    if (Number.isFinite(Number(ref.x)) && Number.isFinite(Number(ref.y))) {
      const snapped = findTerminalKeyAt(Number(ref.x), Number(ref.y), terminalIndex);
      if (snapped) {
        return registerNode(snapped, { kind: 'terminal' });
      }
      return registerNode(pointKey(ref.x, ref.y), {
        kind: 'point',
        x: Number(ref.x),
        y: Number(ref.y),
      });
    }
    return null;
  };

  const wireEnds = new Map();
  for (const wire of wires) {
    const aKey = resolveRef(wire.a, wire);
    const bKey = resolveRef(wire.b, wire);
    wireEnds.set(wire.id, { aKey, bKey });
    // Узел самого провода — позволяет связывать Т-стыки и ветви
    const wKey = registerNode(`W:${wire.id}`, { kind: 'wire', wireId: wire.id });
    if (aKey) uf.union(wKey, aKey);
    if (bKey) uf.union(wKey, bKey);
  }

  // Геометрические Т-стыки: свободный конец, лежащий на другом проводе,
  // соединяется с этим проводом (автоматический узел без компонента).
  const wireSegments = [];
  for (const wire of wires) {
    const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
    for (let i = 0; i < pts.length - 1; i++) {
      wireSegments.push({ wireId: wire.id, a: pts[i], b: pts[i + 1] });
    }
  }
  const T_JUNCTION_TOL = 3;
  for (const wire of wires) {
    const ends = wireEnds.get(wire.id) || {};
    for (const key of [ends.aKey, ends.bKey]) {
      if (!key || !String(key).startsWith('P:')) continue;
      const meta = nodeMeta.get(key);
      if (!meta) continue;
      for (const seg of wireSegments) {
        if (seg.wireId === wire.id) continue;
        if (distToSegment(meta.x, meta.y, seg.a.x, seg.a.y, seg.b.x, seg.b.y) <= T_JUNCTION_TOL) {
          uf.union(key, `W:${seg.wireId}`);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Геометрические совпадения точек: если концы/waypoints двух проводов
  // находятся в одной точке (в пределах tolerance), они объединяются.
  // ---------------------------------------------------------------------------
  const POINT_TOL = 2;
  // Собираем все точки каждого провода
  const wirePoints = new Map(); // wireId -> [{x, y, key}]
  for (const wire of wires) {
    const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
    const keys = [];
    for (const p of pts) {
      keys.push({ x: p.x, y: p.y, key: pointKey(p.x, p.y) });
    }
    wirePoints.set(wire.id, keys);
  }
  // Сравниваем все точки всех проводов между собой
  const wireList = [...wirePoints.keys()];
  for (let i = 0; i < wireList.length; i++) {
    for (let j = i + 1; j < wireList.length; j++) {
      const w1 = wireList[i];
      const w2 = wireList[j];
      const pts1 = wirePoints.get(w1);
      const pts2 = wirePoints.get(w2);
      let found = false;
      for (const p1 of pts1) {
        for (const p2 of pts2) {
          if (Math.hypot(p1.x - p2.x, p1.y - p2.y) <= POINT_TOL) {
            uf.union(`W:${w1}`, `W:${w2}`);
            found = true;
            break;
          }
        }
        if (found) break;
      }
    }
  }

  // Внутренние связи компонентов (клеммники, шины, земля и т.п.)
  for (const comp of components) {
    if (typeof comp.getInternalLinks !== 'function') continue;
    let groups = [];
    try {
      groups = comp.getInternalLinks() || [];
    } catch (e) {
      groups = [];
    }
    for (const group of groups) {
      const names = (Array.isArray(group) ? group : [group]).map(String);
      if (names.length < 2) continue;
      const keys = names.map((name) => registerNode(terminalKey(comp.id, name), {
        kind: 'terminal',
        shapeId: comp.id,
        pin: name,
      }));
      for (let i = 1; i < keys.length; i++) uf.union(keys[0], keys[i]);
    }
  }

  // Общие узлы
  for (const node of commonNodes) {
    if (!node || node.id === undefined || node.id === null) continue;
    const key = registerNode(commonNodeKey(node.id), { kind: 'common', commonNodeId: node.id });
    for (const member of node.memberNodeKeys || []) {
      const memberKey = registerNode(String(member), { kind: 'member' });
      uf.union(key, memberKey);
    }
  }

  // Группировка проводов по корню
  const rootGroups = new Map();
  for (const wire of wires) {
    const ends = wireEnds.get(wire.id) || {};
    let root;
    if (ends.aKey) root = uf.find(ends.aKey);
    else if (ends.bKey) root = uf.find(ends.bKey);
    else root = `W:${wire.id}`;
    if (!rootGroups.has(root)) rootGroups.set(root, []);
    rootGroups.get(root).push(wire);
  }

  const allGroups = uf.groups();
  const netByWireId = new Map();
  const netById = new Map();

  // Сопоставление с предыдущими цепями для стабильных netId
  const prevByWire = new Map();
  const prevByKey = new Map();
  for (const prev of previousNets) {
    for (const id of prev.wireIds || []) prevByWire.set(id, prev);
    for (const key of prev.nodeKeys || []) prevByKey.set(key, prev);
  }

  let counter = Math.max(Number(options.netCounter) || 0, maxNetCounter(previousNets));
  const usedNetIds = new Set();
  const candidates = previousNets.map((net) => ({ net, used: false }));
  const pending = [];

  const rawNets = [];
  for (const [root, netWires] of rootGroups.entries()) {
    const nodeKeys = allGroups.get(root) ? [...allGroups.get(root)] : [];
    const commonNodeIds = nodeKeys
      .filter((k) => String(k).startsWith('C:'))
      .map((k) => String(k).slice(2));
    const attributes = { layerId: null, color: null, strokeWidth: null, voltage: '', phase: '', section: '' };
    for (const wire of netWires) {
      if (attributes.layerId === null && wire.layerId) attributes.layerId = wire.layerId;
      if (attributes.color === null && wire.stroke) attributes.color = wire.stroke;
      if (attributes.strokeWidth === null && Number.isFinite(Number(wire.strokeWidth))) {
        attributes.strokeWidth = Number(wire.strokeWidth);
      }
      if (!attributes.voltage && wire.voltage) attributes.voltage = wire.voltage;
      if (!attributes.phase && wire.phase) attributes.phase = wire.phase;
      if (!attributes.section && wire.section) attributes.section = wire.section;
    }
    rawNets.push({
      root,
      wireIds: netWires.map((w) => w.id),
      nodeKeys,
      commonNodeIds,
      bounds: wireBounds(netWires),
      attributes,
    });
  }

  // Первый проход: сопоставление с предыдущими цепями по пересечению
  for (const raw of rawNets) {
    let best = null;
    for (const cand of candidates) {
      if (cand.used) continue;
      let score = 0;
      for (const id of raw.wireIds) if (prevByWire.get(id) === cand.net) score += 2;
      for (const key of raw.nodeKeys) if (prevByKey.get(key) === cand.net) score += 1;
      if (score > 0 && (!best || score > best.score)) best = { cand, score };
    }
    if (best) {
      best.cand.used = true;
      raw.netId = best.cand.net.netId;
      raw.number = best.cand.net.number || '';
      raw.numberLocked = best.cand.net.numberLocked === true;
    } else {
      raw.netId = null;
      raw.number = '';
      raw.numberLocked = false;
      pending.push(raw);
    }
  }

  // Второй проход: выдача новых id
  for (const raw of pending) {
    let id;
    do {
      counter += 1;
      id = `net_${counter}`;
    } while (usedNetIds.has(id) || previousNets.some((n) => n.netId === id));
    usedNetIds.add(id);
    raw.netId = id;
  }

  const nets = rawNets.map((raw) => ({
    netId: raw.netId,
    wireIds: [...raw.wireIds].sort((a, b) => a - b),
    nodeKeys: raw.nodeKeys,
    commonNodeIds: raw.commonNodeIds,
    bounds: raw.bounds,
    attributes: raw.attributes,
    number: raw.number || '',
    numberLocked: raw.numberLocked === true,
  }));

  for (const net of nets) {
    netById.set(net.netId, net);
    for (const id of net.wireIds) netByWireId.set(id, net);
  }

  return {
    nets,
    netByWireId,
    netById,
    wireEnds,
    nodeMeta,
    netCounter: counter,
  };
}

/**
 * Применить результат построения графа к проводам (netId, commonNodeId).
 * Не трогает номера — только идентификаторы.
 */
export function applyGraphToWires(wires, graph) {
  for (const wire of wires) {
    const net = graph.netByWireId.get(wire.id);
    if (!net) {
      wire.netId = null;
      wire.commonNodeId = null;
      continue;
    }
    wire.netId = net.netId;
    wire.commonNodeId = net.commonNodeIds.length ? net.commonNodeIds[0] : null;
  }
}

// ---------------------------------------------------------------------------
// Вспомогательные функции для анализа узлов
// ---------------------------------------------------------------------------

/**
 * Получить цвет провода (для отображения в узле).
 */
function getWireColor(wire) {
  if (!wire) return '#64748b';
  if (wire.stroke) return wire.stroke;
  return '#64748b';
}

/**
 * Определить тип соединения в узле по геометрии проводов.
 * @returns {'t-junction' | 'crossing' | 'merge' | 'endpoint'}
 */
function classifyJunction(junctionWire, parentWire, parentSeg) {
  // Получаем точки junction-провода
  const jPts = typeof junctionWire.getPoints === 'function' ? junctionWire.getPoints() : [];
  if (jPts.length < 2) return 'endpoint';

  // Проверяем, является ли это концом junction-провода
  const isStart = Math.abs(jPts[0].x - parentSeg.a.x + parentSeg.a.x - parentSeg.a.x) < 10
    || Math.abs(jPts[0].y - parentSeg.a.y) < 10;

  // Получаем точки parent-провода
  const pPts = typeof parentWire.getPoints === 'function' ? parentWire.getPoints() : [];
  if (pPts.length < 2) return 'endpoint';

  // Определяем ориентацию parent-сегмента
  const parentH = Math.abs(parentSeg.a.y - parentSeg.b.y) < 0.5;
  // Определяем ориентацию junction-провода (от ближайшей вершины)
  const jStart = jPts[0];
  const jNext = jPts[1];
  const jH = Math.abs(jStart.y - jNext.y) < 0.5;

  if (parentH && !jH || !parentH && jH) {
    return 't-junction';
  }
  if (parentH && jH) {
    return 'crossing';
  }
  return 'endpoint';
}

/**
 * Собрать все провода, проходящие через точку (включая сегменты и концы).
 */
function gatherWiresAtPoint(x, y, wires, segs, tolerance) {
  const wireSet = new Set();
  const wireEndpoints = new Map(); // wireId -> { isEndpoint, endpointIndex }

  for (const wire of wires) {
    const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
    if (pts.length < 2) continue;

    // Проверяем концы провода
    for (let i = 0; i < 2; i++) {
      const ep = i === 0 ? pts[0] : pts[pts.length - 1];
      if (Math.hypot(ep.x - x, ep.y - y) <= tolerance) {
        wireSet.add(wire.id);
        wireEndpoints.set(wire.id, { isEndpoint: true, endpointIndex: i });
        break;
      }
    }

    // Проверяем сегменты провода
    for (const seg of segs) {
      if (seg.wireId !== wire.id) continue;
      if (distToSegment(x, y, seg.a.x, seg.a.y, seg.b.x, seg.b.y) <= tolerance) {
        wireSet.add(wire.id);
        if (!wireEndpoints.has(wire.id)) {
          wireEndpoints.set(wire.id, { isEndpoint: false });
        }
        break;
      }
    }
  }

  return { wireSet: [...wireSet], wireEndpoints };
}

// ---------------------------------------------------------------------------
// Основные функции узлов
// ---------------------------------------------------------------------------

/**
 * Автоматические узлы (branch points): точки, где конец провода касается
 * другого провода. Отдельные компоненты-узлы больше не создаются.
 *
 * @returns {Array<{
 *   x: number, y: number,
 *   wireIds: number[],
 *   wireColors: string[],
 *   type: 't-junction' | 'crossing' | 'merge' | 'endpoint',
 *   wireCount: number,
 *   isEndpoint: boolean[]
 * }>}
 */
export function computeJunctionDots(shapes, tolerance = 3) {
  const list = Array.isArray(shapes) ? shapes : [];
  const wires = list.filter((s) => s && s.type === 'wire');

  // Собираем все сегменты всех проводов
  const segs = [];
  for (const wire of wires) {
    const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
    for (let i = 0; i < pts.length - 1; i++) {
      segs.push({ wireId: wire.id, a: pts[i], b: pts[i + 1] });
    }
  }

  const dots = [];
  const seen = new Set();

  for (const wire of wires) {
    const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
    if (pts.length < 2) continue;
    const endpoints = [pts[0], pts[pts.length - 1]];

    for (const p of endpoints) {
      for (const seg of segs) {
        if (seg.wireId === wire.id) continue;
        if (distToSegment(p.x, p.y, seg.a.x, seg.a.y, seg.b.x, seg.b.y) <= tolerance) {
          const key = `${Math.round(p.x * 100) / 100}:${Math.round(p.y * 100) / 100}`;
          if (seen.has(key)) break;
          seen.add(key);

          // Собираем ВСЕ провода, проходящие через эту точку
          const { wireSet, wireEndpoints } = gatherWiresAtPoint(p.x, p.y, wires, segs, tolerance * 2);

          // Определяем тип узла
          let type = 'endpoint';
          if (wireSet.length === 2) {
            type = classifyJunction(wire, wires.find((w) => w.id === seg.wireId), seg);
          } else if (wireSet.length >= 3) {
            type = 'merge';
          }

          const wireColors = wireSet.map((wid) => {
            const w = wires.find((ww) => ww.id === wid);
            return getWireColor(w);
          });
          const isEndpointArr = wireSet.map((wid) => wireEndpoints.get(wid)?.isEndpoint ?? false);

          dots.push({
            x: p.x,
            y: p.y,
            wireIds: wireSet,
            wireColors,
            type,
            wireCount: wireSet.length,
            isEndpoint: isEndpointArr,
          });
          break;
        }
      }
    }
  }

  return dots;
}
