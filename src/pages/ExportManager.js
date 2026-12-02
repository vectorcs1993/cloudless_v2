// ============================================================================
// ExportManager.js — экспорт/импорт схем
//  • JSON (проект + библиотека)
//  • SVG (примитивы, компоненты, провода)
//  • PNG
//  • миграция старого формата 111.html (comps/wires)
// ============================================================================

import {
  getDefinition,
  getElements,
  elementsToSVG,
  escapeXML,
} from './ComponentLibrary.js';
import { createShapeFromJSON, resetShapeIdCounter } from './ShapeLibrary.js';
import { rowsToCSV } from './WireTable.js';

const EXPORT_CSS = `
.sym{fill:none;stroke:#0f172a;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.sym-fill{fill:#0f172a;stroke:#0f172a;stroke-width:1.5}
.fill-dark{fill:#0f172a}
.txt{fill:#0f172a;font-family:sans-serif;font-size:13px;font-weight:600}
.cad-label{fill:#1d4ed8;font-family:sans-serif;font-size:12px;font-weight:600}
.cad-value{fill:#64748b;font-family:sans-serif;font-size:11px}
.wire{fill:none;stroke:#0f172a;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round}
.wire-number{fill:#1d4ed8;font-family:sans-serif;font-size:9px;font-weight:500}
`;

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function shapeTransform(shape) {
  if (!shape.rotation) return '';
  const c = shape.getCenter();
  return ` transform="rotate(${shape.rotation} ${c.x} ${c.y})"`;
}

function fillAttr(shape) {
  return shape.fill && shape.fill !== 'none' ? ` fill="${shape.fill}"` : ' fill="none"';
}

