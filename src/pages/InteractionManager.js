// InteractionManager.js

import { ElementFactory } from './ElementFactory.js';

export class InteractionManager {
  constructor(canvas, elements, renderer, connectionManager, selectionManager, options, layerManager = null, currentTool) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.connectionManager = connectionManager;
    this.selectionManager = selectionManager;
    this.layerManager = layerManager;
    this.options = options;

    // Состояния
    this.isDragging = false;
    this.isPanning = false;
    this.isSelecting = false;
    this.dragElements = [];
    this.dragCallout = null;
    this.dragStartWorld = null;
    this.dragStartPan = { x: 0, y: 0 };
    this.dragStartScreen = { x: 0, y: 0 };
    this.dragStartPositions = [];
    this.selectionStart = null;
    this.autoUpdateConnections = true;

    // Режим рисования трассы
    this.traceActive = false;
    this.traceStartPort = null;
    this.traceStartPoint = null;
    this.traceGhostPoints = [];

    // Кэши для оптимизации
    this.snapCache = new Map();
    this.lastSnapCheck = 0;
    this.snapCheckThrottle = 16;
    this._dragFrameRequest = null;

    this.currentTool = currentTool; // ref

    // ========== ПЕРЕМЕЩЕНИЕ КОНЦОВ ПРОВОДА (механика КОМПАС) ==========
    this.isWirePortDragging = false;
    this.wireDragPort = null; // Порт, который двигаем
    this.wireDragPinnedPort = null; // Порт, который приклеен
    this.wireDragWire = null; // Перемещаемый провод
    this.wireDragStartWorld = null; // Начальная позиция мыши
    this.wireDragPinnedStartX = null; // Начальная X приклеенного порта
    this.wireDragPinnedStartY = null; // Начальная Y приклеенного порта
    this.wireDragPortRef = null; // Ссылка на порт для обновления worldX/Y

