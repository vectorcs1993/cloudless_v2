// ============================================================================
// AlignManager.js — выравнивание и распределение фигур
// ============================================================================

function unionBounds(shapes) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const shape of shapes) {
    const b = shape.getAABB ? shape.getAABB() : shape.getBounds();
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export class AlignManager {
  static align(shapes, mode) {
    if (!shapes || shapes.length < 2) return;
    const bounds = unionBounds(shapes);
    for (const shape of shapes) {
      const b = shape.getAABB ? shape.getAABB() : shape.getBounds();
      let dx = 0;
      let dy = 0;
      switch (mode) {
        case 'left':
          dx = bounds.x - b.x;
          break;
        case 'center':
          dx = bounds.x + bounds.width / 2 - (b.x + b.width / 2);
          break;
        case 'right':
          dx = bounds.x + bounds.width - (b.x + b.width);
          break;
        case 'top':
          dy = bounds.y - b.y;
          break;
        case 'middle':
          dy = bounds.y + bounds.height / 2 - (b.y + b.height / 2);
          break;
        case 'bottom':
          dy = bounds.y + bounds.height - (b.y + b.height);
          break;
        default:
          break;
      }
      if (dx || dy) shape.move(dx, dy);
    }
  }

  static distribute(shapes, axis = 'h') {
    if (!shapes || shapes.length < 3) return;
    const list = [...shapes].sort((a, b) => {
      const ba = a.getAABB ? a.getAABB() : a.getBounds();
      const bb = b.getAABB ? b.getAABB() : b.getBounds();
      return axis === 'h' ? ba.x - bb.x : ba.y - bb.y;
    });
    const centerOf = (shape) => {
      const b = shape.getAABB ? shape.getAABB() : shape.getBounds();
      return axis === 'h' ? b.x + b.width / 2 : b.y + b.height / 2;
    };
    const start = centerOf(list[0]);
    const end = centerOf(list[list.length - 1]);
    const step = (end - start) / (list.length - 1);
    list.forEach((shape, i) => {
      const target = start + step * i;
      const current = centerOf(shape);
      const delta = target - current;
      if (Math.abs(delta) < 0.001) return;
      if (axis === 'h') shape.move(delta, 0);
      else shape.move(0, delta);
    });
  }
}
