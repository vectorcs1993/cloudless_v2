// ============================================================================
// InteractionManager.js — взаимодействие с холстом
//  • инструменты: select, line, rect, circle, ellipse, text, polyline, freehand, wire
//  • размещение компонентов из палитры (ghost)
//  • подключение терминалов проводами
//  • перемещение / изменение размера / поворот
//  • привязки (сетка, концы, центры, середины, терминалы, пересечения)
// ============================================================================

import {
  LineShape,
  RectangleShape,
  CircleShape,
  EllipseShape,
  TextShape,
  PolylineShape,
  FreehandShape,
  ComponentShape,
  WireShape,
  distToSegment,
  buildOrthogonalRoute,
  shiftRouteSegment,
  ROUTE_EPS,
  getPrefixHandle,
  getHandlesForShape,
  pointInWorldBox,
  getPinLabelHandles,
} from './ShapeLibrary.js';
import { computeAllNodes, addWaypointsForNodes } from './NodeManager.js';
import { routeOrthogonal, routeThrough, projectTerminalOutward, getTerminalEdge, computeStaggeredClearance } from './OrthogonalRouter.js';

const HANDLE_CURSORS = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  rot: 'grab',
  // Линия (КОМПАС): концы и середина
  p1: 'crosshair',
  p2: 'crosshair',
  mid: 'move',
};

export class InteractionManager {
  constructor(canvas, renderer, options, deps) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.options = options;
    this.deps = deps;

    this.dragging = false;
    this.dragStartWorld = null;
    this.dragItems = [];
    this.dragIds = [];
    this.dragMoved = false; // true когда мышь реально сдвинулась при драге

    this.panning = false;
    this.panStartClient = null;
    this.panStartValue = null;

    this.selecting = false;
    this.selectionStartClient = null;
    this.selectionAdditive = false;

    this.drawing = null;
    this.pendingLineStart = null;
    this.polylinePoints = null;

    this.resizing = null;
    this.lineDragging = null;
    this.rotating = null;
    this.prefixDragging = null;
    this.pinLabelDragging = null;
    this.wireLabelDragging = null;

    // Черновик прокладки провода (ортогональная трассировка)
    this.wireDraft = null;

    this.pendingComponentType = null;

    // Состояние перетаскивания точки изгиба (legacy, не используется)
    this.waypointDragging = null;

    // Перетаскивание сегмента провода: { wire, segIndex, orientation, startWorld, startFixed }
    this.segmentDragging = null;

    // Перетаскивание вершины (угла) провода: { wire, vertexIndex, startWorld }
    this.vertexDragging = null;

    // Подвыделение точки изгиба: { shapeId, waypointIndex }
    this.waypointSubSelected = null;

    // Состояние snap для drag
    this.dragInSnap = false; // true когда уже в snap-режиме
    this.dragSnapLastDx = 0; // последнее snap-смещение (для применения)
    this.dragSnapLastDy = 0;

    this._middleButtonPressed = false;

