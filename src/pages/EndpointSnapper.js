// ============================================================================
// EndpointSnapper.js — привязки курсора
//  • сетка
//  • концы / углы / середины / центры фигур
//  • терминалы электрических компонентов
//  • пересечения отрезков
// ============================================================================

import { distToSegment } from './ShapeLibrary.js';

function segmentIntersection(a, b, c, d) {
  const rX = b.x - a.x;
  const rY = b.y - a.y;
  const sX = d.x - c.x;
  const sY = d.y - c.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((c.x - a.x) * sY - (c.y - a.y) * sX) / denom;
  const u = ((c.x - a.x) * rY - (c.y - a.y) * rX) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + t * rX, y: a.y + t * rY };
}

export class EndpointSnapper {
  constructor(getShapes, getOptions) {
    this.getShapes = getShapes;
    this.getOptions = getOptions;
  }

  options() {
    const o = this.getOptions ? this.getOptions() : {};
    return {
      gridStep: o.gridStep || 50,
      snapDistance: o.snapDistance !== undefined ? o.snapDistance : 10,
      snapToGrid: o.snapToGrid !== false,
      snapToEndpoints: o.snapToEndpoints !== false,
      snapToMidpoint: o.snapToMidpoint !== false,
      snapToCenter: o.snapToCenter !== false,
      snapToIntersection: o.snapToIntersection !== false,
    };
  }

  segmentsOf(shape) {
    if (!shape || !shape.visible) return [];
    const segs = [];
    if (shape.type === 'line') {
      segs.push([{ x: shape.x1, y: shape.y1 }, { x: shape.x2, y: shape.y2 }]);
    } else if (shape.type === 'polyline' || shape.type === 'freehand') {
      const pts = shape.points || [];
      for (let i = 0; i < pts.length - 1; i++) {
        segs.push([{ x: pts[i].x, y: pts[i].y }, { x: pts[i + 1].x, y: pts[i + 1].y }]);
      }
      if (shape.closed && pts.length > 2) {
        segs.push([{ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y }, { x: pts[0].x, y: pts[0].y }]);
      }
    } else if (shape.type === 'wire' && typeof shape.getPoints === 'function') {
      const pts = shape.getPoints();
      for (let i = 0; i < pts.length - 1; i++) segs.push([pts[i], pts[i + 1]]);
    } else if (shape.type === 'rectangle') {
      const { x, y, width: w, height: h } = shape.getBounds();
      const p = [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ];
      for (let i = 0; i < 4; i++) segs.push([p[i], p[(i + 1) % 4]]);
    }
    return segs;
  }

  findIntersections(shapes) {
    const segs = [];
    for (const s of shapes) {
      for (const seg of this.segmentsOf(s)) segs.push(seg);
      if (segs.length > 400) return [];
    }
    const result = [];
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        const p = segmentIntersection(segs[i][0], segs[i][1], segs[j][0], segs[j][1]);
        if (p) result.push(p);
      }
    }
    return result;
  }

  snap(x, y, excludeIds = [], scale = 1) {
    const opt = this.options();
    const tolerance = opt.snapDistance / (scale || 1);
    const excluded = new Set(excludeIds || []);
    let best = null;

    const consider = (cx, cy, type, target) => {
      const d = Math.hypot(cx - x, cy - y);
      if (d <= tolerance && (!best || d < best.dist)) {
        best = { x: cx, y: cy, type, target, dist: d };
      }
    };

    if (opt.snapToGrid) {
      const step = opt.gridStep || 50;
      consider(Math.round(x / step) * step, Math.round(y / step) * step, 'grid');
    }

    const shapes = (this.getShapes ? this.getShapes() : []).filter(
      (s) => s && s.visible && !excluded.has(s.id)
    );

    if (opt.snapToEndpoints || opt.snapToMidpoint || opt.snapToCenter) {
      for (const shape of shapes) {
        const points = shape.getSnapPoints ? shape.getSnapPoints() : [];
        for (const p of points) {
          if ((p.type === 'endpoint' || p.type === 'terminal' || p.type === 'corner') && !opt.snapToEndpoints) continue;
          if (p.type === 'midpoint' && !opt.snapToMidpoint) continue;
          if (p.type === 'center' && !opt.snapToCenter) continue;
          consider(p.x, p.y, p.type, shape.id);
        }
      }
    }

    if (opt.snapToIntersection) {
      for (const p of this.findIntersections(shapes)) {
        consider(p.x, p.y, 'intersection');
      }
    }

    if (best) {
      return { x: best.x, y: best.y, snapped: true, type: best.type, target: best.target };
    }
    return { x, y, snapped: false, type: null, target: null };
  }

  // -------------------------------------------------------------------------
  // Привязка позиции компонента (для drag-and-drop и ghost-размещения)
  // Компонент привязывается по ближайшей точке: терминалы > углы bounding box > центр
  // -------------------------------------------------------------------------
  snapComponent(x, y, excludeIds = [], scale = 1) {
    const opt = this.options();
    const tolerance = opt.snapDistance / (scale || 1);
    const excluded = new Set(excludeIds || []);
    let best = null;

    const consider = (cx, cy, type, dist) => {
      if (dist <= tolerance && (!best || dist < best.dist)) {
        best = { x: cx, y: cy, type, dist };
      }
    };

    // 1. Сетка — базовая привязка
    if (opt.snapToGrid) {
      const step = opt.gridStep || 50;
      const gx = Math.round(x / step) * step;
      const gy = Math.round(y / step) * step;
      consider(gx, gy, 'grid', Math.hypot(gx - x, gy - y));
    }

    const shapes = (this.getShapes ? this.getShapes() : []).filter(
      (s) => s && s.visible && !excluded.has(s.id)
    );

    // 2. Терминалы и snap-точки существующих фигур
    if (opt.snapToEndpoints || opt.snapToMidpoint || opt.snapToCenter) {
      for (const shape of shapes) {
        const points = shape.getSnapPoints ? shape.getSnapPoints() : [];
        for (const p of points) {
          if ((p.type === 'endpoint' || p.type === 'terminal' || p.type === 'corner') && !opt.snapToEndpoints) continue;
          if (p.type === 'midpoint' && !opt.snapToMidpoint) continue;
          if (p.type === 'center' && !opt.snapToCenter) continue;
          const d = Math.hypot(p.x - x, p.y - y);
          consider(p.x, p.y, p.type, d);
        }
      }
    }

    // 3. Пересечения
    if (opt.snapToIntersection) {
      for (const p of this.findIntersections(shapes)) {
        const d = Math.hypot(p.x - x, p.y - y);
        consider(p.x, p.y, 'intersection', d);
      }
    }

    if (best) {
      return { x: best.x, y: best.y, snapped: true, type: best.type, target: best.target };
    }
    return { x, y, snapped: false, type: null, target: null };
  }
}

// Дополнительная проверка: попадание в провод (для двойного клика / узлов)
export function distanceToWire(wire, x, y) {
  const pts = wire.getPoints ? wire.getPoints() : [];
  let min = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    min = Math.min(min, distToSegment(x, y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y));
  }
  return min;
}
