// ============================================================================
// SymbolDocument.js — модель документа УГО (условного графического обозначения)
//  • нормализация старых символов (terminals → pins с именами 1, 2, 3, ...)
//  • сериализация в формат ComponentLibrary.js
//  • геометрия примитивов, границы, поворот
//  • снимки для undo/redo и валидация
// ============================================================================

let _uidSeq = 1;

export function makeSymbolId(prefix = 'e') {
  return `${prefix}_${Date.now().toString(36)}_${(_uidSeq++).toString(36)}`;
}

export function toFiniteNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function normalizeVB(vb) {
  if (!vb) return { x: -40, y: -40, w: 80, h: 80 };
  if (typeof vb === 'string') {
    const parts = vb.split(/\s+/).map(Number);
    return {
      x: toFiniteNumber(parts[0], 0),
      y: toFiniteNumber(parts[1], 0),
      w: Math.max(1, toFiniteNumber(parts[2], 80)),
      h: Math.max(1, toFiniteNumber(parts[3], 80)),
    };
  }
  return {
    x: toFiniteNumber(vb.x, 0),
    y: toFiniteNumber(vb.y, 0),
    w: Math.max(1, toFiniteNumber(vb.w, 80)),
    h: Math.max(1, toFiniteNumber(vb.h, 80)),
  };
}

// ---------------------------------------------------------------------------
// Геометрия
// ---------------------------------------------------------------------------

export function rotatePoint(px, py, cx, cy, deg) {
  const rad = ((toFiniteNumber(deg, 0)) * Math.PI) / 180;
  if (!rad) return { x: px, y: py };
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - cx;
  const dy = py - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}

function boundsOfPoints(points) {
  if (!Array.isArray(points) || !points.length) return { x: 0, y: 0, w: 0, h: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (!p) continue;
    minX = Math.min(minX, toFiniteNumber(p.x));
    minY = Math.min(minY, toFiniteNumber(p.y));
    maxX = Math.max(maxX, toFiniteNumber(p.x));
    maxY = Math.max(maxY, toFiniteNumber(p.y));
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: minX, y: minY, w: Math.max(0, maxX - minX), h: Math.max(0, maxY - minY) };
}

function normalizeRect(x, y, w, h) {
  let nx = x;
  let ny = y;
  let nw = w;
  let nh = h;
  if (nw < 0) {
    nx += nw;
    nw = -nw;
  }
  if (nh < 0) {
    ny += nh;
    nh = -nh;
  }
  return { x: nx, y: ny, w: Math.max(0, nw), h: Math.max(0, nh) };
}

export function parsePathNumbers(d) {
  const matches = String(d || '').match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || [];
  return matches.map(Number).filter((n) => Number.isFinite(n));
}

export function getElementBounds(el) {
  if (!el) return { x: 0, y: 0, w: 0, h: 0 };
  switch (el.type) {
    case 'line':
      return normalizeRect(
        Math.min(toFiniteNumber(el.x1), toFiniteNumber(el.x2)),
        Math.min(toFiniteNumber(el.y1), toFiniteNumber(el.y2)),
        Math.abs(toFiniteNumber(el.x2) - toFiniteNumber(el.x1)),
        Math.abs(toFiniteNumber(el.y2) - toFiniteNumber(el.y1)),
      );
    case 'rect':
      return normalizeRect(
        toFiniteNumber(el.x),
        toFiniteNumber(el.y),
        toFiniteNumber(el.w),
        toFiniteNumber(el.h),
      );
    case 'circle': {
      const r = Math.abs(toFiniteNumber(el.r));
      return { x: toFiniteNumber(el.cx) - r, y: toFiniteNumber(el.cy) - r, w: r * 2, h: r * 2 };
    }
    case 'ellipse': {
      const rx = Math.abs(toFiniteNumber(el.rx));
      const ry = Math.abs(toFiniteNumber(el.ry));
      return { x: toFiniteNumber(el.cx) - rx, y: toFiniteNumber(el.cy) - ry, w: rx * 2, h: ry * 2 };
    }
    case 'arc': {
      const r = Math.abs(toFiniteNumber(el.r));
      return { x: toFiniteNumber(el.cx) - r, y: toFiniteNumber(el.cy) - r, w: r * 2, h: r * 2 };
    }
    case 'polyline':
    case 'polygon':
      return boundsOfPoints(el.points);
    case 'path': {
      const nums = parsePathNumbers(el.d);
      const pts = [];
      for (let i = 0; i + 1 < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] });
      if (!pts.length) return { x: 0, y: 0, w: 0, h: 0 };
      return boundsOfPoints(pts);
    }
    case 'text': {
      const size = Math.max(1, toFiniteNumber(el.size, 10));
      const text = String(el.text == null ? '' : el.text);
      const w = Math.max(size * 0.6, text.length * size * 0.6);
      const h = size * 1.2;
      const anchor = el.anchor || 'middle';
      let x = toFiniteNumber(el.x);
      if (anchor === 'middle') x -= w / 2;
      else if (anchor === 'end') x -= w;
      return { x, y: toFiniteNumber(el.y) - h / 2, w, h };
    }
    default:
      return { x: 0, y: 0, w: 0, h: 0 };
  }
}

