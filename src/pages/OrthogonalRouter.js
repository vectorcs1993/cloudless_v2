// ============================================================================
// OrthogonalRouter.js — ортогональная трассировка с обходом препятствий
//  • сетка Ханана: линии по X/Y стартовой, конечной точек и границ препятствий
//  • A* по 4 соседям со штрафом за поворот (меньше зигзагов)
//  • блокировка рёбер и узлов, лежащих внутри прямоугольников-препятствий
//  • упрощение коллинеарных сегментов
//  • fallback на простой L-маршрут, если путь не найден
//
// Использование:
//   import { routeOrthogonal, simplifyOrthogonal } from './OrthogonalRouter.js';
//   const points = routeOrthogonal({x,y}, {x,y}, obstacles, options);
//
// obstacles — массив { x, y, width, height } в мировых координатах.
// ============================================================================

export const DEFAULT_ROUTER_OPTIONS = {
  margin: 6,          // зазор от препятствий (мировые единицы)
  turnPenalty: 12,    // штраф за поворот, чтобы избегать зигзагов
  searchMargin: 320,  // насколько расширять область поиска вокруг старт/финиша
  maxGridNodes: 20000, // защитный предел на размер сетки
  wireClearance: 3,   // допуск «точки сгиба на проводе»
  avoidSegments: [],  // сегменты существующих проводов: на них нельзя ставить угол
};

// ---------------------------------------------------------------------------
// Утилиты геометрии
// ---------------------------------------------------------------------------
function uniqueSorted(values) {
  const arr = values
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  const out = [];
  for (const v of arr) {
    if (!out.length || Math.abs(out[out.length - 1] - v) > 0.001) out.push(v);
  }
  return out;
}

function expandRect(rect, margin) {
  return {
    x0: rect.x - margin,
    y0: rect.y - margin,
    x1: rect.x + rect.width + margin,
    y1: rect.y + rect.height + margin,
  };
}

function pointInsideInterior(x, y, r) {
  return x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1;
}

function nodeBlocked(x, y, rects) {
  for (const r of rects) {
    if (pointInsideInterior(x, y, r)) return true;
  }
  return false;
}

function hEdgeBlocked(x1, x2, y, rects) {
  const lo = Math.min(x1, x2);
  const hi = Math.max(x1, x2);
  for (const r of rects) {
    if (y > r.y0 && y < r.y1 && hi > r.x0 && lo < r.x1) return true;
  }
  return false;
}

