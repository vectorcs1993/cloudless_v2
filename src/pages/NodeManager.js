// ============================================================================
// NodeManager.js — менеджер электрических узлов (nodes)
//  • обнаружение точек соединения проводов (2+ концов, Т-стыки, junction-компоненты)
//  • определение необходимости рисования круга (≥3 проводов или Т-стык)
//  • объединение близких узлов
//  • интеграция с графом цепей (net): все провода узла — один потенциал, одна маркировка
// ============================================================================

import { distToSegment } from './ShapeLibrary.js';

// ---------------------------------------------------------------------------
// Константы
// ---------------------------------------------------------------------------

const ENDPOINT_TOLERANCE = 2.5;
const T_JUNCTION_TOLERANCE = 2.5;
const SAME_POINT_TOLERANCE = 2.5;
const MIN_CONNECTIONS_FOR_DOT = 3;

export const NODE_KIND = {
  AUTO: 'auto',
  JUNCTION: 'junction',
  T_BRANCH: 't_branch',
  MULTI_END: 'multi_end',
  COMMON: 'common',
};

// ---------------------------------------------------------------------------
// Утилиты
// ---------------------------------------------------------------------------

function pointKey(x, y) {
  return `${Math.round(x * 100) / 100}:${Math.round(y * 100) / 100}`;
}

function pointsEqual(a, b, tol = SAME_POINT_TOLERANCE) {
  return Math.hypot(a.x - b.x, a.y - b.y) <= tol;
}

function roundCoord(v) {
  return Math.round(v * 100) / 100;
}

// ---------------------------------------------------------------------------
// Сбор геометрии
// ---------------------------------------------------------------------------

function collectWireSegments(wires) {
  const segs = [];
  for (const wire of wires) {
    const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
    for (let i = 0; i < pts.length - 1; i++) {
      segs.push({
        wireId: wire.id,
        a: { x: roundCoord(pts[i].x), y: roundCoord(pts[i].y) },
        b: { x: roundCoord(pts[i + 1].x), y: roundCoord(pts[i + 1].y) },
      });
    }
  }
  return segs;
}

function collectWireEndpoints(wires) {
  const endpoints = [];
  for (const wire of wires) {
    const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
    if (pts.length >= 2) {
      endpoints.push({
        wireId: wire.id,
        point: { x: roundCoord(pts[0].x), y: roundCoord(pts[0].y) },
        isStart: true,
      });
      endpoints.push({
        wireId: wire.id,
        point: { x: roundCoord(pts[pts.length - 1].x), y: roundCoord(pts[pts.length - 1].y) },
        isStart: false,
      });
    }
  }
  return endpoints;
}

/**
 * Собрать ВСЕ вершины провода: концы + все точки изгиба (waypoints).
 * Точки изгиба могут пересекаться с другими проводами — это тоже узлы.
 */
function collectWireVertices(wires) {
  const vertices = [];
  for (const wire of wires) {
    const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
    for (let i = 0; i < pts.length; i++) {
      vertices.push({
        wireId: wire.id,
        point: { x: roundCoord(pts[i].x), y: roundCoord(pts[i].y) },
      });
    }
  }
  return vertices;
}
// ---------------------------------------------------------------------------
// Кластеризация концов проводов
// ---------------------------------------------------------------------------

