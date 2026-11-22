import { BaseElement } from './Elements.js';
import { Port } from './Port.js';

export class Switch extends BaseElement {
  constructor(id, x, y) {
    super(id, 'switch', x, y, `Рубильник ${id}`);
    this._closed = false; // Состояние: false = разомкнут, true = замкнут
    this._prefix = 'QS'; // Префикс обозначения
    this._lineWidth = 2;
    this.color = '#0f172a';
  }

  getWidth() { return 60; }
  getHeight() { return 40; }

  getTopLeft() {
    return {
      x: this.x - this.getWidth() / 2,
      y: this.y - this.getHeight() / 2
    };
  }

  getCalloutText() {
    let text = `${this.name}\n${this._prefix}`;
    if (this._closed) {
      text += '\nЗамкнут';
    } else {
      text += '\nРазомкнут';
    }
    return text;
  }

  createPath(ctx) {
    // Путь для hit test - не используется для отрисовки
    ctx.beginPath();
  }

  hitTest(worldX, worldY, ctx) {
    // Для рубильника используем bounding box
    const halfW = this.getWidth() / 2;
    const halfH = this.getHeight() / 2;
    
    // Проверяем попадание в bounding box с учётом поворота
    const angleRad = (this.rotation || 0) * Math.PI / 180;
    const dx = worldX - this.x;
    const dy = worldY - this.y;
    const cos = Math.cos(-angleRad);
    const sin = Math.sin(-angleRad);
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;
    
    return Math.abs(localX) <= halfW + 5 && Math.abs(localY) <= halfH + 5;
  }

  draw(ctx, scale, isSelected, isHighlighted, isDarkTheme, showPorts, showColors, showElementAxes) {
    ctx.save();

    ctx.translate(this.x, this.y);
    ctx.rotate((this.rotation || 0) * Math.PI / 180);
    ctx.translate(-this.x, -this.y);

    const halfW = this.getWidth() / 2;
    const halfH = this.getHeight() / 2;

    // Цвет линии
    let strokeColor = this.color;
    if (isSelected) strokeColor = '#2563eb';
    else if (isHighlighted) strokeColor = '#3b82f6';

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = this._lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Левый провод
    ctx.beginPath();
    ctx.moveTo(this.x - halfW, this.y);
    ctx.lineTo(this.x - 14, this.y);
    ctx.stroke();

    // Левый контакт (кружок)
    ctx.fillStyle = strokeColor;
    ctx.beginPath();
    ctx.arc(this.x - 14, this.y, 3, 0, Math.PI * 2);
    ctx.fill();

    // Правый провод
    ctx.beginPath();
    ctx.moveTo(this.x + 14, this.y);
    ctx.lineTo(this.x + halfW, this.y);
    ctx.stroke();

    // Правый контакт (кружок)
    ctx.beginPath();
    ctx.arc(this.x + 14, this.y, 3, 0, Math.PI * 2);
    ctx.fill();

    if (this._closed) {
      // Замкнут - горизонтальная линия
      ctx.beginPath();
      ctx.moveTo(this.x - 14, this.y);
      ctx.lineTo(this.x + 14, this.y);
      ctx.stroke();
    } else {
      // Разомкнут - наклонная линия
      ctx.beginPath();
      ctx.moveTo(this.x - 14, this.y - 2);
      ctx.lineTo(this.x + 12, this.y - 12);
      ctx.stroke();
    }

    ctx.restore();

    if (showElementAxes) this.drawCenterLines(ctx, scale, isDarkTheme);
  }

  getPorts() {
    const ports = [];
    const rotation = this.rotation || 0;
    const halfW = this.getWidth() / 2;

    // Порт 1 - левый
    const port1Pos = this.rotatePoint(this.x - halfW, this.y, this.x, this.y, rotation);
    ports.push(new Port(
      this.ports?.find(p => p.direction === 'left')?.id || `port_${this.id}_left`,
      this.id, 'left', 'left', -halfW, 0, port1Pos.x, port1Pos.y
    ));

    // Порт 2 - правый
    const port2Pos = this.rotatePoint(this.x + halfW, this.y, this.x, this.y, rotation);
    ports.push(new Port(
      this.ports?.find(p => p.direction === 'right')?.id || `port_${this.id}_right`,
      this.id, 'right', 'right', halfW, 0, port2Pos.x, port2Pos.y
    ));

    return ports;
  }

  getParameters() {
    return [
      { name: 'name', label: 'Имя', type: 'text', value: this.name },
      { name: 'prefix', label: 'Префикс', type: 'text', value: this._prefix },
      { name: 'closed', label: 'Замкнут', type: 'boolean', value: this._closed },
    ];
  }

  allowEditRotate() {
    return true;
  }

  allowEditLineWidth() {
    return false;
  }

  toggle() {
    this._closed = !this._closed;
    this.updateCalloutText();
  }

  toJSON() {
    return {
      ...super.toJSON(),
      closed: this._closed,
      prefix: this._prefix,
    };
  }
}
