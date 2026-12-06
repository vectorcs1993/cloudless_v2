// ============================================================================
// ShapeLibrary.js — примитивы и электрические фигуры для CAD-редактора
//  • базовые примитивы: линия, прямоугольник, круг, эллипс, текст, ломаная, кривая
//  • ComponentShape — экземпляр электрического компонента (терминалы, подписи)
//  • WireShape — провод между терминалами с ортогональной трассировкой и узлами
// ============================================================================

import {
  getDefinition,
  getElements,
  drawComponentElements,
  getTerminalWorldPosition,
} from './ComponentLibrary.js';

let _nextId = 1;
let _deviceResolver = null;

// Резолвер аппарата: (deviceId) => { deviceId, bco, name, templateId } | null
export function setDeviceResolver(fn) {
  _deviceResolver = fn;
}

export function resetShapeIdCounter(maxId = 0) {
  _nextId = Math.max(_nextId, (Number(maxId) || 0) + 1);
}

export function getNextShapeId() {
  return _nextId++;
}

export const SHAPE_TYPES = {
  line: 'Линия',
  rectangle: 'Прямоугольник',
  circle: 'Круг',
  ellipse: 'Эллипс',
  text: 'Текст',
  polyline: 'Ломаная',
  freehand: 'Кривая',
  component: 'Компонент',
  wire: 'Провод',
};

// Типы линий для Canvas2D setLineDash
const LINE_TYPE_DASH = {
  solid: [],
  dashed: [10, 6],
  dotted: [3, 4],
};

// ---------------------------------------------------------------------------
// Геометрия
// ---------------------------------------------------------------------------

export function rotatePoint(px, py, cx, cy, deg) {
  const rad = ((deg || 0) * Math.PI) / 180;
  if (!rad) return { x: px, y: py };
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - cx;
  const dy = py - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}

export function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function rectsIntersect(a, b) {
  return !(
    a.x + a.width < b.x ||
    a.x > b.x + b.width ||
    a.y + a.height < b.y ||
    a.y > b.y + b.height
  );
}

export function closestPointOnPolyline(p, points) {
  let best = { point: { x: p.x, y: p.y }, segIdx: 0, dist: Infinity };
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const ab2 = abx * abx + aby * aby;
    let t = ab2 > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby) / ab2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = a.x + abx * t;
    const py = a.y + aby * t;
    const d = Math.hypot(p.x - px, p.y - py);
    if (d < best.dist) best = { point: { x: px, y: py }, segIdx: i, t, dist: d };
  }
  return best;
}

// ---------------------------------------------------------------------------
// Ортогональная трассировка провода (как в КОМПАС-Электрик)
// ---------------------------------------------------------------------------
// Провода всегда состоят из горизонтальных и вертикальных сегментов.
// Между двумя опорными точками строится L-образный маршрут: либо сначала
// горизонталь, либо сначала вертикаль. Направление можно задать явно через
// preferVertical (true — сначала вертикаль, false — сначала горизонталь,
// null — автовыбор по соотношению Δx/Δy).
export function routeOrthogonalPath(a, b, preferVertical = null) {
  if (!a || !b) return [];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const eps = 0.5;

  // Совпадающие точки
  if (Math.abs(dx) < eps && Math.abs(dy) < eps) return [{ x: a.x, y: a.y }];
  // Уже выровнены по оси — прямой сегмент
  if (Math.abs(dx) < eps || Math.abs(dy) < eps) {
    return [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
  }

  let vertical;
  if (preferVertical === true) vertical = true;
  else if (preferVertical === false) vertical = false;
  else vertical = Math.abs(dy) > Math.abs(dx);

  if (vertical) {
    // a → (a.x, b.y) → b
    return [
      { x: a.x, y: a.y },
      { x: a.x, y: b.y },
      { x: b.x, y: b.y },
    ];
  }
  // a → (b.x, a.y) → b
  return [
    { x: a.x, y: a.y },
    { x: b.x, y: a.y },
    { x: b.x, y: b.y },
  ];
}

function dedupeRoutePoints(points) {
  const out = [];
  for (const p of points) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.01 && Math.abs(last.y - p.y) < 0.01) continue;
    out.push({ x: p.x, y: p.y });
  }
  return out;
}

// Строит полный ортогональный маршрут по цепочке опорных точек.
// Каждая опорная точка может нести preferVertical — приоритет направления
// сегмента, ИДУЩЕГО К этой точке.
export function buildOrthogonalRoute(anchors) {
  if (!Array.isArray(anchors)) return [];
  if (anchors.length < 2) return dedupeRoutePoints(anchors);
  const points = [];
  for (let k = 0; k < anchors.length - 1; k++) {
    const from = anchors[k];
    const to = anchors[k + 1];
    if (!from || !to) continue;
    const prefer = to.preferVertical !== undefined ? to.preferVertical : null;
    const seg = routeOrthogonalPath(from, to, prefer);
    for (let j = 0; j < seg.length; j++) {
      // Первую точку сегмента не дублируем (кроме самого первого сегмента)
      if (points.length && j === 0) continue;
      points.push(seg[j]);
    }
  }
  return dedupeRoutePoints(points);
}

// Обратная совместимость
export function routeWirePoints(a, b) {
  return buildOrthogonalRoute([a, b]);
}

// Маршрут через явные точки изгиба: a → wp1 → ... → wpN → b
export function routeWirePointsWithWaypoints(a, b, waypoints) {
  if (!a || !b) return [];
  const anchors = [{ x: a.x, y: a.y }];
  for (const wp of waypoints || []) {
    if (!wp || !Number.isFinite(wp.x) || !Number.isFinite(wp.y)) continue;
    anchors.push({ x: wp.x, y: wp.y, preferVertical: wp.preferVertical ?? null });
  }
  anchors.push({ x: b.x, y: b.y });
  return buildOrthogonalRoute(anchors);
}

// ---------------------------------------------------------------------------
// Редактирование ортогонального маршрута (модель «спины» как у Simulink)
// ---------------------------------------------------------------------------
export const ROUTE_EPS = 0.5;

// Удаляет дубликаты подряд идущих точек
function routeDedupe(points) {
  const out = [];
  for (const p of points || []) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.001 && Math.abs(last.y - p.y) < 0.001) continue;
    out.push({ x: p.x, y: p.y });
  }
  return out;
}

// Удаляет коллинеарные средние точки ортогональной ломаной
function routeRemoveCollinear(points) {
  if (points.length < 3) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = out[out.length - 1];
    const b = points[i];
    const c = points[i + 1];
    const collinearH = Math.abs(a.y - b.y) < ROUTE_EPS && Math.abs(b.y - c.y) < ROUTE_EPS;
    const collinearV = Math.abs(a.x - b.x) < ROUTE_EPS && Math.abs(b.x - c.x) < ROUTE_EPS;
    if (collinearH || collinearV) continue;
    out.push(b);
  }
  out.push(points[points.length - 1]);
  return out;
}

// Приводит ломаную к строго ортогональному виду: вставляет углы в диагональные
// сегменты, убирает вырожденные и коллинеарные точки.
export function normalizeOrthogonalPoints(points) {
  const base = routeDedupe(points);
  if (base.length < 2) return base;
  const out = [base[0]];
  for (let i = 1; i < base.length; i++) {
    const prev = out[out.length - 1];
    const cur = base[i];
    const dx = Math.abs(cur.x - prev.x) > ROUTE_EPS;
    const dy = Math.abs(cur.y - prev.y) > ROUTE_EPS;
    if (dx && dy) out.push({ x: prev.x, y: cur.y });
    out.push(cur);
  }
  return routeRemoveCollinear(out);
}

