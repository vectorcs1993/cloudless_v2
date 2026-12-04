// ============================================================================
// SymbolEditorCanvas.js — холст редактора УГО (Canvas 2D)
//  • бесконечный холст, масштаб/панорамирование, Retina
//  • адаптивная сетка, привязки к сетке и объектам
//  • рисование примитивов и выводов
//  • выделение, перемещение, изменение размера, поворот, z-порядок
//  • RAF-рендер
// ============================================================================

import { drawComponentElements } from './ComponentLibrary.js';
import {
  SymbolDocument,
  getElementBounds,
  getElementCenter,
  getElementAABB,
  rotatePoint,
  translateElement,
  setElementCenter,
  makeSymbolId,
  clampNumber,
  toFiniteNumber,
} from './SymbolDocument.js';

const MIN_SCALE = 0.05;
const MAX_SCALE = 20;
const HANDLE_RADIUS = 7;
const ROTATE_OFFSET = 28;
const ROTATE_SNAP_DEG = 15;

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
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

function pointInRect(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function rectsIntersect(a, b) {
  return !(a.x + a.w < b.x || a.x > b.x + b.w || a.y + a.h < b.y || a.y > b.y + b.h);
}

function segmentIntersection(a, b, c, d) {
  const rX = b.x - a.x;
  const rY = b.y - a.y;
  const sX = d.x - c.x;
  const sY = d.y - c.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((c.x - a.x) * sY - (c.y - a.y) * sX) / denom;
  const u = ((c.x - a.x) * rY - (c.y - a.y) * rX) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + t * rX, y: a.y + t * rY };
}

function cloneJSON(value) {
  return JSON.parse(JSON.stringify(value));
}

