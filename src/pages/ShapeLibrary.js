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

// Ортогональная трассировка провода — CAD-style
// Автоматический выбор оптимального изгиба: горизонтальное или вертикальное первое направление.
// Выбор основан на минимальной длине провода — как в KiCad / Eagle / Altium.
export function routeWirePoints(a, b) {
  if (!a || !b) return [];
  const dx = b.x - a.x;
  const dy = b.y - a.y;

  // Одна вертикаль или горизонталь — прямая линия
  if (Math.abs(dx) < 0.5) return [a, b];
  if (Math.abs(dy) < 0.5) return [a, b];

  // Вариант 1: сначала горизонталь, потом вертикаль
  // a → (b.x, a.y) → b
  const lenH = Math.abs(dx) + Math.abs(dy);

  // Вариант 2: сначала вертикаль, потом горизонталь
  // a → (a.x, b.y) → b
  // Длина идентична (Манхэттенское расстояние), поэтому приоритет:
  // Если Δx > Δy → сначала горизонталь (длинный сегмент горизонтально)
  // Если Δy > Δx → сначала вертикаль (длинный сегмент вертикально)
  // Это даёт более «естественные» маршруты и меньше пересекает другие провода

  if (Math.abs(dx) >= Math.abs(dy)) {
    return [a, { x: b.x, y: a.y }, b];
  }
  return [a, { x: a.x, y: b.y }, b];
}