// Сдвиг сегмента k ломаной перпендикулярно на newCoord.
// Концы ломаной (индексы 0 и n-1) неподвижны: при необходимости вставляются углы.
export function shiftRouteSegment(points, segIndex, newCoord) {
  const pts = points;
  const n = pts.length;
  if (n < 2) return pts;
  const k = Math.max(0, Math.min(n - 2, Math.trunc(segIndex)));
  const a = pts[k];
  const b = pts[k + 1];
  const horizontal = Math.abs(a.y - b.y) < ROUTE_EPS;
  const startFixed = k === 0;
  const endFixed = k === n - 2;

  const result = [];
  if (startFixed) {
    result.push(pts[0]);
  } else {
    for (let i = 0; i < k; i++) result.push(pts[i]);
  }

  const startPoint = startFixed
    ? (horizontal ? { x: pts[0].x, y: newCoord } : { x: newCoord, y: pts[0].y })
    : (horizontal ? { x: a.x, y: newCoord } : { x: newCoord, y: a.y });
  const endPoint = endFixed
    ? (horizontal ? { x: pts[n - 1].x, y: newCoord } : { x: newCoord, y: pts[n - 1].y })
    : (horizontal ? { x: b.x, y: newCoord } : { x: newCoord, y: b.y });

  result.push(startPoint, endPoint);

  if (endFixed) {
    result.push(pts[n - 1]);
  } else {
    for (let i = k + 2; i < n; i++) result.push(pts[i]);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Базовый класс
// ---------------------------------------------------------------------------

export class Shape {
  constructor(data = {}) {
    this.id = data.id !== undefined && data.id !== null ? data.id : getNextShapeId();
    this.type = data.type || 'shape';
    this.name = data.name || SHAPE_TYPES[this.type] || 'Фигура';
    this.rotation = Number(data.rotation) || 0;
    this.visible = data.visible !== false;
    this.locked = data.locked === true;
    this.layerId = data.layerId || null;
    this.stroke = data.stroke || '#000000';
    this.strokeWidth = data.strokeWidth !== undefined ? Number(data.strokeWidth) : DEFAULT_STROKE_WIDTH;
    this.fill = data.fill || 'none';
    this.lineType = data.lineType || 'solid';
    this.x = Number(data.x) || 0;
    this.y = Number(data.y) || 0;
  }

  getBounds() {
    return { x: this.x, y: this.y, width: 0, height: 0 };
  }

  getCenter() {
    const b = this.getBounds();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }

  rotatePoint(px, py, cx, cy, deg = this.rotation) {
    return rotatePoint(px, py, cx, cy, deg);
  }

  toLocal(px, py, center) {
    const c = center || this.getCenter();
    return rotatePoint(px, py, c.x, c.y, -this.rotation);
  }

  applyRotation(ctx) {
    if (!this.rotation) return;
    const c = this.getCenter();
    ctx.translate(c.x, c.y);
    ctx.rotate((this.rotation * Math.PI) / 180);
    ctx.translate(-c.x, -c.y);
  }

  getAABB() {
    const b = this.getBounds();
    if (!this.rotation) return { ...b };
    const c = this.getCenter();
    const corners = [
      [b.x, b.y],
      [b.x + b.width, b.y],
      [b.x + b.width, b.y + b.height],
      [b.x, b.y + b.height],
    ].map(([x, y]) => rotatePoint(x, y, c.x, c.y, this.rotation));
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
  }

  getSnapPoints() {
    const b = this.getBounds();
    return [{ x: b.x + b.width / 2, y: b.y + b.height / 2, type: 'center' }];
  }

  hitTest() {
    return false;
  }

  move() { }

  scaleGeometry() { }

  render() { }

  draw(ctx, scale = 1, isSelected = false, isHovered = false, strokeOverride = null) {
    if (!this.visible) return;
    ctx.save();
    this.applyRotation(ctx);
    ctx.lineWidth = this.strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const dash = LINE_TYPE_DASH[this.lineType] || [];
    ctx.setLineDash(dash);
    ctx.strokeStyle = isSelected ? SELECT_COLOR : isHovered ? HOVER_COLOR : (strokeOverride || this.stroke);
    this.render(ctx, scale, isSelected, isHovered, strokeOverride);
    ctx.setLineDash([]);
    ctx.restore();
  }

  loadFromJSON(data) {
    for (const key of Object.keys(data)) {
      if (key === 'id' || key === 'type') continue;
      this[key] = data[key];
    }
  }

  toJSON() {
    return {
      id: this.id,
      type: this.type,
      name: this.name,
      x: this.x,
      y: this.y,
      rotation: this.rotation,
      visible: this.visible,
      locked: this.locked,
      layerId: this.layerId,
      stroke: this.stroke,
      strokeWidth: this.strokeWidth,
      fill: this.fill,
      lineType: this.lineType,
    };
  }

  clone() {
    return createShapeFromJSON(this.toJSON());
  }
}

// ---------------------------------------------------------------------------
// Линия
// ---------------------------------------------------------------------------

export class LineShape extends Shape {
  constructor(data = {}) {
    super({ ...data, type: 'line' });
    this.x1 = Number(data.x1 !== undefined ? data.x1 : this.x) || 0;
    this.y1 = Number(data.y1 !== undefined ? data.y1 : this.y) || 0;
    this.x2 = Number(data.x2 !== undefined ? data.x2 : this.x1 + 100);
    this.y2 = Number(data.y2 !== undefined ? data.y2 : this.y1);
    this.x = this.x1;
    this.y = this.y1;
    if (!data.name) this.name = SHAPE_TYPES.line;
  }

  getBounds() {
    const x = Math.min(this.x1, this.x2);
    const y = Math.min(this.y1, this.y2);
    return { x, y, width: Math.abs(this.x2 - this.x1), height: Math.abs(this.y2 - this.y1) };
  }

  getSnapPoints() {
    return [
      { x: this.x1, y: this.y1, type: 'endpoint' },
      { x: this.x2, y: this.y2, type: 'endpoint' },
      { x: (this.x1 + this.x2) / 2, y: (this.y1 + this.y2) / 2, type: 'midpoint' },
    ];
  }

  render(ctx) {
    ctx.beginPath();
    ctx.moveTo(this.x1, this.y1);
    ctx.lineTo(this.x2, this.y2);
    ctx.stroke();
  }

  hitTest(px, py, tolerance = 4) {
    const p = this.toLocal(px, py);
    return distToSegment(p.x, p.y, this.x1, this.y1, this.x2, this.y2) <= this.strokeWidth / 2 + tolerance;
  }

  move(dx, dy) {
    this.x1 += dx;
    this.y1 += dy;
    this.x2 += dx;
    this.y2 += dy;
    this.x += dx;
    this.y += dy;
  }

  // Установка конца линии в локальных координатах (для трансформации за ручку)
  setEndpoint(which, x, y) {
    if (which === 'p1') {
      this.x1 = x;
      this.y1 = y;
      this.x = x;
      this.y = y;
    } else {
      this.x2 = x;
      this.y2 = y;
    }
  }

  scaleGeometry(sx, sy, ox, oy) {
    // Масштабируем относительно точки (ox, oy)
    this.x1 = ox + (this.x1 - ox) * sx;
    this.y1 = oy + (this.y1 - oy) * sy;
    this.x2 = ox + (this.x2 - ox) * sx;
    this.y2 = oy + (this.y2 - oy) * sy;
    this.x = this.x1;
    this.y = this.y1;
  }

  loadFromJSON(data) {
    super.loadFromJSON(data);
    this.x = this.x1;
    this.y = this.y1;
  }

  toJSON() {
    return { ...super.toJSON(), x1: this.x1, y1: this.y1, x2: this.x2, y2: this.y2 };
  }
}

// ---------------------------------------------------------------------------
// Прямоугольник
// ---------------------------------------------------------------------------

export class RectangleShape extends Shape {
  constructor(data = {}) {
    super({ ...data, type: 'rectangle' });
    this.width = Math.max(0, Number(data.width) || 0);
    this.height = Math.max(0, Number(data.height) || 0);
    if (!data.name) this.name = SHAPE_TYPES.rectangle;
  }

  getBounds() {
    return { x: this.x, y: this.y, width: this.width, height: this.height };
  }

  getSnapPoints() {
    const { x, y, width: w, height: h } = this.getBounds();
    return [
      { x, y, type: 'corner' },
      { x: x + w, y, type: 'corner' },
      { x: x + w, y: y + h, type: 'corner' },
      { x, y: y + h, type: 'corner' },
      { x: x + w / 2, y: y + h / 2, type: 'center' },
      { x: x + w / 2, y, type: 'midpoint' },
      { x: x + w, y: y + h / 2, type: 'midpoint' },
      { x: x + w / 2, y: y + h, type: 'midpoint' },
      { x, y: y + h / 2, type: 'midpoint' },
    ];
  }

  render(ctx) {
    if (this.fill && this.fill !== 'none') {
      ctx.fillStyle = this.fill;
      ctx.fillRect(this.x, this.y, this.width, this.height);
    }
    ctx.strokeRect(this.x, this.y, this.width, this.height);
  }

  hitTest(px, py, tolerance = 4) {
    const p = this.toLocal(px, py);
    const { x, y, width: w, height: h } = this.getBounds();
    const inOuter = p.x >= x - tolerance && p.x <= x + w + tolerance &&
      p.y >= y - tolerance && p.y <= y + h + tolerance;
    if (!inOuter) return false;
    if (this.fill && this.fill !== 'none') {
      return p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
    }
    const inInner = p.x >= x + tolerance && p.x <= x + w - tolerance &&
      p.y >= y + tolerance && p.y <= y + h - tolerance;
    return !inInner;
  }

  move(dx, dy) {
    this.x += dx;
    this.y += dy;
  }

  scaleGeometry(sx, sy, ox, oy) {
    this.x = ox + (this.x - ox) * sx;
    this.y = oy + (this.y - oy) * sy;
    this.width *= sx;
    this.height *= sy;
  }

  toJSON() {
    return { ...super.toJSON(), width: this.width, height: this.height };
  }
}

// ---------------------------------------------------------------------------
// Круг
// ---------------------------------------------------------------------------

export class CircleShape extends Shape {
  constructor(data = {}) {
    super({ ...data, type: 'circle' });
    this.radius = Math.max(0, Number(data.radius) || 0);
    if (!data.name) this.name = SHAPE_TYPES.circle;
  }

  getBounds() {
    return {
      x: this.x - this.radius,
      y: this.y - this.radius,
      width: this.radius * 2,
      height: this.radius * 2,
    };
  }

  getSnapPoints() {
    const r = this.radius;
    return [
      { x: this.x, y: this.y, type: 'center' },
      { x: this.x + r, y: this.y, type: 'endpoint' },
      { x: this.x - r, y: this.y, type: 'endpoint' },
      { x: this.x, y: this.y + r, type: 'endpoint' },
      { x: this.x, y: this.y - r, type: 'endpoint' },
    ];
  }

  render(ctx) {
    ctx.beginPath();
    ctx.arc(this.x, this.y, Math.max(this.radius, 0.01), 0, Math.PI * 2);
    if (this.fill && this.fill !== 'none') {
      ctx.fillStyle = this.fill;
      ctx.fill();
    }
    ctx.stroke();
  }

  hitTest(px, py, tolerance = 4) {
    const p = this.toLocal(px, py);
    const d = Math.hypot(p.x - this.x, p.y - this.y);
    if (this.fill && this.fill !== 'none') return d <= this.radius + tolerance;
    return Math.abs(d - this.radius) <= this.strokeWidth / 2 + tolerance;
  }

  move(dx, dy) {
    this.x += dx;
    this.y += dy;
  }

  scaleGeometry(sx, sy, ox, oy) {
    this.x = ox + (this.x - ox) * sx;
    this.y = oy + (this.y - oy) * sy;
    this.radius *= (sx + sy) / 2;
  }

  toJSON() {
    return { ...super.toJSON(), radius: this.radius };
  }
}

// ---------------------------------------------------------------------------
// Эллипс
// ---------------------------------------------------------------------------

export class EllipseShape extends Shape {
  constructor(data = {}) {
    super({ ...data, type: 'ellipse' });
    this.rx = Math.max(0, Number(data.rx) || 0);
    this.ry = Math.max(0, Number(data.ry) || 0);
    if (!data.name) this.name = SHAPE_TYPES.ellipse;
  }

  getBounds() {
    return { x: this.x - this.rx, y: this.y - this.ry, width: this.rx * 2, height: this.ry * 2 };
  }

  getSnapPoints() {
    return [
      { x: this.x, y: this.y, type: 'center' },
      { x: this.x + this.rx, y: this.y, type: 'endpoint' },
      { x: this.x - this.rx, y: this.y, type: 'endpoint' },
      { x: this.x, y: this.y + this.ry, type: 'endpoint' },
      { x: this.x, y: this.y - this.ry, type: 'endpoint' },
    ];
  }

  render(ctx) {
    ctx.beginPath();
    ctx.ellipse(this.x, this.y, Math.max(this.rx, 0.01), Math.max(this.ry, 0.01), 0, 0, Math.PI * 2);
    if (this.fill && this.fill !== 'none') {
      ctx.fillStyle = this.fill;
      ctx.fill();
    }
    ctx.stroke();
  }

  hitTest(px, py, tolerance = 4) {
    const p = this.toLocal(px, py);
    if (this.rx <= 0 || this.ry <= 0) return false;
    const nx = (p.x - this.x) / this.rx;
    const ny = (p.y - this.y) / this.ry;
    const d = Math.sqrt(nx * nx + ny * ny);
    if (this.fill && this.fill !== 'none') return d <= 1 + tolerance / Math.min(this.rx, this.ry);
    return Math.abs(d - 1) * Math.min(this.rx, this.ry) <= this.strokeWidth / 2 + tolerance;
  }

  move(dx, dy) {
    this.x += dx;
    this.y += dy;
  }

  scaleGeometry(sx, sy, ox, oy) {
    this.x = ox + (this.x - ox) * sx;
    this.y = oy + (this.y - oy) * sy;
    this.rx *= sx;
    this.ry *= sy;
  }

  toJSON() {
    return { ...super.toJSON(), rx: this.rx, ry: this.ry };
  }
}

// ---------------------------------------------------------------------------
// Текст
// ---------------------------------------------------------------------------

export class TextShape extends Shape {
  constructor(data = {}) {
    super({ ...data, type: 'text' });
    this.text = data.text !== undefined ? String(data.text) : 'Текст';
    this.fontSize = Number(data.fontSize) || 20;
    this.fontFamily = data.fontFamily || 'Arial';
    if (!data.name) this.name = SHAPE_TYPES.text;
  }

  getLines() {
    return String(this.text).split('\n');
  }

  getBounds() {
    const lines = this.getLines();
    const maxLen = lines.reduce((m, l) => Math.max(m, l.length), 1);
    return {
      x: this.x,
      y: this.y,
      width: Math.max(this.fontSize * 0.6 * maxLen, 10),
      height: this.fontSize * 1.25 * Math.max(lines.length, 1),
    };
  }

  getSnapPoints() {
    const b = this.getBounds();
    return [
      { x: b.x, y: b.y, type: 'corner' },
      { x: b.x + b.width, y: b.y, type: 'corner' },
      { x: b.x + b.width, y: b.y + b.height, type: 'corner' },
      { x: b.x, y: b.y + b.height, type: 'corner' },
      { x: b.x + b.width / 2, y: b.y + b.height / 2, type: 'center' },
    ];
  }

  render(ctx, scale, isSelected, isHovered, strokeOverride) {
    ctx.font = `${this.fontSize}px ${this.fontFamily}`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = isSelected ? SELECT_COLOR : isHovered ? HOVER_COLOR : (strokeOverride || this.stroke);
    const lines = this.getLines();
    lines.forEach((line, i) => {
      ctx.fillText(line, this.x, this.y + i * this.fontSize * 1.25);
    });
  }

  hitTest(px, py) {
    const p = this.toLocal(px, py);
    const b = this.getBounds();
    return p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
  }

  move(dx, dy) {
    this.x += dx;
    this.y += dy;
  }

  // Текст имеет единый масштаб (font-size), произвольный aspect ratio невозможен.
  // sizeScale — масштаб по основной оси захватываемой ручки, чтобы размер
  // текста точно следовал за курсором.
  scaleGeometry(sx, sy, ox, oy, sizeScale) {
    this.x = ox + (this.x - ox) * sx;
    this.y = oy + (this.y - oy) * sy;
    const s = sizeScale !== undefined ? sizeScale : sy;
    if (s > 0) this.fontSize *= s;
  }

  toJSON() {
    return {
      ...super.toJSON(),
      text: this.text,
      fontSize: this.fontSize,
      fontFamily: this.fontFamily,
    };
  }
}

// ---------------------------------------------------------------------------
// Ломаная / свободная кривая
// ---------------------------------------------------------------------------

export class PolylineShape extends Shape {
  constructor(data = {}) {
    super({ ...data, type: 'polyline' });
    this.points = Array.isArray(data.points) && data.points.length
      ? data.points.map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
      : [{ x: this.x, y: this.y }];
    this.closed = data.closed === true;
    if (!data.name) this.name = SHAPE_TYPES.polyline;
    this._syncXY();
  }

  _syncXY() {
    if (this.points.length) {
      this.x = this.points[0].x;
      this.y = this.points[0].y;
    }
  }

  getBounds() {
    if (!this.points.length) return { x: this.x, y: this.y, width: 0, height: 0 };
    const xs = this.points.map((p) => p.x);
    const ys = this.points.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
  }

  getSegments() {
    const segs = [];
    for (let i = 0; i < this.points.length - 1; i++) {
      const a = this.points[i];
      const b = this.points[i + 1];
      segs.push([a.x, a.y, b.x, b.y]);
    }
    if (this.closed && this.points.length > 2) {
      const a = this.points[this.points.length - 1];
      const b = this.points[0];
      segs.push([a.x, a.y, b.x, b.y]);
    }
    return segs;
  }

  getSnapPoints() {
    const pts = this.points.map((p) => ({ x: p.x, y: p.y, type: 'endpoint' }));
    for (const [x1, y1, x2, y2] of this.getSegments()) {
      pts.push({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, type: 'midpoint' });
    }
    return pts;
  }

  render(ctx) {
    if (!this.points.length) return;
    ctx.beginPath();
    ctx.moveTo(this.points[0].x, this.points[0].y);
    for (let i = 1; i < this.points.length; i++) {
      ctx.lineTo(this.points[i].x, this.points[i].y);
    }
    if (this.closed) ctx.closePath();
    if (this.closed && this.fill && this.fill !== 'none') {
      ctx.fillStyle = this.fill;
      ctx.fill();
    }
    ctx.stroke();
  }

  hitTest(px, py, tolerance = 4) {
    const p = this.toLocal(px, py);
    return this.getSegments().some(
      ([x1, y1, x2, y2]) => distToSegment(p.x, p.y, x1, y1, x2, y2) <= this.strokeWidth / 2 + tolerance
    );
  }

  move(dx, dy) {
    for (const p of this.points) {
      p.x += dx;
      p.y += dy;
    }
    this._syncXY();
  }

  scaleGeometry(sx, sy, ox, oy) {
    for (const p of this.points) {
      p.x = ox + (p.x - ox) * sx;
      p.y = oy + (p.y - oy) * sy;
    }
    this._syncXY();
  }

  loadFromJSON(data) {
    super.loadFromJSON(data);
    if (Array.isArray(data.points)) {
      this.points = data.points.map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }));
    }
    this._syncXY();
  }

  toJSON() {
    return {
      ...super.toJSON(),
      points: this.points.map((p) => ({ x: p.x, y: p.y })),
      closed: this.closed,
    };
  }
}

