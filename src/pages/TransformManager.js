// TransformManager.js - механика КОМПАС для проводов

export class TransformManager {
  constructor(interactionManager, scheduleRender) {
    this.interactionManager = interactionManager;
    this.scheduleRender = scheduleRender;
    this.isActive = false;
    this.wireElement = null;
    this.pinnedPort = null; // Порт, который НЕ двигается (приклеен)
    this.movingPort = null; // Порт, который двигается
    this.originalParameters = null;
    this.movingWorldPos = null; // Текущая позиция движения
  }

  startTransform(wire, movingPort) {
    if (!wire || !movingPort) return false;
    if (wire.type !== 'wire') return false;

    this.isActive = true;
    this.wireElement = wire;
    this.movingPort = movingPort;

    // Находим противоположный порт (приклеенный)
    const otherPort = movingPort.direction === 'inlet' || movingPort.direction === 'left'
      ? wire.ports?.find(p => p.direction === 'outlet' || p.direction === 'right')
      : wire.ports?.find(p => p.direction === 'inlet' || p.direction === 'left');

    if (!otherPort) {
      this.cancelTransform();
      return false;
    }

    this.pinnedPort = otherPort;

    // Сохраняем оригинальные параметры
    this.originalParameters = {
      length: wire._length,
      x: wire.x,
      y: wire.y,
      rotation: wire.rotation
    };

    // Начальная позиция движения
    this.movingWorldPos = { x: movingPort.worldX, y: movingPort.worldY };

    return true;
  }

  updateTransform(worldPos, gridStepM, mmPerPx, snapLengthMm, snapAngleDeg) {
    if (!this.isActive || !this.wireElement || !this.pinnedPort) {
      return false;
    }

    // Привязка позиции движения
    let snapX = worldPos.x;
    let snapY = worldPos.y;

    if (this.options?.showGrid?.value && this.options?.gridStepM?.value) {
      snapX = Math.round(worldPos.x / gridStepM) * gridStepM;
      snapY = Math.round(worldPos.y / gridStepM) * gridStepM;
    }

    const pinnedX = this.pinnedPort.worldX;
    const pinnedY = this.pinnedPort.worldY;

    // Вектор от приклеенного к движущемуся
    const dx = snapX - pinnedX;
    const dy = snapY - pinnedY;
    let distancePx = Math.hypot(dx, dy);

    // Привязка длины
    let distanceMm = distancePx * mmPerPx;
    const snappedDistanceMm = Math.round(distanceMm / snapLengthMm) * snapLengthMm;
    const finalDistanceMm = Math.max(30, snappedDistanceMm);
    const finalDistancePx = finalDistanceMm / mmPerPx;

    // Привязка угла
    let angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (angle < 0) angle += 360;

    const snapAngles = [];
    for (let a = 0; a < 360; a += snapAngleDeg) {
      snapAngles.push(a);
    }

    let minDiff = 180;
    let snappedAngle = angle;

    for (const sa of snapAngles) {
      let diff = Math.abs(angle - sa);
      if (diff > 180) diff = 360 - diff;
      if (diff < minDiff) {
        minDiff = diff;
        snappedAngle = sa;
      }
    }

    const finalAngle = minDiff <= (snapAngleDeg / 2) ? snappedAngle : angle;

    // Применяем трансформацию - меняем только координаты движущегося порта
    const rad = finalAngle * Math.PI / 180;
    const newMovingX = pinnedX + Math.cos(rad) * finalDistancePx;
    const newMovingY = pinnedY + Math.sin(rad) * finalDistancePx;

    // Обновляем провод с приклеенным портом
    this.wireElement.moveWithPinnedPort(this.pinnedPort, newMovingX, newMovingY);

    // Сохраняем позицию для отрисовки
    this.movingWorldPos = { x: newMovingX, y: newMovingY };

    return true;
  }

  endTransform(updateConnectionsCallback) {
    if (!this.isActive) return false;

    this.isActive = false;
    this.wireElement = null;
    this.pinnedPort = null;
    this.movingPort = null;
    this.originalParameters = null;
    this.movingWorldPos = null;

    if (updateConnectionsCallback) {
      setTimeout(() => updateConnectionsCallback(), 50);
    }

    this.scheduleRender?.();
    return true;
  }

  cancelTransform() {
    if (!this.isActive || !this.wireElement || !this.originalParameters) return false;

    const wire = this.wireElement;
    const orig = this.originalParameters;

    wire._length = orig.length;
    wire.x = orig.x;
    wire.y = orig.y;
    wire.rotation = orig.rotation;

    wire.updatePorts();
    wire.updateCalloutText();

    this.endTransform();
    return true;
  }

  canTransformPort(port, element) {
    if (!port || !element || element.type !== 'wire') {
      return false;
    }
    return true;
  }

  isTransforming() {
    return this.isActive;
  }

  getGhostPoints() {
    if (!this.isActive || !this.pinnedPort || !this.movingWorldPos) return [];
    return [
      { x: this.pinnedPort.worldX, y: this.pinnedPort.worldY },
      this.movingWorldPos
    ];
  }
}