function clusterEndpoints(wires, shapes, tolerance = ENDPOINT_TOLERANCE) {
  const endpoints = collectWireEndpoints(wires);
  const terminalPositions = [];
  for (const shape of shapes) {
    if (shape.type !== 'component') continue;
    if (typeof shape.getTerminals !== 'function') continue;
    const terms = shape.getTerminals();
    for (const t of terms) {
      if (t) terminalPositions.push({ x: roundCoord(t.x), y: roundCoord(t.y) });
    }
  }

  const parent = new Map();
  const find = (key) => {
    if (!parent.has(key)) { parent.set(key, key); return key; }
    let root = key;
    while (parent.get(root) !== root) root = parent.get(root);
    let node = key;
    while (parent.get(node) !== root) {
      const next = parent.get(node);
      parent.set(node, root);
      node = next;
    }
    return root;
  };
  const union = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  for (let i = 0; i < endpoints.length; i++) parent.set(`ep:${i}`, `ep:${i}`);

  for (let i = 0; i < endpoints.length; i++) {
    for (let j = i + 1; j < endpoints.length; j++) {
      if (endpoints[i].wireId === endpoints[j].wireId) continue;
      if (pointsEqual(endpoints[i].point, endpoints[j].point, tolerance)) {
        union(`ep:${i}`, `ep:${j}`);
      }
    }
  }

  const clusters = new Map();
  for (let i = 0; i < endpoints.length; i++) {
    const root = find(`ep:${i}`);
    if (!clusters.has(root)) clusters.set(root, []);
    clusters.get(root).push(endpoints[i]);
  }

  const result = new Map();
  for (const [, members] of clusters) {
    if (members.length >= 2) {
      const avgX = members.reduce((s, m) => s + m.point.x, 0) / members.length;
      const avgY = members.reduce((s, m) => s + m.point.y, 0) / members.length;
      result.set(pointKey(avgX, avgY), members);
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Поиск Т-стыков
// ---------------------------------------------------------------------------

function findTBranches(wires, segments, endpoints, tolerance = T_JUNCTION_TOLERANCE) {
  const branches = [];
  for (const ep of endpoints) {
    for (const seg of segments) {
      if (seg.wireId === ep.wireId) continue;
      const d = distToSegment(ep.point.x, ep.point.y, seg.a.x, seg.a.y, seg.b.x, seg.b.y);
      if (d <= tolerance) {
        branches.push({
          point: { x: ep.point.x, y: ep.point.y },
          wireIds: [ep.wireId, seg.wireId],
          endWireId: ep.wireId,
          segWireId: seg.wireId,
        });
        break;
      }
    }
  }

  // Также проверяем ВСЕ вершины провода (включая точки изгиба/waypoints)
  // на попадание на сегменты других проводов
  const vertices = collectWireVertices(wires);
  for (const vert of vertices) {
    for (const seg of segments) {
      if (seg.wireId === vert.wireId) continue;
      const d = distToSegment(vert.point.x, vert.point.y, seg.a.x, seg.a.y, seg.b.x, seg.b.y);
      if (d <= tolerance) {
        // Проверяем, не добавили ли мы уже эту точку через endpoints
        const key = pointKey(vert.point.x, vert.point.y);
        const alreadyAdded = branches.some(b => pointKey(b.point.x, b.point.y) === key);
        if (!alreadyAdded) {
          branches.push({
            point: { x: vert.point.x, y: vert.point.y },
            wireIds: [vert.wireId, seg.wireId],
            endWireId: vert.wireId,
            segWireId: seg.wireId,
          });
        }
        break;
      }
    }
  }

  const seen = new Set();
  const unique = [];
  for (const br of branches) {
    const key = pointKey(br.point.x, br.point.y);
    if (seen.has(key)) continue;
    seen.add(key);
    const allWireIds = new Set();
    for (const b of branches) {
      if (pointKey(b.point.x, b.point.y) === key) {
        allWireIds.add(b.endWireId);
        allWireIds.add(b.segWireId);
      }
    }
    unique.push({ point: br.point, wireIds: [...allWireIds] });
  }
  return unique;
}

// ---------------------------------------------------------------------------
// Поиск junction-компонентов
// ---------------------------------------------------------------------------

function findJunctionComponents(shapes) {
  const junctions = [];
  for (const shape of shapes) {
    if (shape.type === 'component' && shape.componentType === 'junction') {
      junctions.push({
        id: shape.id,
        x: roundCoord(shape.x),
        y: roundCoord(shape.y),
      });
    }
  }
  return junctions;
}

// ---------------------------------------------------------------------------
// Слияние близких узлов
// ---------------------------------------------------------------------------

function mergeNearbyNodes(candidateNodes, tolerance) {
  if (candidateNodes.length <= 1) return candidateNodes;
  const parent = new Map();
  const find = (i) => {
    if (!parent.has(i)) { parent.set(i, i); return i; }
    let root = i;
    while (parent.get(root) !== root) root = parent.get(root);
    let node = i;
    while (parent.get(node) !== root) {
      const next = parent.get(node);
      parent.set(node, root);
      node = next;
    }
    return root;
  };
  const union = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  for (let i = 0; i < candidateNodes.length; i++) {
    for (let j = i + 1; j < candidateNodes.length; j++) {
      if (pointsEqual(candidateNodes[i], candidateNodes[j], tolerance)) {
        union(i, j);
      }
    }
  }

  const groups = new Map();
  for (let i = 0; i < candidateNodes.length; i++) {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(i);
  }

  const merged = [];
  for (const [, indices] of groups) {
    const members = indices.map((i) => candidateNodes[i]);
    const allWireIds = new Set();
    let sumX = 0, sumY = 0;
    let bestKind = NODE_KIND.AUTO;
    let junctionId = null;

    for (const m of members) {
      for (const wid of m.wireIds) allWireIds.add(wid);
      sumX += m.x; sumY += m.y;
      if (m.kind === NODE_KIND.JUNCTION) {
        bestKind = NODE_KIND.JUNCTION;
        junctionId = m.junctionId || junctionId;
      } else if (m.kind === NODE_KIND.MULTI_END && bestKind !== NODE_KIND.JUNCTION) {
        bestKind = NODE_KIND.MULTI_END;
      } else if (m.kind === NODE_KIND.T_BRANCH && bestKind === NODE_KIND.AUTO) {
        bestKind = NODE_KIND.T_BRANCH;
      }
    }

    merged.push({
      x: roundCoord(sumX / members.length),
      y: roundCoord(sumY / members.length),
      wireIds: allWireIds,
      kind: bestKind,
      junctionId,
    });
  }
  return merged;
}

// ---------------------------------------------------------------------------
// Подсчёт реального количества соединений в точке
// ---------------------------------------------------------------------------

function countRealConnections(node, wires, segments, tolerance) {
  let count = 0;
  const seenWires = new Set();

  for (const wid of node.wireIds) {
    if (seenWires.has(wid)) continue;
    const wire = wires.find((w) => w.id === wid);
    if (!wire) continue;

    const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
    if (pts.length < 2) continue;

    const startPt = { x: roundCoord(pts[0].x), y: roundCoord(pts[0].y) };
    const endPt = { x: roundCoord(pts[pts.length - 1].x), y: roundCoord(pts[pts.length - 1].y) };
    const atStart = pointsEqual(node, startPt, tolerance);
    const atEnd = pointsEqual(node, endPt, tolerance);

    if (atStart || atEnd) {
      count += 1;
      seenWires.add(wid);
    } else {
      for (let i = 0; i < pts.length - 1; i++) {
        const d = distToSegment(node.x, node.y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
        if (d <= tolerance) {
          count += 1;
          seenWires.add(wid);
          break;
        }
      }
    }
  }
  return count;
}

// ---------------------------------------------------------------------------
// Основная функция: вычислить все узлы
// ---------------------------------------------------------------------------

/**
 * Вычислить все узлы на схеме.
 *
 * @param {Array} wires — массив проводов
 * @param {Array} shapes — все фигуры (компоненты, junction и т.д.)
 * @param {Object} options
 * @returns {{ nodes: Array, nodeByPoint: Map }}
 *
 * Node = {
 *   id: string, x: number, y: number,
 *   wireIds: number[], kind: string,
 *   drawDot: boolean, connectionCount: number,
 *   junctionId: string|null
 * }
 */
export function computeAllNodes(wires, shapes = [], options = {}) {
  const list = Array.isArray(wires) ? wires : [];
  const shapeList = Array.isArray(shapes) ? shapes : [];
  if (!list.length) return { nodes: [], nodeByPoint: new Map() };

  const epTol = options.endpointTolerance ?? ENDPOINT_TOLERANCE;
  const tbTol = options.tBranchTolerance ?? T_JUNCTION_TOLERANCE;
  const netByWireId = options.netByWireId || null;

  const segments = collectWireSegments(list);
  const endpoints = collectWireEndpoints(list);
  const endpointClusters = clusterEndpoints(list, shapeList, epTol);
  const tBranches = findTBranches(list, segments, endpoints, tbTol);
  const junctions = findJunctionComponents(shapeList);

  const candidateNodes = [];

  // 1. Кластеры концов (≥2 концов в одной точке)
  for (const [, members] of endpointClusters) {
    const avgX = members.reduce((s, m) => s + m.point.x, 0) / members.length;
    const avgY = members.reduce((s, m) => s + m.point.y, 0) / members.length;
    const wireIds = new Set(members.map((m) => m.wireId));
    candidateNodes.push({
      x: roundCoord(avgX), y: roundCoord(avgY),
      wireIds,
      kind: wireIds.size >= MIN_CONNECTIONS_FOR_DOT ? NODE_KIND.MULTI_END : NODE_KIND.AUTO,
    });
  }

  // 2. Т-стыки
  for (const tb of tBranches) {
    const key = pointKey(tb.point.x, tb.point.y);
    const existing = candidateNodes.find((n) => pointKey(n.x, n.y) === key);
    if (existing) {
      for (const wid of tb.wireIds) existing.wireIds.add(wid);
    } else {
      candidateNodes.push({
        x: tb.point.x, y: tb.point.y,
        wireIds: new Set(tb.wireIds),
        kind: NODE_KIND.T_BRANCH,
      });
    }
  }

  // 3. Junction-компоненты
  for (const jc of junctions) {
    const connectedWireIds = new Set();
    for (const ep of endpoints) {
      if (pointsEqual(ep.point, { x: jc.x, y: jc.y }, epTol + 1)) {
        connectedWireIds.add(ep.wireId);
      }
    }
    const key = pointKey(jc.x, jc.y);
    const existing = candidateNodes.find((n) => pointKey(n.x, n.y) === key);
    if (existing) {
      for (const wid of connectedWireIds) existing.wireIds.add(wid);
      existing.kind = NODE_KIND.JUNCTION;
      existing.junctionId = jc.id;
    } else if (connectedWireIds.size > 0) {
      candidateNodes.push({
        x: jc.x, y: jc.y,
        wireIds: connectedWireIds,
        kind: NODE_KIND.JUNCTION,
        junctionId: jc.id,
      });
    }
  }

  // 4. Фильтрация: узел должен иметь ≥2 уникальных wireId
  const validNodes = candidateNodes.filter((n) => n.wireIds.size >= 2);

  // 5. Слияние близких узлов
  const mergedNodes = mergeNearbyNodes(validNodes, epTol);

  // 6. Присваиваем id, netId, number и определяем drawDot
  const nodes = mergedNodes.map((n, index) => {
    const connectionCount = countRealConnections(n, list, segments, epTol);
    const hasJunction = n.kind === NODE_KIND.JUNCTION || !!n.junctionId;
    const drawDot = hasJunction
      || n.kind === NODE_KIND.T_BRANCH
      || n.kind === NODE_KIND.MULTI_END
      || connectionCount >= MIN_CONNECTIONS_FOR_DOT;

    // Определяем netId и number по проводам узла
    let netId = null;
    let number = '';
    if (netByWireId) {
      for (const wid of n.wireIds) {
        const net = netByWireId.get(wid);
        if (net) {
          netId = net.netId;
          number = net.number || '';
          break;
        }
      }
    }

    return {
      id: `node_${index + 1}`,
      x: n.x, y: n.y,
      wireIds: [...n.wireIds].sort((a, b) => a - b),
      kind: n.kind,
      drawDot,
      connectionCount,
      junctionId: n.junctionId || null,
      netId,
      number,
    };
  });

  const nodeByPoint = new Map();
  for (const node of nodes) nodeByPoint.set(pointKey(node.x, node.y), node);

  return { nodes, nodeByPoint };
}

// ---------------------------------------------------------------------------
// Публичные утилиты
// ---------------------------------------------------------------------------

/**
 * Добавить waypoints в провода для точек узлов.
 * @param {Array} wires — массив проводов
 * @param {Array} nodes — массив узлов из computeAllNodes
 * @param {number} tolerance — допуск
 */
export function addWaypointsForNodes(wires, nodes, tolerance = 3) {
  if (!nodes || !nodes.length) return false;
  let changed = false;
  for (const wire of wires) {
    if (typeof wire.ensureWaypointsForNodes !== 'function') continue;
    if (wire.ensureWaypointsForNodes(nodes, tolerance)) changed = true;
  }
  return changed;
}

/**
 * Проверить, должна ли точка рисоваться как узел (залитый круг).
 */
export function shouldDrawNodeDot(connectionCount, isTBranch, hasJunction) {
  if (hasJunction) return true;
  if (isTBranch) return true;
  return connectionCount >= MIN_CONNECTIONS_FOR_DOT;
}

/**
 * Получить все провода, связанные с заданным проводом через узлы.
 */
export function getConnectedWireIds(wireId, netByWireId, wires) {
  const net = netByWireId.get(wireId);
  if (!net) return [wireId];
  return net.wireIds || [wireId];
}

/**
 * Найти узел в заданной точке.
 */
export function findNodeAt(x, y, nodes, tolerance = 5) {
  for (const node of nodes) {
    if (Math.hypot(node.x - x, node.y - y) <= tolerance) return node;
  }
  return null;
}

/**
 * Создать сводку по узлу для панели свойств / таблицы.
 */
export function getNodeSummary(node, wires, netById) {
  if (!node) return null;
  const connectedWires = (node.wireIds || [])
    .map((id) => wires.find((w) => w.id === id))
    .filter(Boolean);

  const net = netById ? netById.get(node.netId) : null;

  return {
    id: node.id,
    x: node.x,
    y: node.y,
    kind: node.kind,
    wireCount: node.wireIds.length,
    connectionCount: node.connectionCount,
    drawDot: node.drawDot,
    netId: node.netId || (net ? net.netId : ''),
    number: node.number || (net ? net.number : ''),
    wireIds: node.wireIds,
  };
}