export class FreehandShape extends PolylineShape {
  constructor(data = {}) {
    super({ ...data, type: 'freehand' });
    if (!data.name) this.name = SHAPE_TYPES.freehand;
  }
}

// ---------------------------------------------------------------------------
// Экземпляр электрического компонента
// ---------------------------------------------------------------------------

export class ComponentShape extends Shape {
  constructor(data = {}) {
    const componentType = data.componentType || (data.type && data.type !== 'component' ? data.type : null);
    super({ ...data, type: 'component' });
    this.componentType = componentType;
    this.label = data.label || '';
    this.value = data.value || '';
    // Составной аппарат: экземпляр части ссылается на логический Device
    this.deviceId = data.deviceId || null;
    this.partId = data.partId || null;
    this.bco = data.bco || '';
    this.pinList = Array.isArray(data.pinList) ? data.pinList.map(String) : [];
    // Смещения подписей выводов в локальных координатах компонента
    this.pinLabelOffsets = (data.pinLabelOffsets && typeof data.pinLabelOffsets === 'object')
      ? JSON.parse(JSON.stringify(data.pinLabelOffsets))
      : {};
    this.prefixOffsetX = Number(data.prefixOffsetX) || 0;
    this.prefixOffsetY = Number(data.prefixOffsetY) || 0;
    this.prefixRotation = normalizeDeg(data.prefixRotation);
    this.pinLabelRotation = normalizeDeg(data.pinLabelRotation);
    this.closed = data.closed === true;
    this.labelVisible = data.labelVisible !== false;
    this.fill = 'none';
    this.strokeWidth = data.strokeWidth !== undefined ? Number(data.strokeWidth) : 2;
    this.stroke = data.stroke || '#0f172a';
    const def = getDefinition(this.componentType);
    if (!data.name) this.name = def ? def.name : SHAPE_TYPES.component;
  }