export function getElementCenter(el) {
  const b = getElementBounds(el);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

export function getElementAABB(el) {
  const b = getElementBounds(el);
  const rot = toFiniteNumber(el?.rotation, 0);
  if (!rot) return { ...b };
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const corners = [
    [b.x, b.y],
    [b.x + b.w, b.y],
    [b.x + b.w, b.y + b.h],
    [b.x, b.y + b.h],
  ].map(([x, y]) => rotatePoint(x, y, cx, cy, rot));
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, w: Math.max(...xs) - minX, h: Math.max(...ys) - minY };
}

// ---------------------------------------------------------------------------
// Перенос геометрии
// ---------------------------------------------------------------------------

function fmtNum(n) {
  const v = Math.round(n * 1000) / 1000;
  return String(v);
}

// Переносит координаты внутри SVG path. Поддерживает M L H V C S Q T A Z
// и абсолютные координаты (для относительных команд смещение некорректно,
// но встроенные символы используют абсолютные координаты).
export function translatePathD(d, dx, dy) {
  const tokens = String(d || '').match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || [];
  const out = [];
  let cmd = '';
  let i = 0;
  const isCommand = (t) => /^[a-zA-Z]$/.test(t);
  while (i < tokens.length) {
    const token = tokens[i];
    if (isCommand(token)) {
      cmd = token;
      out.push(token);
      i += 1;
      continue;
    }
    const upper = cmd.toUpperCase();
    if (upper === 'M' || upper === 'L' || upper === 'T') {
      const x = parseFloat(tokens[i]);
      const y = parseFloat(tokens[i + 1]);
      out.push(fmtNum(x + dx), fmtNum(y + dy));
      i += 2;
      continue;
    }
    if (upper === 'H') {
      out.push(fmtNum(parseFloat(tokens[i]) + dx));
      i += 1;
      continue;
    }
    if (upper === 'V') {
      out.push(fmtNum(parseFloat(tokens[i]) + dy));
      i += 1;
      continue;
    }
    if (upper === 'C') {
      for (let k = 0; k < 3; k += 1) {
        out.push(fmtNum(parseFloat(tokens[i]) + dx), fmtNum(parseFloat(tokens[i + 1]) + dy));
        i += 2;
      }
      continue;
    }
    if (upper === 'S' || upper === 'Q') {
      for (let k = 0; k < 2; k += 1) {
        out.push(fmtNum(parseFloat(tokens[i]) + dx), fmtNum(parseFloat(tokens[i + 1]) + dy));
        i += 2;
      }
      continue;
    }
    if (upper === 'A') {
      out.push(
        tokens[i],
        tokens[i + 1],
        tokens[i + 2],
        tokens[i + 3],
        tokens[i + 4],
        fmtNum(parseFloat(tokens[i + 5]) + dx),
        fmtNum(parseFloat(tokens[i + 6]) + dy),
      );
      i += 7;
      continue;
    }
    out.push(token);
    i += 1;
  }
  return out.join(' ');
}