export class ExportManager {
  // -------------------------------------------------------------------------
  // Скачивание
  // -------------------------------------------------------------------------
  static downloadJSON(data, filename = 'schema.json') {
    download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), filename);
  }

  // Экспорт таблицы проводов в CSV
  static exportWireTableCSV(rows, columns, filename = 'wires.csv', options = {}) {
    const csv = rowsToCSV(rows, columns, options);
    this.downloadText('\uFEFF' + csv, filename, 'text/csv;charset=utf-8');
    return csv;
  }

  // Экспорт таблицы аппаратов в CSV
  static exportDeviceTableCSV(rows, filename = 'devices.csv') {
    const header = 'БЦО,Название,Шаблон\n';
    const csv = header + rows.map((r) =>
      `"${r.bco || ''}","${r.name || ''}","${r.templateId || ''}"`
    ).join('\n');
    this.downloadText('\uFEFF' + csv, filename, 'text/csv;charset=utf-8');
    return csv;
  }

  // Экспорт профилей нумерации в JSON
  static exportProfilesJSON(profiles, filename = 'wire-numbering-profiles.json') {
    this.downloadJSON({ version: 1, profiles: profiles || [] }, filename);
  }

  static downloadText(text, filename, mime = 'text/plain') {
    download(new Blob([text], { type: mime }), filename);
  }

  static exportPNG(canvas, filename = 'schema.png', background = '#ffffff') {
    if (!canvas) return;
    const temp = document.createElement('canvas');
    temp.width = canvas.width;
    temp.height = canvas.height;
    const ctx = temp.getContext('2d');
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, temp.width, temp.height);
    }
    ctx.drawImage(canvas, 0, 0);
    const url = temp.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
  }

  static readJSONFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          resolve(JSON.parse(reader.result));
        } catch (e) {
          reject(e);
        }
      };
      reader.onerror = reject;
      reader.readAsText(file);
    });
  }

  // -------------------------------------------------------------------------
  // SVG
  // -------------------------------------------------------------------------
  static shapeToSVG(shape) {
    if (!shape || !shape.visible) return '';
    switch (shape.type) {
      case 'line':
        return `<line x1="${num(shape.x1)}" y1="${num(shape.y1)}" x2="${num(shape.x2)}" y2="${num(shape.y2)}"` +
          ` stroke="${shape.stroke}" stroke-width="${num(shape.strokeWidth)}" stroke-linecap="round"${shapeTransform(shape)}/>`;
      case 'rectangle':
        return `<rect x="${num(shape.x)}" y="${num(shape.y)}" width="${num(shape.width)}" height="${num(shape.height)}"` +
          ` stroke="${shape.stroke}" stroke-width="${num(shape.strokeWidth)}"${fillAttr(shape)}${shapeTransform(shape)}/>`;
      case 'circle':
        return `<circle cx="${num(shape.x)}" cy="${num(shape.y)}" r="${num(shape.radius)}"` +
          ` stroke="${shape.stroke}" stroke-width="${num(shape.strokeWidth)}"${fillAttr(shape)}${shapeTransform(shape)}/>`;
      case 'ellipse':
        return `<ellipse cx="${num(shape.x)}" cy="${num(shape.y)}" rx="${num(shape.rx)}" ry="${num(shape.ry)}"` +
          ` stroke="${shape.stroke}" stroke-width="${num(shape.strokeWidth)}"${fillAttr(shape)}${shapeTransform(shape)}/>`;
      case 'text':
        return `<text x="${num(shape.x)}" y="${num(shape.y)}" fill="${shape.stroke}"` +
          ` font-family="${escapeXML(shape.fontFamily || 'Arial')}" font-size="${num(shape.fontSize)}"` +
          ` dominant-baseline="hanging"${shapeTransform(shape)}>${escapeXML(shape.text)}</text>`;
      case 'polyline':
      case 'freehand': {
        const points = (shape.points || []).map((p) => `${p.x},${p.y}`).join(' ');
        const tag = shape.closed ? 'polygon' : 'polyline';
        return `<${tag} points="${points}" stroke="${shape.stroke}" stroke-width="${num(shape.strokeWidth)}"` +
          ` stroke-linecap="round" stroke-linejoin="round"${shape.closed ? fillAttr(shape) : ' fill="none"'}${shapeTransform(shape)}/>`;
      }
      case 'component': {
        const def = getDefinition(shape.componentType);
        if (!def) return '';
        const inner = elementsToSVG(getElements(shape.componentType, shape.closed));
        const bco = typeof shape.getBco === 'function' ? shape.getBco() : shape.label;
        let labels = '';
        if (bco) {
          labels += `<text class="cad-label" x="0" y="${def.labelY}" text-anchor="middle" transform="rotate(${-shape.rotation})">${escapeXML(bco)}</text>`;
        }
        if (shape.value) {
          labels += `<text class="cad-value" x="0" y="${def.labelY + 13}" text-anchor="middle" transform="rotate(${-shape.rotation})">${escapeXML(shape.value)}</text>`;
        }
        return `<g transform="translate(${num(shape.x)} ${num(shape.y)}) rotate(${num(shape.rotation)})">${inner}${labels}</g>`;
      }
      case 'wire': {
        const pts = shape.getPoints ? shape.getPoints() : [];
        if (pts.length < 2) return '';
        const d = 'M' + pts.map((p) => `${p.x} ${p.y}`).join(' L ');
        return `<path class="wire" d="${d}"/>`;
      }
      default:
        return '';
    }
  }

  static exportSVG(layers, options = {}, filename = 'schema.svg') {
    const shapes = [];
    for (const layer of layers || []) {
      if (!layer.visible) continue;
      for (const shape of layer.elements || []) {
        if (shape.visible) shapes.push(shape);
      }
    }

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
    if (!Number.isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = 800;
      maxY = 600;
    }
    const pad = options.padding !== undefined ? options.padding : 24;
    const x = Math.floor(minX - pad);
    const y = Math.floor(minY - pad);
    const w = Math.ceil(maxX - minX + pad * 2) || 1;
    const h = Math.ceil(maxY - minY + pad * 2) || 1;
    const background = options.background || '#ffffff';

    const parts = [];
    parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">`);
    parts.push(`<style>${EXPORT_CSS}</style>`);
    parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${background}"/>`);

    // Провода рисуем под компонентами
    const wires = shapes.filter((s) => s.type === 'wire');
    const others = shapes.filter((s) => s.type !== 'wire');
    for (const shape of wires) parts.push(this.shapeToSVG(shape));
    for (const shape of others) parts.push(this.shapeToSVG(shape));

    // Номера проводов (если отображение включено)
    const wireLabels = Array.isArray(options.wireLabels) ? options.wireLabels : [];
    for (const label of wireLabels) {
      parts.push(
        `<text class="wire-number" x="${num(label.x)}" y="${num(label.y)}" text-anchor="middle">${escapeXML(label.text)}</text>`
      );
    }

    parts.push('</svg>');
    const svg = parts.join('');
    this.downloadText(svg, filename, 'image/svg+xml;charset=utf-8');
    return svg;
  }

  // -------------------------------------------------------------------------
  // Миграция формата 111.html
  // -------------------------------------------------------------------------
  static migrateLegacy(data) {
    if (!data || typeof data !== 'object') return data;
    // Новый формат
    if (Array.isArray(data.layers)) return data;

    // Формат 111.html: { comps: [...], wires: [...], nextId }
    if (Array.isArray(data.comps) || Array.isArray(data.wires)) {
      const elements = [];
      let maxId = 0;
      for (const c of data.comps || []) {
        if (!c || !c.type) continue;
        const shape = createShapeFromJSON({
          id: c.id,
          type: 'component',
          componentType: c.type,
          x: c.x,
          y: c.y,
          rotation: c.rot || 0,
          label: c.label || '',
          value: c.value || '',
          closed: !!c.closed,
        });
        if (shape) {
          elements.push(shape);
          maxId = Math.max(maxId, shape.id);
        }
      }
      for (const wire of data.wires || []) {
        if (!wire || !wire.a || !wire.b) continue;
        const shape = createShapeFromJSON({
          id: wire.id,
          type: 'wire',
          a: { shapeId: wire.a.c, terminal: wire.a.t },
          b: { shapeId: wire.b.c, terminal: wire.b.t },
          waypoints: wire.waypoints || [],
        });
        if (shape) {
          elements.push(shape);
          maxId = Math.max(maxId, shape.id);
        }
      }
      resetShapeIdCounter(maxId);
      return {
        version: '2.0',
        savedAt: new Date().toISOString(),
        settings: {},
        layers: [{
          id: 'layer_1',
          name: 'Слой 1',
          visible: true,
          locked: false,
          color: '#3f51b5',
          elements: elements.map((s) => s.toJSON()),
        }],
        groups: [],
        devices: [],
        view: {},
        library: data.library || null,
      };
    }
    return data;
  }
}