    this._cursor = 'default';
  }

  // -------------------------------------------------------------------------
  // Утилиты
  // -------------------------------------------------------------------------
  get scale() {
    return this.options.scale.value || 1;
  }

  // Маркировка аппаратов (БЦО и номера выводов) скрыта настройкой showLabels
  deviceLabelsHidden() {
    return this.options.deviceNumbering?.value?.settings?.showLabels === false;
  }

  // Совместимость: внешний код проверяет наличие активного черновика провода
  get pendingWire() {
    return this.wireDraft;
  }

  world(e) {
    return this.renderer.screenToWorld(e.clientX, e.clientY);
  }

  local(e) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  snapValue(v, step) {
    return Math.round(v / step) * step;
  }

  snap(world, excludeIds = []) {
    const result = this.deps.snapper.snap(world.x, world.y, excludeIds, this.scale);
    this.renderer.setSnapPoint(result.snapped ? result : null);
    this.deps.onSnap?.(result);
    return { x: result.x, y: result.y, snapped: result.snapped, type: result.type };
  }

  // Универсальная привязка для waypoints (единая система для всех объектов)
  snapToWorld(world, excludeIds = []) {
    const result = this.deps.snapper.snap(world.x, world.y, excludeIds, this.scale);
    return { x: result.x, y: result.y, snapped: result.snapped, type: result.type };
  }

  style() {
    return {
      stroke: this.options.currentStroke.value,
      strokeWidth: this.options.currentStrokeWidth.value,
      fill: this.options.currentFill.value,
    };
  }

  setCursor(cursor) {
    if (this._cursor === cursor) return;
    this._cursor = cursor;
    this.canvas.style.cursor = cursor;
  }

  onChange() {
    this.deps.onChange?.();
  }

  setSelection(shapes) {
    this.renderer.setSelectedElements(shapes);
    this.deps.onSelectionChange?.(shapes);
    this.onChange();
  }

  getSelected() {
    return this.renderer.selectedElements || [];
  }

  // -------------------------------------------------------------------------
  // Поиск объектов
  // -------------------------------------------------------------------------
  findShapeAt(world) {
    const tolerance = 6 / this.scale;
    const shapes = this.deps.layerManager.getInteractiveShapes();
    const nonWires = shapes.filter((s) => s.type !== 'wire');
    for (let i = nonWires.length - 1; i >= 0; i--) {
      if (nonWires[i].hitTest(world.x, world.y, tolerance)) return nonWires[i];
    }
    const wires = shapes.filter((s) => s.type === 'wire');
    for (let i = wires.length - 1; i >= 0; i--) {
      if (wires[i].hitTest(world.x, world.y, tolerance)) return wires[i];
    }
    return null;
  }

  findTerminalAt(world) {
    const tolerance = 12 / this.scale;
    let best = null;
    const shapes = this.deps.layerManager.getInteractiveShapes();
    for (const shape of shapes) {
      if (shape.type !== 'component' || typeof shape.getTerminals !== 'function') continue;
      const terminals = shape.getTerminals();
      terminals.forEach((pos, index) => {
        if (!pos) return;
        const d = Math.hypot(pos.x - world.x, pos.y - world.y);
        if (d <= tolerance && (!best || d < best.dist)) {
          best = { shape, index, pos: { x: pos.x, y: pos.y }, dist: d };
        }
      });
    }
    return best;
  }

  hitHandle(world) {
    const selected = this.getSelected();
    if (selected.length !== 1) return null;
    const shape = selected[0];
    const tolerance = 7 / this.scale;
    const handles = getHandlesForShape(shape, this.scale);
    for (const handle of handles) {
      if (Math.hypot(handle.x - world.x, handle.y - world.y) <= tolerance) {
        return { shape, name: handle.name };
      }
    }
    return null;
  }

  hitPrefix(world) {
    if (this.deviceLabelsHidden()) return null;
    const selected = this.getSelected();
    if (selected.length === 1 && selected[0].type === 'component') {
      const handle = getPrefixHandle(selected[0], this.scale);
      if (handle) {
        for (const box of handle.hitBoxes || []) {
          if (pointInWorldBox(box, world.x, world.y)) {
            return { shape: selected[0] };
          }
        }
      }
    }
    return null;
  }

  hitWaypoint(world) {
    const tolerance = 10 / this.scale;

    // Сначала проверяем выделенный провод
    const selected = this.getSelected();
    if (selected.length === 1 && selected[0].type === 'wire') {
      const idx = selected[0].hitWaypoint(world.x, world.y, tolerance);
      if (idx >= 0) return { shape: selected[0], waypointIndex: idx };
    }

    // Затем — любой провод (сверху вниз), чтобы точку можно было
    // захватить без предварительного выделения
    const shapes = this.deps.layerManager.getInteractiveShapes();
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (shape.type !== 'wire') continue;
      const idx = shape.hitWaypoint(world.x, world.y, tolerance);
      if (idx >= 0) return { shape, waypointIndex: idx };
    }
    return null;
  }

  findComponentByPrefix(world) {
    if (this.deviceLabelsHidden()) return null;
    const shapes = this.deps.layerManager.getInteractiveShapes();
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (shape.type !== 'component') continue;
      const handle = getPrefixHandle(shape, this.scale);
      if (!handle) continue;
      for (const box of handle.hitBoxes || []) {
        if (pointInWorldBox(box, world.x, world.y)) {
          return shape;
        }
      }
    }
    return null;
  }

  hitPinLabel(world) {
    if (this.deviceLabelsHidden()) return null;
    const selected = this.getSelected();
    if (selected.length !== 1 || selected[0].type !== 'component') return null;
    const shape = selected[0];
    const handles = getPinLabelHandles(shape, this.scale);
    for (const handle of handles) {
      if (pointInWorldBox(handle.textHit, world.x, world.y) ||
        pointInWorldBox(handle.handleHit, world.x, world.y)) {
        return { shape, pinName: handle.pinName };
      }
    }
    return null;
  }

  findComponentByPinLabel(world) {
    if (this.deviceLabelsHidden()) return null;
    const shapes = this.deps.layerManager.getInteractiveShapes();
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (shape.type !== 'component') continue;
      const handles = getPinLabelHandles(shape, this.scale);
      for (const handle of handles) {
        if (pointInWorldBox(handle.textHit, world.x, world.y) ||
          pointInWorldBox(handle.handleHit, world.x, world.y)) {
          return { shape, pinName: handle.pinName };
        }
      }
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Подпись номера провода
  // -------------------------------------------------------------------------
  hitWireLabel(world) {
    if (!this.renderer.hitWireLabel) return null;
    const label = this.renderer.hitWireLabel(world.x, world.y);
    if (!label) return null;
    const shape = this.deps.layerManager.getShapeById(label.wireId);
    if (!shape || shape.type !== 'wire') return null;
    return { shape, label };
  }

  startWireLabelDrag(shape, world) {
    const offset = shape.labelOffset || { x: 0, y: 0 };
    this.wireLabelDragging = {
      shape,
      startWorld: { x: world.x, y: world.y },
      startOffset: { x: Number(offset.x) || 0, y: Number(offset.y) || 0 },
    };
    this.setCursor('grabbing');
  }

  updateWireLabelDrag(world) {
    const state = this.wireLabelDragging;
    if (!state) return;
    const dx = world.x - state.startWorld.x;
    const dy = world.y - state.startWorld.y;
    state.shape.labelOffset = {
      x: state.startOffset.x + dx,
      y: state.startOffset.y + dy,
    };
    this.onChange();
  }

  terminalPosition(ref) {
    if (!ref || ref.shapeId === undefined || ref.shapeId === null) return null;
    const shape = this.deps.layerManager.getShapeById(ref.shapeId);
    if (!shape || typeof shape.getTerminalPosition !== 'function') return null;
    return shape.getTerminalPosition(ref.terminal);
  }

  refPoint(ref) {
    if (!ref) return null;
    if (ref.shapeId !== undefined && ref.shapeId !== null) return this.terminalPosition(ref);
    if (Number.isFinite(ref.x) && Number.isFinite(ref.y)) return { x: ref.x, y: ref.y };
    return null;
  }

  sameRefPoint(a, b) {
    if (!a || !b) return false;
    if (a.shapeId !== undefined && b.shapeId !== undefined) {
      return a.shapeId === b.shapeId && a.terminal === b.terminal;
    }
    if (a.x !== undefined && b.x !== undefined) {
      return Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // Размещение компонентов
  // -------------------------------------------------------------------------
  startComponentPlacement(type) {
    this.cancel();
    this.pendingComponentType = type;
    this.setCursor('copy');
    // Начальная позиция — привязка ближайшего терминала к сетке
    const def = this.deps.getDefinition?.(type);
    const terminals = def ? def.terminals : [];
    const snapped = this.deps.snapper.snapComponentToTerminal(0, 0, terminals, [], this.scale);
    this.renderer.setGhost({ type, x: snapped.x, y: snapped.y });
    this.onChange();
  }

  placePendingComponent(world) {
    const type = this.pendingComponentType;
    this.pendingComponentType = null;
    this.renderer.setGhost(null);
    this.setCursor('default');
    // Привязка ближайшего терминала компонента к статическим точкам
    const def = this.deps.getDefinition?.(type);
    const terminals = def ? def.terminals : [];
    const snapped = this.deps.snapper.snapComponentToTerminal(world.x, world.y, terminals, [], this.scale);
    this.deps.placeComponent?.(type, snapped.x, snapped.y);
    this.onChange();
  }

  // -------------------------------------------------------------------------
  // Мышь
  // -------------------------------------------------------------------------
  onMouseDown(e) {
    if (e.button === 1) {
      this._middleButtonPressed = true;
      e.preventDefault();
      this.startPan(e);
      return;
    }
    if (e.button !== 0) return;

    const world = this.world(e);

    if (this.pendingComponentType) {
      this.placePendingComponent(world);
      return;
    }

    const tool = this.options.tool.value;
    if (tool === 'wire') {
      this.handleWireClick(world, e);
      return;
    }
    if (tool === 'select') {
      // Активный черновик провода — клики продолжают прокладку/завершают её
      if (this.wireDraft) {
        this.handleWireClick(world, e);
        return;
      }
      // Проверяем клик по префиксу выделенного
      const prefixHit = this.hitPrefix(world);
      // Клик по терминалу — быстрый старт провода (приоритет над сегментом)
      const terminalHit = this.findTerminalAt(world);
      if (terminalHit) {
        this.startWireDraftFromTerminal(terminalHit);
        return;
      }
      // Клик по свободному концу провода — начинаем протягивание
      const endpointHit = this.hitWireEndpoint(world);
      if (endpointHit) {
        this.deps.onBeforeChange?.();
        this.setSelection([endpointHit.wire]);
        this.startEndpointDrag(endpointHit.wire, endpointHit.label, endpointHit.x, endpointHit.y, endpointHit.ref);
        return;
      }
      // Клик по углу провода — перетаскивание вершины
      const vertexHit = this.hitWireVertex(world);
      if (vertexHit) {
        this.deps.onBeforeChange?.();
        this.setSelection([vertexHit.wire]);
        this.startVertexDrag(vertexHit.wire, vertexHit.vertexIndex, world);
        return;
      }
      // Клик по сегменту провода — перетаскивание отрезка
      const segHit = this.hitWireSegment(world);
      if (segHit) {
        this.deps.onBeforeChange?.();
        this.setSelection([segHit.wire]);
        this.startSegmentDrag(segHit.wire, segHit.segIndex, world);
        return;
      }
      // Клик по подписи номера провода — перетаскивание подписи
      const labelHit = this.hitWireLabel(world);
      if (labelHit) {
        this.deps.onBeforeChange?.();
        this.setSelection([labelHit.shape]);
        this.startWireLabelDrag(labelHit.shape, world);
        return;
      }
      if (prefixHit) {
        this.deps.onBeforeChange?.();
        this.startPrefixDrag(prefixHit.shape, world);
        return;
      }
      // Клик по префиксу невыделенного — выделить и начать drag
      const prefixShape = this.findComponentByPrefix(world);
      if (prefixShape) {
        this.deps.onBeforeChange?.();
        this.setSelection([prefixShape]);
        this.startPrefixDrag(prefixShape, world);
        return;
      }
      // Клик по подписи вывода выделенного компонента
      const pinLabelHit = this.hitPinLabel(world);
      if (pinLabelHit) {
        this.deps.onBeforeChange?.();
        this.startPinLabelDrag(pinLabelHit.shape, pinLabelHit.pinName, world);
        return;
      }
      // Клик по подписи вывода невыделенного — выделить и начать drag
      const pinLabelShape = this.findComponentByPinLabel(world);
      if (pinLabelShape) {
        this.deps.onBeforeChange?.();
        this.setSelection([pinLabelShape.shape]);
        this.startPinLabelDrag(pinLabelShape.shape, pinLabelShape.pinName, world);
        return;
      }
      this.handleSelectDown(e, world);
      return;
    }
    this.handleDrawDown(e, world);
  }

  onMouseMove(e) {
    const world = this.world(e);
    this.deps.onCursorMove?.(world);

    if (this.pendingComponentType) {
      const def = this.deps.getDefinition?.(this.pendingComponentType);
      const terminals = def ? def.terminals : [];
      const snapped = this.deps.snapper.snapComponentToTerminal(world.x, world.y, terminals, [], this.scale);
      this.renderer.setGhost({
        type: this.pendingComponentType,
        x: snapped.x,
        y: snapped.y,
      });
      this.onChange();
      return;
    }

    if (this.panning) {
      this.updatePan(e);
      return;
    }

    if (this.wireDraft) {
      this.updateWirePreview(world, e.shiftKey);
      this.setCursor('crosshair');
      this.onChange();
      return;
    }

    if (this.resizing) {
      this.updateResize(world);
      return;
    }

    if (this.lineDragging) {
      this.updateLineDrag(world, e.shiftKey);
      return;
    }

    if (this.rotating) {
      this.updateRotate(world, e.shiftKey);
      return;
    }

    if (this.prefixDragging) {
      this.updatePrefixDrag(world);
      return;
    }

    if (this.pinLabelDragging) {
      this.updatePinLabelDrag(world);
      return;
    }

    if (this.segmentDragging) {
      this.updateSegmentDrag(world);
      return;
    }

    if (this.vertexDragging) {
      this.updateVertexDrag(world);
      return;
    }

    if (this.wireLabelDragging) {
      this.updateWireLabelDrag(world);
      return;
    }

    if (this.dragging) {
      this.updateDrag(world, e.shiftKey);
      return;
    }

    if (this.selecting) {
      const l = this.local(e);
      this.renderer.updateSelectionRect(l.x, l.y);
      this.onChange();
      return;
    }

    const tool = this.options.tool.value;
    if (tool !== 'select' && tool !== 'wire') {
      this.updateDrawingPreview(world, e.shiftKey);
      this.setCursor('crosshair');
      return;
    }

    if (tool === 'wire') {
      const overTerminal = this.findTerminalAt(world);
      const overWire = !overTerminal && this.findWireAttachment(world);
      this.setCursor(overTerminal || overWire ? 'crosshair' : 'default');
    } else {
      const terminal = this.findTerminalAt(world);
      const handle = this.hitHandle(world);
      const prefixHit = this.hitPrefix(world);
      const endpointHit = this.hitWireEndpoint(world);
      const vertexHit = this.hitWireVertex(world);
      const segHit = !vertexHit ? this.hitWireSegment(world) : null;
      const pinLabelHit = this.hitPinLabel(world);
      const wireLabelHit = this.hitWireLabel(world);
      const shape = this.findShapeAt(world);
      const prefixShape = this.findComponentByPrefix(world);
      const pinLabelShape = this.findComponentByPinLabel(world);
      let cursor = 'default';
      let hovered = null;
      let hoveredSegment = null;
      if (wireLabelHit) { cursor = 'grab'; hovered = wireLabelHit.shape; }
      else if (terminal) cursor = 'crosshair';
      else if (endpointHit) cursor = 'crosshair';
      else if (handle) { cursor = HANDLE_CURSORS[handle.name] || 'move'; hovered = handle.shape; }
      else if (prefixHit) { cursor = 'grab'; hovered = prefixHit.shape; }
      else if (prefixShape) { cursor = 'grab'; hovered = prefixShape; }
      else if (pinLabelHit) { cursor = 'grab'; hovered = pinLabelHit.shape; }
      else if (pinLabelShape) { cursor = 'grab'; hovered = pinLabelShape.shape; }
      else if (vertexHit) { cursor = 'move'; hovered = vertexHit.wire; }
      else if (segHit) { cursor = 'move'; hovered = segHit.wire; hoveredSegment = segHit; }
      else if (shape) { cursor = 'move'; hovered = shape; }
      this.setCursor(cursor);
      this.renderer.setHovered(hovered);
      this.renderer.setHoveredSegment(hoveredSegment);
    }

    this.onChange();
  }

  onMouseUp(e) {
    if (e.button === 1) {
      this._middleButtonPressed = false;
    }
    if (this.panning) {
      this.endPan();
      return;
    }

    // Завершение провода протяжкой терминал → терминал
    if (this.wireDraft) {
      const world = this.world(e);
      const terminal = this.findTerminalAt(world);

      // Если протягиваем свободный конец — модифицируем исходный провод
      if (this.endpointDragging) {
        if (terminal) {
          const ref = { shapeId: terminal.shape.id, terminal: terminal.index };
          this.finishEndpointDrag(ref, terminal.pos);
          return;
        }
        const wireHit = this.findWireAttachment(world);
        if (wireHit) {
          this.finishEndpointDrag(
            { x: wireHit.point.x, y: wireHit.point.y },
            wireHit.point,
            wireHit
          );
          return;
        }
        // Отмена
        this.cancelWire();
        this.endpointDragging = null;
        return;
      }

      // Обычное создание провода
      if (terminal) {
        const ref = { shapeId: terminal.shape.id, terminal: terminal.index };
        if (!this.sameRefPoint(this.wireDraft.startRef, ref)) {
          this.finishWireDraft(ref, terminal.pos);
          return;
        }
      }
      // Завершение на существующем проводе (T-соединение)
      if (!terminal) {
        const wireHit = this.findWireAttachment(world, [this.wireDraft.startRef?.shapeId]);
        if (wireHit) {
          this.finishWireDraft(
            { x: wireHit.point.x, y: wireHit.point.y },
            wireHit.point,
            wireHit
          );
          return;
        }
      }
      // Отмена — отпускание без подключения к чему-либо
      this.cancelWire();
    }

    if (this.resizing) {
      this.resizing = null;
      this.onChange();
      return;
    }
    if (this.lineDragging) {
      this.lineDragging = null;
      this.renderer.setSnapPoint(null);
      this.setCursor('default');
      this.onChange();
      return;
    }
    if (this.rotating) {
      this.rotating = null;
      this.onChange();
      return;
    }
    if (this.prefixDragging) {
      this.prefixDragging = null;
      this.setCursor('default');
      this.onChange();
      return;
    }
    if (this.pinLabelDragging) {
      this.pinLabelDragging = null;
      this.setCursor('default');
      this.onChange();
      return;
    }
    if (this.wireLabelDragging) {
      this.wireLabelDragging = null;
      this.setCursor('default');
      this.onChange();
      return;
    }
    if (this.segmentDragging) {
      this.segmentDragging = null;
      this.renderer.setSnapPoint(null);
      this.renderer.setHoveredSegment(null);
      this.setCursor('default');
      this.deps.onWaypointDragEnd?.();
      this.onChange();
      return;
    }
    if (this.vertexDragging) {
      this.vertexDragging = null;
      this.renderer.setSnapPoint(null);
      this.setCursor('default');
      this.deps.onWaypointDragEnd?.();
      this.onChange();
      return;
    }
    if (this.dragging) {
      const draggedIds = [...this.dragIds];
    this.dragging = false;
    this.dragItems = [];
    this.dragIds = [];
    this.dragInSnap = false;
    this.dragSnapType = null;
    this.setCursor('default');
    this.onChange();
    // Перепрокладка проводов только если мышь реально двигалась
    if (this.dragMoved) {
      this.validateWiresAfterDrag(draggedIds);
    }
      return;
    }
    if (this.selecting) {
      this.finishSelectionRect(e);
      return;
    }
    if (this.drawing) {
      this.finishDrawing();
    }
  }

  onMouseLeave() {
    this._middleButtonPressed = false;
    if (this.panning) this.endPan();
    if (this.dragging) {
      const draggedIds = [...this.dragIds];
      this.dragging = false;
      this.dragItems = [];
      this.dragIds = [];
      this.dragInSnap = false;
      this.dragSnapType = null;
      if (this.dragMoved) {
        this.validateWiresAfterDrag(draggedIds);
      }
    }
    if (this.resizing) this.resizing = null;
    if (this.lineDragging) {
      this.lineDragging = null;
      this.renderer.setSnapPoint(null);
    }
    if (this.rotating) this.rotating = null;
    if (this.prefixDragging) this.prefixDragging = null;
    if (this.pinLabelDragging) this.pinLabelDragging = null;
    if (this.wireLabelDragging) this.wireLabelDragging = null;
    if (this.segmentDragging) {
      this.segmentDragging = null;
      this.renderer.setSnapPoint(null);
      this.deps.onWaypointDragEnd?.();
    }
    if (this.vertexDragging) {
      this.vertexDragging = null;
      this.renderer.setSnapPoint(null);
      this.deps.onWaypointDragEnd?.();
    }
    if (this.selecting) {
      this.selecting = false;
      this.renderer.endSelectionRect();
    }
    if (this.endpointDragging) {
      this.cancelWire();
      this.endpointDragging = null;
    }
    this.renderer.setHovered(null);
    this.renderer.setHoveredSegment(null);
    this.setCursor('default');
    this.onChange();
  }

  onWheel(e) {
    if (this._middleButtonPressed) return;
    const rect = this.canvas.getBoundingClientRect();
    const world = this.renderer.screenToWorld(e.clientX, e.clientY);
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    const newScale = Math.min(8, Math.max(0.1, this.scale * factor));
    this.options.scale.value = newScale;
    this.options.panX.value = e.clientX - rect.left - world.x * newScale;
    this.options.panY.value = e.clientY - rect.top - world.y * newScale;
    this.onChange();
  }

  onDoubleClick(e) {
    const world = this.world(e);
    const tool = this.options.tool.value;

    if (tool === 'polyline') {
      this.finishPolyline(false);
      return;
    }
    if (tool !== 'select') return;

    // Двойной клик по подписи номера — inline-редактирование
    const labelHit = this.hitWireLabel(world);
    if (labelHit) {
      this.deps.editWireNumber?.(labelHit.shape);
      return;
    }

    const shape = this.findShapeAt(world);
    if (!shape) return;
    if (shape.type === 'component' && shape.componentType === 'switch') {
      this.deps.toggleSwitch?.(shape);
    } else if (shape.type === 'text') {
      this.deps.editText?.(shape);
    } else if (shape.type === 'wire') {
      // Двойной клик по проводу — перепрокладка с обходом препятствий
      this.rerouteWire(shape);
    }
  }

  // -------------------------------------------------------------------------
  // Панорамирование
  // -------------------------------------------------------------------------
  startPan(e) {
    this.panning = true;
    this.panStartClient = { x: e.clientX, y: e.clientY };
    this.panStartValue = { x: this.options.panX.value, y: this.options.panY.value };
    this.setCursor('grabbing');
  }

  updatePan(e) {
    this.options.panX.value = this.panStartValue.x + (e.clientX - this.panStartClient.x);
    this.options.panY.value = this.panStartValue.y + (e.clientY - this.panStartClient.y);
    this.onChange();
  }

  endPan() {
    this.panning = false;
    this.panStartClient = null;
    this.setCursor('default');
    this.onChange();
  }

  // -------------------------------------------------------------------------
  // Выделение
  // -------------------------------------------------------------------------
  handleSelectDown(e, world) {
    // Активный черновик провода — клики продолжают прокладку
    if (this.wireDraft) {
      this.handleWireClick(world, e);
      return;
    }

    // Клик по терминалу в режиме выделения — быстрое начало провода
    const terminal = this.findTerminalAt(world);
    if (terminal) {
      this.startWireDraftFromTerminal(terminal);
      return;
    }

    const handle = this.hitHandle(world);
    if (handle) {
      this.deps.onBeforeChange?.();
      if (handle.name === 'rot') this.startRotate(handle.shape, world);
      else if (handle.name === 'p1' || handle.name === 'p2' || handle.name === 'mid')
        this.startLineDrag(handle.shape, handle.name, world);
      else this.startResize(handle.shape, handle.name);
      return;
    }

    const shape = this.findShapeAt(world);
    if (shape) {
      const current = this.getSelected();
      let next;
      if (e.ctrlKey || e.metaKey) {
        if (current.some((s) => s.id === shape.id)) next = current.filter((s) => s.id !== shape.id);
        else next = [...current, shape];
      } else if (!current.some((s) => s.id === shape.id)) {
        next = [shape];
      } else {
        next = current;
      }

      const ids = this.deps.groupManager.expandSelection(next.map((s) => s.id));
      next = ids.map((id) => this.deps.layerManager.getShapeById(id)).filter(Boolean);
      this.setSelection(next);

      if (next.length) {
        this.deps.onBeforeChange?.();
        if (e.altKey) this.duplicateSelectionForDrag();
        this.startDrag(world);
      }
      return;
    }

    if (!(e.ctrlKey || e.metaKey)) this.setSelection([]);
    this.selecting = true;
    this.selectionAdditive = e.ctrlKey || e.metaKey;
    this.selectionStartClient = { x: e.clientX, y: e.clientY };
    const l = this.local(e);
    this.renderer.startSelectionRect(l.x, l.y);
  }

  finishSelectionRect(e) {
    const rect = this.renderer.selectionRect;
    this.selecting = false;
    this.renderer.endSelectionRect();
    if (!rect) return;

    const start = this.renderer.screenToWorld(
      this.selectionStartClient.x,
      this.selectionStartClient.y
    );
    const end = this.renderer.screenToWorld(e.clientX, e.clientY);
    const worldRect = {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
    };

    if (worldRect.width < 3 && worldRect.height < 3) {
      this.onChange();
      return;
    }

    const found = this.deps.layerManager.getInteractiveShapes().filter((shape) => {
      const b = shape.getAABB ? shape.getAABB() : shape.getBounds();
      return !(
        b.x + b.width < worldRect.x ||
        b.x > worldRect.x + worldRect.width ||
        b.y + b.height < worldRect.y ||
        b.y > worldRect.y + worldRect.height
      );
    });

    let next = found;
    if (this.selectionAdditive) {
      const map = new Map(this.getSelected().map((s) => [s.id, s]));
      found.forEach((s) => map.set(s.id, s));
      next = Array.from(map.values());
    }
    const ids = this.deps.groupManager.expandSelection(next.map((s) => s.id));
    next = ids.map((id) => this.deps.layerManager.getShapeById(id)).filter(Boolean);
    this.setSelection(next);
    this.selectionStartClient = null;
  }

  // -------------------------------------------------------------------------
  // Перемещение
  // -------------------------------------------------------------------------
  startDrag(world) {
    const selected = this.getSelected().filter((s) => !this.deps.layerManager.isShapeLocked(s));
    if (!selected.length) return;
    this.dragging = true;
    this.dragMoved = false;
    this.dragStartWorld = { x: world.x, y: world.y };
    this.dragIds = selected.map((s) => s.id);
    this.dragItems = selected.map((shape) => {
      const json = shape.toJSON();
      const bounds = shape.getAABB ? shape.getAABB() : shape.getBounds();
      let snapPoint;
      if (shape.type === 'component') {
        snapPoint = { x: shape.x, y: shape.y };
      } else {
        snapPoint = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      }
      return { shape, json, center: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }, snapPoint };
    });
    this.setCursor('grabbing');
  }

  updateDrag(world, shiftKey) {
    if (!this.dragItems.length) return;
    let dx = world.x - this.dragStartWorld.x;
    let dy = world.y - this.dragStartWorld.y;

    // Отмечаем что мышь реально сдвинулась
    if (!this.dragMoved && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) {
      this.dragMoved = true;
    }

    if (shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }

    // Магнитная привязка: ищем ближайшую пару snap-точек
    // Откатываем фигуры к исходному состоянию, чтобы snap-точки были в одном кадре
    for (const item of this.dragItems) {
      item.shape.loadFromJSON(item.json);
    }

    // Теперь берём snap-точки из фигур (они в исходном положении)
    const allShapes = this.deps.layerManager.getAllShapes();
    const staticShapes = allShapes.filter((s) => !this.dragIds.includes(s.id));
    const dragSnapPoints = this.dragItems.flatMap((item) => {
      const pts = item.shape.getSnapPoints ? item.shape.getSnapPoints() : [];
      // Смещаем snap-точки на dx/dy от мыши
      return pts.map((p) => ({ x: p.x + dx, y: p.y + dy, type: p.type }));
    });

    const snapResult = this.deps.snapper.snapDrag(
      dragSnapPoints,
      staticShapes,
      this.dragIds,
      this.scale,
      world
    );

    // Привязка: применяем snapResult.dx/dy каждый кадр.
    // Hysteresis: входим когда snapped=true, выходим когда snapped=false несколько кадров подряд.
    if (snapResult.snapped) {
      this.dragInSnap = true;
      this.dragSnapLastDx = snapResult.dx;
      this.dragSnapLastDy = snapResult.dy;
    } else if (this.dragInSnap) {
      // Snap слетел — выходим с задержкой
      // Считаем кадры, когда snap был "почти" активен
      if (this.dragSnapNoFrame === undefined) this.dragSnapNoFrame = 0;
      this.dragSnapNoFrame++;
      if (this.dragSnapNoFrame > 3) {
        this.dragInSnap = false;
        this.dragSnapNoFrame = 0;
      }
    } else {
      this.dragSnapNoFrame = 0;
    }

    if (this.dragInSnap) {
      dx += this.dragSnapLastDx;
      dy += this.dragSnapLastDy;
    }

    for (const item of this.dragItems) {
      item.shape.loadFromJSON(item.json);
      item.shape.move(dx, dy);
    }
    this.onChange();
  }

  duplicateSelectionForDrag() {
    const clones = [];
    for (const shape of this.getSelected()) {
      const json = shape.toJSON();
      delete json.id;
      const clone = createShapeFromJSON(json);
      if (!clone) continue;
      const layerId = shape.layerId || this.deps.layerManager.getActiveLayerId();
      this.deps.layerManager.addShapeToLayer(clone, layerId);
      clones.push(clone);
    }
    if (clones.length) this.setSelection(clones);
  }

  // -------------------------------------------------------------------------
  // Изменение размера / поворот
  // -------------------------------------------------------------------------
  startResize(shape, handleName) {
    this.resizing = {
      shape,
      handle: handleName,
      bounds: { ...shape.getBounds() },
      center: shape.getCenter(),
      json: shape.toJSON(),
    };
    this.setCursor(HANDLE_CURSORS[handleName] || 'nwse-resize');
  }

  updateResize(world) {
    const state = this.resizing;
    if (!state) return;
    const shape = state.shape;
    shape.loadFromJSON(state.json);

    const local = shape.toLocal(world.x, world.y, state.center);
    const b = state.bounds;
    let left = b.x;
    let top = b.y;
    let right = b.x + b.width;
    let bottom = b.y + b.height;

    if (state.handle.includes('w')) left = Math.min(local.x, right - 1);
    if (state.handle.includes('e')) right = Math.max(local.x, left + 1);
    if (state.handle.includes('n')) top = Math.min(local.y, bottom - 1);
    if (state.handle.includes('s')) bottom = Math.max(local.y, top + 1);

    const sx = b.width > 0.5 ? (right - left) / b.width : 1;
    const sy = b.height > 0.5 ? (bottom - top) / b.height : 1;

    // Якорь масштабирования — противоположный край/угол рамки,
    // поэтому неподвижный край остаётся на месте, а край под курсором
    // следует за мышью точно.
    const h = state.handle;
    let anchorX = b.x + b.width / 2;
    let anchorY = b.y + b.height / 2;
    if (h.includes('w')) anchorX = right;
    else if (h.includes('e')) anchorX = left;
    if (h.includes('n')) anchorY = bottom;
    else if (h.includes('s')) anchorY = top;

    // Для текста (единый font-size) — основной масштаб по ведущей оси ручки,
    // чтобы размер шрифта точно следовал за курсором.
    const sizeScale = (h.includes('e') || h.includes('w')) ? sx : sy;
    shape.scaleGeometry(sx, sy, anchorX, anchorY, sizeScale);
    this.onChange();
  }

  // -------------------------------------------------------------------------
  // Трансформация линии (КОМПАС-3D): конец — продление, середина — перемещение
  // -------------------------------------------------------------------------
  startLineDrag(shape, handleName, world) {
    this.lineDragging = {
      shape,
      handle: handleName,
      json: shape.toJSON(),
      center: shape.getCenter(),
      startWorld: { x: world.x, y: world.y },
    };
    this.setCursor(handleName === 'mid' ? 'move' : 'crosshair');
  }

  updateLineDrag(world, shiftKey) {
    const state = this.lineDragging;
    if (!state) return;
    const shape = state.shape;
    // Откат к исходному состоянию — все вычисления от исходной геометрии
    shape.loadFromJSON(state.json);

    if (state.handle === 'mid') {
      // Середина — перемещение всей линии с магнитными привязками
      const dx = world.x - state.startWorld.x;
      const dy = world.y - state.startWorld.y;
      this.applyLineMove(shape, state, dx, dy);
      this.onChange();
      return;
    }

    // Конец линии — продление/изменение направления.
    // Неподвижный конец — якорь, перетаскиваемый следует за курсором точно.
    const anchor = state.handle === 'p1'
      ? { x: shape.x2, y: shape.y2 }
      : { x: shape.x1, y: shape.y1 };

    // Привязка перетаскиваемого конца (мировые координаты)
    const snapped = this.snap({ x: world.x, y: world.y }, [shape.id]);
    // Перевод в локальные координаты линии (учёт поворота)
    const local = shape.toLocal(snapped.x, snapped.y, state.center);
    let px = local.x;
    let py = local.y;

    // Shift — орт по горизонтали/вертикали относительно неподвижного конца
    if (shiftKey) {
      if (Math.abs(px - anchor.x) >= Math.abs(py - anchor.y)) py = anchor.y;
      else px = anchor.x;
    }

    shape.setEndpoint(state.handle, px, py);
    this.onChange();
  }

  // Перемещение линии с магнитной привязкой snap-точек к статичным объектам
  applyLineMove(shape, state, dx, dy) {
    const snapPts = shape.getSnapPoints ? shape.getSnapPoints() : [];
    const dragSnapPoints = snapPts.map((p) => ({ x: p.x + dx, y: p.y + dy, type: p.type }));
    const allShapes = this.deps.layerManager.getAllShapes();
    const staticShapes = allShapes.filter((s) => s.id !== shape.id);
    const res = this.deps.snapper.snapDrag(
      dragSnapPoints, staticShapes, [shape.id], this.scale, null
    );
    if (res.snapped) {
      dx += res.dx;
      dy += res.dy;
      this.renderer.setSnapPoint({ x: shape.x + dx, y: shape.y + dy, snapped: true, type: res.type });
    } else {
      this.renderer.setSnapPoint(null);
    }
    shape.move(dx, dy);
  }

  startRotate(shape, world) {
    const center = shape.getCenter();
    this.rotating = {
      shape,
      center,
      startAngle: Math.atan2(world.y - center.y, world.x - center.x),
      startRotation: shape.rotation,
    };
    this.setCursor('grabbing');
  }

  updateRotate(world, shiftKey) {
    const state = this.rotating;
    if (!state) return;
    const { shape, center, startAngle, startRotation } = state;
    const angle = Math.atan2(world.y - center.y, world.x - center.x);
    let deg = startRotation + ((angle - startAngle) * 180) / Math.PI;
    if (shiftKey) {
      // Shift — свободный поворот без шага
      shape.rotation = deg;
    } else {
      // По умолчанию шаг 5°
      deg = Math.round(deg / 5) * 5;
      shape.rotation = deg;
    }
    this.onChange();
  }

  // -------------------------------------------------------------------------
  // Перемещение префикса
  // -------------------------------------------------------------------------
  startPrefixDrag(shape, world) {
    const pos = shape.getPrefixPosition();
    this.prefixDragging = {
      shape,
      startWorld: { x: world.x, y: world.y },
      startPrefixX: pos.x,
      startPrefixY: pos.y,
    };
    this.setCursor('grabbing');
  }

  updatePrefixDrag(world) {
    const state = this.prefixDragging;
    if (!state) return;
    const { shape, startWorld, startPrefixX, startPrefixY } = state;
    // Мировая позиция префикса = начальная + дельта мыши (без поворота)
    const newPx = startPrefixX + (world.x - startWorld.x);
    const newPy = startPrefixY + (world.y - startWorld.y);
    const def = shape.getDef();
    const baseY = def ? def.labelY : 20;
    // Вычисляем новый оффсет относительно позиции компонента
    shape.prefixOffsetX = newPx - shape.x;
    shape.prefixOffsetY = newPy - shape.y - baseY;
    this.onChange();
  }

  // -------------------------------------------------------------------------
  // Перемещение подписи вывода
  // -------------------------------------------------------------------------
  startPinLabelDrag(shape, pinName, world) {
    const offset = shape.getPinLabelOffset(pinName);
    this.pinLabelDragging = {
      shape,
      pinName: String(pinName),
      startWorld: { x: world.x, y: world.y },
      startOffset: { x: offset.x, y: offset.y },
    };
    this.setCursor('grabbing');
  }

  updatePinLabelDrag(world) {
    const state = this.pinLabelDragging;
    if (!state) return;
    const { shape, pinName, startWorld, startOffset } = state;
    // Смещение подписи задаётся в мировых осях, поворот не учитывается
    const dx = world.x - startWorld.x;
    const dy = world.y - startWorld.y;
    if (!shape.pinLabelOffsets) shape.pinLabelOffsets = {};
    shape.pinLabelOffsets[pinName] = {
      x: startOffset.x + dx,
      y: startOffset.y + dy,
    };
    this.onChange();
  }

  // -------------------------------------------------------------------------
  // Точки изгиба (waypoints)
  // -------------------------------------------------------------------------
  startWaypointDrag(shape, waypointIndex, world) {
    const wp = shape.waypoints[waypointIndex];
    const anchors = typeof shape.getAnchorPoints === 'function' ? shape.getAnchorPoints() : [];
    // Соседние опорные точки (до и после перетаскиваемой вершины)
    const prev = anchors[waypointIndex] || null;
    const next = anchors[waypointIndex + 2] || null;
    this.waypointDragging = {
      shape,
      waypointIndex,
      startWorld: { x: world.x, y: world.y },
      startWpX: wp.x,
      startWpY: wp.y,
      prev,
      next,
    };
    // Подсвечиваем перетаскиваемую точку
    this.deps.onWaypointDrag?.(shape.id, waypointIndex);
    this.setCursor('grabbing');
  }

  // Перетаскивание точки изгиба с полноценными привязками:
  // терминалы → провода → сетка/точки объектов → выравнивание с соседями
  updateWaypointDrag(world) {
    const state = this.waypointDragging;
    if (!state) return;
    const { shape, waypointIndex, startWorld, startWpX, startWpY, prev, next } = state;
    const target = {
      x: startWpX + (world.x - startWorld.x),
      y: startWpY + (world.y - startWorld.y),
    };

    let snap = null;

    // 1) Терминал компонента
    const terminal = this.findTerminalAt(target);
    if (terminal) {
      snap = { x: terminal.pos.x, y: terminal.pos.y, type: 'terminal' };
    }

    // 2) Точка на существующем проводе (кроме собственного)
    if (!snap) {
      const wireHit = this.findWireAttachment(target, [shape.id]);
      if (wireHit) {
        snap = { x: wireHit.point.x, y: wireHit.point.y, type: 'wire' };
      }
    }

    // 3) Характерные точки объектов (концы, середины, центры, пересечения)
    if (!snap) {
      const s = this.deps.snapper.snap(target.x, target.y, [shape.id], this.scale);
      if (s.snapped && s.type !== 'grid') snap = { x: s.x, y: s.y, type: s.type };
    }

    let x = snap ? snap.x : target.x;
    let y = snap ? snap.y : target.y;

    // 4) Привязка к сетке — всегда, как при перетаскивании компонента.
    //    Пока привязка к сетке включена, вершина «магнитится» к её узлам.
    if (!snap) {
      const opts = this.deps.snapper.options ? this.deps.snapper.options() : {};
      if (opts.snapToGrid !== false) {
        const step = this.deps.getGridStep ? this.deps.getGridStep() : (opts.gridStep || 50);
        if (step > 0) {
          x = Math.round(x / step) * step;
          y = Math.round(y / step) * step;
        }
      }
    }

    // 5) Магнит к линиям соседних опорных точек — сохраняет прямой сегмент
    if (!snap) {
      const tol = 8 / this.scale;
      let bestX = null;
      let bestY = null;
      let bestDx = Infinity;
      let bestDy = Infinity;
      for (const c of [prev, next]) {
        if (!c) continue;
        const dx = Math.abs(x - c.x);
        if (dx <= tol && dx < bestDx) { bestDx = dx; bestX = c.x; }
        const dy = Math.abs(y - c.y);
        if (dy <= tol && dy < bestDy) { bestDy = dy; bestY = c.y; }
      }
      if (bestX !== null) x = bestX;
      if (bestY !== null) y = bestY;
    }

    shape.waypoints[waypointIndex] = {
      ...shape.waypoints[waypointIndex],
      x,
      y,
    };

    // Визуализация привязки
    this.renderer.setSnapPoint(snap ? { x, y, snapped: true, type: snap.type } : null);
    this.onChange();
  }

  // -------------------------------------------------------------------------
  // Перетаскивание сегментов и углов (стиль Simulink)
  // -------------------------------------------------------------------------

  // Собрать препятствия (bounding box компонентов) для роутера,
  // плюс занятые терминалы (к которым уже подключены другие провода).
  getObstacles(excludeIds = []) {
    const exclude = new Set(excludeIds);
    const shapes = this.deps.layerManager.getInteractiveShapes();
    const rects = [];
    // Компоненты (кроме исключённых и junction)
    for (const s of shapes) {
      if (!s || s.type !== 'component') continue;
      if (exclude.has(s.id)) continue;
      if (s.componentType === 'junction') continue;
      const b = s.getAABB ? s.getAABB() : s.getBounds();
      if (b && b.width > 0 && b.height > 0) rects.push(b);
    }
    // Занятые терминалы: терминалы компонентов, к которым уже подключены другие провода.
    // Добавляем небольшие препятствия вокруг них, чтобы новый провод не проходил насквозь.
    const allShapes = this.deps.layerManager.getAllShapes();
    const allWires = allShapes.filter((s) => s.type === 'wire');
    // Собираем ключи занятых терминалов (shapeId:terminal), исключая компоненты-концы
    const occupied = new Set();
    for (const w of allWires) {
      for (const endKey of ['a', 'b']) {
        const ref = w[endKey];
        if (ref && ref.shapeId != null && ref.terminal != null) {
          if (!exclude.has(ref.shapeId)) {
            occupied.add(`${ref.shapeId}:${ref.terminal}`);
          }
        }
      }
    }
    const TERMINAL_MARGIN = 6;
    const TERMINAL_SIZE = TERMINAL_MARGIN * 2;
    for (const key of occupied) {
      const [shapeId, termIdx] = key.split(':');
      const comp = allShapes.find((s) => s.id === shapeId);
      if (comp && typeof comp.getTerminalPosition === 'function') {
        const pos = comp.getTerminalPosition(Number(termIdx));
        if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
          rects.push({
            x: pos.x - TERMINAL_MARGIN,
            y: pos.y - TERMINAL_MARGIN,
            width: TERMINAL_SIZE,
            height: TERMINAL_SIZE,
          });
        }
      }
    }
    return rects;
  }

  // Подсчёт проводов, уже подключённых к терминалам той же грани компонента
  // (чтобы ступенчато разносить отступы для неперекрытия линий)
  _countWiresOnSameEdge(shapeId, edge, compBox) {
    if (!shapeId || !edge || !compBox) return 0;
    const allWires = this.deps.layerManager.getAllShapes().filter((s) => s.type === 'wire');
    let count = 0;
    for (const w of allWires) {
      for (const endKey of ['a', 'b']) {
        const ref = w[endKey];
        if (ref && ref.shapeId === shapeId && typeof w.getEndpoint === 'function') {
          const pt = w.getEndpoint(ref);
          if (pt) {
            const wEdge = getTerminalEdge(pt, compBox);
            if (wEdge === edge) count++;
          }
        }
      }
    }
    return count;
  }

  // Сегменты существующих проводов — на них нельзя ставить точку сгиба
  getWireSegments(excludeIds = []) {
    const exclude = new Set(excludeIds);
    const shapes = this.deps.layerManager.getInteractiveShapes();
    const segs = [];
    for (const s of shapes) {
      if (!s || s.type !== 'wire' || exclude.has(s.id)) continue;
      const pts = typeof s.getPoints === 'function' ? s.getPoints() : [];
      for (let i = 0; i < pts.length - 1; i++) segs.push({ a: pts[i], b: pts[i + 1] });
    }
    return segs;
  }

  // Ближайший сегмент провода под курсором
  hitWireSegment(world) {
    const tolerance = 8 / this.scale;
    const shapes = this.deps.layerManager.getInteractiveShapes();
    let best = null;
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (shape.type !== 'wire' || typeof shape.findSegmentAt !== 'function') continue;
      const seg = shape.findSegmentAt(world.x, world.y, tolerance);
      if (seg && (!best || seg.dist < best.dist)) {
        best = { wire: shape, segIndex: seg.index, seg, dist: seg.dist };
      }
    }
    return best;
  }

  // Ближайшая вершина (угол) провода под курсором
  hitWireVertex(world) {
    const tolerance = 8 / this.scale;
    const shapes = this.deps.layerManager.getInteractiveShapes();
    let best = null;
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (shape.type !== 'wire' || typeof shape.getPoints !== 'function') continue;
      const pts = shape.getPoints();
      for (let v = 1; v < pts.length - 1; v++) {
        const d = Math.hypot(pts[v].x - world.x, pts[v].y - world.y);
        if (d <= tolerance && (!best || d < best.dist)) {
          best = { wire: shape, vertexIndex: v, dist: d };
        }
      }
    }
    return best;
  }

  // Свободный конец провода под курсором (для протягивания)
  hitWireEndpoint(world) {
    const tolerance = 14 / this.scale;
    const selected = this.getSelected();
    // Сначала проверяем выделенный провод
    for (const shape of selected) {
      if (shape.type !== 'wire' || typeof shape.getFreeEndPositions !== 'function') continue;
      const freeEnds = shape.getFreeEndPositions();
      for (const end of freeEnds) {
        const d = Math.hypot(end.x - world.x, end.y - world.y);
        if (d <= tolerance) {
          return { wire: shape, label: end.label, x: end.x, y: end.y, ref: end.ref, dist: d };
        }
      }
    }
    // Затем — любой провод (сверху вниз)
    let best = null;
    const shapes = this.deps.layerManager.getInteractiveShapes();
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (shape.type !== 'wire' || typeof shape.getFreeEndPositions !== 'function') continue;
      const freeEnds = shape.getFreeEndPositions();
      for (const end of freeEnds) {
        const d = Math.hypot(end.x - world.x, end.y - world.y);
        if (d <= tolerance && (!best || d < best.dist)) {
          best = { wire: shape, label: end.label, x: end.x, y: end.y, ref: end.ref, dist: d };
        }
      }
    }
    return best;
  }

  startSegmentDrag(wire, segIndex, world) {
    const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
    const a = pts[segIndex];
    const b = pts[segIndex + 1];
    if (!a || !b) return;
    const horizontal = Math.abs(a.y - b.y) < 0.5;
    this.segmentDragging = {
      wire,
      segIndex,
      orientation: horizontal ? 'h' : 'v',
      // Снимок исходного маршрута: перестраиваем от него каждый кадр,
      // чтобы индекс сегмента не «плыл» после вставки углов
      startPoints: pts.map((p) => ({ x: p.x, y: p.y })),
      startWorld: { x: world.x, y: world.y },
    };
    this.setCursor(horizontal ? 'ns-resize' : 'ew-resize');
  }

  updateSegmentDrag(world) {
    const st = this.segmentDragging;
    if (!st) return;
    const pts = st.startPoints;
    const a = pts[st.segIndex];
    const b = pts[st.segIndex + 1];
    if (!a || !b) return;
    // Принудительная привязка к сетке — игнорируем snap-точки фигур
    let target;
    if (st.orientation === 'h') {
      // Горизонтальный сегмент: привязываем Y
      const snapped = this.deps.snapper.snapToGrid(world.y, this.scale);
      target = snapped.x;
    } else {
      // Вертикальный сегмент: привязываем X
      const snapped = this.deps.snapper.snapToGrid(world.x, this.scale);
      target = snapped.x;
    }
    const next = shiftRouteSegment(pts, st.segIndex, target);
    if (st.wire.setRoutePoints(next, this.deps.layerManager)) this.onChange();
  }

  startVertexDrag(wire, vertexIndex, world) {
    const pts = typeof wire.getPoints === 'function' ? wire.getPoints() : [];
    this.vertexDragging = {
      wire,
      vertexIndex,
      startPoints: pts.map((p) => ({ x: p.x, y: p.y })),
      startWorld: { x: world.x, y: world.y },
    };
    this.setCursor('grabbing');
  }

  updateVertexDrag(world) {
    const st = this.vertexDragging;
    if (!st) return;
    // Возвращаем исходный маршрут, чтобы индекс вершины не «плыл»
    if (Array.isArray(st.startPoints)) st.wire.setRoutePoints(st.startPoints, this.deps.layerManager);
    // Принудительная привязка к сетке — игнорируем snap-точки фигур
    const snappedX = this.deps.snapper.snapToGrid(world.x, this.scale);
    const snappedY = this.deps.snapper.snapToGrid(world.y, this.scale);
    if (st.wire.moveVertex(st.vertexIndex, { x: snappedX.x, y: snappedY.y })) this.onChange();
  }

  // -------------------------------------------------------------------------
  // Перетаскивание свободного конца провода
  // -------------------------------------------------------------------------
  startEndpointDrag(wire, label, x, y, ref) {
    this.deps.onBeforeChange?.();
    this.endpointDragging = {
      wire,
      label,
      startX: x,
      startY: y,
      startWorld: { x: x, y: y },
      originalRef: ref,
    };
    // Запускаем черновик провода от свободного конца (для превью)
    this.startWireDraft({ x, y }, { x, y }, { kind: 'endpoint' });
    this.setCursor('crosshair');
  }

  // Завершение протягивания свободного конца: модифицируем исходный провод
  finishEndpointDrag(refB, pointB, wireHit = null) {
    const state = this.endpointDragging;
    if (!state) return;
    const wire = state.wire;
    const label = state.label; // 'a' или 'b'

    // Отменяем черновик
    this.cancelWire();

    // Определяем конечную точку
    const endPoint = pointB || this.refPoint(refB);
    if (!endPoint) {
      this.endpointDragging = null;
      return;
    }

    // Начальная точка провода (противоположный конец)
    const otherLabel = label === 'a' ? 'b' : 'a';
    const otherRef = wire[label === 'a' ? 'b' : 'a'];
    const startPoint = this.refPoint(otherRef);
    if (!startPoint) {
      this.endpointDragging = null;
      return;
    }

    // Проекция терминалов наружу от компонентов
    const baseClearance = 0;
    const staggerStep = 5;
    let startAnchor = { x: startPoint.x, y: startPoint.y };
    let endAnchor = { x: endPoint.x, y: endPoint.y };

    if (otherRef && otherRef.shapeId !== undefined && otherRef.shapeId !== null) {
      const comp = this.deps.layerManager.getShapeById(otherRef.shapeId);
      if (comp && typeof comp.getAABB === 'function') {
        const box = comp.getAABB();
        const edge = getTerminalEdge(startPoint, box);
        const existing = this._countWiresOnSameEdge(otherRef.shapeId, edge, box);
        const clearance = computeStaggeredClearance(baseClearance, staggerStep, existing);
        startAnchor = projectTerminalOutward(startPoint, box, clearance);
      }
    }
    if (refB && refB.shapeId !== undefined && refB.shapeId !== null) {
      const comp = this.deps.layerManager.getShapeById(refB.shapeId);
      if (comp && typeof comp.getAABB === 'function') {
        const box = comp.getAABB();
        const edge = getTerminalEdge(endPoint, box);
        const existing = this._countWiresOnSameEdge(refB.shapeId, edge, box);
        const clearance = computeStaggeredClearance(baseClearance, staggerStep, existing);
        endAnchor = projectTerminalOutward(endPoint, box, clearance);
      }
    }

    // Строим маршрут
    const anchors = [{ x: startAnchor.x, y: startAnchor.y }, { x: endAnchor.x, y: endAnchor.y }];
    const exclude = [];
    if (otherRef && otherRef.shapeId !== undefined) exclude.push(otherRef.shapeId);
    if (refB && refB.shapeId !== undefined) exclude.push(refB.shapeId);
    const obstacles = this.getObstacles(exclude);
    const avoidSegments = this.getWireSegments();
    let route = routeThrough(anchors, obstacles, { avoidSegments });

    // Waypoints — внутренняя часть маршрута (без начала и конца)
    const waypoints = route.length >= 2
      ? route.slice(1, -1).map((p) => ({ x: p.x, y: p.y }))
      : [];

    // Обновляем конечную точку провода
    if (wireHit) {
      // T-соединение: свободная точка
      wire[label] = { x: wireHit.point.x, y: wireHit.point.y };
    } else if (refB && refB.shapeId !== undefined && refB.shapeId !== null) {
      // Подключение к терминалу
      wire[label] = refB;
    } else {
      // Свободная точка
      wire[label] = { x: endPoint.x, y: endPoint.y };
    }

    // Обновляем waypoints
    wire.waypoints = waypoints;

    this.endpointDragging = null;
    this.onChange();
  }

  // Перепрокладка провода с обходом препятствий
  rerouteWire(wire) {
    if (!wire || wire.type !== 'wire') return;
    this.deps.onBeforeChange?.();
    const exclude = [];
    if (wire.a && wire.a.shapeId !== undefined && wire.a.shapeId !== null) exclude.push(wire.a.shapeId);
    if (wire.b && wire.b.shapeId !== undefined && wire.b.shapeId !== null) exclude.push(wire.b.shapeId);
    const obstacles = this.getObstacles(exclude);
    const avoidSegments = this.getWireSegments([wire.id]);

    const routeFn = (a, b, obs) => routeOrthogonal(a, b, obs, { avoidSegments });
    const ok = wire.rerouteEnds(routeFn, obstacles);

    if (ok) this.onChange();
  }

  // После перемещения компонентов: проверка проводов на самопересечение,
  // попадание точек сгиба на провода и перепрокладка при необходимости.
  validateWiresAfterDrag(draggedShapeIds) {
    if (!draggedShapeIds || !draggedShapeIds.length) return;
    const draggedSet = new Set(draggedShapeIds);
    const layerManager = this.deps.layerManager;
    if (!layerManager) return;
    const allShapes = layerManager.getAllShapes();
    // Провода, подключённые к перетащенным компонентам
    const affectedWires = [];
    for (const s of allShapes) {
      if (s.type !== 'wire') continue;
      const aId = s.a?.shapeId;
      const bId = s.b?.shapeId;
      if ((aId != null && draggedSet.has(aId)) ||
          (bId != null && draggedSet.has(bId))) {
        affectedWires.push(s);
      }
    }
    // Также проверяем провода у перетащенных проводов (если таскали сам провод)
    for (const s of allShapes) {
      if (s.type === 'wire' && draggedSet.has(s.id) && !affectedWires.includes(s)) {
        affectedWires.push(s);
      }
    }
    if (!affectedWires.length) return;

    let anyRerouted = false;
    for (const wire of affectedWires) {
      // Не модифицируем провода на заблокированных слоях
      if (layerManager.isShapeLocked && layerManager.isShapeLocked(wire)) continue;
      const cleared = wire.clearWaypointsIfOverlapping(layerManager);
      if (cleared) {
        // waypoints очищены — перепрокладываем оптимальный маршрут
        const exclude = [];
        if (wire.a?.shapeId != null) exclude.push(wire.a.shapeId);
        if (wire.b?.shapeId != null) exclude.push(wire.b.shapeId);
        const obstacles = this.getObstacles(exclude);
        const avoidSegments = this.getWireSegments([wire.id]);

        const ok = wire.rerouteEnds(
          (a, b, obs) => routeOrthogonal(a, b, obs, { avoidSegments }),
          obstacles
        );

        if (ok) anyRerouted = true;
      }
    }

    // После перепрокладки — заново вычисляем узлы и добавляем waypoints в точки пересечения
    try {
      const wires = affectedWires;
      const shapes = allShapes.filter(s => s.type !== 'wire');
      const result = computeAllNodes(wires, shapes);
      const nodes = result.nodes || [];

      // Для каждого провода — добавляем waypoints в точки узлов
      addWaypointsForNodes(affectedWires, nodes, 3);
    } catch (e) {
      console.warn('Ошибка добавления waypoints для узлов:', e);
    }

    if (anyRerouted) this.onChange();
  }

  removeWaypointOnWire(wire, waypointIndex) {
    if (!wire || wire.type !== 'wire') return false;
    this.deps.onBeforeChange?.();
    const removed = wire.removeWaypoint(waypointIndex);
    if (removed) this.onChange();
    return removed;
  }

  // Подвыделение точки изгиба
  setWaypointSubSelected(shapeId, waypointIndex) {
    if (shapeId == null) {
      this.waypointSubSelected = null;
      this.renderer.setWaypointHighlight(null);
    } else {
      this.waypointSubSelected = { shapeId, waypointIndex };
      this.renderer.setWaypointHighlight({ shapeId, waypointIndex });
    }
    this.onChange();
  }

  clearWaypointSubSelection() {
    this.waypointSubSelected = null;
    this.renderer.setWaypointHighlight(null);
    this.onChange();
  }

  getWaypointSubSelected() {
    return this.waypointSubSelected;
  }

  rotateSelection(deltaDeg = 90) {
    const selected = this.getSelected().filter((s) => !this.deps.layerManager.isShapeLocked(s));
    if (!selected.length) return;
    this.deps.onBeforeChange?.();
    for (const shape of selected) {
      shape.rotation = ((shape.rotation || 0) + deltaDeg) % 360;
    }
    this.onChange();
  }

  // -------------------------------------------------------------------------
  // Прокладка проводов — ортогональная трассировка (как в КОМПАС-Электрик)
  // -------------------------------------------------------------------------
  // Черновик провода:
  //   startRef   — начало (терминал или свободная точка)
  //   startPoint — координаты начала
  //   points     — зафиксированные кликами вершины
  //   preferVertical — приоритет направления следующего сегмента
  //   hover      — текущая привязка курсора (терминал/провод/сетка)
  // -------------------------------------------------------------------------

  startWireDraftFromTerminal(terminal) {
    const ref = { shapeId: terminal.shape.id, terminal: terminal.index };
    const point = terminal.pos || this.terminalPosition(ref);
    if (!point) return;
    this.startWireDraft(ref, point, { kind: 'terminal' });
  }

  startWireDraft(ref, point, extra = {}) {
    if (!ref || !point) return;
    this.wireDraft = {
      startRef: ref,
      startPoint: { x: point.x, y: point.y },
      points: [],
      preferVertical: null,
      hover: extra,
    };
    this.renderer.setWirePreview({
      points: [{ x: point.x, y: point.y }],
      committed: 0,
      cursor: { x: point.x, y: point.y },
      snapKind: extra.kind || null,
      commitPoints: [],
    });
    this.setCursor('crosshair');
    this.onChange();
  }

  lastDraftPoint() {
    const draft = this.wireDraft;
    if (!draft) return null;
    if (draft.points.length) return draft.points[draft.points.length - 1];
    return draft.startPoint;
  }

  // Точка привязки под курсором для прокладки провода
  resolveWireAnchor(world) {
    const terminal = this.findTerminalAt(world);
    if (terminal) {
      return {
        kind: 'terminal',
        point: { x: terminal.pos.x, y: terminal.pos.y },
        ref: { shapeId: terminal.shape.id, terminal: terminal.index },
        terminal,
      };
    }
    const wireHit = this.findWireAttachment(world);
    if (wireHit) {
      return {
        kind: 'wire',
        point: { x: wireHit.point.x, y: wireHit.point.y },
        ref: { x: wireHit.point.x, y: wireHit.point.y },
        wireHit,
      };
    }
    const snapped = this.snap(world);
    return {
      kind: snapped.snapped ? snapped.type || 'grid' : null,
      point: { x: snapped.x, y: snapped.y },
      ref: { x: snapped.x, y: snapped.y },
    };
  }

  // Ближайшая точка на существующем проводе (для Т-образных соединений)
  findWireAttachment(world, excludeIds = []) {
    const tolerance = 8 / this.scale;
    const excluded = new Set(excludeIds || []);
    const shapes = this.deps.layerManager.getInteractiveShapes();
    let best = null;
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (shape.type !== 'wire' || excluded.has(shape.id)) continue;
      if (typeof shape.findSegmentAt !== 'function') continue;
      const seg = shape.findSegmentAt(world.x, world.y, tolerance);
      if (seg && (!best || seg.dist < best.dist)) {
        best = { wire: shape, segIndex: seg.index, point: seg.point, dist: seg.dist };
      }
    }
    return best;
  }

  // Маршрут черновика: начало → зафиксированные точки → курсор
  buildDraftRoute(cursorPoint, preferVertical) {
    const draft = this.wireDraft;
    if (!draft) return [];
    const anchors = [{ x: draft.startPoint.x, y: draft.startPoint.y }];
    for (const p of draft.points) {
      anchors.push({ x: p.x, y: p.y, preferVertical: p.preferVertical ?? null });
    }
    anchors.push({ x: cursorPoint.x, y: cursorPoint.y, preferVertical: preferVertical ?? null });
    return buildOrthogonalRoute(anchors);
  }

  updateWirePreview(world, shiftKey) {
    const draft = this.wireDraft;
    if (!draft) return;
    const anchor = this.resolveWireAnchor(world);

    // Проекция терминалов наружу от компонентов для превью,
    // со ступенчатым отступом для неперекрытия линий
    const baseClearance = 0;
    const staggerStep = 5;
    let startAnchor = { x: draft.startPoint.x, y: draft.startPoint.y };
    let endAnchor = { x: anchor.point.x, y: anchor.point.y };

    if (draft.startRef && draft.startRef.shapeId !== undefined && draft.startRef.shapeId !== null) {
      const comp = this.deps.layerManager.getShapeById(draft.startRef.shapeId);
      if (comp && typeof comp.getAABB === 'function') {
        const box = comp.getAABB();
        const edge = getTerminalEdge(draft.startPoint, box);
        const existing = this._countWiresOnSameEdge(draft.startRef.shapeId, edge, box);
        const clearance = computeStaggeredClearance(baseClearance, staggerStep, existing);
        startAnchor = projectTerminalOutward(draft.startPoint, box, clearance);
      }
    }
    if (anchor.ref && anchor.ref.shapeId !== undefined && anchor.ref.shapeId !== null) {
      const comp = this.deps.layerManager.getShapeById(anchor.ref.shapeId);
      if (comp && typeof comp.getAABB === 'function') {
        const box = comp.getAABB();
        const edge = getTerminalEdge(anchor.point, box);
        const existing = this._countWiresOnSameEdge(anchor.ref.shapeId, edge, box);
        const clearance = computeStaggeredClearance(baseClearance, staggerStep, existing);
        endAnchor = projectTerminalOutward(anchor.point, box, clearance);
      }
    }

    // Маршрут с обходом препятствий (A*)
    const anchors = [{ x: startAnchor.x, y: startAnchor.y }];
    for (const p of draft.points) anchors.push({ x: p.x, y: p.y });
    anchors.push({ x: endAnchor.x, y: endAnchor.y });

    const exclude = [];
    if (draft.startRef && draft.startRef.shapeId !== undefined) exclude.push(draft.startRef.shapeId);
    if (anchor.ref && anchor.ref.shapeId !== undefined) exclude.push(anchor.ref.shapeId);
    if (anchor.terminal && anchor.terminal.shape) exclude.push(anchor.terminal.shape.id);
    const obstacles = this.getObstacles(exclude);
    const avoidSegments = this.getWireSegments();

    let points = routeThrough(anchors, obstacles, { avoidSegments });

    // Восстанавливаем фактические точки терминалов для отображения
    if (points.length >= 2) {
      const startProjected = startAnchor.x !== draft.startPoint.x || startAnchor.y !== draft.startPoint.y;
      const endProjected = endAnchor.x !== anchor.point.x || endAnchor.y !== anchor.point.y;
      if (startProjected) points.unshift({ x: draft.startPoint.x, y: draft.startPoint.y });
      if (endProjected) points.push({ x: anchor.point.x, y: anchor.point.y });
    }

    this.renderer.setWirePreview({
      points,
      committed: draft.points.length,
      cursor: anchor.point,
      snapKind: anchor.kind,
      commitPoints: draft.points.map((p) => ({ x: p.x, y: p.y })),
    });
  }

  // Переключение приоритета направления (пробел / Shift)
  toggleWireOrientation() {
    if (!this.wireDraft) return;
    const current = this.wireDraft.preferVertical;
    this.wireDraft.preferVertical = current === null ? false : current === false ? true : null;
    this.onChange();
  }

  handleWireClick(world, e) {
    // Начало прокладки
    if (!this.wireDraft) {
      const anchor = this.resolveWireAnchor(world);
      this.startWireDraft(anchor.ref, anchor.point, { kind: anchor.kind });
      return;
    }

    const draft = this.wireDraft;

    // Клик по терминалу — завершение провода
    const terminal = this.findTerminalAt(world);
    if (terminal) {
      const ref = { shapeId: terminal.shape.id, terminal: terminal.index };
      this.finishWireDraft(ref, terminal.pos);
      return;
    }

    // Клик по существующему проводу — завершение с созданием узла
    const wireHit = this.findWireAttachment(world);
    if (wireHit) {
      this.finishWireDraft(
        { x: wireHit.point.x, y: wireHit.point.y },
        wireHit.point,
        wireHit
      );
      return;
    }

    // Иначе — фиксация точки изгиба
    const snapped = this.snap(world);
    const point = { x: snapped.x, y: snapped.y };
    const last = this.lastDraftPoint();
    if (last && Math.hypot(last.x - point.x, last.y - point.y) < 1 / this.scale) return;

    let prefer = draft.preferVertical;
    if (e && e.shiftKey && prefer === null) prefer = false;

    draft.points.push({ x: point.x, y: point.y, preferVertical: prefer });
    draft.preferVertical = null;
    this.onChange();
  }

  finishWireDraft(refB, pointB, wireHit = null) {
    const draft = this.wireDraft;
    if (!draft || !refB) return;
    this.wireDraft = null;
    this.renderer.setWirePreview(null);
    this.setCursor('default');

    const startPoint = draft.startPoint;
    const endPoint = pointB || this.refPoint(refB);
    if (startPoint && endPoint) {
      const dist = Math.hypot(startPoint.x - endPoint.x, startPoint.y - endPoint.y);
      // Клик по той же точке без промежуточных вершин — отмена
      if (dist < 1 / this.scale && draft.points.length === 0) {
        this.onChange();
        return;
      }
    }

    // Проекция терминалов наружу от компонентов:
    // чтобы точки сгиба не создавались внутри области компонента,
    // и линии проводов на одной грани не накладывались друг на друга
    const baseClearance = 0;
    const staggerStep = 5;
    let startAnchor = { x: startPoint.x, y: startPoint.y };
    let endAnchor = endPoint ? { x: endPoint.x, y: endPoint.y } : null;
    const actualStartPoint = { x: startPoint.x, y: startPoint.y };
    const actualEndPoint = endPoint ? { x: endPoint.x, y: endPoint.y } : null;

    if (draft.startRef && draft.startRef.shapeId !== undefined && draft.startRef.shapeId !== null) {
      const comp = this.deps.layerManager.getShapeById(draft.startRef.shapeId);
      if (comp && typeof comp.getAABB === 'function') {
        const box = comp.getAABB();
        const edge = getTerminalEdge(startPoint, box);
        const existing = this._countWiresOnSameEdge(draft.startRef.shapeId, edge, box);
        const clearance = computeStaggeredClearance(baseClearance, staggerStep, existing);
        startAnchor = projectTerminalOutward(startPoint, box, clearance);
      }
    }
    if (refB && refB.shapeId !== undefined && refB.shapeId !== null) {
      const comp = this.deps.layerManager.getShapeById(refB.shapeId);
      if (comp && typeof comp.getAABB === 'function') {
        const box = comp.getAABB();
        const edge = getTerminalEdge(endPoint, box);
        const existing = this._countWiresOnSameEdge(refB.shapeId, edge, box);
        const clearance = computeStaggeredClearance(baseClearance, staggerStep, existing);
        endAnchor = projectTerminalOutward(endPoint, box, clearance);
      }
    }

    // Полный маршрут с обходом препятствий: спина провода = внутренние вершины
    const anchors = [{ x: startAnchor.x, y: startAnchor.y }];
    for (const p of draft.points) anchors.push({ x: p.x, y: p.y });
    if (endAnchor) anchors.push({ x: endAnchor.x, y: endAnchor.y });
    const exclude = [];
    if (draft.startRef && draft.startRef.shapeId !== undefined) exclude.push(draft.startRef.shapeId);
    if (refB && refB.shapeId !== undefined) exclude.push(refB.shapeId);
    const obstacles = this.getObstacles(exclude);
    const avoidSegments = this.getWireSegments();
    let route = anchors.length >= 2 ? routeThrough(anchors, obstacles, { avoidSegments }) : [];

    // Восстанавливаем фактические точки терминалов: начало и конец
    // Проецированные точки включаем как явные waypoints,
    // чтобы getAnchorPoints() вернул [actualA, projectedA, ..., projectedB, actualB]
    let waypoints;
    const startProjected = startAnchor.x !== actualStartPoint.x || startAnchor.y !== actualStartPoint.y;
    const endProjected = endAnchor && actualEndPoint && (endAnchor.x !== actualEndPoint.x || endAnchor.y !== actualEndPoint.y);

    if (startProjected || endProjected) {
      waypoints = route.map((p) => ({ x: p.x, y: p.y }));
    } else {
      waypoints = route.slice(1, -1).map((p) => ({ x: p.x, y: p.y }));
    }

    this.deps.createWire?.(draft.startRef, refB, waypoints, wireHit);
    this.onChange();
  }

  cancelWire() {
    if (!this.wireDraft) return;
    this.wireDraft = null;
    this.renderer.setWirePreview(null);
    this.setCursor('default');
    this.onChange();
  }

  // Завершение прокладки по Enter — в последней зафиксированной точке
  finishWireDraftFree() {
    const draft = this.wireDraft;
    if (!draft) return;
    if (draft.points.length === 0) {
      this.cancelWire();
      return;
    }
    const last = this.lastDraftPoint();
    if (!last) {
      this.cancelWire();
      return;
    }
    this.finishWireDraft({ x: last.x, y: last.y }, { x: last.x, y: last.y });
  }

  // Совместимость со старым API
  startWire(ref) {
    const point = this.refPoint(ref);
    if (point) this.startWireDraft(ref, point);
  }

  finishWireWith(ref) {
    this.finishWireDraft(ref, this.refPoint(ref));
  }

  handleWireTerminal(terminal) {
    if (this.wireDraft) {
      this.finishWireDraft(
        { shapeId: terminal.shape.id, terminal: terminal.index },
        terminal.pos
      );
    } else {
      this.startWireDraftFromTerminal(terminal);
    }
  }

  makeWireRef(world) {
    return this.resolveWireAnchor(world).ref;
  }

  findWireAt(world) {
    const tolerance = 6 / this.scale;
    const shapes = this.deps.layerManager.getInteractiveShapes();
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (shape.type === 'wire' && shape.hitTest(world.x, world.y, tolerance)) {
        return shape;
      }
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Рисование
  // -------------------------------------------------------------------------
  handleDrawDown(e, world) {
    const tool = this.options.tool.value;

    if (tool === 'text') {
      const snapped = this.snap(world);
      this.deps.requestText?.(snapped, (text) => {
        if (!text) return;
        const shape = new TextShape({
          x: snapped.x,
          y: snapped.y,
          text,
          fontSize: this.options.fontSize.value,
          stroke: this.options.currentStroke.value,
        });
        this.commitShape(shape);
      });
      return;
    }

    if (tool === 'line') {
      const point = this.snap(world);
      if (!this.pendingLineStart) {
        this.pendingLineStart = point;
        this.onChange();
        return;
      }
      let end = point;
      if (e.shiftKey) end = this.constrainLine(this.pendingLineStart, point);
      const start = this.pendingLineStart;
      this.pendingLineStart = null;
      this.renderer.setPreviewShape(null);
      if (Math.hypot(end.x - start.x, end.y - start.y) < 2 / this.scale) {
        this.onChange();
        return;
      }
      this.commitShape(new LineShape({ x1: start.x, y1: start.y, x2: end.x, y2: end.y, ...this.style() }));
      return;
    }

    if (tool === 'polyline') {
      const point = this.snap(world);
      if (!this.polylinePoints) {
        this.polylinePoints = [point];
        this.onChange();
        return;
      }
      const first = this.polylinePoints[0];
      if (this.polylinePoints.length >= 3 &&
        Math.hypot(first.x - point.x, first.y - point.y) < 8 / this.scale) {
        this.finishPolyline(true);
        return;
      }
      this.polylinePoints.push(point);
      this.onChange();
      return;
    }

    const point = this.snap(world);
    this.drawing = {
      tool,
      start: point,
      current: point,
      points: tool === 'freehand' ? [{ x: world.x, y: world.y }] : [],
    };
    this.updateDrawingPreview(world, e.shiftKey);
  }

  updateDrawingPreview(world, shiftKey) {
    const tool = this.options.tool.value;
    let preview = null;

    if (tool === 'line' && this.pendingLineStart) {
      let end = this.snap(world);
      if (shiftKey) end = this.constrainLine(this.pendingLineStart, end);
      preview = new LineShape({
        id: -1,
        x1: this.pendingLineStart.x,
        y1: this.pendingLineStart.y,
        x2: end.x,
        y2: end.y,
        ...this.style(),
      });
    } else if (tool === 'polyline' && this.polylinePoints) {
      const end = this.snap(world);
      const points = [...this.polylinePoints, end];
      preview = new PolylineShape({ id: -1, points, ...this.style() });
    } else if (this.drawing) {
      const d = this.drawing;
      let current = this.snap(world);

      if (tool === 'rect') {
        if (shiftKey) current = this.constrainSquare(d.start, current);
        d.current = current;
        preview = this.makeRect(d.start, current, -1);
      } else if (tool === 'circle') {
        d.current = current;
        preview = this.makeCircle(d.start, current, -1);
      } else if (tool === 'ellipse') {
        if (shiftKey) current = this.constrainSquare(d.start, current);
        d.current = current;
        preview = this.makeEllipse(d.start, current, -1);
      } else if (tool === 'freehand') {
        const last = d.points[d.points.length - 1];
        if (Math.hypot(world.x - last.x, world.y - last.y) > 2 / this.scale) {
          d.points.push({ x: world.x, y: world.y });
        }
        d.current = { x: world.x, y: world.y };
        preview = new FreehandShape({ id: -1, points: d.points, ...this.style() });
      }
    }

    this.renderer.setPreviewShape(preview);
    this.onChange();
  }

  finishDrawing() {
    const d = this.drawing;
    this.drawing = null;
    this.renderer.setPreviewShape(null);
    if (!d) return;

    const tool = d.tool;
    if (tool === 'freehand') {
      if (d.points.length >= 2) {
        this.commitShape(new FreehandShape({ points: d.points, ...this.style() }));
      }
      return;
    }

    const dist = Math.hypot(d.current.x - d.start.x, d.current.y - d.start.y);
    if (dist < 3 / this.scale) {
      this.onChange();
      return;
    }

    if (tool === 'rect') {
      this.commitShape(this.makeRect(d.start, d.current));
    } else if (tool === 'circle') {
      this.commitShape(this.makeCircle(d.start, d.current));
    } else if (tool === 'ellipse') {
      this.commitShape(this.makeEllipse(d.start, d.current));
    }
  }

  finishPolyline(close = false) {
    if (!this.polylinePoints || this.polylinePoints.length < 2) {
      this.polylinePoints = null;
      this.renderer.setPreviewShape(null);
      this.onChange();
      return;
    }
    const points = [...this.polylinePoints];
    this.polylinePoints = null;
    this.renderer.setPreviewShape(null);
    this.commitShape(new PolylineShape({ points, closed: close, ...this.style() }));
  }

  // -------------------------------------------------------------------------
  // Создание фигур
  // -------------------------------------------------------------------------
  makeRect(a, b, id = undefined) {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    return new RectangleShape({
      ...(id !== undefined ? { id } : {}),
      x,
      y,
      width: Math.abs(b.x - a.x),
      height: Math.abs(b.y - a.y),
      ...this.style(),
    });
  }

  makeCircle(center, edge, id = undefined) {
    return new CircleShape({
      ...(id !== undefined ? { id } : {}),
      x: center.x,
      y: center.y,
      radius: Math.hypot(edge.x - center.x, edge.y - center.y),
      ...this.style(),
    });
  }

  makeEllipse(center, edge, id = undefined) {
    return new EllipseShape({
      ...(id !== undefined ? { id } : {}),
      x: center.x,
      y: center.y,
      rx: Math.abs(edge.x - center.x),
      ry: Math.abs(edge.y - center.y),
      ...this.style(),
    });
  }

  commitShape(shape) {
    this.deps.onBeforeChange?.();
    const added = this.deps.layerManager.addShape(shape);
    if (!added) {
      this.deps.notify?.('Слой заблокирован', 'warning');
      this.onChange();
      return;
    }
    this.onChange();
    this.setSelection([shape]);
  }

  // -------------------------------------------------------------------------
  // Ограничения Shift
  // -------------------------------------------------------------------------
  constrainLine(start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const angle = Math.atan2(dy, dx);
    const step = Math.PI / 4;
    const snapped = Math.round(angle / step) * step;
    const len = Math.hypot(dx, dy);
    return {
      x: start.x + Math.cos(snapped) * len,
      y: start.y + Math.sin(snapped) * len,
    };
  }

  constrainSquare(start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    return {
      x: start.x + Math.sign(dx || 1) * size,
      y: start.y + Math.sign(dy || 1) * size,
    };
  }

  // -------------------------------------------------------------------------
  // Отмена текущего действия
  // -------------------------------------------------------------------------
  cancel() {
    this.drawing = null;
    this.pendingLineStart = null;
    this.polylinePoints = null;
    this.wireDraft = null;
    this.pendingComponentType = null;
    this.resizing = null;
    this.lineDragging = null;
    this.rotating = null;
    this.prefixDragging = null;
    this.pinLabelDragging = null;
    this.wireLabelDragging = null;
    this.waypointDragging = null;
    this.segmentDragging = null;
    this.vertexDragging = null;
    this.endpointDragging = null;
    this.dragSnapOffset = null;
    this.dragSnapType = null;
    this.dragging = false;
    this.dragItems = [];
    this.dragIds = [];
    this.selecting = false;
    this.selectionStartClient = null;
    this.renderer.setPreviewShape(null);
    this.renderer.setWirePreview(null);
    this.renderer.setGhost(null);
    this.renderer.setSnapPoint(null);
    this.renderer.endSelectionRect();
    this.setCursor('default');
    this.onChange();
  }

  // Утилита для внешнего кода (дублирование через Ctrl+D и т.п.)
  static nextId() {
    return getNextShapeId();
  }
}
