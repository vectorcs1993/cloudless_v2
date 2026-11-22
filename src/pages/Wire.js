import { BaseElement } from './Elements.js';
import { Port } from './Port.js';

export class Wire extends BaseElement {
  constructor(id, x_px, y_px) {
    super(id, 'wire', x_px, y_px, `Провод ${id}`);
    this._length = 100; // Длина в мм
    this._lineWidth = 2.5;
    this.color = '#0f172a';
    // Подключённые порты (ссылки на объекты Port)
    this._portA = null; // Порт A (откуда)
    this._portB = null; // Порт B (куда)
    this._elementAId = null; // ID элемента A
    this._elementBId = null; // ID элемента B
    this._portAIndex = null; // Индекс порта A
    this._portBIndex = null; // Индекс порта B
  }

  getWidth() { return this.mmToPx(this._length); }
  getHeight() { return 0; }

  getTopLeft() {
    const width = this.getWidth();
    return { x: this.x - width / 2, y: this.y };
  }

  getCalloutText() {
    return `${this.name}\nL: ${this._length} мм`;
  }

  createPath(ctx) {
    const topLeft = this.getTopLeft();
    const endX = topLeft.x + this.getWidth();
    const centerY = this.y;

    ctx.beginPath();
    ctx.moveTo(topLeft.x, centerY);
    ctx.lineTo(endX, centerY);
  }

  getPorts() {
    const ports = [];
    
    // Если порты подключены - используем их координаты
    if (this._portA && this._portB) {
      ports.push(new Port(
        this._portA.id,
        this._portA.elementId,
        this._portA.direction,
        'left',
        0, 0,
        this._portA.worldX,
        this._portA.worldY
      ));
      ports.push(new Port(
        this._portB.id,
        this._portB.elementId,
        this._portB.direction,
        'right',
        this.getWidth(), 0,
        this._portB.worldX,
        this._portB.worldY
      ));
    } else {
      // fallback - вычисляем из x,y
      const rotation = this.rotation || 0;
      const topLeft = this.getTopLeft();
      const centerY = this.y;
      const inletPos = this.rotatePoint(topLeft.x, centerY, this.x, this.y, rotation);
      const outletPos = this.rotatePoint(topLeft.x + this.getWidth(), centerY, this.x, this.y, rotation);
      
      ports.push(new Port(
        this.ports?.find(p => p.direction === 'inlet')?.id || `port_${this.id}_inlet`,
        this.id, 'inlet', 'left', 0, 0, inletPos.x, inletPos.y
      ));
      ports.push(new Port(
        this.ports?.find(p => p.direction === 'outlet')?.id || `port_${this.id}_outlet`,
        this.id, 'outlet', 'right', this.getWidth(), 0, outletPos.x, outletPos.y
      ));
    }

    return ports;
  }

  // Получить координаты порта A
  getPortACoords() {
    if (this._portA) {
      return { x: this._portA.worldX, y: this._portA.worldY };
    }
    return { x: this.x - this.getWidth() / 2, y: this.y };
  }

  // Получить координаты порта B
  getPortBCoords() {
    if (this._portB) {
      return { x: this._portB.worldX, y: this._portB.worldY };
    }
    return { x: this.x + this.getWidth() / 2, y: this.y };
  }

  // Подключить провод к конкретным портам
  connectToPorts(portA, portB) {
    this._portA = portA;
    this._portB = portB;
    this._elementAId = portA.elementId;
    this._elementBId = portB.elementId;
    this._portAIndex = portA.direction;
    this._portBIndex = portB.direction;
    
    // Обновляем координаты провода на основе портов
    this.updateFromPorts();
  }

  // Обновить координаты провода на основе портов
  updateFromPorts() {
    if (!this._portA || !this._portB) return;

    const ax = this._portA.worldX;
    const ay = this._portA.worldY;
    const bx = this._portB.worldX;
    const by = this._portB.worldY;

    // Вычисляем центр, длину и угол
    const dx = bx - ax;
    const dy = by - ay;
    const distancePx = Math.hypot(dx, dy);
    
    this.x = (ax + bx) / 2;
    this.y = (ay + by) / 2;
    
    const mmPerPx = this.getMmPerPx();
    this._length = distancePx * mmPerPx;
    
    let angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (angle < 0) angle += 360;
    this.rotation = angle;
  }

  // Переместить провод, изменив только один порт (механика КОМПАС)
  // pinnedPort - порт, который НЕ двигается (приклеен)
  // movingPort - порт, который двигается
  moveWithPinnedPort(pinnedPort, newMovingWorldX, newMovingWorldY) {
    if (!pinnedPort) return false;

    const pinnedX = pinnedPort.worldX;
    const pinnedY = pinnedPort.worldY;
    
    // Новый порт
    const newX = newMovingWorldX;
    const newY = newMovingWorldY;

    // Вычисляем центр и параметры
    const dx = newX - pinnedX;
    const dy = newY - pinnedY;
    const distancePx = Math.hypot(dx, dy);
    
    this.x = (pinnedX + newX) / 2;
    this.y = (pinnedY + newY) / 2;
    
    const mmPerPx = this.getMmPerPx();
    this._length = distancePx * mmPerPx;
    
    let angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (angle < 0) angle += 360;
    this.rotation = angle;

    return true;
  }

  getParameters() {
    return [
      { name: 'name', label: 'Имя', type: 'text', value: this.name },
      { name: 'length', label: 'Длина', type: 'number', step: 10, min: 20, value: this._length, unit: 'мм' },
    ];
  }

  allowEditRotate() {
    return true;
  }

  allowEditLineWidth() {
    return true;
  }

  toJSON() {
    return {
      ...super.toJSON(),
      length: this._length,
      elementAId: this._elementAId,
      elementBId: this._elementBId,
      portAIndex: this._portAIndex,
      portBIndex: this._portBIndex,
    };
  }
}
