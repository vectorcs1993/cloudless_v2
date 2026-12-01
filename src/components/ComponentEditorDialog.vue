<template>
  <q-dialog :model-value="modelValue" @update:model-value="(v) => $emit('update:modelValue', v)" persistent>
    <q-card class="editor-card" :class="{ 'theme-dark': dark }" :dark="dark">
      <q-card-section class="editor-head">
        <div class="editor-title">{{ title }}</div>
        <q-btn flat round dense icon="close" @click="$emit('update:modelValue', false)" />
      </q-card-section>

      <div class="editor-toolbar">
        <q-btn v-for="t in tools" :key="t.value" dense no-caps :outline="tool !== t.value" :color="tool === t.value ? 'primary' : undefined"
          :label="t.label" class="tool-btn" @click="selectTool(t.value)" />
        <q-space />
        <q-btn v-if="tool === 'polyline'" dense color="primary" icon="check" label="Завершить" @click="finishPolyline" />
        <q-btn dense outline color="negative" icon="delete_sweep" label="Очистить" @click="clearAll" />
      </div>

      <div class="editor-canvas-wrap">
        <svg ref="svgRef" class="editor-canvas" viewBox="-100 -80 200 160" xmlns="http://www.w3.org/2000/svg" @mousedown="onCanvasMouseDown"
          @mousemove="onCanvasMouseMove">
          <defs>
            <pattern id="edGridSm" width="4" height="4" patternUnits="userSpaceOnUse">
              <path d="M4 0 L0 0 0 4" fill="none" stroke="#eef2f7" stroke-width="0.25" />
            </pattern>
            <pattern id="edGridBg" width="20" height="20" patternUnits="userSpaceOnUse">
              <rect width="20" height="20" fill="url(#edGridSm)" />
              <path d="M20 0 L0 0 0 20" fill="none" stroke="#dbe3ee" stroke-width="0.4" />
            </pattern>
          </defs>
          <rect x="-100" y="-80" width="200" height="160" fill="url(#edGridBg)" />
          <line x1="-100" y1="0" x2="100" y2="0" stroke="#cbd5e1" stroke-width="0.4" />
          <line x1="0" y1="-80" x2="0" y2="80" stroke="#cbd5e1" stroke-width="0.4" />
          <g v-html="markup"></g>
        </svg>
      </div>

      <div class="editor-hint">
        <b>Линия/Прямоуг./Круг:</b> клик — начало, второй клик — конец. &nbsp;
        <b>Ломаная:</b> клики добавляют точки, «Завершить» — финал. &nbsp;
        <b>Терминал:</b> клик — точка подключения. &nbsp;
        <b>Текст:</b> клик — ввод надписи.
      </div>

      <div class="editor-form">
        <q-input :dark="dark" dense outlined label="Название" v-model="name" maxlength="40" />
        <q-input :dark="dark" dense outlined label="Префикс" v-model="prefix" maxlength="4" />
        <q-select :dark="dark" dense outlined label="Категория" v-model="cat" :options="catOptions" emit-value map-options />
        <q-input :dark="dark" dense outlined type="number" label="Смещение подписи" v-model.number="labelY" />
      </div>

      <div v-if="terminals.length" class="editor-pins">
        <div class="pins-title">Имена выводов</div>
        <div class="pins-grid">
          <q-input v-for="(t, i) in terminals" :key="i" :dark="dark" dense outlined
            :label="`Вывод ${i + 1}`" :model-value="t.name || String(i + 1)"
            @update:model-value="(v) => setPinName(t, v)" />
        </div>
      </div>

      <div class="editor-actions">
        <q-btn v-if="canReset" outline color="warning" icon="restore" label="Сбросить к оригиналу" @click="$emit('reset', builtinType)" />
        <q-space />
        <q-btn flat label="Отмена" @click="$emit('update:modelValue', false)" />
        <q-btn color="primary" icon="save" label="Сохранить" @click="onSave" />
      </div>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { CATEGORIES } from '../pages/ComponentLibrary.js';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  mode: { type: String, default: 'create' },
  componentData: { type: Object, default: null },
  builtinType: { type: String, default: '' },
  canReset: { type: Boolean, default: false },
  dark: { type: Boolean, default: false },
});

const emit = defineEmits(['update:modelValue', 'save', 'reset']);

