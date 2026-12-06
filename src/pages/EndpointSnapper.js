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
          if ((p.type === 'endpoint' || p.type === 'terminal' || p.type === 'corner' || p.type === 'waypoint') && !opt.snapToEndpoints) continue;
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

  /**
   * Принудительная привязка ТОЛЬКО к сетке (игнорирует snap-точки фигур).
   * Используется при перетаскивании сегментов и вершин проводов.
   * @param {number} value - координата для привязки
   * @param {number} scale - масштаб
   * @returns {{x:number, y:number, snapped:boolean, type:string}}
   */
  snapToGrid(value, scale = 1) {
    const opt = this.options();
    if (!opt.snapToGrid) return { x: value, y: value, snapped: false, type: null };
    const step = opt.gridStep || 50;
    const snapped = Math.round(value / step) * step;
    const tolerance = opt.snapDistance / (scale || 1);
    const d = Math.abs(snapped - value);
    return {
      x: snapped,
      y: snapped,
      snapped: d <= tolerance,
      type: 'grid',
    };
  }

  // -------------------------------------------------------------------------
  // Привязка при перетаскивании — "магнит" между snap-точками
  // dragSnapPoints — snap-точки перетаскиваемых фигур (с учётом текущего dx/dy мыши)
  // cursorWorld — мировые координаты курсора (для определения ближайшего терминала компонента)
  // Возвращает dx/dy — смещение, которое нужно прибавить к текущему dx/dy мыши
  // -------------------------------------------------------------------------
  snapDrag(dragSnapPoints, staticShapes, excludeIds = [], scale = 1, cursorWorld = null) {
    const opt = this.options();
    const tolerance = opt.snapDistance / (scale || 1);
    const excluded = new Set(excludeIds || []);

    let bestDx = 0;
    let bestDy = 0;
    let bestDist = Infinity;
    let snapped = false;
    let bestStaticPt = null; // { x, y } — координаты лучшей статической точки

    // 1. Разделяем drag-точки: терминалы и остальные
    const dragTerminals = [];
    const dragOtherPoints = [];
    for (const p of dragSnapPoints) {
      if (p.type === 'terminal') {
        dragTerminals.push(p);
      } else {
        dragOtherPoints.push(p);
      }
    }

    // 2. Определяем ближайший к курсору терминал перетаскиваемого компонента
    let nearestDragTerminal = null;
    if (cursorWorld && dragTerminals.length > 0) {
      let minDist = Infinity;
      for (const t of dragTerminals) {
        const d = Math.hypot(t.x - cursorWorld.x, t.y - cursorWorld.y);
        if (d < minDist) {
          minDist = d;
          nearestDragTerminal = t;
        }
      }
    }

    // 3. Snap-точки статических фигур
    const staticSnapPoints = [];
    const staticTerminals = [];
    for (const shape of staticShapes) {
      if (!shape || !shape.visible || excluded.has(shape.id)) continue;
      const pts = shape.getSnapPoints ? shape.getSnapPoints() : [];
      for (const p of pts) {
        if (p.type === 'midpoint' && !opt.snapToMidpoint) continue;
        if (p.type === 'center' && !opt.snapToCenter) continue;
        if ((p.type === 'endpoint' || p.type === 'terminal' || p.type === 'corner' || p.type === 'waypoint') && !opt.snapToEndpoints) continue;
        staticSnapPoints.push(p);
        if (p.type === 'terminal') {
          staticTerminals.push(p);
        }
      }
    }

    // 4. ПЕРЕДВИГ: приоритетное примагничивание ближайшего к курсору терминала
    // Nearest terminal → проверяем против ВСЕХ статических точек (терминалы, углы, концы)
    if (nearestDragTerminal) {
      for (const statPt of staticSnapPoints) {
        const dx = statPt.x - nearestDragTerminal.x;
        const dy = statPt.y - nearestDragTerminal.y;
        const d = Math.hypot(dx, dy);
        if (d < tolerance && d < bestDist) {
          bestDist = d;
          bestDx = dx;
          bestDy = dy;
          snapped = true;
          bestStaticPt = { x: statPt.x, y: statPt.y };
        }
      }
    }

    // 5. Остальные терминалы перетаскиваемого компонента → только против не-терминалов статических
    // (терминал-терминал уже проверен в шаге 4)
    if (nearestDragTerminal) {
      for (const dragPt of dragTerminals) {
        if (dragPt === nearestDragTerminal) continue;
        for (const statPt of staticSnapPoints) {
          if (statPt.type === 'terminal') continue;
          const dx = statPt.x - dragPt.x;
          const dy = statPt.y - dragPt.y;
          const d = Math.hypot(dx, dy);
          if (d < tolerance && d < bestDist) {
            bestDist = d;
            bestDx = dx;
            bestDy = dy;
            snapped = true;
            bestStaticPt = { x: statPt.x, y: statPt.y };
          }
        }
      }
    } else {
      // Нет терминалов — обычная проверка всех точек
      for (const dragPt of dragSnapPoints) {
        for (const statPt of staticSnapPoints) {
          const dx = statPt.x - dragPt.x;
          const dy = statPt.y - dragPt.y;
          const d = Math.hypot(dx, dy);
          if (d < tolerance && d < bestDist) {
            bestDist = d;
            bestDx = dx;
            bestDy = dy;
            snapped = true;
            bestStaticPt = { x: statPt.x, y: statPt.y };
          }
        }
      }
    }

    // 6. Если нет совпадений по точкам — привязка к сетке (fallback)
    if (!snapped && opt.snapToGrid && dragSnapPoints.length > 0) {
      const step = opt.gridStep || 50;
      let totalDx = 0;
      let totalDy = 0;
      for (const dragPt of dragSnapPoints) {
        const gx = Math.round(dragPt.x / step) * step;
        const gy = Math.round(dragPt.y / step) * step;
        totalDx += gx - dragPt.x;
        totalDy += gy - dragPt.y;
      }
      totalDx /= dragSnapPoints.length;
      totalDy /= dragSnapPoints.length;
      bestDx = totalDx;
      bestDy = totalDy;
      snapped = true;
    }

    return { dx: bestDx, dy: bestDy, snapped, snapType: snapped ? 'drag' : null, staticPt: bestStaticPt, bestDist: bestDist };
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
          if (p.type === 'midpoint' && !opt.snapToMidpoint) continue;
          if (p.type === 'center' && !opt.snapToCenter) continue;
          // endpoint, terminal, corner, waypoint — всегда учитываются при snapToEndpoints
          if ((p.type === 'endpoint' || p.type === 'terminal' || p.type === 'corner' || p.type === 'waypoint') && !opt.snapToEndpoints) continue;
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

  // -------------------------------------------------------------------------
  // Привязка при размещении нового компонента — "магнит" ближайшего терминала
  // cursorX/cursorY — мировые координаты курсора
  // terminals — массив {x, y} терминалов компонента в ЛОКАЛЬНЫХ координатах
  //
  // Алгоритм:
  //   1. Находим ближайший к курсору терминал компонента (по минимальному
  //      смещению origin: origin = cursor - terminal, ищем min |origin|)
  //   2. Ищем ближайшую статическую точку к КУРСОРУ
  //   3. Если найдена — ставим origin = staticPt - nearestTerm
  //      (ближайший терминал компонента примагнитится к staticPt)
  //   4. Иначе — привязка к сетке по курсору
  // -------------------------------------------------------------------------
  snapComponentToTerminal(cursorX, cursorY, terminals = [], excludeIds = [], scale = 1) {
    const opt = this.options();
    const tolerance = opt.snapDistance / (scale || 1);
    const excluded = new Set(excludeIds || []);

    // 1. Ближайший к курсору терминал
    //    Для каждого терминала: origin = cursor - terminal, ищем min dist(origin, 0)
    let nearestTerm = null;
    let nearestDist = Infinity;
    for (const t of terminals) {
      const d = Math.hypot(cursorX - t.x, cursorY - t.y);
      if (d < nearestDist) {
        nearestDist = d;
        nearestTerm = t;
      }
    }

    if (!nearestTerm) {
      return { x: cursorX, y: cursorY, snapped: false, type: null };
    }

    // 2. Snap-точки статических фигур
    const shapes = (this.getShapes ? this.getShapes() : []).filter(
      (s) => s && s.visible && !excluded.has(s.id)
    );

    const staticSnapPoints = [];
    for (const shape of shapes) {
      const pts = shape.getSnapPoints ? shape.getSnapPoints() : [];
      for (const p of pts) {
        if (p.type === 'midpoint' && !opt.snapToMidpoint) continue;
        if (p.type === 'center' && !opt.snapToCenter) continue;
        if ((p.type === 'endpoint' || p.type === 'terminal' || p.type === 'corner' || p.type === 'waypoint') && !opt.snapToEndpoints) continue;
        staticSnapPoints.push(p);
      }
    }

    // 3. Ближайшая статическая точка к КУРСОРУ
    //    Если курсор рядом — примагничиваем ближайший терминал компонента к ней
    let bestSnapX = 0;
    let bestSnapY = 0;
    let bestDist = Infinity;
    let snapped = false;
    let snapType = null;

    for (const statPt of staticSnapPoints) {
      const d = Math.hypot(statPt.x - cursorX, statPt.y - cursorY);
      if (d < tolerance && d < bestDist) {
        bestDist = d;
        bestSnapX = statPt.x;
        bestSnapY = statPt.y;
        snapped = true;
        snapType = statPt.type;
      }
    }

    if (snapped) {
      // Примагничиваем ближайший терминал к staticPt
      // origin = staticPt - terminal (локальные координаты)
      return { x: bestSnapX - nearestTerm.x, y: bestSnapY - nearestTerm.y, snapped, type: snapType };
    }

    // 4. Если нет совпадений — привязка к сетке по курсору
    if (opt.snapToGrid) {
      const step = opt.gridStep || 50;
      const gx = Math.round(cursorX / step) * step;
      const gy = Math.round(cursorY / step) * step;
      return { x: gx, y: gy, snapped: false, type: 'grid' };
    }

    return { x: cursorX, y: cursorY, snapped: false, type: null };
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
