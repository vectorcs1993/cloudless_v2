// ============================================================================
// CanvasRenderer.js — отрисовка схемы в Canvas2D
//  • сетка и оси
//  • провода под компонентами
//  • примитивы и электрические компоненты
//  • выделение, ручки, preview, ghost, привязки
// ============================================================================

import { getHandlesForShape, getPrefixHandle, getPinLabelHandles, routeWirePoints, MARKING_HANDLE_SIZE, MARKING_HANDLE_GAP, pointInWorldBox, SELECT_COLOR, HOVER_COLOR } from './ShapeLibrary.js';
import { getDefinition, drawComponentElements, getElements } from './ComponentLibrary.js';
import { computeLabelLayout, hitTestLabels } from './WireLabelLayout.js';
import { getWireFullNumber, computeJunctionDots } from './WireGraph.js';

function isDarkColor(color) {
  if (!color || color === 'none') return false;
  let hex = String(color).replace('#', '').trim();
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  if (hex.length !== 6) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return false;
  return 0.299 * r + 0.587 * g + 0.114 * b < 110;
}

const COLORS = {
  light: {
    background: '#ffffff',
    grid: '#e8edf3',
    gridMajor: '#d5dee8',
    axes: '#b0bac5',
    text: '#64748b',
  },
  dark: {
    background: '#1e1e1e',
    grid: '#2a2f36',
    gridMajor: '#363d46',
    axes: '#55606b',
    text: '#94a3b8',
  },
};

export class CanvasRenderer {
  constructor(canvas, layers, options) {
    this.canvas = canvas;
    this.layers = layers;
    this.options = options;
    this.selectedElements = [];
    this.hoveredElement = null;
    this.previewShape = null;
    this.snapPoint = null;
    this.selectionRect = null;
    this.ghost = null;
    this.wirePreview = null;
    // Последняя раскладка подписей номеров проводов (экранные координаты)
    this.wireLabels = [];
    this.wireLabelHandles = [];
    // Подсветка конкретной точки изгиба: { shapeId, waypointIndex }
    this.waypointHighlight = null;
    // Подсветка сегмента провода под курсором: { shape, segIndex }
    this.hoveredSegment = null;
    // Подсветка точки изгиба под курсором: { wireId, waypointIndex }
    this.waypointHover = null;
    // Ручки перетаскивания концов провода: [{ wireId, endpointIndex, worldPos, hitBox }]
    this._endpointHandles = [];
  }

  // Состояние подсистемы нумерации (ref)
  get wireNumberingState() {
    return this.options.wireNumbering?.value || null;
  }

  get deviceNumberingState() {
    return this.options.deviceNumbering?.value || null;
  }

  get scale() {
    return this.options.scale.value || 1;
  }

  get dpr() {
    return window.devicePixelRatio || 1;
  }

  isDark() {
    return !!this.options.darkTheme?.value;
  }

  // -------------------------------------------------------------------------
  // Публичные сеттеры
  // -------------------------------------------------------------------------
  setSelectedElements(shapes) {
    this.selectedElements = Array.isArray(shapes) ? shapes : shapes ? [shapes] : [];
  }

  setHovered(shape) {
    this.hoveredElement = shape || null;
  }

  setPreviewShape(shape) {
    this.previewShape = shape || null;
  }

  setSnapPoint(point) {
    this.snapPoint = point || null;
  }

  setGhost(ghost) {
    this.ghost = ghost || null;
  }

  setWirePreview(preview) {
    this.wirePreview = preview || null;
  }

  setWaypointHighlight(highlight) {
    this.waypointHighlight = highlight || null;
  }

  getWaypointHighlight() {
    return this.waypointHighlight;
  }

  setHoveredSegment(segment) {
    this.hoveredSegment = segment || null;
  }

  setWaypointHover(hover) {
    this.waypointHover = hover || null;
  }

  startSelectionRect(x, y) {
    this.selectionRect = { startX: x, startY: y, endX: x, endY: y };
  }