const svgRef = ref(null);
const name = ref('');
const prefix = ref('X');
const cat = ref('custom');
const labelY = ref(30);
const elements = ref([]);
const terminals = ref([]);
const tool = ref('line');
const pending = ref(null);
const temp = ref(null);
const polyPoints = ref(null);

const tools = [
  { value: 'line', label: '📏 Линия' },
  { value: 'rect', label: '▭ Прямоуг.' },
  { value: 'circle', label: '◯ Круг' },
  { value: 'polyline', label: '📐 Ломаная' },
  { value: 'text', label: 'T Текст' },
  { value: 'terminal', label: '◉ Терминал' },
];

const catOptions = CATEGORIES.filter((c) => c.id !== 'all').map((c) => ({ label: c.name, value: c.id }));

const title = computed(() => {
  if (props.mode === 'edit-custom') return `Редактирование: ${name.value || 'компонент'}`;
  if (props.mode === 'edit-builtin') return `Редактирование встроенного: ${name.value || props.builtinType}`;
  return 'Создание компонента';
});

watch(
  () => props.modelValue,
  (open) => {
    if (open) init();
  },
  { immediate: true }
);

function init() {
  elements.value = [];
  terminals.value = [];
  pending.value = null;
  temp.value = null;
  polyPoints.value = null;
  tool.value = 'line';

  const data = props.componentData;
  if (props.mode === 'create' || !data) {
    name.value = '';
    prefix.value = 'X';
    cat.value = 'custom';
    labelY.value = 30;
    return;
  }
  name.value = data.name || '';
  prefix.value = data.prefix || '';
  cat.value = data.cat || 'basic';
  labelY.value = data.labelY !== undefined ? data.labelY : 30;
  elements.value = JSON.parse(JSON.stringify(data.elements || []));
  const pins = Array.isArray(data.pins) ? data.pins : [];
  terminals.value = (data.terminals || []).map((t, i) => ({
    x: Number(t.x) || 0,
    y: Number(t.y) || 0,
    name: String(
      t.name !== undefined && t.name !== null && t.name !== ''
        ? t.name
        : (pins[i]?.name !== undefined && pins[i]?.name !== null && pins[i]?.name !== ''
          ? pins[i].name
          : i + 1)
    ),
  }));
}

function setPinName(terminal, value) {
  terminal.name = String(value || '').trim();
}

function selectTool(value) {
  if (pending.value) {
    pending.value = null;
    temp.value = null;
  }
  polyPoints.value = null;
  tool.value = value;
}

function pointsToString(points) {
  return (points || []).map((p) => `${p.x},${p.y}`).join(' ');
}