function vEdgeBlocked(y1, y2, x, rects) {
  const lo = Math.min(y1, y2);
  const hi = Math.max(y1, y2);
  for (const r of rects) {
    if (x > r.x0 && x < r.x1 && hi > r.y0 && lo < r.y1) return true;
  }
  return false;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// Пространственный индекс сегментов проводов (по клеткам) для быстрой проверки
function buildSegmentIndex(segments, cellSize) {
  const cells = new Map();
  for (const s of segments) {
    const x0 = Math.min(s.a.x, s.b.x);
    const x1 = Math.max(s.a.x, s.b.x);
    const y0 = Math.min(s.a.y, s.b.y);
    const y1 = Math.max(s.a.y, s.b.y);
    const cx0 = Math.floor(x0 / cellSize);
    const cx1 = Math.floor(x1 / cellSize);
    const cy0 = Math.floor(y0 / cellSize);
    const cy1 = Math.floor(y1 / cellSize);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        const key = `${cx}:${cy}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(s);
      }
    }
  }
  return { cells, cellSize };
}

function pointNearSegments(x, y, index, tol) {
  if (!index) return false;
  const { cells, cellSize } = index;
  const cx = Math.floor(x / cellSize);
  const cy = Math.floor(y / cellSize);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const bucket = cells.get(`${cx + dx}:${cy + dy}`);
      if (!bucket) continue;
      for (const s of bucket) {
        if (distToSegment(x, y, s.a.x, s.a.y, s.b.x, s.b.y) <= tol) return true;
      }
    }
  }
  return false;
}

// Индекс запретных сегментов, ограниченный областью поиска
function buildAvoidIndex(opts, start, end) {
  const segments = Array.isArray(opts.avoidSegments) ? opts.avoidSegments : [];
  if (!segments.length) return null;
  const margin = opts.searchMargin || 0;
  const minX = Math.min(start.x, end.x) - margin;
  const maxX = Math.max(start.x, end.x) + margin;
  const minY = Math.min(start.y, end.y) - margin;
  const maxY = Math.max(start.y, end.y) + margin;
  const filtered = [];
  for (const s of segments) {
    if (!s || !s.a || !s.b) continue;
    const sx0 = Math.min(s.a.x, s.b.x);
    const sx1 = Math.max(s.a.x, s.b.x);
    const sy0 = Math.min(s.a.y, s.b.y);
    const sy1 = Math.max(s.a.y, s.b.y);
    if (sx1 < minX || sx0 > maxX || sy1 < minY || sy0 > maxY) continue;
    filtered.push(s);
  }
  if (!filtered.length) return null;
  return buildSegmentIndex(filtered, 40);
}

// ---------------------------------------------------------------------------
// Минимальная бинарная куча для A*
// ---------------------------------------------------------------------------
class MinHeap {
  constructor() {
    this.items = [];
  }

  get size() {
    return this.items.length;
  }

  push(entry) {
    const items = this.items;
    items.push(entry);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent].f <= items[i].f) break;
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }

  pop() {
    const items = this.items;
    if (!items.length) return null;
    const top = items[0];
    const last = items.pop();
    if (items.length) {
      items[0] = last;
      let i = 0;
      const n = items.length;
      for (;;) {
        const l = i * 2 + 1;
        const r = i * 2 + 2;
        let smallest = i;
        if (l < n && items[l].f < items[smallest].f) smallest = l;
        if (r < n && items[r].f < items[smallest].f) smallest = r;
        if (smallest === i) break;
        [items[smallest], items[i]] = [items[i], items[smallest]];
        i = smallest;
      }
    }
    return top;
  }
}

// ---------------------------------------------------------------------------
// Упрощение ломаной: убрать дубликаты и коллинеарные средние точки
// ---------------------------------------------------------------------------
export function simplifyOrthogonal(points) {
  if (!Array.isArray(points) || points.length < 2) return points ? [...points] : [];
  const cleaned = [];
  for (const p of points) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const last = cleaned[cleaned.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.001 && Math.abs(last.y - p.y) < 0.001) continue;
    cleaned.push({ x: p.x, y: p.y });
  }
  if (cleaned.length < 3) return cleaned;
  const out = [cleaned[0]];
  for (let i = 1; i < cleaned.length - 1; i++) {
    const a = out[out.length - 1];
    const b = cleaned[i];
    const c = cleaned[i + 1];
    const collinearH = Math.abs(a.y - b.y) < 0.001 && Math.abs(b.y - c.y) < 0.001;
    const collinearV = Math.abs(a.x - b.x) < 0.001 && Math.abs(b.x - c.x) < 0.001;
    if (collinearH || collinearV) continue;
    out.push(b);
  }
  out.push(cleaned[cleaned.length - 1]);
  return out;
}

// ---------------------------------------------------------------------------
// Основной роутер
// ---------------------------------------------------------------------------
export function routeOrthogonal(start, end, obstacles = [], options = {}) {
  const opts = { ...DEFAULT_ROUTER_OPTIONS, ...options };

  if (!start || !end) return [];
  // Совпадающие точки
  if (Math.abs(start.x - end.x) < 0.001 && Math.abs(start.y - end.y) < 0.001) {
    return [{ x: start.x, y: start.y }];
  }
  // Уже выровнены по оси — прямая, если не мешают препятствия
  if (Math.abs(start.x - end.x) < 0.001 || Math.abs(start.y - end.y) < 0.001) {
    const direct = [{ x: start.x, y: start.y }, { x: end.x, y: end.y }];
    const rects = prepareRects(obstacles, opts);
    if (!segmentBlocked(start, end, rects)) return direct;
  }

  const rects = prepareRects(obstacles, opts);
  const avoidIndex = buildAvoidIndex(opts, start, end);

  // Сетка Ханана
  const xsRaw = [start.x, end.x];
  const ysRaw = [start.y, end.y];
  for (const r of rects) {
    xsRaw.push(r.x0, r.x1);
    ysRaw.push(r.y0, r.y1);
  }
  const xs = uniqueSorted(xsRaw);
  const ys = uniqueSorted(ysRaw);

  const nx = xs.length;
  const ny = ys.length;
  if (nx * ny > opts.maxGridNodes) {
    return fallbackRoute(start, end);
  }

  const ixStart = xs.indexOf(start.x);
  const iyStart = ys.indexOf(start.y);
  const ixEnd = xs.indexOf(end.x);
  const iyEnd = ys.indexOf(end.y);

  const DIR_NONE = 0;
  const DIR_H = 1;
  const DIR_V = 2;

  const stateKey = (ix, iy, dir) => `${ix},${iy},${dir}`;

  const open = new MinHeap();
  const best = new Map(); // stateKey -> g
  const parent = new Map(); // stateKey -> { key, ix, iy }

  const startKey = stateKey(ixStart, iyStart, DIR_NONE);
  best.set(startKey, 0);
  open.push({ f: 0, g: 0, ix: ixStart, iy: iyStart, dir: DIR_NONE, key: startKey });

  const heuristic = (ix, iy) => Math.abs(xs[ix] - end.x) + Math.abs(ys[iy] - end.y);

  let foundKey = null;

  while (open.size) {
    const cur = open.pop();
    if (cur.g > (best.get(cur.key) ?? Infinity)) continue; // устаревшая запись
    if (cur.ix === ixEnd && cur.iy === iyEnd) {
      foundKey = cur.key;
      break;
    }

    // Соседи
    for (const [dix, diy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nix = cur.ix + dix;
      const niy = cur.iy + diy;
      if (nix < 0 || nix >= nx || niy < 0 || niy >= ny) continue;

      const cx = xs[cur.ix];
      const cy = ys[cur.iy];
      const nxp = xs[nix];
      const nyp = ys[niy];

      const isEnd = nix === ixEnd && niy === iyEnd;
      const isStart = nix === ixStart && niy === iyStart;

      // Проверка ребра и узла
      if (dix !== 0) {
        if (hEdgeBlocked(cx, nxp, cy, rects)) continue;
      } else {
        if (vEdgeBlocked(cy, nyp, cx, rects)) continue;
      }
      if (!isEnd && !isStart && nodeBlocked(nxp, nyp, rects)) continue;

      const ndir = dix !== 0 ? DIR_H : DIR_V;
      // Запрет точки сгиба (поворота) на уже проложенном проводе.
      // Угол образуется в ТЕКУЩЕМ узле при смене направления.
      if (cur.dir !== DIR_NONE && cur.dir !== ndir && avoidIndex &&
          pointNearSegments(cx, cy, avoidIndex, opts.wireClearance)) continue;
      const stepCost = Math.abs(nxp - cx) + Math.abs(nyp - cy);
      const turnCost = cur.dir !== DIR_NONE && cur.dir !== ndir ? opts.turnPenalty : 0;
      const ng = cur.g + stepCost + turnCost;

      const nkey = stateKey(nix, niy, ndir);
      if (ng < (best.get(nkey) ?? Infinity)) {
        best.set(nkey, ng);
        parent.set(nkey, { key: cur.key, ix: cur.ix, iy: cur.iy });
        open.push({ f: ng + heuristic(nix, niy), g: ng, ix: nix, iy: niy, dir: ndir, key: nkey });
      }
    }
  }

  if (foundKey === null) {
    return fallbackRoute(start, end);
  }

  // Восстановление пути
  const raw = [];
  let key = foundKey;
  for (;;) {
    const parts = key.split(',');
    raw.push({ x: xs[Number(parts[0])], y: ys[Number(parts[1])] });
    const p = parent.get(key);
    if (!p) break;
    key = p.key;
  }
  raw.reverse();
  return simplifyOrthogonal(raw);
}

function segmentBlocked(a, b, rects) {
  if (Math.abs(a.y - b.y) < 0.001) return hEdgeBlocked(a.x, b.x, a.y, rects);
  if (Math.abs(a.x - b.x) < 0.001) return vEdgeBlocked(a.y, b.y, a.x, rects);
  return false;
}

function prepareRects(obstacles, opts) {
  const margin = opts.margin || 0;
  const rects = [];
  for (const o of obstacles || []) {
    if (!o || !Number.isFinite(o.width) || !Number.isFinite(o.height)) continue;
    if (o.width <= 0 || o.height <= 0) continue;
    rects.push(expandRect(o, margin));
  }
  return rects;
}

// Простой L-маршрут (как в routeOrthogonalPath), используется как fallback
function fallbackRoute(a, b) {
  if (!a || !b) return [];
  if (Math.abs(a.x - b.x) < 0.001 || Math.abs(a.y - b.y) < 0.001) {
    return [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
  }
  if (Math.abs(b.y - a.y) > Math.abs(b.x - a.x)) {
    return [{ x: a.x, y: a.y }, { x: a.x, y: b.y }, { x: b.x, y: b.y }];
  }
  return [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }];
}

// ---------------------------------------------------------------------------
// Проверка пересечения сегмента с другими проводами
// ---------------------------------------------------------------------------

// Проверка пересечения двух ортогональных сегментов
function segmentsIntersect(a1, a2, b1, b2, clearance = 0) {
  // Горизонтальный vs горизонтальный
  const aHoriz = Math.abs(a1.y - a2.y) < 0.001;
  const bHoriz = Math.abs(b1.y - b2.y) < 0.001;

  if (aHoriz && bHoriz) {
    // Оба горизонтальные — проверяем совпадение по Y и пересечение по X
    if (Math.abs(a1.y - b1.y) > clearance) return false;
    const aXMin = Math.min(a1.x, a2.x) - clearance;
    const aXMax = Math.max(a1.x, a2.x) + clearance;
    const bXMin = Math.min(b1.x, b2.x) - clearance;
    const bXMax = Math.max(b1.x, b2.x) + clearance;
    return aXMax >= bXMin && aXMin <= bXMax;
  }

  if (!aHoriz && !bHoriz) {
    // Оба вертикальные — проверяем совпадение по X и пересечение по Y
    if (Math.abs(a1.x - b1.x) > clearance) return false;
    const aYMin = Math.min(a1.y, a2.y) - clearance;
    const aYMax = Math.max(a1.y, a2.y) + clearance;
    const bYMin = Math.min(b1.y, b2.y) - clearance;
    const bYMax = Math.max(b1.y, b2.y) + clearance;
    return aYMax >= bYMin && aYMin <= bYMax;
  }

  // Один горизонтальный, другой вертикальный — проверяем пересечение в точке
  const hSeg = aHoriz ? [a1, a2] : [b1, b2];
  const vSeg = aHoriz ? [b1, b2] : [a1, a2];
  const hx = hSeg[0].x;
  const hy = hSeg[0].y;
  const vx = vSeg[0].x;
  const vy = vSeg[0].y;

  // Проверяем, лежит ли вертикальный сегмент на горизонтальной линии
  const onHorizX = Math.abs(vx - hx) < clearance;
  if (!onHorizX) return false;

  // Проверяем, лежит ли точка пересечения по вертикали в пределах обоих сегментов
  const hYMin = hy - clearance;
  const hYMax = hy + clearance;
  const vYMin = Math.min(vSeg[0].y, vSeg[1].y) - clearance;
  const vYMax = Math.max(vSeg[0].y, vSeg[1].y) + clearance;
  const vXMin = Math.min(vSeg[0].x, vSeg[1].x) - clearance;
  const vXMax = Math.max(vSeg[0].x, vSeg[1].x) + clearance;
  const hXMin = Math.min(hSeg[0].x, hSeg[1].x) - clearance;
  const hXMax = Math.max(hSeg[0].x, hSeg[1].x) + clearance;

  return vYMax >= hYMin && vYMin <= hYMax && vXMax >= hXMin && vXMin <= hXMax;
}

// Проверяет, пересекает ли сегмент (a→b) какие-либо сегменты из avoidSegments
function segmentOverlapsOtherWires(a, b, avoidSegments, clearance = 0) {
  if (!avoidSegments || !Array.isArray(avoidSegments) || avoidSegments.length === 0) {
    return false;
  }
  for (const seg of avoidSegments) {
    if (!seg || !seg.a || !seg.b) continue;
    if (segmentsIntersect(a, b, seg.a, seg.b, clearance)) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Маршрут по цепочке опорных точек с обходом препятствий
// (аналог buildOrthogonalRoute, но с A* между каждой парой опорных точек)
// ---------------------------------------------------------------------------
export function routeThrough(anchors, obstacles = [], options = {}) {
  if (!Array.isArray(anchors) || anchors.length < 2) return [];
  const result = [];
  for (let i = 0; i < anchors.length - 1; i++) {
    const from = anchors[i];
    const to = anchors[i + 1];
    if (!from || !to) continue;
    const seg = routeOrthogonal(from, to, obstacles, options);
    for (let j = 0; j < seg.length; j++) {
      if (result.length && j === 0) continue;
      result.push(seg[j]);
    }
  }
  return simplifyOrthogonal(result);
}