  updateSelectionRect(x, y) {
    if (!this.selectionRect) return;
    this.selectionRect.endX = x;
    this.selectionRect.endY = y;
  }

  endSelectionRect() {
    this.selectionRect = null;
  }

  // -------------------------------------------------------------------------
  // Координаты
  // -------------------------------------------------------------------------
  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.options.panX.value) / this.scale,
      y: (clientY - rect.top - this.options.panY.value) / this.scale,
    };
  }

  worldToScreen(worldX, worldY) {
    return {
      x: worldX * this.scale + this.options.panX.value,
      y: worldY * this.scale + this.options.panY.value,
    };
  }

  // -------------------------------------------------------------------------
  // Отрисовка
  // -------------------------------------------------------------------------
  draw() {
    const canvas = this.canvas;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = this.dpr;
    const pixelW = Math.max(1, Math.floor(rect.width * dpr));
    const pixelH = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const palette = this.isDark() ? COLORS.dark : COLORS.light;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, rect.width, rect.height);

    ctx.save();
    ctx.translate(this.options.panX.value, this.options.panY.value);
    ctx.scale(this.scale, this.scale);

    if (this.options.showGrid?.value) this.drawGrid(ctx, palette, rect);
    this.drawAxes(ctx, palette, rect);

    const visible = [];
    for (const layer of this.layers.value) {
      if (!layer.visible) continue;
      for (const shape of layer.elements) {
        if (shape.visible) visible.push(shape);
      }
    }

    // Провода — под компонентами
    for (const shape of visible) {
      if (shape.type !== 'wire') continue;
      this.safeDraw(ctx, shape);
    }
    for (const shape of visible) {
      if (shape.type === 'wire') continue;
      this.safeDraw(ctx, shape);
    }

    // Preview (рисование)
    if (this.previewShape) {
      try {
        this.previewShape.draw(ctx, this.scale, false, false, this.getStrokeOverride(this.previewShape), true, this.isDark());
      } catch (e) { /* ignore */ }
    }

    // Ghost компонента
    if (this.ghost) this.drawGhost(ctx);

    // Выделение
    for (const shape of this.selectedElements) {
      if (shape && shape.visible) this.drawSelection(ctx, shape);
    }

    // Ручки вершин на выделенных проводах
    this.drawWaypoints(ctx);

    // Ручки перетаскивания концов провода
    this._endpointHandles = this.drawWireEndpointHandles(ctx);

    // Подсветка сегмента под курсором
    this.drawHoveredSegment(ctx);

    // Автоматические узлы (branch points)
    this.drawJunctionDots(ctx);

    // Привязка
    if (this.snapPoint) this.drawSnapPoint(ctx);

    // Общие узлы
    this.drawCommonNodes(ctx);

    // Номера проводов — в мировых координатах (масштабируются как префикс)
    this.drawWireLabels(ctx);

    // Preview провода
    if (this.wirePreview) this.drawWirePreview(ctx);

    ctx.restore();

    // Рамка выделения — в экранных координатах
    if (this.selectionRect) this.drawSelectionRect(ctx);
  }

  // -------------------------------------------------------------------------
  // Номера проводов и общие узлы
  // -------------------------------------------------------------------------
  getVisibleShapes() {
    const visible = [];
    for (const layer of this.layers.value) {
      if (!layer.visible) continue;
      for (const shape of layer.elements) {
        if (shape.visible) visible.push(shape);
      }
    }
    return visible;
  }

  drawWireLabels(ctx) {
    const state = this.wireNumberingState;
    const settings = state?.settings;
    if (!settings || settings.showLabels === false) {
      this.wireLabels = [];
      return;
    }
    const wires = this.getVisibleShapes().filter(
      (shape) => shape.type === 'wire' && String(getWireFullNumber(shape)).trim()
    );
    if (!wires.length) {
      this.wireLabels = [];
      return;
    }
    const layout = computeLabelLayout(wires, {
      fontSize: settings.fontSize || 9,
    });
    const selectedIds = new Set(this.selectedElements.map((s) => s && s.id));
    // Единый цвет метки — как у самого провода (включая ховер)
    const wireColor = (shape) => {
      if (selectedIds.has(shape.id)) return '#2196f3';
      if (this.hoveredElement && this.hoveredElement.id === shape.id) return '#4fc3f7';
      const override = this.getStrokeOverride(shape);
      return override || shape.stroke || '#0f172a';
    };
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const label of layout) {
      const wire = wires.find((w) => w.id === label.wireId);
      if (!wire) continue;
      const hl = selectedIds.has(label.wireId) || (this.hoveredElement && this.hoveredElement.id === label.wireId);
      ctx.font = `${label.fontSize}px sans-serif`;
      ctx.fillStyle = wireColor(wire);
      if (label.rotation) {
        const rad = (label.rotation * Math.PI) / 180;
        ctx.save();
        ctx.translate(label.x, label.y);
        ctx.rotate(rad);
        ctx.fillText(label.text, 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(label.text, label.x, label.y);
      }
    }
    ctx.restore();
    this.wireLabels = layout;
    this.drawWireLabelHandles(ctx);
  }

  // Ручки маркировки провода — единый стиль: синий квадрат ниже текста
  drawWireLabelHandles(ctx) {
    this.wireLabelHandles = [];
    if (!this.wireLabels.length) return;
    const selectedIds = new Set(
      this.selectedElements.filter((s) => s && s.type === 'wire').map((s) => s.id)
    );
    if (!selectedIds.size) return;
    const size = MARKING_HANDLE_SIZE / this.scale;
    ctx.save();
    for (const label of this.wireLabels) {
      if (!selectedIds.has(label.wireId)) continue;
      const x = label.x;
      const y = label.y + label.height / 2 + size / 2 + MARKING_HANDLE_GAP / this.scale;
      const hitH = MARKING_HANDLE_SIZE / this.scale;
      this.wireLabelHandles.push({
        wireId: label.wireId,
        // Прямоугольный хитбокс: текст + квадрат ручки
        textHit: { x0: x - label.width / 2 - 1, y0: label.y - label.height / 2 - 1, x1: x + label.width / 2 + 1, y1: label.y + label.height / 2 + 1 },
        handleHit: { x0: x - hitH / 2 - 3, y0: y - hitH / 2 - 3, x1: x + hitH / 2 + 3, y1: y + hitH / 2 + 3 },
      });
      ctx.fillStyle = '#2196f3';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5 / this.scale;
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
      ctx.strokeRect(x - size / 2, y - size / 2, size, size);
    }
    ctx.restore();
  }

  drawCommonNodes(ctx) {
    const state = this.wireNumberingState;
    const nodes = state?.commonNodes;
    if (!Array.isArray(nodes) || !nodes.length) return;
    const r = 7 / this.scale;
    ctx.save();
    for (const node of nodes) {
      const x = Number(node.x) || 0;
      const y = Number(node.y) || 0;
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(234, 88, 12, 0.25)';
      ctx.fill();
      ctx.strokeStyle = '#ea580c';
      ctx.lineWidth = 1.6 / this.scale;
      ctx.stroke();
      if (node.name) {
        ctx.font = `${11 / this.scale}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#ea580c';
        ctx.fillText(node.name, x, y - r - 2 / this.scale);
      }
    }
    ctx.restore();
  }

  /** Подпись номера или её ручка под мировой точкой (перетаскивание / редактирование). */
  hitWireLabel(worldX, worldY) {
    for (const handle of this.wireLabelHandles || []) {
      if (pointInWorldBox(handle.handleHit, worldX, worldY) ||
        pointInWorldBox(handle.textHit, worldX, worldY)) {
        const label = this.wireLabels.find((l) => l.wireId === handle.wireId);
        if (label) return label;
      }
    }
    // Без выделения — захват по прямоугольнику самой подписи
    return hitTestLabels(this.wireLabels, worldX, worldY, 1);
  }

  getStrokeOverride(shape) {
    if (!this.isDark() || !shape) return null;
    if (shape.type === 'component' || shape.type === 'wire') return '#e5e7eb';
    return isDarkColor(shape.stroke) ? '#e5e7eb' : null;
  }

  /**
   * Вычислить подключённые выводы для компонента.
   */
  _computeConnectedPins(shape) {
    if (!shape || shape.type !== 'component') return [];
    const pins = [];
    const visible = this.getVisibleShapes();
    for (const s of visible) {
      if (!s || s.type !== 'wire') continue;
      for (const ref of [s.a, s.b]) {
        if (ref && ref.shapeId === shape.id) {
          const pinName = ref.pin !== undefined ? String(ref.pin) : ref.terminal !== undefined ? String(ref.terminal) : null;
          if (pinName && !pins.includes(pinName)) {
            pins.push(pinName);
          }
        }
      }
    }
    return pins;
  }

  safeDraw(ctx, shape) {
    const isSelected = this.selectedElements.some((s) => s && s.id === shape.id);
    const isHovered = this.hoveredElement && this.hoveredElement.id === shape.id;
    const showBco = shape?.type !== 'component' || this.deviceNumberingState?.settings?.showLabels !== false;

    // Вычисляем подключённые выводы для компонента
    if (shape && shape.type === 'component') {
      shape._connectedPins = this._computeConnectedPins(shape);
    }

    try {
      shape.draw(ctx, this.scale, isSelected, isHovered, this.getStrokeOverride(shape), showBco, this.isDark());
    } catch (e) {
      console.warn('Ошибка отрисовки фигуры', shape?.id, e);
    }
  }

  drawGrid(ctx, palette, rect) {
    const step = this.options.gridStep.value || 50;
    const left = -this.options.panX.value / this.scale;
    const top = -this.options.panY.value / this.scale;
    const right = left + rect.width / this.scale;
    const bottom = top + rect.height / this.scale;

    const startX = Math.floor(left / step) * step;
    const startY = Math.floor(top / step) * step;
    ctx.lineWidth = 1 / this.scale;

    for (let x = startX; x <= right; x += step) {
      const major = Math.round(x / step) % 5 === 0;
      ctx.strokeStyle = major ? palette.gridMajor : palette.grid;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
    }
    for (let y = startY; y <= bottom; y += step) {
      const major = Math.round(y / step) % 5 === 0;
      ctx.strokeStyle = major ? palette.gridMajor : palette.grid;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
    }
  }

  drawAxes(ctx, palette, rect) {
    const left = -this.options.panX.value / this.scale;
    const top = -this.options.panY.value / this.scale;
    const right = left + rect.width / this.scale;
    const bottom = top + rect.height / this.scale;
    ctx.strokeStyle = palette.axes;
    ctx.lineWidth = 1.2 / this.scale;
    ctx.beginPath();
    ctx.moveTo(left, 0);
    ctx.lineTo(right, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, top);
    ctx.lineTo(0, bottom);
    ctx.stroke();
  }

  drawSelection(ctx, shape) {
    const bounds = shape.getBounds();
    const center = shape.getCenter();

    // Линия (КОМПАС-3D): без рамки-ограждения, только 3 ручки —
    // два конца (квадраты) и середина (круг для перемещения)
    if (shape.type === 'line') {
      const handles = getHandlesForShape(shape, this.scale);
      const size = 8 / this.scale;
      for (const handle of handles) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#2196f3';
        ctx.lineWidth = 1 / this.scale;
        if (handle.name === 'mid') {
          ctx.beginPath();
          ctx.arc(handle.x, handle.y, size / 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillRect(handle.x - size / 2, handle.y - size / 2, size, size);
          ctx.strokeRect(handle.x - size / 2, handle.y - size / 2, size, size);
        }
      }
      return;
    }

    ctx.save();
    if (shape.rotation) {
      ctx.translate(center.x, center.y);
      ctx.rotate((shape.rotation * Math.PI) / 180);
      ctx.translate(-center.x, -center.y);
    }
    ctx.strokeStyle = '#2196f3';
    ctx.lineWidth = 1 / this.scale;
    ctx.setLineDash([4 / this.scale, 3 / this.scale]);
    ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
    ctx.setLineDash([]);
    ctx.restore();

    const handles = getHandlesForShape(shape, this.scale);
    if (!handles.length) return;
    const size = 8 / this.scale;

    // Линия к ручке поворота
    const rotHandle = handles.find((h) => h.name === 'rot');
    if (rotHandle) {
      const topCenter = {
        x: (bounds.x + bounds.width / 2),
        y: bounds.y,
      };
      const rotatedTop = shape.rotatePoint(topCenter.x, topCenter.y, center.x, center.y, shape.rotation);
      ctx.strokeStyle = '#2196f3';
      ctx.lineWidth = 1 / this.scale;
      ctx.beginPath();
      ctx.moveTo(rotatedTop.x, rotatedTop.y);
      ctx.lineTo(rotHandle.x, rotHandle.y);
      ctx.stroke();
    }

    for (const handle of handles) {
      ctx.fillStyle = handle.name === 'rot' ? '#2196f3' : '#ffffff';
      ctx.strokeStyle = '#2196f3';
      ctx.lineWidth = 1 / this.scale;
      if (handle.name === 'rot') {
        ctx.beginPath();
        ctx.arc(handle.x, handle.y, size / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillRect(handle.x - size / 2, handle.y - size / 2, size, size);
        ctx.strokeRect(handle.x - size / 2, handle.y - size / 2, size, size);
      }
    }

    // Ручка префикса и ручки подписей выводов — только при видимой маркировке аппаратов
    if (this.deviceNumberingState?.settings?.showLabels !== false && shape.labelVisible !== false) {
      this.drawPrefixHandle(ctx, shape);
      this.drawPinLabelHandles(ctx, shape);
    }
  }

  drawWaypoints(ctx) {
    // Собираем все junction dots для проверки наложения
    let junctionDots = [];
    try {
      junctionDots = computeJunctionDots(this.getVisibleShapes());
    } catch (e) {
      junctionDots = [];
    }
    const WP_HIDE_TOL = 12; // расстояние, при котором waypoint скрывается

    // Собираем ID выделенных проводов
    const selectedIds = new Set(this.selectedElements.filter((s) => s && s.type === 'wire').map((s) => s.id));

    // Сначала рисуем waypoints выделенных проводов
    for (const shape of this.selectedElements) {
      if (!shape || shape.type !== 'wire') continue;
      let pts = [];
      try {
        pts = shape.getPoints() || [];
      } catch (e) {
        pts = [];
      }
      if (pts.length < 2) continue;
      const size = 7 / this.scale;
      ctx.save();
      ctx.lineWidth = 1.5 / this.scale;
      for (let i = 1; i < pts.length - 1; i++) {
        this.drawSingleWaypoint(ctx, shape.id, i, pts[i], size, junctionDots, WP_HIDE_TOL, selectedIds);
      }
      ctx.restore();
    }

    // Затем рисуем hover waypoint (даже если провод не выделен)
    if (this.waypointHover) {
      const { wireId, waypointIndex } = this.waypointHover;
      // Ищем провод во всех слоях
      let shape = null;
      for (const layer of this.layers.value) {
        if (!layer.visible) continue;
        for (const s of layer.elements) {
          if (s && s.id === wireId) { shape = s; break; }
        }
        if (shape) break;
      }
      if (shape && shape.type === 'wire' && !selectedIds.has(wireId)) {
        let pts = [];
        try {
          pts = shape.getPoints() || [];
        } catch (e) {
          pts = [];
        }
        if (pts.length >= 2 && waypointIndex >= 0 && waypointIndex < pts.length - 1) {
          const size = (7 + 2) / this.scale; // чуть больше при hover
          ctx.save();
          ctx.lineWidth = 1.5 / this.scale;
          this.drawSingleWaypoint(ctx, wireId, waypointIndex, pts[waypointIndex], size, junctionDots, WP_HIDE_TOL, selectedIds, true);
          ctx.restore();
        }
      }
    }
  }

  drawSingleWaypoint(ctx, wireId, pointIndex, p, size, junctionDots, WP_HIDE_TOL, selectedIds, isHover = false) {
    // Скрываем waypoint, если он прижат к электрическому узлу
    for (const jd of junctionDots) {
      if (Math.hypot(jd.x - p.x, jd.y - p.y) < WP_HIDE_TOL) return;
    }
    const isSelected = selectedIds.has(wireId);
    const isHighlighted = this.waypointHighlight &&
      this.waypointHighlight.shapeId === wireId &&
      this.waypointHighlight.waypointIndex === pointIndex - 1;
    const isWaypointDrag = this.waypointHighlight &&
      this.waypointHighlight.shapeId === wireId;

    if (isHover && !isSelected) {
      ctx.fillStyle = '#fff3e0';
      ctx.strokeStyle = '#ff9800';
      ctx.lineWidth = 2 / this.scale;
    } else if (isHighlighted || isWaypointDrag) {
      ctx.fillStyle = '#2196f3';
      ctx.strokeStyle = '#1565c0';
      ctx.lineWidth = 1.5 / this.scale;
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#ff9800';
      ctx.lineWidth = 1.5 / this.scale;
    }
    ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size);
    ctx.strokeRect(p.x - size / 2, p.y - size / 2, size, size);
  }

  // -------------------------------------------------------------------------
  // Ручки перетаскивания концов провода
  // -------------------------------------------------------------------------

  /**
   * Нарисовать ручки для свободных концов провода (стиль waypoint — оранжевый квадрат).
   * Возвращает массив hit-зон для тестирования кликов.
   */
  drawWireEndpointHandles(ctx) {
    const selected = this.selectedElements;
    if (!selected.length) return [];

    const handleSize = 8 / this.scale;
    const hitSize = 14 / this.scale;
    const endpointHandles = [];

    ctx.save();

    for (const shape of selected) {
      if (shape.type !== 'wire') continue;

      // Проверяем оба конца провода
      for (let i = 0; i < 2; i++) {
        const ref = i === 0 ? shape.a : shape.b;
        // Рисуем ручку только для свободных концов (не привязанных к терминалу)
        if (!ref || ref.shapeId !== undefined && ref.shapeId !== null) continue;
        if (!Number.isFinite(ref.x) || !Number.isFinite(ref.y)) continue;

        // Получаем мировую позицию конца
        const pts = shape.getPoints();
        if (pts.length < 2) continue;
        const ep = i === 0 ? pts[0] : pts[pts.length - 1];

        // Определяем, hover-нут ли этот конец
        const isHovered = this.hoveredElement && this.hoveredElement.id === shape.id;

        // Оранжевый квадрат (как waypoint)
        ctx.fillStyle = isHovered ? '#2196f3' : '#ffffff';
        ctx.strokeStyle = isHovered ? '#1565c0' : '#ff9800';
        ctx.lineWidth = 1.5 / this.scale;
        ctx.fillRect(ep.x - handleSize / 2, ep.y - handleSize / 2, handleSize, handleSize);
        ctx.strokeRect(ep.x - handleSize / 2, ep.y - handleSize / 2, handleSize, handleSize);

        // Записываем hit-зону
        endpointHandles.push({
          wireId: shape.id,
          endpointIndex: i,
          worldPos: { x: ep.x, y: ep.y },
          hitBox: {
            x0: ep.x - hitSize / 2,
            y0: ep.y - hitSize / 2,
            x1: ep.x + hitSize / 2,
            y1: ep.y + hitSize / 2,
          },
        });
      }
    }

    ctx.restore();
    return endpointHandles;
  }

  /** Проверить, попал ли клик в ручку конца провода. */
  hitEndpointHandle(worldX, worldY) {
    for (const h of this._endpointHandles || []) {
      const b = h.hitBox;
      if (worldX >= b.x0 && worldX <= b.x1 && worldY >= b.y0 && worldY <= b.y1) {
        return h;
      }
    }
    return null;
  }

  // Подсветка сегмента провода под курсором
  drawHoveredSegment(ctx) {
    const hs = this.hoveredSegment;
    if (!hs || !hs.shape) return;
    let segs = [];
    try {
      segs = hs.shape.getSegments() || [];
    } catch (e) {
      segs = [];
    }
    const seg = segs[hs.segIndex];
    if (!seg) return;
    ctx.save();
    ctx.strokeStyle = '#ff9800';
    ctx.lineWidth = (hs.shape.strokeWidth || 2) + 3;
    ctx.globalAlpha = 0.45;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(seg.a.x, seg.a.y);
    ctx.lineTo(seg.b.x, seg.b.y);
    ctx.stroke();
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Отрисовка узлов — стиль ТЕРМИНАЛА (белый круг + цветная обводка)
  // -------------------------------------------------------------------------

  /**
   * Нарисовать узел в стиле терминала компонента.
   */
  drawJunctionDots(ctx) {
    let dots = [];
    try {
      dots = computeJunctionDots(this.getVisibleShapes());
    } catch (e) {
      dots = [];
    }
    if (!dots.length) return;

    const scale = this.scale;
    const hovered = this.hoveredElement;
    const selected = this.selectedElements;

    ctx.save();

    for (const d of dots) {
      const { x, y, wireColors, wireIds } = d;

      // Определяем, затронут ли узел ховером/выделением
      let active = false;
      if (hovered && wireIds.includes(hovered.id)) active = true;
      if (!active) {
        for (const sel of selected) {
          if (sel && sel.type === 'wire' && wireIds.includes(sel.id)) {
            active = true;
            break;
          }
        }
      }

      // Радиус как у терминала: 5 активный, 4 обычный (масштабируется вместе со схемой)
      const r = active ? 5 : 4;

      // Цвет обводки — цвет первого провода
      const strokeColor = wireColors && wireColors.length > 0 ? wireColors[0] : (this.isDark() ? '#94a3b8' : '#64748b');
      const selectColor = active ? '#2196f3' : strokeColor;

      // Белый круг (как терминал)
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      // Цветная обводка (как терминал)
      ctx.lineWidth = active ? 2 : 1.4;
      ctx.strokeStyle = selectColor;
      ctx.stroke();
    }

    ctx.restore();
  }

  drawSnapPoint(ctx) {
    const r = 6 / this.scale;
    ctx.save();
    ctx.strokeStyle = '#ff9800';
    ctx.fillStyle = 'rgba(255, 152, 0, 0.25)';
    ctx.lineWidth = 1.5 / this.scale;
    ctx.beginPath();
    ctx.arc(this.snapPoint.x, this.snapPoint.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(this.snapPoint.x - r * 1.6, this.snapPoint.y);
    ctx.lineTo(this.snapPoint.x + r * 1.6, this.snapPoint.y);
    ctx.moveTo(this.snapPoint.x, this.snapPoint.y - r * 1.6);
    ctx.lineTo(this.snapPoint.x, this.snapPoint.y + r * 1.6);
    ctx.stroke();
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Единая ручка маркировки — синий квадрат ниже текста
  // -------------------------------------------------------------------------
  drawMarkingHandle(ctx, x, y) {
    const size = MARKING_HANDLE_SIZE / this.scale;
    ctx.save();
    ctx.fillStyle = '#2196f3';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5 / this.scale;
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
    ctx.strokeRect(x - size / 2, y - size / 2, size, size);
    ctx.restore();
  }

  drawPrefixHandle(ctx, shape) {
    const prefixHandle = getPrefixHandle(shape, this.scale);
    if (!prefixHandle) return;
    this.drawMarkingHandle(ctx, prefixHandle.handleX, prefixHandle.handleY);
  }

  drawPinLabelHandles(ctx, shape) {
    const handles = getPinLabelHandles(shape, this.scale);
    for (const handle of handles) {
      this.drawMarkingHandle(ctx, handle.handleX, handle.handleY);
    }
  }

  drawSelectionRect(ctx) {
    const r = this.selectionRect;
    const x = Math.min(r.startX, r.endX);
    const y = Math.min(r.startY, r.endY);
    const w = Math.abs(r.endX - r.startX);
    const h = Math.abs(r.endY - r.startY);
    ctx.save();
    ctx.strokeStyle = '#2196f3';
    ctx.fillStyle = 'rgba(33, 150, 243, 0.08)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  drawGhost(ctx) {
    const def = getDefinition(this.ghost.type);
    if (!def) return;
    const vb = def.vb;
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.translate(this.ghost.x, this.ghost.y);
    ctx.fillStyle = 'rgba(37, 99, 235, 0.12)';
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 1.4 / this.scale;
    ctx.setLineDash([4 / this.scale, 3 / this.scale]);
    ctx.fillRect(vb.x, vb.y, vb.w, vb.h);
    ctx.strokeRect(vb.x, vb.y, vb.w, vb.h);
    ctx.setLineDash([]);
    drawComponentElements(ctx, getElements(this.ghost.type, false), {
      stroke: '#2563eb',
      strokeWidth: 2,
    });
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#2563eb';
    for (const t of def.terminals) {
      ctx.beginPath();
      ctx.arc(t.x, t.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  drawWirePreview(ctx) {
    const preview = this.wirePreview;
    if (!preview) return;
    const pts = Array.isArray(preview.points) && preview.points.length
      ? preview.points
      : (preview.from && preview.to ? routeWirePoints(preview.from, preview.to) : []);
    if (pts.length === 0) return;

    const scale = this.scale;
    ctx.save();

    if (pts.length >= 2) {
      // Основная линия маршрута
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2 / scale;
      ctx.setLineDash([6 / scale, 4 / scale]);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Зафиксированные кликами вершины
    const committed = Array.isArray(preview.commitPoints) ? preview.commitPoints : [];
    for (const p of committed) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.5 / scale, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 1.5 / scale;
      ctx.fill();
      ctx.stroke();
    }

    // Маркер конца / привязки
    const marker = preview.cursor || (pts.length ? pts[pts.length - 1] : null);
    if (marker) this.drawWireDraftMarker(ctx, marker, preview);
    ctx.restore();
  }

  // Маркер привязки при прокладке провода
  drawWireDraftMarker(ctx, point, preview) {
    const scale = this.scale;
    const snapKind = preview?.snapKind;
    const r = 6 / scale;
    ctx.save();
    if (snapKind === 'terminal') {
      // Квадрат — терминал компонента
      ctx.strokeStyle = '#16a34a';
      ctx.fillStyle = 'rgba(22, 163, 74, 0.18)';
      ctx.lineWidth = 2 / scale;
      ctx.beginPath();
      ctx.rect(point.x - r, point.y - r, r * 2, r * 2);
      ctx.fill();
      ctx.stroke();
    } else if (snapKind === 'wire') {
      // Ромб — подключение к существующему проводу (узел)
      ctx.strokeStyle = '#ea580c';
      ctx.fillStyle = 'rgba(234, 88, 12, 0.2)';
      ctx.lineWidth = 2 / scale;
      ctx.beginPath();
      ctx.moveTo(point.x, point.y - r);
      ctx.lineTo(point.x + r, point.y);
      ctx.lineTo(point.x, point.y + r);
      ctx.lineTo(point.x - r, point.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Крестик — сетка / свободная точка
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 1.6 / scale;
      ctx.beginPath();
      ctx.moveTo(point.x - r, point.y);
      ctx.lineTo(point.x + r, point.y);
      ctx.moveTo(point.x, point.y - r);
      ctx.lineTo(point.x, point.y + r);
      ctx.stroke();
    }
    ctx.restore();
  }
}
