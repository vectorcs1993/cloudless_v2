// Глобальный масштаб (мм/пиксель)
// Упрощено: просто синглтон для хранения масштаба

class GlobalScaleManager {
  constructor() {
    this._mmPerPx = 2.0;
  }

  getMmPerPx() {
    return this._mmPerPx;
  }

  setMmPerPx(value) {
    if (typeof value === 'number' && !isNaN(value) && value > 0) {
      this._mmPerPx = value;
    }
  }

  pxToMm(px) {
    return px * this._mmPerPx;
  }

  mmToPx(mm) {
    return mm / this._mmPerPx;
  }
}

export const globalScale = new GlobalScaleManager();