  getDef() {
    return getDefinition(this.componentType);
  }

  // БЦО берётся из родительского аппарата, кэш — резервный вариант
  getBco() {
    if (this.deviceId && _deviceResolver) {
      const device = _deviceResolver(this.deviceId);
      if (device && device.bco) return device.bco;
    }
    return this.bco || this.label || '';
  }

  // Все выводы, объявленные в УГО
  getPins() {
    const def = this.getDef();
    if (!def) return [];
    if (Array.isArray(def.pins) && def.pins.length) return def.pins;
    return (def.terminals || []).map((t, i) => ({ name: String(i + 1), x: t.x, y: t.y }));
  }

  // Выводы, активные для данной части аппарата
  getActivePins() {
    const pins = this.getPins();
    if (!this.pinList || !this.pinList.length) return pins;
    const active = new Set(this.pinList.map(String));
    const filtered = pins.filter((p) => active.has(String(p.name)));
    return filtered.length ? filtered : pins;
  }

  // Внутренние электрические связи выводов (клеммные блоки, шины, земля).
  // Определяются аддитивным полем pinGroups / throughPins в символе.
  getInternalLinks() {
    const def = this.getDef();
    if (!def) return [];
    let groups = [];
    if (Array.isArray(def.pinGroups) && def.pinGroups.length) {
      groups = def.pinGroups;
    } else if (Array.isArray(def.throughPins) && def.throughPins.length) {
      const isNested = def.throughPins.some((item) => Array.isArray(item));
      groups = isNested ? def.throughPins : [def.throughPins];
    }
    const links = [];
    for (const group of groups) {
      const names = (Array.isArray(group) ? group : [group])
        .map((name) => String(name))
        .filter((name) => name !== '');
      if (names.length >= 2) links.push(names);
    }
    return links;
  }

  getPinLabelOffset(pinName) {
    const key = String(pinName);
    // 1. Индивидуальное смещение экземпляра (перетаскивание подписи на схеме)
    const offset = this.pinLabelOffsets ? this.pinLabelOffsets[key] : null;
    if (offset && Number.isFinite(Number(offset.x)) && Number.isFinite(Number(offset.y))) {
      return { x: Number(offset.x), y: Number(offset.y) };
    }
    // 2. Смещение, заданное в определении символа (редактор УГО)
    const pin = this.getPins().find((p) => String(p.name) === key);
    if (pin) {
      const dx = Number(pin.labelDx);
      const dy = Number(pin.labelDy);
      if (Number.isFinite(dx) && Number.isFinite(dy)) {
        return { x: dx, y: dy };
      }
    }
    // 3. Значение по умолчанию
    return { x: 0, y: -12 };
  }

