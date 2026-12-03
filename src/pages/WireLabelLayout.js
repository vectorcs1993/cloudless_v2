// ============================================================================
// WireLabelLayout.js — авторазмещение подписей номеров проводов
//  • якорь у середины самого длинного сегмента
//  • смещение по нормали к сегменту
//  • защита от наложения через сетку занятости
//  • экранные координаты (подпись не масштабируется)
// ============================================================================

import { getWireFullNumber } from './WireGraph.js';
import { normalizeDeg } from './ShapeLibrary.js';

function longestSegment(points) {
  let best = null;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (!best || len > best.len) best = { a, b, dx, dy, len, index: i };
  }
  return best;
}

/**
 * Мировой якорь подписи провода (без учёта нормального смещения).
 */
export function getWireLabelAnchor(wire) {
  const points = wire && typeof wire.getPoints === 'function' ? wire.getPoints() : [];
  if (!points || points.length < 2) return null;
  const seg = longestSegment(points);
  if (!seg || seg.len < 0.01) return null;
  const mx = (seg.a.x + seg.b.x) / 2;
  const my = (seg.a.y + seg.b.y) / 2;
  const nx = -seg.dy / seg.len;
  const ny = seg.dx / seg.len;
  const offset = wire.labelOffset || { x: 0, y: 0 };
  return {
    x: mx + (Number(offset.x) || 0),
    y: my + (Number(offset.y) || 0),
    nx,
    ny,
    segIndex: seg.index,
  };
}

/**
 * Мировые якоря подписей — для экспорта в SVG.
 */
export function computeWorldLabelAnchors(wires, options = {}) {
  const normalOffset = options.normalOffset !== undefined ? Number(options.normalOffset) : 10;
  const result = [];
  for (const wire of wires || []) {
    if (!wire) continue;
    const text = getWireFullNumber(wire).trim();
    if (!text || wire.labelVisible === false) continue;
    const anchor = getWireLabelAnchor(wire);
    if (!anchor) continue;
    result.push({
      wireId: wire.id,
      text,
      x: anchor.x + anchor.nx * normalOffset,
      y: anchor.y + anchor.ny * normalOffset,
      rotation: wire.labelRotation ? normalizeDeg(wire.labelRotation) : 0,
    });
  }
  return result;
}

function createOccupancy(cellSize) {
  const cells = new Map();
  const covered = (x, y, w, h) => {
    const x0 = Math.floor(x / cellSize);
    const y0 = Math.floor(y / cellSize);
    const x1 = Math.floor((x + w) / cellSize);
    const y1 = Math.floor((y + h) / cellSize);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        if (cells.has(`${cx}:${cy}`)) return true;
      }
    }
    return false;
  };
  const mark = (x, y, w, h) => {
    const x0 = Math.floor(x / cellSize);
    const y0 = Math.floor(y / cellSize);
    const x1 = Math.floor((x + w) / cellSize);
    const y1 = Math.floor((y + h) / cellSize);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) cells.set(`${cx}:${cy}`, true);
    }
  };
  return { covered, mark };
}

/**
 * Раскладка подписей в МИРОВЫХ координатах с защитой от наложения.
 * Подписи масштабируются вместе с холстом, как подписи выводов и префикс.
 *
 * @returns {Array<{wireId, text, x, y, width, height, fontSize}>}
 */
export function computeLabelLayout(wires, options = {}) {
  const fontSize = Math.max(8, Number(options.fontSize) || 9);
  const normalOffset = options.normalOffset !== undefined ? Number(options.normalOffset) : 8;
  const cellSize = Math.max(16, fontSize + 6);
  const occupancy = createOccupancy(cellSize);

  const result = [];
  for (const wire of wires || []) {
    if (!wire) continue;
    const text = getWireFullNumber(wire).trim();
    if (!text || wire.labelVisible === false) continue;
    const anchor = getWireLabelAnchor(wire);
    if (!anchor) continue;

    const width = Math.max(10, text.length * fontSize * 0.62 + 4);
    const height = fontSize + 3;
    const nx = anchor.nx;
    const ny = anchor.ny;
    const tx = -ny;
    const ty = nx;

    const attempts = [
      [0, 0], [1, 0], [2, 0], [-1, 0], [-2, 0],
      [0, 1], [1, 1], [-1, 1], [0, -1], [1, -1], [-1, -1],
      [0, 2], [2, 1], [-2, 1], [3, 0], [-3, 0],
    ];

    let placed = null;
    for (const [n, t] of attempts) {
      const shiftN = normalOffset + n * (height + 3);
      const shiftT = t * (width + 4);
      const x = anchor.x + nx * shiftN + tx * shiftT;
      const y = anchor.y + ny * shiftN + ty * shiftT;
      if (!occupancy.covered(x - width / 2, y - height / 2, width, height)) {
        placed = { x, y };
        break;
      }
    }
    if (!placed) {
      placed = { x: anchor.x + nx * normalOffset, y: anchor.y + ny * normalOffset };
    }
    occupancy.mark(placed.x - width / 2, placed.y - height / 2, width, height);

    result.push({
      wireId: wire.id,
      text,
      x: placed.x,
      y: placed.y,
      width,
      height,
      fontSize,
      rotation: wire.labelRotation ? normalizeDeg(wire.labelRotation) : 0,
    });
  }
  return result;
}

/**
 * Поиск подписи под экранной точкой.
 */
export function hitTestLabels(labels, worldX, worldY, padding = 2) {
  for (let i = (labels || []).length - 1; i >= 0; i--) {
    const label = labels[i];
    const w = label.width + padding * 2;
    const h = label.height + padding * 2;
    const rot = label.rotation || 0;

    if (rot === 0) {
      // Быстрая ветка без поворота
      const left = label.x - label.width / 2 - padding;
      const top = label.y - label.height / 2 - padding;
      if (worldX >= left && worldX <= left + w &&
        worldY >= top && worldY <= top + h) {
        return label;
      }
    } else {
      // Обратный поворот точки вокруг центра метки
      const rad = (-rot * Math.PI) / 180;
      const dx = worldX - label.x;
      const dy = worldY - label.y;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
      if (rx >= -w / 2 && rx <= w / 2 && ry >= -h / 2 && ry <= h / 2) {
        return label;
      }
    }
  }
  return null;
}