export function translateElement(el, dx, dy) {
  if (!el || (!dx && !dy)) return;
  switch (el.type) {
    case 'line':
      el.x1 += dx;
      el.y1 += dy;
      el.x2 += dx;
      el.y2 += dy;
      break;
    case 'rect':
      el.x += dx;
      el.y += dy;
      break;
    case 'circle':
    case 'ellipse':
    case 'arc':
      el.cx += dx;
      el.cy += dy;
      break;
    case 'polyline':
    case 'polygon':
      for (const p of el.points || []) {
        p.x += dx;
        p.y += dy;
      }
      break;
    case 'path':
      el.d = translatePathD(el.d, dx, dy);
      break;
    case 'text':
      el.x += dx;
      el.y += dy;
      break;
    default:
      break;
  }
}

export function setElementCenter(el, cx, cy) {
  const c = getElementCenter(el);
  translateElement(el, cx - c.x, cy - c.y);
}

// ---------------------------------------------------------------------------
// Нормализация примитивов и выводов
// ---------------------------------------------------------------------------

export function normalizeElement(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let type = raw.type;
  if (type === 'rectangle') type = 'rect';
  if (type === 'freehand') type = 'polyline';
  const base = { ...raw, type };
  base.rotation = toFiniteNumber(base.rotation, 0);
  base._id = base._id || makeSymbolId('el');
  // Тип линии (применимо к линиям и контурам)
  if (!base.lineType) {
    base.lineType = raw.strokeDasharray ? 'dashed' : 'solid';
  }

  switch (type) {
    case 'line':
      base.x1 = toFiniteNumber(base.x1);
      base.y1 = toFiniteNumber(base.y1);
      base.x2 = toFiniteNumber(base.x2);
      base.y2 = toFiniteNumber(base.y2);
      break;
    case 'rect':
      base.x = toFiniteNumber(base.x);
      base.y = toFiniteNumber(base.y);
      base.w = toFiniteNumber(base.w);
      base.h = toFiniteNumber(base.h);
      base.rx = toFiniteNumber(base.rx, 0);
      base.filled = !!base.filled;
      break;
    case 'circle':
      base.cx = toFiniteNumber(base.cx);
      base.cy = toFiniteNumber(base.cy);
      base.r = Math.max(0, toFiniteNumber(base.r));
      base.filled = !!base.filled;
      break;
    case 'ellipse':
      base.cx = toFiniteNumber(base.cx);
      base.cy = toFiniteNumber(base.cy);
      base.rx = Math.max(0, toFiniteNumber(base.rx));
      base.ry = Math.max(0, toFiniteNumber(base.ry));
      base.filled = !!base.filled;
      break;
    case 'arc':
      base.cx = toFiniteNumber(base.cx);
      base.cy = toFiniteNumber(base.cy);
      base.r = Math.max(0, toFiniteNumber(base.r));
      base.startAngle = toFiniteNumber(base.startAngle, 0);
      base.endAngle = toFiniteNumber(base.endAngle, 90);
      base.filled = !!base.filled;
      break;
    case 'polygon':
      // Внутри редактора замкнутая ломаная живёт как polyline + closed
      base.type = 'polyline';
      base.closed = true;
      base.filled = !!base.filled;
      base.points = (base.points || []).map((p) => ({
        x: toFiniteNumber(p?.x),
        y: toFiniteNumber(p?.y),
      }));
      break;
    case 'polyline':
      base.closed = !!base.closed;
      base.filled = !!base.filled;
      base.points = (base.points || []).map((p) => ({
        x: toFiniteNumber(p?.x),
        y: toFiniteNumber(p?.y),
      }));
      break;
    case 'path':
      base.d = String(base.d || '');
      base.filled = !!base.filled;
      break;
    case 'text':
      base.x = toFiniteNumber(base.x);
      base.y = toFiniteNumber(base.y);
      base.text = String(base.text == null ? '' : base.text);
      base.size = Math.max(1, toFiniteNumber(base.size, 10));
      base.anchor = base.anchor || 'middle';
      break;
    default:
      return null;
  }
  return base;
}

