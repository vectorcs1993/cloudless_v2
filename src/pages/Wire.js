import { BaseElement } from './Elements.js';
import { Port } from './Port.js';

export class Wire extends BaseElement {
  constructor(id, x_px, y_px) {
    super(id, 'wire', x_px, y_px, `Провод ${id}`);
    this._length = 100; // Длина в мм
    this._lineWidth = 2.5;
    this.color = '#0f172a';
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

    return ports;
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
    };
  }
}