    this.currentSnapPoint = null;
    this.currentSnapType = null; // 'port' или 'grid'
  }

  // ========== РЕЖИМ РИСОВАНИЯ ==========

  updateSnapIndicator(worldPos) {
    if (this.currentTool?.value !== 'trace') {
      this.currentSnapPoint = null;
      this.currentSnapType = null;
      return;
    }

    // Ищем порт (приоритет)
    const port = this.findPortAt(worldPos.x, worldPos.y, 20);
    if (port && this.isInteractive(this.findElementById(port.elementId))) {
      this.currentSnapPoint = { x: port.worldX, y: port.worldY };
      this.currentSnapType = 'port';
      return;
    }

    // Нет привязки
    this.currentSnapPoint = null;
    this.currentSnapType = null;

    // Подсветка порта провода при наведении
    this.hoverWirePort = null;
    this.hoverWireElement = null;
  }

  startTrace(port) {
    if (!port) return;
    this.traceActive = true;
    this.traceStartPort = port;
    this.traceStartPoint = null;
    // КРИТИЧНО: точка старта строго из координат порта
    this.traceStartWorldPoint = { x: port.worldX, y: port.worldY };
    this.canvas.style.cursor = 'crosshair';
    if (this.onTraceStart) this.onTraceStart(port);
  }

  startTraceFromPoint(point) {
    this.traceActive = true;
    this.traceStartPort = null;
    this.traceStartPoint = point;

    this.traceStartWorldPoint = { ...point };
    this.canvas.style.cursor = 'crosshair';
    if (this.onTraceStart) this.onTraceStart(null);
  }

  cancelTrace() {
    this.traceActive = false;
    this.traceStartPort = null;
    this.traceStartPoint = null;
    this.traceStartWorldPoint = null;
    this.traceGhostPoints = [];
    this.currentSnapPoint = null;
    this.currentSnapType = null;

    if (this.renderer) {
      this.renderer.setTraceGhostPoints([]);
      this.renderer.setSnapPoint(null, null);
      this.renderer.draw();
    }

    this.canvas.style.cursor = '';
    if (this.onTraceCancel) this.onTraceCancel();
  }

  createWireFromPortToPoint(startPort, endPoint, endPort = null) {
    const activeLayer = this.layerManager?.getActiveLayer();
    if (!activeLayer || activeLayer.locked) {
      if (this.onError) this.onError('Слой заблокирован');
      return null;
    }

    let dx = endPoint.x - startPort.worldX;
    let dy = endPoint.y - startPort.worldY;
    let distance = Math.hypot(dx, dy);

    if (distance < 5) {
      if (this.onError) this.onError('Слишком короткий провод');
      return null;
    }

    const mmPerPx = this.options.mmPerPx?.value || 2;

    // Длина без привязки
    let distanceMm = distance * mmPerPx;
    const finalDistance = distance;

    // Вычисляем угол
    let angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (angle < 0) angle += 360;
    const finalAngle = angle;

    // Вычисляем конечную точку
    const rad = finalAngle * Math.PI / 180;
    const finalDx = Math.cos(rad) * finalDistance;
    const finalDy = Math.sin(rad) * finalDistance;

    const distanceMmFinal = finalDistance * mmPerPx;

    if (distanceMmFinal < 30) {
      if (this.onError) this.onError('Слишком короткий провод (мин. 30 мм)');
      return null;
    }

    const halfLengthPx = finalDistance / 2;
    const centerX = startPort.worldX + Math.cos(rad) * halfLengthPx;
    const centerY = startPort.worldY + Math.sin(rad) * halfLengthPx;

    let elementType = 'wire';
    let params = {
      length: Math.max(30, distanceMmFinal),
      rotation: finalAngle
    };

    const newId = this.layerManager?.getNextElementId();
    if (!newId) {
      if (this.onError) this.onError('Ошибка получения ID элемента');
      return null;
    }

    const newElement = ElementFactory.createElement(elementType, newId, centerX, centerY, params);
    if (!newElement) return null;

    if (newElement.ports) {
      for (const port of newElement.ports) {
        const newPortId = this.layerManager?.getNextPortId();
        if (newPortId) port.id = newPortId;
      }
    }

    newElement.updatePorts();

    const topLeft = newElement.getTopLeft();
    newElement.addCallout(newElement.x, topLeft.y - 50);
    newElement.updateCalloutText();
    newElement.showCallout = true;

    activeLayer.elements.push(newElement);

    // Подключаем провод к портам элементов (механика КОМПАС)
    const inletPort = newElement.ports.find(p => p.direction === 'inlet' || p.direction === 'left');
    const outletPort = newElement.ports.find(p => p.direction === 'outlet' || p.direction === 'right');

    if (startPort && inletPort) {
      this.connectionManager?.connectPorts(startPort, inletPort);
      newElement._portA = startPort;
      newElement._elementAId = startPort.elementId;
    }
    if (endPort && outletPort) {
      this.connectionManager?.connectPorts(endPort, outletPort);
      newElement._portB = endPort;
      newElement._elementBId = endPort.elementId;
    }

    // Обновляем координаты провода на основе подключённых портов
    newElement.updateFromPorts();

    if (this.onElementCreated) this.onElementCreated(newElement);
    return newElement;
  }

  createWireFromPointToPoint(startPoint, endPoint) {
    const activeLayer = this.layerManager?.getActiveLayer();
    if (!activeLayer || activeLayer.locked) {
      if (this.onError) this.onError('Слой заблокирован');
      return null;
    }

    let dx = endPoint.x - startPoint.x;
    let dy = endPoint.y - startPoint.y;
    let distancePx = Math.hypot(dx, dy);

    if (distancePx < 5) {
      if (this.onError) this.onError('Слишком короткий провод');
      return null;
    }

    const mmPerPx = this.options.mmPerPx?.value || 2;

    // Длина без привязки
    const distanceMm = distancePx * mmPerPx;

    // Вычисляем угол
    let angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (angle < 0) angle += 360;
    const finalAngle = angle;
    const rad = finalAngle * Math.PI / 180;

    const halfLengthPx = distancePx / 2;
    const centerX = startPoint.x + Math.cos(rad) * halfLengthPx;
    const centerY = startPoint.y + Math.sin(rad) * halfLengthPx;

    const params = {
      length: Math.max(30, distanceMm),
      rotation: finalAngle
    };

    const newId = this.layerManager?.getNextElementId();
    if (!newId) {
      if (this.onError) this.onError('Ошибка получения ID элемента');
      return null;
    }

    const newElement = ElementFactory.createElement('wire', newId, centerX, centerY, params);
    if (!newElement) return null;

    if (newElement.ports) {
      for (const port of newElement.ports) {
        const newPortId = this.layerManager?.getNextPortId();
        if (newPortId) port.id = newPortId;
      }
    }

    newElement.updatePorts();

    const topLeft = newElement.getTopLeft();
    newElement.addCallout(newElement.x, topLeft.y - 50);
    newElement.updateCalloutText();
    newElement.showCallout = true;

    activeLayer.elements.push(newElement);

    // Подключаем провод к портам
    const inletPort = newElement.ports.find(p => p.direction === 'inlet' || p.direction === 'left');
    const outletPort = newElement.ports.find(p => p.direction === 'outlet' || p.direction === 'right');

    if (startPort && inletPort) {
      this.connectionManager?.connectPorts(startPort, inletPort);
      newElement._portA = startPort;
      newElement._elementAId = startPort.elementId;
    }
    if (endPort && outletPort) {
      this.connectionManager?.connectPorts(endPort, outletPort);
      newElement._portB = endPort;
      newElement._elementBId = endPort.elementId;
    }

    // Обновляем координаты провода на основе подключённых портов
    newElement.updateFromPorts();

    if (this.onElementCreated) this.onElementCreated(newElement);
    return newElement;
  }

  createWireFromPointToPoint(startPoint, endPoint) {
    const activeLayer = this.layerManager?.getActiveLayer();
    if (!activeLayer || activeLayer.locked) {
      if (this.onError) this.onError('Слой заблокирован');
      return null;
    }

    let dx = endPoint.x - startPoint.x;
    let dy = endPoint.y - startPoint.y;
    let distancePx = Math.hypot(dx, dy);

    if (distancePx < 5) {
      if (this.onError) this.onError('Слишком короткий провод');
      return null;
    }

    const mmPerPx = this.options.mmPerPx?.value || 2;

    // Длина без привязки
    const distanceMm = distancePx * mmPerPx;

    let angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (angle < 0) angle += 360;
    const finalAngle = angle;
    const rad = finalAngle * Math.PI / 180;
    const finalDx = Math.cos(rad) * distancePx;
    const finalDy = Math.sin(rad) * distancePx;

    if (distanceMm < 30) {
      if (this.onError) this.onError('Слишком короткий провод (мин. 30 мм)');
      return null;
    }

    const halfLengthPx = distancePx / 2;
    const centerX = startPoint.x + Math.cos(rad) * halfLengthPx;
    const centerY = startPoint.y + Math.sin(rad) * halfLengthPx;

    let elementType = 'wire';
    let params = {
      length: Math.max(30, distanceMm),
      rotation: finalAngle
    };

    const newId = this.layerManager?.getNextElementId();
    if (!newId) {
      if (this.onError) this.onError('Ошибка получения ID элемента');
      return null;
    }

    const newElement = ElementFactory.createElement(elementType, newId, centerX, centerY, params);
    if (!newElement) return null;

    if (newElement.ports) {
      for (const port of newElement.ports) {
        const newPortId = this.layerManager?.getNextPortId();
        if (newPortId) port.id = newPortId;
      }
    }

    newElement.updatePorts();

    const topLeft = newElement.getTopLeft();
    newElement.addCallout(newElement.x, topLeft.y - 50);
    newElement.updateCalloutText();
    newElement.showCallout = true;

    activeLayer.elements.push(newElement);

    // Для point-to-port нет подключений к портам
    // Обновляем координаты провода на основе подключённых портов
    newElement.updateFromPorts();

    if (this.onElementCreated) this.onElementCreated(newElement);
    return newElement;
  }

  createWireFromPointToPort(startPoint, endPort) {
    const activeLayer = this.layerManager?.getActiveLayer();
    if (!activeLayer || activeLayer.locked) {
      if (this.onError) this.onError('Слой заблокирован');
      return null;
    }

    let dx = endPort.worldX - startPoint.x;
    let dy = endPort.worldY - startPoint.y;
    let distance = Math.hypot(dx, dy);

    if (distance < 5) {
      if (this.onError) this.onError('Слишком короткий провод');
      return null;
    }

    const mmPerPx = this.options.mmPerPx?.value || 2;

    // Длина без привязки
    const distanceMm = distance * mmPerPx;

    let angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (angle < 0) angle += 360;
    const finalAngle = angle;
    const rad = finalAngle * Math.PI / 180;
    const finalDx = Math.cos(rad) * distance;
    const finalDy = Math.sin(rad) * distance;

    if (distanceMm < 30) {
      if (this.onError) this.onError('Слишком короткий провод (мин. 30 мм)');
      return null;
    }

    const halfLengthPx = distance / 2;
    const centerX = startPoint.x + Math.cos(rad) * halfLengthPx;
    const centerY = startPoint.y + Math.sin(rad) * halfLengthPx;

    let elementType = 'wire';
    let params = {
      length: Math.max(30, distanceMm),
      rotation: finalAngle
    };

    const newId = this.layerManager?.getNextElementId();
    if (!newId) {
      if (this.onError) this.onError('Ошибка получения ID элемента');
      return null;
    }

    const newElement = ElementFactory.createElement(elementType, newId, centerX, centerY, params);
    if (!newElement) return null;

    if (newElement.ports) {
      for (const port of newElement.ports) {
        const newPortId = this.layerManager?.getNextPortId();
        if (newPortId) port.id = newPortId;
      }
    }

    newElement.updatePorts();

    const topLeft = newElement.getTopLeft();
    newElement.addCallout(newElement.x, topLeft.y - 50);
    newElement.updateCalloutText();
    newElement.showCallout = true;

    activeLayer.elements.push(newElement);

    // Подключаем провод к портам
    const inletPort = newElement.ports.find(p => p.direction === 'inlet' || p.direction === 'left');
    const outletPort = newElement.ports.find(p => p.direction === 'outlet' || p.direction === 'right');

    if (endPort && outletPort) {
      this.connectionManager?.connectPorts(endPort, outletPort);
      newElement._portB = endPort;
      newElement._elementBId = endPort.elementId;
    }

    // Обновляем координаты провода на основе подключённых портов
    newElement.updateFromPorts();

    if (this.onElementCreated) this.onElementCreated(newElement);
    return newElement;
  }

  handleTraceClick(worldPos) {
    if (!this.traceActive) return false;

    const startPort = this.traceStartPort;
    const startPoint = this.traceStartPoint;

    if (!startPort && !startPoint) return false;

    // Используем сохраненную точку старта
    const startWorldPoint = this.traceStartWorldPoint;
    if (!startWorldPoint) return false;

    const targetPort = this.findPortAt(worldPos.x, worldPos.y, 5);

    let newElement = null;
    if (startPort) {
      // Рисование от порта - используем мир.координаты порта
      if (targetPort && targetPort !== startPort) {
        newElement = this.createWireFromPortToPoint(
          startPort,
          { x: targetPort.worldX, y: targetPort.worldY },
          targetPort
        );
      } else {
        newElement = this.createWireFromPortToPoint(startPort, worldPos, null);
      }
    } else if (startPoint) {
      // Рисование от точки на холсте
      if (targetPort) {
        newElement = this.createWireFromPointToPort(startWorldPoint, targetPort);
      } else {
        newElement = this.createWireFromPointToPoint(startWorldPoint, worldPos);
      }
    }

    if (newElement) {
      if (this.autoUpdateConnections) {
        setTimeout(() => {
          this.connectionManager?.updateAllPortsAndConnections(
            this.options.snapDistance?.value || 10,
            this.layerManager
          );
          this.renderer?.draw();
        }, 50);
      }

      if (this.onElementCreated) this.onElementCreated(newElement);

      // После создания элемента продолжаем рисование от его выходного порта
      const outletPort = newElement.ports.find(p => p.direction === 'outlet' || p.direction === 'right');
      if (outletPort) {
        this.traceStartPort = outletPort;
        this.traceStartPoint = null;
        this.traceStartWorldPoint = { x: outletPort.worldX, y: outletPort.worldY };
      } else {
        this.cancelTrace();
      }
      return true;
    }
    return false;
  }

  updateTracePreview(worldPos) {
    if (!this.traceActive) return;
    if (!this.traceStartWorldPoint) return;

    const startPoint = this.traceStartWorldPoint;

    // Получаем точку без привязки
    const port = this.findPortAt(worldPos.x, worldPos.y, 20);
    let endPoint = port && this.isInteractive(this.findElementById(port.elementId))
      ? { x: port.worldX, y: port.worldY }
      : worldPos;

    const dx = endPoint.x - startPoint.x;
    const dy = endPoint.y - startPoint.y;
    let distancePx = Math.hypot(dx, dy);

    const mmPerPx = this.options.mmPerPx?.value || 2;

    // Длина без привязки
    const distanceMm = distancePx * mmPerPx;

    // Вычисляем угол
    let angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (angle < 0) angle += 360;
    const rad = angle * Math.PI / 180;

    endPoint = {
      x: startPoint.x + Math.cos(rad) * distancePx,
      y: startPoint.y + Math.sin(rad) * distancePx
    };
    this.currentSnapPoint = null;
    this.currentSnapType = null;

    this.traceGhostPoints = [startPoint, endPoint];

    // Передаем точку привязки в рендерер
    this.renderer?.setSnapPoint(this.currentSnapPoint, this.currentSnapType);

    this.renderer?.setTraceGhostPoints(this.traceGhostPoints);
    this.renderer?.draw();
  }


  // ========== ВСПОМОГАТЕЛЬНЫЕ МЕТОДЫ ==========

  setAutoUpdateConnections(enabled) {
    this.autoUpdateConnections = enabled;
  }

  setOnElementCreated(callback) { this.onElementCreated = callback; }
  setOnTraceStart(callback) { this.onTraceStart = callback; }
  setOnTraceCancel(callback) { this.onTraceCancel = callback; }
  setOnError(callback) { this.onError = callback; }

  isInteractive(element) {
    return !this.layerManager?.isLayerLocked(element);
  }

  getInteractiveElements() {
    return this.layerManager?.getInteractiveElements() || [];
  }

  isPointOverCallout(x, y) {
    if (!this.options.showCallouts?.value) return false;
    const elements = this.getInteractiveElements();
    for (const el of elements) {
      if (el.callouts?.length && el.showCallout !== false) {
        for (const callout of el.callouts) {
          if (callout.hitTest(x, y, this.options.scale?.value || 1, el).hit) return true;
        }
      }
    }
    return false;
  }

  findElementAt(x, y) {
    if (this.isPointOverCallout(x, y)) return null;
    const ctx = this.canvas.getContext('2d');
    const elements = this.getInteractiveElements();
    for (let i = elements.length - 1; i >= 0; i--) {
      if (elements[i].hitTest(x, y, ctx)) return elements[i];
    }
    return null;
  }

  findCalloutAt(x, y) {
    if (!this.options.showCallouts?.value) return null;
    const elements = this.getInteractiveElements();
    for (const el of elements) {
      if (el.callouts?.length && el.showCallout !== false) {
        for (const callout of el.callouts) {
          const hit = callout.hitTest(x, y, this.options.scale?.value || 1, el);
          if (hit.hit) return { callout, element: el, isHandle: hit.isHandle };
        }
      }
    }
    return null;
  }

  findPortAt(x, y, maxDist = 5) {
    if (this.isPointOverCallout(x, y)) return null;
    const ports = this.connectionManager?.getAllPorts() || [];
    let closestPort = null;
    let closestDist = maxDist;

    for (const port of ports) {
      const el = this.findElementById(port.elementId);
      if (el && !this.isInteractive(el)) continue;
      const dist = Math.hypot(port.worldX - x, port.worldY - y);
      if (dist < closestDist) {
        closestDist = dist;
        closestPort = port;
      }
    }
    return closestPort;
  }

  findElementById(id) {
    const all = this.layerManager?.getAllElements() || [];
    return all.find(el => el.id === id);
  }

  // ========== МЕТОДЫ ПЕРЕМЕЩЕНИЯ ==========

  moveWithSnap(elements, dx, dy, startPositions) {
    if (!elements?.length) return;
    this.resetToStartPositions(startPositions);

    let snapOffset = null;
    if (this.options.snapToPorts?.value && (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1)) {
      snapOffset = this.findBestSnapOffset(elements, dx, dy);
    }

    const offset = snapOffset || { ox: dx, oy: dy };
    this.applyOffsetToElements(elements, offset);

    if (snapOffset && this.autoUpdateConnections) {
      this.highlightSnappedPorts(elements, offset);
    } else {
      this.renderer?.setHighlightedPort(null);
    }
  }

  resetToStartPositions(startPositions) {
    for (const p of startPositions) {
      p.el.x = p.x;
      p.el.y = p.y;
      if (p.el.updatePorts) p.el.updatePorts();
      if (p.el.callouts && p.startCalloutPositions) {
        for (let i = 0; i < p.el.callouts.length; i++) {
          if (p.startCalloutPositions[i]) {
            p.el.callouts[i].x = p.startCalloutPositions[i].x;
            p.el.callouts[i].y = p.startCalloutPositions[i].y;
          }
        }
      }
      if (p.el.updateCalloutText) p.el.updateCalloutText();
    }
  }

  findBestSnapOffset(elements, dx, dy) {
    const now = Date.now();
    const useCache = (now - this.lastSnapCheck) < this.snapCheckThrottle;
    const movingPorts = this.getMovingPorts(elements);
    if (movingPorts.length === 0) return null;

    let staticPorts;
    if (useCache && this.snapCache.has('staticPorts')) {
      staticPorts = this.snapCache.get('staticPorts');
    } else {
      staticPorts = this.getStaticPorts(elements);
      this.snapCache.set('staticPorts', staticPorts);
      this.lastSnapCheck = now;
    }

    let bestDist = Infinity;
    let bestSnapOffset = null;
    const predictedPorts = movingPorts.map(mp => ({
      predictedX: mp.worldX + dx,
      predictedY: mp.worldY + dy,
      originalX: mp.worldX,
      originalY: mp.worldY
    }));
    const snapDistSq = (this.options.snapDistance?.value || 10) ** 2;

    for (const pred of predictedPorts) {
      for (const tp of staticPorts) {
        const dx2 = pred.predictedX - tp.worldX;
        const dy2 = pred.predictedY - tp.worldY;
        const distSq = dx2 * dx2 + dy2 * dy2;
        if (distSq < bestDist && distSq < snapDistSq) {
          bestDist = distSq;
          bestSnapOffset = { ox: tp.worldX - pred.originalX, oy: tp.worldY - pred.originalY };
          if (distSq < 25) break;
        }
      }
      if (bestDist < 25) break;
    }
    return bestSnapOffset;
  }

  getMovingPorts(elements) {
    const ports = [];
    for (const el of elements) {
      if (el.ports?.length) {
        for (const port of el.ports) {
          if (port.worldX !== undefined && port.worldY !== undefined) {
            ports.push({ ...port, elementId: el.id });
          }
        }
      }
    }
    return ports;
  }

  getStaticPorts(movingElements) {
    const movingIds = new Set(movingElements.map(el => el.id));
    const allPorts = this.connectionManager?.getAllPorts() || [];
    const staticPorts = [];
    for (const port of allPorts) {
      if (!movingIds.has(port.elementId)) {
        const el = this.findElementById(port.elementId);
        if (el && this.isInteractive(el)) staticPorts.push(port);
      }
    }
    return staticPorts;
  }

  applyOffsetToElements(elements, offset) {
    const { ox, oy } = offset;
    for (const el of elements) {
      el.x += ox;
      el.y += oy;
      if (el.updatePorts) el.updatePorts();
      if (el.callouts?.length) {
        for (const c of el.callouts) {
          c.x += ox;
          c.y += oy;
        }
      }
      if (el.updateCalloutText) el.updateCalloutText();
    }
  }

  highlightSnappedPorts(elements, snapOffset) {
    if (!snapOffset) return;
    for (const el of elements) {
      if (el.ports?.length) {
        for (const port of el.ports) {
          const staticPorts = this.getStaticPorts(elements);
          for (const sp of staticPorts) {
            const dist = Math.hypot(port.worldX - sp.worldX, port.worldY - sp.worldY);
            if (dist < (this.options.snapDistance?.value || 10)) {
              this.renderer?.setHighlightedPort(sp);
              return;
            }
          }
        }
      }
    }
    this.renderer?.setHighlightedPort(null);
  }

  clearSnapCache() { this.snapCache.clear(); }

  // ========== ПЕРЕМЕЩЕНИЕ КОНЦОВ ПРОВОДА (механика КОМПАС) ==========

  startWirePortDrag(wire, port, otherPort, startWorldPos) {
    if (!wire || !port || !otherPort) return false;

    this.isWirePortDragging = true;
    this.wireDragWire = wire;
    this.wireDragPort = port; // Порт, который двигаем
    this.wireDragPinnedPort = otherPort; // Порт, который приклеен
    this.wireDragStartWorld = startWorldPos; // Начальная позиция мыши в мировых координатах
    
    // Сохраняем НАЧАЛЬНУЮ позицию приклеенного порта (он не двигается!)
    this.wireDragPinnedStartX = otherPort.worldX;
    this.wireDragPinnedStartY = otherPort.worldY;
    
    // Сохраняем ССЫЛКУ на объект порта, который двигаем (для обновления worldX/Y)
    this.wireDragPortRef = port;

    return true;
  }

  updateWirePortDrag(worldPos) {
    if (!this.isWirePortDragging || !this.wireDragWire || !this.wireDragPinnedPort) {
      return false;
    }

    const wire = this.wireDragWire;
    const mmPerPx = this.options.mmPerPx?.value || 2;
    const snapDist = this.options.snapDistance?.value || 10;

    // Координаты приклеенного порта (НЕ двигается, используем сохранённые!)
    const pinnedX = this.wireDragPinnedStartX;
    const pinnedY = this.wireDragPinnedStartY;

    // Ищем ближайший порт для привязки
    const allPorts = this.connectionManager?.getAllPorts() || [];
    let snappedPort = null;
    let minPortDist = snapDist;

    for (const port of allPorts) {
      // Пропускаем текущий провод и его порты
      if (port.elementId === wire.id) continue;
      const dist = Math.hypot(port.worldX - worldPos.x, port.worldY - worldPos.y);
      if (dist < minPortDist) {
        minPortDist = dist;
        snappedPort = port;
      }
    }

    let finalX, finalY, finalDistancePx;

    if (snappedPort) {
      // Привязка к порту
      finalX = snappedPort.worldX;
      finalY = snappedPort.worldY;
      const dx = finalX - pinnedX;
      const dy = finalY - pinnedY;
      finalDistancePx = Math.hypot(dx, dy);

      // Подключаем к порту если ещё не подключён
      const outletPort = wire.ports?.find(p => p.direction === 'outlet' || p.direction === 'right');
      if (outletPort && snappedPort.id !== outletPort.id) {
        this.connectionManager?.connectPorts(snappedPort, outletPort);
        wire._portB = snappedPort;
        wire._elementBId = snappedPort.elementId;
      }
    } else {
      // Свободное перемещение
      const dx = worldPos.x - pinnedX;
      const dy = worldPos.y - pinnedY;
      let distancePx = Math.hypot(dx, dy);

      if (distancePx < 5) {
        distancePx = 5;
      }

      finalX = worldPos.x;
      finalY = worldPos.y;
      finalDistancePx = distancePx;
    }

    // Минимальная длина
    if (finalDistancePx < 5) {
      finalDistancePx = 5;
    }

    // Длина в миллиметрах
    const distanceMm = finalDistancePx * mmPerPx;
    const finalDistanceMm = Math.max(30, distanceMm);

    // Вычисляем угол
    const dx = finalX - pinnedX;
    const dy = finalY - pinnedY;
    let angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (angle < 0) angle += 360;
    const finalAngle = angle;
    const rad = finalAngle * Math.PI / 180;

    // Обновляем провод: центр, длина, угол
    wire.x = (pinnedX + finalX) / 2;
    wire.y = (pinnedY + finalY) / 2;
    wire._length = finalDistanceMm;
    wire.rotation = finalAngle;

    // === КРИТИЧНО: Обновляем координаты порта, который двигаем! ===
    if (this.wireDragPortRef) {
      this.wireDragPortRef.worldX = finalX;
      this.wireDragPortRef.worldY = finalY;
    }

    return true;
  }

  endWirePortDrag() {
    if (!this.isWirePortDragging) return false;

    this.isWirePortDragging = false;
    this.wireDragWire = null;
    this.wireDragPort = null;
    this.wireDragPinnedPort = null;
    this.wireDragStartWorld = null;
    this.wireDragPinnedStartX = null;
    this.wireDragPinnedStartY = null;
    this.wireDragPortRef = null;

    return true;
  }

  findBestPortSnap(worldPos, excludeElementId, maxDist = 10) {
    const allPorts = this.connectionManager?.getAllPorts() || [];
    let bestPort = null;
    let minDist = maxDist;

    for (const port of allPorts) {
      if (port.elementId === excludeElementId) continue;
      const dist = Math.hypot(port.worldX - worldPos.x, port.worldY - worldPos.y);
      if (dist < minDist) {
        minDist = dist;
        bestPort = port;
      }
    }

    return bestPort;
  }

  findWirePortAt(worldX, worldY, radius = 20) {
    // Ищем провод и определяем, какой его порт ближе к точке
    const element = this.findElementAt(worldX, worldY);
    if (!element || element.type !== 'wire') return null;

    const ports = element.ports || [];
    let closestPort = null;
    let closestDist = radius;
    const scale = this.options.scale?.value || 1;
    const mmPerPx = this.options.mmPerPx?.value || 2;

    for (const port of ports) {
      const dist = Math.hypot(port.worldX - worldX, port.worldY - worldY);
      if (dist < closestDist) {
        closestDist = dist;
        closestPort = port;
      }
    }

    return closestPort;
  }

  canDragWirePort(wirePort, wire) {
    // Проверяем, можно ли перемещать этот порт провода
    // Можно, только если на порту нет других подключений
    if (!wirePort || !wire) return false;
    
    // Если connections пустой - порт свободен для перемещения
    return wirePort.connections.length === 0;
  }

  findWirePortAtExact(worldX, worldY) {
    // Точная проверка попадания в порт провода по реальному радиусу отрисовки
    // БЕЗ findElementAt — чистая проверка расстояния до каждого порта провода
    const elements = this.getInteractiveElements();
    const scale = this.options.scale?.value || 1;
    const mmPerPx = this.options.mmPerPx?.value || 2;
    let closestPort = null;
    let closestDist = Infinity;

    for (const el of elements) {
      if (el.type !== 'wire') continue;
      const ports = el.ports || [];
      for (const port of ports) {
        const dist = Math.hypot(port.worldX - worldX, port.worldY - worldY);
        // Берём точный радиус как в draw() — без isHighlighted
        const portRadius = port.getRadius(scale, mmPerPx, false);
        if (dist <= portRadius && dist < closestDist) {
          closestDist = dist;
          closestPort = port;
        }
      }
    }

    return closestPort;
  }

  findAnyPortAtExact(worldX, worldY) {
    // Точная проверка попадания в ЛЮБОЙ порт (не только провода) по реальному радиусу
    const elements = this.getInteractiveElements();
    const scale = this.options.scale?.value || 1;
    const mmPerPx = this.options.mmPerPx?.value || 2;
    let closestPort = null;
    let closestDist = Infinity;

    for (const el of elements) {
      const ports = el.ports || [];
      for (const port of ports) {
        const dist = Math.hypot(port.worldX - worldX, port.worldY - worldY);
        const portRadius = port.getRadius(scale, mmPerPx, false);
        if (dist <= portRadius && dist < closestDist) {
          closestDist = dist;
          closestPort = port;
        }
      }
    }

    return closestPort;
  }

  // ========== ОБРАБОТЧИКИ СОБЫТИЙ ==========

  onMouseMove(e) {
    const world = this.renderer.screenToWorld(e.clientX, e.clientY);
    const rect = this.canvas.getBoundingClientRect();
    const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };

    // ========== ПЕРЕМЕЩЕНИЕ КОНЦОВ ПРОВОДА (механика КОМПАС) ==========
    if (this.isWirePortDragging) {
      this.updateWirePortDrag(world);
      // Показываем индикатор привязки к порту
      const snapDist = this.options.snapDistance?.value || 10;
      const snappedPort = this.findBestPortSnap(world, this.wireDragWire?.id, snapDist);
      if (snappedPort) {
        this.renderer?.setSnapPoint({ x: snappedPort.worldX, y: snappedPort.worldY }, 'port');
      } else {
        this.renderer?.setSnapPoint(null, null);
      }
      this.renderer.draw();
      return;
    }

    // ========== ПЕРЕМЕЩЕНИЕ ВЫНОСКИ ==========
    if (this.dragCallout) {
      const dx = world.x - this.dragStartWorld.x;
      const dy = world.y - this.dragStartWorld.y;
      this.dragCallout.callout.x = this.dragStartPositions[0].x + dx;
      this.dragCallout.callout.y = this.dragStartPositions[0].y + dy;
      this.dragCallout.element.updateCalloutText?.();
      this.renderer.draw();
      return;
    }

    // ========== ПЕРЕМЕЩЕНИЕ ЭЛЕМЕНТОВ ==========
    if (this.isDragging && this.dragElements.length) {
      const dx = world.x - this.dragStartWorld.x;
      const dy = world.y - this.dragStartWorld.y;
      if (!this._dragFrameRequest) {
        this._dragFrameRequest = requestAnimationFrame(() => {
          this.moveWithSnap(this.dragElements, dx, dy, this.dragStartPositions);
          this.renderer.draw();
          this._dragFrameRequest = null;
        });
      }
      return;
    }

    // ========== ПАН ==========
    if (this.isPanning) {
      const deltaX = screen.x - this.dragStartScreen.x;
      const deltaY = screen.y - this.dragStartScreen.y;
      this.options.panX.value = this.dragStartPan.x + deltaX;
      this.options.panY.value = this.dragStartPan.y + deltaY;
      this.renderer.draw();
      return;
    }

    // ========== РЕЖИМ РИСОВАНИЯ ==========
    if (this.traceActive) {
      // Обновляем индикатор привязки
      this.updateSnapIndicator(world);
      this.updateTracePreview(world);
      return;
    }

    if (this.currentTool?.value === 'trace' && !this.traceActive) {
      this.updateSnapIndicator(world);
      this.renderer?.setSnapPoint(this.currentSnapPoint, this.currentSnapType);
      this.renderer?.draw();
    } else if (this.currentTool?.value !== 'trace') {
      // Очищаем индикатор если не в режиме рисования
      if (this.currentSnapPoint !== null) {
        this.currentSnapPoint = null;
        this.currentSnapType = null;
        this.renderer?.setSnapPoint(null, null);
        this.renderer?.draw();
      }
    }

    // ========== ВЫДЕЛЕНИЕ ПРЯМОУГОЛЬНИКОМ ==========
    if (this.isSelecting && this.selectionStart) {
      this.selectionManager?.updateSelectionRect(screen.x, screen.y);
      this.renderer.updateSelectionRect(screen.x, screen.y);
      this.renderer.draw();
      return;
    }

    // ========== ХАЙЛАЙТИНГ ==========
    const isOverCallout = this.options.showCallouts?.value && this.isPointOverCallout(world.x, world.y);
    if (!isOverCallout) {
      const element = this.findElementAt(world.x, world.y);
      this.renderer.setHighlightedElements(element ? [element] : []);

      if (this.currentTool?.value === 'trace') {
        this.canvas.style.cursor = 'crosshair';
      } else if (this.currentTool?.value === 'select') {
        // Точная проверка попадания в порт провода по реальному радиусу отрисовки
        const wirePort = this.findWirePortAtExact(world.x, world.y);
        if (wirePort) {
          const wire = this.findElementById(wirePort.elementId);
          if (wire && wire.type === 'wire' && wire.ports && wire.ports.length === 2) {
            this.hoverWirePort = wirePort;
            this.hoverWireElement = wire;
            this.renderer.setHoverWirePort(this.hoverWirePort, this.hoverWireElement);
            if (this.canDragWirePort(wirePort, wire)) {
              this.canvas.style.cursor = 'move';
            } else {
              this.canvas.style.cursor = 'not-allowed';
            }
          } else {
            this.hoverWirePort = null;
            this.hoverWireElement = null;
            this.renderer.setHoverWirePort(null, null);
            const port = this.findAnyPortAtExact(world.x, world.y);
            this.renderer.setHighlightedPort(port);
            this.canvas.style.cursor = element ? 'pointer' : 'default';
          }
        } else {
          this.hoverWirePort = null;
          this.hoverWireElement = null;
          this.renderer.setHoverWirePort(null, null);
          const port = this.findAnyPortAtExact(world.x, world.y);
          this.renderer.setHighlightedPort(port);
          this.canvas.style.cursor = element ? 'pointer' : 'default';
        }
      } else {
        this.hoverWirePort = null;
        this.hoverWireElement = null;
        this.renderer.setHoverWirePort(null, null);
        this.canvas.style.cursor = element ? 'pointer' : 'default';
      }
    } else {
      this.renderer.setHighlightedElements([]);
      this.renderer.setHighlightedPort(null);
      this.hoverWirePort = null;
      this.hoverWireElement = null;
      this.renderer.setHoverWirePort(null, null);
      this.canvas.style.cursor = 'default';
    }
    this.renderer.draw();
  }

  onMouseDown(e) {
    const world = this.renderer.screenToWorld(e.clientX, e.clientY);
    const rect = this.canvas.getBoundingClientRect();
    const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };

    if (e.button === 2) {
      e.preventDefault();
      if (this.traceActive) {
        this.cancelTrace();
        this.renderer.draw();
      }
      return;
    }

    if (e.button === 0) {
      // Если активен режим рисования
      if (this.currentTool?.value === 'trace') {
        if (!this.traceActive) {
          // Увеличиваем радиус поиска порта до 15 пикселей
          const port = this.findPortAt(world.x, world.y, 15);
          if (port && this.isInteractive(this.findElementById(port.elementId))) {
            // ВАЖНО: передаем сам порт, а не координаты мыши
            this.startTrace(port);
          } else {
            this.startTraceFromPoint(world);
          }
          this.renderer.draw();
          return;
        } else {
          this.handleTraceClick(world);
          this.renderer.draw();
          return;
        }
      }

      // Режим выделения (select) - существующая логика
      if (this.traceActive) {
        this.cancelTrace();
        this.renderer.draw();
      }

      // ========== ПРОВЕРКА: КЛИК ПО КОНЦУ ПРОВОДА ==========
      if (this.currentTool?.value === 'select') {
        const wirePort = this.findWirePortAtExact(world.x, world.y);
        if (wirePort) {
          const wire = this.findElementById(wirePort.elementId);
          if (wire && wire.type === 'wire' && wire.ports && wire.ports.length === 2) {
            // Проверяем, можно ли перемещать этот порт
            if (this.canDragWirePort(wirePort, wire)) {
              // Находим второй порт (приклеенный)
              const otherPort = wire.ports.find(p => p.id !== wirePort.id);
              if (otherPort) {
                // Сохраняем world координаты мыши для startWirePortDrag
                this._wireDragMouseX = world.x;
                this._wireDragMouseY = world.y;
                
                this.startWirePortDrag(wire, wirePort, otherPort, world);
                this.canvas.style.cursor = 'grabbing';
                this.renderer.draw();
                return;
              }
            }
            // Порт провода найден, но перемещать нельзя — выходим
            return;
          }
        }
      }

      const callout = this.findCalloutAt(world.x, world.y);
      if (callout && this.isInteractive(callout.element)) {
        this.dragCallout = callout;
        this.dragStartWorld = world;
        this.dragStartPositions = [{ el: callout.callout, x: callout.callout.x, y: callout.callout.y }];
        this.canvas.style.cursor = 'grabbing';
        this.renderer.draw();
        return;
      }

      const isOverCallout = this.options.showCallouts?.value && this.isPointOverCallout(world.x, world.y);
      if (isOverCallout) return;

      const element = this.findElementAt(world.x, world.y);
      if (element) {
        if (!this.isInteractive(element)) return;
        if (!e.ctrlKey && !e.metaKey) {
          if (!this.renderer.selectedElements.includes(element)) {
            this.renderer.setSelectedElements([element]);
          }
        } else {
          const selected = [...this.renderer.selectedElements];
          const idx = selected.findIndex(el => el.id === element.id);
          idx === -1 ? selected.push(element) : selected.splice(idx, 1);
          this.renderer.setSelectedElements(selected);
        }
        this.isDragging = true;
        this.dragElements = [...this.renderer.selectedElements].filter(el => this.isInteractive(el));
        this.dragStartWorld = world;
        this.dragStartPositions = this.dragElements.map(el => ({
          el,
          x: el.x,
          y: el.y,
          startCalloutPositions: el.callouts?.map(c => ({ x: c.x, y: c.y })) || []
        }));
        this.canvas.style.cursor = 'grabbing';
        this.clearSnapCache();
      } else {
        if (!e.ctrlKey && !e.metaKey) {
          this.renderer.setSelectedElements([]);
        }
        this.isSelecting = true;
        this.selectionStart = { x: screen.x, y: screen.y };
        this.selectionManager?.startSelectionRect(screen.x, screen.y);
        this.renderer.startSelectionRect(screen.x, screen.y);
      }
    } else if (e.button === 1) {
      e.preventDefault();
      this.isPanning = true;
      this.dragStartPan = { x: this.options.panX.value, y: this.options.panY.value };
      this.dragStartScreen = { x: screen.x, y: screen.y };
      this.canvas.style.cursor = 'grabbing';
    }
    this.renderer.draw();
  }

  onMouseUp(e) {
    if (this.isSelecting) {
      const selected = this.selectionManager?.endSelectionRect(
        this.options.panX.value, this.options.panY.value, this.options.scale?.value || 1, this.layerManager
      ) || [];
      if (selected.length) this.renderer.setSelectedElements(selected);
      this.renderer.endSelectionRect();
      this.isSelecting = false;
      this.selectionStart = null;
      this.renderer.draw();
    }

    // ========== ЗАВЕРШЕНИЕ ПЕРЕМЕЩЕНИЯ КОНЦА ПРОВОДА ==========
    if (this.isWirePortDragging) {
      this.endWirePortDrag();
      this.renderer?.setSnapPoint(null, null);
      this.hoverWirePort = null;
      this.hoverWireElement = null;
      if (this.autoUpdateConnections) {
        setTimeout(() => {
          this.connectionManager?.updateAllPortsAndConnections(
            this.options.snapDistance?.value || 10,
            this.layerManager
          );
          this.renderer.draw();
        }, 50);
      }
      return;
    }

    if (this.isDragging && this.dragElements.length && this.autoUpdateConnections) {
      setTimeout(() => {
        this.connectionManager?.updateAllPortsAndConnections(this.options.snapDistance?.value || 10, this.layerManager);
        this.renderer.draw();
      }, 50);
    }



    this.isDragging = false;
    this.isPanning = false;
    this.isWirePortDragging = false;
    this.dragElements = [];
    this.dragCallout = null;
    this.wireDragWire = null;
    this.wireDragPort = null;
    this.wireDragPinnedPort = null;
    this.wireDragStartWorld = null;
    this.wireDragPinnedStartX = null;
    this.wireDragPinnedStartY = null;
    this.wireDragPortRef = null;
    this.dragStartPositions = [];

    if (this._dragFrameRequest) {
      cancelAnimationFrame(this._dragFrameRequest);
      this._dragFrameRequest = null;
    }

    this.clearSnapCache();

    setTimeout(() => {
      this.renderer.setHighlightedPort(null);
      this.renderer.draw();
    }, 100);
  }

  onMouseLeave() {
    // Завершаем перетаскивание элементов
    if (this.isDragging && this.dragElements.length) {
      this.isDragging = false;
      this.dragElements = [];
      this.dragStartPositions = [];

      if (this.autoUpdateConnections) {
        setTimeout(() => {
          this.connectionManager?.updateAllPortsAndConnections(
            this.options.snapDistance?.value || 10,
            this.layerManager
          );
          this.renderer?.draw();
        }, 50);
      }

      this.renderer?.setHighlightedPort(null);
      this.renderer?.draw();
    }

    // Завершаем перетаскивание выноски
    if (this.dragCallout) {
      this.dragCallout = null;
      this.dragStartPositions = [];
      this.renderer?.draw();
    }

    // Очищаем подсветку порта провода
    this.hoverWirePort = null;
    this.hoverWireElement = null;
    this.renderer?.setHoverWirePort(null, null);
    this.renderer?.draw();

    // Завершаем рисование
    if (this.traceActive) {
      this.cancelTrace();
    }

    // Завершаем выделение
    if (this.isSelecting) {
      this.isSelecting = false;
      this.selectionStart = null;
      this.renderer?.endSelectionRect();
      this.renderer?.draw();
    }

    // НОВОЕ: Очищаем индикатор привязки при уходе с канваса
    if (this.currentSnapPoint !== null || this.currentSnapType !== null) {
      this.currentSnapPoint = null;
      this.currentSnapType = null;
      this.renderer?.setSnapPoint(null, null);
      this.renderer?.draw();
    }

    // Сбрасываем курсор
    this.canvas.style.cursor = 'default';

    // Очищаем кэш
    this.clearSnapCache();
  }

  onWheel(e) {
    e.preventDefault();

    if (e.buttons & 4) {
      return;
    }

    const before = this.renderer.screenToWorld(e.clientX, e.clientY);
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    const newScale = Math.min(Math.max(this.options.scale.value * delta, 0.2), 5);
    if (newScale !== this.options.scale.value) {
      this.options.scale.value = newScale;
      const after = this.renderer.screenToWorld(e.clientX, e.clientY);
      this.options.panX.value += (after.x - before.x) * newScale;
      this.options.panY.value += (after.y - before.y) * newScale;
      this.renderer.draw();
    }
  }
}