export class SymbolEditorCanvas {
  constructor(host, options = {}) {
    this.host = host;
    this.options = options;
    this.doc = options.document || new SymbolDocument();
    this.dark = !!options.dark;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'symbol-editor-canvas';
    this.canvas.tabIndex = 0;
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.hitCtx = document.createElement('canvas').getContext('2d');

    this.viewport = { scale: 1, offsetX: 0, offsetY: 0 };
    this.gridStep = 5;
    this.snapStep = 1;
    this.showGrid = true;
    this.showViewBox = true;
    this.showBcoLabel = false;
    this.snapOptions = {
      grid: true,
      endpoints: true,
      midpoints: true,
      centers: true,
      intersections: true,
      pins: true,
      distance: 9,
    };

    this.tool = 'select';
    this.selection = { elements: new Set(), pins: new Set() };
    this.interaction = null;
    this.pending = null;
    this.temp = null;
    this.polyPoints = null;
    this.freehandPoints = null;
    this.marquee = null;
    this.snapIndicator = null;
    this.snapHelperLine = null;
    this.snapHelperHighlight = null;
    this.cursorWorld = { x: 0, y: 0 };
    this.spaceDown = false;
    this.clipboard = null;
    this.rafId = null;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.destroyed = false;

    this._bindEvents();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(host);
    }
    this._pendingFit = true;
    this.resize();
  }

  // -------------------------------------------------------------------------
  // Жизненный цикл
  // -------------------------------------------------------------------------

  _bindEvents() {
    this._onPointerDown = (e) => this.handlePointerDown(e);
    this._onPointerMove = (e) => this.handlePointerMove(e);
    this._onPointerUp = (e) => this.handlePointerUp(e);
    this._onWheel = (e) => this.handleWheel(e);
    this._onDblClick = (e) => this.handleDoubleClick(e);
    this._onContextMenu = (e) => e.preventDefault();
    this._onKeyDown = (e) => {
      if (e.code === 'Space') this.setSpaceDown(true);
    };
    this._onKeyUp = (e) => {
      if (e.code === 'Space') this.setSpaceDown(false);
    };

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
    this.canvas.addEventListener('dblclick', this._onDblClick);
    this.canvas.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
  }

  destroy() {
    this.destroyed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('wheel', this._onWheel);
    this.canvas.removeEventListener('dblclick', this._onDblClick);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    if (this.resizeObserver) this.resizeObserver.disconnect();
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  setDocument(doc) {
    this.doc = doc || new SymbolDocument();
    this.selection = { elements: new Set(), pins: new Set() };
    this.pending = null;
    this.temp = null;
    this.polyPoints = null;
    this.freehandPoints = null;
    this.marquee = null;
    this.interaction = null;
    this.snapIndicator = null;
    this.notifySelection();
    this.notifyViewport();
    this.scheduleRender();
  }

  setDark(dark) {
    this.dark = !!dark;
    this.scheduleRender();
  }

  resize() {
    if (this.destroyed || !this.host) return;
    const rect = this.host.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dpr = window.devicePixelRatio || 1;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(width * dpr));
    this.canvas.height = Math.max(1, Math.round(height * dpr));
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    // Если холст получил реальные размеры после открытия диалога — вписываем
    if (this._pendingFit && this.width >= 20 && this.height >= 20) {
      this.fitAll();
    }
    this.notifyViewport();
    this.scheduleRender();
  }

  scheduleRender() {
    if (this.rafId || this.destroyed) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.render();
    });
  }

  // -------------------------------------------------------------------------
  // Координаты и вид
  // -------------------------------------------------------------------------

  screenToWorld(x, y) {
    const s = this.viewport.scale || 1;
    return { x: (x - this.viewport.offsetX) / s, y: (y - this.viewport.offsetY) / s };
  }

  worldToScreen(x, y) {
    const s = this.viewport.scale || 1;
    return { x: x * s + this.viewport.offsetX, y: y * s + this.viewport.offsetY };
  }

  getPointer(event) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  zoomAt(screenX, screenY, factor) {
    const world = this.screenToWorld(screenX, screenY);
    const next = clampNumber(this.viewport.scale * factor, MIN_SCALE, MAX_SCALE);
    this.viewport.scale = next;
    this.viewport.offsetX = screenX - world.x * next;
    this.viewport.offsetY = screenY - world.y * next;
    this.notifyViewport();
    this.scheduleRender();
  }

  zoomIn() {
    this.zoomAt(this.width / 2, this.height / 2, 1.25);
  }

  zoomOut() {
    this.zoomAt(this.width / 2, this.height / 2, 0.8);
  }

  resetZoom() {
    const center = this.screenToWorld(this.width / 2, this.height / 2);
    this.viewport.scale = 1;
    this.viewport.offsetX = this.width / 2 - center.x;
    this.viewport.offsetY = this.height / 2 - center.y;
    this.notifyViewport();
    this.scheduleRender();
  }

  fitAll() {
    if (this.width < 20 || this.height < 20) {
      this._pendingFit = true;
      return;
    }
    const b = this.doc.getContentBounds(10);
    const pad = 28;
    const sx = (this.width - pad * 2) / Math.max(1, b.w);
    const sy = (this.height - pad * 2) / Math.max(1, b.h);
    const scale = clampNumber(Math.min(sx, sy), MIN_SCALE, MAX_SCALE);
    this.viewport.scale = scale;
    this.viewport.offsetX = this.width / 2 - (b.x + b.w / 2) * scale;
    this.viewport.offsetY = this.height / 2 - (b.y + b.h / 2) * scale;
    this._pendingFit = false;
    this.notifyViewport();
    this.scheduleRender();
  }

  requestFit() {
    this._pendingFit = true;
    this.fitAll();
  }

  notifyViewport() {
    if (this.options.onViewportChange) {
      this.options.onViewportChange({
        scale: this.viewport.scale,
        offsetX: this.viewport.offsetX,
        offsetY: this.viewport.offsetY,
      });
    }
  }

  setGridStep(value) {
    this.gridStep = Math.max(0.1, toFiniteNumber(value, 5));
    this.scheduleRender();
  }

  setSnapStep(value) {
    this.snapStep = Math.max(0.1, toFiniteNumber(value, 1));
  }

  setShowGrid(value) {
    this.showGrid = !!value;
    this.scheduleRender();
  }

  setShowViewBox(value) {
    this.showViewBox = !!value;
    this.scheduleRender();
  }

  setShowBcoLabel(value) {
    this.showBcoLabel = !!value;
    this.scheduleRender();
  }

  setSnapOption(key, value) {
    this.snapOptions[key] = value;
  }

  setSpaceDown(value) {
    this.spaceDown = !!value;
    this.updateCursor();
  }

  updateCursor() {
    if (!this.canvas) return;
    let cursor = null;

    // ── Панорамирование ──────────────────────────────────────────────
    if (this.spaceDown || this.tool === 'hand') {
      cursor = (this.interaction && this.interaction.mode === 'pan') ? 'grabbing' : 'grab';
    }
    // ── Активные взаимодействия ──────────────────────────────────────
    else if (this.interaction) {
      switch (this.interaction.mode) {
        case 'pan':
          cursor = 'grabbing';
          break;
        case 'move':
        case 'pin':
        case 'pinLabel':
        case 'bcoLabel':
          cursor = 'grabbing';
          break;
        case 'line':
          cursor = this.interaction.handle === 'mid' ? 'move' : 'nwse-resize';
          break;
        case 'resize':
          cursor = this._resizeCursor(this.interaction.handle);
          break;
        case 'rotate':
          cursor = 'grab';
          break;
        case 'freehand':
          cursor = 'crosshair';
          break;
        case 'marquee':
          cursor = 'crosshair';
          break;
        default:
          cursor = 'default';
      }
    }
    // ── Рисование примитивов (pending / temp) ────────────────────────
    else if (this.pending || this.temp || this.polyPoints || this.freehandPoints) {
      cursor = 'crosshair';
    }
    // ── Hover в режиме выделения ────────────────────────────────────
    else if (this.tool === 'select') {
      cursor = this._hoverCursor();
    }
    // ── Режимы рисования (без active drawing) ────────────────────────
    else {
      cursor = 'crosshair';
    }

    // Изменяем курсор только при реальном изменении (минимизация DOM writes)
    if (this.canvas.style.cursor !== cursor) {
      this.canvas.style.cursor = cursor;
    }
  }

  /** Направленный курсор для ручки ресайза */
  _resizeCursor(handle) {
    const map = {
      nw: 'nwse-resize',
      n:  'ns-resize',
      ne: 'nesw-resize',
      e:  'ew-resize',
      se: 'nwse-resize',
      s:  'ns-resize',
      sw: 'nesw-resize',
      w:  'ew-resize',
    };
    return map[handle] || 'default';
  }

  /** Курсор при наведении в режиме select */
  _hoverCursor() {
    const p = this._lastPointer;
    if (!p) return 'default';

    const els = this.getSelectedElements();

    // Ресайз-ручки
    if (els.length > 0) {
      const { handles, rotate } = this.getScreenHandles();
      for (const h of handles) {
        if (distance(p.x, p.y, h.x, h.y) <= HANDLE_RADIUS + 2) {
          return this._resizeCursor(h.name);
        }
      }
      if (rotate && distance(p.x, p.y, rotate.x, rotate.y) <= HANDLE_RADIUS + 2) {
        return 'grab';
      }
      // Ручки линии
      if (els.length === 1 && els[0].type === 'line') {
        for (const h of handles) {
          if (distance(p.x, p.y, h.x, h.y) <= HANDLE_RADIUS + 2) {
            return 'move';
          }
        }
      }
    }

    // Пины / подписи пинов / элементы / метка БЦО
    if (this.hitPin(p) || this.hitPinLabel(p) || this.hitElement(this.cursorWorld) || this.hitBcoLabel(p)) {
      return 'grab';
    }

    return 'default';
  }

  // -------------------------------------------------------------------------
  // Инструменты
  // -------------------------------------------------------------------------

  setTool(tool) {
    this.tool = tool || 'select';
    this.pending = null;
    this.temp = null;
    this.polyPoints = null;
    this.freehandPoints = null;
    this.interaction = null;
    this.marquee = null;
    this.updateCursor();
    this.scheduleRender();
  }

  hasActiveDrawing() {
    if (this.pending || this.temp || this.polyPoints || this.freehandPoints || this.marquee) return true;
    return !!(this.interaction && this.interaction.mode !== 'pan');
  }

  cancelCurrent() {
    this.pending = null;
    this.temp = null;
    this.polyPoints = null;
    this.freehandPoints = null;
    this.marquee = null;
    if (this.interaction && this.interaction.mode !== 'pan') this.interaction = null;
    this.scheduleRender();
  }

  // -------------------------------------------------------------------------
  // Выделение
  // -------------------------------------------------------------------------

  notifySelection() {
    if (!this.options.onSelectionChange) return;
    this.options.onSelectionChange({
      elements: this.getSelectedElements(),
      pins: this.getSelectedPins(),
      elementIds: Array.from(this.selection.elements),
      pinNames: Array.from(this.selection.pins),
    });
  }

  getSelectedElements() {
    return this.doc.elements.filter((el) => this.selection.elements.has(el._id));
  }

  getSelectedPins() {
    return this.doc.pins.filter((p) => this.selection.pins.has(String(p.name)));
  }

  setSelection(elementIds = [], pinNames = []) {
    this.selection.elements = new Set(elementIds);
    this.selection.pins = new Set(pinNames.map(String));
    this.notifySelection();
    this.scheduleRender();
  }

  selectElement(el, additive = false) {
    if (!el) {
      this.setSelection([], []);
      return;
    }
    if (additive) {
      const next = new Set(this.selection.elements);
      if (next.has(el._id)) next.delete(el._id);
      else next.add(el._id);
      this.selection.elements = next;
    } else {
      this.selection.elements = new Set([el._id]);
      this.selection.pins = new Set();
    }
    this.notifySelection();
    this.scheduleRender();
  }

  selectPin(name, additive = false) {
    const key = String(name);
    if (additive) {
      const next = new Set(this.selection.pins);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      this.selection.pins = next;
    } else {
      this.selection.pins = new Set([key]);
      this.selection.elements = new Set();
    }
    this.notifySelection();
    this.scheduleRender();
  }

  selectAll() {
    this.selection.elements = new Set(this.doc.elements.map((el) => el._id));
    this.selection.pins = new Set(this.doc.pins.map((p) => String(p.name)));
    this.notifySelection();
    this.scheduleRender();
  }

  clearSelection() {
    this.setSelection([], []);
  }

  getSelectionAABB() {
    const els = this.getSelectedElements();
    if (!els.length) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const el of els) {
      const b = getElementAABB(el);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w);
      maxY = Math.max(maxY, b.y + b.h);
    }
    if (!Number.isFinite(minX)) return null;
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  getScreenHandlesForLine(el) {
    if (el.type !== 'line') return { handles: [], rotate: null };
    const s1 = this.worldToScreen(el.x1, el.y1);
    const s2 = this.worldToScreen(el.x2, el.y2);
    const cx = (s1.x + s2.x) / 2;
    const cy = (s1.y + s2.y) / 2;
    return {
      handles: [
        { name: 'p1', x: s1.x, y: s1.y },
        { name: 'mid', x: cx, y: cy },
        { name: 'p2', x: s2.x, y: s2.y },
      ],
      rotate: null,
    };
  }

  getScreenHandles() {
    const els = this.getSelectedElements();
    // Для одиночной линии — 3 ручки (p1, mid, p2)
    if (els.length === 1 && els[0].type === 'line') {
      return this.getScreenHandlesForLine(els[0]);
    }
    const b = this.getSelectionAABB();
    if (!b) return { handles: [], rotate: null };
    const p1 = this.worldToScreen(b.x, b.y);
    const p2 = this.worldToScreen(b.x + b.w, b.y + b.h);
    const cx = (p1.x + p2.x) / 2;
    const cy = (p1.y + p2.y) / 2;
    const handles = [
      { name: 'nw', x: p1.x, y: p1.y },
      { name: 'n', x: cx, y: p1.y },
      { name: 'ne', x: p2.x, y: p1.y },
      { name: 'e', x: p2.x, y: cy },
      { name: 'se', x: p2.x, y: p2.y },
      { name: 's', x: cx, y: p2.y },
      { name: 'sw', x: p1.x, y: p2.y },
      { name: 'w', x: p1.x, y: cy },
    ];
    const rotate = { x: cx, y: p1.y - ROTATE_OFFSET };
    return { handles, rotate };
  }

  canResizeSelection() {
    const els = this.getSelectedElements();
    if (els.length !== 1) return false;
    return els[0].type !== 'path' && els[0].type !== 'line';
  }

  // -------------------------------------------------------------------------
  // История (делегируется в редактор)
  // -------------------------------------------------------------------------

  beginEdit() {
    if (this.options.onBeforeChange) this.options.onBeforeChange();
  }

  commitEdit() {
    if (this.options.onChange) this.options.onChange();
    this.notifySelection();
    this.scheduleRender();
  }

  // -------------------------------------------------------------------------
  // Привязки
  // -------------------------------------------------------------------------

  getElementSegments(el) {
    const segs = [];
    if (!el) return segs;
    if (el.type === 'line') {
      segs.push([{ x: el.x1, y: el.y1 }, { x: el.x2, y: el.y2 }]);
    } else if (el.type === 'polyline' || el.type === 'polygon') {
      const pts = el.points || [];
      for (let i = 0; i < pts.length - 1; i += 1) segs.push([pts[i], pts[i + 1]]);
      if ((el.closed || el.type === 'polygon') && pts.length > 2) {
        segs.push([pts[pts.length - 1], pts[0]]);
      }
    } else if (el.type === 'rect') {
      const b = getElementBounds(el);
      const p = [
        { x: b.x, y: b.y },
        { x: b.x + b.w, y: b.y },
        { x: b.x + b.w, y: b.y + b.h },
        { x: b.x, y: b.y + b.h },
      ];
      for (let i = 0; i < 4; i += 1) segs.push([p[i], p[(i + 1) % 4]]);
    }
    return segs;
  }

  getSnapCandidates(excludeIds) {
    const excluded = excludeIds || new Set();
    const opts = this.snapOptions;
    const candidates = [];
    const push = (x, y, type, priority) => candidates.push({ x, y, type, priority });

    if (opts.pins) {
      for (const pin of this.doc.pins) push(pin.x, pin.y, 'pin', 0);
    }

    const segmentList = [];
    for (const el of this.doc.elements) {
      if (excluded.has(el._id)) continue;
      const b = getElementBounds(el);
      const center = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      if (opts.centers) push(center.x, center.y, 'center', 4);

      if (el.type === 'line') {
        if (opts.endpoints) {
          push(el.x1, el.y1, 'endpoint', 1);
          push(el.x2, el.y2, 'endpoint', 1);
        }
        if (opts.midpoints) push((el.x1 + el.x2) / 2, (el.y1 + el.y2) / 2, 'midpoint', 3);
      } else if (el.type === 'rect') {
        const p = [
          { x: b.x, y: b.y },
          { x: b.x + b.w, y: b.y },
          { x: b.x + b.w, y: b.y + b.h },
          { x: b.x, y: b.y + b.h },
        ];
        if (opts.endpoints) p.forEach((pt) => push(pt.x, pt.y, 'endpoint', 1));
        if (opts.midpoints) {
          for (let i = 0; i < 4; i += 1) {
            const a = p[i];
            const c = p[(i + 1) % 4];
            push((a.x + c.x) / 2, (a.y + c.y) / 2, 'midpoint', 3);
          }
        }
      } else if (el.type === 'circle') {
        if (opts.endpoints) {
          push(el.cx + el.r, el.cy, 'endpoint', 1);
          push(el.cx - el.r, el.cy, 'endpoint', 1);
          push(el.cx, el.cy + el.r, 'endpoint', 1);
          push(el.cx, el.cy - el.r, 'endpoint', 1);
        }
      } else if (el.type === 'ellipse') {
        if (opts.endpoints) {
          push(el.cx + el.rx, el.cy, 'endpoint', 1);
          push(el.cx - el.rx, el.cy, 'endpoint', 1);
          push(el.cx, el.cy + el.ry, 'endpoint', 1);
          push(el.cx, el.cy - el.ry, 'endpoint', 1);
        }
      } else if (el.type === 'arc') {
        const r = Math.max(0.01, el.r);
        const startRad = ((toFiniteNumber(el.startAngle, 0)) * Math.PI) / 180;
        const endRad = ((toFiniteNumber(el.endAngle, 90)) * Math.PI) / 180;
        if (opts.endpoints) {
          push(el.cx + r * Math.cos(startRad), el.cy + r * Math.sin(startRad), 'endpoint', 1);
          push(el.cx + r * Math.cos(endRad), el.cy + r * Math.sin(endRad), 'endpoint', 1);
        }
        if (opts.centers) push(el.cx, el.cy, 'center', 4);
      } else if (el.type === 'polyline' || el.type === 'polygon') {
        const pts = el.points || [];
        if (opts.endpoints) pts.forEach((pt) => push(pt.x, pt.y, 'endpoint', 1));
        if (opts.midpoints) {
          for (let i = 0; i < pts.length - 1; i += 1) {
            push((pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2, 'midpoint', 3);
          }
        }
      }

      const segs = this.getElementSegments(el);
      if (segs.length) segmentList.push(segs);
    }

    if (opts.intersections && segmentList.length > 1) {
      const flat = [];
      for (const segs of segmentList) for (const seg of segs) flat.push(seg);
      const maxSegments = 160;
      const limit = Math.min(flat.length, maxSegments);
      for (let i = 0; i < limit; i += 1) {
        for (let j = i + 1; j < limit; j += 1) {
          const p = segmentIntersection(flat[i][0], flat[i][1], flat[j][0], flat[j][1]);
          if (p) push(p.x, p.y, 'intersection', 2);
        }
      }
    }

    return candidates;
  }

  snapPoint(world, options = {}) {
    const opts = this.snapOptions;
    const tolWorld = opts.distance / Math.max(0.0001, this.viewport.scale);
    let best = null;
    const enabled = {
      pin: opts.pins,
      endpoint: opts.endpoints,
      intersection: opts.intersections,
      midpoint: opts.midpoints,
      center: opts.centers,
    };
    const candidates = this.getSnapCandidates(options.excludeIds);
    for (const c of candidates) {
      if (!enabled[c.type]) continue;
      const d = Math.hypot(c.x - world.x, c.y - world.y);
      if (d > tolWorld) continue;
      if (!best || c.priority < best.priority || (c.priority === best.priority && d < best.dist)) {
        best = { ...c, dist: d };
      }
    }
    if (best) {
      return { x: best.x, y: best.y, snapped: true, type: best.type, point: { x: best.x, y: best.y } };
    }
    if (opts.grid && this.snapStep > 0) {
      const x = Math.round(world.x / this.snapStep) * this.snapStep;
      const y = Math.round(world.y / this.snapStep) * this.snapStep;
      return { x, y, snapped: true, type: 'grid', point: { x, y } };
    }
    return { x: world.x, y: world.y, snapped: false, type: '', point: { x: world.x, y: world.y } };
  }

  // -------------------------------------------------------------------------
  // Hit-test
  // -------------------------------------------------------------------------

  hitElementLocal(el, p, tol) {
    switch (el.type) {
      case 'line':
        return distToSegment(p.x, p.y, el.x1, el.y1, el.x2, el.y2) <= tol;
      case 'rect': {
        const b = getElementBounds(el);
        if (pointInRect(p.x, p.y, { x: b.x, y: b.y, w: b.w, h: b.h })) return true;
        const edges = [
          [b.x, b.y, b.x + b.w, b.y],
          [b.x + b.w, b.y, b.x + b.w, b.y + b.h],
          [b.x + b.w, b.y + b.h, b.x, b.y + b.h],
          [b.x, b.y + b.h, b.x, b.y],
        ];
        return edges.some(([x1, y1, x2, y2]) => distToSegment(p.x, p.y, x1, y1, x2, y2) <= tol);
      }
      case 'circle': {
        const d = Math.hypot(p.x - el.cx, p.y - el.cy);
        if (el.filled) return d <= el.r + tol;
        return Math.abs(d - el.r) <= tol;
      }
      case 'ellipse': {
        const rx = Math.max(0.01, el.rx);
        const ry = Math.max(0.01, el.ry);
        const v = ((p.x - el.cx) / rx) ** 2 + ((p.y - el.cy) / ry) ** 2;
        if (el.filled) return v <= 1.2;
        return Math.abs(Math.sqrt(v) - 1) <= tol / Math.max(rx, ry, 1);
      }
      case 'arc': {
        const r = Math.max(0.01, el.r);
        const dx = p.x - el.cx;
        const dy = p.y - el.cy;
        const dist = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx) * (180 / Math.PI);
        let startA = toFiniteNumber(el.startAngle, 0);
        let endA = toFiniteNumber(el.endAngle, 90);
        // Нормализуем углы в [0, 360)
        startA = ((startA % 360) + 360) % 360;
        endA = ((endA % 360) + 360) % 360;
        // Проверяем, попадает ли точка в диапазон углов дуги
        let inArc = false;
        if (startA <= endA) {
          inArc = angle >= startA && angle <= endA;
        } else {
          inArc = angle >= startA || angle <= endA;
        }
        if (el.filled) return inArc && dist <= r + tol;
        return inArc && Math.abs(dist - r) <= tol;
      }
      case 'polyline':
      case 'polygon': {
        const pts = el.points || [];
        for (let i = 0; i < pts.length - 1; i += 1) {
          if (distToSegment(p.x, p.y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= tol) return true;
        }
        if (el.closed && pts.length > 2) {
          if (distToSegment(p.x, p.y, pts[pts.length - 1].x, pts[pts.length - 1].y, pts[0].x, pts[0].y) <= tol) return true;
        }
        return false;
      }
      case 'path': {
        try {
          const path = new Path2D(el.d);
          this.hitCtx.lineWidth = Math.max(1, tol * 2);
          if (el.filled && this.hitCtx.isPointInPath(path, p.x, p.y)) return true;
          return this.hitCtx.isPointInStroke(path, p.x, p.y);
        } catch (e) {
          return false;
        }
      }
      case 'text': {
        const b = getElementBounds(el);
        return pointInRect(p.x, p.y, { x: b.x - tol, y: b.y - tol, w: b.w + tol * 2, h: b.h + tol * 2 });
      }
      default:
        return false;
    }
  }

  hitElement(world) {
    const tol = 6 / Math.max(0.0001, this.viewport.scale);
    for (let i = this.doc.elements.length - 1; i >= 0; i -= 1) {
      const el = this.doc.elements[i];
      const c = getElementCenter(el);
      const local = rotatePoint(world.x, world.y, c.x, c.y, -(el.rotation || 0));
      if (this.hitElementLocal(el, local, tol)) return el;
    }
    return null;
  }

  hitPin(screen) {
    let best = null;
    for (const pin of this.doc.pins) {
      const s = this.worldToScreen(pin.x, pin.y);
      const d = distance(screen.x, screen.y, s.x, s.y);
      if (d <= 9 && (!best || d < best.d)) best = { pin, d };
    }
    return best ? best.pin : null;
  }

  hitPinLabel(screen) {
    for (const pin of this.doc.pins) {
      const s = this.worldToScreen(pin.x, pin.y);
      const lx = s.x + toFiniteNumber(pin.labelDx, 0) * this.viewport.scale;
      const ly = s.y + toFiniteNumber(pin.labelDy, -12) * this.viewport.scale;
      const w = Math.max(20, String(pin.name || '').length * 10);
      if (screen.x >= lx - w / 2 - 3 && screen.x <= lx + w / 2 + 3 &&
        screen.y >= ly - 22 && screen.y <= ly + 6) {
        return pin;
      }
    }
    return null;
  }

  hitBcoLabel(screen) {
    const doc = this.doc;
    if (!doc) return null;
    const prefix = doc.prefix || '';
    if (!prefix) return null;

    const vb = doc.getEffectiveViewBox();
    const centerX = vb.x + vb.w / 2;
    const centerY = vb.y + vb.h / 2;
    const labelX = doc.labelX || 0;
    const labelY = doc.labelY || 30;

    const s = this.worldToScreen(centerX, centerY);
    const lx = s.x + labelX * this.viewport.scale;
    const ly = s.y + labelY * this.viewport.scale;

    // Хит-зона ~80px (как у пинов)
    if (distance(screen.x, screen.y, lx, ly) < 40) {
      return { x: lx, y: ly, worldX: labelX, worldY: labelY };
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Указатель
  // -------------------------------------------------------------------------

  handlePointerDown(event) {
    if (this.destroyed) return;
    const p = this.getPointer(event);
    if (event.button === 1 || (event.button === 0 && (this.spaceDown || this.tool === 'hand'))) {
      event.preventDefault();
      this.startPan(p);
      return;
    }
    if (event.button !== 0) return;
    this.canvas.focus();
    this._shiftKey = !!event.shiftKey;
    const world = this.screenToWorld(p.x, p.y);
    const snapped = this.snapPoint(world);
    this.cursorWorld = { x: snapped.x, y: snapped.y };
    // Для сетки отдельный маркер у курсора не показываем — только для объектов
    this.snapIndicator = snapped.snapped && snapped.type !== 'grid'
      ? { x: snapped.x, y: snapped.y, type: snapped.type }
      : null;

    if (this.tool === 'select') {
      this.handleSelectDown(event, p, world, snapped);
    } else if (this.tool === 'pin') {
      this.handlePinDown(event, snapped);
    } else if (this.tool === 'text') {
      this.handleTextDown(event, p, snapped);
    } else if (this.tool === 'freehand') {
      this.startFreehand(world);
    } else if (this.tool === 'polyline') {
      this.handlePolylineDown(snapped);
    } else if (this.tool === 'hand') {
      this.startPan(p);
    } else {
      this.handleShapeDown(snapped, event);
    }
    this.scheduleRender();
  }

  handleSelectDown(event, p, world, snapped) {
    const additive = event.shiftKey;

    // Ручки выделения
    const { handles, rotate } = this.getScreenHandles();
    if (rotate && distance(p.x, p.y, rotate.x, rotate.y) <= HANDLE_RADIUS) {
      this.startRotate(world);
      this.updateCursor();
      return;
    }
    // Ручки линии (p1, p2, mid) — проверяем ДО бокс-резайза
    const els = this.getSelectedElements();
    if (els.length === 1 && els[0].type === 'line') {
      for (const h of handles) {
        if (distance(p.x, p.y, h.x, h.y) <= HANDLE_RADIUS) {
          this.startLineDrag(h.name, world);
          this.updateCursor();
          return;
        }
      }
    }
    if (this.canResizeSelection()) {
      for (const h of handles) {
        if (distance(p.x, p.y, h.x, h.y) <= HANDLE_RADIUS) {
          this.startResize(h.name, world);
          this.updateCursor();
          return;
        }
      }
    }

    // Подпись вывода
    const labelPin = this.hitPinLabel(p);
    if (labelPin) {
      this.selectPin(labelPin.name, additive);
      this.startPinLabelDrag(labelPin, world);
      this.updateCursor();
      return;
    }

    // Метка БЦО
    const bcoHit = this.hitBcoLabel(p);
    if (bcoHit) {
      this.startBcoLabelDrag(snapped);
      this.updateCursor();
      return;
    }

    // Точка вывода
    const pin = this.hitPin(p);
    if (pin) {
      this.selectPin(pin.name, additive);
      this.startPinDrag(pin, snapped);
      this.updateCursor();
      return;
    }

    // Примитив
    const el = this.hitElement(world);
    if (el) {
      if (additive) {
        this.selectElement(el, true);
        if (!this.selection.elements.has(el._id)) return;
      } else if (!this.selection.elements.has(el._id)) {
        this.selectElement(el, false);
      }
      this.startMove(snapped);
      this.updateCursor();
      return;
    }

    if (!additive) this.clearSelection();
    this.startMarquee(world, additive);
  }

  handlePinDown(event, snapped) {
    const pin = this.hitPin(this.getPointer(event));
    if (pin) {
      this.selectPin(pin.name, event.shiftKey);
      this.startPinDrag(pin, snapped);
      this.updateCursor();
      return;
    }
    this.beginEdit();
    const created = this.doc.addPin(snapped.x, snapped.y);
    this.selectPin(created.name, false);
    this.commitEdit();
  }

  handleTextDown(event, p, snapped) {
    if (!this.options.onRequestText) return;
    this.options.onRequestText({
      x: snapped.x,
      y: snapped.y,
      screenX: p.x,
      screenY: p.y,
      clientX: event.clientX,
      clientY: event.clientY,
    });
  }

  handleShapeDown(snapped, event) {
    const tool = this.tool;
    if (!this.pending) {
      this.pending = { x: snapped.x, y: snapped.y };
      this.temp = this.makeTempElement(tool, this.pending);
      return;
    }
    this.updateTempElement(snapped, event.shiftKey);
    const el = this.temp;
    if (!el) {
      this.pending = null;
      return;
    }
    const valid = this.isTempValid(el);
    if (valid) {
      this.beginEdit();
      const created = { ...el, _id: makeSymbolId('el') };
      delete created._temp;
      this.doc.elements.push(created);
      this.selection.elements = new Set([created._id]);
      this.selection.pins = new Set();
      this.commitEdit();
    }
    this.pending = null;
    this.temp = null;
  }

  makeTempElement(tool, start) {
    if (tool === 'line') {
      return { type: 'line', x1: start.x, y1: start.y, x2: start.x, y2: start.y, rotation: 0, strokeWidth: 2, lineType: 'solid', _temp: true };
    }
    if (tool === 'rect') {
      return { type: 'rect', x: start.x, y: start.y, w: 0, h: 0, rx: 0, filled: false, rotation: 0, strokeWidth: 2, lineType: 'solid', _temp: true };
    }
    if (tool === 'circle') {
      return { type: 'circle', cx: start.x, cy: start.y, r: 0, filled: false, rotation: 0, strokeWidth: 2, lineType: 'solid', _temp: true };
    }
    if (tool === 'ellipse') {
      return { type: 'ellipse', cx: start.x, cy: start.y, rx: 0, ry: 0, filled: false, rotation: 0, strokeWidth: 2, lineType: 'solid', _temp: true };
    }
    if (tool === 'arc') {
      return { type: 'arc', cx: start.x, cy: start.y, r: 0, startAngle: 0, endAngle: 90, filled: false, rotation: 0, strokeWidth: 2, lineType: 'solid', _temp: true };
    }
    return null;
  }

  updateTempElement(world, shiftKey) {
    if (!this.pending || !this.temp) return;
    const start = this.pending;
    const p = { x: world.x, y: world.y };
    const tool = this.temp.type;
    if (shiftKey && tool === 'line') {
      if (Math.abs(p.x - start.x) >= Math.abs(p.y - start.y)) p.y = start.y;
      else p.x = start.x;
    }
    if (tool === 'line') {
      this.temp.x2 = p.x;
      this.temp.y2 = p.y;
    } else if (tool === 'rect') {
      let w = p.x - start.x;
      let h = p.y - start.y;
      if (shiftKey) {
        const size = Math.max(Math.abs(w), Math.abs(h));
        w = (w < 0 ? -1 : 1) * size;
        h = (h < 0 ? -1 : 1) * size;
      }
      this.temp.x = Math.min(start.x, start.x + w);
      this.temp.y = Math.min(start.y, start.y + h);
      this.temp.w = Math.abs(w);
      this.temp.h = Math.abs(h);
    } else if (tool === 'circle') {
      this.temp.r = Math.hypot(p.x - start.x, p.y - start.y);
    } else if (tool === 'ellipse') {
      let rx = Math.abs(p.x - start.x);
      let ry = Math.abs(p.y - start.y);
      if (shiftKey) {
        rx = ry = Math.max(rx, ry);
      }
      this.temp.rx = rx;
      this.temp.ry = ry;
    } else if (tool === 'arc') {
      this.temp.r = Math.hypot(p.x - start.x, p.y - start.y);
      const angle = Math.atan2(p.y - start.y, p.x - start.x) * (180 / Math.PI);
      const startDeg = 0;
      const endDeg = angle >= 0 ? angle : 360 + angle;
      this.temp.startAngle = startDeg;
      this.temp.endAngle = endDeg;
    }
  }

  isTempValid(el) {
    if (!el) return false;
    if (el.type === 'line') return Math.hypot(el.x2 - el.x1, el.y2 - el.y1) >= 0.5;
    if (el.type === 'rect') return el.w >= 0.5 && el.h >= 0.5;
    if (el.type === 'circle') return el.r >= 0.5;
    if (el.type === 'ellipse') return el.rx >= 0.5 && el.ry >= 0.5;
    if (el.type === 'arc') return el.r >= 0.5;
    return false;
  }

  handlePolylineDown(snapped) {
    if (!this.polyPoints) this.polyPoints = [];
    const last = this.polyPoints[this.polyPoints.length - 1];
    if (!last || distance(last.x, last.y, snapped.x, snapped.y) > 0.001) {
      this.polyPoints.push({ x: snapped.x, y: snapped.y });
    }
    this.temp = {
      type: 'polyline',
      points: this.polyPoints.map((p) => ({ x: p.x, y: p.y })),
      closed: false,
      filled: false,
      rotation: 0,
      strokeWidth: 2,
      lineType: 'solid',
      _temp: true,
    };
  }

  finishPolyline() {
    if (this.polyPoints && this.polyPoints.length >= 2) {
      const points = [];
      for (const p of this.polyPoints) {
        const last = points[points.length - 1];
        if (!last || distance(last.x, last.y, p.x, p.y) > 0.001) points.push({ x: p.x, y: p.y });
      }
      if (points.length >= 2) {
        this.beginEdit();
        const el = {
          type: 'polyline',
          points,
          closed: false,
          filled: false,
          rotation: 0,
          strokeWidth: 2,
          lineType: 'solid',
          _id: makeSymbolId('el'),
        };
        this.doc.elements.push(el);
        this.selection.elements = new Set([el._id]);
        this.selection.pins = new Set();
        this.commitEdit();
      }
    }
    this.polyPoints = null;
    this.temp = null;
    this.scheduleRender();
  }

  startFreehand(world) {
    this.freehandPoints = [{ x: world.x, y: world.y }];
    this.temp = {
      type: 'polyline',
      points: this.freehandPoints,
      closed: false,
      filled: false,
      rotation: 0,
      strokeWidth: 2,
      lineType: 'solid',
      _temp: true,
    };
    this.interaction = { mode: 'freehand' };
  }

  finishFreehand() {
    const pts = this.freehandPoints || [];
    if (pts.length >= 2) {
      this.beginEdit();
      const el = {
        type: 'polyline',
        points: pts.map((p) => ({ x: p.x, y: p.y })),
        closed: false,
        filled: false,
        rotation: 0,
        strokeWidth: 2,
        lineType: 'solid',
        _id: makeSymbolId('el'),
      };
      this.doc.elements.push(el);
      this.selection.elements = new Set([el._id]);
      this.selection.pins = new Set();
      this.commitEdit();
    }
    this.freehandPoints = null;
    this.temp = null;
    this.interaction = null;
    this.scheduleRender();
  }

  startPan(p) {
    this.interaction = {
      mode: 'pan',
      startX: p.x,
      startY: p.y,
      offsetX: this.viewport.offsetX,
      offsetY: this.viewport.offsetY,
    };
    this.updateCursor();
  }

  startMove(snapped) {
    const elements = this.getSelectedElements().map((el) => ({ id: el._id, data: cloneJSON(el) }));
    const pins = this.getSelectedPins().map((p) => ({ name: String(p.name), x: p.x, y: p.y }));
    this.interaction = {
      mode: 'move',
      startWorld: { x: snapped.x, y: snapped.y },
      elements,
      pins,
      moved: false,
    };
  }

  startResize(handle, world) {
    const els = this.getSelectedElements();
    if (els.length !== 1) return;
    const el = els[0];
    this.interaction = {
      mode: 'resize',
      handle,
      elementId: el._id,
      startEl: cloneJSON(el),
      moved: false,
      startWorld: { x: world.x, y: world.y },
    };
  }

  startRotate(world) {
    const b = this.getSelectionAABB();
    if (!b) return;
    const center = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    this.interaction = {
      mode: 'rotate',
      center,
      startAngle: Math.atan2(world.y - center.y, world.x - center.x),
      elements: this.getSelectedElements().map((el) => ({ id: el._id, data: cloneJSON(el) })),
      moved: false,
    };
  }

  startPinDrag(pin, snapped) {
    this.interaction = {
      mode: 'pin',
      name: String(pin.name),
      startWorld: { x: snapped.x, y: snapped.y },
      startPin: { x: pin.x, y: pin.y },
      moved: false,
    };
  }

  startPinLabelDrag(pin, world) {
    this.interaction = {
      mode: 'pinLabel',
      name: String(pin.name),
      startWorld: { x: world.x, y: world.y },
      startOffset: {
        x: toFiniteNumber(pin.labelDx, 0),
        y: toFiniteNumber(pin.labelDy, -12),
      },
      moved: false,
    };
  }

  startBcoLabelDrag(snapped) {
    this.interaction = {
      mode: 'bcoLabel',
      startWorld: { x: snapped.x, y: snapped.y },
      startOffsetX: this.doc.labelX || 0,
      startOffsetY: this.doc.labelY || 30,
      moved: false,
    };
  }

  // -------------------------------------------------------------------------
  // Трансформация линии (КОМПАС-3D): конец — изменение, середина — перемещение
  // -------------------------------------------------------------------------

  startLineDrag(handleName, world) {
    const els = this.getSelectedElements();
    if (els.length !== 1 || els[0].type !== 'line') return;
    const el = els[0];
    this.interaction = {
      mode: 'line',
      handle: handleName,
      elementId: el._id,
      startEl: cloneJSON(el),
      moved: false,
      startWorld: { x: world.x, y: world.y },
    };
    this.updateCursor();
  }

  updateLineDrag(interaction, snapped, shiftKey) {
    const target = this.doc.elements.find((el) => el._id === interaction.elementId);
    if (!target) return;
    if (!interaction.moved) {
      interaction.moved = true;
      this.beginEdit();
    }

    if (interaction.handle === 'mid') {
      // Середина — перемещение всей линии с магнитными привязками
      const dx = snapped.x - interaction.startWorld.x;
      const dy = snapped.y - interaction.startWorld.y;
      this.applyLineMove(target, dx, dy);
      if (this.options.onChange) this.options.onChange();
      return;
    }

    // Конец линии — изменение конца.
    // Неподвижный конец — якорь, перетаскиваемый следует за курсором.
    const startEl = interaction.startEl;
    const anchor = interaction.handle === 'p1'
      ? { x: startEl.x2, y: startEl.y2 }
      : { x: startEl.x1, y: startEl.y1 };

    let px = snapped.x;
    let py = snapped.y;

    // Shift — орт по горизонтали/вертикали относительно неподвижного конца
    if (shiftKey) {
      if (Math.abs(px - anchor.x) >= Math.abs(py - anchor.y)) py = anchor.y;
      else px = anchor.x;
    }

    if (interaction.handle === 'p1') {
      target.x1 = px;
      target.y1 = py;
    } else {
      target.x2 = px;
      target.y2 = py;
    }
    if (this.options.onChange) this.options.onChange();
  }

  // Перемещение линии с магнитной привязкой snap-точек к статичным элементам
  applyLineMove(el, dx, dy) {
    // Snap-точки: концы и середина
    const dragPts = [
      { x: el.x1 + dx, y: el.y1 + dy, type: 'endpoint' },
      { x: el.x2 + dx, y: el.y2 + dy, type: 'endpoint' },
      { x: (el.x1 + el.x2) / 2 + dx, y: (el.y1 + el.y2) / 2 + dy, type: 'midpoint' },
    ];
    const candidates = this.getSnapCandidates(new Set([el._id]));
    const opts = this.snapOptions;
    const tolWorld = 9 / Math.max(0.0001, this.viewport.scale);
    let bestDx = 0;
    let bestDy = 0;
    let bestDist = Infinity;

    for (const dp of dragPts) {
      for (const c of candidates) {
        if (!opts[c.type]) continue;
        const d = Math.hypot(dp.x - c.x, dp.y - c.y);
        if (d < tolWorld && d < bestDist) {
          bestDist = d;
          bestDx = c.x - dp.x;
          bestDy = c.y - dp.y;
        }
      }
    }

    el.x1 += dx + bestDx;
    el.y1 += dy + bestDy;
    el.x2 += dx + bestDx;
    el.y2 += dy + bestDy;

    // Показываем индикатор привязки
    if (bestDist < Infinity) {
      this.snapIndicator = { x: el.x1, y: el.y1, type: 'midpoint' };
    } else {
      this.snapIndicator = null;
    }
  }

  startMarquee(world, additive) {
    this.interaction = {
      mode: 'marquee',
      start: { x: world.x, y: world.y },
      current: { x: world.x, y: world.y },
      additive: !!additive,
      baseElements: new Set(this.selection.elements),
      basePins: new Set(this.selection.pins),
    };
    this.marquee = { x: world.x, y: world.y, w: 0, h: 0 };
  }

  handlePointerMove(event) {
    if (this.destroyed) return;
    this._shiftKey = !!event.shiftKey;
    const p = this.getPointer(event);
    this._lastPointer = p;
    const world = this.screenToWorld(p.x, p.y);
    const interaction = this.interaction;
    const snapped = this.snapPoint(world, {
      excludeIds: interaction && (interaction.mode === 'move' || interaction.mode === 'resize' || interaction.mode === 'line')
        ? new Set(this.selection.elements)
        : null,
    });
    this.cursorWorld = { x: snapped.x, y: snapped.y };
    this.snapIndicator = snapped.snapped && snapped.type !== 'grid'
      ? { x: snapped.x, y: snapped.y, type: snapped.type }
      : null;
    if (this.options.onCursorMove) {
      this.options.onCursorMove({
        x: snapped.x,
        y: snapped.y,
        snapType: snapped.snapped ? snapped.type : '',
        scale: this.viewport.scale,
      });
    }

    if (interaction) {
      if (interaction.mode === 'pan') {
        this.viewport.offsetX = interaction.offsetX + (p.x - interaction.startX);
        this.viewport.offsetY = interaction.offsetY + (p.y - interaction.startY);
        this.notifyViewport();
        this.scheduleRender();
      } else if (interaction.mode === 'move') {
        this.updateMove(interaction, snapped);
        this.updateCursor();
      } else if (interaction.mode === 'resize') {
        this.updateResize(interaction, snapped);
        this.updateCursor();
      } else if (interaction.mode === 'rotate') {
        this.updateRotate(interaction, snapped);
        this.updateCursor();
      } else if (interaction.mode === 'line') {
        this.updateLineDrag(interaction, snapped, event.shiftKey);
        this.updateCursor();
      } else if (interaction.mode === 'pin') {
        this.updatePinDrag(interaction, snapped);
        this.updateCursor();
      } else if (interaction.mode === 'pinLabel') {
        this.updatePinLabelDrag(interaction, world);
        this.updateCursor();
      } else if (interaction.mode === 'bcoLabel') {
        this.updateBcoLabelDrag(interaction, snapped);
        this.updateCursor();
      } else if (interaction.mode === 'marquee') {
        this.updateMarquee(interaction, world);
        this.updateCursor();
      } else if (interaction.mode === 'freehand') {
        const last = this.freehandPoints[this.freehandPoints.length - 1];
        if (!last || distance(last.x, last.y, world.x, world.y) * this.viewport.scale >= 1.5) {
          this.freehandPoints.push({ x: world.x, y: world.y });
          this.temp.points = this.freehandPoints;
        }
        this.updateCursor();
      }
      this.scheduleRender();
      return;
    }

    if (this.pending && this.temp) {
      this.updateTempElement(snapped, event.shiftKey);
      this.updateSnapHelpers(snapped);
      this.updateCursor();
    } else if (this.polyPoints && this.temp) {
      this.temp.points = [...this.polyPoints, { x: snapped.x, y: snapped.y }];
      this.updateSnapHelpers(snapped);
      this.updateCursor();
    } else {
      this.clearSnapHelpers();
      this.updateCursor();
    }
    this.scheduleRender();
  }

  updateMove(interaction, snapped) {
    let dx = snapped.x - interaction.startWorld.x;
    let dy = snapped.y - interaction.startWorld.y;
    if (!interaction.moved) {
      if (Math.hypot(dx, dy) * this.viewport.scale < 2) return;
      interaction.moved = true;
      this.beginEdit();
    }

    // Магнитная привязка: ищем ближайшую пару snap-точек
    for (const item of interaction.elements) {
      const target = this.doc.elements.find((el) => el._id === item.id);
      if (!target) continue;
      Object.assign(target, cloneJSON(item.data));
    }

    // Snap-точки перетаскиваемых элементов
    const dragPts = [];
    for (const item of interaction.elements) {
      const target = this.doc.elements.find((el) => el._id === item.id);
      if (!target) continue;
      const b = getElementBounds(target);
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      // Углы и центр
      dragPts.push(
        { x: b.x + dx, y: b.y + dy, type: 'endpoint' },
        { x: (b.x + b.w) + dx, y: b.y + dy, type: 'endpoint' },
        { x: b.x + dx, y: (b.y + b.h) + dy, type: 'endpoint' },
        { x: (b.x + b.w) + dx, y: (b.y + b.h) + dy, type: 'endpoint' },
        { x: cx + dx, y: cy + dy, type: 'center' },
      );
    }
    // Snap-точки для pins
    for (const item of interaction.pins) {
      dragPts.push({ x: item.x + dx, y: item.y + dy, type: 'pin' });
    }

    const candidates = this.getSnapCandidates(
      new Set(interaction.elements.map(i => i.id))
    );
    const opts = this.snapOptions;
    const tolWorld = 9 / Math.max(0.0001, this.viewport.scale);
    let bestDx = 0;
    let bestDy = 0;
    let bestDist = Infinity;

    for (const dp of dragPts) {
      for (const c of candidates) {
        if (!opts[c.type]) continue;
        const d = Math.hypot(dp.x - c.x, dp.y - c.y);
        if (d < tolWorld && d < bestDist) {
          bestDist = d;
          bestDx = c.x - dp.x;
          bestDy = c.y - dp.y;
        }
      }
    }

    if (bestDist < Infinity) {
      dx += bestDx;
      dy += bestDy;
      this.snapIndicator = { x: snapped.x + bestDx, y: snapped.y + bestDy, type: 'midpoint' };
    } else {
      this.snapIndicator = snapped.snapped && snapped.type !== 'grid'
        ? { x: snapped.x, y: snapped.y, type: snapped.type }
        : null;
    }

    for (const item of interaction.elements) {
      const target = this.doc.elements.find((el) => el._id === item.id);
      if (!target) continue;
      translateElement(target, dx, dy);
    }
    for (const item of interaction.pins) {
      const pin = this.doc.getPin(item.name);
      if (!pin) continue;
      pin.x = item.x + dx;
      pin.y = item.y + dy;
    }
    if (this.options.onChange) this.options.onChange();
  }

  updateResize(interaction, snapped) {
    const target = this.doc.elements.find((el) => el._id === interaction.elementId);
    if (!target) return;
    if (!interaction.moved) {
      const d = Math.hypot(snapped.x - interaction.startWorld.x, snapped.y - interaction.startWorld.y);
      if (d * this.viewport.scale < 1) return;
      interaction.moved = true;
      this.beginEdit();
    }
    this.resizeElementFromHandle(target, interaction.startEl, interaction.handle, snapped);
    if (this.options.onChange) this.options.onChange();
  }

  resizeElementFromHandle(target, startEl, handle, worldPoint) {
    if (startEl.type === 'path') return;
    const rot = toFiniteNumber(startEl.rotation, 0);
    const oldB = getElementBounds(startEl);
    if (oldB.w <= 0 || oldB.h <= 0) return;
    const center = { x: oldB.x + oldB.w / 2, y: oldB.y + oldB.h / 2 };
    const local = rotatePoint(worldPoint.x, worldPoint.y, center.x, center.y, -rot);
    let left = oldB.x;
    let top = oldB.y;
    let right = oldB.x + oldB.w;
    let bottom = oldB.y + oldB.h;
    if (handle.includes('e')) right = Math.max(left + 0.5, local.x);
    if (handle.includes('w')) left = Math.min(right - 0.5, local.x);
    if (handle.includes('s')) bottom = Math.max(top + 0.5, local.y);
    if (handle.includes('n')) top = Math.min(bottom - 0.5, local.y);
    const newB = { x: left, y: top, w: right - left, h: bottom - top };
    const sx = oldB.w ? newB.w / oldB.w : 1;
    const sy = oldB.h ? newB.h / oldB.h : 1;
    const mapX = (x) => newB.x + (x - oldB.x) * sx;
    const mapY = (y) => newB.y + (y - oldB.y) * sy;
    const scaled = cloneJSON(startEl);

    if (scaled.type === 'line') {
      scaled.x1 = mapX(scaled.x1);
      scaled.y1 = mapY(scaled.y1);
      scaled.x2 = mapX(scaled.x2);
      scaled.y2 = mapY(scaled.y2);
    } else if (scaled.type === 'rect') {
      const x = mapX(scaled.x);
      const y = mapY(scaled.y);
      scaled.x = Math.min(x, x + scaled.w * sx);
      scaled.y = Math.min(y, y + scaled.h * sy);
      scaled.w = Math.abs(scaled.w * sx);
      scaled.h = Math.abs(scaled.h * sy);
    } else if (scaled.type === 'circle') {
      scaled.cx = newB.x + newB.w / 2;
      scaled.cy = newB.y + newB.h / 2;
      scaled.r = Math.max(0.5, Math.max(newB.w, newB.h) / 2);
    } else if (scaled.type === 'ellipse') {
      scaled.cx = newB.x + newB.w / 2;
      scaled.cy = newB.y + newB.h / 2;
      scaled.rx = Math.max(0.5, newB.w / 2);
      scaled.ry = Math.max(0.5, newB.h / 2);
    } else if (scaled.type === 'polyline' || scaled.type === 'polygon') {
      scaled.points = (scaled.points || []).map((pt) => ({ x: mapX(pt.x), y: mapY(pt.y) }));
    } else if (scaled.type === 'text') {
      scaled.x = mapX(scaled.x);
      scaled.y = mapY(scaled.y);
      scaled.size = Math.max(1, scaled.size * sy);
    }

    // Компенсация: противоположная сторона/угол остаётся на месте
    const anchor = { x: oldB.x + oldB.w / 2, y: oldB.y + oldB.h / 2 };
    if (handle.includes('w')) anchor.x = oldB.x + oldB.w;
    else if (handle.includes('e')) anchor.x = oldB.x;
    if (handle.includes('n')) anchor.y = oldB.y + oldB.h;
    else if (handle.includes('s')) anchor.y = oldB.y;
    const oldAnchorWorld = rotatePoint(anchor.x, anchor.y, center.x, center.y, rot);
    const newCenter = { x: newB.x + newB.w / 2, y: newB.y + newB.h / 2 };
    const newAnchorWorld = rotatePoint(anchor.x, anchor.y, newCenter.x, newCenter.y, rot);
    translateElement(scaled, oldAnchorWorld.x - newAnchorWorld.x, oldAnchorWorld.y - newAnchorWorld.y);
    Object.assign(target, scaled);
  }

  updateRotate(interaction, snapped) {
    if (!interaction.moved) {
      interaction.moved = true;
      this.beginEdit();
    }
    const angle = Math.atan2(snapped.y - interaction.center.y, snapped.x - interaction.center.x);
    let deltaDeg = ((angle - interaction.startAngle) * 180) / Math.PI;
    if (deltaDeg > 180) deltaDeg -= 360;
    if (deltaDeg < -180) deltaDeg += 360;
    if (this._shiftKey) deltaDeg = Math.round(deltaDeg / ROTATE_SNAP_DEG) * ROTATE_SNAP_DEG;
    for (const item of interaction.elements) {
      const target = this.doc.elements.find((el) => el._id === item.id);
      if (!target) continue;
      const clone = cloneJSON(item.data);
      const c = getElementCenter(clone);
      const nc = rotatePoint(c.x, c.y, interaction.center.x, interaction.center.y, deltaDeg);
      Object.assign(target, clone);
      setElementCenter(target, nc.x, nc.y);
      target.rotation = toFiniteNumber(clone.rotation, 0) + deltaDeg;
    }
    if (this.options.onChange) this.options.onChange();
  }

  updatePinDrag(interaction, snapped) {
    const pin = this.doc.getPin(interaction.name);
    if (!pin) return;
    if (!interaction.moved) {
      interaction.moved = true;
      this.beginEdit();
    }
    pin.x = interaction.startPin.x + (snapped.x - interaction.startWorld.x);
    pin.y = interaction.startPin.y + (snapped.y - interaction.startWorld.y);
    if (this.options.onChange) this.options.onChange();
  }

  updatePinLabelDrag(interaction, world) {
    const pin = this.doc.getPin(interaction.name);
    if (!pin) return;
    if (!interaction.moved) {
      interaction.moved = true;
      this.beginEdit();
    }
    pin.labelDx = interaction.startOffset.x + (world.x - interaction.startWorld.x);
    pin.labelDy = interaction.startOffset.y + (world.y - interaction.startWorld.y);
    if (this.options.onChange) this.options.onChange();
  }

  updateBcoLabelDrag(interaction, snapped) {
    if (!interaction.moved) {
      interaction.moved = true;
      this.beginEdit();
    }
    const dx = snapped.x - interaction.startWorld.x;
    const dy = snapped.y - interaction.startWorld.y;
    this.doc.labelX = interaction.startOffsetX + dx;
    this.doc.labelY = interaction.startOffsetY + dy;
    if (this.options.onChange) this.options.onChange();
  }

  updateMarquee(interaction, world) {
    interaction.current = { x: world.x, y: world.y };
    const x = Math.min(interaction.start.x, world.x);
    const y = Math.min(interaction.start.y, world.y);
    this.marquee = {
      x,
      y,
      w: Math.abs(world.x - interaction.start.x),
      h: Math.abs(world.y - interaction.start.y),
    };
  }

  handlePointerUp() {
    const interaction = this.interaction;
    if (!interaction) {
      this.scheduleRender();
      return;
    }
    if (interaction.mode === 'pan') {
      this.interaction = null;
      this.updateCursor();
      this.scheduleRender();
      return;
    }
    if (interaction.mode === 'freehand') {
      this.finishFreehand();
      return;
    }
    if (interaction.mode === 'marquee') {
      this.applyMarquee(interaction);
      this.interaction = null;
      this.marquee = null;
      this.updateCursor();
      this.scheduleRender();
      return;
    }
    if (interaction.moved) {
      if (this.options.onChange) this.options.onChange();
    }
    this.interaction = null;
    this.updateCursor();
    this.scheduleRender();
  }

  applyMarquee(interaction) {
    const rect = this.marquee;
    if (!rect) return;
    const elements = new Set(interaction.additive ? interaction.baseElements : []);
    const pins = new Set(interaction.additive ? interaction.basePins : []);
    if (rect.w > 0.001 || rect.h > 0.001) {
      for (const el of this.doc.elements) {
        const b = getElementAABB(el);
        if (rectsIntersect(b, rect)) elements.add(el._id);
      }
      for (const pin of this.doc.pins) {
        if (pointInRect(pin.x, pin.y, rect)) pins.add(String(pin.name));
      }
    }
    this.selection.elements = elements;
    this.selection.pins = pins;
    this.notifySelection();
  }

  handleWheel(event) {
    event.preventDefault();
    const p = this.getPointer(event);
    const factor = Math.exp(-event.deltaY * 0.0015);
    this.zoomAt(p.x, p.y, factor);
  }

  handleDoubleClick(event) {
    if (this.tool === 'polyline') {
      event.preventDefault();
      this.finishPolyline();
    }
  }

  setShiftKey(value) {
    this._shiftKey = !!value;
  }

  // -------------------------------------------------------------------------
  // Операции редактирования
  // -------------------------------------------------------------------------

  deleteSelection() {
    if (!this.selection.elements.size && !this.selection.pins.size) return;
    this.beginEdit();
    const elementIds = new Set(this.selection.elements);
    const pinNames = new Set(Array.from(this.selection.pins).map(String));
    this.doc.elements = this.doc.elements.filter((el) => !elementIds.has(el._id));
    this.doc.pins = this.doc.pins.filter((p) => !pinNames.has(String(p.name)));
    this.selection = { elements: new Set(), pins: new Set() };
    this.commitEdit();
  }

  copySelection() {
    const els = this.getSelectedElements();
    if (!els.length) return;
    this.clipboard = cloneJSON(els);
  }

  pasteClipboard() {
    if (!this.clipboard || !this.clipboard.length) return;
    const offset = Math.max(1, this.snapStep) * 2;
    this.beginEdit();
    const created = [];
    for (const raw of this.clipboard) {
      const el = cloneJSON(raw);
      el._id = makeSymbolId('el');
      translateElement(el, offset, offset);
      this.doc.elements.push(el);
      created.push(el._id);
    }
    this.selection.elements = new Set(created);
    this.selection.pins = new Set();
    this.commitEdit();
  }

  duplicateSelection() {
    this.copySelection();
    this.pasteClipboard();
  }

  moveSelectionBy(dx, dy) {
    if (!this.selection.elements.size && !this.selection.pins.size) return;
    this.beginEdit();
    for (const el of this.getSelectedElements()) translateElement(el, dx, dy);
    for (const pin of this.getSelectedPins()) {
      pin.x += dx;
      pin.y += dy;
    }
    this.commitEdit();
  }

  bringSelectionToFront() {
    if (!this.selection.elements.size) return;
    this.beginEdit();
    const selected = this.doc.elements.filter((el) => this.selection.elements.has(el._id));
    const rest = this.doc.elements.filter((el) => !this.selection.elements.has(el._id));
    this.doc.elements = [...rest, ...selected];
    this.commitEdit();
  }

  sendSelectionToBack() {
    if (!this.selection.elements.size) return;
    this.beginEdit();
    const selected = this.doc.elements.filter((el) => this.selection.elements.has(el._id));
    const rest = this.doc.elements.filter((el) => !this.selection.elements.has(el._id));
    this.doc.elements = [...selected, ...rest];
    this.commitEdit();
  }

  // -------------------------------------------------------------------------
  // Рендер
  // -------------------------------------------------------------------------

  render() {
    if (this.destroyed) return;
    const ctx = this.ctx;
    const dark = this.dark;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.fillStyle = dark ? '#1b1b1d' : '#ffffff';
    ctx.fillRect(0, 0, this.width, this.height);

    const scale = this.viewport.scale || 1;
    ctx.save();
    ctx.translate(this.viewport.offsetX, this.viewport.offsetY);
    ctx.scale(scale, scale);
    this.drawGrid(ctx);
    drawComponentElements(ctx, this.doc.elements, {
      stroke: dark ? '#e2e8f0' : '#0f172a',
    });
    if (this.temp) {
      drawComponentElements(ctx, [this.temp], {
        stroke: '#60a5fa',
      });
    }
    this.drawSelection(ctx);
    ctx.restore();

    this.drawViewBox(ctx);
    this.drawPins(ctx);
    if (this.showBcoLabel) this.drawBcoLabel(ctx);
    this.drawSnapHelpers(ctx);
    this.drawMarquee(ctx);
    this.drawSnapIndicator(ctx);
  }

  drawGrid(ctx) {
    if (!this.showGrid) return;
    const scale = this.viewport.scale || 1;
    let step = this.gridStep;
    if (!(step > 0)) return;
    while (step * scale < 8) step *= 5;
    // Мировые координаты видимой области (до трансформации)
    const offsetX = this.viewport.offsetX;
    const offsetY = this.viewport.offsetY;
    const topLeftX = -offsetX / scale;
    const topLeftY = -offsetY / scale;
    const bottomRightX = (this.width - offsetX) / scale;
    const bottomRightY = (this.height - offsetY) / scale;
    const startX = Math.floor(topLeftX / step) * step;
    const endX = Math.ceil(bottomRightX / step) * step;
    const startY = Math.floor(topLeftY / step) * step;
    const endY = Math.ceil(bottomRightY / step) * step;

    ctx.save();
    ctx.lineWidth = 1 / scale;
    ctx.strokeStyle = this.dark ? 'rgba(148,163,184,0.10)' : 'rgba(15,23,42,0.07)';
    ctx.beginPath();
    // Вертикальные — мировые координаты
    for (let x = startX; x <= endX; x += step) {
      ctx.moveTo(x, topLeftY);
      ctx.lineTo(x, bottomRightY);
    }
    // Горизонтальные — мировые координаты
    for (let y = startY; y <= endY; y += step) {
      ctx.moveTo(startX, y);
      ctx.lineTo(endX, y);
    }
    ctx.stroke();

    // Оси
    ctx.strokeStyle = this.dark ? 'rgba(96,165,250,0.45)' : 'rgba(37,99,235,0.28)';
    ctx.lineWidth = 1.2 / scale;
    ctx.beginPath();
    ctx.moveTo(0, topLeftY);
    ctx.lineTo(0, bottomRightY);
    ctx.moveTo(startX, 0);
    ctx.lineTo(endX, 0);
    ctx.stroke();
    ctx.restore();
  }

  drawViewBox(ctx) {
    if (!this.showViewBox) return;
    const vb = this.doc.getEffectiveViewBox();
    const p1 = this.worldToScreen(vb.x, vb.y);
    const p2 = this.worldToScreen(vb.x + vb.w, vb.y + vb.h);
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = this.dark ? 'rgba(148,163,184,0.5)' : 'rgba(100,116,139,0.45)';
    ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
    ctx.restore();
  }

  drawPins(ctx) {
    const scale = this.viewport.scale || 1;
    const selected = this.selection.pins;
    for (const pin of this.doc.pins) {
      const s = this.worldToScreen(pin.x, pin.y);
      const isSel = selected.has(String(pin.name));
      ctx.save();
      ctx.beginPath();
      ctx.arc(s.x, s.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = this.dark ? '#1b1b1d' : '#ffffff';
      ctx.fill();
      ctx.lineWidth = isSel ? 2 : 1.5;
      ctx.strokeStyle = isSel ? '#f59e0b' : '#2563eb';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(s.x, s.y, 1.6, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? '#f59e0b' : '#2563eb';
      ctx.fill();

      const lx = s.x + toFiniteNumber(pin.labelDx, 0) * scale;
      const ly = s.y + toFiniteNumber(pin.labelDy, -12) * scale;
      if (isSel) {
        ctx.beginPath();
        ctx.arc(lx, ly, 7, 0, Math.PI * 2);
        ctx.setLineDash([2, 2]);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const label = String(pin.name);
      ctx.font = `600 ${12 * scale}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      // Светлая обводка для читаемости на любом фоне
      ctx.lineWidth = 2.5 * scale;
      ctx.strokeStyle = this.dark ? '#1b1b1d' : '#ffffff';
      ctx.strokeText(label, lx, ly);
      ctx.fillStyle = isSel ? '#f59e0b' : (this.dark ? '#bfdbfe' : '#1d4ed8');
      ctx.fillText(label, lx, ly);
      ctx.restore();
    }
  }

  drawBcoLabel(ctx) {
    const scale = this.viewport.scale || 1;
    const doc = this.doc;
    if (!doc) return;

    const prefix = doc.prefix || '';
    if (!prefix) return;

    const vb = doc.getEffectiveViewBox();
    const centerX = vb.x + vb.w / 2;
    const centerY = vb.y + vb.h / 2;
    const labelX = doc.labelX || 0;
    const labelY = doc.labelY || 30;

    // Конвертируем мировые координаты в экранные
    const s = this.worldToScreen(centerX, centerY);
    const labelScreenX = s.x + labelX * scale;
    const labelScreenY = s.y + labelY * scale;
    const fontSize = 15; // чуть больше чем пины (12px)

    ctx.save();
    ctx.font = `700 ${fontSize}px "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const text = `${prefix}1`;
    const x = labelScreenX;
    const y = labelScreenY;

    // Тень/обводка для читаемости
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = this.dark ? '#1b1b1d' : '#ffffff';
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);

    // Цвет — акцентный (жёлто-оранжевый для видимости)
    ctx.fillStyle = '#f59e0b';
    ctx.fillText(text, x, y);

    // Рамка-хендл вокруг метки
    const metrics = ctx.measureText(text);
    const tw = metrics.width;
    const th = fontSize;
    const pad = 6;
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.strokeRect(x - tw / 2 - pad, y - th / 2 - pad, tw + pad * 2, th + pad * 2);
    ctx.setLineDash([]);

    // Маленькая точка на позиции labelY
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();

    ctx.restore();
  }

  drawSelection(ctx) {
    const scale = this.viewport.scale || 1;
    const els = this.getSelectedElements();
    ctx.save();
    ctx.lineWidth = 1 / scale;
    ctx.strokeStyle = '#2196f3';
    ctx.setLineDash([4 / scale, 3 / scale]);
    for (const el of els) {
      const b = getElementAABB(el);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    }
    ctx.setLineDash([]);

    if (els.length) {
      const b = this.getSelectionAABB();
      if (!b) return;
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      if (this.canResizeSelection()) {
        const size = 8 / scale;
        const corners = [
          { x: b.x, y: b.y },
          { x: cx, y: b.y },
          { x: b.x + b.w, y: b.y },
          { x: b.x + b.w, y: cy },
          { x: b.x + b.w, y: b.y + b.h },
          { x: cx, y: b.y + b.h },
          { x: b.x, y: b.y + b.h },
          { x: b.x, y: cy },
        ];
        for (const h of corners) {
          ctx.fillStyle = this.dark ? '#1b1b1d' : '#ffffff';
          ctx.strokeStyle = '#2196f3';
          ctx.lineWidth = 1 / scale;
          ctx.fillRect(h.x - size / 2, h.y - size / 2, size, size);
          ctx.strokeRect(h.x - size / 2, h.y - size / 2, size, size);
        }
      }
      // Ручка поворота
      const top = { x: cx, y: b.y };
      const rotate = { x: cx, y: b.y - ROTATE_OFFSET / scale };
      ctx.strokeStyle = '#2196f3';
      ctx.lineWidth = 1 / scale;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y - 4 / scale);
      ctx.lineTo(rotate.x, rotate.y + 5 / scale);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rotate.x, rotate.y, 5 / scale, 0, Math.PI * 2);
      ctx.fillStyle = '#2196f3';
      ctx.fill();
      ctx.strokeStyle = '#2196f3';
      ctx.stroke();
    }
    ctx.restore();
  }

  drawMarquee(ctx) {
    if (!this.marquee) return;
    const scale = this.viewport.scale || 1;
    const p1 = this.worldToScreen(this.marquee.x, this.marquee.y);
    const p2 = this.worldToScreen(this.marquee.x + this.marquee.w, this.marquee.y + this.marquee.h);
    ctx.save();
    ctx.fillStyle = 'rgba(37,99,235,0.08)';
    ctx.strokeStyle = 'rgba(37,99,235,0.7)';
    ctx.lineWidth = 1 / scale;
    ctx.setLineDash([4 / scale, 3 / scale]);
    ctx.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
    ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
    ctx.restore();
  }

  drawSnapIndicator(ctx) {
    if (!this.snapIndicator || this.interaction) return;
    const type = this.snapIndicator.type;
    if (!type || type === 'grid') return;
    const s = this.worldToScreen(this.snapIndicator.x, this.snapIndicator.y);
    ctx.save();
    ctx.strokeStyle = '#f59e0b';
    ctx.fillStyle = this.dark ? '#1b1b1d' : '#ffffff';
    ctx.lineWidth = 1.5;
    if (type === 'endpoint') {
      ctx.beginPath();
      ctx.rect(s.x - 4, s.y - 4, 8, 8);
      ctx.fill();
      ctx.stroke();
    } else if (type === 'midpoint') {
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - 5);
      ctx.lineTo(s.x + 5, s.y);
      ctx.lineTo(s.x, s.y + 5);
      ctx.lineTo(s.x - 5, s.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (type === 'center') {
      ctx.beginPath();
      ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (type === 'intersection') {
      ctx.beginPath();
      ctx.moveTo(s.x - 4, s.y - 4);
      ctx.lineTo(s.x + 4, s.y + 4);
      ctx.moveTo(s.x + 4, s.y - 4);
      ctx.lineTo(s.x - 4, s.y + 4);
      ctx.stroke();
    } else if (type === 'pin') {
      ctx.beginPath();
      ctx.arc(s.x, s.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(s.x, s.y, 1.5, 0, Math.PI * 2);
      ctx.fillStyle = '#f59e0b';
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.rect(s.x - 3, s.y - 3, 6, 6);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Визуальные хелперы: линии привязки, подсветка целей, маркеры
  // -------------------------------------------------------------------------

  drawSnapHelpers(ctx) {
    const scale = this.viewport.scale || 1;
    const helper = this.snapHelperLine;
    if (!helper) return;

    ctx.save();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1 / scale;
    ctx.setLineDash([3 / scale, 3 / scale]);

    // Линия от начальной точки к текущей позиции курсора
    if (helper.from && helper.to) {
      ctx.beginPath();
      ctx.moveTo(helper.from.x, helper.from.y);
      ctx.lineTo(helper.to.x, helper.to.y);
      ctx.stroke();
    }

    ctx.setLineDash([]);

    // Подсветка элемента-цели при примагничивании
    if (this.snapHelperHighlight) {
      const b = getElementAABB(this.snapHelperHighlight);
      const size = 3 / scale;
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5 / scale;
      ctx.setLineDash([2 / scale, 2 / scale]);
      ctx.strokeRect(b.x - size, b.y - size, b.w + size * 2, b.h + size * 2);
      ctx.setLineDash([]);

      // Точки привязки на элементе-цели
      const snapPts = this.snapHelperHighlight.getSnapPoints ? this.snapHelperHighlight.getSnapPoints() : [];
      for (const pt of snapPts) {
        const s = this.worldToScreen(pt.x, pt.y);
        ctx.beginPath();
        ctx.arc(s.x, s.y, 4 / scale, 0, Math.PI * 2);
        ctx.fillStyle = '#f59e0b';
        ctx.fill();
        ctx.strokeStyle = this.dark ? '#1b1b1d' : '#ffffff';
        ctx.lineWidth = 1 / scale;
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Обновление визуальных хелперов
  // -------------------------------------------------------------------------

  updateSnapHelpers(world) {
    if (this.pending && this.temp) {
      // Линия-хелпер при рисовании примитивов
      this.snapHelperLine = {
        from: { x: this.pending.x, y: this.pending.y },
        to: { x: world.x, y: world.y },
      };
      this.snapHelperHighlight = null;
    } else if (this.polyPoints && this.temp) {
      // Линия-хелпер при рисовании ломаной
      const last = this.polyPoints[this.polyPoints.length - 1];
      this.snapHelperLine = {
        from: { x: last.x, y: last.y },
        to: { x: world.x, y: world.y },
      };
      this.snapHelperHighlight = null;
    } else if (this.interaction && this.interaction.mode === 'move') {
      // Поиск ближайшей snap-точки для подсветки
      const dragIds = this.interaction.elements.map(e => e.id);
      const candidates = this.getSnapCandidates(new Set(dragIds));
      const opts = this.snapOptions;
      const tolWorld = 9 / Math.max(0.0001, this.viewport.scale);

      // Snap-точки перетаскиваемых элементов
      const dragPts = [];
      for (const item of this.interaction.elements) {
        const target = this.doc.elements.find((el) => el._id === item.id);
        if (!target) continue;
        const b = getElementBounds(target);
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        dragPts.push(
          { x: item.data.x, y: item.data.y, type: 'endpoint' },
          { x: (b.x + b.w), y: item.data.y, type: 'endpoint' },
          { x: item.data.x, y: (b.y + b.h), type: 'endpoint' },
          { x: (b.x + b.w), y: (b.y + b.h), type: 'endpoint' },
          { x: cx, y: cy, type: 'center' },
        );
      }

      let bestDist = Infinity;
      let bestTarget = null;
      for (const dp of dragPts) {
        for (const c of candidates) {
          if (!opts[c.type]) continue;
          const d = Math.hypot(dp.x - c.x, dp.y - c.y);
          if (d < tolWorld && d < bestDist) {
            bestDist = d;
            // Найти элемент-цель
            const allShapes = this.doc.elements;
            for (const shape of allShapes) {
              if (dragIds.includes(shape._id)) continue;
              const sb = getElementAABB(shape);
              if (Math.abs(c.x - (sb.x + sb.w / 2)) < sb.w && Math.abs(c.y - (sb.y + sb.h / 2)) < sb.h) {
                bestTarget = shape;
                break;
              }
            }
          }
        }
      }
      this.snapHelperHighlight = bestTarget;
      this.snapHelperLine = null;
    } else {
      this.snapHelperLine = null;
      this.snapHelperHighlight = null;
    }
  }

  // -------------------------------------------------------------------------
  // Сброс хелперов
  // -------------------------------------------------------------------------

  clearSnapHelpers() {
    this.snapHelperLine = null;
    this.snapHelperHighlight = null;
  }
}