export function normalizePin(raw, index = 0) {
  const name = raw && raw.name !== undefined && raw.name !== null && String(raw.name).trim() !== ''
    ? String(raw.name).trim()
    : String(index + 1);
  return {
    name,
    x: toFiniteNumber(raw?.x),
    y: toFiniteNumber(raw?.y),
    labelDx: raw && raw.labelDx !== undefined && raw.labelDx !== null
      ? toFiniteNumber(raw.labelDx, 0)
      : 0,
    labelDy: raw && raw.labelDy !== undefined && raw.labelDy !== null
      ? toFiniteNumber(raw.labelDy, -12)
      : -12,
  };
}

// ---------------------------------------------------------------------------
// Документ
// ---------------------------------------------------------------------------

export class SymbolDocument {
  constructor(data = {}) {
    this.symbolId = data.symbolId || data.type || null;
    this.type = data.type || null;
    this.name = data.name || '';
    this.prefix = data.prefix || '';
    this.defaultBcoPrefix = data.defaultBcoPrefix || '';
    this.cat = data.cat || 'custom';
    this.labelX = toFiniteNumber(data.labelX, 0);
    this.labelY = toFiniteNumber(data.labelY, 30);
    this.vb = normalizeVB(data.vb);
    this.vbMode = data.vbMode === 'manual' ? 'manual' : 'auto';
    this.elements = [];
    this.pins = [];
    this.load(data);
  }

  load(data = {}) {
    const elements = Array.isArray(data.elements) ? data.elements : [];
    this.elements = elements.map(normalizeElement).filter(Boolean);
    const sourcePins = Array.isArray(data.pins) && data.pins.length
      ? data.pins
      : (Array.isArray(data.terminals) ? data.terminals : []);
    this.pins = sourcePins.map((p, i) => normalizePin(p, i));
    this.ensureUniquePinNames();
  }

  clone() {
    return new SymbolDocument(this.toSnapshot());
  }

  static fromJSON(data) {
    return new SymbolDocument(data || {});
  }

  // Снимок со всеми внутренними идентификаторами (для undo/redo)
  toSnapshot() {
    return {
      symbolId: this.symbolId,
      type: this.type,
      name: this.name,
      prefix: this.prefix,
      defaultBcoPrefix: this.defaultBcoPrefix,
      cat: this.cat,
      labelX: this.labelX,
      labelY: this.labelY,
      vb: { ...this.vb },
      vbMode: this.vbMode,
      elements: JSON.parse(JSON.stringify(this.elements)),
      pins: JSON.parse(JSON.stringify(this.pins)),
    };
  }

  // Данные для ComponentLibrary.js (без служебных полей)
  toLibraryData() {
    const elements = this.elements.map((el) => {
      const out = JSON.parse(JSON.stringify(el));
      delete out._id;
      if (out.type === 'polyline' && out.closed) {
        out.type = 'polygon';
        out.filled = !!out.filled;
        delete out.closed;
      }
      return out;
    });
    const pins = this.pins.map((p) => ({
      name: p.name,
      x: p.x,
      y: p.y,
      labelDx: p.labelDx,
      labelDy: p.labelDy,
    }));
    return {
      symbolId: this.symbolId,
      name: String(this.name || '').trim(),
      prefix: String(this.prefix || '').trim(),
      cat: this.cat,
      labelX: toFiniteNumber(this.labelX, 0),
      labelY: toFiniteNumber(this.labelY, 30),
      vb: this.getEffectiveViewBox(),
      elements,
      pins: JSON.parse(JSON.stringify(pins)),
      terminals: pins.map((p) => ({ x: p.x, y: p.y })),
      defaultBcoPrefix: String(this.defaultBcoPrefix || '').trim(),
    };
  }

  toJSON() {
    return this.toLibraryData();
  }

  getEffectiveViewBox() {
    return this.vbMode === 'manual' ? normalizeVB(this.vb) : this.computeViewBox();
  }

