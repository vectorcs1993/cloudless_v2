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
  createShapeFromJSON,
  getHandlesForShape,
  getPrefixHandle,
  getNextShapeId,
  closestPointOnPolyline,
} from './ShapeLibrary.js';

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
    this.rotating = null;
  this.prefixDragging = null;
  this.pendingWire = null;
  this.pendingComponentType = null;

  // Состояние перетаскивания точки изгиба
  this.waypointDragging = null;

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
    const selected = this.getSelected();
    if (selected.length === 1 && selected[0].type === 'component') {
      const handle = getPrefixHandle(selected[0], this.scale);
      if (handle) {
        if (Math.hypot(handle.x - world.x, handle.y - world.y) <= handle.hitRadius) {
          return { shape: selected[0] };
        }
      }
    }
    return null;
  }

  hitWaypoint(world) {
    const selected = this.getSelected();
    if (selected.length !== 1) return null;
    const shape = selected[0];
    if (shape.type !== 'wire') return null;
    const tolerance = 10 / this.scale;
    const idx = shape.hitWaypoint(world.x, world.y, tolerance);
    if (idx >= 0) {
      return { shape, waypointIndex: idx };
    }
    return null;
  }

  findComponentByPrefix(world) {
    const shapes = this.deps.layerManager.getInteractiveShapes();
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (shape.type !== 'component') continue;
      const handle = getPrefixHandle(shape, this.scale);
      if (!handle) continue;
      if (Math.hypot(handle.x - world.x, handle.y - world.y) <= handle.hitRadius) {
        return shape;
      }
    }
    return null;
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
      this.handleWireClick(world);
      return;
    }
    if (tool === 'select') {
      // Проверяем клик по префиксу выделенного
      const prefixHit = this.hitPrefix(world);
      const waypointHit = this.hitWaypoint(world);
      if (waypointHit) {
        this.deps.onBeforeChange?.();
        this.startWaypointDrag(waypointHit.shape, waypointHit.waypointIndex, world);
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

    if (this.pendingWire) {
      const from = this.refPoint(this.pendingWire);
      if (from) {
        const target = this.snap(world);
        this.renderer.setWirePreview({ from, to: target });
      }
      this.onChange();
    }

    if (this.panning) {
      this.updatePan(e);
      return;
    }

    if (this.resizing) {
      this.updateResize(world);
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

    if (this.waypointDragging) {
      this.updateWaypointDrag(world);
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
      this.setCursor(this.findTerminalAt(world) ? 'crosshair' : 'default');
    } else {
      const terminal = this.findTerminalAt(world);
      const handle = this.hitHandle(world);
      const prefixHit = this.hitPrefix(world);
      const waypointHit = this.hitWaypoint(world);
      const shape = this.findShapeAt(world);
      const prefixShape = this.findComponentByPrefix(world);
      let cursor = 'default';
      let hovered = null;
      if (terminal) cursor = 'crosshair';
      else if (handle) { cursor = HANDLE_CURSORS[handle.name] || 'move'; hovered = handle.shape; }
      else if (prefixHit) { cursor = 'grab'; hovered = prefixHit.shape; }
      else if (prefixShape) { cursor = 'grab'; hovered = prefixShape; }
      else if (waypointHit) { cursor = 'move'; hovered = waypointHit.shape; }
      else if (shape) { cursor = 'move'; hovered = shape; }
      this.setCursor(cursor);
      this.renderer.setHovered(hovered);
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

    // Завершение провода протяжкой (терминал → терминал или свободный конец)
    if (this.pendingWire && (this.options.tool.value === 'wire' || this.options.tool.value === 'select')) {
      const world = this.world(e);
      const terminal = this.findTerminalAt(world);
      if (terminal) {
        const ref = { shapeId: terminal.shape.id, terminal: terminal.index };
        if (!this.sameRefPoint(this.pendingWire, ref)) {
          this.finishWireWith(ref);
          return;
        }
      } else if (this.options.tool.value === 'wire') {
        const from = this.refPoint(this.pendingWire);
        if (from && this.pendingWire.shapeId === undefined) {
          const dist = Math.hypot(world.x - from.x, world.y - from.y);
          if (dist > 4 / this.scale) {
            const snapped = this.snap(world);
            this.finishWireWith({ x: snapped.x, y: snapped.y });
            return;
          }
        }
      }
    }

    if (this.resizing) {
      this.resizing = null;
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
    if (this.waypointDragging) {
      this.waypointDragging = null;
      this.setCursor('default');
      this.onChange();
      return;
    }
    if (this.dragging) {
      this.dragging = false;
      this.dragItems = [];
      this.dragIds = [];
      this.dragInSnap = false;
      this.dragSnapType = null;
      this.setCursor('default');
      this.onChange();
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
      this.dragging = false;
      this.dragItems = [];
      this.dragIds = [];
      this.dragInSnap = false;
      this.dragSnapType = null;
    }
    if (this.resizing) this.resizing = null;
    if (this.rotating) this.rotating = null;
    if (this.prefixDragging) this.prefixDragging = null;
    if (this.waypointDragging) this.waypointDragging = null;
    if (this.selecting) {
      this.selecting = false;
      this.renderer.endSelectionRect();
    }
    this.renderer.setHovered(null);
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

    const shape = this.findShapeAt(world);
    if (!shape) return;
    if (shape.type === 'component' && shape.componentType === 'switch') {
      this.deps.toggleSwitch?.(shape);
    } else if (shape.type === 'text') {
      this.deps.editText?.(shape);
    } else if (shape.type === 'wire') {
      // Двойной клик по проводу — добавить точку изгиба
      this.addWaypointOnWire(shape, world);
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
    const terminal = this.findTerminalAt(world);
    if (terminal) {
      this.handleWireTerminal(terminal);
      return;
    }

    if (this.pendingWire) {
      this.cancelWire();
      return;
    }

    const handle = this.hitHandle(world);
    if (handle) {
      this.deps.onBeforeChange?.();
      if (handle.name === 'rot') this.startRotate(handle.shape, world);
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

    // Клик по проводу в пустое место — создать узел (junction) на проводе
    if (!shape && !e.ctrlKey && !e.metaKey) {
      const wire = this.findWireAt(world);
      if (wire) {
        this.deps.addJunctionOnWire?.(wire, world);
        return;
      }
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
      json: shape.toJSON(),
    };
    this.setCursor(HANDLE_CURSORS[handleName] || 'nwse-resize');
  }

  updateResize(world) {
    const state = this.resizing;
    if (!state) return;
    const shape = state.shape;
    shape.loadFromJSON(state.json);

    const local = shape.toLocal(world.x, world.y);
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
    const ox = sx !== 1 ? left : b.x;
    const oy = sy !== 1 ? top : b.y;
    shape.scaleGeometry(sx, sy, ox, oy);
    this.onChange();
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
    if (shiftKey) deg = Math.round(deg / 15) * 15;
    shape.rotation = deg;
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
  // Точки изгиба (waypoints)
  // -------------------------------------------------------------------------
  startWaypointDrag(shape, waypointIndex, world) {
    const wp = shape.waypoints[waypointIndex];
    this.waypointDragging = {
      shape,
      waypointIndex,
      startWorld: { x: world.x, y: world.y },
      startWpX: wp.x,
      startWpY: wp.y,
    };
    this.setCursor('grabbing');
  }

  updateWaypointDrag(world) {
    const state = this.waypointDragging;
    if (!state) return;
    const { shape, waypointIndex, startWorld, startWpX, startWpY } = state;
    // Универсальная привязка — та же система, что для всех объектов
    const snapped = this.snapToWorld({ x: startWpX + (world.x - startWorld.x), y: startWpY + (world.y - startWorld.y) });
    shape.waypoints[waypointIndex] = { x: snapped.x, y: snapped.y };
    this.onChange();
  }

  addWaypointOnWire(wire, world) {
    if (!wire || wire.type !== 'wire') return;
    // Универсальная привязка — та же система, что для всех объектов
    const snapped = this.snapToWorld(world);
    // Проверяем, нет ли уже точки в этом месте
    if (wire.waypoints) {
      for (const wp of wire.waypoints) {
        if (Math.abs(wp.x - snapped.x) < 5 && Math.abs(wp.y - snapped.y) < 5) {
          return; // Уже есть
        }
      }
    } else {
      wire.waypoints = [];
    }
    wire.waypoints.push({ x: snapped.x, y: snapped.y });
    this.onChange();
  }

  removeWaypointOnWire(wire, waypointIndex) {
    if (!wire || wire.type !== 'wire') return;
    if (!wire.waypoints || waypointIndex < 0 || waypointIndex >= wire.waypoints.length) return;
    wire.waypoints.splice(waypointIndex, 1);
    this.onChange();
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
  // Провода
  // -------------------------------------------------------------------------
  makeWireRef(world) {
    const terminal = this.findTerminalAt(world);
    if (terminal) return { shapeId: terminal.shape.id, terminal: terminal.index };
    const snapped = this.snap(world);
    return { x: snapped.x, y: snapped.y };
  }

  startWire(ref) {
    this.pendingWire = ref;
    const from = this.refPoint(ref) || { x: 0, y: 0 };
    this.renderer.setWirePreview({ from, to: from });
    this.setCursor('crosshair');
    this.onChange();
  }

  finishWireWith(ref) {
    const a = this.pendingWire;
    this.pendingWire = null;
    this.renderer.setWirePreview(null);
    if (!a || !ref || this.sameRefPoint(a, ref)) {
      this.onChange();
      return;
    }
    this.deps.createWire?.(a, ref);
    this.setCursor('default');
    this.onChange();
  }

  handleWireClick(world) {
    // Сначала проверяем терминал — приоритет выше
    const terminal = this.findTerminalAt(world);
    if (terminal) {
      const ref = { shapeId: terminal.shape.id, terminal: terminal.index };
      if (!this.pendingWire) this.startWire(ref);
      else this.finishWireWith(ref);
      return;
    }

    // Клик по существующему проводу — начинаем провод от привязанной точки
    const wire = this.findWireAt(world);
    if (wire) {
      const points = wire.getPoints();
      if (points.length >= 2) {
        const closest = closestPointOnPolyline(world, points);
        const snapped = this.snap(closest.point);
        const ref = { x: snapped.x, y: snapped.y };
        if (!this.pendingWire) this.startWire(ref);
        else this.finishWireWith(ref);
        return;
      }
    }

    // Иначе — от привязанной точки (терминал или сетка)
    const ref = this.makeWireRef(world);
    if (!this.pendingWire) this.startWire(ref);
    else this.finishWireWith(ref);
  }

  findWireAt(world) {
    const tolerance = 6 / this.scale;
    const shapes = this.deps.layerManager.getInteractiveShapes();
    // Ищем в обратном порядке (сверху вниз, как в findShapeAt)
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (shape.type === 'wire' && shape.hitTest(world.x, world.y, tolerance)) {
        return shape;
      }
    }
    return null;
  }

  handleWireTerminal(terminal) {
    const ref = { shapeId: terminal.shape.id, terminal: terminal.index };
    if (!this.pendingWire) this.startWire(ref);
    else this.finishWireWith(ref);
  }

  cancelWire() {
    if (!this.pendingWire) return;
    this.pendingWire = null;
    this.renderer.setWirePreview(null);
    this.setCursor('default');
    this.onChange();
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
    this.pendingWire = null;
    this.pendingComponentType = null;
    this.resizing = null;
    this.rotating = null;
    this.prefixDragging = null;
    this.waypointDragging = null;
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