// Ортогональная трассировка с явными точками изгиба
// Строит маршрут: a → wp1 → wp2 → ... → wpN → b
// Каждая точка изгиба привязывается к сетке и формирует L-образный поворот
export function routeWirePointsWithWaypoints(a, b, waypoints) {
  if (!a || !b) return [];
  if (!waypoints || waypoints.length === 0) return routeWirePoints(a, b);

  const result = [a];
  // Промежуточные точки изгиба
  for (const wp of waypoints) {
    result.push({ x: wp.x, y: wp.y });
  }
  // Конечная точка
  result.push(b);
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
    this.strokeWidth = data.strokeWidth !== undefined ? Number(data.strokeWidth) : 2;
    this.fill = data.fill || 'none';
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

  toLocal(px, py) {
    const c = this.getCenter();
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
    ctx.strokeStyle = isSelected ? '#2196f3' : isHovered ? '#4fc3f7' : (strokeOverride || this.stroke);
    this.render(ctx, scale, isSelected, isHovered, strokeOverride);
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

  scaleGeometry(sx, sy, ox, oy) {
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
    ctx.fillStyle = isSelected ? '#2196f3' : isHovered ? '#4fc3f7' : (strokeOverride || this.stroke);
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

  scaleGeometry(sx, sy, ox, oy) {
    this.x = ox + (this.x - ox) * sx;
    this.y = oy + (this.y - oy) * sy;
    this.fontSize *= sy;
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
    this.prefixOffsetX = Number(data.prefixOffsetX) || 0;
    this.prefixOffsetY = Number(data.prefixOffsetY) || 0;
    this.closed = data.closed === true;
    this.fill = 'none';
    this.strokeWidth = data.strokeWidth !== undefined ? Number(data.strokeWidth) : 2;
    this.stroke = data.stroke || '#0f172a';
    const def = getDefinition(this.componentType);
    if (!data.name) this.name = def ? def.name : SHAPE_TYPES.component;
  }

  getDef() {
    return getDefinition(this.componentType);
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
    const def = this.getDef();
    if (!def) return [];
    return def.terminals.map((_, index) => this.getTerminalPosition(index));
  }

  getTerminalPosition(index) {
    const def = this.getDef();
    return getTerminalWorldPosition(def, this.x, this.y, this.rotation, index);
  }

  getSnapPoints() {
    const pts = this.getTerminals().map((p) => ({ x: p.x, y: p.y, type: 'terminal' }));
    pts.push({ x: this.x, y: this.y, type: 'center' });
    return pts;
  }

  // Переопределяем draw напрямую: компонент вращается вокруг точки установки,
  // поэтому базовая логика Shape.draw (поворот вокруг центра bounds) не подходит.
  draw(ctx, scale, isSelected, isHovered, strokeOverride) {
    const def = this.getDef();
    if (!def || !this.visible) return;
    const baseColor = strokeOverride || this.stroke;
    const color = isSelected ? '#2196f3' : isHovered ? '#4fc3f7' : baseColor;
    const labelColor = isSelected ? '#2196f3' : (strokeOverride ? '#93c5fd' : '#1d4ed8');
    const valueColor = isSelected ? '#2196f3' : (strokeOverride ? '#cbd5e1' : '#64748b');

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate((this.rotation * Math.PI) / 180);
    drawComponentElements(ctx, getElements(this.componentType, this.closed), {
      stroke: color,
      strokeWidth: this.strokeWidth,
    });

    // Терминалы рисуем В ПОВЁРНУТОЙ системе координат (иначе они «отстают»)
    const active = isSelected || isHovered;
    const r = (active ? 5 : 4) / (scale || 1);
    ctx.globalAlpha = active ? 1 : 0.5;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 1.4 / (scale || 1);
    for (const t of def.terminals) {
      ctx.beginPath();
      ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Подписи рисуем без поворота
    ctx.rotate((-this.rotation * Math.PI) / 180);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = labelColor;
    const baseY = def.labelY;
    const ox = this.prefixOffsetX || 0;
    const oy = this.prefixOffsetY || 0;
    if (this.label) {
      ctx.font = '600 12px sans-serif';
      ctx.fillText(this.label, ox, baseY + oy);
    }
    if (this.value) {
      ctx.font = '11px sans-serif';
      ctx.fillStyle = valueColor;
      ctx.fillText(this.value, ox, baseY + oy + 13);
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
    if (data.prefixOffsetX !== undefined) this.prefixOffsetX = Number(data.prefixOffsetX);
    if (data.prefixOffsetY !== undefined) this.prefixOffsetY = Number(data.prefixOffsetY);
    if (data.closed !== undefined) this.closed = !!data.closed;
  }

  toJSON() {
    return {
      ...super.toJSON(),
      componentType: this.componentType,
      label: this.label,
      value: this.value,
      prefixOffsetX: this.prefixOffsetX,
      prefixOffsetY: this.prefixOffsetY,
      closed: this.closed,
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
    return {
      shapeId,
      terminal: ref.terminal !== undefined ? ref.terminal : ref.t,
    };
  }
  if (Number.isFinite(ref.x) && Number.isFinite(ref.y)) {
    return { x: Number(ref.x), y: Number(ref.y) };
  }
  return null;
}

export class WireShape extends Shape {
  constructor(data = {}) {
    super({ ...data, type: 'wire' });
    this.a = normalizeRef(data.a);
    this.b = normalizeRef(data.b);
    this.stroke = data.stroke || '#0f172a';
    this.strokeWidth = data.strokeWidth !== undefined ? Number(data.strokeWidth) : 2.5;
    this.fill = 'none';
    this.waypoints = Array.isArray(data.waypoints)
      ? data.waypoints.map((wp) => ({ x: Number(wp.x) || 0, y: Number(wp.y) || 0 }))
      : [];
    if (!data.name) this.name = SHAPE_TYPES.wire;
  }

  getEndpoint(ref) {
    if (!ref) return null;
    if (ref.shapeId !== undefined && ref.shapeId !== null) {
      if (!_wireResolver) return null;
      const shape = _wireResolver(ref.shapeId);
      if (!shape || typeof shape.getTerminalPosition !== 'function') return null;
      return shape.getTerminalPosition(ref.terminal);
    }
    if (Number.isFinite(ref.x) && Number.isFinite(ref.y)) {
      return { x: ref.x, y: ref.y };
    }
    return null;
  }

  getPoints() {
    const a = this.getEndpoint(this.a);
    const b = this.getEndpoint(this.b);
    if (!a || !b) return [];
    // Если есть waypoints — используем их для ортогональной трассировки
    if (this.waypoints && this.waypoints.length > 0) {
      return routeWirePointsWithWaypoints(a, b, this.waypoints);
    }
    // Иначе — автоматический L-образный маршрут
    return routeWirePoints(a, b);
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
    // Точки изгиба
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
    // Подсветка при наведении — чуть толще и ярче
    if (isHovered && !isSelected) {
      ctx.lineWidth = (this.strokeWidth + 2) / (scale || 1);
      ctx.strokeStyle = '#2196f3';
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
  }

  scaleGeometry() { }

  loadFromJSON(data) {
    super.loadFromJSON(data);
    this.a = normalizeRef(data.a);
    this.b = normalizeRef(data.b);
    if (data.waypoints !== undefined) {
      this.waypoints = Array.isArray(data.waypoints)
        ? data.waypoints.map((wp) => ({ x: Number(wp.x) || 0, y: Number(wp.y) || 0 }))
        : [];
    }
  }

  toJSON() {
    return {
      ...super.toJSON(),
      a: this.a,
      b: this.b,
      waypoints: this.waypoints.map((wp) => ({ x: wp.x, y: wp.y })),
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

export function getShapeHandles(shape, scale = 1) {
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

export function getPrefixHandle(shape, scale = 1) {
  if (!shape || shape.type !== 'component') return null;
  const pos = shape.getPrefixPosition();
  const size = 10 / (scale || 1);
  return {
    name: 'prefix',
    x: pos.x,
    y: pos.y,
    hitRadius: size * 2,
  };
}