  getPinLabelPosition(pinName) {
    const pin = this.getPins().find((p) => String(p.name) === String(pinName));
    if (!pin) return null;
    // Положение вывода поворачивается вместе с компонентом,
    // а смещение подписи задаётся в мировых осях (как у префикса).
    const rad = ((this.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const pinWorldX = this.x + pin.x * cos - pin.y * sin;
    const pinWorldY = this.y + pin.x * sin + pin.y * cos;
    const offset = this.getPinLabelOffset(pinName);
    return {
      x: pinWorldX + offset.x,
      y: pinWorldY + offset.y,
    };
  }

  getPinLabelHandles() {
    return this.getActivePins()
      .map((pin) => {
        const pos = this.getPinLabelPosition(pin.name);
        if (!pos) return null;
        return { name: `pin:${pin.name}`, pinName: String(pin.name), x: pos.x, y: pos.y };
      })
      .filter(Boolean);
  }

  getPrefixPosition() {
    // Позиция метки в мировых координатах (без поворота)
    const def = this.getDef();
    const baseY = def ? def.labelY : 20;
    return {
      x: this.x + (this.prefixOffsetX || 0),
      y: this.y + baseY + (this.prefixOffsetY || 0),
    };
  }

  getBounds() {
    const def = this.getDef();
    const vb = def ? def.vb : { x: -30, y: -30, w: 60, h: 60 };
    return {
      x: this.x + vb.x,
      y: this.y + vb.y,
      width: vb.w,
      height: vb.h,
    };
  }

  // Для компонента поворот выполняется вокруг точки установки (this.x, this.y)
  getCenter() {
    return { x: this.x, y: this.y };
  }

  getTerminals() {
    return this.getPins()
      .map((pin) => this.getTerminalPosition(pin.name))
      .filter(Boolean);
  }

  // Поддерживает и индекс вывода, и его имя
  getTerminalPosition(indexOrName) {
    const pins = this.getPins();
    let pin = null;
    if (typeof indexOrName === 'string') {
      pin = pins.find((p) => String(p.name) === indexOrName) || null;
    } else {
      pin = pins[Number(indexOrName)] || null;
    }
    if (!pin) return null;
    const rad = ((this.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return {
      x: this.x + pin.x * cos - pin.y * sin,
      y: this.y + pin.x * sin + pin.y * cos,
    };
  }

  getSnapPoints() {
    const pts = this.getTerminals().map((p) => ({ x: p.x, y: p.y, type: 'terminal' }));
    pts.push({ x: this.x, y: this.y, type: 'center' });
    return pts;
  }

  // Переопределяем draw напрямую: компонент вращается вокруг точки установки,
  // поэтому базовая логика Shape.draw (поворот вокруг центра bounds) не подходит.
  draw(ctx, scale, isSelected, isHovered, strokeOverride, showBcoLabel = true) {
    const def = this.getDef();
    if (!def || !this.visible) return;
    const baseColor = strokeOverride || this.stroke;
    const color = isSelected ? SELECT_COLOR : isHovered ? HOVER_COLOR : baseColor;
    // Единый цвет меток — как у самого компонента (включая ховер)
    const labelColor = isSelected ? SELECT_COLOR : isHovered ? HOVER_COLOR : baseColor;
    const valueColor = isSelected ? SELECT_COLOR : isHovered ? HOVER_COLOR : baseColor;

    // labelVisible из экземпляра приоритетнее глобального showBcoLabel
    const showLabels = this.labelVisible !== false && showBcoLabel;

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate((this.rotation * Math.PI) / 180);
    drawComponentElements(ctx, getElements(this.componentType, this.closed), {
      stroke: color,
      strokeWidth: this.strokeWidth,
    });

    // Терминалы рисуем В ПОВЁРНУТОЙ системе координат (иначе они «отстают»)
    const active = isSelected || isHovered;
    const pins = this.getActivePins();
    const r = active ? 5 : 4;
    ctx.globalAlpha = active ? 1 : 0.5;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    for (const pin of pins) {
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Подписи рисуются без поворота компонента, но с учётом пользовательского поворота метки.
    // Контекст повёрнут на this.rotation, поэтому компенсируем его и добавляем userRotation.
    ctx.rotate((-this.rotation * Math.PI) / 180);

    // Номера выводов — позиция пина поворачивается вместе с компонентом (как в оригинале)
    if (showLabels) {
      ctx.font = '500 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const compRad = ((this.rotation || 0) * Math.PI) / 180;
      const cos = Math.cos(compRad);
      const sin = Math.sin(compRad);
      for (const pin of pins) {
        const offset = this.getPinLabelOffset(pin.name);
        const pinX = pin.x * cos - pin.y * sin;
        const pinY = pin.x * sin + pin.y * cos;
        const pinLabelRad = ((this.pinLabelRotation || 0) * Math.PI) / 180;
        ctx.save();
        ctx.translate(pinX + offset.x, pinY + offset.y);
        ctx.rotate(pinLabelRad);
        ctx.fillStyle = labelColor;
        ctx.fillText(String(pin.name), 0, 0);
        ctx.restore();
      }
    }

    // БЦО и номинал — локальные координаты относительно (this.x, this.y)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const prefixLabelRad = ((this.prefixRotation || 0) * Math.PI) / 180;
    const bco = this.getBco();
    const baseY = def.labelY;
    const ox = this.prefixOffsetX || 0;
    const oy = baseY + (this.prefixOffsetY || 0);
    if (bco && showLabels) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(prefixLabelRad);
      ctx.font = `600 12px sans-serif`;
      ctx.fillStyle = labelColor;
      ctx.fillText(bco, 0, 0);
      ctx.restore();
    }
    if (this.value) {
      ctx.save();
      ctx.translate(ox, oy + 13);
      ctx.rotate(prefixLabelRad);
      ctx.font = '11px sans-serif';
      ctx.fillStyle = valueColor;
      ctx.fillText(this.value, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  hitTest(px, py, tolerance = 4) {
    const p = this.toLocal(px, py);
    const b = this.getBounds();
    return p.x >= b.x - tolerance && p.x <= b.x + b.width + tolerance &&
      p.y >= b.y - tolerance && p.y <= b.y + b.height + tolerance;
  }

  move(dx, dy) {
    this.x += dx;
    this.y += dy;
  }

  scaleGeometry() {
    // Электрические компоненты не масштабируются
  }

  loadFromJSON(data) {
    super.loadFromJSON(data);
    if (data.componentType) this.componentType = data.componentType;
    if (data.label !== undefined) this.label = data.label;
    if (data.value !== undefined) this.value = data.value;
    if (data.deviceId !== undefined) this.deviceId = data.deviceId || null;
    if (data.partId !== undefined) this.partId = data.partId || null;
    if (data.bco !== undefined) this.bco = data.bco || '';
    if (data.pinList !== undefined) {
      this.pinList = Array.isArray(data.pinList) ? data.pinList.map(String) : [];
    }
    if (data.pinLabelOffsets !== undefined) {
      this.pinLabelOffsets = (data.pinLabelOffsets && typeof data.pinLabelOffsets === 'object')
        ? JSON.parse(JSON.stringify(data.pinLabelOffsets))
        : {};
    }
    if (data.prefixOffsetX !== undefined) this.prefixOffsetX = Number(data.prefixOffsetX);
    if (data.prefixOffsetY !== undefined) this.prefixOffsetY = Number(data.prefixOffsetY);
    if (data.prefixRotation !== undefined) this.prefixRotation = normalizeDeg(data.prefixRotation);
    if (data.pinLabelRotation !== undefined) this.pinLabelRotation = normalizeDeg(data.pinLabelRotation);
    if (data.closed !== undefined) this.closed = !!data.closed;
    if (data.labelVisible !== undefined) this.labelVisible = !!data.labelVisible;
  }

  toJSON() {
    return {
      ...super.toJSON(),
      componentType: this.componentType,
      label: this.label,
      value: this.value,
      deviceId: this.deviceId,
      partId: this.partId,
      bco: this.bco,
      pinList: this.pinList,
      pinLabelOffsets: this.pinLabelOffsets,
      prefixOffsetX: this.prefixOffsetX,
      prefixOffsetY: this.prefixOffsetY,
      prefixRotation: this.prefixRotation,
      pinLabelRotation: this.pinLabelRotation,
      closed: this.closed,
      labelVisible: this.labelVisible,
    };
  }
}

// ---------------------------------------------------------------------------
// Провод между терминалами
// ---------------------------------------------------------------------------

let _wireResolver = null;

export function setWireResolver(fn) {
  _wireResolver = fn;
}

function normalizeRef(ref) {
  if (!ref) return null;
  const shapeId = ref.shapeId !== undefined ? ref.shapeId : ref.c;
  if (shapeId !== undefined && shapeId !== null) {
    const out = {
      shapeId,
      terminal: ref.terminal !== undefined ? ref.terminal : ref.t,
    };
    if (ref.pin !== undefined && ref.pin !== null) out.pin = ref.pin;
    return out;
  }
  if (Number.isFinite(ref.x) && Number.isFinite(ref.y)) {
    return { x: Number(ref.x), y: Number(ref.y) };
  }
  return null;
}

function normalizeWaypoint(wp) {
  const point = { x: Number(wp.x) || 0, y: Number(wp.y) || 0 };
  if (wp.preferVertical === true || wp.preferVertical === false) {
    point.preferVertical = wp.preferVertical;
  }
  return point;
}

export class WireShape extends Shape {
  constructor(data = {}) {
    super({ ...data, type: 'wire' });
    this.a = normalizeRef(data.a);
    this.b = normalizeRef(data.b);
    this.stroke = data.stroke || '#0f172a';
    this.strokeWidth = data.strokeWidth !== undefined ? Number(data.strokeWidth) : DEFAULT_STROKE_WIDTH;
    this.fill = 'none';
    this.waypoints = Array.isArray(data.waypoints)
      ? data.waypoints.map(normalizeWaypoint)
      : [];
    // Автоматическое удаление точек при наложении сегментов
    this.clearWaypointsIfOverlapping();
    // --- Аддитивные поля нумерации и подписи (миграция старых проектов) ---
    this.number = data.number !== undefined && data.number !== null ? String(data.number) : '';
    // Пользовательский префикс номера (например, L1, L2, L3)
    this.numberPrefix = data.numberPrefix !== undefined && data.numberPrefix !== null
      ? String(data.numberPrefix)
      : '';
    this.numberLocked = data.numberLocked === true;
    this.netId = data.netId ? String(data.netId) : null;
    this.commonNodeId = data.commonNodeId ? String(data.commonNodeId) : null;
    const labelOffset = data.labelOffset && typeof data.labelOffset === 'object' ? data.labelOffset : {};
    this.labelOffset = {
      x: Number(labelOffset.x) || 0,
      y: Number(labelOffset.y) || 0,
    };
    this.labelVisible = data.labelVisible !== false;
    this.phase = data.phase !== undefined ? String(data.phase) : '';
    this.section = data.section !== undefined ? String(data.section) : '';
    this.voltage = data.voltage !== undefined ? String(data.voltage) : '';
    this.potential = data.potential !== undefined ? String(data.potential) : '';
    this.note = data.note !== undefined ? String(data.note) : '';
    this.customTags = (data.customTags && typeof data.customTags === 'object')
      ? { ...data.customTags }
      : {};
    this.labelRotation = normalizeDeg(data.labelRotation);
    if (!data.name) this.name = SHAPE_TYPES.wire;
  }

  getEndpoint(ref) {
    if (!ref) return null;
    if (ref.shapeId !== undefined && ref.shapeId !== null) {
      if (!_wireResolver) return null;
      const shape = _wireResolver(ref.shapeId);
      if (!shape || typeof shape.getTerminalPosition !== 'function') return null;
      return shape.getTerminalPosition(ref.pin !== undefined ? ref.pin : ref.terminal);
    }
    if (Number.isFinite(ref.x) && Number.isFinite(ref.y)) {
      return { x: ref.x, y: ref.y };
    }
    return null;
  }

  // Опорные точки маршрута: начало → waypoints → конец
  getAnchorPoints() {
    const a = this.getEndpoint(this.a);
    const b = this.getEndpoint(this.b);
    if (!a || !b) return [];
    const anchors = [{ x: a.x, y: a.y }];
    for (const wp of this.waypoints || []) {
      anchors.push({ x: wp.x, y: wp.y, preferVertical: wp.preferVertical ?? null });
    }
    anchors.push({ x: b.x, y: b.y });
    return anchors;
  }

  // Полная информация о маршруте:
  //   points    — все вершины (включая автоматические углы)
  //   segAnchor — для сегмента i (points[i]→points[i+1]) индекс участка
  //               между опорными точками (0 — от начала к wp1 и т.д.)
  getRouteInfo() {
    const anchors = this.getAnchorPoints();
    if (anchors.length < 2) return { anchors, points: [], segAnchor: [] };
    const points = [];
    const segAnchor = [];
    for (let k = 0; k < anchors.length - 1; k++) {
      const from = anchors[k];
      const to = anchors[k + 1];
      const seg = routeOrthogonalPath(from, to, to.preferVertical ?? null);
      for (let j = 0; j < seg.length; j++) {
        if (points.length && j === 0) continue;
        const last = points[points.length - 1];
        if (last && Math.abs(last.x - seg[j].x) < 0.01 && Math.abs(last.y - seg[j].y) < 0.01) continue;
        points.push({ x: seg[j].x, y: seg[j].y });
        if (points.length > 1) segAnchor.push(k);
      }
    }
    return { anchors, points, segAnchor };
  }

  getPoints() {
    return this.getRouteInfo().points;
  }

  getBounds() {
    const pts = this.getPoints();
    if (!pts.length) return { x: this.x, y: this.y, width: 0, height: 0 };
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
  }

  getSnapPoints() {
    const pts = this.getPoints();
    const result = [];
    if (pts.length) {
      result.push({ x: pts[0].x, y: pts[0].y, type: 'endpoint' });
      result.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, type: 'endpoint' });
    }
    // Явные точки изгиба
    for (let i = 0; i < this.waypoints.length; i++) {
      const wp = this.waypoints[i];
      result.push({ x: wp.x, y: wp.y, type: 'waypoint', waypointIndex: i });
    }
    return result;
  }

  render(ctx, scale, isSelected, isHovered) {
    const pts = this.getPoints();
    if (pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    // Единый стиль выделения: isSelected → SELECT_COLOR, isHovered → HOVER_COLOR
    if (isSelected) {
      ctx.lineWidth = this.strokeWidth;
      ctx.strokeStyle = SELECT_COLOR;
    } else if (isHovered) {
      ctx.lineWidth = this.strokeWidth;
      ctx.strokeStyle = HOVER_COLOR;
    } else {
      ctx.lineWidth = this.strokeWidth;
    }
    ctx.stroke();
  }

  hitTest(px, py, tolerance = 4) {
    const pts = this.getPoints();
    for (let i = 0; i < pts.length - 1; i++) {
      if (distToSegment(px, py, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= this.strokeWidth / 2 + tolerance) {
        return true;
      }
    }
    return false;
  }

  // Ближайший сегмент маршрута к точке
  findSegmentAt(px, py, tolerance = 8) {
    const { points } = this.getRouteInfo();
    let best = null;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const d = distToSegment(px, py, a.x, a.y, b.x, b.y);
      if (d <= tolerance && (!best || d < best.dist)) {
        const abx = b.x - a.x;
        const aby = b.y - a.y;
        const len2 = abx * abx + aby * aby;
        let t = len2 > 0 ? ((px - a.x) * abx + (py - a.y) * aby) / len2 : 0;
        t = Math.max(0, Math.min(1, t));
        best = {
          index: i,
          dist: d,
          t,
          point: { x: a.x + abx * t, y: a.y + aby * t },
        };
      }
    }
    return best;
  }

  // Вставка точки изгиба на сегмент маршрута с сохранением геометрии.
  // Все промежуточные вершины маршрута фиксируются как явные waypoints.
  insertWaypointOnSegment(segIndex, point) {
    const { points } = this.getRouteInfo();
    if (points.length < 2) return false;
    const i = Math.max(0, Math.min(points.length - 2, Math.trunc(segIndex) || 0));
    const p = { x: Number(point.x) || 0, y: Number(point.y) || 0 };

    // Совпадает с существующей вершиной маршрута — не дублируем
    if (Math.abs(points[i].x - p.x) < 0.5 && Math.abs(points[i].y - p.y) < 0.5) return false;
    if (Math.abs(points[i + 1].x - p.x) < 0.5 && Math.abs(points[i + 1].y - p.y) < 0.5) return false;

    const newPoints = [];
    for (let j = 0; j < points.length; j++) {
      newPoints.push({ x: points[j].x, y: points[j].y });
      if (j === i) newPoints.push(p);
    }
    // Внутренние вершины становятся явными точками изгиба
    this.waypoints = newPoints.slice(1, -1).map((pt) => ({ x: pt.x, y: pt.y }));
    return true;
  }

  removeWaypoint(index) {
    if (!Array.isArray(this.waypoints)) return false;
    if (index < 0 || index >= this.waypoints.length) return false;
    this.waypoints.splice(index, 1);
    return true;
  }

  // -------------------------------------------------------------------------
  // Редактирование ортогонального маршрута (стиль Simulink)
  // -------------------------------------------------------------------------

  // Полный список сегментов маршрута
  getSegments() {
    const pts = this.getPoints();
    const segs = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const horizontal = Math.abs(a.y - b.y) < ROUTE_EPS;
      segs.push({
        index: i,
        a: { x: a.x, y: a.y },
        b: { x: b.x, y: b.y },
        orientation: horizontal ? 'h' : 'v',
        fixedCoord: horizontal ? a.y : a.x,
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        length: Math.hypot(b.x - a.x, b.y - a.y),
      });
    }
    return segs;
  }

  // Записать полный маршрут: внутренние вершины становятся спиной (waypoints)
  setRoutePoints(points, layerManager) {
    const norm = normalizeOrthogonalPoints(points);
    if (norm.length < 2) return false;
    this.waypoints = norm.slice(1, -1).map((p) => ({ x: p.x, y: p.y }));
    return true;
  }

  // Сдвиг сегмента перпендикулярно (простое перетаскивание отрезка)
  moveSegment(segIndex, newCoord) {
    const pts = this.getPoints();
    if (pts.length < 2) return false;
    const next = shiftRouteSegment(pts, segIndex, newCoord);
    return this.setRoutePoints(next);
  }

  // Перемещение угла (вершины) — двигает два примыкающих сегмента
  moveVertex(vertexIndex, target) {
    const pts = this.getPoints();
    const n = pts.length;
    const vi = Math.trunc(vertexIndex);
    if (vi <= 0 || vi >= n - 1 || !target) return false;
    const A = pts[vi - 1];
    const B = pts[vi];
    const C = pts[vi + 1];
    const prevH = Math.abs(A.y - B.y) < ROUTE_EPS;
    const nextH = Math.abs(B.y - C.y) < ROUTE_EPS;
    if (prevH === nextH) return false;

    const startFixed = vi - 1 === 0;
    const endFixed = vi + 1 === n - 1;
    const out = [];
    for (let i = 0; i < vi - 1; i++) out.push(pts[i]);

    let newA;
    let newC;
    if (prevH) {
      newA = { x: A.x, y: target.y };
      newC = { x: target.x, y: C.y };
    } else {
      newA = { x: target.x, y: A.y };
      newC = { x: C.x, y: target.y };
    }
    const newB = { x: target.x, y: target.y };

    if (startFixed) {
      out.push(A);
      out.push(newA);
    } else {
      out.push(newA);
    }
    out.push(newB);
    if (endFixed) {
      out.push(newC);
      out.push(C);
    } else {
      out.push(newC);
    }
    for (let i = vi + 2; i < n; i++) out.push(pts[i]);
    return this.setRoutePoints(out);
  }

  // Приведение маршрута к ортогональному виду (миграция/нормализация)
  normalizeOrthogonal() {
    const pts = this.getPoints();
    if (pts.length < 2) return false;
    const norm = normalizeOrthogonalPoints(pts);
    this.waypoints = norm.slice(1, -1).map((p) => ({ x: p.x, y: p.y }));
    return true;
  }

  // Перестройка маршрута между концами внешним роутером
  rerouteEnds(routeFn, obstacles = []) {
    if (typeof routeFn !== 'function') return false;
    const a = this.getEndpoint(this.a);
    const b = this.getEndpoint(this.b);
    if (!a || !b) return false;
    const pts = routeFn(a, b, obstacles);
    if (!pts || pts.length < 2) return false;
    return this.setRoutePoints(pts);
  }

  /**
   * После перепрокладки — найти узлы (пересечения с другими проводами)
   * и добавить waypoints в эти точки, чтобы провод "прилип" к узлам.
   * @param {Array} allNodes — массив узлов из computeAllNodes
   * @param {number} tolerance — допуск совпадения
   */
  ensureWaypointsForNodes(allNodes, tolerance = 3) {
    const pts = this.getPoints();
    if (pts.length < 2 || !allNodes || !allNodes.length) return false;

    let changed = false;
    const existingWps = this.waypoints || [];

    for (const node of allNodes) {
      // Пропускаем узлы, к которым этот провод не подключён
      if (!node.wireIds || !node.wireIds.includes(this.id)) continue;

      // Проверяем, есть ли уже waypoint рядом с узлом
      let nearWp = false;
      for (const wp of existingWps) {
        if (Math.hypot(wp.x - node.x, wp.y - node.y) <= tolerance) {
          nearWp = true;
          break;
        }
      }
      if (nearWp) continue;

      // Проверяем, проходит ли провод через узел (сегмент пересекает точку)
      let passesThrough = false;
      for (let i = 0; i < pts.length - 1; i++) {
        const d = distToSegment(node.x, node.y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
        if (d <= tolerance) {
          passesThrough = true;
          break;
        }
      }
      if (passesThrough) continue;

      // Узел найден, провод проходит рядом но не через — добавляем waypoint
      // Находим ближайший сегмент и вставляем точку
      let bestSeg = -1;
      let bestDist = Infinity;
      let bestInsertPt = null;
      for (let i = 0; i < pts.length - 1; i++) {
        const d = distToSegment(node.x, node.y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
        if (d < bestDist) {
          bestDist = d;
          bestSeg = i;
          // Проекция точки на сегмент
          const ax = pts[i].x, ay = pts[i].y;
          const bx = pts[i + 1].x, by = pts[i + 1].y;
          const dx = bx - ax, dy = by - ay;
          const len2 = dx * dx + dy * dy;
          let t = len2 > 0 ? ((node.x - ax) * dx + (node.y - ay) * dy) / len2 : 0;
          t = Math.max(0, Math.min(1, t));
          bestInsertPt = { x: ax + t * dx, y: ay + t * dy };
        }
      }

      if (bestSeg >= 0 && bestInsertPt) {
        const newWps = [...existingWps];
        newWps.splice(bestSeg, 0, { x: bestInsertPt.x, y: bestInsertPt.y });
        this.waypoints = newWps;
        changed = true;
      }
    }
    return changed;
  }

  // Разбиение маршрута узлом (junction) на сегменте segIndex в точке point.
  // Возвращает наборы waypoints для двух новых проводов с сохранением геометрии.
  splitRouteAtSegment(segIndex, point) {
    const { points } = this.getRouteInfo();
    if (points.length < 2) return null;
    const i = Math.max(0, Math.min(points.length - 2, Math.trunc(segIndex) || 0));
    const j = { x: Number(point.x) || 0, y: Number(point.y) || 0 };
    const leftRoute = [...points.slice(0, i + 1), j];
    const rightRoute = [j, ...points.slice(i + 1)];
    return {
      point: j,
      leftWaypoints: leftRoute.slice(1, -1).map((p) => ({ x: p.x, y: p.y })),
      rightWaypoints: rightRoute.slice(1, -1).map((p) => ({ x: p.x, y: p.y })),
    };
  }

  // Проверка на наличие коллинеарных (избыточных) точек сгиба
  // Т.е. когда waypoint лежит на прямой между соседними сегментами — провод идёт прямо,
  // а не поворачивает, и точка сгиба не нужна.
  hasRedundantWaypoints() {
    const segs = this.getSegments();
    if (segs.length < 2) return false;
    for (let i = 0; i < segs.length - 1; i++) {
      const si = segs[i];
      const sj = segs[i + 1];
      // Оба сегмента одной ориентации — коллинеарны (прямая линия)
      if (si.orientation === sj.orientation) {
        return true;
      }
    }
    return false;
  }

  // Проверка наложения сегментов друг на друга (overlap)
  hasSelfOverlap() {
    const segs = this.getSegments();
    if (segs.length < 4) return false;
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 2; j < segs.length; j++) {
        if (j === i + 1) continue;
        const si = segs[i];
        const sj = segs[j];
        if (si.orientation === 'h' && sj.orientation === 'h' &&
            Math.abs(si.fixedCoord - sj.fixedCoord) < ROUTE_EPS) {
          const loI = Math.min(si.a.x, si.b.x);
          const hiI = Math.max(si.a.x, si.b.x);
          const loJ = Math.min(sj.a.x, sj.b.x);
          const hiJ = Math.max(sj.a.x, sj.b.x);
          if (loI <= hiJ && loJ <= hiI) return true;
        }
        if (si.orientation === 'v' && sj.orientation === 'v' &&
            Math.abs(si.fixedCoord - sj.fixedCoord) < ROUTE_EPS) {
          const loI = Math.min(si.a.y, si.b.y);
          const hiI = Math.max(si.a.y, si.b.y);
          const loJ = Math.min(sj.a.y, sj.b.y);
          const hiJ = Math.max(sj.a.y, sj.b.y);
          if (loI <= hiJ && loJ <= hiI) return true;
        }
      }
    }
    return false;
  }

  // Проверка самопересечения: не смежные ортогональные сегменты пересекаются
  // (H×V пересечение в строго внутренней точке обоих сегментов)
  hasSelfIntersection() {
    const segs = this.getSegments();
    if (segs.length < 4) return false;
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 2; j < segs.length; j++) {
        // Соседние сегменты пересекаются только в общей вершине — это нормально
        if (j === i + 1) continue;
        if (this._segmentsCross(segs[i], segs[j])) return true;
      }
    }
    return false;
  }

  // Два ортогональных сегмента пересекаются в строго внутренней точке
  _segmentsCross(si, sj) {
    if (si.orientation === sj.orientation) return false;
    const hSeg = si.orientation === 'h' ? si : sj;
    const vSeg = si.orientation === 'v' ? si : sj;
    if (hSeg.orientation !== 'h' || vSeg.orientation !== 'v') return false;

    const hx0 = Math.min(hSeg.a.x, hSeg.b.x);
    const hx1 = Math.max(hSeg.a.x, hSeg.b.x);
    const hy = hSeg.fixedCoord;
    const vy0 = Math.min(vSeg.a.y, vSeg.b.y);
    const vy1 = Math.max(vSeg.a.y, vSeg.b.y);
    const vx = vSeg.fixedCoord;

    // Строго внутреннее пересечение (не на концах)
    const eps = 0.1;
    return vx > hx0 + eps && vx < hx1 - eps && hy > vy0 + eps && hy < vy1 - eps;
  }

  // Попадание точки на отрезок
  _pointOnSegment(px, py, ax, ay, bx, by, tolerance = 3) {
    const d = distToSegment(px, py, ax, ay, bx, by);
    if (d > tolerance) return false;
    const minX = Math.min(ax, bx) - tolerance;
    const maxX = Math.max(ax, bx) + tolerance;
    const minY = Math.min(ay, by) - tolerance;
    const maxY = Math.max(ay, by) + tolerance;
    return px >= minX && px <= maxX && py >= minY && py <= maxY;
  }

  // Проверка: лежит ли какая-либо точка сгиба на сегменте своего же провода
  hasWaypointOnOwnSegments(tolerance = 3) {
    if (!this.waypoints || !this.waypoints.length) return false;
    const segs = this.getSegments();
    if (segs.length === 0) return false;
    for (const wp of this.waypoints) {
      for (const seg of segs) {
        // Пропускаем сегменты, у которых waypoint — одна из конечных точек
        if ((Math.abs(wp.x - seg.a.x) < ROUTE_EPS && Math.abs(wp.y - seg.a.y) < ROUTE_EPS) ||
            (Math.abs(wp.x - seg.b.x) < ROUTE_EPS && Math.abs(wp.y - seg.b.y) < ROUTE_EPS)) {
          continue;
        }
        if (this._pointOnSegment(wp.x, wp.y, seg.a.x, seg.a.y, seg.b.x, seg.b.y, tolerance)) {
          return true;
        }
      }
    }
    return false;
  }

  // Проверка: лежит ли какая-либо точка сгиба на сегменте другого провода
  hasWaypointOnOtherWires(layerManager, tolerance = 3) {
    if (!this.waypoints || !this.waypoints.length || !layerManager) return false;
    const shapes = layerManager.getInteractiveShapes();
    for (const s of shapes) {
      if (!s || s.type !== 'wire' || s.id === this.id) continue;
      const pts = typeof s.getPoints === 'function' ? s.getPoints() : [];
      for (const wp of this.waypoints) {
        for (let i = 0; i < pts.length - 1; i++) {
          if (this._pointOnSegment(wp.x, wp.y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, tolerance)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  // Проверка коллинеарного наложения сегментов на сегменты чужих проводов.
  // (Горизонталь на горизонталь на одной Y-координате, вертикаль на вертикаль
  // на одном X — диапазоны перекрываются.)
  hasSegmentOverlapWithOtherWires(layerManager) {
    if (!layerManager) return false;
    const mySegs = this.getSegments();
    if (!mySegs.length) return false;
    const shapes = layerManager.getInteractiveShapes();
    for (const s of shapes) {
      if (!s || s.type !== 'wire' || s.id === this.id) continue;
      const otherPts = typeof s.getPoints === 'function' ? s.getPoints() : [];
      for (let i = 0; i < otherPts.length - 1; i++) {
        const oa = otherPts[i];
        const ob = otherPts[i + 1];
        const oHoriz = Math.abs(oa.y - ob.y) < ROUTE_EPS;
        for (const ms of mySegs) {
          if (oHoriz && ms.orientation === 'h' &&
              Math.abs(ms.fixedCoord - oa.y) < ROUTE_EPS) {
            const oLo = Math.min(oa.x, ob.x);
            const oHi = Math.max(oa.x, ob.x);
            const mLo = Math.min(ms.a.x, ms.b.x);
            const mHi = Math.max(ms.a.x, ms.b.x);
            if (mLo <= oHi && oLo <= mHi) return true;
          }
          if (!oHoriz && ms.orientation === 'v' &&
              Math.abs(ms.fixedCoord - oa.x) < ROUTE_EPS) {
            const oLo = Math.min(oa.y, ob.y);
            const oHi = Math.max(oa.y, ob.y);
            const mLo = Math.min(ms.a.y, ms.b.y);
            const mHi = Math.max(ms.a.y, ms.b.y);
            if (mLo <= oHi && oLo <= mHi) return true;
          }
        }
      }
    }
    return false;
  }

  // Проверка пересечения сегмента провода с bounding box компонентов
  segmentIntersectsComponents(segA, segB, layerManager, excludeIds = new Set()) {
    if (!layerManager) return false;
    const shapes = layerManager.getInteractiveShapes();
    for (const comp of shapes) {
      if (!comp || comp.type !== 'component' || excludeIds.has(comp.id)) continue;
      if (comp.componentType === 'junction') continue;
      const bbox = comp.getAABB ? comp.getAABB() : comp.getBounds();
      if (!bbox || bbox.width <= 0 || bbox.height <= 0) continue;
      const rect = { x0: bbox.x, y0: bbox.y, x1: bbox.x + bbox.width, y1: bbox.y + bbox.height };
      if (this._segmentIntersectsRect(segA, segB, rect)) return true;
    }
    return false;
  }

  // Пересечение отрезка (a->b) с прямоугольником (x0,y0,x1,y1)
  _segmentIntersectsRect(a, b, rect) {
    const segX0 = Math.min(a.x, b.x);
    const segX1 = Math.max(a.x, b.x);
    const segY0 = Math.min(a.y, b.y);
    const segY1 = Math.max(a.y, b.y);
    if (segX1 < rect.x0 || segX0 > rect.x1 || segY1 < rect.y0 || segY0 > rect.y1) return false;
    if (Math.abs(a.y - b.y) < ROUTE_EPS) {
      if (a.y > rect.y0 && a.y < rect.y1) {
        if (!((segX0 <= rect.x0 && segX1 >= rect.x0) || (segX0 <= rect.x1 && segX1 >= rect.x1) || (rect.x0 <= segX0 && rect.x1 >= segX1))) {
          return false;
        }
        return true;
      }
    }
    if (Math.abs(a.x - b.x) < ROUTE_EPS) {
      if (a.x > rect.x0 && a.x < rect.x1) {
        if (!((segY0 <= rect.y0 && segY1 >= rect.y0) || (segY0 <= rect.y1 && segY1 >= rect.y1) || (rect.y0 <= segY0 && rect.y1 >= segY1))) {
          return false;
        }
        return true;
      }
    }
    return false;
  }

  // Удаление всех точек сгиба при обнаружении реальных пересечений:
  // самопересечение (H×V), waypoint на своём/чужом проводе,
  // наложение сегментов на чужой провод, сегмент пересекает компонент.
  // Коллинеарные и накладывающиеся сегменты своего провода НЕ триггерят очистку —
  // пользователь может править геометрию вручную.
  clearWaypointsIfOverlapping(layerManager) {
    if (this.waypoints && this.waypoints.length > 0) {
      if (this.hasSelfIntersection() ||
          this.hasWaypointOnOwnSegments()) {
        this.waypoints = [];
        return true;
      }
      if (layerManager) {
        // Точки сгиба не должны лежать на чужих проводах
        if (this.hasWaypointOnOtherWires(layerManager)) {
          this.waypoints = [];
          return true;
        }
        // Сегменты не должны накладываться на чужие провода
        if (this.hasSegmentOverlapWithOtherWires(layerManager)) {
          this.waypoints = [];
          return true;
        }
      }
      // Пересечение сегментов с компонентами
      if (layerManager) {
        const segs = this.getSegments();
        const excludeIds = new Set([this.id]);
        for (const seg of segs) {
          if (this.segmentIntersectsComponents(seg.a, seg.b, layerManager, excludeIds)) {
            this.waypoints = [];
            return true;
          }
        }
      }
    }
    return false;
  }

  // Проверка попадания в точку изгиба
  hitWaypoint(px, py, tolerance = 8) {
    if (!this.waypoints || this.waypoints.length === 0) return -1;
    for (let i = 0; i < this.waypoints.length; i++) {
      const wp = this.waypoints[i];
      if (Math.hypot(wp.x - px, wp.y - py) <= tolerance) {
        return i;
      }
    }
    return -1;
  }

  move(dx, dy) {
    // Свободные концы (не привязанные к терминалам) перемещаются
    if (this.a && this.a.x !== undefined) {
      this.a.x += dx;
      this.a.y += dy;
    }
    if (this.b && this.b.x !== undefined) {
      this.b.x += dx;
      this.b.y += dy;
    }
    // Точки изгиба следуют за проводом
    for (const wp of this.waypoints || []) {
      wp.x += dx;
      wp.y += dy;
    }
  }

  scaleGeometry() { }

  loadFromJSON(data) {
    super.loadFromJSON(data);
    this.a = normalizeRef(data.a);
    this.b = normalizeRef(data.b);
    if (data.waypoints !== undefined) {
      this.waypoints = Array.isArray(data.waypoints)
        ? data.waypoints.map(normalizeWaypoint)
        : [];
      // Автоматическое удаление точек при наложении сегментов
      this.clearWaypointsIfOverlapping();
    }
    this.number = data.number !== undefined && data.number !== null ? String(data.number) : '';
    this.numberPrefix = data.numberPrefix !== undefined && data.numberPrefix !== null
      ? String(data.numberPrefix)
      : '';
    this.numberLocked = data.numberLocked === true;
    this.netId = data.netId ? String(data.netId) : null;
    this.commonNodeId = data.commonNodeId ? String(data.commonNodeId) : null;
    const labelOffset = data.labelOffset && typeof data.labelOffset === 'object' ? data.labelOffset : {};
    this.labelOffset = {
      x: Number(labelOffset.x) || 0,
      y: Number(labelOffset.y) || 0,
    };
    this.labelVisible = data.labelVisible !== false;
    this.phase = data.phase !== undefined ? String(data.phase) : '';
    this.section = data.section !== undefined ? String(data.section) : '';
    this.voltage = data.voltage !== undefined ? String(data.voltage) : '';
    this.potential = data.potential !== undefined ? String(data.potential) : '';
    this.note = data.note !== undefined ? String(data.note) : '';
    this.customTags = (data.customTags && typeof data.customTags === 'object')
      ? { ...data.customTags }
      : {};
    if (data.labelRotation !== undefined) this.labelRotation = normalizeDeg(data.labelRotation);
  }

  // Проверка: свободен ли конец (не подключён к терминалу)
  isFreeEnd(ref) {
    if (!ref) return true;
    return !(ref.shapeId !== undefined && ref.shapeId !== null);
  }

  // Мировые позиции свободных концов: [{ label: 'a'|'b', x, y, ref }]
  getFreeEndPositions() {
    const result = [];
    for (const label of ['a', 'b']) {
      const ref = this[label];
      if (!ref || !this.isFreeEnd(ref)) continue;
      const pos = this.getEndpoint(ref);
      if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
        result.push({ label, x: pos.x, y: pos.y, ref });
      }
    }
    return result;
  }

  toJSON() {
    return {
      ...super.toJSON(),
      a: this.a,
      b: this.b,
      waypoints: this.waypoints.map((wp) => {
        const out = { x: wp.x, y: wp.y };
        if (wp.preferVertical === true || wp.preferVertical === false) out.preferVertical = wp.preferVertical;
        return out;
      }),
      number: this.number,
      numberPrefix: this.numberPrefix,
      numberLocked: this.numberLocked,
      netId: this.netId,
      commonNodeId: this.commonNodeId,
      labelOffset: { x: this.labelOffset.x, y: this.labelOffset.y },
      labelVisible: this.labelVisible,
      labelRotation: this.labelRotation,
      phase: this.phase,
      section: this.section,
      voltage: this.voltage,
      potential: this.potential,
      note: this.note,
      customTags: { ...this.customTags },
    };
  }
}

// ---------------------------------------------------------------------------
// Фабрика
// ---------------------------------------------------------------------------

export function createShapeFromJSON(data) {
  if (!data || !data.type) return null;
  switch (data.type) {
    case 'line':
      return new LineShape(data);
    case 'rectangle':
      return new RectangleShape(data);
    case 'circle':
      return new CircleShape(data);
    case 'ellipse':
      return new EllipseShape(data);
    case 'text':
      return new TextShape(data);
    case 'polyline':
      return new PolylineShape(data);
    case 'freehand':
      return new FreehandShape(data);
    case 'component':
      return new ComponentShape(data);
    case 'wire':
      return new WireShape(data);
    default:
      // Старый формат 111.html: type = идентификатор компонента библиотеки
      if (getDefinition(data.type)) {
        return new ComponentShape({ ...data, componentType: data.type });
      }
      return null;
  }
}

// ---------------------------------------------------------------------------
// Ручки выделения
// ---------------------------------------------------------------------------

// Линия (аналог КОМПАС-3D): только 3 ручки — два конца и середина.
// Концы меняют длину/направление, середина перемещает линию целиком.
function getLineHandles(shape) {
  const c = shape.getCenter();
  const defs = [
    ['p1', shape.x1, shape.y1],
    ['p2', shape.x2, shape.y2],
    ['mid', (shape.x1 + shape.x2) / 2, (shape.y1 + shape.y2) / 2],
  ];
  return defs.map(([name, x, y]) => {
    const p = rotatePoint(x, y, c.x, c.y, shape.rotation);
    return { name, x: p.x, y: p.y };
  });
}

export function getShapeHandles(shape, scale = 1) {
  if (shape && shape.type === 'line') return getLineHandles(shape);
  const b = shape.getBounds();
  const c = shape.getCenter();
  const rotOffset = 24 / (scale || 1);
  const defs = {
    nw: [b.x, b.y],
    n: [b.x + b.width / 2, b.y],
    ne: [b.x + b.width, b.y],
    e: [b.x + b.width, b.y + b.height / 2],
    se: [b.x + b.width, b.y + b.height],
    s: [b.x + b.width / 2, b.y + b.height],
    sw: [b.x, b.y + b.height],
    w: [b.x, b.y + b.height / 2],
    rot: [b.x + b.width / 2, b.y - rotOffset],
  };
  return Object.entries(defs).map(([name, [x, y]]) => {
    const p = rotatePoint(x, y, c.x, c.y, shape.rotation);
    return { name, x: p.x, y: p.y };
  });
}

export function getHandlesForShape(shape, scale = 1) {
  if (!shape || shape.type === 'wire') return [];
  const handles = getShapeHandles(shape, scale);
  if (shape.type === 'component') return handles.filter((h) => h.name === 'rot');
  return handles;
}

// Единые акцентные цвета: выделение и наведение (элементы и их метки)
export const SELECT_COLOR = '#2196f3';
export const HOVER_COLOR = '#4fc3f7';

// Единая толщина линии для всех элементов (провода и компоненты)
export const DEFAULT_STROKE_WIDTH = 2;

// Единый размер ручки маркировки (экранных пикселей) и отступ от текста
export const MARKING_HANDLE_SIZE = 8;
export const MARKING_HANDLE_GAP = 2;

// y-координата центра ручки под текстом заданной высоты
export function markingHandleY(textBottomY, scale = 1) {
  const size = MARKING_HANDLE_SIZE / (scale || 1);
  return textBottomY + size / 2 + MARKING_HANDLE_GAP / (scale || 1);
}

// Прямоугольный хитбокс [x0,y0,x1,y1] вокруг мира.точки с учётом масштаба
function worldBox(cx, cy, halfW, halfH, s) {
  return { x0: cx - halfW / s, y0: cy - halfH / s, x1: cx + halfW / s, y1: cy + halfH / s };
}

/** Точечное попадание в прямоугольник (мировые координаты). */
export function pointInWorldBox(box, wx, wy) {
  return !!box && wx >= box.x0 && wx <= box.x1 && wy >= box.y0 && wy <= box.y1;
}

export function getPrefixHandle(shape, scale = 1) {
  if (!shape || shape.type !== 'component') return null;
  const pos = shape.getPrefixPosition();
  const s = scale || 1;
  // Текст префикса рисуется шрифтом 12px с baseline 'top' → занимает pos.y..pos.y+12
  const handleY = markingHandleY(pos.y + 12, s);
  const size = MARKING_HANDLE_SIZE / s;
  const bco = typeof shape.getBco === 'function' ? shape.getBco() : shape.label || '';
  const textHalfW = Math.max(14, (String(bco).length * 12 * 0.62) / 2);
  // Хитбокс охватывает только реальные видимые области: строку текста и квадрат ручки
  const textHit = worldBox(pos.x, pos.y + 6, textHalfW, 7, s);
  const handleHit = worldBox(pos.x, handleY, size / 2 + 3, size / 2 + 3, s);
  return {
    name: 'prefix',
    x: pos.x,
    y: pos.y,
    // Центр видимой ручки — под текстом
    handleX: pos.x,
    handleY,
    hitBoxes: [textHit, handleHit],
  };
}

export function getPinLabelHandles(shape, scale = 1) {
  if (!shape || shape.type !== 'component' || typeof shape.getPinLabelHandles !== 'function') {
    return [];
  }
  const s = scale || 1;
  const size = MARKING_HANDLE_SIZE / s;
  return shape.getPinLabelHandles().map((handle) => {
    // Подпись вывода рисуется шрифтом 9px с baseline 'bottom' → низ текста на handle.y
    const handleY = markingHandleY(handle.y, s);
    return {
      ...handle,
      handleX: handle.x,
      handleY,
      // Строка номера вывода (высота ~9px над точкой якоря) + квадрат ручки под ней
      textHit: worldBox(handle.x, handle.y - 4.5, 8, 5, s),
      handleHit: worldBox(handle.x, handleY, size / 2 + 3, size / 2 + 3, s),
    };
  });
}

// ---------------------------------------------------------------------------
// Утилиты для поворота маркировки
// ---------------------------------------------------------------------------

/** Нормализация угла в диапазон [0, 360). */
export function normalizeDeg(v) {
  const d = Number(v) % 360;
  return Number.isFinite(d) ? (d + 360) % 360 : 0;
}

/** AABB повёрнутого прямоугольника: центр (cx,cy), размеры w×h, угол deg. */
export function rotatedTextHitBox(cx, cy, w, h, deg) {
  if (!deg) return { x: cx - w / 2, y: cy - h / 2, width: w, height: h };
  const rad = ((deg || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = w / 2;
  const hh = h / 2;
  const corners = [
    [-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh],
  ].map(([dx, dy]) => ({
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  }));
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}