function renderElement(el, isTemp) {
  const stroke = isTemp ? '#60a5fa' : '#0f172a';
  const sw = '1.6';
  switch (el.type) {
    case 'line':
      return `<line x1="${el.x1}" y1="${el.y1}" x2="${el.x2}" y2="${el.y2}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
    case 'rect':
      return `<rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" fill="none" stroke="${stroke}" stroke-width="${sw}"/>`;
    case 'circle':
      return el.filled
        ? `<circle cx="${el.cx}" cy="${el.cy}" r="${el.r}" fill="${stroke}"/>`
        : `<circle cx="${el.cx}" cy="${el.cy}" r="${el.r}" fill="none" stroke="${stroke}" stroke-width="${sw}"/>`;
    case 'polyline':
      return `<polyline points="${pointsToString(el.points)}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'polygon':
      return `<polygon points="${pointsToString(el.points)}" fill="${el.filled ? stroke : 'none'}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`;
    case 'path':
      return `<path d="${el.d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'text':
      return `<text x="${el.x}" y="${el.y}" fill="${stroke}" style="font-size:${el.size || 10}px" text-anchor="${el.anchor || 'middle'}" font-family="sans-serif" font-weight="600">${escapeText(el.text)}</text>`;
    default:
      return '';
  }
}

function escapeText(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (m) => {
    switch (m) {
      case '&': return '\u0026amp;';
      case '<': return '\u0026lt;';
      case '>': return '\u0026gt;';
      case '"': return '\u0026quot;';
      default: return '\u0026#39;';
    }
  });
}

const markup = computed(() => {
  let html = '';
  for (const el of elements.value) html += renderElement(el, false);
  if (temp.value) html += renderElement(temp.value, true);
  terminals.value.forEach((t, i) => {
    html += `<circle cx="${t.x}" cy="${t.y}" r="4" fill="#ffffff" stroke="#2563eb" stroke-width="1.6"/>`;
    html += `<circle cx="${t.x}" cy="${t.y}" r="1.6" fill="#2563eb"/>`;
    html += `<text x="${t.x}" y="${t.y - 7}" fill="#1d4ed8" style="font-size:7px" text-anchor="middle" font-family="sans-serif" font-weight="600">${escapeText(t.name || String(i + 1))}</text>`;
  });
  if (pending.value) {
    html += `<circle cx="${pending.value.x}" cy="${pending.value.y}" r="2.2" fill="#2563eb"/>`;
  }
  if (polyPoints.value) {
    for (const p of polyPoints.value) html += `<circle cx="${p.x}" cy="${p.y}" r="2.2" fill="#2563eb"/>`;
  }
  return html;
});

function toEditor(event) {
  const svg = svgRef.value;
  if (!svg) return { x: 0, y: 0 };
  const pt = svg.createSVGPoint();
  pt.x = event.clientX;
  pt.y = event.clientY;
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const p = pt.matrixTransform(ctm.inverse());
  return { x: Math.round(p.x / 2) * 2, y: Math.round(p.y / 2) * 2 };
}

function onCanvasMouseDown(event) {
  if (event.button !== 0) return;
  const p = toEditor(event);

  if (tool.value === 'terminal') {
    const exists = terminals.value.some((t) => Math.hypot(t.x - p.x, t.y - p.y) < 4);
    if (!exists) {
      terminals.value.push({
        x: p.x,
        y: p.y,
        name: String(terminals.value.length + 1),
      });
    }
    return;
  }

  if (tool.value === 'text') {
    const text = window.prompt('Введите текст:', 'X');
    if (text) {
      elements.value.push({ type: 'text', x: p.x, y: p.y, text, size: 10, anchor: 'middle' });
    }
    return;
  }

  if (tool.value === 'polyline') {
    if (!polyPoints.value) polyPoints.value = [];
    polyPoints.value.push(p);
    temp.value = { type: 'polyline', points: [...polyPoints.value] };
    return;
  }

  if (!pending.value) {
    pending.value = p;
    if (tool.value === 'line') temp.value = { type: 'line', x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    else if (tool.value === 'rect') temp.value = { type: 'rect', x: p.x, y: p.y, w: 0, h: 0 };
    else temp.value = { type: 'circle', cx: p.x, cy: p.y, r: 0 };
    return;
  }

  if (tool.value === 'rect') {
    if (temp.value.w < 0) {
      temp.value.x += temp.value.w;
      temp.value.w = -temp.value.w;
    }
    if (temp.value.h < 0) {
      temp.value.y += temp.value.h;
      temp.value.h = -temp.value.h;
    }
    if (temp.value.w < 1 || temp.value.h < 1) {
      temp.value = null;
      pending.value = null;
      return;
    }
  } else if (tool.value === 'line') {
    if (Math.hypot(temp.value.x2 - temp.value.x1, temp.value.y2 - temp.value.y1) < 1) {
      temp.value = null;
      pending.value = null;
      return;
    }
  } else if (tool.value === 'circle' && temp.value.r < 1) {
    temp.value = null;
    pending.value = null;
    return;
  }

  elements.value.push(temp.value);
  temp.value = null;
  pending.value = null;
}

function onCanvasMouseMove(event) {
  if (!pending.value || !temp.value) return;
  const p = toEditor(event);
  if (tool.value === 'line') {
    temp.value.x2 = p.x;
    temp.value.y2 = p.y;
  } else if (tool.value === 'rect') {
    temp.value.w = p.x - temp.value.x;
    temp.value.h = p.y - temp.value.y;
  } else if (tool.value === 'circle') {
    temp.value.r = Math.hypot(p.x - temp.value.cx, p.y - temp.value.cy);
  }
}

function finishPolyline() {
  if (polyPoints.value && polyPoints.value.length >= 2) {
    elements.value.push({ type: 'polyline', points: [...polyPoints.value] });
  }
  polyPoints.value = null;
  temp.value = null;
}

function clearAll() {
  if (!elements.value.length && !terminals.value.length) return;
  if (!window.confirm('Очистить всё содержимое?')) return;
  elements.value = [];
  terminals.value = [];
  pending.value = null;
  temp.value = null;
  polyPoints.value = null;
}

function computeViewBox() {
  const pts = [];
  for (const el of elements.value) {
    if (el.type === 'line') {
      pts.push({ x: el.x1, y: el.y1 }, { x: el.x2, y: el.y2 });
    } else if (el.type === 'rect') {
      pts.push({ x: el.x, y: el.y }, { x: el.x + el.w, y: el.y + el.h });
    } else if (el.type === 'circle') {
      pts.push({ x: el.cx - el.r, y: el.cy - el.r }, { x: el.cx + el.r, y: el.cy + el.r });
    } else if (el.type === 'polyline' || el.type === 'polygon') {
      for (const p of el.points || []) pts.push(p);
    } else if (el.type === 'path') {
      const matches = String(el.d).match(/-?\d+(\.\d+)?/g) || [];
      for (let i = 0; i < matches.length - 1; i += 2) {
        const x = parseFloat(matches[i]);
        const y = parseFloat(matches[i + 1]);
        if (Number.isFinite(x) && Number.isFinite(y)) pts.push({ x, y });
      }
    } else if (el.type === 'text') {
      pts.push({ x: el.x - 12, y: el.y - 12 }, { x: el.x + 12, y: el.y + 4 });
    }
  }
  for (const t of terminals.value) pts.push({ x: t.x, y: t.y });
  if (!pts.length) return { x: -40, y: -40, w: 80, h: 80 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const pad = 8;
  return {
    x: Math.round(minX - pad),
    y: Math.round(minY - pad),
    w: Math.round(maxX - minX + pad * 2),
    h: Math.round(maxY - minY + pad * 2),
  };
}

function onSave() {
  if (!name.value.trim()) {
    window.alert('Введите название компонента');
    return;
  }
  if (!elements.value.length) {
    window.alert('Нарисуйте хотя бы один элемент');
    return;
  }
  if (!terminals.value.length) {
    window.alert('Добавьте хотя бы один терминал');
    return;
  }
  if (pending.value || polyPoints.value) {
    window.alert('Завершите текущее рисование');
    return;
  }
  const pinNames = terminals.value.map((t, i) => String(t.name || String(i + 1)).trim() || String(i + 1));
  if (new Set(pinNames).size !== pinNames.length) {
    window.alert('Имена выводов должны быть уникальными');
    return;
  }
  emit('save', {
    mode: props.mode,
    builtinType: props.builtinType,
    data: {
      name: name.value.trim(),
      prefix: prefix.value.trim(),
      cat: cat.value,
      labelY: Number(labelY.value) || 30,
      vb: computeViewBox(),
      elements: JSON.parse(JSON.stringify(elements.value)),
      terminals: JSON.parse(JSON.stringify(terminals.value.map((t) => ({ x: t.x, y: t.y })))),
      pins: terminals.value.map((t, i) => ({
        name: String(t.name || String(i + 1)).trim() || String(i + 1),
        x: Number(t.x) || 0,
        y: Number(t.y) || 0,
      })),
      defaultBcoPrefix: prefix.value.trim(),
    },
  });
}
</script>

<style scoped>
.editor-card {
  width: min(780px, 96vw);
  max-width: 96vw;
}

.editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid #e2e8f0;
  background: #f8fafc;
}

.editor-card.theme-dark .editor-head {
  background: #2a2a2d;
  border-color: #3f3f46;
}

.editor-title {
  font-size: 14px;
  font-weight: 700;
}

.editor-toolbar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
  flex-wrap: wrap;
  border-bottom: 1px solid #e2e8f0;
}

.tool-btn {
  font-size: 11px;
}

.editor-canvas-wrap {
  background: #ffffff;
}

.editor-canvas {
  width: 100%;
  height: 300px;
  display: block;
  cursor: crosshair;
  touch-action: none;
}

.editor-hint {
  font-size: 10.5px;
  color: #64748b;
  padding: 5px 12px;
  background: #fffbeb;
  border-top: 1px solid #fde68a;
  border-bottom: 1px solid #fde68a;
  line-height: 1.5;
}

.editor-form {
  display: grid;
  grid-template-columns: 2fr 1fr 1.4fr 1fr;
  gap: 8px;
  padding: 10px 12px;
}

.editor-pins {
  padding: 0 12px 10px;
}

.pins-title {
  font-size: 11px;
  color: #64748b;
  margin-bottom: 4px;
}

.pins-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 6px;
}

.editor-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px 12px;
  border-top: 1px solid #e2e8f0;
}

.editor-card.theme-dark .editor-actions {
  border-color: #3f3f46;
}

@media (max-width: 640px) {
  .editor-form {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