  computeViewBox(pad = 8) {
    const b = this.getContentBounds(pad);
    return {
      x: Math.round(b.x),
      y: Math.round(b.y),
      w: Math.max(1, Math.round(b.w)),
      h: Math.max(1, Math.round(b.h)),
    };
  }

  getContentBounds(pad = 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const push = (x, y) => {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    };
    for (const el of this.elements) {
      const b = getElementAABB(el);
      push(b.x, b.y);
      push(b.x + b.w, b.y + b.h);
    }
    for (const pin of this.pins) {
      push(pin.x, pin.y);
      const label = String(pin.name || '');
      const w = Math.max(8, label.length * 5.4);
      const lx = pin.x + toFiniteNumber(pin.labelDx, 0);
      const ly = pin.y + toFiniteNumber(pin.labelDy, -12);
      push(lx - w / 2, ly - 12);
      push(lx + w / 2, ly + 4);
    }
    if (!Number.isFinite(minX)) {
      return { x: -40 - pad, y: -40 - pad, w: 80 + pad * 2, h: 80 + pad * 2 };
    }
    return {
      x: minX - pad,
      y: minY - pad,
      w: Math.max(1, maxX - minX + pad * 2),
      h: Math.max(1, maxY - minY + pad * 2),
    };
  }

  // -------------------------------------------------------------------------
  // Выводы
  // -------------------------------------------------------------------------

  getPin(name) {
    const key = String(name);
    return this.pins.find((p) => String(p.name) === key) || null;
  }

  uniquePinName(base) {
    const used = new Set(this.pins.map((p) => String(p.name)));
    let candidate = String(base == null ? '' : base).trim() || '1';
    if (!used.has(candidate)) return candidate;
    let i = 1;
    while (used.has(`${candidate}${i}`)) i += 1;
    return `${candidate}${i}`;
  }

  addPin(x, y, name) {
    const pin = normalizePin({
      name: this.uniquePinName(name == null ? String(this.pins.length + 1) : name),
      x,
      y,
      labelDx: 0,
      labelDy: -12,
    }, this.pins.length);
    this.pins.push(pin);
    return pin;
  }

  removePin(name) {
    const key = String(name);
    const idx = this.pins.findIndex((p) => String(p.name) === key);
    if (idx >= 0) this.pins.splice(idx, 1);
    return idx >= 0;
  }

  renamePin(oldName, nextName) {
    const pin = this.getPin(oldName);
    if (!pin) return false;
    const clean = String(nextName == null ? '' : nextName).trim();
    if (!clean) return false;
    if (clean === pin.name) return true;
    if (this.pins.some((p) => p !== pin && String(p.name) === clean)) return false;
    pin.name = clean;
    return true;
  }

  ensureUniquePinNames() {
    const used = new Set();
    for (let i = 0; i < this.pins.length; i += 1) {
      const pin = this.pins[i];
      let name = String(pin.name || '').trim();
      if (!name) name = String(i + 1);
      let candidate = name;
      let suffix = 1;
      while (used.has(candidate)) {
        candidate = `${name}${suffix}`;
        suffix += 1;
      }
      pin.name = candidate;
      used.add(candidate);
    }
  }

  // -------------------------------------------------------------------------
  // Валидация
  // -------------------------------------------------------------------------

  validate() {
    const errors = [];
    const warnings = [];
    if (!String(this.name || '').trim()) errors.push('Не задано название символа');
    if (!this.elements.length) errors.push('Символ не содержит ни одного примитива');
    const names = this.pins.map((p) => String(p.name || '').trim());
    if (names.some((n) => !n)) errors.push('У вывода пустое имя');
    if (new Set(names).size !== names.length) errors.push('Имена выводов должны быть уникальными');
    for (const pin of this.pins) {
      if (!Number.isFinite(Number(pin.x)) || !Number.isFinite(Number(pin.y))) {
        errors.push(`Вывод «${pin.name}» имеет некорректные координаты`);
      }
    }
    if (!this.pins.length) warnings.push('У символа нет выводов — подключение проводов будет недоступно');
    return { ok: errors.length === 0, errors, warnings };
  }
}
