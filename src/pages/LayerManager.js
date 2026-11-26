// ============================================================================
// LayerManager.js — управление слоями и фигурами
// ============================================================================

export class LayerManager {
  constructor(layers, activeLayerId) {
    this.layers = layers;
    this.activeLayerId = activeLayerId;
  }

  getLayers() {
    return this.layers.value;
  }

  getActiveLayer() {
    return this.layers.value.find((l) => l.id === this.activeLayerId.value) || this.layers.value[0] || null;
  }

  getActiveLayerId() {
    return this.getActiveLayer()?.id || null;
  }

  addLayer(name = null) {
    const layer = {
      id: `layer_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: name || `Слой ${this.layers.value.length + 1}`,
      visible: true,
      locked: false,
      color: '#3f51b5',
      elements: [],
    };
    this.layers.value.push(layer);
    return layer;
  }

  removeLayer(layerId, moveElementsToLayerId = null) {
    const index = this.layers.value.findIndex((l) => l.id === layerId);
    if (index === -1) return false;
    const layer = this.layers.value[index];
    if (moveElementsToLayerId) {
      const target = this.layers.value.find((l) => l.id === moveElementsToLayerId);
      if (target) {
        for (const shape of layer.elements) {
          shape.layerId = target.id;
          target.elements.push(shape);
        }
      }
    }
    this.layers.value.splice(index, 1);
    if (this.activeLayerId.value === layerId) {
      this.activeLayerId.value = this.layers.value[0]?.id || null;
    }
    return true;
  }

  toggleLayerVisibility(layerId) {
    const layer = this.layers.value.find((l) => l.id === layerId);
    if (!layer) return false;
    layer.visible = !layer.visible;
    return true;
  }

  toggleLayerLock(layerId) {
    const layer = this.layers.value.find((l) => l.id === layerId);
    if (!layer) return false;
    layer.locked = !layer.locked;
    return true;
  }

  renameLayer(layerId, name) {
    const layer = this.layers.value.find((l) => l.id === layerId);
    if (!layer) return false;
    layer.name = name;
    return true;
  }

  getLayerOfShape(shape) {
    if (!shape) return null;
    return this.layers.value.find(
      (l) => l.elements.includes(shape) || l.elements.some((e) => e.id === shape.id)
    ) || null;
  }

  addShape(shape) {
    const layer = this.getActiveLayer();
    if (!layer || layer.locked) return false;
    shape.layerId = layer.id;
    layer.elements.push(shape);
    return true;
  }

  addShapeToLayer(shape, layerId) {
    const layer = this.layers.value.find((l) => l.id === layerId) || this.getActiveLayer();
    if (!layer || layer.locked) return false;
    shape.layerId = layer.id;
    layer.elements.push(shape);
    return true;
  }

  removeShape(shape) {
    const layer = this.getLayerOfShape(shape);
    if (!layer) return false;
    const index = layer.elements.findIndex((e) => e.id === shape.id);
    if (index === -1) return false;
    layer.elements.splice(index, 1);
    return true;
  }

  removeShapes(shapes) {
    for (const shape of shapes || []) this.removeShape(shape);
  }

  getShapeById(shapeId) {
    for (const layer of this.layers.value) {
      const shape = layer.elements.find((e) => e.id === shapeId);
      if (shape) return shape;
    }
    return null;
  }

  getAllShapes() {
    return this.layers.value.flatMap((l) => l.elements);
  }

  getVisibleShapes() {
    return this.layers.value.filter((l) => l.visible).flatMap((l) => l.elements).filter((s) => s.visible);
  }

  getInteractiveShapes() {
    return this.layers.value
      .filter((l) => l.visible && !l.locked)
      .flatMap((l) => l.elements)
      .filter((s) => s.visible && !s.locked);
  }

  isShapeLocked(shape) {
    if (!shape) return false;
    if (shape.locked) return true;
    const layer = this.getLayerOfShape(shape);
    return !!layer?.locked;
  }

  // -------------------------------------------------------------------------
  // Z-order
  // -------------------------------------------------------------------------
  bringToFront(shapes) {
    for (const shape of shapes || []) {
      const layer = this.getLayerOfShape(shape);
      if (!layer) continue;
      const idx = layer.elements.findIndex((e) => e.id === shape.id);
      if (idx === -1) continue;
      layer.elements.splice(idx, 1);
      layer.elements.push(shape);
    }
  }

  sendToBack(shapes) {
    for (const shape of shapes || []) {
      const layer = this.getLayerOfShape(shape);
      if (!layer) continue;
      const idx = layer.elements.findIndex((e) => e.id === shape.id);
      if (idx === -1) continue;
      layer.elements.splice(idx, 1);
      layer.elements.unshift(shape);
    }
  }

  raise(shapes) {
    for (const shape of shapes || []) {
      const layer = this.getLayerOfShape(shape);
      if (!layer) continue;
      const idx = layer.elements.findIndex((e) => e.id === shape.id);
      if (idx === -1 || idx === layer.elements.length - 1) continue;
      [layer.elements[idx], layer.elements[idx + 1]] = [layer.elements[idx + 1], layer.elements[idx]];
    }
  }

  lower(shapes) {
    for (const shape of shapes || []) {
      const layer = this.getLayerOfShape(shape);
      if (!layer) continue;
      const idx = layer.elements.findIndex((e) => e.id === shape.id);
      if (idx <= 0) continue;
      [layer.elements[idx], layer.elements[idx - 1]] = [layer.elements[idx - 1], layer.elements[idx]];
    }
  }
}
