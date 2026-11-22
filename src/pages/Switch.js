import { BaseElement } from './Elements.js';
import { Port } from './Port.js';

export class Switch extends BaseElement {
  constructor(id, x, y) {
    super(id, 'switch', x, y, `Рубильник ${id}`);
    this._closed = false;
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
    return this.name;
  }

  createPath(ctx) {
    // Путь для hit test - не используется для отрисовки
    ctx.beginPath();
  }

  hitTest(worldX, worldY, ctx) {
    // Проверяем попадание в поворотную систему координат
    const angleRad = (this.rotation || 0) * Math.PI / 180;
    const dx = worldX - this.x;
    const dy = worldY - this.y;
    const cos = Math.cos(-angleRad);
    const sin = Math.sin(-angleRad);
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;
    
    const halfW = this.getWidth() / 2; // 30
    const hitRadius = 4; // радиус зоны клика вокруг визуальных элементов

    // Левый провод: от -30 до -14 по Y=0
    if (Math.abs(localY) <= hitRadius && localX >= -halfW && localX <= -14) return true;
    
    // Правый провод: от 14 до 30 по Y=0
    if (Math.abs(localY) <= hitRadius && localX >= 14 && localX <= halfW) return true;
    
    // Кружки контактов (радиус 3 + запас 1px)
    if (Math.hypot(localX + 14, localY) <= 4) return true; // левый
    if (Math.hypot(localX - 14, localY) <= 4) return true; // правый
    
    // Переключатель
    if (this._closed) {
      // Замкнут - горизонтальная линия от -14 до 14
      if (Math.abs(localY) <= hitRadius && localX >= -14 && localX <= 14) return true;
    } else {
      // Разомкнут - наклонная от (-14, -2) до (12, -12)
      const x1 = -14, y1 = -2, x2 = 12, y2 = -12;
      const segLen = Math.hypot(x2 - x1, y2 - y1);
      if (segLen > 0) {
        let t = ((localX - x1) * (x2 - x1) + (localY - y1) * (y2 - y1)) / (segLen * segLen);
        t = Math.max(0, Math.min(1, t));
        const closestX = x1 + t * (x2 - x1);
        const closestY = y1 + t * (y2 - y1);
        if (Math.hypot(localX - closestX, localY - closestY) <= hitRadius) return true;
      }
    }
    
    return false;
  }

  draw(ctx, scale, isSelected, isHighlighted, isDarkTheme, showPorts, showColors, showElementAxes) {
    ctx.save();

    ctx.translate(this.x, this.y);
    ctx.rotate((this.rotation || 0) * Math.PI / 180);
    ctx.translate(-this.x, -this.y);

    const halfW = this.getWidth() / 2;
    const halfH = this.getHeight() / 2;

    // Цвет линии — жёлтый при выделении, голубой при подсветке
    let strokeColor = this.color;
    if (isSelected) strokeColor = '#e5ff00';
    else if (isHighlighted) strokeColor = '#00c8ff';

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

    // Рисуем контакт в зависимости от состояния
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
  }

  toJSON() {
    return {
      ...super.toJSON(),
      closed: this._closed,
    };
  }
}
